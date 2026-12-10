import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { compareSnippet, reviewTimeline } from "../src/change-timeline.mjs";
import { reviewCitationTriage } from "../src/citation-triage.mjs";

const { citation_triage: fixture } = JSON.parse(readFileSync(new URL("../fixtures/search-evidence-delta.json", import.meta.url)));
const byId = id => fixture.cases.find(row => row.id === id);

test("Bing query and page counts, a direct capture and an unresolved link lead to different decisions", () => {
  const { cases } = reviewCitationTriage(fixture);
  assert.deepEqual(cases.map(({ id, decision, reason }) => [id, decision, reason]), [
    ["bing-similarity-lead", "investigate", "citation_unverified"],
    ["bing-direct-capture", "propose_edit", "source_backed_gap"],
    ["bing-aggregate-other-page", "hold", "citation_evidence_missing"],
    ["bing-page-observed-zero", "hold", "citation_observed_zero"],
    ["bing-page-count-unknown", "hold", "citation_count_unknown"],
    ["bing-unresolved-link", "hold", "citation_evidence_missing"],
  ]);
  const [lead, direct] = cases;
  assert.deepEqual(lead.citation_evidence.map(({ scope, count }) => [scope, count]), [["page", 9], ["query", 14]]);
  for (const signal of lead.citation_evidence) {
    assert.deepEqual([signal.provider, signal.observed_at, signal.country, signal.surface],
      ["bing-webmaster-tools-ai-performance", "2026-12-02T00:00:00.000Z", "us", "bing-copilot"]);
  }
  assert.equal(direct.item.citation_evidence.citation.id, "copilot-capture-front-brake-pads");
  assert.equal(cases[3].citation_evidence[0].count, 0);
  assert.equal(cases[4].citation_evidence[0].count, null);
});

test("a query count alone or a page count on another surface is not a lead", () => {
  const queryOnly = structuredClone(byId("bing-similarity-lead"));
  queryOnly.citation_evidence.pop();
  delete queryOnly.timeline;
  const otherSurface = structuredClone(byId("bing-similarity-lead"));
  otherSurface.citation_evidence[1].surface = "google-ai-overview";
  delete otherSurface.timeline;
  const cases = reviewCitationTriage({ reviewed_at: fixture.reviewed_at, cases: [queryOnly, { ...otherSurface, id: "other-surface" }] }).cases;
  assert.deepEqual(cases.map(row => row.reason), ["citation_evidence_missing", "citation_evidence_missing"]);
  const legacy = structuredClone(queryOnly);
  legacy.citation_evidence = [{ ...legacy.citation_evidence[0], scope: undefined, keyword: undefined, count: null }];
  assert.throws(() => reviewCitationTriage({ reviewed_at: fixture.reviewed_at, cases: [legacy] }), /Invalid aggregate count/);
});

test("the timeline holds causal attribution with no nearby event, an overlapping rollout and contradictory local evidence", () => {
  const { cases } = reviewCitationTriage(fixture);
  const timelines = cases.filter(row => row.timeline).map(row => row.timeline);
  assert.deepEqual(timelines.map(({ attribution, reason }) => [attribution, reason]), [
    ["held", "no_nearby_event"], ["held", "overlapping_rollout"], ["held", "contradictory_local_evidence"],
  ]);
  assert.deepEqual(timelines.map(row => row.local_evidence?.outcome ?? null), [null, "match", "difference"]);
  assert.equal(timelines[1].nearby_events[0].source_publisher, "Example Vendor Blog");
  assert.equal(cases[1].decision, "propose_edit");
});

