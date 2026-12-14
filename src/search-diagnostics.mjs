import { timestamp, webUrl } from "./feed.mjs";

const order = ["date", "page", "country", "device"];
const iso = {us:"usa", gb:"gbr", ca:"can", de:"deu", fr:"fra", au:"aus", in:"ind", es:"esp", it:"ita", jp:"jpn", mx:"mex", br:"bra"};
const keys = ["changed", "untouched"];
const time = date => Date.parse(timestamp(date + "T00:00:00Z"));
function requireValue(valid, reason) {
  if (!valid) throw new TypeError(reason);
}
// Use one spelling for page identity before joining measurements and deployments.
function pageUrl(value) {
  const url = new URL(webUrl(value));
  const escapes = value.match(/%[0-9a-f]{2}/gi) ?? [];
  requireValue(url.href === value && !url.search && !url.pathname.includes("//") &&
    (url.pathname === "/" || !url.pathname.endsWith("/")) &&
    escapes.every(code=>code === code.toUpperCase() && Number.parseInt(code.slice(1),16) >= 128),
    "Use a canonical page URL");
  decodeURIComponent(url.pathname);
  return value;
}
function scope(plan) {
  requireValue(plan.platform === "google" && plan.product === "google-search" &&
    Object.hasOwn(iso,plan.country), "Expected a supported Google Search market");
  requireValue(Number.isFinite(plan.minimum_gap) && plan.minimum_gap > 0, "Invalid minimum gap");
  const pages = keys.flatMap(key => plan[key]).map(pageUrl);
  for (const release of plan.deployments ?? []) {
    time(release.date);
    requireValue(Array.isArray(release.pages) && release.pages.length, "Missing deployment pages");
    release.pages.forEach(pageUrl);
  }
  requireValue(keys.every(k => Array.isArray(plan[k]) && plan[k].length >= 2) &&
    new Set(pages).size === pages.length && pages.every((p,i) =>
      p === keys.flatMap(k => plan[k])[i] && new URL(p).origin === new URL(pages[0]).origin),
    "Choose distinct canonical pages on the same site");
  const dates = Array.from({length:21},(_,i) =>
    new Date(time(plan.launch_date)+(i-14)*86400000).toISOString().slice(0,10));
  return {pages,dates,market:iso[plan.country]};
}

export function exampleSearch(plan) {
  requireValue(plan.kind === "fixture","Example needs a fixture plan");
  const {pages,dates,market} = scope(plan);
  const devices = ["MOBILE","DESKTOP"];
  const rows = [];
  for (const [i,date] of dates.entries()) for (const page of pages) for (const device of devices) {
    const affected = plan.changed.includes(page) && i>=14;
    const mobile = device === "MOBILE";
    const clicks = (mobile ? 60 : 40) - (affected ? 10 : i>=14 ? 1 : 0);
    const impressions = mobile ? 750 : 250;
    rows.push({keys:[date,page,market,device],clicks,impressions,ctr:clicks/impressions,
      position:(mobile ? 4 : 8) + (affected ? 2 : 0)});
  }
  return {kind:"fixture",dimensions:[...order],type:"web",coverage:"complete",devices,rows};
}

function summarize(cells) {
  let clicks=0, impressions=0, weighted=0;
  for (const cell of cells) {
    clicks += cell.clicks;
    impressions += cell.impressions;
    weighted += cell.impressions * (cell.position ?? 0);
  }
  requireValue(Number.isSafeInteger(clicks) && Number.isSafeInteger(impressions) &&
    Number.isFinite(weighted),"Metric overflow");
  return {clicks, impressions, ctr:impressions ? clicks/impressions : null,
    position:impressions ? weighted/impressions : null, cells:cells.length};
}

