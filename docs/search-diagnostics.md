# What changed in Google Search?

Use a saved Search Analytics response for one site and one market. The adapter performs no network requests. In Node 22+, import `diagnose` and `exampleSearch` from `src/search-diagnostics.mjs`. Use `diagnose(exampleSearch(plan),plan)` for the independent fictional Google example. Set platform to `google` and product to `google-search` on the [example rollout plan](../fixtures/pad-rollout.json). Its original Bing observations are ignored. Never relabel Bing measurements or citations as Google data.

For an actual export, supply exactly the four dimensions below in order. Keep all expected devices and the full period. Add the coverage, kind, type, dimensions and devices fields yourself from the request and collection record. Example of one fictional row:

```json
{
  "kind": "fixture",
  "type": "web",
  "devices": ["MOBILE","DESKTOP"],
  "coverage": "partial",
  "dimensions": ["date","page","country","device"],
  "rows": [
    {"keys":["2026-11-07","https://garage.example/guides/front-brake-pads","usa","MOBILE"],"clicks":60,"impressions":750,"position":4}
  ]
}
```

Use `observed` on both real inputs. Use `complete` only after checking extraction, scope, final data and pagination. Row presence alone cannot establish full source coverage. Supported plan markets are us, gb, ca, de, fr, au, in, es, it, jp, mx and br. Grouping must use the matching three-letter country code. Missing device rows remain unknown. Each cell must be unique. Incomplete totals describe received cells only. Do not use them to recommend rollout changes. Retain the original response and request privately.

Each cohort needs two distinct pages at minimum, fourteen days before release and seven days starting with the first complete release day. Use the same reporting calendar throughout. Rates divide summed clicks by summed impressions. Position averages use impressions as weights. Inspect ranking deterioration of at least one position, click-through decline of at least one percentage point and a daily impression decline of at least 10% in both groups. The rollout screen uses the predeclared minimum click gap. These are descriptive prompts to investigate. Search impressions also depend on ranking and visibility. The report cannot establish demand, AI displacement or causality.

Use the returned observations only for a compatible Google plan and separately collected Google citation case. Reject an incomplete extract before handing observations to downstream analysis.

Run `node --test test/search-diagnostics.test.mjs` from the project root.

Read `totalsByDevice.MOBILE.changed.before` for a device, cohort and period. Each segment reports clicks, impressions, received cells, CTR and impression-weighted position. A segment with no impressions has null position and CTR. Check missing cells before comparing devices.

For both cohorts and the release calendar use exact canonical page identities. This adapter accepts lowercase hosts, normalized ports, single path separators, no trailing slash except at the root, no query or fragment, and no dot segments or escaped ASCII. Non-ASCII path bytes require valid UTF-8 with uppercase percent escapes. If the site uses other URL conventions, establish the mapping to these page identities in your own source records before importing. Never strip meaningful variants automatically. Record server-side aliases and redirects against their canonical targets in the release calendar.
