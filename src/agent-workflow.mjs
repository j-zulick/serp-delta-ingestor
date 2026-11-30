import { readFile } from "node:fs/promises";
import { buildEditorialBrief, combineEditorialReview } from "./content-work.mjs";
import { reviewCaptureHistory } from "./capture-history.mjs";
import { reportSearchFeatures } from "./search-features.mjs";
import { digest } from "./agent-harness/json.mjs";

const fixture = async name => JSON.parse(await readFile(new URL("../fixtures/" + name + ".json", import.meta.url)));

export const workflow = {
  name: "serp-delta-ingestor",
  toolName: "review_serp_editorial",
  description: "Compare saved captures or review a capture history with source-cited editorial proposals.",
  inputDescription: "Supply search and brief for a pair, or history for a review queue. Omit for the pair demo.",
  async demo() { return { search: await fixture("features"), brief: await fixture("brief") }; },
  async historyDemo() { return { history: await fixture("history") }; },
  roles: { compare_captures: reportSearchFeatures, draft_sections: buildEditorialBrief, review_history: reviewCaptureHistory },
  stages: [({ search, brief, history }) => {
    if (history !== undefined) {
      if (search !== undefined || brief !== undefined) throw new TypeError("Choose a pair or a capture history");
      return [{ id: "history", role: "review_history", input: history }];
    }
    return [
      { id: "compare", role: "compare_captures", input: search },
      { id: "draft", role: "draft_sections", input: brief },
    ];
  }],
  finish(_input, outcomes) {
    if (outcomes.has("history")) return outcomes.get("history").output;
    const report = combineEditorialReview(outcomes.get("compare").output, outcomes.get("draft").output);
    const review = report.status === "ready_for_review"
      ? { status: "pending_human_review", artifact_sha256: digest(report.proposal) }
      : { status: "held" };
    return { ...report, review };
  },
};
