import { textValue } from "./feed.mjs";

const sources = { people_also_ask: "questions", related_search: "related" };
const fits = ["relevant", "out_of_scope", "requires_source"];

export function observedOpportunities(specs, captures) {
  if (!Array.isArray(specs) || specs.length > 12) throw new TypeError("Expected up to 12 editorial opportunities");
  const seen = new Set();
  return specs.map(({ kind, text, fit, section, rationale }) => {
    if (!Object.hasOwn(sources, kind) || !fits.includes(fit)) throw new TypeError("Invalid opportunity category");
    textValue(text, "opportunity text", 200);
    textValue(rationale, "editorial rationale", 500);
    const key = JSON.stringify([kind, text]);
    if (seen.has(key)) throw new TypeError("Duplicate editorial opportunity");
    seen.add(key);
    if (fit === "relevant") textValue(section, "opportunity section", 180);
    const capture_ids = captures.filter(capture => capture.feature[sources[kind]].includes(text))
      .map(capture => capture.id);
    const disposition = capture_ids.length === 0 ? "not_observed" : fit === "relevant" ? "eligible" : fit;
    return { kind, text, rationale, capture_ids, disposition, ...(fit === "relevant" && { section }) };
  });
}
