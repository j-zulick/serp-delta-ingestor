import {timestamp,webUrl,textValue} from './feed.mjs';
import {digest} from './rollout-review.mjs';

const verify=(ok,label)=>{if(!ok) throw new TypeError(label)};
const roles=new Map([['OAI-SearchBot','search'],['GPTBot','training'],['ChatGPT-User','user'],['Googlebot','search'],['bingbot','search']]);
const pct=(n,d)=>d?100*n/d:null;
export function discovery(input,plan) {
  const {kind,launch_date,country,changed}=plan;
  verify(input.kind===kind && ['fixture','observed'].includes(kind),'Mixed evidence labels');
  const days=new Map();
  for(let i=-14;i<7;i++) days.set(new Date(Date.parse(launch_date)+86400000*i).toISOString().slice(0,10),i<0?'before':'after');
  const inScope=r=>{
    const time=timestamp(r.timestamp);
    verify(days.has(time.slice(0,10)) && changed.includes(webUrl(r.url)) && webUrl(r.url)===r.url && r.kind===kind,'Wrong scope or kind');
    return days.get(time.slice(0,10));
  };
  const ids=new Set();
  const unique=id=>{textValue(id,'ID');verify(!ids.has(id),'Duplicate ID');ids.add(id)};
  const signals=()=>({scheduled:0,readable:0,present:0,cited:0,unknown:0});
  const ai={before:signals(),after:signals()};
  const questions=[],seenReferences=new Set(),slots=new Set();
  for(const r of input.questions){
    unique(r.id);
    verify(['generated','paa','provider_trace','bing_grounding'].includes(r.origin),'Question origin');
    textValue(r.question,'question');
    verify(r.kind===kind, "Question label mismatch");
    if(r.origin!=='generated') {textValue(r.reference,'evidence reference');inScope(r);verify(r.country===country,'Wrong market')}
    questions.push({question:r.question,origin:r.origin,reference:r.origin==='generated'?null:r.reference,
      label:r.origin==='generated'?'hypothesis':r.origin==='provider_trace'?'recorded retrieval':'related observation'});
  }
  for(const r of input.captures){
    unique(r.id);
    const a=ai[inScope(r)];
    verify(r.url===input.captures[0].url,"Mixed citation targets");
    verify(!slots.has(timestamp(r.timestamp)),"Repeated capture slot");
    slots.add(timestamp(r.timestamp));
    verify(r.country===country && r.surface==='google-ai-overview' && r.device===input.device && ['mobile','desktop'].includes(r.device),'Mixed capture context');
    textValue(r.query,'query');verify(r.query===input.query,'Mixed query');
    a.scheduled++;
    if(r.state==='unknown'){verify(!r.links?.length,"Unknown capture has links");a.unknown++;continue}
    verify(['present','absent'].includes(r.state)&&r.complete===true && Array.isArray(r.links) && (r.state==='present'||!r.links.length),'Incomplete capture');
    textValue(r.reference,'capture reference');
    verify(!seenReferences.has(r.reference.trim()),"Repeated capture reference");
    seenReferences.add(r.reference.trim());
    a.readable++;
    if(r.state==='present'){a.present++; if(r.links.map(webUrl).includes(r.url))a.cited++}
  }
  for(const a of Object.values(ai)){
    a.shareOfPresent=pct(a.cited,a.present);
    a.shareOfReadable=pct(a.cited,a.readable);
  }
  const seen=new Map(),bulk=[],crawl={before:{},after:{}};
  for(const r of input.requests){
    if(r.layer==='origin') continue;
    verify(r.layer==='edge' && Number.isInteger(r.status) && r.status>=100 && r.status<600,'Invalid edge record');
    const period=inScope(r),url=new URL(r.url);
    const id=digest(JSON.stringify([kind,url.origin,textValue(r.request_id,'request id')]));
    const role=roles.get(r.agent);
    const trusted=role && r.verified===true && ['edge_verified','verified_ip_range'].includes(r.verification);
    const category=!trusted?'unverified':role!=='search'?role:[401,403,429].includes(r.status)?'denied_or_limited':
      r.status===200 && r.method==='GET' && r.mime==='text/html'?'search_html_200':'other';
    const doc={kind,timestamp:r.timestamp,site:url.hostname,page:digest(r.url),status:r.status,
      agent:role?r.agent:'unknown',category};
    const fingerprint=digest(JSON.stringify(r,Object.keys(r).sort()));
    if(seen.has(id)){verify(seen.get(id)===fingerprint,'Request conflict');continue}
    seen.set(id,fingerprint);
    crawl[period][category]=(crawl[period][category]??0)+1;
    bulk.push(JSON.stringify({create:{_index:'serp-delta-'+kind+'-v1',_id:id}}),JSON.stringify(doc));
  }
  const leads={};
  for(const r of input.outcomes){
    verify(r.kind===kind && ['organic','ai_referral'].includes(r.channel) && r.country===country && days.has(r.date) && changed.includes(r.url),'Outcome scope');
    unique(JSON.stringify([r.channel,r.date,r.url]));
    verify([r.sessions,r.qualified].every(n=>Number.isSafeInteger(n)&&n>=0) && r.qualified<=r.sessions,'Invalid outcome counts');
    const group=leads[r.channel]??={};
    const a=group[days.get(r.date)]??={sessions:0,qualified:0,rows:0};
    a.sessions+=r.sessions;a.qualified+=r.qualified;a.rows++;
  }
  for(const group of Object.values(leads)) for(const [period,a] of Object.entries(group)){
    a.expected=(period==='before'?14:7)*changed.length;
    a.rate=a.rows===a.expected?pct(a.qualified,a.sessions):null;
    a.qualifiedPerDay=a.rows===a.expected?a.qualified/(period==='before'?14:7):null;
  }
  return {ai,questions,crawl,leads,bulk:bulk.length?bulk.join('\n')+'\n':'',attribution:'held'};
}
export const mapping={mappings:{dynamic:'strict',properties:Object.fromEntries(['kind','timestamp','site','page','status','agent','category'].map(k=>[k,{type:k==='timestamp'?'date':k==='status'?'integer':'keyword'}]))}};
export const query={size:0,aggs:{days:{date_histogram:{field:'timestamp',calendar_interval:'day',min_doc_count:1},aggs:{categories:{terms:{field:'category',size:10}}}}}};
