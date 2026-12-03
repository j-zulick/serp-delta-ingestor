export function createQueueFilters() {
  const groups = {
    decision: item => item.decision,
    device: item => item.context.device,
    provider: item => [item.context.provider, item.context.engine].filter(Boolean).join(" / "),
    coverage: coverage,
    reason: item => item.reason,
  };

  function coverage(item) {
    if (!item.capture_ids.length) return "unknown";
    const byId = new Map(item.captures.map(capture => [capture.id, capture.feature?.state]));
    const states = new Set(item.capture_ids.map(id => byId.get(id)));
    if ([...states].some(state => state !== "observed" && state !== "absent")) return "unknown";
    return states.size === 1 ? states.values().next().value : "mixed";
  }

  function index(items) {
    return items.map(item => {
      const values = Object.fromEntries(Object.entries(groups).map(([key, value]) => [key, value(item) || "unknown"]));
      const { query, market, location, language, session } = item.context;
      const search = [query, market, location, language, session, ...Object.values(values)]
        .filter(Boolean).join(" ").toLowerCase();
      return { item, values, search };
    });
  }

  function filter(rows, query, selected) {
    const words = query.toLowerCase().trim().split(/\s+/).filter(Boolean);
    const textMatches = rows.filter(row => words.every(word => row.search.includes(word)));
    const matches = (row, except) => Object.keys(groups).every(key =>
      key === except || !selected[key]?.size || selected[key].has(row.values[key]));
    const facets = Object.fromEntries(Object.keys(groups).map(key => {
      const counts = new Map(rows.map(row => [row.values[key], 0]));
      for (const row of textMatches) {
        if (matches(row, key)) counts.set(row.values[key], counts.get(row.values[key]) + 1);
      }
      return [key, counts];
    }));
    return { facets, items: textMatches.filter(row => matches(row)).map(row => row.item) };
  }

  function preferredItem(items, preferredId) {
    return items.find(item => item.id === preferredId) ?? items[0];
  }

  function share(fixture, rows, selected, preferredId) {
    const params = new URLSearchParams({ fixture });
    for (const key of Object.keys(groups)) {
      const allowed = new Set(rows.map(row => row.values[key]));
      for (const value of [...(selected[key] ?? [])].sort()) {
        if (allowed.has(value)) params.append(key, value);
      }
    }
    if (rows.some(row => row.item.id === preferredId)) params.set("item", preferredId);
    return "#" + params;
  }

  function restore(hash, fixtures) {
    const params = new URLSearchParams(hash.slice(1));
    const fixture = params.get("fixture");
    if (!Object.hasOwn(fixtures, fixture)) return null;
    const rows = index(fixtures[fixture].items);
    const selected = Object.fromEntries(Object.keys(groups).map(key => [key, new Set(params.getAll(key)
      .filter(value => rows.some(row => row.values[key] === value)))]));
    const preferredId = params.get("item");
    return { fixture, selected, preferredId: rows.find(row => row.item.id === preferredId)?.item.id };
  }

  return { index, filter, preferredItem, share, restore };
}
