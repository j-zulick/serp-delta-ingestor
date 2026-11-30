import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import test from "node:test";
import { workflow } from "../src/agent-workflow.mjs";
import { reviewCaptureHistory } from "../src/capture-history.mjs";
import { digest } from "../src/agent-harness/json.mjs";

const historyFixture = async () => (await workflow.historyDemo()).history;
const byDecision = (queue, decision) => queue.items.find(item => item.decision === decision);
const loadSerpVet = () => JSON.parse(readFileSync(new URL("../fixtures/serpvet-history.json", import.meta.url)));
const cli = (args, input) => JSON.parse(execFileSync(process.execPath, args, {
  ...(input !== undefined && { input: JSON.stringify(input) }), encoding: "utf8", timeout: 15_000,
}));

test("history demo yields an evidence-backed review, an isolated watch, and a coverage hold", async () => {
  const history = await historyFixture();
  const queue = reviewCaptureHistory(history);
  assert.deepEqual(queue.counts, { review: 1, watch: 1, needs_another_capture: 1 });
  const review = byDecision(queue, "review");
  assert.equal(review.reason, "sustained_change");
  assert.deepEqual(review.capture_ids, ["inspection-1", "inspection-2", "inspection-3"]);
  assert.equal(review.counts.comparable_pairs, 2);
  assert.equal(review.approval.status, "pending_human_review");
  const section = review.proposal.sections[0];
  assert.match(section.before_text, /Check the mirror/);
  assert.equal(section.proposed_text, section.citations[0].quote);
  assert.ok(section.citations[0].url);
  assert.ok(review.signals.some(signal => signal.direction === "improved" && signal.count === 2));
  assert.ok(review.signals.some(signal => signal.kind === "ai_overview" && signal.direction === "added" && signal.count === 2));
  assert.equal(byDecision(queue, "watch").reason, "isolated_change");
  assert.ok(byDecision(queue, "watch").signals.every(signal => signal.count === 1));
  assert.equal(byDecision(queue, "needs_another_capture").reason, "unknown_ai_overview_coverage");
  assert.deepEqual(reviewCaptureHistory({ ...history, captures: [...history.captures].reverse() }), queue);
});

test("deduplicates repeated capture IDs and alias IDs without dropping independent identical observations", async () => {
  const { captures: [a, b, c] } = await historyFixture();
  const duplicate = { ...b, id: "zz-alias" };
  const onlyTwo = reviewCaptureHistory({ captures: [b, a, duplicate, b] }).items[0];
  assert.equal(onlyTwo.counts.duplicates, 2);
  assert.equal(onlyTwo.counts.captures, 2);
  assert.equal(onlyTwo.decision, "needs_another_capture");
  const withThird = reviewCaptureHistory({ captures: [b, a, c, duplicate] }).items[0];
  assert.equal(withThird.counts.captures, 3);
  assert.equal(withThird.decision, "review");
  assert.throws(() => reviewCaptureHistory({ captures: [a, { ...b, id: a.id }] }), /Conflicting reuse/);
});

test("groups every supplied context dimension and does not mix recorded and unrecorded sessions", async () => {
  const { captures: [base] } = await historyFixture();
  const inputs = [
    base,
    ...Object.entries({
      query: "other query", engine: "bing", provider: "other", device: "mobile",
      location: null, market: "ca", language: "fr", depth: 4, session: "signed_in",
    }).map(([key, value]) => ({ ...base, id: "other-" + key, context: { ...base.context, [key]: value } })),
    { ...base, id: "session-missing", context: { ...base.context, session: undefined } },
  ];
  const queue = reviewCaptureHistory({ captures: inputs });
  assert.equal(queue.items.length, inputs.length);
  assert.ok(queue.items.every(item => item.counts.captures === 1 && item.reason === "insufficient_observations"));
});

test("blocks simultaneous conflicting captures and uses the latest window instead of skipping coverage gaps", async () => {
  const { captures: [a, b, c] } = await historyFixture();
  const conflicting = { ...b, id: "conflicting", results: a.results };
  assert.equal(reviewCaptureHistory({ captures: [a, b, c, conflicting] }).items[0].reason, "conflicting_capture_time");
  const gap = { ...c, id: "gap", observed_at: "2000-01-04T12:00:00Z", coverage: "partial" };
  const item = reviewCaptureHistory({ captures: [a, b, c, gap] }).items[0];
  assert.equal(item.reason, "incomplete_organic_coverage");
  assert.deepEqual(item.capture_ids, [b.id, c.id, gap.id]);
  assert.equal(item.counts.organic_comparisons, 1);
  assert.equal(item.counts.ai_overview_comparisons, 2);
});

