import { mkdir, readFile, writeFile } from "node:fs/promises";
import { searchEditorialReview } from "../src/content-work.mjs";
import { reviewCaptureHistory } from "../src/capture-history.mjs";
import { reviewCitationTriage } from "../src/citation-triage.mjs";
import { createEditorialHandoff } from "../src/editorial-handoff.mjs";
import { createQueueFilters } from "./dashboard/queue.mjs";

const read = path => readFile(new URL(`../${path}`, import.meta.url), "utf8");
const input = {
  search: JSON.parse(await read("fixtures/features.json")),
  brief: JSON.parse(await read("fixtures/brief.json")),
};
const coverage = structuredClone(input);
coverage.search.after.coverage = "partial";
const context = structuredClone(input);
context.search.after.context.device = "mobile";
context.search.after.payload.search_parameters.device = "mobile";
const { history: brakePads } = JSON.parse(await read("fixtures/brake-pad-case.json"));
const reports = JSON.stringify({
  brake_pads: reviewCaptureHistory(brakePads),
  history: reviewCaptureHistory(JSON.parse(await read("fixtures/history.json"))),
  facets: reviewCaptureHistory(JSON.parse(await read("fixtures/faceted-queue.json"))),
  triage: reviewCitationTriage(JSON.parse(await read("fixtures/citation-triage.json")).citation_triage),
  ready: searchEditorialReview(input),
  coverage: searchEditorialReview(coverage),
  context: searchEditorialReview(context),
}).replaceAll("<", "\\u003c");
const [template, style, script] = await Promise.all(
  ["tools/dashboard/template.html", "tools/dashboard/style.css", "tools/dashboard/app.js"].map(read),
);
const html = template
  .replace("<!-- DASHBOARD_STYLE -->", () => `<style>\n${style}</style>`)
  .replace("<!-- DASHBOARD_REPORTS -->", () => `<script type="application/json" id="examples">${reports}</script>`)
  .replace("<!-- DASHBOARD_SCRIPT -->", () => `<script>
const editorialHandoff = (${createEditorialHandoff.toString()})();
const queueFilters = (${createQueueFilters.toString()})();
${script}</script>`);
await mkdir(new URL("../dashboard/", import.meta.url), { recursive: true });
await writeFile(new URL("../dashboard/index.html", import.meta.url), html);
