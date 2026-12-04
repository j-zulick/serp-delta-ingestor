const samples = JSON.parse(document.querySelector("#examples").textContent);
const source = document.querySelector("#source");
const view = document.querySelector("#report");
const reasons = {
  context_mismatch: "The captures used different search settings.",
  incomplete_coverage: "One or both captures have incomplete coverage.",
  nonincreasing_observation_time: "The second capture must be newer than the first.",
  feature_coverage_unknown: "AI Overview coverage could not be verified.",
};
const labels = { moved: "Moved", entered: "Entered", left: "Left" };
const decisions = { review: "Review", watch: "Watch", needs_another_capture: "Needs another capture" };
const facetNames = { decision: "Decision", device: "Device", provider: "Provider / engine", coverage: "AI Overview coverage", reason: "Reason" };
const historyReasons = {
  sustained_change: "The same change appeared in both follow-ups.",
  isolated_change: "Changes appeared, but none repeated across both follow-ups.",
  no_observed_change: "The two follow-ups matched the baseline.",
  insufficient_observations: "The rule requires three distinct observations.",
  incomplete_organic_coverage: "At least one organic comparison lacks complete coverage.",
  unknown_ai_overview_coverage: "At least one AI Overview comparison has unknown coverage.",
  provider_context_mismatch: "At least one provider response disagrees with its declared search settings.",
  conflicting_capture_time: "Different captures share a timestamp in this decision window.",
};
const featureStates = { observed: "Observed", absent: "Verified absent", unknown: "Unknown" };
const facetCaptions = { ...decisions, ...featureStates, mixed: "Mixed observed and absent" };
const fixtureOptions = Object.fromEntries(Object.entries(samples).filter(([, sample]) =>
  sample.schema === "serp-delta-review-queue/1"));

function node(tag, text, className) {
  const e = document.createElement(tag);
  if (text !== undefined) e.textContent = text;
  if (className) e.className = className;
  return e;
}

function link(url) {
  const text = typeof url === "string" ? url : "";
  try {
    const parsed = new URL(text);
    if (!["http:", "https:"].includes(parsed.protocol) || parsed.username || parsed.password) return node("span", text);
    const anchor = node("a", text);
    anchor.href = parsed.href;
    anchor.target = "_blank";
    anchor.rel = "noopener noreferrer";
    return anchor;
  } catch {
    return node("span", text);
  }
}

function panel(title) {
  const e = node("section", undefined, "panel");
  e.append(node("h2", title));
  return e;
}

function columns(beforeTitle, afterTitle, before, after) {
  const grid = node("div", undefined, "pair");
  for (const [title, body] of [[beforeTitle, before], [afterTitle, after]]) {
    const col = node("div");
    col.append(node("h3", title), body);
    grid.append(col);
  }
  return grid;
}

function rankPanel(findings) {
  const e = panel("Organic rankings");
  const organic = findings.organic;
  if (organic.status !== "compared") {
    e.append(node("p", "Ranking changes are held for this pair.", "muted"));
    return e;
  }
  const scroll = node("div", undefined, "table-scroll");
  const dates = node("p", organic.before + " → " + organic.after, "muted");
  const table = node("table");
  const head = table.createTHead().insertRow();
  for (const label of ["Page", "Before", "After", "Change"]) {
    const th = node("th", label);
    th.scope = "col";
    head.append(th);
  }
  const rows = table.createTBody();
  for (const change of organic.changes) {
    const row = rows.insertRow();
    row.insertCell().append(link(change.url));
    row.insertCell().textContent = change.before ?? "—";
    row.insertCell().textContent = change.after ?? "—";
    row.insertCell().textContent = labels[change.type] ?? change.type;
  }
  if (!organic.changes.length) {
    const cell = rows.insertRow().insertCell();
    cell.colSpan = 4;
    cell.textContent = "No changes in the saved rankings.";
  }
  scroll.append(table);
  e.append(dates, scroll);
  return e;
}

function citationList(links, empty) {
  if (!links?.length) return node("p", empty, "muted");
  const list = node("ul");
  for (const url of links) {
    const item = node("li");
    item.append(link(url));
    list.append(item);
  }
  return list;
}

function featurePanel(findings) {
  const e = panel("AI Overview citations");
  if (findings.status !== "compared") {
    e.append(node("p", "Citation changes are held for this pair.", "muted"));
    return e;
  }
  e.append(columns("Before only · removed", "After only · added",
    citationList(findings.citations_removed, "No verified removals."),
    citationList(findings.citations_added, "No verified additions.")));
  return e;
}

