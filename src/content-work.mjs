import { answerQuestion } from "./retrieve.mjs";
import { reportSearchFeatures } from "./search-features.mjs";
import { textValue, token } from "./feed.mjs";
import { structuredData } from "./structured.mjs";

export function buildEditorialBrief({ title, revision, sections, page }) {
  token(revision, "content revision");
  textValue(title, "brief title", 180);
  if (!Array.isArray(sections) || !sections.length || sections.length > 8) {
    throw new TypeError("Expected one to eight sections");
  }
  const headings = new Set();
  const evaluated = sections.map(section => {
    const heading = textValue(section.heading, "section heading", 180);
    if (headings.has(heading)) throw new TypeError("Duplicate heading");
    headings.add(heading);
    const decision = answerQuestion(section.request);
    return { heading, status: decision.status, citations: decision.citations,
      ...(section.before_text !== undefined ? { before_text: textValue(section.before_text, "existing copy") } : {}),
      ...(decision.status === "supported_passage" ? { proposed_text: decision.answer } : {}) };
  });
  const schema = page ? structuredData(page) : null;
  return { artifact: "editorial_brief", revision, title, sections: evaluated, schema,
    status: evaluated.every(section => section.status === "supported_passage") ? "ready_for_review" : "held_for_evidence" };
}

export function searchEditorialReview({ search, brief }) {
  const findings = reportSearchFeatures(search);
  const proposal = buildEditorialBrief(brief);
  return combineEditorialReview(findings, proposal);
}

export function combineEditorialReview(findings, proposal) {
  const status = findings.status === "compared" && proposal.status === "ready_for_review"
    ? "ready_for_review" : "held";
  return { status, findings, proposal };
}
