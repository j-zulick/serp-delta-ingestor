import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { reviewCitationTriage } from "../src/citation-triage.mjs";
import { createEditorialHandoff } from "../src/editorial-handoff.mjs";

const { citation_triage: fixture } = JSON.parse(readFileSync(new URL("../fixtures/citation-triage.json", import.meta.url)));

function editCase(change) {
  const input = structuredClone(fixture);
  change(input.cases[0], input);
  return reviewCitationTriage(input).cases[0];
}

test("saved citation, provider lead and unavailable score lead to different decisions", () => {
  const { cases } = reviewCitationTriage(fixture);
  assert.deepEqual(cases.map(({ decision, reason }) => [decision, reason]), [
    ["propose_edit", "source_backed_gap"],
    ["investigate", "citation_unverified"],
    ["hold", "coverage_unknown"],
  ]);
  assert.equal(cases[0].item.approval.status, "pending_human_review");
  assert.deepEqual(cases[0].coverage.competitor_pages.map(page => page.score), [70, 80, null]);
  assert.equal(cases[0].item.proposal.sections[0].citations[0].quote, cases[0].item.proposal.sections[0].proposed_text);
  assert.equal(cases[1].item, null);
  assert.equal(cases[2].coverage.target_score, null);
  assert.equal(cases[2].item, null);
  assert.equal(editCase(row => { row.content_helper.response.topics[0].target.score = 0; }).decision, "propose_edit");
});

test("coverage has to match the target and be contemporaneous with the review", () => {
  assert.equal(editCase(row => { row.content_helper.country = "gb"; }).reason, "coverage_context_mismatch");
  assert.equal(editCase(row => { row.content_helper.response.topics[0].target.url = "https://cycle-storage.example/other"; }).reason,
    "coverage_context_mismatch");
  assert.equal(editCase(row => { row.content_helper.response.topics[0].serp_date = "2026-10-02"; }).reason, "coverage_stale");
  assert.equal(editCase(row => { row.content_helper.response.topics[0].serp_date = "2026-12-03"; }).reason, "coverage_stale");
  assert.equal(editCase(row => { row.content_helper.response.topics[0].target.score = 90; }).reason, "coverage_gap_not_shown");
});

test("the saved response must show the exact URL in the matching context", () => {
  assert.equal(editCase(row => { row.citation_evidence[0].surface = "bing-copilot"; }).reason, "citation_evidence_missing");
  assert.equal(editCase(row => { row.citation_evidence[0].observed_at = "2026-10-02T10:00:00Z"; }).reason, "citation_evidence_missing");
  assert.equal(editCase(row => { row.citation_evidence[0].feature.links = [row.target_url + "/other"]; }).reason,
    "citation_evidence_missing");
  assert.equal(editCase(row => { row.citation_evidence[0].feature = { state: "unknown" }; }).reason, "citation_evidence_missing");
});

test("citation and coverage require a matching revision with a supporting passage", () => {
  assert.equal(editCase(row => { row.target_revision = "another-revision"; }).reason, "target_revision_mismatch");
  assert.equal(editCase(row => { delete row.brief; }).reason, "source_passage_missing");
  assert.equal(editCase(row => { row.brief.sections[0].request.feeds = []; }).reason, "source_passage_missing");
});

test("evidence replays once and conflicting IDs are rejected", () => {
  const result = editCase((row, input) => {
    row.citation_evidence.push(structuredClone(row.citation_evidence[0]));
    input.cases.push(structuredClone(row));
  });
  assert.deepEqual(result, reviewCitationTriage(fixture).cases[0]);
  assert.throws(() => editCase(row => {
    row.citation_evidence.push({ ...row.citation_evidence[0], capture_ref: "https://captures.example/conflicting-ref" });
  }), /Conflicting reuse of a citation evidence ID/);
  assert.throws(() => editCase((row, input) => {
    input.cases.push({ ...row, topic: "Different topic" });
  }), /Conflicting reuse of a triage case ID/);
});

test("the editorial receipt binds the coverage, citation and supporting source", async () => {
  const item = reviewCitationTriage(fixture).cases[0].item;
  const handoff = createEditorialHandoff();
  const receipt = await handoff.record(item, { decision: "approve", reviewer: "Fixture editor", rationale: "Exact passage matches." });
  assert.match(receipt.evidence_sha256, /^[a-f0-9]{64}$/);
  assert.equal((await handoff.replay(item, receipt)).sections[0].text, item.proposal.sections[0].proposed_text);
  for (const change of [
    row => { row.content_helper.response.topics[0].target.score = 25; },
    row => { row.content_helper.response.topics[0].pages[0].score = 71; },
    row => { row.citation_evidence[0].capture_ref = "https://captures.example/changed"; },
    row => { row.brief.sections[0].request.feeds[0].records[0].url = "https://manuals.example/another"; },
  ]) {
    await assert.rejects(handoff.replay(editCase(change).item, receipt), /bound evidence changed/);
  }
  const legacy = structuredClone(item);
  delete legacy.citation_evidence;
  await assert.rejects(handoff.replay(legacy, receipt), /bound evidence changed/);
});

test("the CLI and read-only MCP review tool return the same citation triage report", () => {
  const input = { citation_triage: fixture };
  const run = (args, data) => JSON.parse(execFileSync(process.execPath, args, {
    input: JSON.stringify(data) + "\n", encoding: "utf8", timeout: 15_000,
  }));
  const cli = run(["bin/review.mjs", "-"], input);
  const agent = run(["tools/agent.mjs", "-"], input);
  const response = run(["tools/agent.mjs", "--mcp"], {
    jsonrpc: "2.0", id: 1, method: "tools/call",
    params: { _meta: { "io.modelcontextprotocol/protocolVersion": "2026-07-28" },
      name: "review_serp_editorial", arguments: { input } },
  });
  assert.equal(response.result.isError, false);
  assert.deepEqual(cli, agent.result);
  assert.deepEqual(JSON.parse(response.result.content[0].text).result, cli);
});
