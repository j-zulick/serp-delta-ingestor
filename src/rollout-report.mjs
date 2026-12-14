const esc = s => String(s).replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;");
const number = x => x == null ? "—" : x.toLocaleString("en-US",{maximumFractionDigits:2,signDisplay:"exceptZero"});
const actions = {
  monitor:["Keep monitoring","The difference in changes stayed within the chosen tolerance. Check sitewide demand and measurement before changing the template."],
  investigate_loss:["Pause expansion","Check the changed template against the prior revision. Compare indexing, impressions and click-through by device before deciding on a rollback."],
  validate_gain:["Replicate the gain","Repeat on a separate group and check downstream actions before expanding."],
  repair_comparison:["Repair the comparison","Resolve the evidence gaps below and rerun before making a rollout decision."]
};
function chart(m) {
  if (m.missing.length) return "<p>Missing data · "+m.missing.join(", ")+"</p>";
  const values=m.daily.flat(), lo=Math.min(...values), hi=Math.max(...values);
  const y=v=>125-100*(v-lo)/Math.max(1,hi-lo);
  return `<svg viewBox="0 0 680 161" role="img" aria-label="Daily clicks per page in changed and comparison groups">
    <rect x="452" width="218" height="135" fill="#fff2dc"/>
    <path d="M452 0v135" stroke="#a66108" stroke-dasharray="3 4"/>
    <text x="460" y="13">Launch</text><text y="29">${hi.toFixed(1)}</text><text y="129">${lo.toFixed(1)}</text>
    ${[0,1].map(i=>`<polyline fill="none" stroke="${i?"#aa580c":"#076e66"}" stroke-width="3" stroke-dasharray="${i?"7 4":"none"}" points="${m.daily.map((a,j)=>[47+30*j,y(a[i])].join(",")).join(" ")}"/>`).join("")}
    ${[0,7,14,20].map(j=>`<text x="${32+j*30}" y="155">${m.days[j].slice(5)}</text>`).join("")}</svg>`;
}
function panel(r) {
  const m=r.metrics, [title,advice]=actions[r.result];
  return `<section><div class="intro"><div><small>Rollout decision</small><h2>${title}</h2></div><div><small>Difference in changes</small><strong>${number(r.result==='repair_comparison'?null:m.difference)}</strong> clicks / page / day</div></div>
  <p>${advice}</p>${r.holds.map(x=>"<p>• "+esc(x)+"</p>").join("")}
  <div class="legend">━ Changed · ${r.sizes[0]} pages &nbsp; <span>┄ Comparison · ${r.sizes[1]} pages</span></div>
  ${chart(m)}
  ${m.weekly ? `<table><tr><th>Clicks / page / day</th><th>Week −2</th><th>Week −1</th><th>Launch week</th><th>Change</th></tr>
  ${["Changed","Comparison"].map((s,i)=>`<tr><td>${s}</td>${m.weekly.map(w=>"<td>"+Number(w[i].toFixed(2))+"</td>").join("")}<td>${number(m.changes[i])}</td></tr>`).join("")}</table>
  <p>Daily alerts on ${m.flags.length} of 7 days · gap threshold ${Number(m.threshold.toFixed(2))} · decision threshold ${r.minimum_gap}. Descriptive only. Causal attribution held.</p>`:""}
  </section>`;
}
export function render(r) {
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
  <title>SERP Delta · Rollout review</title><style>
  *{box-sizing:border-box}body{margin:30px auto;padding:0 18px;max-width:880px;background:#f4f5f0;color:#183536;font:16px/1.5 system-ui;overflow-wrap:anywhere}
  h1,h2,strong{letter-spacing:-.035em;line-height:1.12;margin:10px 0}h1{font-size:clamp(28px,5vw,44px)}h2,strong{font-size:30px}strong{display:block;color:#076e66}small{font-weight:750;text-transform:uppercase;letter-spacing:.09em;font-size:12px}
  section,details{background:white;border:1px solid #d8deda;border-radius:14px;padding:20px;margin:12px 0}summary{font-weight:650;cursor:pointer}
  .intro{display:flex;flex-wrap:wrap;justify-content:space-between;gap:10px}.legend{color:#076e66;font-weight:650}.legend span{color:#aa580c}
  table{width:100%;font-size:clamp(11px,2vw,15px);text-align:right;border-collapse:collapse}th,td{padding:7px 2px;border-bottom:1px solid #dde4df}th:first-child,td:first-child{text-align:left}svg{width:100%;font:12px system-ui;fill:#435551}p{margin:10px 0}footer{font-size:13px}
  </style><body><small>SERP DELTA &nbsp; / &nbsp; ${esc(r.kind)} · ${esc(r.product)} · ${esc(r.market)} · ${r.launch.date}</small>
  <h1>Should we expand this rollout?</h1><p>${esc(r.launch.label)} · Organic clicks</p>
  ${panel(r)}
  ${r.alternative?`<details><summary>Synthetic comparison · What if comparison pages also lost 20 clicks per page per day?</summary>${panel(r.alternative)}</details>`:""}
  <section><small>Separate editorial decision</small><h2>${esc(({propose_edit:"Prepare an edit",hold:"Hold the edit",investigate:"Investigate the citation"})[r.editorial.decision] ?? r.editorial.decision)}</h2>
  <p>${esc(r.editorial.topic)} · ${esc(r.editorial.reason.replaceAll("_"," "))} · snippet ${esc(r.editorial.snippet)}</p>
  ${esc(r.editorial.url)}<p>The saved citation review controls this recommendation. The traffic comparison cannot authorize an edit.</p></section>
  <section><small>Competing explanations</small>
  ${r.calendar.map(d=>`<p>${d.date} · ${esc(d.label)} · ${d.pages.length} page(s)</p>`).join("")}
  <hr><p>${esc(r.inputs.context)} · ${r.context.length} matching events</p>
  ${r.context.map(e=>`<p>${esc(e.start_date)} · ${esc(e.title)} · ${esc(e.timing)}${e.retrospective?" · added after study":""}<br>${esc(e.source_publisher)} · ${esc(e.source_url)}</p>`).join("")}
  <p>Timing alone cannot identify a cause. Check the release log, search demand and capture coverage.</p></section>
  <footer>${r.inputs.feed?esc(r.inputs.feed.credit)+"<br>Imported "+esc(r.inputs.feed.captured_at)+" · Snapshot "+esc(r.inputs.feed.sha256):""}<p>Plan SHA-256 · ${r.inputs.plan}</p></footer></body></html>`;
}
