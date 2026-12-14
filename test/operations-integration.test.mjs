import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdtempSync,rmSync,readdirSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {example} from '../src/study-example.mjs';
import {digest} from '../src/rollout-review.mjs';
import {openSearch,drafts,observe} from '../src/transports.mjs';
import {ingest} from '../src/sync.mjs';
import {proposal,deliver,expire} from '../src/operations.mjs';
import {comparePanel,schedule} from '../src/pilot.mjs';
import {decisionPage,study} from '../src/intelligence.mjs';
import {googlebot} from '../src/signals.mjs';

const url='https://test.example',at='2026-11-10T00:00:00Z',now='2026-11-11T00:00:00Z';
function directory(t){
  const dir=mkdtempSync(join(tmpdir(),'ops-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  return dir;
}
test('A held study hides the dashboard estimate',()=>{
  const b=example(); b.plan.coverage='partial';
  assert.match(decisionPage(study(b).report),/Difference in changes<\/small><strong>—/);
});
test('Feed timestamps with six fractional digits work for IPv6',()=>{
  const feed=Buffer.from(JSON.stringify({creationTime:'2026-11-10T00:00:00.000000',prefixes:[{ipv6Prefix:'2001:db8::/32'}]}));
  assert.equal(googlebot('2001:db8::1',feed,digest(feed),now),'verified_ip_range');
});
test('Private origin, mapping, bulk IDs and source readback agree',async()=>{
  for(const bad of ['http://test.example',url+'/other','https://u:p@test.example'])assert.throws(()=>openSearch(bad,'token'));
  let docs,index;
  const transport=openSearch(url,'token',async(endpoint,opts)=>{
    assert.equal(opts.redirect,'error');
    assert.equal(opts.headers.authorization,'Bearer token');
    if(opts.method==='PUT'){
      index=new URL(endpoint).pathname.slice(1);
      assert.match(index,/^serp-delta-fixture-v1-[a-f0-9]{24}$/);
      return Response.json({index,acknowledged:true});
    }
    if(endpoint===url+'/_bulk'){
      assert.equal(opts.headers['content-type'],'application/x-ndjson');
      assert(opts.body.endsWith('\n'));
      const lines=opts.body.trim().split('\n').map(s=>JSON.parse(s));
      docs=lines.filter((_,i)=>i%2===0).map(({create},i)=>({...create,found:true,_source:lines[2*i+1]}));
      return Response.json({errors:false,items:docs.map(({_id,_index})=>({create:{_id,_index,status:201}}))});
    }
    assert.equal(endpoint,url+'/'+index+'/_mget');
    assert.deepEqual(JSON.parse(opts.body).ids,docs.map(d=>d._id));
    return Response.json({docs});
  });
  assert.deepEqual(await ingest(example(),transport),{index,verified:docs.length});
  await assert.rejects(ingest(example(),openSearch(url,'token',async()=>new Response('',{status:409}))));
});
test('Only an authenticated change with the current digest can save a draft',async()=>{
  const target='page',previous=digest('old'),copy='new',evidence=digest('proof');
  const key=proposal(target,previous,copy,evidence),change={target,previous,copy,evidence};
  const approval={key,at,expires:'2026-11-12T00:00:00Z',action:'approve'};
  let value='old',valid=false,writes=0;
  const send=async(endpoint,o)=>{
    if(endpoint.endsWith('/verify')) return Response.json({key,valid,approver:'editor'});
    if(o.method==='PUT'){
      assert.equal(o.headers['if-match'],'"'+previous+'"');
      assert.equal(o.headers['idempotency-key'],key);
      value=JSON.parse(o.body).copy; writes++;
      return Response.json({key,target,saved:true});
    }
    return Response.json({target,copy:value,healthy:true});
  };
  const cms=drafts(url,'token',send);
  await assert.rejects(deliver(change,approval,now,cms));
  valid=true;
  const r=await deliver(change,approval,now,cms);
  assert.equal((await observe(r,'before',url,'token',send)).digest,r.next);
  await assert.rejects(deliver(change,approval,now,cms));
  assert.equal(writes,1);
});
test('Panel preserves an unreadable answer and a missing slot',()=>{
  const b=example();
  const result=comparePanel(b,b.data.captures[0].url,[...b.data.captures.map(c=>c.timestamp),now]);
  assert.equal(result.counts.unknown,2);
  assert.equal(result.counts.readable,20);
});
test('Capture scheduling bounds cost, reuses a receipt and expires linked files',async t=>{
  const dir=directory(t),b=example();
  const context={provider:'serpapi',engine:'google',language:'en',location:'Tampa',market:'us',query:b.data.query,depth:1,device:b.data.device};
  const config={dir,name:'check',minutes:60,runs:1,load:()=>b,context,key:'fake',maxCaptures:1};
  let calls=0;
  const clock=()=>at,send=async()=>{
    calls++;
    return Response.json({search_metadata:{status:'Success',created_at:'2026-11-10 00:00:00 UTC'},
      search_parameters:{engine:'google',q:context.query,location_requested:'Tampa',gl:'us',hl:'en',device:context.device},
      organic_results:[{position:1,title:'Guide',link:url+'/guide'}]});
  };
  await assert.rejects(schedule({...config,runs:2},{clock,send}));
  assert.equal((await schedule(config,{clock,send}))[0].status,'complete');
  assert.equal((await schedule(config,{clock,send}))[0].status,'already_recorded');
  assert.equal(calls,1);
  assert.equal(expire(dir,now,1,false).due,1);
  assert.deepEqual(readdirSync(dir),[]);
});
test('CLI denies implicit network or mutation and never echoes input on error',t=>{
  const path=join(directory(t),'case.json');
  writeFileSync(path,JSON.stringify({private:'sensitive',expected:['a'],proposed:['A']}));
  const run=(...args)=>spawnSync(process.execPath,['bin/operations.mjs',args[0],path,...args.slice(1)],{encoding:'utf8'});
  for(const args of [['search'],['index','--live'],['deliver'],['review'],['observe'],['capture'],['fanout','--apply']]){
    const r=run(...args);
    assert.equal(r.status,1);assert.match(r.stderr,/explicit/);assert(!r.stderr.includes('sensitive'));
  }
  assert.equal(JSON.parse(run('fanout').stdout).precision,1);
});
