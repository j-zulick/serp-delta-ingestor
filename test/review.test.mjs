import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import test from "node:test";
import { searchEditorialReview } from "../src/content-work.mjs";

const read = path => JSON.parse(readFileSync(new URL(`../${path}`, import.meta.url), "utf8"));
const sample = { search: read("fixtures/features.json"), brief: read("fixtures/brief.json") };
const cli = ["bin/review.mjs"];

test("compares saved rankings and AI Overview citations, with exact passages", () => {
  const report = searchEditorialReview(sample);
  assert.equal(report.status, "ready_for_review");
  assert.deepEqual(report.findings.organic.changes.map(change => change.type), ["moved", "entered", "left"]);
  assert.deepEqual(report.findings.citations_added, ["https://search.example/b"]);
  assert.deepEqual(report.findings.citations_removed, ["https://search.example/a"]);
  for (const [index, section] of report.proposal.sections.entries()) {
    assert.ok(section.citations.length);
    for (const citation of section.citations) {
      const records = sample.brief.sections[index].request.feeds.flatMap(feed => feed.records);
      assert.ok(records.some(row => row.id === citation.id &&
        row.text.slice(citation.start, citation.end) === citation.quote));
    }
  }
});

test("holds on changed device context", () => {
  const input = structuredClone(sample);
  input.search.after.context.device = "mobile";
  input.search.after.payload.search_parameters.device = "mobile";
  const report = searchEditorialReview(input);
  assert.equal(report.status, "held");
  assert.equal(report.findings.reason, "context_mismatch");
  assert.deepEqual(report.findings.organic.changes, []);
});

test("holds on partial coverage, unknown AI Overview, or a failed provider response", () => {
  for (const [update, reason] of [
    [input => { input.search.after.coverage = "partial"; }, "incomplete_coverage"],
    [input => { input.search.feature_after = { state: "unknown" }; }, "feature_coverage_unknown"],
    [input => { input.search.after.payload.search_metadata.status = "Error"; }, "incomplete_coverage"],
  ]) {
    const input = structuredClone(sample);
    update(input);
    const report = searchEditorialReview(input);
    assert.equal(report.status, "held");
    assert.equal(report.findings.reason, reason);
    assert.equal("citations_removed" in report.findings, false);
  }
});

test("holds when captures are out of order", () => {
  const input = structuredClone(sample);
  input.search.after.observed_at = input.search.before.observed_at;
  assert.equal(searchEditorialReview(input).findings.reason, "nonincreasing_observation_time");
});

test("keeps ungrounded proposals held even when the search comparison succeeds", () => {
  const input = structuredClone(sample);
  input.brief.sections[0].request.feeds = [];
  const report = searchEditorialReview(input);
  assert.equal(report.findings.status, "compared");
  assert.equal(report.proposal.status, "held_for_evidence");
  assert.equal(report.status, "held");
});

test("CLI demo and JSON stdin match the library and reject malformed input", () => {
  const expected = searchEditorialReview(sample);
  assert.deepEqual(JSON.parse(execFileSync(process.execPath, cli, { encoding: "utf8" })), expected);
  assert.deepEqual(JSON.parse(execFileSync(process.execPath, [...cli, "-"], {
    input: JSON.stringify(sample), encoding: "utf8",
  })), expected);
  const invalid = spawnSync(process.execPath, [...cli, "-"], { input: "{", encoding: "utf8" });
  assert.equal(invalid.status, 2);
  assert.match(invalid.stderr, /Invalid review input/);
});
