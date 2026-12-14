import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {study,decisionPage} from '../src/intelligence.mjs';
import {example} from '../src/study-example.mjs';
import {investigate} from '../src/rollout-review.mjs';
const read=name=>JSON.parse(readFileSync('fixtures/'+name+'.json'));
const run=p=>investigate(p,read('search-evidence-delta').citation_triage);
for(const group of ['changed','untouched']) for(const suffix of ['?utm_source=pilot','#top']){
  test('SD-01 '+group+' '+suffix,()=>{
    const p=read('pad-rollout');
    p.deployments[1].pages=[p[group][0]+suffix];
    assert.equal(run(p).result,'repair_comparison');
  });
}
test('SD-01 preserve product parameters and reject duplicate identities',()=>{
  const p=read('pad-rollout'),u=p.changed[0];
  p.deployments[1].pages=[u+'?variant=1'];
  assert.equal(run(p).result,'investigate_loss');
  p.deployments[1].pages=[u,u+'#foo'];
  assert.throws(()=>run(p),/Duplicate normalized/);
});
test('SD-02 reject unsupported products and inconsistent measurements',()=>{
  const p=read('pad-rollout');assert.throws(()=>run({...p,product:'bing-images'}),/Product/);
  p.observations[0].product='bing-images';assert.throws(()=>run(p),/product/);
});
test('SD-03 prevent relabeling the example',()=>{
  assert.throws(()=>run({...read('pad-rollout'),kind:'observed'}),/Synthetic/);
});
test('The Google study preserves the supported edit, paired comparison and independent evidence',()=>{
  const {report:r,bulk}=study(example());
  assert.equal(r.metrics.difference,-18);
  assert.equal(r.editorial.decision,'propose_edit');
  assert.equal(r.discovery.leads.organic.after.qualifiedPerDay,10);
  assert.equal(r.discovery.ai.after.unknown,1);
  assert.equal(r.discovery.questions[0].label,'hypothesis');
  assert.equal(r.diagnostics.hypotheses.find(h=>h.name==='AI citation change').status,'hold');
  assert.equal(r.discovery.crawl.after.denied_or_limited,7);
  assert.equal(r.discovery.crawl.after.unverified,7);
  assert.equal(bulk.trim().split('\n').length,84);
  assert.doesNotMatch(bulk,/request_id|front-brake-pads/);
});
test('Missing GSC rows block expansion, missing leads suppress rates',()=>{
  const b=example(); b.search.rows.pop(); b.data.outcomes.shift();
  const {report:r}=study(b);assert.equal(r.result,'repair_comparison');
  assert.equal(r.discovery.leads.organic.before.rate,null);
});
test('Conflicting request identities fail, repeated edge rows and origin rows do not inflate counts',()=>{
  const b=example(),r=b.data.requests[0],initial=study(b).bulk;
  b.data.requests.push(r,{...r,layer:'origin'});assert.equal(study(b).bulk,initial);
  b.data.requests.push({...r,status:404});assert.throws(()=>study(b),/conflict/);
});
test('No qualified rate for a zero denominator',()=>{
  const b=example();b.data.outcomes.forEach(x=>{x.sessions=0;x.qualified=0});
  assert.equal(study(b).report.discovery.leads.organic.after.rate,null);
});
test('Incomplete AI answers cannot prove absence or a citation',()=>{
  const b=example();b.data.captures[0].complete=false;
  assert.throws(()=>study(b),/Incomplete/);
});
test('Mixed context, conflicting provenance and mis-scoped outcomes fail',()=>{
  for(const mutate of [b=>b.data.captures[0].country='ca',b=>b.data.outcomes[0].qualified=999,
    b=>b.data.requests[0].kind='observed',b=>b.search.rows[0].product='google-images',
    b=>b.search.query='different']){const b=example();mutate(b);assert.throws(()=>study(b))}
});
test('Inert, escaped report',()=>{
  const b=example();b.data.questions[0].question='<script>test</script>';
  assert.doesNotMatch(decisionPage(study(b).report),/<script>/);
});
test('Reject hidden query filters, property totals and shifted periods',()=>{
  for(const extra of [{dimensionFilterGroups:[{}]},{responseAggregationType:'byProperty'},{endDate:'2025-11-20'}]){
    const b=example();Object.assign(b.search,extra);assert.throws(()=>study(b),/Filtered/);
  }
});
test('Capture panel must match the editorial query and target page',()=>{
  const b=example();b.data.query='wrong'; b.data.captures.forEach(c=>c.query='wrong');
  assert.throws(()=>study(b),/scope/);
  const q=example();q.data.captures[0].url=q.plan.changed[1];assert.throws(()=>study(q),/scope/);
});
test('A fresh ID cannot duplicate an answer or scheduled slot',()=>{
  const b=example();b.data.captures.push({...b.data.captures[0],id:'new'});
  assert.throws(()=>study(b),/Repeated capture/);
  const q=example();q.data.captures[1].reference=q.data.captures[0].reference;assert.throws(()=>study(q),/Repeated capture/);
});
test('SD-04 mixed search rows cannot reverse a decision',()=>{
  for(const extra of [{kind:'observed'},{fixture:false},{synthetic:false}]){
    const b=example();Object.assign(b.search.rows[0],extra);
    assert.throws(()=>study(b),/provenance/);
  }
});
test('SD-05 object filters and nested requests fail closed',()=>{
  for(const extra of [{filters:{query:'different'}},{request:{dimensionFilterGroups:[{}]}}]){
    const b=example();Object.assign(b.search,extra);assert.throws(()=>study(b));
  }
});
test('SD-06 compare a single target even within the same changed group',()=>{
  const b=example();b.data.captures=[1,15].map(i=>b.data.captures[i]);
  assert.equal(study(b).report.discovery.ai.after.cited,1);
  b.data.captures[1].url=b.plan.changed[1];
  assert.throws(()=>study(b),/scope/);
});
test('Equivalent UTC spellings share one capture slot',()=>{
  const b=example(),r=b.data.captures[1];
  b.data.captures.push({...r,id:'other',reference:'other',timestamp:r.timestamp.replace('Z','.000Z')});
  assert.throws(()=>study(b),/Repeated capture/);
});
test('Unsupported nested row metadata is never silently discarded',()=>{
  for(const extra of [{request:{query:'wrong'}},{metadata:{kind:'observed'}},{ctr:{filters:[]}}]){
    const b=example();Object.assign(b.search.rows[0],extra);assert.throws(()=>study(b),/metadata/);
  }
});