function proposalPanel(proposal) {
  const e = panel("Editorial copy");
  e.append(node("p", proposal.title, "muted"));
  for (const section of proposal.sections) {
    const figure = node("figure");
    figure.append(node("h3", section.heading), columns(
      "Before · existing copy", "After · proposed copy",
      node("p", section.before_text ?? "Existing copy was not supplied.", section.before_text ? "copy" : "muted"),
      node("p", section.proposed_text ?? "The supplied evidence does not support a draft.", section.proposed_text ? "copy" : "muted"),
    ));
    for (const citation of section.citations ?? []) {
      const quote = node("blockquote", citation.quote);
      const caption = node("figcaption");
      caption.append(link(citation.url));
      figure.append(quote, caption);
    }
    e.append(figure);
  }
  return e;
}

function capturePanel(item) {
  const e = panel("Saved captures");
  e.classList.add("queue-captures");
  const used = new Set(item.capture_ids);
  for (const capture of item.captures) {
    const details = node("details", undefined, "capture");
    details.append(node("summary", capture.id + " · " + capture.observed_at + (used.has(capture.id) ? " · decision window" : "")));
    details.append(node("p", "Organic coverage: " + capture.coverage + " · AI Overview: " + featureStates[capture.feature.state]));
    const ranks = node("ol");
    for (const result of capture.results) {
      const row = node("li");
      row.value = result.rank;
      row.append(link(result.url));
      ranks.append(row);
    }
    details.append(ranks, node("h3", "Saved AI Overview citation links"),
      citationList(capture.feature.links, "No citation links recorded."));
    e.append(details);
  }
  return e;
}

function opportunitiesPanel(rows) {
  const section = panel("Editorial opportunities");
  const statuses = {
    eligible: "Relevant", out_of_scope: "Excluded", requires_source: "Needs a source", not_observed: "Unobserved",
  };
  for (const row of rows) {
    const category = row.kind === "people_also_ask" ? "People Also Ask" : "Related search";
    section.append(node("h3", row.text),
      node("p", category + " · " + statuses[row.disposition] + " · " + row.rationale +
        (row.capture_ids.length ? " Captures " + row.capture_ids.join(", ") + "." : "")));
  }
  return section;
}

function observationsPanel(item) {
  const e = panel("Observed changes");
  const list = node("ul");
  for (const signal of item.signals) {
    const row = node("li");
    const channel = signal.kind === "organic" ? "Organic rank" : "AI Overview citation";
    row.append(channel + " · " + signal.direction + " · " + signal.count + " follow-up(s) · ", link(signal.url),
      " · " + signal.capture_ids.join(", "));
    list.append(row);
  }
  e.append(list.children.length ? list : node("p", "No changes established in the available comparisons.", "muted"));
  for (const pair of item.comparisons) {
    const details = node("details", undefined, "capture");
    details.append(node("summary", pair.before_id + " → " + pair.after_id), rankPanel({ organic: pair.organic }),
      featurePanel({ status: pair.ai_overview.status, citations_added: pair.ai_overview.added, citations_removed: pair.ai_overview.removed }));
    e.append(details);
  }
  return e;
}

function download(filename, content, type) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const anchor = node("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function downloadPacket(rule, item, handoff = {}) {
  const packet = { schema: "serp-delta-editorial-packet/1", rule, item, ...handoff };
  download("serp-delta-review.json", JSON.stringify(packet, null, 2) + "\n", "application/json");
}

function pagePreview(page) {
  const article = node("article");
  article.append(node("h3", page.title));
  for (const part of page.sections) {
    article.append(node("h4", part.heading), node("p", part.text, "copy"));
  }
  return article;
}

