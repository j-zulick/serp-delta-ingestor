#!/usr/bin/env node
import { readFileSync } from "node:fs";
import { searchEditorialReview } from "../src/content-work.mjs";
import { reviewCaptureHistory } from "../src/capture-history.mjs";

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
  if (input?.history !== undefined && (input.search !== undefined || input.brief !== undefined)) {
    throw new TypeError("Choose a pair or a capture history");
  }
  const result = input?.history === undefined ? searchEditorialReview(input) : reviewCaptureHistory(input.history);
  console.log(JSON.stringify(result, null, 2));
} catch (error) {
  console.error("Invalid review input:", error.message);
  process.exitCode = 2;
}
