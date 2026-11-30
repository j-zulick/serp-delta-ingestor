import assert from "node:assert/strict";
import test from "node:test";
import { workflow } from "../src/agent-workflow.mjs";
import { runWorkflow } from "../src/agent-harness/run.mjs";

import { searchEditorialReview } from "../src/content-work.mjs";

test("independent review workers preserve the comparison and stop on mismatched captures", async () => {
  const request = await workflow.demo();
  const expected = searchEditorialReview(request);
  const ready = await runWorkflow(workflow, request);
  const { review, ...report } = ready.result;
  assert.deepEqual(report, expected);
  assert.equal(review.status, "pending_human_review");
  assert.match(review.artifact_sha256, /^[a-f0-9]{64}$/);
  assert.deepEqual(ready.trace.map(row => row.stage), [1, 1]);
  request.search.after.context.device = "mobile";
  request.search.after.payload.search_parameters.device = "mobile";
  const held = await runWorkflow(workflow, request);
  assert.equal(held.status, "held");
  assert.equal(held.result.review.status, "held");
  assert.equal(held.result.findings.reason, "context_mismatch");
});

test("holds with a dashboard-readable reason when saved citation coverage is missing", async () => {
  for (const removeCoverage of [
    search => { delete search.feature_after; },
    search => { delete search.feature_after.links; },
  ]) {
    const input = await workflow.demo();
    removeCoverage(input.search);
    const held = await runWorkflow(workflow, input);
    assert.equal(held.status, "held");
    assert.deepEqual(held.result.review, { status: "held" });
    assert.equal(held.result.findings.reason, "feature_coverage_unknown");
    assert.equal("citations_removed" in held.result.findings, false);
  }
});

test("holds when the saved provider context contradicts the declared context", async () => {
  const input = await workflow.demo();
  input.search.after.payload.search_parameters.device = "mobile";
  const held = await runWorkflow(workflow, input);
  assert.deepEqual(held.result.review, { status: "held" });
  assert.equal(held.result.findings.reason, "context_mismatch");
  assert.deepEqual(held.result.findings.organic.changes, []);
});

test("holds when a saved response marked successful has no organic result list", async () => {
  const input = await workflow.demo();
  delete input.search.after.payload.organic_results;
  const held = await runWorkflow(workflow, input);
  assert.deepEqual(held.result.review, { status: "held" });
  assert.equal(held.result.findings.reason, "incomplete_coverage");
  assert.deepEqual(held.result.findings.organic.changes, []);
});