function reviewDecisionPanel(rule, item, previous, exportOutcome = handoff => downloadPacket(rule, item, handoff)) {
  const section = panel("Editorial handoff");
  section.classList.add("editorial-handoff");
  const form = node("form");
  const reviewer = node("input");
  reviewer.required = true;
  reviewer.maxLength = 80;
  const rationale = node("textarea");
  rationale.required = true;
  rationale.maxLength = 500;
  const decision = node("select");
  decision.required = true;
  const placeholder = node("option", "Choose a decision");
  placeholder.value = "";
  placeholder.disabled = true;
  placeholder.selected = true;
  decision.append(placeholder);
  for (const [value, title] of [["approve", "Approve"], ["revise", "Request revision"], ["dismiss", "Dismiss"]]) {
    const option = node("option", title);
    option.value = value;
    decision.append(option);
  }
  for (const [caption, field] of [["Reviewer label", reviewer], ["Decision", decision], ["Rationale", rationale]]) {
    const label = node("label", caption);
    label.append(field);
    form.append(label);
  }
  const submit = node("button", "Record decision");
  submit.type = "submit";
  form.append(submit);
  const outcome = node("div");
  outcome.setAttribute("aria-live", "polite");
  section.append(form, outcome);
  let operation = 0;

  function show(receipt, page) {
    const labels = { approve: "Approved", revise: "Revision requested", dismiss: "Dismissed" };
    outcome.replaceChildren(node("p", labels[receipt.decision] + " · " + receipt.reviewer + " · " + receipt.recorded_at, "state"),
      node("p", receipt.rationale),
      node("p", "Base revision " + receipt.base_revision + " · Draft SHA-256 " + receipt.draft_sha256, "muted"));
    const packet = node("button", "Download editorial handoff");
    packet.addEventListener("click", () => exportOutcome({ decision_receipt: receipt, applied_page: page }));
    outcome.append(packet);
    if (page) {
      outcome.append(panel("Updated page preview"));
      outcome.lastElementChild.append(pagePreview(page));
      const exportPage = node("button", "Download updated page");
      exportPage.addEventListener("click", () => download("serp-delta-updated-page.html",
        "<!doctype html><html lang=\"en\"><meta charset=\"utf-8\"><title>Editorial preview</title><body>" +
        pagePreview(page).outerHTML + "</body></html>\n", "text/html"));
      outcome.append(exportPage);
    }
    outcome.dataset.editorialDecision = receipt.decision;
  }

  async function loadReceipt(receipt) {
    const request = ++operation;
    try {
      const page = await editorialHandoff.replay(item, receipt);
      if (request === operation) show(receipt, page);
    } catch (error) {
      if (request !== operation) return;
      outcome.replaceChildren(node("p", error.message, "held"));
      outcome.dataset.editorialDecision = "held";
    }
  }

  form.addEventListener("submit", async event => {
    event.preventDefault();
    submit.disabled = true;
    delete outcome.dataset.editorialDecision;
    outcome.replaceChildren();
    const request = ++operation;
    try {
      const receipt = await editorialHandoff.record(item, {
        reviewer: reviewer.value, decision: decision.value, rationale: rationale.value,
      });
      if (request === operation) await loadReceipt(receipt);
    } catch (error) {
      if (request === operation) {
        outcome.replaceChildren(node("p", error.message, "held"));
        outcome.dataset.editorialDecision = "held";
      }
    } finally {
      submit.disabled = false;
    }
  });
  if (previous) void loadReceipt(previous);
  return section;
}

