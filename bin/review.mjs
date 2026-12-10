#!/usr/bin/env node
import { readFileSync } from "node:fs";
import { searchEditorialReview } from "../src/content-work.mjs";
import { reviewCaptureHistory } from "../src/capture-history.mjs";
import { reviewCitationTriage } from "../src/citation-triage.mjs";

const [inputFile, ...extra] = process.argv.slice(2);
if (extra.length || inputFile === "--help") {
  console.error("Usage: node bin/review.mjs [input.json|-]");
  process.exit(extra.length ? 2 : 0);
}

try {
  const readFixture = name => JSON.parse(readFileSync(
    new URL(`../fixtures/${name}.json`, import.meta.url), "utf8",
  ));
  const input = inputFile
    ? JSON.parse(readFileSync(inputFile === "-" ? 0 : inputFile, "utf8"))
    : { search: readFixture("features"), brief: readFixture("brief") };
  const { search, brief, history, citation_triage } = input;
  if (Number(search !== undefined || brief !== undefined) +
      Number(history !== undefined) + Number(citation_triage !== undefined) > 1) {
    throw new TypeError("Choose one review input mode");
  }
  if (process.env.JEV_PASSAGE_CHECK === "1") {
    console.error("JEV_PASSAGE_CHECK=1 is ignored here: bin/review.mjs does not run the Jev passage check; use npm run agent.");
  }
  const result = citation_triage !== undefined ? reviewCitationTriage(citation_triage)
    : history !== undefined ? reviewCaptureHistory(history) : searchEditorialReview(input);
  console.log(JSON.stringify(result, null, 2));
} catch (error) {
  console.error("Invalid review input:", error.message);
  process.exitCode = 2;
}
