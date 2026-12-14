import { test } from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {diagnose,exampleSearch} from "../src/search-diagnostics.mjs";
const plan = {...JSON.parse(readFileSync("fixtures/pad-rollout.json")),platform:"google",product:"google-search"};
const fixture = () => exampleSearch(plan);

test("Daily page adapter weights position by impressions and keeps hypotheses independent",()=>{
  const input=fixture();
  const result=diagnose(input,plan);
  assert.equal(result.coverage.received,168);
  assert.equal(result.coverage.complete,true);
  assert.deepEqual(result.totals.changed.before,{clicks:2800,impressions:28000,position:5,ctr:0.1,cells:56});
  assert.equal(result.totals.changed.after.ctr,0.08);
  assert.equal(result.difference,-18);
  assert.equal(result.observations[20].counts[plan.changed[0]],80);
  assert.deepEqual(result.hypotheses.map(h=>h.status),["investigate","investigate","no_signal","investigate"]);
  assert.equal(result.attribution,"held");
  assert.deepEqual(diagnose({...input,rows:input.rows.toReversed()},plan),result);
});
test("A missing cell remains unknown",()=>{
  const input=fixture();input.rows.pop();
  const r=diagnose(input,plan);
  assert.equal(r.coverage.missing.length,1);
  assert.equal(r.observations[20].counts[plan.untouched[1]],null);
  assert.equal(r.difference,null);
  assert.ok(r.hypotheses.every(h=>h.status==="hold"));
  assert.equal(diagnose({...fixture(),coverage:"partial"},plan).coverage.complete,false);
});
test("Zero impressions do not manufacture a measured click rate",()=>{
  const input=fixture();
  for (const r of input.rows) Object.assign(r,{clicks:0,impressions:0,position:null});
  const r=diagnose(input,plan);
  assert.equal(r.totals.changed.before.ctr,null);
  assert.equal(r.totals.changed.before.position,null);
  assert.equal(r.observations[0].counts[plan.changed[0]],0);
  assert.ok(r.hypotheses.every(h=>h.status==="hold"));
});
test("A broad impression drop triggers a demand investigation on comparable daily rates",()=>{
  const input=fixture();
  for(const r of input.rows) if(r.keys[0]>=plan.launch_date) r.impressions*=0.8;
  assert.equal(diagnose(input,plan).hypotheses[2].status,"investigate");
});
test("Reject scope, device, dimension, duplicate and metric faults",()=>{
  for(const [i,value] of ["2020-01-01","https://other.example/","can","TABLET"].entries()){
    const input=fixture();input.rows[0].keys[i]=value;assert.throws(()=>diagnose(input,plan),/scope/);
  }
  const input=fixture();input.rows.push(input.rows[0]);assert.throws(()=>diagnose(input,plan),/Duplicate/);
  assert.throws(()=>diagnose({...fixture(),dimensions:["date"]},plan),/daily/);
  assert.throws(()=>diagnose({...fixture(),kind:"observed"},plan),/label/);
  const bad=fixture();bad.rows[0].clicks=900;assert.throws(()=>diagnose(bad,plan),/metrics/);
  assert.throws(()=>diagnose(fixture(),{...plan,platform:"bing"}),/Google/);
});
test("Held or unstable rollout comparisons never imply an impact",()=>{
  const p=structuredClone(plan);
  p.deployments[1].pages=[p.untouched[0]];
  const result=diagnose(fixture(),p);
  assert.equal(result.difference,null);
  assert.equal(result.hypotheses[3].status,"hold");
  const input=fixture();
  input.rows.slice(0,56).filter(r=>p.changed.includes(r.keys[1])).forEach(r=>r.clicks+=8);
  assert.equal(diagnose(input,plan).difference,null);
});
test("Device rows reconcile with each cohort and preserve unavailable ratios",()=>{
  const input=fixture();
  const {totals,totalsByDevice:{MOBILE,DESKTOP}}=diagnose(input,plan);
  assert.deepEqual(MOBILE.changed.before,{clicks:1680,impressions:21000,ctr:0.08,position:4,cells:28});
  assert.deepEqual(DESKTOP.changed.after,{clicks:420,impressions:3500,ctr:0.12,position:10,cells:14});
  for(const group of ["changed","untouched"]) for(const window of ["before","after"])
    for(const field of ["clicks","impressions","cells"])
      assert.equal(MOBILE[group][window][field]+DESKTOP[group][window][field],totals[group][window][field]);
  for(const row of input.rows) if (row.keys[3]==="DESKTOP")
    Object.assign(row,{impressions:0,clicks:0,position:null});
  const segment=diagnose(input,plan).totalsByDevice.DESKTOP.changed.before;
  assert.equal(segment.ctr,null);
  assert.equal(segment.position,null);
});
test("Deployment and page lists reject alternate URL spellings before comparison",()=>{
  const u=plan.untouched[0];
  for(const alias of [u.replace("/guides","/tmp/../guides"),u.replace("/guides","/%2e/guides"),
    u.replace("garage","GARAGE"),u.replace("example","example:443"),u+"#intro",u+"?utm_source=home",
    u.replace("guides","%67uides"),u.replace("guides","%2567uides"),u.replace("-","%2D"),
    u.replace("/guides","//guides"),u+"/"]){
    const p=structuredClone(plan);
    p.deployments[1].pages=[alias];
    assert.throws(()=>diagnose(fixture(),p),/canonical/);
    assert.throws(()=>exampleSearch({...plan,untouched:[alias,plan.untouched[1]]}),/canonical/);
  }
});
