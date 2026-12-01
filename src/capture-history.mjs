import { digest, isObject } from "./agent-harness/json.mjs";
import { buildEditorialBrief } from "./content-work.mjs";
import { token } from "./feed.mjs";
import { observedOpportunities } from "./opportunities.mjs";
import { savedFeature } from "./search-features.mjs";
import { compareSnapshots, fromSavedSerpApi, normalizeSnapshot, readContext, SavedSerpApiContextMismatch } from "./serp.mjs";
import { fromSerpVetHistory } from "./serpvet-history.mjs";

const MAX_CAPTURES = 48;
const MAX_CONTEXTS = 12;
const rule = {
  id: "same-direction-twice",
  window_captures: 3,
  required_followups: 2,
  description: "Use the latest three distinct capture times in one context. Compare the oldest with both later captures. Review when the same URL has the same directional change in both comparisons with complete organic and known AI Overview coverage.",
};

function compare(baseline, observation) {
  const organic = compareSnapshots({ before: baseline, after: observation });
  const previous = baseline.feature;
  const current = observation.feature;
  const aiOverview = [previous.state, current.state].includes("unknown")
    ? { status: "held", reason: "feature_coverage_unknown", added: [], removed: [] }
    : {
      status: "compared",
      added: current.links.filter(url => !previous.links.includes(url)),
      removed: previous.links.filter(url => !current.links.includes(url)),
    };
  return { before_id: baseline.id, after_id: observation.id, organic, ai_overview: aiOverview };
}

function countSignals(comparisons) {
  const signals = new Map();
  for (const { after_id, organic, ai_overview } of comparisons) {
    const changes = [
      ...organic.changes.map(change => ({
        kind: "organic", url: change.url, direction: change.type === "moved"
          ? (change.after < change.before ? "improved" : "declined") : change.type,
      })),
      ...ai_overview.added.map(url => ({ kind: "ai_overview", url, direction: "added" })),
      ...ai_overview.removed.map(url => ({ kind: "ai_overview", url, direction: "removed" })),
    ];
    for (const signal of changes) {
      const key = JSON.stringify(signal);
      if (!signals.has(key)) signals.set(key, { ...signal, capture_ids: [] });
      signals.get(key).capture_ids.push(after_id);
    }
  }
  return [...signals.values()].map(signal => ({ ...signal, count: signal.capture_ids.length }));
}

function queueItem(group, editorial) {
  const { context, distinct, duplicates } = group;
  const captures = [...distinct.values()].sort((a, b) => a.observed_at.localeCompare(b.observed_at) || a.id.localeCompare(b.id));
  const times = [...new Set(captures.map(capture => capture.observed_at))];
  const windowTimes = times.slice(-rule.window_captures);
  const window = captures.filter(capture => windowTimes.includes(capture.observed_at));
  const conflict = window.length !== windowTimes.length;
  const comparisons = conflict ? [] : window.slice(1).map(observation => compare(window[0], observation));
  const comparable = comparisons.filter(pair => pair.organic.status === "compared" && pair.ai_overview.status === "compared");
  const signals = countSignals(comparisons);
  const recurring = countSignals(comparable).some(signal => signal.count >= rule.required_followups);
  let decision = "needs_another_capture";
  let reason = "insufficient_observations";
  if (conflict) reason = "conflicting_capture_time";
  else if (window.some(capture => capture.reason === "context_mismatch")) reason = "provider_context_mismatch";
  else if (comparisons.some(pair => pair.organic.status === "held")) reason = "incomplete_organic_coverage";
  else if (comparisons.some(pair => pair.ai_overview.status === "held")) reason = "unknown_ai_overview_coverage";
  else if (window.length === rule.window_captures) {
    decision = recurring ? "review" : "watch";
    reason = recurring ? "sustained_change" : signals.length ? "isolated_change" : "no_observed_change";
  }
  const brief = editorial?.brief;
  const opportunities = editorial?.opportunities === undefined
    ? null : observedOpportunities(editorial.opportunities, window);
  const eligible = opportunities && new Set(opportunities.filter(row => row.disposition === "eligible")
    .map(row => row.section));
  if (eligible && (!Array.isArray(brief.sections) ||
      [...eligible].some(heading => !brief.sections.some(section => section.heading === heading)))) {
    throw new TypeError("Each eligible opportunity needs a matching brief section");
  }
  const scoped = eligible ? { ...brief, sections: brief.sections.filter(section => eligible.has(section.heading)) } : brief;
  const proposal = decision === "review" && scoped && (!eligible || scoped.sections.length)
    ? buildEditorialBrief(scoped) : null;
  const approval = {
    status: proposal?.status === "ready_for_review" ? "pending_human_review"
      : decision === "review" ? "held_for_evidence" : "not_requested",
  };
  return {
    id: "context-" + digest(context).slice(0, 24), context, decision, reason, approval,
    counts: {
      captures: captures.length, duplicates, window: window.length,
      organic_comparisons: comparisons.filter(pair => pair.organic.status === "compared").length,
      ai_overview_comparisons: comparisons.filter(pair => pair.ai_overview.status === "compared").length,
      comparable_pairs: comparable.length,
    },
    capture_ids: window.map(capture => capture.id),
    captures: captures.map(({ context: _context, ...capture }) => capture),
    comparisons, signals, proposal,
    ...(opportunities && { opportunities }),
  };
}