export function diagnose(input,plan) {
  const {pages,dates,market} = scope(plan);
  requireValue(input.kind === plan.kind && ["fixture","observed"].includes(input.kind), "Mixed evidence labels");
  requireValue(input.type === "web" && JSON.stringify(input.dimensions) === JSON.stringify(order) &&
    Array.isArray(input.rows), "Expected daily web search rows by page, country and device");
  requireValue((input.product===undefined || input.product===plan.product) && input.query===undefined && !input.filters?.length,"Unexpected product or query scope");
  requireValue(["dimensionFilterGroups","filter","filters","query","searchAppearance","startRow"].every(k=>!Object.hasOwn(input,k)) &&
    (!input.startDate || input.startDate===dates[0]) && (!input.endDate || input.endDate===dates.at(-1)) &&
    (!input.responseAggregationType || input.responseAggregationType==="byPage") &&
    (!input.aggregationType || input.aggregationType==="byPage"),"Filtered, paginated, misdated or property-level data");
  const fields=["kind","type","dimensions","coverage","devices","rows","product","startDate","endDate","responseAggregationType","aggregationType"];
  requireValue(Object.keys(input).every(k=>fields.includes(k)), "Unrecognized export metadata");
  const devices = input.devices;
  requireValue(Array.isArray(devices) && devices.length && new Set(devices).size === devices.length &&
    devices.every(d=>["MOBILE","DESKTOP","TABLET"].includes(d)), "Declare expected devices");
  const seen = new Map();
  for (const row of input.rows) {
    requireValue(Array.isArray(row.keys) && row.keys.length===4,"Malformed keys");
    requireValue(row.product===undefined || row.product===plan.product,"Unexpected row product");
    requireValue((row.kind===undefined || row.kind===input.kind) &&
      (row.fixture===undefined || row.fixture===(input.kind==="fixture")) &&
      (row.synthetic===undefined || row.synthetic===(input.kind==="fixture")), "Conflicting row provenance");
    requireValue(["query","filters","filter","dimensionFilterGroups","searchAppearance"].every(k=>!Object.hasOwn(row,k)), "Unexpected row filters");
    requireValue(Object.keys(row).every(k=>["keys","clicks","impressions","position","ctr","kind","product","fixture","synthetic"].includes(k)) &&
      (row.ctr==null || Number.isFinite(row.ctr)), "Unsupported row metadata");
    const [date,page,country,device] = row.keys;
    requireValue(dates.includes(date) && pages.includes(page) && country === market &&
      devices.includes(device),"Row outside declared scope");
    const id = JSON.stringify(row.keys);
    requireValue(!seen.has(id),"Duplicate Search Console row");
    const {clicks,impressions,position} = row;
    requireValue(Number.isSafeInteger(clicks) && clicks>=0 && Number.isSafeInteger(impressions) &&
      impressions >= clicks && (impressions ? Number.isFinite(position) && position>=1 :
      position == null || position===0), "Invalid metrics");
    seen.set(id,row);
  }
  const missing = [], holds = [];
  const groups = new Map(pages.map(p=>[p,plan.changed.includes(p)?"changed":"untouched"]));
  const buckets = {changed:[[],[]],untouched:[[],[]]};
  const observations = dates.map((date,i) => {
    const counts = {};
    for (const page of pages) {
      const cells=[];
      for (const device of devices) {
        const dimensions=[date,page,market,device];
        const row = seen.get(JSON.stringify(dimensions));
        if (row) cells.push(row);
        else missing.push(dimensions);
      }
      buckets[groups.get(page)][i<14 ? 0 : 1].push(...cells);
      counts[page] = cells.length===devices.length ? summarize(cells).clicks : null;
    }
    return {date,counts,platform:"google",country:plan.country};
  });
  if (missing.length) holds.push("Restore missing page and device rows");
  if (input.coverage !== "complete" || plan.coverage !== "complete") holds.push("Confirm extract completeness");
  function aggregate(device) {
    const match = row => !device || row.keys[3] === device;
    return Object.fromEntries(keys.map(k=>[k,{
      before:summarize(buckets[k][0].filter(match)),after:summarize(buckets[k][1].filter(match))
    }]));
  }
  const totals = aggregate();
  const totalsByDevice = Object.fromEntries(devices.map(d=>[d,aggregate(d)]));
  if (keys.some(k=>!totals[k].before.impressions || !totals[k].after.impressions))
    holds.push("Insufficient impressions for a stable comparison");
  const complete = holds.length===0;
  const gap = observations.map(({counts})=>keys.map(k=>
    plan[k].reduce((s,p)=>s+counts[p],0)/plan[k].length)).map(([a,b])=>a-b);
  const week = start => gap.slice(start,start+7).reduce((a,b)=>a+b,0)/7;
  const launch = plan.deployments?.filter(d=>d.id===plan.launch_id) ?? [];
  const blockers = [];
  if (launch.length!==1 || launch[0].date!==plan.launch_date ||
      launch[0].pages?.length!==plan.changed.length || !plan.changed.every(p=>launch[0].pages.includes(p)))
    blockers.push("Reconcile rollout pages and date");
  if (plan.deployments?.some(d=>d.id!==plan.launch_id && dates.includes(d.date) &&
      d.pages.some(p=>groups.has(p)))) blockers.push("Separate overlapping deployments");
  if (complete && Math.abs(week(7)-week(0))>=plan.minimum_gap) blockers.push("Rematch unstable baselines");
  const difference = complete && !blockers.length ? week(14)-(week(0)+week(7))/2 : null;
  const {before,after} = totals.changed;
  const fmt = n => n?.toFixed(2) ?? "unknown";
  function idea(name,signal,evidence,next,extra=[]) {
    const reasons = [...holds,...extra];
    return {name,status:reasons.length?"hold":signal?"investigate":"no_signal",
      evidence:reasons.length?reasons.join(". "):evidence,next};
  }
  const hypotheses = [
    idea("Ranking",after.position-before.position>=1,
      "Weighted average position moved from "+fmt(before.position)+" to "+fmt(after.position)+".",
      "Compare the same query mix on each device and review indexing."),
    idea("Click-through",before.ctr-after.ctr>=0.01-1e-12,
      "Changed pages earned "+fmt(before.ctr*100)+"% CTR before and "+fmt(after.ctr*100)+"% after.",
      "Compare snippets, competing features and query composition in matching captures."),
    idea("Shared demand",keys.every(k=>totals[k].after.impressions*2 <= totals[k].before.impressions*0.9),
      keys.map(k=>k+" daily impressions "+fmt(totals[k].before.impressions/14)+" to "+
        fmt(totals[k].after.impressions/7)).join(", ")+".",
      "Check seasonality, visibility and reporting coverage against independent demand data."),
    idea("Rollout",Math.abs(difference)>=plan.minimum_gap,
      "Change relative to comparison pages was "+fmt(difference)+" clicks per page per day.",
      "Compare template revisions and check for concurrent page changes before acting.", blockers)
  ];
  return {kind:input.kind,coverage:{complete,expected:pages.length*dates.length*devices.length,
    received:seen.size,missing,holds},hypotheses,totals,totalsByDevice,observations,difference,attribution:"held"};
}