function renderQueue(queue, fixture, restored) {
  if (!queue.rule?.description || !queue.items?.length || queue.items.some(item =>
    !decisions[item.decision] || !Array.isArray(item.captures) || !Array.isArray(item.capture_ids) ||
    !Array.isArray(item.signals) || !Array.isArray(item.comparisons) || !item.context || !item.approval || !item.counts)) {
    throw new Error("Choose a valid capture history receipt or review packet.");
  }
  const navigation = panel("Editorial review queue");
  const totals = Object.entries(decisions).map(([key, caption]) =>
    caption + " " + queue.items.filter(item => item.decision === key).length);
  navigation.append(node("p", totals.join(" · ")), node("p", queue.rule.description, "muted"));
  const field = node("label", "Inspect queue item", "queue-picker");
  const select = node("select");
  select.id = "queue-item";
  field.append(select);
  const rows = queueFilters.index(queue.items);
  const sourceIndex = new Map(queue.items.map((item, index) => [item, index]));
  const selected = restored?.selected ?? {};
  let preferredId = restored?.preferredId;
  let displayedItem;
  const searchLabel = node("label", "Search saved contexts", "queue-picker");
  const search = node("input");
  search.id = "queue-search";
  search.type = "search";
  search.maxLength = 200;
  searchLabel.append(search);
  const facets = node("div", undefined, "queue-facets");
  const reset = node("button", "Clear filters");
  reset.type = "button";
  const status = node("p", undefined, "queue-results");
  status.setAttribute("role", "status");
  const share = fixture && node("a", "Link to fixture filters");
  const facetFields = new Map();
  for (const [key, counts] of Object.entries(queueFilters.filter(rows, "", {}).facets)) {
    const group = node("fieldset");
    group.append(node("legend", facetNames[key]));
    const options = new Map();
    for (const value of [...counts.keys()].sort()) {
      const label = node("label");
      const toggle = node("input");
      toggle.type = "checkbox";
      toggle.name = key;
      toggle.value = value;
      const caption = node("span");
      toggle.addEventListener("change", () => {
        selected[key] ??= new Set();
        if (toggle.checked) selected[key].add(value);
        else selected[key].delete(value);
        refresh();
      });
      label.append(toggle, caption);
      group.append(label);
      options.set(value, { toggle, caption });
    }
    facets.append(group);
    facetFields.set(key, options);
  }
  const actions = node("div", undefined, "queue-actions");
  actions.append(reset);
  if (share) actions.append(share);
  navigation.append(searchLabel, facets, actions, status, field);
  const detail = node("div", undefined, "queue-detail");
  function inspect(item) {
    if (item === displayedItem) return;
    displayedItem = item;
    if (!item) {
      delete detail.dataset.decision;
      detail.replaceChildren();
      return;
    }
    detail.dataset.decision = item.decision;
    const decision = panel(decisions[item.decision]);
    const { context, counts } = item;
    decision.append(node("p", historyReasons[item.reason] ?? item.reason),
      node("p", [context.query, context.provider, context.engine, context.device, context.market,
        context.location ?? "Location unspecified", context.language, context.session ?? "Session unrecorded",
        "Top " + context.depth].join(" · "), "muted"),
      node("p", counts.captures + " distinct captures · " + counts.duplicates + " duplicates · " + counts.window +
        " in window · " + counts.organic_comparisons + " organic comparisons · " + counts.ai_overview_comparisons +
        " AI Overview comparisons · " + counts.comparable_pairs + " complete pairs"));
    if (item.approval.status === "pending_human_review") {
      decision.append(node("p", "Editorial approval: pending human review.", "state"));
    } else if (item.approval.status === "held_for_evidence") {
      decision.append(node("p", "Editorial approval: held until supporting excerpts are available.", "held"));
    }
    const exportButton = node("button", "Download review packet");
    exportButton.type = "button";
    exportButton.addEventListener("click", () => downloadPacket(queue.rule, item));
    decision.append(exportButton);
    detail.replaceChildren(decision, observationsPanel(item), capturePanel(item));
    if (item.opportunities?.length) detail.append(opportunitiesPanel(item.opportunities));
    if (item.proposal) detail.append(proposalPanel(item.proposal));
    if (item.approval.status === "pending_human_review" && item.proposal?.schema?.url) {
      detail.append(reviewDecisionPanel(queue.rule, item, queue.decision_receipt));
    }
  }

  function refresh() {
    const { facets: counts, items } = queueFilters.filter(rows, search.value, selected);
    for (const [key, options] of facetFields) {
      for (const [value, { toggle, caption }] of options) {
        toggle.checked = selected[key]?.has(value) ?? false;
        caption.textContent = (facetCaptions[value] ?? historyReasons[value] ?? value) + " (" + counts[key].get(value) + ")";
      }
    }
    select.replaceChildren(...items.map(item => {
      const caption = [item.context.query, item.context.device, decisions[item.decision]].join(" · ");
      const option = node("option", caption);
      option.value = String(sourceIndex.get(item));
      return option;
    }));
    select.disabled = !items.length;
    const item = queueFilters.preferredItem(items, preferredId);
    if (item) select.value = String(sourceIndex.get(item));
    status.textContent = items.length ? `Showing ${items.length} of ${rows.length} queue items.` :
      "No items match. Change or clear the filters.";
    if (share) {
      share.href = queueFilters.share(fixture, rows, selected, item?.id);
      share.title = "Shares public fixture facets only. Search text stays on this device.";
    }
    inspect(item);
  }

  select.addEventListener("change", () => {
    preferredId = queue.items[Number(select.value)].id;
    refresh();
  });
  search.addEventListener("input", refresh);
  reset.addEventListener("click", () => {
    search.value = "";
    for (const choices of Object.values(selected)) choices.clear();
    refresh();
  });
  refresh();
  view.replaceChildren(navigation, detail);
  view.dataset.status = "queue_ready";
}

