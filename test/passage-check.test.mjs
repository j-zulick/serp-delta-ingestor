import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { reviewCitationTriage } from "../src/citation-triage.mjs";

const read = name => JSON.parse(readFileSync(new URL("../fixtures/" + name + ".json", import.meta.url)));
const { citation_triage: fixture } = read("citation-triage");
const recordings = read("jev-recorded");
const load = () => import("../src/passage-check.mjs");
const claim = "The synthetic service record lists front brake pads and rotors as separate line items.";

function cli(args, env = {}) {
  const base = { ...process.env };
  delete base.JEV_PASSAGE_CHECK;
  delete base.OPENROUTER_API_KEY;
  const run = spawnSync(process.execPath, ["tools/agent.mjs", ...args], {
    encoding: "utf8", timeout: 15_000, env: { ...base, ...env },
  });
  return { status: run.status, stderr: run.stderr, report: run.status === 0 ? JSON.parse(run.stdout) : null };
}

function answering(body, calls = []) {
  return async (url, init) => {
    calls.push({ url, init, body: JSON.parse(init.body) });
    return new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } });
  };
}

test("off by default: the CLI triage result is unchanged", () => {
  const { status, report } = cli(["fixtures/citation-triage.json"]);
  assert.equal(status, 0);
  assert.deepEqual(report.result, reviewCitationTriage(fixture));
  assert.equal(report.result.cases.some(row => Object.hasOwn(row, "passage_check")), false);
  const { report: zero } = cli(["fixtures/citation-triage.json"], { JEV_PASSAGE_CHECK: "0" });
  assert.deepEqual(zero.result, report.result);
});

test("off: the passage check module leaves the report untouched", async () => {
  const { passageCheckSetting } = await load();
  assert.equal(passageCheckSetting({}), false);
  assert.equal(passageCheckSetting({ JEV_PASSAGE_CHECK: "0" }), false);
  assert.equal(passageCheckSetting({ JEV_PASSAGE_CHECK: "1" }), true);
  assert.throws(() => passageCheckSetting({ JEV_PASSAGE_CHECK: "yes" }), /JEV_PASSAGE_CHECK must be 1 or 0/);
});

test("on, with support: the proposal stands and the request mirrors PageVet's Jev call", async () => {
  const { checkPassages, openRouterJev } = await load();
  const calls = [];
  const ask = openRouterJev({ apiKey: "test-only", fetchImpl: answering({ answers: { supported: { noul: 0.91 } } }, calls) });
  const report = await checkPassages(reviewCitationTriage(fixture), { ask });
  const [proposal, investigate, hold] = report.cases;
  assert.deepEqual([proposal.decision, proposal.reason], ["propose_edit", "source_backed_gap"]);
  assert.equal(proposal.item.approval.status, "pending_human_review");
  assert.deepEqual(proposal.passage_check, {
    model: "typesafe/jev-1.14", threshold: 0.5, source: "live", outcome: "supported",
    sections: [{ heading: "Pads and rotors", probability: 0.91 }],
  });
  assert.equal(Object.hasOwn(investigate, "passage_check") || Object.hasOwn(hold, "passage_check"), false);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, "https://openrouter.ai/api/alpha/decisions");
  assert.equal(calls[0].init.method, "POST");
  assert.equal(calls[0].init.headers.Authorization, "Bearer test-only");
  assert.equal(calls[0].body.model, "typesafe/jev-1.14");
  assert.deepEqual(calls[0].body.state, { claim, passage: claim });
  assert.deepEqual(Object.keys(calls[0].body.questions.supported.criteria).sort(), ["false", "true"]);
});

test("on, without support: the proposal becomes a hold", async () => {
  const { checkPassages, openRouterJev } = await load();
  const ask = openRouterJev({ apiKey: "test-only", fetchImpl: answering({ answers: { supported: { noul: 0.2 } } }) });
  const [row] = (await checkPassages(reviewCitationTriage(fixture), { ask })).cases;
  assert.deepEqual([row.decision, row.reason, row.item], ["hold", "passage_not_supporting", null]);
  assert.equal(row.passage_check.outcome, "not_supporting");
  assert.equal(row.passage_check.sections[0].probability, 0.2);
});

