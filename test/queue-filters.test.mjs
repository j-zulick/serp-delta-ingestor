import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
import test from "node:test";
import { reviewCaptureHistory } from "../src/capture-history.mjs";
import { createQueueFilters } from "../tools/dashboard/queue.mjs";

const input = JSON.parse(await readFile(new URL("../fixtures/faceted-queue.json", import.meta.url), "utf8"));
const queue = reviewCaptureHistory(input);
const filters = createQueueFilters();
const rows = filters.index(queue.items);
const byQuery = query => rows.find(row => row.item.context.query === query);

test("coverage uses only the decision window and keeps unknown evidence distinct", () => {
  assert.equal(byQuery("winter inspection").values.coverage, "mixed");
  assert.equal(byQuery("winter manual").values.coverage, "absent");
  assert.equal(byQuery("dashboard lights").values.coverage, "unknown");
  assert.equal(byQuery("tire rotation").values.coverage, "observed");
  const item = byQuery("tire rotation").item;
  assert.equal(filters.index([{ ...item, capture_ids: ["missing"] }])[0].values.coverage, "unknown");
});

test("text, OR within a group and AND across groups leave disjunctive counts", () => {
  const selected = { decision: new Set(["review", "watch"]), device: new Set(["mobile"]) };
  const result = filters.filter(rows, "  WINTER example ", selected);
  assert.deepEqual(result.items.map(item => item.context.query), ["winter manual"]);
  assert.deepEqual(Object.fromEntries(result.facets.device), { desktop: 1, mobile: 1 });
  assert.equal(result.facets.decision.get("review"), 0);
  assert.equal(result.facets.decision.get("watch"), 1);
  assert.equal(result.facets.coverage.get("absent"), 1);
  assert.equal(result.facets.coverage.get("mixed"), 0);
  assert.equal(filters.filter(rows, "unmatched", selected).items.length, 0);
  assert.equal(filters.filter(rows, "", {}).items.length, 4);
});

test("fixture links recover only supported facets and preserve native item identities", () => {
  const original = structuredClone(queue);
  const preferred = byQuery("winter manual").item;
  const match = filters.filter(rows, "winter", { device: new Set(["mobile"]) });
  assert.equal(filters.preferredItem(match.items, preferred.id), preferred);
  assert.equal(filters.preferredItem([], preferred.id), undefined);
  const hash = filters.share("facets", rows, { device: new Set(["mobile", "private data"]) }, preferred.id);
  assert.equal(filters.restore(hash, { facets: queue }).preferredId, preferred.id);
  assert.deepEqual([...filters.restore(hash + "&device=invalid", { facets: queue }).selected.device], ["mobile"]);
  assert.equal(filters.restore("#fixture=__proto__", { facets: queue }), null);
  assert.equal(hash.includes("private"), false);
  assert.deepEqual(queue, original);
});