function reportFrom(value) {
  if (Array.isArray(value) && value.length === 1) value = value[0];
  const rawItems = value?.data?.resultData?.runData?.["Evaluate sample"]?.[0]?.data?.main?.[0];
  if (Array.isArray(rawItems) && rawItems.length === 1) value = rawItems[0];
  return value?.schema === "portfolio-agent-run/1" ? value.result : value?.json ?? value;
}

function renderCitationTriage(report) {
  const outcomes = { propose_edit: "Propose edit", investigate: "Investigate", hold: "Hold" };
  const next = {
    source_backed_gap: "Review the proposed copy against the original passage.",
    citation_unverified: "Check a saved response for a direct citation before editing.",
    citation_evidence_missing: "Save a comparable response with citation evidence.",
    coverage_missing: "Import a matching saved Content Helper topic receipt.",
    coverage_context_mismatch: "Recheck the keyword, country and target URL.",
    coverage_stale: "Refresh coverage for this keyword and target.",
    coverage_unknown: "Recheck the page or report. An unavailable score remains unknown.",
    coverage_gap_not_shown: "Review other topics for a specific coverage gap.",
    source_passage_missing: "Find a dated passage that supports a change to the current copy.",
    target_revision_mismatch: "Supply the brief for this exact page and revision.",
  };
  if (!Array.isArray(report.cases) || !report.cases.length || report.cases.length > 12 ||
      report.cases.some(row => !Object.hasOwn(outcomes, row?.decision) || !Array.isArray(row.citation_evidence))) {
    throw new Error("Choose a valid AI Citation Triage receipt.");
  }
  const overview = panel("AI Citation Triage");
  overview.append(node("p", report.rule?.description));
  const save = node("button", "Download triage receipt");
  save.addEventListener("click", () => download("serp-delta-citation-triage.json",
    JSON.stringify(report, null, 2) + "\n", "application/json"));
  overview.append(save);
  const cards = report.cases.map(row => {
    let { decision, reason } = row;
    if (decision === "propose_edit") {
      const { target_score: targetScore, competitor_avg_score: competitorScore } = row.coverage ?? {};
      if (!Number.isInteger(targetScore) || targetScore < 0 || targetScore > 100 ||
          !Number.isFinite(competitorScore) || competitorScore < 0 || competitorScore > 100) {
        decision = "hold";
        reason = row.coverage ? "coverage_unknown" : "coverage_missing";
      } else if (targetScore >= competitorScore) {
        decision = "investigate";
        reason = "coverage_gap_not_shown";
      }
    }
    const card = panel(outcomes[decision] + " · " + row.topic);
    card.dataset.triageDecision = decision;
    const target = node("p");
    target.append(row.keyword + " · " + row.country + " · " + row.surface + " · ", link(row.target_url));
    card.append(target, node("p", next[reason] ?? "Inspect the saved evidence."));
    if (row.coverage) {
      const coverage = row.coverage;
      card.append(node("p", "Content Helper coverage · " + coverage.origin + " · Target " +
        (coverage.target_score ?? "Unknown") + " · Competitor average " +
        (coverage.competitor_avg_score ?? "Unknown") + " · SERP date " + coverage.serp_date +
        " · Receipt " + coverage.id, "muted"));
      if (coverage.competitor_pages?.length) {
        const pages = node("details");
        const list = node("ul");
        for (const page of coverage.competitor_pages) {
          const entry = node("li");
          entry.append("Rank " + page.position + " · " + (page.score ?? "Unknown") + " · ", link(page.url));
          list.append(entry);
        }
        pages.append(node("summary", "Competing page scores"), list);
        card.append(pages);
      }
    }
    for (const signal of row.citation_evidence) {
      const label = signal.kind === "saved_response" ? "Saved response" :
        signal.kind === "provider_pair" ? "Provider-reported pair" : "Aggregate count";
      const evidence = node("p", label + " · " + signal.provider + " · " + signal.surface + " · " +
        signal.id + " · " + signal.observed_at);
      if (signal.kind === "provider_pair") evidence.append(" · ", link(signal.url));
      if (signal.kind === "aggregate") evidence.append(" · ", String(signal.count));
      card.append(evidence);
      if (signal.kind === "saved_response") {
        const capture = node("p", (featureStates[signal.state] ?? "Unknown") + " · Capture: ");
        capture.append(link(signal.capture_ref));
        card.append(capture, citationList(signal.links, "No citation links recorded."));
      }
    }
    if (decision === "propose_edit" && row.item?.proposal) {
      const citation = row.citation_evidence.find(signal => signal.id === row.item.citation_evidence?.citation?.id);
      if (citation?.kind !== "saved_response" || citation.state !== "observed" ||
          !citation.links?.includes(row.target_url) || citation.country !== row.country ||
          citation.keyword !== row.keyword || citation.surface !== row.surface ||
          row.coverage?.keyword !== row.keyword || row.coverage.country !== row.country ||
          row.coverage.target_url !== row.target_url || row.coverage.topic !== row.topic ||
          row.item.proposal.schema?.url !== row.target_url) {
        throw new Error("The displayed evidence and proposed edit disagree. Regenerate the receipt.");
      }
      const approvalItem = {
        ...row.item,
        citation_evidence: { case_id: row.id, evaluated_at: report.reviewed_at, coverage: row.coverage, citation },
      };
      card.append(proposalPanel(row.item.proposal), reviewDecisionPanel(report.rule, approvalItem,
        report.approval_case_id === row.id ? report.decision_receipt : null, handoff => {
          const approved = { ...report, approval_case_id: row.id, ...handoff };
          download("serp-delta-citation-triage.json", JSON.stringify(approved, null, 2) + "\n", "application/json");
        }));
    }
    return card;
  });
  view.replaceChildren(overview, ...cards);
  view.dataset.status = "triage_ready";
}