test("verified AI Overview absence can establish removals while unknown citation coverage cannot", async () => {
  const { captures: [a, b, c] } = await historyFixture();
  a.feature = { state: "observed", links: ["https://search.example/old"] };
  b.feature = c.feature = { state: "absent" };
  const removed = reviewCaptureHistory({ captures: [a, b, c] }).items[0];
  assert.ok(removed.signals.some(signal => signal.direction === "removed" && signal.count === 2));
  for (const feature of [undefined, { state: "unknown" }, { state: "observed" }]) {
    const held = reviewCaptureHistory({ captures: [a, b, { ...c, feature }] }).items[0];
    assert.equal(held.reason, "unknown_ai_overview_coverage");
    assert.equal(held.comparisons[1].ai_overview.status, "held");
    assert.deepEqual(held.comparisons[1].ai_overview.removed, []);
    assert.equal(held.counts.organic_comparisons, 2);
  }
});

test("a search signal without excerpt support cannot become an approved editorial draft", async () => {
  const { captures, briefs } = await historyFixture();
  const unbriefed = byDecision(reviewCaptureHistory({ captures }), "review");
  assert.equal(unbriefed.approval.status, "held_for_evidence");
  assert.equal(unbriefed.proposal, null);
  briefs[0].brief.sections[0].request.feeds = [];
  const incomplete = byDecision(reviewCaptureHistory({ captures, briefs }), "review");
  assert.equal(incomplete.approval.status, "held_for_evidence");
  assert.equal(incomplete.proposal.sections[0].proposed_text, undefined);
});

test("SerpVet history metadata holds by itself and supplied saved rows preserve engine rank and session", () => {
  const { history } = loadSerpVet();
  const queue = reviewCaptureHistory(history);
  const [item] = queue.items;
  assert.equal(item.decision, "review");
  assert.equal(item.context.session, "signed_out");
  assert.equal(item.context.location, null);
  assert.deepEqual(item.capture_ids, ["serpvet-41", "serpvet-42", "serpvet-43"]);
  assert.equal(item.comparisons[0].organic.changes[0].after, 1);
  assert.deepEqual(item.comparisons[0].ai_overview.removed, ["https://search.example/overview"]);
  const { evidence, ...metadata } = history.serpvet;
  const held = reviewCaptureHistory({ serpvet: metadata }).items[0];
  assert.equal(held.reason, "incomplete_organic_coverage");
  assert.ok(held.captures.every(capture => capture.coverage === "unavailable" && capture.feature.state === "unknown"));
  const wrong = { ...metadata, evidence: [{ ...evidence[0], id: 44 }] };
  assert.throws(() => reviewCaptureHistory({ serpvet: wrong }), /no matching history row/);
});

test("history accepts saved SerpApi envelopes and separates device and session context", async () => {
  const { search } = await workflow.demo();
  const before = { ...search.before, id: "first", context: { ...search.before.context, session: "signed_out" }, feature: search.feature_before };
  const after = { ...search.after, id: "second", context: { ...search.after.context, session: "signed_out" }, feature: search.feature_after };
  const next = { ...after, id: "third", observed_at: "2026-11-26T12:00:00Z" };
  const [item] = reviewCaptureHistory({ captures: [before, after, next] }).items;
  assert.equal(item.decision, "review");
  assert.ok(item.comparisons.every(pair => pair.organic.status === "compared"));
  const separate = reviewCaptureHistory({ captures: [
    before, after, { ...next, context: { ...next.context, session: "signed_in" } },
  ] });
  assert.equal(separate.counts.needs_another_capture, 2);
  const wrong = structuredClone(next);
  wrong.payload.search_parameters.device = "mobile";
  const held = reviewCaptureHistory({ captures: [before, after, wrong] }).items[0];
  assert.equal(held.reason, "provider_context_mismatch");
  assert.equal(held.captures.at(-1).coverage, "unavailable");
});

test("CLI and unchanged MCP tool produce the same portable history report", async () => {
  const fromCLI = cli(["tools/agent.mjs", "--history-demo"]);
  const input = { history: await historyFixture() };
  assert.equal(fromCLI.status, "queue_ready");
  assert.equal(fromCLI.result_sha256, digest(fromCLI.result));
  assert.deepEqual(cli(["bin/review.mjs", "-"], input), fromCLI.result);
  assert.deepEqual(cli(["tools/agent.mjs", "-"], input).result, fromCLI.result);
  const _meta = { "io.modelcontextprotocol/protocolVersion": "2026-07-28" };
  const reply = execFileSync(process.execPath, ["tools/agent.mjs", "--mcp"], {
    input: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call",
      params: { _meta, name: "review_serp_editorial", arguments: { input } } }) + "\n",
    encoding: "utf8", timeout: 15_000,
  });
  const response = JSON.parse(reply);
  assert.equal(response.result.isError, false);
  assert.deepEqual(JSON.parse(response.result.content[0].text).result, fromCLI.result);
});
