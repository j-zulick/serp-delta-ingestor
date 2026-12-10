// Optional Jev check: does the saved supporting passage support the proposed copy?
// Off unless JEV_PASSAGE_CHECK=1. The request mirrors PageVet's JevDetector (OpenRouter Decisions API, alpha).
import { readJson } from "./agent-harness/json.mjs";

export const passageCheck = {
  setting: "JEV_PASSAGE_CHECK",
  key: "OPENROUTER_API_KEY",
  endpoint: "https://openrouter.ai/api/alpha/decisions",
  model: "typesafe/jev-1.14",
  threshold: 0.5,
  timeoutMs: 15_000,
  passageLimit: 4000,
};

const question = "Does the passage support the claim?";
const criteria = {
  true: "Answer yes only if the passage itself states what the claim says, so a reader could rely on the passage as the source for the claim.",
  false: "The passage is silent on the claim, contradicts it, or states something weaker, broader or different.",
};

export function passageCheckSetting(env) {
  const value = env[passageCheck.setting];
  if (value === undefined || value === "" || value === "0") return false;
  if (value === "1") return true;
  throw new TypeError("JEV_PASSAGE_CHECK must be 1 or 0");
}

// Cap by code points, not UTF-16 units, so a surrogate pair is never split.
export function capPassage(passage) {
  return Array.from(passage).slice(0, passageCheck.passageLimit).join("");
}

export function jevRequest({ model = passageCheck.model, claim, passage }) {
  return {
    model,
    state: { claim, passage: capPassage(passage) },
    questions: { supported: { type: "noul", instructions: question, criteria } },
  };
}

// Read answers.supported.noul as PageVet does, but stricter: PageVet applies float() to any value, while here
// booleans, NaN, empty strings and values outside 0..1 count as no answer, so the case holds.
export function readProbability(body) {
  const value = body?.answers?.supported?.noul;
  const probability = typeof value === "number" ? value : typeof value === "string" && value.trim() ? Number(value) : NaN;
  return Number.isFinite(probability) && probability >= 0 && probability <= 1 ? probability : null;
}

export function openRouterJev({ apiKey, model = passageCheck.model, fetchImpl = fetch, timeoutMs = passageCheck.timeoutMs }) {
  if (!apiKey) throw new TypeError("JEV_PASSAGE_CHECK=1 needs OPENROUTER_API_KEY; no call was made");
  if (!/^[a-zA-Z0-9~][a-zA-Z0-9_.:/-]{0,119}$/.test(model)) throw new TypeError("Invalid Jev model ID");
  return async ({ claim, passage }) => {
    const response = await fetchImpl(passageCheck.endpoint, {
      method: "POST",
      redirect: "error",
      headers: { Authorization: "Bearer " + apiKey, "Content-Type": "application/json", "X-Title": "SERP Delta Ingestor" },
      signal: AbortSignal.timeout(timeoutMs),
      body: JSON.stringify(jevRequest({ model, claim, passage })),
    });
    if (!response.ok) return null;
    return readProbability(await readJson(response.body, 64 * 1024));
  };
}

// Replay hand-written recordings: an entry answers only the exact model, claim and passage it was recorded for.
export function recordedJev(recordings, scenario, { model = passageCheck.model } = {}) {
  const entries = recordings?.scenarios?.[scenario];
  if (recordings?.synthetic !== true || !Array.isArray(entries)) throw new TypeError("Unknown Jev recording scenario");
  return async ({ claim, passage }) => {
    if (recordings.model !== model) return null;
    const sent = jevRequest({ model, claim, passage }).state;
    const entry = entries.find(row => row.claim === sent.claim && capPassage(row.passage) === sent.passage);
    return entry ? readProbability(entry.response) : null;
  };
}

async function probability(ask, claim, passage) {
  try {
    return readProbability({ answers: { supported: { noul: await ask({ claim, passage: capPassage(passage) }) } } });
  } catch {
    return null;
  }
}

export async function checkPassages(report, { ask, model = passageCheck.model, threshold = passageCheck.threshold, source = "live" }) {
  const cases = [];
  for (const row of report.cases) {
    if (row.decision !== "propose_edit") {
      cases.push(row);
      continue;
    }
    const sections = [];
    const values = [];
    for (const section of row.item.proposal.sections) {
      const passage = section.citations.map(citation => citation.quote).join("\n\n");
      const value = await probability(ask, section.proposed_text, passage);
      values.push(value);
      sections.push({ heading: section.heading, probability: value === null ? null : Math.round(value * 10_000) / 10_000 });
    }
    const outcome = values.some(value => value === null) ? "unavailable"
      : values.some(value => value < threshold) ? "not_supporting" : "supported";
    const passage_check = { model, threshold, source, outcome, sections };
    cases.push(outcome === "supported" ? { ...row, passage_check }
      : { ...row, decision: "hold", reason: outcome === "unavailable" ? "passage_check_unavailable" : "passage_not_supporting",
        item: null, passage_check });
  }
  return { ...report, cases };
}
