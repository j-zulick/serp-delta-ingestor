import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { reviewCaptureHistory } from "../src/capture-history.mjs";
import { createEditorialHandoff } from "../src/editorial-handoff.mjs";

const { history } = JSON.parse(readFileSync(new URL("../fixtures/brake-pad-case.json", import.meta.url), "utf8"));
const items = reviewCaptureHistory(history).items;
const { record, replay } = createEditorialHandoff();
const input = { reviewer: "Demo editor", rationale: "The edit matches the synthetic passage." };

test("approval binds an exact draft and updates the corresponding local page", async () => {
  const [item] = items;
  const decision = await record(item, { ...input, decision: "approve" });
  assert.match(decision.draft_sha256, /^[a-f0-9]{64}$/);
  assert.equal(decision.base_revision, item.proposal.revision);
  assert.equal(decision.target_url, item.proposal.schema.url);
  const page = await replay(item, JSON.parse(JSON.stringify(decision)));
  assert.equal(page.target_url, decision.target_url);
  assert.equal(page.sections[0].text, item.proposal.sections[0].citations[0].quote);
});

test("an altered revision, target, base copy or supported proposal invalidates approval", async () => {
  const [item] = items;
  const decision = await record(item, { ...input, decision: "approve" });
  for (const change of [
    p => { p.revision = "demo-r2"; },
    p => { p.schema.url = "https://garage.example/other-page"; },
    p => { p.sections[0].before_text = "Text changed in the existing draft."; },
    p => { p.sections[0].proposed_text = p.sections[0].citations[0].quote = "A different supported proposal."; },
  ]) {
    const patched = structuredClone(item);
    change(patched.proposal);
    await assert.rejects(replay(patched, decision), /Record a new decision/);
  }
});

test("revise and dismiss preserve the decision without producing an updated page", async () => {
  for (const decision of ["revise", "dismiss"]) {
    const receipt = await record(items[0], { ...input, decision });
    assert.equal(receipt.decision, decision);
    assert.equal(await replay(items[0], receipt), null);
  }
  await assert.rejects(record(items[2], { ...input, decision: "approve" }), /ready for review/);
});
