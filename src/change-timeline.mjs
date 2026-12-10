import { textValue, timestamp, token, webUrl } from "./feed.mjs";

const DAY = 86_400_000;

export const timelineRule = {
  description: "A dated search or AI change near a citation change is a lead to research, not a cause. Attribution stays held.",
  window_days: 7,
};

function day(value, label) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new TypeError("Invalid " + label);
  return timestamp(value + "T00:00:00Z").slice(0, 10);
}

function list(values, label, read) {
  if (!Array.isArray(values) || !values.length || values.length > 12) throw new TypeError("Invalid " + label);
  return [...new Set(values.map(read))].sort();
}

function readEvent(entry) {
  const start = day(entry?.start_date, "event start date");
  const end = entry.end_date == null ? null : day(entry.end_date, "event end date");
  if (end !== null && end < start) throw new TypeError("Event ends before it starts");
  if (!["announced", "curated", "observed"].includes(entry.evidence)) throw new TypeError("Invalid event evidence");
  return {
    event_id: token(entry.event_id, "event ID"), origin: entry.synthetic === true ? "synthetic" : "saved_feed",
    start_date: start, end_date: end,
    platforms: list(entry.platforms, "event platforms", value => token(value, "event platform")),
    regions: list(entry.regions, "event regions", value => {
      if (typeof value !== "string" || !/^(global|eu|[a-z]{2})$/i.test(value)) throw new TypeError("Invalid event region");
      return value.toLowerCase();
    }),
    evidence: entry.evidence, source_url: webUrl(entry.source_url),
    source_publisher: textValue(entry.source_publisher, "event source publisher", 120),
  };
}

const snippetContext = ["query", "market", "locale", "device", "observed_at"];

// Exact-URL snippet comparison from the S01 saved-snippet fixture (sha256 223ed432...), unchanged in its outcomes.
export function compareSnippet(request, capture, source) {
  if (!source) return { outcome: "unavailable_source", hold: true };
  if (!capture || capture.coverage !== "complete") return { outcome: "hold_insufficient_coverage", hold: true };
  const mismatched = snippetContext.filter(key => capture[key] !== request[key]);
  if (source.revision !== request.source_revision) mismatched.push("source_revision");
  if (mismatched.length) return { outcome: "context_mismatch", hold: true, mismatched };
  const shown = capture.results?.[0];
  if (!shown || webUrl(shown.url) !== webUrl(request.url)) {
    return { outcome: "wrong_first_result", hold: false, first: shown ? webUrl(shown.url) : null };
  }
  const fields = [["title", source.title], ["snippet", source.description]]
    .filter(([field, expected]) => shown[field] !== expected).map(([field]) => field);
  return fields.length ? { outcome: "difference", hold: false, fields } : { outcome: "match", hold: false };
}

// Local snippet evidence counts only when it was captured for this case: same page, query and market.
function caseSnippet(snippet, target) {
  const mismatched = [];
  if (webUrl(snippet.request?.url) !== target.url) mismatched.push("url");
  if (snippet.request.query !== target.keyword) mismatched.push("query");
  if (String(snippet.request.market).toLowerCase() !== target.country) mismatched.push("market");
  if (mismatched.length) return { outcome: "off_target", hold: true, mismatched };
  return compareSnippet(snippet.request, snippet.capture, snippet.source);
}

export function reviewTimeline(input, target) {
  const { country } = target;
  const change = {
    id: token(input?.change?.id, "change ID"), platform: token(input.change.platform, "change platform"),
    last_unchanged_at: timestamp(input.change.last_unchanged_at), first_changed_at: timestamp(input.change.first_changed_at),
  };
  if (change.first_changed_at <= change.last_unchanged_at) throw new TypeError("Change must follow the last unchanged capture");
  const events = input.events ?? [];
  if (!Array.isArray(events) || events.length > 40) throw new TypeError("Expected up to 40 timeline events");
  const from = Date.parse(change.last_unchanged_at) - timelineRule.window_days * DAY;
  const to = Date.parse(change.first_changed_at) + timelineRule.window_days * DAY;
  const nearby = events.map(readEvent).filter(event => event.platforms.includes(change.platform) &&
    (event.regions.includes("global") || event.regions.includes(country)) &&
    Date.parse(event.start_date) <= to && Date.parse(event.end_date ?? event.start_date) + DAY > from)
    .sort((a, b) => a.start_date.localeCompare(b.start_date) || a.event_id.localeCompare(b.event_id));
  const local = input.snippet === undefined ? null : caseSnippet(input.snippet, target);
  const contradicted = (local?.hold === false && local.outcome === "difference") ||
    nearby.every(event => Date.parse(event.start_date) > Date.parse(change.first_changed_at));
  const reason = !nearby.length ? "no_nearby_event" : contradicted ? "contradictory_local_evidence" : "overlapping_rollout";
  return {
    attribution: "held", reason, rule: timelineRule, change,
    window: { from: new Date(from).toISOString(), to: new Date(to).toISOString() },
    nearby_events: nearby, local_evidence: local,
  };
}
