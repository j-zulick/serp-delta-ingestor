import { digest } from "./agent-harness/json.mjs";
import { reviewTimeline } from "./change-timeline.mjs";
import { buildEditorialBrief } from "./content-work.mjs";
import { textValue, timestamp, token, webUrl } from "./feed.mjs";
import { savedFeature } from "./search-features.mjs";

const rule = {
  description: "Use topic coverage to identify a gap. Require a saved citation to the exact page and a supporting passage before proposing an edit.",
  max_evidence_age_days: 30,
};

function fresh(observed, asOf) {
  return observed <= asOf && Date.parse(asOf) - Date.parse(observed) <= rule.max_evidence_age_days * 86_400_000;
}

function market(country) {
  if (typeof country !== "string" || !/^[a-z]{2}$/i.test(country)) throw new TypeError("Expected a two-letter country");
  return country.toLowerCase();
}

function score(value, integer = false) {
  if (value === null) return null;
  if (!Number.isFinite(value) || value < 0 || value > 100 || (integer && !Number.isInteger(value))) {
    throw new TypeError("Expected an Ahrefs coverage score from 0 to 100 or null");
  }
  return value;
}

function readCoverage(report, topicName) {
  if (report == null) return null;
  const { topics } = report.response ?? {};
  if (!Array.isArray(topics) || topics.length > 100) throw new TypeError("Expected up to 100 saved Content Helper topics");
  const matches = topics.filter(topic => topic?.topic === topicName);
  if (matches.length > 1) throw new TypeError("Duplicate Content Helper topic");
  const topic = matches[0];
  if (!topic) return null;
  const observed = timestamp(report.observed_at);
  const serpDate = timestamp(topic.serp_date + "T00:00:00Z");
  const targetUrl = topic.target == null ? null : webUrl(topic.target.url);
  const pages = topic.pages ?? [];
  if (!Array.isArray(pages) || pages.length > 100) throw new TypeError("Expected up to 100 Content Helper pages");
  const competitorPages = pages.map(page => {
    if (!Number.isSafeInteger(page.position) || page.position < 1) throw new TypeError("Invalid Content Helper position");
    return { url: webUrl(page.url), position: page.position, score: score(page.score, true) };
  });
  return {
    id: token(report.id, "Content Helper receipt ID"), provider: "ahrefs-content-helper",
    origin: report.synthetic === true ? "synthetic" : "saved_export",
    keyword: textValue(report.keyword, "Content Helper keyword", 180), country: market(report.country),
    observed_at: observed, serp_date: serpDate.slice(0, 10), target_url: targetUrl, topic: topicName,
    target_score: topic.target == null ? null : score(topic.target.score, true),
    competitor_avg_score: score(topic.avg_score), competitor_pages: competitorPages,
  };
}

function readSignal(entry) {
  const signal = {
    id: token(entry?.id, "citation evidence ID"),
    provider: textValue(entry.provider, "citation provider", 100),
    observed_at: timestamp(entry.observed_at),
    country: market(entry.country),
    surface: token(entry.surface, "citation surface"),
    kind: entry.kind,
  };
  if (entry.kind === "aggregate") {
    // A scoped count may be null: the export did not report it. Zero means the provider reported none.
    if ((entry.scope === undefined || entry.count !== null) && (!Number.isSafeInteger(entry.count) || entry.count < 0)) {
      throw new TypeError("Invalid aggregate count");
    }
    if (entry.scope === undefined) return { ...signal, count: entry.count };
    if (entry.scope === "query") {
      return { ...signal, scope: "query", keyword: textValue(entry.keyword, "aggregate query", 180), count: entry.count };
    }
    if (entry.scope === "page") return { ...signal, scope: "page", url: webUrl(entry.url), count: entry.count };
    throw new TypeError("Unknown aggregate scope");
  }
  const keyword = textValue(entry.keyword, "citation keyword", 180);
  if (entry.kind === "provider_pair") return { ...signal, keyword, url: webUrl(entry.url) };
  if (entry.kind === "saved_response") {
    const { state, links } = savedFeature(entry.feature);
    return { ...signal, keyword, capture_ref: webUrl(entry.capture_ref), state, links };
  }
  throw new TypeError("Unknown citation evidence kind");
}

