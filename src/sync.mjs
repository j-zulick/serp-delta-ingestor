import assert from 'node:assert/strict';
import {fromSavedSerpApi,readContext} from './serp.mjs';
import {diagnose} from './search-diagnostics.mjs';
import {timestamp} from './feed.mjs';
import {mapping} from './discovery.mjs';
import {digest} from './rollout-review.mjs';
import {study} from './intelligence.mjs';

const day = d => timestamp(d+'T00:00:00Z').slice(0,10);
const shift = (d,n) => new Date(Date.parse(day(d))+86400000*n).toISOString().slice(0,10);
const dimensions = ['date','page','country','device'];

async function json(send,url,options) {
  const response = await send(url,{...options,redirect:'error',signal:AbortSignal.timeout(20000)});
  assert(response.ok,'Provider request failed: '+response.status);
  const body = await response.json();
  assert(body && !body.error,'Invalid provider response');
  return body;
}
function post(token,body) {
  assert(typeof token==='string' && token.trim());
  return {method:'POST',headers:{authorization:'Bearer '+token,'content-type':'application/json'},body:JSON.stringify(body)};
}

// Read one study window at a time. No checkpoint advances on a failed page.
export async function searchWindow(plan,devices,token,send=fetch) {
  assert.equal(plan.kind,'observed');
  const origin = new URL(plan.changed[0]).origin+'/';
  assert(origin.startsWith('https://'));
  const endpoint = 'https://www.googleapis.com/webmasters/v3/sites/'+encodeURIComponent(origin)+'/searchAnalytics/query';
  const startDate=shift(plan.launch_date,-14),endDate=shift(plan.launch_date,6);
  const input={kind:plan.kind,type:'web',dimensions,devices,startDate,endDate,coverage:'complete',rows:[]};
  const scope=diagnose({...input,coverage:'partial'},plan);
  const targets=new Set(scope.coverage.missing.map(row=>JSON.stringify(row)));
  for(let startRow=0;startRow<100000;startRow+=1000) {
    const body={startDate,endDate,type:'web',dimensions,aggregationType:'byPage',dataState:'final',rowLimit:1000,startRow};
    const page=await json(send,endpoint,post(token,body));
    assert.equal(page.responseAggregationType,'byPage');
    const rows=page.rows===undefined?[]:page.rows;
    assert(Array.isArray(rows) && rows.length<=1000);
    for(const row of rows) {
      assert(Array.isArray(row.keys) && row.keys.length===4);
      if(targets.has(JSON.stringify(row.keys))) input.rows.push(row);
    }
    if(rows.length<1000) {
      if(!diagnose(input,plan).coverage.complete) input.coverage='partial';
      return input;
    }
  }
  throw Error('Search window exceeds page budget');
}

export async function analyticsWindow({property,startDate,endDate},token,send=fetch) {
  assert(typeof property==='string' && /^[1-9]\d*$/.test(property) && day(startDate)<=day(endDate));
  const endpoint='https://analyticsdata.googleapis.com/v1beta/properties/'+property+':runReport';
  const dims=['date','landingPage','sessionDefaultChannelGroup'];
  const seen=new Set(),rows=[];
  let count,zone;
  for(let offset=0;offset<100000;offset+=1000) {
    const body={dateRanges:[{startDate,endDate}],dimensions:dims.map(name=>({name})),
      metrics:[{name:'sessions'}],limit:'1000',offset:String(offset),
      orderBys:dims.map(dimensionName=>({dimension:{dimensionName}}))};
    const page=await json(send,endpoint,post(token,body));
    assert.deepEqual(page.dimensionHeaders.map(h=>h.name),dims);
    assert.deepEqual(page.metricHeaders.map(h=>h.name),['sessions']);
    const md=page.metadata;
    assert(md.timeZone && !md.subjectToThresholding && !md.dataLossFromOtherRow && !md.samplingMetadatas?.length);
    count??=page.rowCount; zone??=md.timeZone;
    assert(Number.isSafeInteger(count) && count>=0 && count===page.rowCount && zone===md.timeZone);
    const batch=page.rows??[];
    assert(Array.isArray(batch) && batch.length===Math.min(1000,count-offset));
    for(const row of batch) {
      const values=row.dimensionValues.map(d=>d.value);
      const [date,path,channel]=values;
      const sessions=row.metricValues[0].value;
      assert(values.length===3 && /^\d{8}$/.test(date) && row.metricValues.length===1);
      const when=day(date.slice(0,4)+'-'+date.slice(4,6)+'-'+date.slice(6));
      assert(when>=startDate && when<=endDate && typeof path==='string' && (path==='(not set)' || /^\/[^?#\s]*$/.test(path)) && /^[A-Za-z0-9 ()_-]+$/.test(channel));
      assert(/^\d+$/.test(sessions) && Number.isSafeInteger(+sessions) && !seen.has(JSON.stringify(values)));
      seen.add(JSON.stringify(values));
      rows.push({date:when,path,channel,sessions:+sessions});
    }
    if(rows.length===count) return {property,startDate,endDate,zone,rows,coverage:count?'reported':'unknown'};
  }
  throw Error('Analytics window exceeds page budget');
}

export async function capture(context,key,send=fetch) {
  const {query:q,engine,market:gl,location,language:hl,device,depth}=readContext(context);
  assert(context.provider==='serpapi' && engine==='google' && location && !context.session && key);
  const params=new URLSearchParams({q,engine,gl,location,hl,device,api_key:key,no_cache:'true'});
  const payload=await json(send,'https://serpapi.com/search.json?'+params,{});
  const observed_at=timestamp(payload.search_metadata.created_at.replace(' UTC','Z').replace(' ','T'));
  const paramsOut=payload.search_parameters;
  assert(paramsOut,'Missing capture context');
  paramsOut.location ??= paramsOut.location_requested;
  const results=payload.organic_results?.slice(0,depth);
  return fromSavedSerpApi({context,payload:{...payload,organic_results:results},observed_at,
    coverage:results?.length===depth?'complete':'partial'});
}

// Transport belongs to an operator-controlled private cluster. Only send study-generated records.
export async function ingest(bundle,transport) {
  const {bulk}=study(bundle);
  const lines=bulk.trim().split('\n').map(s=>JSON.parse(s));
  const ids=lines.filter((_,i)=>i%2===0).map(x=>x.create._id);
  const base='serp-delta-'+bundle.plan.kind+'-v1';
  const index=base+'-'+digest(bulk).slice(0,24);
  assert(ids.length && new Set(ids).size===ids.length);
  assert(lines.every((x,i)=>i%2 || x.create._index===base));
  await transport.prepare(index,mapping);
  for(let i=0;i<lines.length;i+=2) lines[i].create._index=index;
  const result=await transport.bulk(lines.map(row=>JSON.stringify(row)).join('\n')+'\n');
  assert(result.errors===false && result.items.length===ids.length);
  result.items.forEach(({create:c},i)=>assert(c.status===201 && c._id===ids[i] && c._index===index && !c.error));
  const docs=await transport.read(index,ids);
  assert.equal(docs.length,ids.length);
  docs.forEach((doc,i)=>{
    assert(doc.found && doc._id===ids[i] && doc._index===index);
    assert.deepEqual(doc._source,lines[2*i+1]);
  });
  return {index,verified:ids.length};
}
