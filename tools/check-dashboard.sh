#!/usr/bin/env bash
set -euo pipefail

if [[ "$#" != 0 && "$#" != 2 ]]; then
  echo 'Usage: bash tools/check-dashboard.sh [dashboard.html verification-receipt.json]' >&2
  exit 2
fi

if [[ -z "${CHROME:-}" ]]; then
  CHROME=$(command -v google-chrome || command -v chromium || true)
fi
[[ -n "$CHROME" ]] || { echo 'Set CHROME to an installed Chrome or Chromium binary.' >&2; exit 1; }
scratch=$(mktemp -d)
trap 'rm -rf "$scratch"' EXIT
dashboard=${1:-dashboard/index.html}
receipt=${2:-"$scratch/verification-receipt.json"}
if [[ "$#" == 0 ]]; then
  npm run agent --silent > "$receipt"
fi
node --input-type=module - "$scratch/held-input.json" <<'JS'
import { writeFileSync } from "node:fs";
import { workflow } from "./src/agent-workflow.mjs";
const input = await workflow.demo();
input.search.after.coverage = "partial";
writeFileSync(process.argv[2], JSON.stringify(input));
JS
npm run agent --silent -- "$scratch/held-input.json" > "$scratch/held-receipt.json"
node --input-type=module - "$scratch/check.html" "$dashboard" "$receipt" "$scratch/held-receipt.json" <<'JS'
import { readFileSync, writeFileSync } from "node:fs";
import { basename } from "node:path";
const [output, dashboard, ready, held] = process.argv.slice(2);
const html = readFileSync(dashboard, "utf8");
const quoted = text => JSON.stringify(text).replaceAll("<", "\\u003c");
const test = `<script type="module">
  const report = document.querySelector("#report");
  const select = document.querySelector("#sample");
  const input = document.querySelector("#upload");
  const source = document.querySelector("#source");
  const require = (value, label) => { if (!value) throw new Error("dashboard smoke failed: " + label); };
  function verifyReady() {
    require(report.dataset.status === "ready_for_review", "ready to review");
    require(report.querySelectorAll("tbody tr").length === 3, "ranking changes");
    const copy = report.querySelector("figure .pair");
    require(copy?.children[0].textContent.includes("Check the mirror assembly during inspection."), "existing copy");
    require(copy?.children[1].textContent.includes("Inspect the mirror fasteners"), "proposed copy");
    require(copy?.nextElementSibling?.textContent === "Inspect the mirror fasteners after removing the storage cover.", "source excerpt");
    for (const url of ["https://search.example/a", "https://search.example/b", "https://docs.example/inspection"]) {
      require(report.querySelector('a[href="' + url + '"]'), url);
    }
  }
  async function upload(json, name) {
    const changed = new Promise(resolve => {
      const observer = new MutationObserver(() => { observer.disconnect(); resolve(); });
      observer.observe(source, { childList: true });
    });
    const data = new DataTransfer();
    data.items.add(new File([json], name, { type: "application/json" }));
    input.files = data.files;
    input.dispatchEvent(new Event("change"));
    await changed;
    require(source.textContent === "Loaded report · " + name, "receipt loaded through file input");
  }
  verifyReady();
  select.value = "coverage";
  select.dispatchEvent(new Event("change"));
  require(report.dataset.status === "held", "coverage example held");
  require(report.textContent.includes("incomplete coverage"), "coverage example reason");
  select.value = "context";
  select.dispatchEvent(new Event("change"));
  require(report.textContent.includes("different search settings"), "context example reason");
  await upload(${quoted(readFileSync(ready, "utf8"))}, ${quoted(basename(ready))});
  verifyReady();
  await upload(${quoted(readFileSync(held, "utf8"))}, ${quoted(basename(held))});
  require(report.dataset.status === "held", "loaded receipt held");
  require(report.textContent.includes("incomplete coverage"), "loaded receipt hold reason");
  require(!report.querySelector("tbody tr"), "held receipt hides ranking deltas");
  document.body.dataset.smoke = "passed";
</script>`;
writeFileSync(output, html.replace("</body>", () => test + "</body>"));
JS
flags=(--headless --disable-background-networking --disable-extensions --no-first-run --virtual-time-budget=5000 --dump-dom)
if [[ "${CI:-}" == true ]]; then flags+=(--no-sandbox --disable-dev-shm-usage); fi
"$CHROME" "${flags[@]}" --user-data-dir="$scratch/profile" "file://$scratch/check.html" > "$scratch/dom.html"
node -e 'const html = require("node:fs").readFileSync(process.argv[1], "utf8"); if (!html.includes("<body data-smoke=\"passed\">")) process.exit(1);' "$scratch/dom.html"
echo 'Dashboard smoke passed'
