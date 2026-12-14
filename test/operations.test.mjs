import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,symlinkSync,readdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {example} from '../src/study-example.mjs';
import {digest} from '../src/rollout-review.mjs';
import {searchWindow,analyticsWindow,capture,ingest} from '../src/sync.mjs';
import {artifact,monitor,rankPassages,fanout,googlebot,attribution,experiment} from '../src/signals.mjs';
import {investigate,crossvet,proposal,deliver,rollback,tick,expire} from '../src/operations.mjs';

const date=n=>'2026-11-'+n+'T00:00:00Z';
const at=date(10),now=date(11),expires=date(15),source='https://garage.example/page';
const response=data=>async()=>Response.json(data);
const {plan,search}=example();
const observed={...plan,kind:'observed'};
const read=rows=>searchWindow(observed,search.devices,'fake',response({rows,responseAggregationType:'byPage'}));
test('11 complete study window and missing cells',async()=>{
 assert.equal((await read(search.rows)).coverage,'complete');
 assert.equal((await read(search.rows.slice(1))).coverage,'partial');
 await assert.rejects(read([...search.rows,search.rows[0]]));
});
test('11 page boundaries and bad auth',async()=>{
 const calls=[];
 const result=await searchWindow(observed,search.devices,'fake',async(url,opts)=>{
   const {startRow}=JSON.parse(opts.body);calls.push(startRow);
   assert(url.includes('garage.example') && opts.redirect==='error');
   return Response.json({responseAggregationType:'byPage',rows:startRow?search.rows:Array(1000).fill({keys:['other','other','usa','MOBILE']})});
 });
 assert.deepEqual(calls,[0,1000]); assert.equal(result.rows.length,168);
 await assert.rejects(searchWindow(observed,search.devices,'fake',async()=>new Response('',{status:403})));
});
const context={provider:'serpapi',engine:'google',language:'en',location:'Tampa',market:'us',query:'pads',depth:1,device:'mobile'};
const payload={search_metadata:{status:'Success',created_at:'2026-11-10 00:00:00 UTC'},search_parameters:{engine:'google',q:'pads',location:'Tampa',gl:'us',hl:'en',device:'mobile'},organic_results:[{position:1,title:'Guide',link:source}]};
test('12 exact query and device',async()=>{
 assert.equal((await capture(context,'fake',response(payload))).coverage,'complete');
 await assert.rejects(capture({...context,device:'desktop'},'fake',response(payload)));
});
test('13 inert HTML, expiry and tampering',()=>{
 const bytes=Buffer.from('<html><script>throw Error()</script></html>');
 const m={sha256:digest(bytes),type:'html',at,expires,source};
 assert.equal(artifact(bytes,m,now).review,'manual');
 assert.throws(()=>artifact(bytes,m,expires));assert.throws(()=>artifact(Buffer.from('x'),m,now));
});
test('13 screenshot integrity',()=>{
 const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=','base64');
 const read=b=>artifact(b,{type:'png',sha256:digest(b),at,expires,source},now);
 assert.equal(read(png).type,'png');png[45]^=1;assert.throws(()=>read(png));
});
const panel={scope:'pads-mobile-us',slots:[at,now],competitor:source};
const row={scope:panel.scope,at,coverage:'complete',links:[source,source],evidence:digest('record')};
test('14 missing is unknown, count once per slot',()=>{
 assert.deepEqual(monitor(panel,[row]),{hits:1,readable:1,unknown:1,share:1});
 assert.equal(monitor(panel,[]).share,null);assert.throws(()=>monitor(panel,[row,row]));
});
test('15 similarity does not confirm support',()=>{
 const q={model:'local',vector:[1,0]},p={...q,id:'p',text:'test',sha256:digest('test')};
 assert.equal(rankPassages(q,[p])[0].entailment,'unverified');
 for(const change of [{text:'edit'},{model:'new'},{vector:[0,0]},{vector:[1]}]) assert.throws(()=>rankPassages(q,[{...p,...change}]));
});
test('16 distinct questions and zero denominators',()=>{
 assert.deepEqual(fanout(['A','b'],['a','A','c']),{matches:1,expected:2,proposed:2,precision:.5,recall:.5});
 assert.equal(fanout([],[]).precision,null);
});
const feed=JSON.stringify({creationTime:at,prefixes:[{ipv4Prefix:'192.0.2.0/24'},{ipv6Prefix:'2001:db8::/32'}]});
test('17 pinned IPv4, IPv6, stale and altered feeds',()=>{
 for(const ip of ['192.0.2.1','2001:db8::1'])assert.equal(googlebot(ip,feed,digest(feed),now),'verified_ip_range');
 assert.equal(googlebot('192.0.3.1',feed,digest(feed),now),'unverified');
 assert.equal(googlebot('192.0.2.1',feed,digest(feed),date(20)),'unknown');
 assert.throws(()=>googlebot('192.0.2.1',feed,digest('other'),now));
});
function cluster(fault){
 let docs;
 return {prepare:async(i,m)=>assert.equal(m.mappings.dynamic,'strict'),bulk:async bulk=>{
 const lines=bulk.trim().split('\n').map(s=>JSON.parse(s));
 docs=lines.filter((_,i)=>i%2===0).map(({create},i)=>({...create,found:true,_source:lines[2*i+1]}));
 return {errors:false,items:docs.map(({_id,_index})=>({create:{_id,_index,status:fault==='conflict'?409:201}}))};
 },read:async()=>fault==='lost'?docs.slice(1):docs};
}
test('18 read back every document and reject partial writes',async()=>{
 assert((await ingest(example(),cluster())).verified>0);
 for(const fault of ['lost','conflict']) await assert.rejects(ingest(example(),cluster(fault)));
});
const ga={dimensionHeaders:['date','landingPage','sessionDefaultChannelGroup'].map(name=>({name})),metricHeaders:[{name:'sessions'}],metadata:{timeZone:'America/New_York'},rowCount:1,rows:[{dimensionValues:['20261110','/pads','Organic Search'].map(value=>({value})),metricValues:[{value:'12'}]}]};
const analytics=x=>analyticsWindow({property:'123',startDate:'2026-11-10',endDate:'2026-11-11'},'fake',response(x));
test('19 no qualified leads inferred from GA4 sessions',async()=>{
 assert.deepEqual((await analytics(ga)).rows[0],{date:'2026-11-10',path:'/pads',channel:'Organic Search',sessions:12});
 await assert.rejects(analytics({...ga,rowCount:2}));
 await assert.rejects(analytics({...ga,metadata:{...ga.metadata,subjectToThresholding:true}}));
});
const touch={key:'anon',consent:true,at,campaign:'seo'},lead={key:'anon',consent:true,id:'abc',at:now};
test('20 ambiguous, denied and late touches held',()=>{
 assert.deepEqual(attribution([touch],[lead]).credits,{seo:1});
 for(const list of [[touch,touch],[{...touch,consent:false}],[{...touch,at:expires}]])assert.equal(attribution(list,[lead]).held,1);
});
test('21 matched pairs, exact test and missing outcome',()=>{
 const pairs=Array.from({length:6},(_,i)=>['a'+i,'b'+i]);
 const results=pairs.flat().map(id=>({id,converted:id.startsWith('a')}));
 assert.equal(experiment(pairs,results).p,0.03125);
 assert.equal(experiment(pairs,results.slice(1)).status,'hold');
 assert.throws(()=>experiment(pairs,[...results,results[0]]));
});
const brief=investigate(example());
test('22 and 23 separate leads from attribution',()=>{
 assert.match(brief.summary,/168\/168/); assert.match(brief.summary,/Attribution held/);
 assert(brief.held.some(h=>h.name==='AI citation change'));
});
test('24 and 28 local alerts deduplicate and expire only on explicit purge',t=>{
 const dir=mkdtempSync(join(tmpdir(),'alerts-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));
 assert.equal(tick(dir,'study',at,60,brief),'review');
 assert.equal(tick(dir,'study',at,60,brief),'duplicate');
 assert.equal(expire(dir,now,1).due,1);assert.equal(expire(dir,now,1,false).due,1);
 assert.equal(readdirSync(dir).length,0);
 symlinkSync('/dev/null',join(dir,digest('x')+'.alert'));assert.throws(()=>expire(dir,now,1,false));
});
test('25 independent vendor arguments and advisory result',()=>{
 const run=models=>crossvet(brief,models,(cmd,args)=>{assert.equal(cmd,'crossvet');assert.equal(args[0],'compare');return 'review'});
 assert.equal(run(['a:one','b:two']).status,'manual_review_required');
 assert.throws(()=>run(['a:one','a:two']));
});
const change={target:'draft',previous:digest('old'),copy:'new',evidence:brief.bundle};
const approval={key:proposal(change.target,change.previous,change.copy,change.evidence),action:'approve',at,expires};
async function publish(){
 let current=change.previous;
 const cms={authenticate:async()=>true,read:async()=>current,write:async({copy})=>{current=digest(copy)}};
 await assert.rejects(deliver({...change,copy:'edit'},approval,now,cms));
 await assert.rejects(deliver(change,approval,expires,cms));
 await assert.rejects(deliver(change,approval,now,{...cms,authenticate:async()=>false}));
 return deliver(change,approval,now,cms);
}
test('26 approval binds exact change',async()=>assert.equal((await publish()).next,digest('new')));
test('27 rollback verifies pre-state and two ordered checks',async()=>{
 const r=await publish();
 const checks=['before','restored','recheck'].map((stage,i)=>({stage,key:r.key,target:r.target,at:date(12+i),digest:i?r.previous:r.next,healthy:true}));
 assert.equal(rollback(r,checks),'verified_observations');checks[2].healthy=false;
 assert.throws(()=>rollback(r,checks));
});
import {comparePanel,schedule} from '../src/pilot.mjs';
test('14 and 16 tie the benchmark to the validated study and explicit schedule',()=>{
 const bundle=example();
 const slots=bundle.data.captures.map(x=>x.timestamp);
 const result=comparePanel(bundle,source,[...slots,date(30)]);
 assert.equal(result.counts.unknown,2);
 assert.equal(result.overlap.proposed,1);
 assert.equal(result.overlap.expected,1);
});
test('12 and 24 bounded schedule, retry deduplication and capture retention',async t=>{
 const dir=mkdtempSync(join(tmpdir(),'sched-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const options={dir,name:'pilot',runs:2,minutes:1440,load:example,context:{...context,query:example().data.query},key:'fake',maxCaptures:2};
 let calls=0,clock=at;
 const io={clock:()=>clock,wait:async n=>{assert.equal(n,86400000);clock=now},send:async()=>{
 calls++;return Response.json({...payload,search_metadata:{...payload.search_metadata,created_at:clock},search_parameters:{...payload.search_parameters,q:options.context.query}});
 }};
 await assert.rejects(schedule({...options,maxCaptures:1},io));
 assert.deepEqual((await schedule(options,io)).map(r=>r.status),['complete','complete']);
 assert.equal((await schedule({...options,runs:1},io))[0].status,'already_recorded');
 assert.equal(calls,2);
 assert.equal(expire(dir,expires,1,false).due,2);assert.equal(readdirSync(dir).length,0);
});
test('17 six fractional digits in published common crawler format',()=>{
 const raw=feed.replace(at,'2026-11-10T00:00:00.000000');
 assert.equal(googlebot('192.0.2.1',raw,digest(raw),now),'verified_ip_range');
});
test('24 stale provider time holds and retry cannot silently bill again',async t=>{
 const dir=mkdtempSync(join(tmpdir(),'stale-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const options={dir,name:'pilot',runs:1,minutes:1440,load:example,context:{...context,query:example().data.query},key:'fake',maxCaptures:1};
 let calls=0;
 const io={clock:()=>now,send:async()=>{
 calls++;return Response.json({...payload,search_parameters:{...payload.search_parameters,q:options.context.query}});
 }};
 await assert.rejects(schedule(options,io),/five-minute/);
 await assert.rejects(schedule(options,io));
 assert.equal(calls,1);
 assert.equal(readdirSync(dir).length,1);
});
