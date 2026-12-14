import { createHash } from "node:crypto";
import { timestamp, token, textValue, webUrl } from "./feed.mjs";
import { reviewCitationTriage } from "./citation-triage.mjs";

export const feedUrl = "https://jroakes.github.io/search-ai-changepoints/events.json";
export const credit = "Search and AI changepoints, JR Oakes · https://github.com/jroakes/search-ai-changepoints · CC BY 4.0 https://creativecommons.org/licenses/by/4.0/ · filtered and summarized by SERP Delta";
export const digest = bytes => createHash("sha256").update(bytes).digest("hex");
const DAY = 86400000;
function check(condition, label) {
  if (!condition) throw new TypeError(label);
}
function day(s) {
  return Date.parse(timestamp(s + "T00:00:00Z"));
}
const date = n => new Date(n).toISOString().slice(0, 10);
const mean = a => a.reduce((sum, x) => sum + x, 0) / a.length;
const median = a => {
  const sorted = a.toSorted((x,y) => x-y);
  return mean([sorted[Math.floor((a.length-1)/2)], sorted[Math.floor(a.length/2)]]);
};

export function parseFeed(bytes) {
  const rows = JSON.parse(bytes.toString());
  check(Array.isArray(rows) && rows.length > 0, "Expected events.json array");
  const seen = new Set();
  for (const e of rows) {
    check(typeof e.event_id === "string" && /^[a-z0-9-]{1,180}$/.test(e.event_id ?? "") && !seen.has(e.event_id), "Missing or duplicate event ID");
    seen.add(e.event_id);
    check(day(e.end_date ?? e.start_date) >= day(e.start_date), "Reversed event");
    check(["day","week","month"].includes(e.date_precision), "Missing date precision");
    for (const key of ["platforms","products","regions"]) {
      check(Array.isArray(e[key]) && e[key].length && e[key].every(s => typeof s === "string" && /^[a-z0-9-]+$/i.test(s)), "Invalid " + key);
    }
    webUrl(e.source_url);
    textValue(e.source_publisher, "publisher");
    textValue(e.title, "title");
    if (e.added_date) day(e.added_date);
  }
  return rows;
}

// Compare a complete seven-day block to the preceding two weeks, per enrolled page.
function canonical(value) {
  const normalized=webUrl(value);
  const url=new URL(normalized);
  check(url.href===normalized && !url.pathname.includes("//") && !/%(?:[0-7][0-9a-f])/i.test(url.pathname), "Ambiguous deployment page");
  return normalized;
}
function measure(plan, start, holds) {
  const groups = [plan.changed, plan.untouched];
  const urls = groups.flat().map(canonical);
  check(urls.every(u => new URL(u).origin === new URL(urls[0]).origin), "Different site");
  check(groups.every(g => Array.isArray(g) && g.length >= 2) &&
    new Set(urls).size === urls.length && urls.every((u,i) => u === groups.flat()[i]), "Use distinct canonical cohort URLs");
  const days = Array.from({length:21}, (_,i) => date(start + (i-14)*DAY));
  const lookup = new Map();
  for (const row of plan.observations) {
    check(days.includes(row.date) && !lookup.has(row.date), "Unexpected or duplicate date");
    check(row.country === plan.country && row.platform === plan.platform, "Mixed measurement scope");
    check(row.product===undefined || row.product===plan.product,"Observation product mismatch");
    check(row.kind===undefined || row.kind===plan.kind,"Observation kind mismatch");
    lookup.set(row.date, row.counts);
  }
  const daily = days.map(d => {
    const counts = lookup.get(d);
    if (counts == null || urls.some(u => counts[u] == null)) return null;
    return groups.map(g => mean(g.map(u => {
      check(Number.isSafeInteger(counts[u]) && counts[u] >= 0, "Invalid clicks");
      return counts[u];
    })));
  });
  const missing = days.filter((_,i) => daily[i] === null);
  if (missing.length) {
    holds.push("Restore missing page counts before comparing groups");
    return {days, missing, daily, difference:null};
  }
  const weekly = [0,7,14].map(offset => groups.map((_,i) => mean(daily.slice(offset,offset+7).map(pair => pair[i]))));
  const gaps = daily.map(([a,b]) => a-b);
  const center = median(gaps.slice(0,14));
  const mad = median(gaps.slice(0,14).map(x => Math.abs(x-center)));
  const threshold = Math.max(plan.minimum_gap, 3 * 1.4826 * mad);
  const drift = (weekly[1][0]-weekly[0][0])-(weekly[1][1]-weekly[0][1]);
  if (Math.abs(drift) >= plan.minimum_gap) holds.push("Rematch pages with stable pre-rollout trends");
  const changes = weekly[2].map((x,i) => x-(weekly[0][i]+weekly[1][i])/2);
  const difference = changes[0]-changes[1];
  const flags = days.filter((_,i) => i>=14 && Math.abs(gaps[i]-center)>=threshold);
  return {days, daily, missing, weekly, changes, difference, drift, center, mad, threshold, flags};
}

