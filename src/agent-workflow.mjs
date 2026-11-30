import { readFile } from "node:fs/promises";
import { buildEditorialBrief, combineEditorialReview } from "./content-work.mjs";
import { reportSearchFeatures } from "./search-features.mjs";
import { digest } from "./agent-harness/json.mjs";

const fixture = async name => JSON.parse(await readFile(new URL("../fixtures/" + name + ".json", import.meta.url)));

export const workflow = {
  name: "serp-delta-ingestor",
  toolName: "review_serp_editorial",
  description: "Compare saved captures and prepare a source-cited editorial review.",
  inputDescription: "Saved search captures in search and an editorial brief in brief. Omit for the demo.",
  async demo() { return { search: await fixture("features"), brief: await fixture("brief") }; },
  roles: { compare_captures: reportSearchFeatures, draft_sections: buildEditorialBrief },
  stages: [({ search, brief }) => [
    { id: "compare", role: "compare_captures", input: search },
    { id: "draft", role: "draft_sections", input: brief },
  ]],
  finish(_input, outcomes) {
    const report = combineEditorialReview(outcomes.get("compare").output, outcomes.get("draft").output);
    const review = report.status === "ready_for_review"
      ? { status: "pending_human_review", artifact_sha256: digest(report.proposal) }
      : { status: "held" };
    return { ...report, review };
  },
};