test("a receipt preserves probabilities on either side of the hold threshold", async () => {
  const { checkPassages } = await load();
  for (const [probability, decision] of [[0.49999, "hold"], [0.5, "propose_edit"]]) {
    const [row] = (await checkPassages(reviewCitationTriage(fixture), { ask: async () => probability })).cases;
    assert.equal(row.decision, decision);
    assert.equal(row.passage_check.sections[0].probability, probability);
  }
});

test("on, with no answer, an error or a timeout: the proposal holds as unavailable", async () => {
  const { checkPassages, openRouterJev } = await load();
  const never = (_url, { signal }) => new Promise((_resolve, reject) => {
    const open = setTimeout(() => {}, 5_000); // stands in for the socket that keeps a real request alive
    signal.addEventListener("abort", () => { clearTimeout(open); reject(signal.reason); }, { once: true });
  });
  for (const fetchImpl of [
    answering({ answers: {} }),
    answering({ answers: { supported: { noul: "high" } } }),
    async () => new Response("{}", { status: 503 }),
    async () => { throw new Error("network down"); },
    never,
  ]) {
    const ask = openRouterJev({ apiKey: "test-only", fetchImpl, timeoutMs: 25 });
    const [row] = (await checkPassages(reviewCitationTriage(fixture), { ask })).cases;
    assert.deepEqual([row.decision, row.reason, row.item], ["hold", "passage_check_unavailable", null]);
    assert.deepEqual(row.passage_check.sections, [{ heading: "Pads and rotors", probability: null }]);
  }
});

test("the passage sent is capped at 4000 characters", async () => {
  const { checkPassages, openRouterJev } = await load();
  const report = reviewCitationTriage(fixture);
  report.cases[0].item.proposal.sections[0].citations[0].quote = claim + " " + "x".repeat(5000);
  const calls = [];
  const ask = openRouterJev({ apiKey: "test-only", fetchImpl: answering({ answers: { supported: { noul: 0.9 } } }, calls) });
  await checkPassages(report, { ask });
  assert.equal(calls[0].body.state.passage.length, 4000);
  assert.ok(calls[0].body.state.passage.startsWith(claim));
});

test("on with the key missing: a clear error and no call", async () => {
  const { openRouterJev } = await load();
  let called = false;
  assert.throws(() => openRouterJev({ apiKey: "", fetchImpl: async () => { called = true; } }),
    /JEV_PASSAGE_CHECK=1 needs OPENROUTER_API_KEY/);
  assert.equal(called, false);
  const { status, stderr } = cli(["fixtures/citation-triage.json"], { JEV_PASSAGE_CHECK: "1" });
  assert.equal(status, 2);
  assert.match(stderr, /JEV_PASSAGE_CHECK=1 needs OPENROUTER_API_KEY; no call was made/);
});

test("recorded answers replay without a key, through the CLI", () => {
  assert.equal(recordings.synthetic, true);
  const supporting = cli(["fixtures/citation-triage.json", "--jev-recorded", "supporting"]);
  assert.equal(supporting.status, 0);
  const off = reviewCitationTriage(fixture);
  const [row] = supporting.report.result.cases;
  assert.deepEqual([row.decision, row.reason, row.passage_check.source, row.passage_check.outcome],
    ["propose_edit", "source_backed_gap", "recorded", "supported"]);
  assert.deepEqual({ ...row, passage_check: undefined }, { ...off.cases[0], passage_check: undefined });
  assert.deepEqual(supporting.report.result.cases.slice(1), off.cases.slice(1));
  const against = cli(["fixtures/citation-triage.json", "--jev-recorded", "not_supporting"]);
  assert.deepEqual(against.report.result.cases.map(({ decision, reason }) => [decision, reason]), [
    ["hold", "passage_not_supporting"], ["investigate", "citation_unverified"], ["hold", "coverage_unknown"],
  ]);
  assert.equal(cli(["fixtures/citation-triage.json", "--jev-recorded", "missing"]).status, 2);
  assert.equal(cli(["--jev-recorded", "supporting"]).status, 2);
});

