import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { investigate, parseFeed, digest } from "../src/rollout-review.mjs";
import { snapshot, loadSnapshot } from "../bin/investigate.mjs";
import { render } from "../src/rollout-report.mjs";

const read = name => JSON.parse(readFileSync("fixtures/"+name+".json"));
const plan = () => read("pad-rollout");
const triage = read("search-evidence-delta").citation_triage;
const events = read("rollout-context");
const run = (p,e=events) => investigate(p,triage,e);
const shift = (p,urls,by,begin=14,end=21) => {
  for (const row of p.observations.slice(begin,end)) for (const u of urls) row.counts[u]+=by;
};

test("Frozen groups give a descriptive loss while the documented edit remains eligible", () => {
  const r = run(plan());
  assert.deepEqual(r.metrics.changes,[-20,-2]);
  assert.equal(r.metrics.difference,-18);
  assert.equal(r.metrics.flags.length,7);
  assert.equal(r.result,"investigate_loss");
  assert.equal(r.editorial.decision,"propose_edit");
  assert.equal(r.attribution,"held");
  assert.deepEqual(run(plan(),[]).editorial,r.editorial);
});
test("Same drop across the site cancels", () => {
  const p=plan(); shift(p,p.untouched,-18);
  assert.equal(run(p).result,"monitor");
  assert.equal(run(p).metrics.difference,0);
});
test("Gain requires replication", () => {
  const p=plan(); shift(p,p.changed,30);
  assert.equal(run(p).result,"validate_gain");
});
test("A noisy baseline increases the daily alert threshold", () => {
  const p=plan();
  for (let i=0;i<14;i++) shift(p,p.changed,i%2?10:-10,i,i+1);
  assert.ok(run(p).metrics.threshold>18);
  assert.equal(run(p).metrics.flags.length,0);
});
test("A drifting comparison group blocks the recommendation", () => {
  const p=plan(); shift(p,p.untouched,7,7,14);
  assert.equal(run(p).result,"repair_comparison");
});
test("Partial tracking stays held even with numeric inputs", () => {
  assert.equal(run({...plan(),coverage:"partial"}).result,"repair_comparison");
});
test("A missing day or null does not turn into zero", () => {
  const p=plan(); p.observations.pop(); p.observations[1].counts[p.changed[0]]=null;
  assert.equal(run(p).metrics.missing.length,2);
  assert.equal(run(p).metrics.difference,null);
  assert.equal(run(p).result,"repair_comparison");
});
test("Zero is a measurement, negative and duplicate observations fail", () => {
  const p=plan(); const row=p.observations[20];
  row.counts[p.changed[0]]=0; assert.deepEqual(run(p).metrics.missing,[]);
  row.counts[p.changed[0]]=-1; assert.throws(()=>run(p),/Invalid clicks/);
  const q=plan(); q.observations.push(q.observations[0]);
  assert.throws(()=>run(q),/duplicate date/);
});
test("Reject mixed markets, platforms and overlapping groups", () => {
  const p=plan(); p.untouched[1]=p.changed[0]; assert.throws(()=>run(p),/distinct/);
  const q=plan(); q.observations[1].country="ca"; assert.throws(()=>run(q),/scope/);
  assert.throws(()=>run({...plan(),platform:"google"}),/platform/);
});
test("Separate unrelated releases from contaminated pages and concurrent edits", () => {
  const p=plan(); p.deployments[1].pages=[p.changed[0],p.untouched[1]];
  assert.equal(run(p).holds.length,2);
  assert.equal(run(p).result,"repair_comparison");
  p.deployments[0].pages.pop(); assert.throws(()=>run(p),/Launch/);
});
test("Require the same case URL and capture period", () => {
  const p=plan(); p.changed[0]="https://garage.example/other";
  assert.throws(()=>run(p),/case/);
  assert.throws(()=>run({...plan(),launch_date:"2025-11-21"}),/window/);
});
test("External dates cannot grant edit permission, including an event added after the study", () => {
  const e={...events[0],added_date:"2026-12-10",date_precision:"week"};
  const p={...plan(),case_id:"bing-similarity-lead"};
  const r=run(p,[e]); assert.equal(r.editorial.decision,"investigate");
  assert.equal(r.context[0].retrospective,true);
  assert.equal(r.context[0].timing,"approximate");
  assert.equal(r.result,run(p,[]).result);
});
test("Exclude off-market, other product and out-of-window events", () => {
  for(const delta of [{regions:["CA"]},{products:["bing-api"]},{platforms:["google"]},
    {start_date:"2026-10-01",end_date:null}]) assert.equal(run(plan(),[{...events[0],...delta}]).context.length,0);
});
test("Reject unsafe URLs, duplicate ids and invalid dates", () => {
  for(const delta of [{source_url:"javascript:alert(1)"},{start_date:"2026-02-30"},{event_id:42}])
    assert.throws(()=>parseFeed(JSON.stringify([{...events[0],...delta}])));
  assert.throws(()=>parseFeed(JSON.stringify([...events,...events])),/duplicate/);
});
test("Escape external content and avoid loading scripts", () => {
  const r=run(plan(),[{...events[0],title:"<script>bad()</script>"}]);
  const page=render({...r,inputs:{context:"test"}});
  assert.ok(page.includes("&lt;script&gt;")); assert.ok(!page.includes("<script"));
});
test("Snapshot replay pins exact bytes and fails on tampering",async t=>{
  const dir=mkdtempSync(join(tmpdir(),"rollout-"));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const src="fixtures/rollout-context.json", pin=digest(readFileSync(src));
  const file=await snapshot(src,dir);
  assert.equal(await snapshot(src,dir),file);
  assert.throws(()=>loadSnapshot(file,"wrong"),/digest/);
  const args=["bin/investigate.mjs","review","fixtures/pad-rollout.json","fixtures/search-evidence-delta.json",dir,file,pin];
  execFileSync(process.execPath,args);
  const out=()=>readFileSync(join(dir,"review.json"),"utf8");
  const first=out(); execFileSync(process.execPath,args); assert.equal(out(),first);
  const record=JSON.parse(readFileSync(file)); record.raw="AA==";
  writeFileSync(file,JSON.stringify(record));
  assert.throws(()=>loadSnapshot(file,pin),/digest/);
});