export function investigate(plan, triage, events = []) {
  const start = day(plan.launch_date);
  check(plan.metric === "organic_clicks" && Number.isFinite(plan.minimum_gap) && plan.minimum_gap > 0, "Invalid metric or threshold");
  check(["fixture","observed"].includes(plan.kind), "Label fixture or observed");
  const row = reviewCitationTriage(triage).cases.find(c => c.id === plan.case_id);
  check(row?.timeline && plan.changed.includes(row.target_url) && row.country === plan.country, "Wrong editorial case or market");
  const platform = row.timeline.change.platform;
  check(plan.platform === platform && row.surface.split("-")[0] === platform, "Different search platform");
  check(day(row.timeline.change.first_changed_at.slice(0,10)) >= start-14*DAY &&
    day(row.timeline.change.last_unchanged_at.slice(0,10)) <= start+6*DAY, "Capture window outside study");
  token(plan.product, "product");
  const supported = {"bing-copilot":["bing","bing-copilot"],"google-ai-overview":["google-search","google-ai-overviews"]};
  check(Object.hasOwn(supported,row.surface) && supported[row.surface].includes(plan.product), "Product and timeline disagree");
  check(plan.kind!=="observed" || (row.coverage?.origin!=="synthetic" && !plan.changed.some(u=>new URL(u).hostname.endsWith(".example"))), "Synthetic input cannot be observed");
  const holds = [];
  if (plan.coverage !== "complete") holds.push("Confirm measurement coverage for both groups");
  const ids = new Set();
  const calendar = plan.deployments.map(d => {
    token(d.id,"deployment");
    textValue(d.label,"description");
    check(!ids.has(d.id) && Array.isArray(d.pages) && d.pages.length && new Set(d.pages).size === d.pages.length, "Invalid deployment");
    ids.add(d.id);
    const pages=d.pages.map(canonical);
    check(new Set(pages).size===pages.length, "Duplicate normalized deployment page");
    const offset = (day(d.date)-start)/DAY;
    return {...d, pages, offset};
  }).sort((a,b) => a.offset-b.offset);
  const launch = calendar.find(d => d.id === plan.launch_id);
  check(launch?.offset === 0 && launch.pages.length === plan.changed.length && plan.changed.every(u => launch.pages.includes(u)), "Launch and changed pages disagree");
  for (const d of calendar) {
    if (d.offset < -14 || d.offset > 6 || d === launch) continue;
    if (d.pages.some(u => plan.untouched.includes(u))) holds.push("Replace contaminated comparison pages · " + d.id);
    if (d.pages.some(u => plan.changed.includes(u))) holds.push("Separate concurrent changes · " + d.id);
  }
  const metrics = measure(plan, start, holds);
  const context = contextualEvents(events,plan);
  const result = holds.length ? "repair_comparison" :
    Math.abs(metrics.difference) < plan.minimum_gap ? "monitor" :
    metrics.difference < 0 ? "investigate_loss" : "validate_gain";
  return {kind:plan.kind, market:row.country, product:plan.product, editorial_surface:row.surface, measurement_scope:["bing","google-search"].includes(plan.product)?"web search":"product", metric:plan.metric,
    launch, calendar, sizes:[plan.changed.length,plan.untouched.length], minimum_gap:plan.minimum_gap,
    metrics, context, holds, result, attribution:"held",
    editorial:{id:row.id, url:row.target_url, decision:row.decision, reason:row.reason, topic:row.topic,
      capture_window:row.timeline.change, snippet:row.timeline.local_evidence?.outcome ?? "unavailable"}};
}

export function contextualEvents(events,{launch_date,platform,country,product}) {
  const start = day(launch_date);
  const context = [];
  for (const e of events) {
    if (!e.platforms.includes(platform) || !e.products.includes(product) ||
      !e.regions.some(r => ["global",country].includes(r.toLowerCase()))) continue;
    const from = day(e.start_date);
    const through = Math.max(day(e.end_date ?? e.start_date),from+({day:0,week:6,month:30}[e.date_precision])*DAY);
    if (through < start-14*DAY || from > start+6*DAY) continue;
    context.push({...e, timing:e.date_precision !== "day" ? "approximate" :
      from > start ? "started after launch" : through < start ? "before launch" : "overlaps launch",
      retrospective: e.added_date ? day(e.added_date)>start+6*DAY : null});
  }
  return context;
}
