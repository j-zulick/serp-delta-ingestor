import { pathToFileURL } from "node:url";
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { join } from "node:path";
import { parseFeed, investigate, credit, digest, feedUrl } from "../src/rollout-review.mjs";
import { render } from "../src/rollout-report.mjs";

export async function snapshot(source, dir) {
  let bytes;
  if (source === "upstream") {
    const response = await fetch(feedUrl, {signal:AbortSignal.timeout(12000),redirect:"error"});
    if (!response.ok) throw Error("Feed HTTP " + response.status);
    bytes = Buffer.from(await response.arrayBuffer());
  } else bytes = readFileSync(source);
  const count = parseFeed(bytes).length;
  const sha256 = digest(bytes);
  const meta = {format:1, sha256, source:source === "upstream" ? feedUrl : "saved file",
    captured_at:new Date().toISOString(), count, credit};
  mkdirSync(dir,{recursive:true});
  const dest = join(dir, sha256 + ".json");
  if (!existsSync(dest)) writeFileSync(dest, JSON.stringify({...meta, raw:bytes.toString("base64")}), {flag:"wx"});
  loadSnapshot(dest,sha256);
  return dest;
}
export function loadSnapshot(file, expected) {
  const {raw,...meta} = JSON.parse(readFileSync(file));
  const bytes = Buffer.from(raw,"base64");
  if (digest(bytes) !== expected || expected !== meta.sha256) throw Error("Snapshot digest mismatch");
  const rows = parseFeed(bytes);
  if (meta.count !== rows.length || meta.credit !== credit || meta.format !== 1) throw Error("Invalid metadata");
  return {rows,meta};
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [cmd,source,arg,out="output/rollout",snap,pin] = process.argv.slice(2);
  if (cmd === "snapshot") console.log(await snapshot(source,arg ?? "output/snapshots"));
  else {
    if (!["review","demo"].includes(cmd)) throw Error("Use demo, snapshot or review. See docs/rollout.md");
    const demo = cmd === "demo";
    const planBytes = readFileSync(demo ? "fixtures/pad-rollout.json" : source);
    const cases = readFileSync(demo ? "fixtures/search-evidence-delta.json" : arg);
    const plan = JSON.parse(planBytes);
    if (demo && plan.kind!=="fixture") throw Error("Demo requires fixture classification");
    const triage = JSON.parse(cases).citation_triage;
    const {rows,meta} = demo ? {rows:parseFeed(readFileSync("fixtures/rollout-context.json")),meta:null}
      : snap ? loadSnapshot(snap,pin) : {rows:[],meta:null};
    const report = investigate(plan,triage,rows);
    report.inputs = {plan:digest(planBytes),cases:digest(cases),feed:meta,
      context: demo ? "Fictional platform event" : snap ? "Saved feed" : "No external feed supplied"};
    if (demo) {
      const twin = structuredClone(plan);
      for (const d of twin.observations.slice(14)) for (const u of twin.untouched) d.counts[u] -= 18;
      report.alternative = {...investigate(twin,triage,rows),kind:"fixture",scenario:"synthetic comparison"};
    }
    mkdirSync(out,{recursive:true});
    writeFileSync(join(out,"review.json"),JSON.stringify(report,null,2)+"\n");
    writeFileSync(join(out,"review.html"),render(report));
    console.log(report.result, report.metrics.difference, join(out,"review.html"));
  }
}