test("a recording that does not match the request counts as no answer", async () => {
  const { checkPassages, recordedJev } = await load();
  const changed = structuredClone(recordings);
  changed.scenarios.supporting[0].passage = "A different passage.";
  const [row] = (await checkPassages(reviewCitationTriage(fixture), { ask: recordedJev(changed, "supporting"), source: "recorded" })).cases;
  assert.deepEqual([row.decision, row.reason], ["hold", "passage_check_unavailable"]);
});

test("the receipt records the check as a final trace entry; the triage worker's hash is unchanged", async () => {
  const { digest } = await import("../src/agent-harness/json.mjs");
  const off = cli(["fixtures/citation-triage.json"]).report;
  assert.equal(off.trace.some(row => row.id === "passage-check"), false);
  for (const scenario of ["supporting", "not_supporting"]) {
    const { report } = cli(["fixtures/citation-triage.json", "--jev-recorded", scenario]);
    const last = report.trace.at(-1);
    assert.deepEqual(report.trace.slice(0, -1), off.trace);
    assert.equal(report.trace[0].output_sha256, digest(reviewCitationTriage(fixture)));
    assert.deepEqual({ ...last, output_sha256: undefined }, {
      stage: off.trace.at(-1).stage + 1, id: "passage-check", role: "jev_passage_check", state: "completed",
      source: "recorded", model: "typesafe/jev-1.14", output_sha256: undefined,
    });
    assert.equal(last.output_sha256, report.result_sha256);
    assert.equal(report.result_sha256, digest(report.result));
  }
});

test("the setting is read only for triage runs", () => {
  const pair = cli([], { JEV_PASSAGE_CHECK: "yes" });
  assert.equal(pair.status, 0);
  assert.equal(cli(["--history-demo"], { JEV_PASSAGE_CHECK: "1" }).status, 0);
  const triage = cli(["fixtures/citation-triage.json"], { JEV_PASSAGE_CHECK: "yes" });
  assert.equal(triage.status, 2);
  assert.match(triage.stderr, /JEV_PASSAGE_CHECK must be 1 or 0/);
});

test("bin/review.mjs says on stderr that it skips the check; stdout is unchanged", () => {
  const run = env => {
    const base = { ...process.env };
    delete base.JEV_PASSAGE_CHECK;
    return spawnSync(process.execPath, ["bin/review.mjs", "fixtures/citation-triage.json"], {
      encoding: "utf8", timeout: 15_000, env: { ...base, ...env },
    });
  };
  const off = run({});
  const on = run({ JEV_PASSAGE_CHECK: "1" });
  assert.equal(off.stderr, "");
  assert.equal(on.status, 0);
  assert.equal(on.stdout, off.stdout);
  assert.equal(on.stderr.trim().split("\n").length, 1);
  assert.match(on.stderr, /does not run the Jev passage check/);
});

test("a recording made for another model counts as no answer", async () => {
  const { checkPassages, recordedJev } = await load();
  const ask = recordedJev(recordings, "supporting", { model: "typesafe/jev-9.99" });
  const [row] = (await checkPassages(reviewCitationTriage(fixture), { ask, source: "recorded" })).cases;
  assert.deepEqual([row.decision, row.reason], ["hold", "passage_check_unavailable"]);
});

test("the 4000-character cap counts code points and never splits a surrogate pair", async () => {
  const { capPassage, jevRequest } = await load();
  const passage = "a".repeat(3999) + "\u{1F6B2}" + "tail";
  const capped = capPassage(passage);
  assert.equal(Array.from(capped).length, 4000);
  assert.ok(capped.endsWith("\u{1F6B2}"));
  assert.equal(jevRequest({ claim: "c", passage }).state.passage, capped);
});