function chooseDecision(row, coverage, direct, signals, asOf) {
  if (!coverage) return ["hold", "coverage_missing"];
  if (coverage.keyword !== row.keyword || coverage.country !== row.country ||
      (coverage.target_url !== null && coverage.target_url !== row.target_url)) return ["hold", "coverage_context_mismatch"];
  const serpDate = coverage.serp_date + "T00:00:00.000Z";
  if (!fresh(coverage.observed_at, asOf) || !fresh(serpDate, coverage.observed_at) || !fresh(serpDate, asOf)) {
    return ["hold", "coverage_stale"];
  }
  if (coverage.target_score === null || coverage.competitor_avg_score === null) return ["hold", "coverage_unknown"];
  if (!direct) {
    const current = signals.filter(signal => fresh(signal.observed_at, asOf) && signal.country === row.country);
    // A scoped page count leads only for this page and surface. A query count alone does not name a page.
    const page = current.filter(signal => signal.kind === "aggregate" && signal.scope === "page" &&
      signal.surface === row.surface && signal.url === row.target_url);
    const lead = page.some(signal => signal.count > 0) || current.some(signal =>
      (signal.kind === "aggregate" && signal.scope === undefined && signal.count > 0) ||
      (signal.kind === "provider_pair" && signal.keyword === row.keyword && signal.url === row.target_url));
    if (lead) return ["investigate", "citation_unverified"];
    if (page.some(signal => signal.count === null)) return ["hold", "citation_count_unknown"];
    return page.length ? ["hold", "citation_observed_zero"] : ["hold", "citation_evidence_missing"];
  }
  if (coverage.target_score >= coverage.competitor_avg_score) return ["investigate", "coverage_gap_not_shown"];
  return ["propose_edit", "source_backed_gap"];
}

function reviewCase(entry, asOf) {
  const row = {
    id: token(entry.id, "triage case ID"), keyword: textValue(entry.keyword, "keyword", 180),
    country: market(entry.country), surface: token(entry.surface, "target citation surface"),
    target_url: webUrl(entry.target_url), topic: textValue(entry.topic, "topic", 180),
  };
  if (!row.target_url.startsWith("https://")) throw new TypeError("Triage target needs HTTPS");
  const coverage = readCoverage(entry.content_helper, row.topic);
  const saved = entry.citation_evidence ?? [];
  if (!Array.isArray(saved) || saved.length > 40) throw new TypeError("Expected up to 40 citation evidence records");
  const byId = new Map();
  for (const evidence of saved.map(readSignal)) {
    if (byId.has(evidence.id) && digest(byId.get(evidence.id)) !== digest(evidence)) {
      throw new TypeError("Conflicting reuse of a citation evidence ID");
    }
    byId.set(evidence.id, evidence);
  }
  const signals = [...byId.values()].sort((a, b) => a.id.localeCompare(b.id));
  const direct = signals.find(signal => signal.kind === "saved_response" && signal.state === "observed" &&
    signal.keyword === row.keyword && signal.country === row.country && signal.surface === row.surface &&
    fresh(signal.observed_at, asOf) &&
    signal.links.includes(row.target_url));
  let [decision, reason] = chooseDecision(row, coverage, direct, signals, asOf);
  let item = null;
  if (decision === "propose_edit") {
    const proposal = entry.brief ? buildEditorialBrief(entry.brief) : null;
    if (proposal?.schema?.url !== row.target_url || proposal.revision !== entry.target_revision) {
      [decision, reason] = ["hold", proposal ? "target_revision_mismatch" : "source_passage_missing"];
    } else if (proposal.status !== "ready_for_review" || proposal.sections.some(section =>
      !section.before_text || section.before_text === section.proposed_text ||
      section.citations.some(citation => citation.observed_at > asOf))) {
      [decision, reason] = ["hold", "source_passage_missing"];
    } else {
      item = {
        decision: "review", approval: { status: "pending_human_review" }, proposal,
        citation_evidence: { case_id: row.id, evaluated_at: asOf, coverage, citation: direct },
      };
    }
  }
  const timeline = entry.timeline === undefined ? {} : { timeline: reviewTimeline(entry.timeline,
    { url: row.target_url, keyword: row.keyword, country: row.country }) };
  return { ...row, decision, reason, coverage, citation_evidence: signals, item, ...timeline };
}

export function reviewCitationTriage(input) {
  const asOf = timestamp(input?.reviewed_at);
  if (!Array.isArray(input.cases) || !input.cases.length || input.cases.length > 12) {
    throw new TypeError("Expected one to twelve citation triage cases");
  }
  const byId = new Map();
  for (const row of input.cases.map(entry => reviewCase(entry, asOf))) {
    if (byId.has(row.id) && digest(byId.get(row.id)) !== digest(row)) throw new TypeError("Conflicting reuse of a triage case ID");
    byId.set(row.id, row);
  }
  return { schema: "serp-delta-citation-triage/1", status: "triage_ready", reviewed_at: asOf, rule, cases: [...byId.values()] };
}