test("unavailable or mismatched snippet evidence stays held without changing the timeline reason", () => {
  const { timeline, target_url: url, keyword } = byId("bing-direct-capture");
  const target = { url, keyword, country: "us" };
  const unavailable = reviewTimeline({ ...timeline, snippet: { ...timeline.snippet, source: null } }, target);
  const mismatched = reviewTimeline({ ...timeline, snippet: { ...timeline.snippet,
    capture: { ...timeline.snippet.capture, device: "mobile" } } }, target);
  assert.deepEqual([unavailable.attribution, unavailable.reason, unavailable.local_evidence],
    ["held", "overlapping_rollout", { outcome: "unavailable_source", hold: true }]);
  assert.deepEqual([mismatched.reason, mismatched.local_evidence],
    ["overlapping_rollout", { outcome: "context_mismatch", hold: true, mismatched: ["device"] }]);
  const early = reviewTimeline({ ...timeline, snippet: undefined, events: [{ ...timeline.events[0], start_date: "2026-11-25" }] }, target);
  assert.deepEqual([early.attribution, early.reason], ["held", "contradictory_local_evidence"]);
});

test("a snippet for another page, query or market is held and cannot contradict the timeline", () => {
  const foreign = structuredClone(fixture);
  const row = foreign.cases.find(entry => entry.id === "bing-direct-capture");
  const other = "https://unrelated.example/blog/other-page";
  row.timeline.snippet.request.url = other;
  row.timeline.snippet.capture.results[0] = { url: other, title: "Other page", snippet: "Something else entirely." };
  const held = reviewCitationTriage(foreign).cases.find(entry => entry.id === "bing-direct-capture");
  assert.equal(held.target_url, "https://garage.example/guides/front-brake-pads");
  assert.deepEqual([held.decision, held.timeline.reason, held.timeline.local_evidence],
    ["propose_edit", "overlapping_rollout", { outcome: "off_target", hold: true, mismatched: ["url"] }]);
  const { timeline, target_url: url, keyword } = byId("bing-direct-capture");
  const target = { url, keyword, country: "us" };
  const snippet = timeline.snippet;
  const query = reviewTimeline({ ...timeline, snippet: { ...snippet, request: { ...snippet.request, query: "rear brake pads" } } }, target);
  const market = reviewTimeline({ ...timeline, snippet: { ...snippet, request: { ...snippet.request, market: "gb" } } }, target);
  assert.deepEqual([query.reason, query.local_evidence.mismatched, market.reason, market.local_evidence.mismatched],
    ["overlapping_rollout", ["query"], "overlapping_rollout", ["market"]]);
  const onTarget = reviewTimeline({ ...timeline, snippet: { ...snippet, capture: { ...snippet.capture,
    results: [{ ...snippet.capture.results[0], snippet: "Something else entirely." }] } } }, target);
  assert.deepEqual([onTarget.reason, onTarget.local_evidence], ["contradictory_local_evidence", { outcome: "difference", hold: false, fields: ["snippet"] }]);
});

test("the ported snippet comparison keeps the S01 outcomes", () => {
  const url = "https://garage.example/guides/rear-brake-pads";
  const req = { url, query: "rear brake pad replacement", market: "US", locale: "en-US", device: "mobile",
    observed_at: "2026-11-30T15:00:00Z", source_revision: "demo-rear-r1" };
  const src = { revision: "demo-rear-r1", title: "Rear Brake Pads: A Garage Guide", description: "Check rotor thickness before fitting new pads." };
  const cap = (over = {}) => ({ query: req.query, market: "US", locale: "en-US", device: "mobile", observed_at: req.observed_at,
    coverage: "complete", results: [{ url, title: src.title, snippet: src.description }], ...over });
  assert.equal(compareSnippet(req, cap(), src).outcome, "match");
  assert.deepEqual(compareSnippet(req, cap({ results: [{ url, title: src.title, snippet: "Pads wear unevenly." }] }), src),
    { outcome: "difference", hold: false, fields: ["snippet"] });
  assert.equal(compareSnippet(req, cap({ results: [{ url: "https://other.example/pads", title: "x", snippet: "y" }] }), src).outcome,
    "wrong_first_result");
  assert.equal(compareSnippet(req, cap(), null).outcome, "unavailable_source");
  assert.deepEqual(compareSnippet(req, cap({ device: "desktop" }), src).mismatched, ["device"]);
  assert.deepEqual(compareSnippet(req, cap(), { ...src, revision: "demo-rear-r2" }).mismatched, ["source_revision"]);
  assert.equal(compareSnippet(req, cap({ coverage: "partial" }), src).outcome, "hold_insufficient_coverage");
});
