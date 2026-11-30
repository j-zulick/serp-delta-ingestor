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

function reportFrom(value) {
  if (Array.isArray(value) && value.length === 1) value = value[0];
  const rawItems = value?.data?.resultData?.runData?.["Evaluate sample"]?.[0]?.data?.main?.[0];
  if (Array.isArray(rawItems) && rawItems.length === 1) value = rawItems[0];
  const report = value?.schema === "portfolio-agent-run/1" ? value.result : value?.json ?? value;
  if (!["ready_for_review", "held"].includes(report?.status) ||
      !Array.isArray(report.findings?.organic?.changes) || !Array.isArray(report.proposal?.sections)) {
    throw new Error("Choose a SERP report or an agent receipt.");
  }
  return report;
}

function render(value, label) {
  const report = reportFrom(value);
  const ready = report.status === "ready_for_review";
  const gate = panel(ready ? "Ready for review" : "Review held");
  gate.classList.add("decision", ready ? "state" : "held");
  gate.append(node("p", ready ? "Review the proposed copy against the cited evidence." :
    reasons[report.findings.reason] ?? "One or more sections need stronger evidence."));
  view.replaceChildren(gate, rankPanel(report.findings), featurePanel(report.findings), proposalPanel(report.proposal));
  view.dataset.status = report.status;
  source.textContent = label;
}

document.querySelector("#sample").addEventListener("change", event => {
  render(samples[event.target.value], "Synthetic automotive example");
});
document.querySelector("#upload").addEventListener("change", async event => {
  const file = event.target.files[0];
  if (!file) return;
  try {
    if (file.size > 1024 * 1024) throw new Error("Choose a JSON report of 1 MB or less.");
    render(JSON.parse(await file.text()), "Loaded report · " + file.name);
  } catch (error) {
    view.replaceChildren();
    delete view.dataset.status;
    source.textContent = error.message;
  } finally {
    event.target.value = "";
  }
});
render(samples.ready, "Synthetic automotive example");
