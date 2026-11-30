import { isObject } from "./agent-harness/json.mjs";

// The history endpoint returns metadata. Results and coverage can be supplied
// separately from an export of the same saved search, keyed by search ID.
export function fromSerpVetHistory({ payload, depth, market, evidence = [] }, limit) {
  if (payload?.status !== "ok" || !Array.isArray(payload.searches) ||
      payload.searches.length > limit ||
      !Array.isArray(evidence) || evidence.length > payload.searches.length) {
    throw new TypeError("Expected SerpVet history and optional evidence by search ID");
  }
  const byId = new Map();
  for (const row of evidence) {
    if (!Number.isSafeInteger(row?.id) || byId.has(row.id)) throw new TypeError("Invalid SerpVet evidence ID");
    byId.set(row.id, row);
  }
  const seenIds = new Set();
  const captures = payload.searches.map(row => {
    if (!Number.isSafeInteger(row?.id) || row.id < 1 || typeof row.engines !== "string" ||
        !/^[a-z0-9_-]+$/.test(row.engines) || typeof row.session !== "string") {
      throw new TypeError("Expected a single-engine SerpVet history row with a session");
    }
    seenIds.add(row.id);
    const saved = byId.get(row.id);
    const coverage = saved?.organic_coverage ?? "unavailable";
    if (coverage !== "unavailable" && !Array.isArray(saved?.results)) {
      throw new TypeError("SerpVet organic coverage requires saved result rows");
    }
    if (saved?.results !== undefined && (!Array.isArray(saved.results) ||
        saved.results.some(result => !isObject(result) || !isObject(result.ranks)))) {
      throw new TypeError("Expected SerpVet saved result ranks");
    }
    return {
      id: "serpvet-" + row.id,
      context: {
        provider: "serpvet", engine: row.engines, query: row.query, market,
        location: row.location, language: row.language, device: row.device, depth, session: row.session,
      },
      observed_at: row.fetched_at,
      coverage,
      results: (saved?.results ?? []).flatMap(result => {
        const rank = result.ranks[row.engines];
        if (result.segment !== "organic" || rank == null || rank > depth) return [];
        return [{ rank, url: result.url, title: result.title ?? result.url }];
      }),
      feature: saved?.feature,
    };
  });
  if ([...byId.keys()].some(id => !seenIds.has(id))) throw new TypeError("SerpVet evidence has no matching history row");
  return captures;
}
