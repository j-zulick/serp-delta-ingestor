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
  npm run agent --silent -- fixtures/brake-pad-case.json > "$receipt"
fi
npm run agent --silent > "$scratch/pair-receipt.json"
node --input-type=module - "$scratch/held-input.json" <<'JS'
import { writeFileSync } from "node:fs";
import { workflow } from "./src/agent-workflow.mjs";
const input = await workflow.demo();
input.search.after.coverage = "partial";
writeFileSync(process.argv[2], JSON.stringify(input));
JS
npm run agent --silent -- "$scratch/held-input.json" > "$scratch/held-receipt.json"
npm run agent --silent -- fixtures/citation-triage.json > "$scratch/triage-receipt.json"
node --input-type=module - "$scratch/check.html" "$dashboard" "$receipt" "$scratch/held-receipt.json" "$scratch/pair-receipt.json" "$scratch/triage-receipt.json" <<'JS'
import { readFileSync, writeFileSync } from "node:fs";
import { basename } from "node:path";
const [output, dashboard, history, held, ready, triage] = process.argv.slice(2);
const html = readFileSync(dashboard, "utf8");
const quoted = text => JSON.stringify(text).replaceAll("<", "\\u003c");
const test = `<script type="module">
  window.addEventListener("error", event => { document.body.dataset.smokeError = event.message; });
  window.addEventListener("unhandledrejection", event => {
    document.body.dataset.smokeError = event.reason?.message ?? String(event.reason);
  });
  document.body.dataset.smokePhase = "brake-pad case";
  const report = document.querySelector("#report");
  const select = document.querySelector("#sample");
  const input = document.querySelector("#upload");
  const source = document.querySelector("#source");
  const require = (value, label) => { if (!value) throw new Error("dashboard smoke failed: " + label); };
  function choose(element, value) {
    element.value = value;
    element.dispatchEvent(new Event("change"));
  }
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
  async function verifyQueue() {
    require(report.dataset.status === "queue_ready", "queue loaded");
    const picker = document.querySelector("#queue-item");
    const detail = document.querySelector(".queue-detail");
    require(picker.options.length === 3, "three demo decisions");
    require(detail.dataset.decision === "review", "sustained item flagged");
    require(detail.textContent.includes("Editorial approval: pending human review."), "approval remains human");
    require(detail.querySelector("figure .pair").textContent.includes("Inspect the mirror fasteners"), "proposed copy");
    require(detail.querySelector("figure .pair").textContent.includes("Check the mirror assembly"), "existing copy");
    require(detail.querySelector("blockquote").textContent.includes("Inspect the mirror fasteners"), "cited excerpt");
    require(detail.textContent.includes("inspection-1") && detail.textContent.includes("2 complete pairs"), "decision evidence");
    const capture = detail.querySelector(".queue-captures summary");
    require(capture.textContent.includes("inspection-1"), "inspectable baseline");
    capture.click();
    require(capture.parentElement.open && capture.parentElement.textContent.includes("Verified absent"), "baseline coverage revealed");
    const create = URL.createObjectURL;
    const click = HTMLAnchorElement.prototype.click;
    let blob;
    try {
      URL.createObjectURL = value => { blob = value; return "blob:fixture"; };
      HTMLAnchorElement.prototype.click = function () { require(this.download === "serp-delta-review.json", "packet filename"); };
      detail.querySelector("button").click();
    } finally {
      URL.createObjectURL = create;
      HTMLAnchorElement.prototype.click = click;
    }
    const packet = await blob.text();
    const parsed = JSON.parse(packet);
    require(parsed.schema === "serp-delta-editorial-packet/1" && parsed.rule.id === "same-direction-twice", "portable packet");
    require(parsed.item.capture_ids.length === 3 && parsed.item.captures[0].coverage === "complete" &&
      parsed.item.approval.status === "pending_human_review" &&
      parsed.item.proposal.sections[0].citations.length, "exported capture IDs, coverage, approval, and excerpt");
    choose(picker, "1");
    require(detail.dataset.decision === "watch", "isolated item watched");
    choose(picker, "2");
    require(detail.dataset.decision === "needs_another_capture" &&
      detail.textContent.includes("unknown coverage"), "incomplete item held");
    await upload(packet, "review-packet.json");
    require(document.querySelector("#queue-item").options.length === 1 &&
      document.querySelector(".queue-detail").dataset.decision === "review", "portable packet replayed");
  }
  function verifyBrakePads() {
    require(report.dataset.status === "queue_ready", "brake-pad queue loaded");
    const detail = document.querySelector(".queue-detail");
    require(detail.dataset.decision === "review" && detail.textContent.includes("pads-1"), "repeated case flagged");
    require(detail.textContent.includes("AI Overview citation · added · 2 follow-up(s)"), "citation change shown");
    require(detail.textContent.includes("People Also Ask · Relevant") &&
      detail.textContent.includes("Related search · Excluded") &&
      detail.textContent.includes("People Also Ask · Needs a source"), "editorial dispositions shown");
    require(detail.querySelector("figure .pair").textContent.includes("separate line items"), "supported proposal shown");
    const picker = document.querySelector("#queue-item");
    choose(picker, "2");
    require(detail.dataset.decision === "needs_another_capture" &&
      detail.textContent.includes("unknown coverage"), "brake-pad coverage hold");
  }
  verifyBrakePads();
  document.body.dataset.smokePhase = "legacy receipt and packet";
  choose(select, "history");
  await verifyQueue();
  choose(select, "ready");
  verifyReady();
  choose(select, "coverage");
  require(report.dataset.status === "held", "coverage example held");
  require(report.textContent.includes("incomplete coverage"), "coverage example reason");
  choose(select, "context");
  require(report.textContent.includes("different search settings"), "context example reason");
  await upload(${quoted(readFileSync(ready, "utf8"))}, ${quoted(basename(ready))});
  verifyReady();
  await upload(${quoted(readFileSync(held, "utf8"))}, ${quoted(basename(held))});
  require(report.dataset.status === "held", "loaded receipt held");
  require(report.textContent.includes("incomplete coverage"), "loaded receipt hold reason");
  require(!report.querySelector("tbody tr"), "held receipt hides ranking deltas");
  await upload(${quoted(readFileSync(history, "utf8"))}, ${quoted(basename(history))});
  verifyBrakePads();
  require(!report.querySelector(".queue-actions a") && !location.hash, "import has no URL sharing");
  document.body.dataset.smokePhase = "record approval";
  choose(document.querySelector("#queue-item"), "0");
  const form = document.querySelector(".editorial-handoff form");
  form.querySelector("input").value = "Demo editor";
  form.querySelector("textarea").value = "The edit matches the synthetic evidence.";
  function decisionVisible(expected) {
    return new Promise(resolve => {
      const selector = '[data-editorial-decision="' + expected + '"]';
      if (report.querySelector(selector)) return resolve();
      const observer = new MutationObserver(() => {
        if (!report.querySelector(selector)) return;
        observer.disconnect();
        resolve();
      });
      observer.observe(report, { childList: true, subtree: true, attributes: true });
    });
  }
  require(form.querySelector("select").value === "", "approval requires an explicit decision");
  form.querySelector("select").value = "approve";
  const approved = decisionVisible("approve");
  form.requestSubmit();
  await approved;
  require(report.textContent.includes("Updated page preview"), "approval creates a local preview");
  async function exported(label, filename) {
    const create = URL.createObjectURL;
    const click = HTMLAnchorElement.prototype.click;
    let blob;
    try {
      URL.createObjectURL = value => { blob = value; return "blob:fixture"; };
      HTMLAnchorElement.prototype.click = function () { require(this.download === filename, "handoff filename"); };
      [...report.querySelectorAll("button")].find(button => button.textContent === label).click();
    } finally {
      URL.createObjectURL = create;
      HTMLAnchorElement.prototype.click = click;
    }
    return blob.text();
  }
  document.body.dataset.smokePhase = "export approval and page";
  const exportedPage = await exported("Download updated page", "serp-delta-updated-page.html");
  require(exportedPage.includes("separate line items"), "updated HTML retains the approved copy");
  const handoff = await exported("Download editorial handoff", "serp-delta-review.json");
  const saved = JSON.parse(handoff);
  require(saved.decision_receipt.decision === "approve" && saved.applied_page.sections[0].text.includes("separate line items") &&
    saved.item.proposal.sections[0].citations[0].quote === saved.applied_page.sections[0].text, "export binds exact evidence and edit");
  document.body.dataset.smokePhase = "replay approval";
  await upload(handoff, "approved-handoff.json");
  await decisionVisible("approve");
  require(report.textContent.includes("Updated page preview"), "reopened decision replays the approved page");
  document.body.dataset.smokePhase = "reject stale revision";
  saved.item.proposal.revision = "stale-r2";
  await upload(JSON.stringify(saved), "stale-handoff.json");
  await decisionVisible("held");
  require(report.textContent.includes("Record a new decision") &&
    !report.textContent.includes("Updated page preview"), "stale revision blocks the preview");
  document.body.dataset.smokePhase = "faceted fixture";
  choose(select, "facets");
  const search = document.querySelector("#queue-search");
  const watch = report.querySelector('input[name="decision"][value="watch"]');
  const review = report.querySelector('input[name="decision"][value="review"]');
  const mobile = report.querySelector('input[name="device"][value="mobile"]');
  const summary = report.querySelector(".queue-results");
  require(summary.textContent.includes("4 of 4"), "full faceted fixture");
  watch.focus();
  watch.click();
  review.click();
  mobile.click();
  require(document.activeElement === watch, "filter update retains focus");
  require(review.checked && review.parentElement.textContent.includes("(0)"), "selected zero-count value preserved");
  require(summary.textContent.includes("1 of 4") && document.querySelector(".queue-detail").textContent.includes("winter manual"), "OR within decision, AND across devices");
  search.value = "nonpublic-demo-token";
  search.dispatchEvent(new Event("input"));
  require(summary.textContent.includes("No items match") && document.querySelector("#queue-item").disabled, "no-match view");
  const fixtureLink = report.querySelector(".queue-actions a");
  require(!fixtureLink.href.includes("nonpublic-demo-token"), "typed query stays out of link");
  const hashUpdate = new Promise(resolve => window.addEventListener("hashchange", resolve, { once: true }));
  fixtureLink.click();
  await hashUpdate;
  require(report.querySelector('input[name="device"][value="mobile"]').checked &&
    report.querySelector(".queue-results").textContent.includes("1 of 4"), "fixture link restores selected facets");
  report.querySelector(".queue-actions button").click();
  require(report.querySelector(".queue-results").textContent.includes("4 of 4"), "clear filters restores all items");
  require(document.documentElement.scrollWidth <= innerWidth, "faceted layout fits viewport");
  document.body.dataset.smokePhase = "citation triage";
  function verifyTriage() {
    const proposal = report.querySelector('[data-triage-decision="propose_edit"]');
    require(report.dataset.status === "triage_ready" && proposal?.textContent.includes("synthetic"), "synthetic proposal");
    require(proposal.querySelector('a[href="https://captures.example/front-brake-pads-us"]'), "saved capture can be traced");
    require(proposal.querySelector("details").textContent.includes("Rank 2 · 80"), "competing page score is visible");
    const investigate = report.querySelector('[data-triage-decision="investigate"]');
    const hold = report.querySelector('[data-triage-decision="hold"]');
    require(investigate.textContent.includes("Provider-reported pair") && !investigate.querySelector("form"), "lead stays in investigation");
    require(hold.textContent.includes("Target Unknown") && !hold.querySelector("form"), "missing coverage stays held");
  }
  choose(select, "triage");
  verifyTriage();
  await upload(${quoted(readFileSync(triage, "utf8"))}, ${quoted(basename(triage))});
  verifyTriage();
  const triageForm = report.querySelector(".editorial-handoff form");
  triageForm.querySelector("input").value = "Fixture editor";
  triageForm.querySelector("textarea").value = "The saved citation and installation excerpt support the edit.";
  triageForm.querySelector("select").value = "approve";
  const triageApproved = decisionVisible("approve");
  triageForm.requestSubmit();
  await triageApproved;
  const triageHandoff = await exported("Download editorial handoff", "serp-delta-citation-triage.json");
  await upload(triageHandoff, "approved-triage.json");
  await decisionVisible("approve");
  const changedTriage = JSON.parse(triageHandoff);
  changedTriage.cases[0].coverage.target_score += 1;
  await upload(JSON.stringify(changedTriage), "changed-triage.json");
  await decisionVisible("held");
  require(!report.textContent.includes("Updated page preview"), "changed evidence requires a new decision");
  document.body.dataset.smokePhase = "imported triage coverage";
  const freshTriage = () => JSON.parse(${quoted(readFileSync(triage, "utf8"))});
  const unknownTarget = freshTriage();
  unknownTarget.result.cases[0].coverage.target_score = null;
  await upload(JSON.stringify(unknownTarget), "unknown-target.json");
  require(!report.querySelector('[data-triage-decision="propose_edit"]') &&
    report.textContent.includes("unavailable score remains unknown") &&
    !report.querySelector(".editorial-handoff form") &&
    !report.textContent.includes("Updated page preview"), "unknown target prevents a fresh approval");
  const unknownCompetitor = JSON.parse(triageHandoff);
  unknownCompetitor.cases[0].coverage.competitor_avg_score = null;
  await upload(JSON.stringify(unknownCompetitor), "unknown-competitor.json");
  require(!report.querySelector(".editorial-handoff form") &&
    !report.textContent.includes("Updated page preview"), "unknown competitor prevents approval replay");
  const zeroTarget = freshTriage();
  zeroTarget.result.cases[0].coverage.target_score = 0;
  await upload(JSON.stringify(zeroTarget), "zero-target.json");
  const zeroProposal = report.querySelector('[data-triage-decision="propose_edit"]');
  require(zeroProposal?.textContent.includes("Target 0") &&
    zeroProposal.querySelector(".editorial-handoff form"), "known zero still supports review");
  const noGap = freshTriage();
  noGap.result.cases[0].coverage.target_score = 100;
  await upload(JSON.stringify(noGap), "no-coverage-gap.json");
  require(!report.querySelector(".editorial-handoff form") &&
    report.textContent.includes("Review other topics"), "no coverage gap stays in investigation");
  document.body.dataset.smoke = "passed";
</script>`;
writeFileSync(output, html.replace(/<\/body>\s*<\/html>\s*$/i, closing => test + closing));
JS
flags=(--headless --disable-background-networking --disable-extensions --no-first-run "--window-size=${DASHBOARD_WINDOW_SIZE:-1280,900}")
if [[ "${CI:-}" == true ]]; then flags+=(--no-sandbox --disable-dev-shm-usage); fi
node tools/dashboard/check-chrome.mjs "$CHROME" "$scratch/check.html" "${flags[@]}" --user-data-dir="$scratch/profile"