function savedCapture(entry) {
  try {
    const snapshot = entry.format === "serpapi" ? fromSavedSerpApi(entry) : normalizeSnapshot(entry);
    // Organic and AI Overview coverage are independent in history mode.
    return { ...snapshot, feature: savedFeature(entry.feature) };
  } catch (error) {
    if (!(error instanceof SavedSerpApiContextMismatch)) throw error;
    return {
      ...normalizeSnapshot({ ...entry, coverage: "unavailable", results: [] }),
      feature: savedFeature(), reason: "context_mismatch",
    };
  }
}

export function reviewCaptureHistory(history) {
  if (!isObject(history)) throw new TypeError("Expected a capture history");
  const { captures, serpvet, briefs = [] } = history;
  if ((captures === undefined) === (serpvet === undefined) || !Array.isArray(briefs) || briefs.length > MAX_CONTEXTS) {
    throw new TypeError("Supply either history.captures or history.serpvet and optional context briefs");
  }
  if (serpvet !== undefined && !isObject(serpvet)) throw new TypeError("Expected SerpVet history settings");
  const input = captures !== undefined ? captures : fromSerpVetHistory(serpvet, MAX_CAPTURES);
  if (!Array.isArray(input) || !input.length || input.length > MAX_CAPTURES) {
    throw new TypeError("Expected 1 to " + MAX_CAPTURES + " saved captures");
  }
  const byContext = new Map();
  const ids = new Map();
  for (const entry of input) {
    const id = token(entry?.id, "capture ID");
    const data = savedCapture(entry);
    const fingerprint = digest(data);
    if (ids.has(id) && ids.get(id) !== fingerprint) throw new TypeError("Conflicting reuse of a capture ID");
    ids.set(id, fingerprint);
    const key = JSON.stringify(data.context);
    if (!byContext.has(key)) byContext.set(key, { context: data.context, distinct: new Map(), duplicates: 0 });
    const group = byContext.get(key);
    const existing = group.distinct.get(fingerprint);
    if (existing) group.duplicates += 1;
    if (!existing || id < existing.id) group.distinct.set(fingerprint, { id, ...data });
  }
  if (byContext.size > MAX_CONTEXTS) throw new TypeError("Expected at most " + MAX_CONTEXTS + " capture contexts");
  const proposals = new Map();
  for (const entry of briefs) {
    const key = JSON.stringify(readContext(entry?.context));
    if (proposals.has(key) || !byContext.has(key) || !isObject(entry.brief)) {
      throw new TypeError("Use at most one editorial brief per saved context");
    }
    proposals.set(key, entry);
  }
  const items = [...byContext].map(([key, group]) => queueItem(group, proposals.get(key)));
  const priorities = { review: 0, watch: 1, needs_another_capture: 2 };
  items.sort((a, b) => priorities[a.decision] - priorities[b.decision] || a.id.localeCompare(b.id));
  return {
    schema: "serp-delta-review-queue/1",
    status: "queue_ready",
    rule,
    counts: Object.fromEntries(Object.keys(priorities).map(decision => [
      decision, items.filter(item => item.decision === decision).length,
    ])),
    items,
  };
}
