import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { reviewCaptureHistory } from "../src/capture-history.mjs";

const read = name => JSON.parse(readFileSync(new URL("../fixtures/" + name + ".json", import.meta.url), "utf8"));

test("the four brake-pad inputs lead to a supported proposal, evidence holds, and an exclusion", () => {
  const { history } = read("brake-pad-case");
  const keywords = read("brake-pad-keywords");
  const queue = reviewCaptureHistory(history);
  assert.deepEqual(queue.counts, { review: 1, watch: 1, needs_another_capture: 1 });
  const item = queue.items.find(row => row.context.query === keywords.keywords[0].query);
  assert.equal(item.proposal.schema.url, keywords.target_url);
  const signal = item.signals.find(row => row.kind === "ai_overview" && row.direction === "added");
  assert.equal(signal.url, keywords.target_url);
  assert.deepEqual(signal.capture_ids, ["pads-2", "pads-3"]);
  assert.ok(item.comparisons.every(pair => pair.organic.changes.length === 0));
  for (const { query } of keywords.keywords.slice(1)) {
    assert.ok(item.opportunities.find(row => row.text === query)?.capture_ids.length);
  }
  assert.deepEqual(item.opportunities.map(row => row.disposition),
    ["eligible", "requires_source", "requires_source", "out_of_scope"]);
  assert.equal(item.proposal.sections.length, 1);
  const [section] = item.proposal.sections;
  assert.equal(section.proposed_text, section.citations[0].quote);
  assert.equal(queue.items.find(row => row.decision === "needs_another_capture").reason, "unknown_ai_overview_coverage");
});

test("a configured question absent from the decision captures cannot trigger a proposal", () => {
  const { history } = read("brake-pad-case");
  for (const capture of history.captures) {
    delete capture.feature.questions;
  }
  const [item] = reviewCaptureHistory(history).items;
  assert.equal(item.decision, "review");
  assert.equal(item.opportunities[0].disposition, "not_observed");
  assert.equal(item.approval.status, "held_for_evidence");
  assert.equal(item.proposal, null);
});