function render(value, label, fixture, restored) {
  const report = reportFrom(value);
  if (report?.schema === "serp-delta-citation-triage/1") {
    renderCitationTriage(report);
    source.textContent = label;
    return;
  }
  if (report?.schema === "serp-delta-review-queue/1" || report?.schema === "serp-delta-editorial-packet/1") {
    renderQueue(report.schema === "serp-delta-editorial-packet/1" ? { rule: report.rule, items: [report.item], decision_receipt: report.decision_receipt } : report,
      fixture, restored);
    source.textContent = label;
    return;
  }
  if (!["ready_for_review", "held"].includes(report?.status) ||
      !Array.isArray(report.findings?.organic?.changes) || !Array.isArray(report.proposal?.sections)) {
    throw new Error("Choose a SERP report, agent receipt, or review packet.");
  }
  const ready = report.status === "ready_for_review";
  const gate = panel(ready ? "Ready for review" : "Review held");
  gate.classList.add("decision", ready ? "state" : "held");
  gate.append(node("p", ready ? "Review the proposed copy against the cited evidence." :
    reasons[report.findings.reason] ?? "One or more sections need stronger evidence."));
  view.replaceChildren(gate, rankPanel(report.findings), featurePanel(report.findings), proposalPanel(report.proposal));
  view.dataset.status = report.status;
  source.textContent = label;
}

const fixturePicker = document.querySelector("#sample");
function loadFixture(fixture, restored) {
  fixturePicker.value = fixture;
  render(samples[fixture], "Synthetic fixture · " + fixturePicker.selectedOptions[0].textContent,
    Object.hasOwn(fixtureOptions, fixture) ? fixture : undefined, restored);
}

function clearFixtureLink() {
  if (location.hash) history.replaceState(null, "", location.href.split("#")[0]);
}

fixturePicker.addEventListener("change", event => {
  clearFixtureLink();
  loadFixture(event.target.value);
});
document.querySelector("#upload").addEventListener("change", async event => {
  const file = event.target.files[0];
  if (!file) return;
  try {
    if (file.size > 8 * 1024 * 1024) throw new Error("Choose a JSON report of 8 MB or less.");
    clearFixtureLink();
    render(JSON.parse(await file.text()), "Loaded report · " + file.name);
  } catch (error) {
    view.replaceChildren();
    delete view.dataset.status;
    source.textContent = error.message;
  } finally {
    event.target.value = "";
  }
});
function loadLinkedFixture() {
  const restored = queueFilters.restore(location.hash, fixtureOptions);
  loadFixture(restored?.fixture ?? "brake_pads", restored);
}

window.addEventListener("hashchange", loadLinkedFixture);
loadLinkedFixture();
