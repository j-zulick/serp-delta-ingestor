# Should we keep the template if clicks fell but more visitors qualified?

Run `npm run intelligence` on Node 22+ and open output/intelligence/decision.html. Expand each investigation. The JSON next to it includes device splits, daily values and the evidence behind each lead.

This fictional US study compares two changed guides with two controls. The launch on November 21, 2026 follows two baseline weeks. Seven days after launch the changed group has lost 18 more daily clicks per page than controls. The template warrants investigation. Qualified organic sessions on the changed pages rose from 8 to 10 per day. Check lead quality before a rollback. Those figures lack a comparison group for leads. They cannot establish a business effect. One mobile capture was unreadable. A separate later editorial review can support a correction without attributing the traffic change to AI.

## Private replay

Use output/intelligence/example.json as a schema sample. Replace the plan, triage, search and data sections together in a private file. Keep original inputs outside version control. Use a fresh private output folder per run.

```sh
node bin/intelligence.mjs output/intelligence/example.json output/recheck
```

Optionally append the snapshot file and its independently recorded SHA-256 as in [the rollout guide](rollout.md). Overlay events are context only. Use organic web search metrics and an editorial capture for the same platform and market. [Search input](search-diagnostics.md) uses a saved Search Analytics response wrapped with explicit coverage metadata. Reconcile the query filters with the export owner before ingesting. No account or network is required.

* Declare fixture or observed throughout. Use exact canonical page URLs. Google inputs here use simple paths with no query or trailing slash. Resolve redirects upstream. Comparison joins use calendar dates as supplied. Use consistent reporting days and keep UTC edge totals separate.
* captures covers one query, device and market. Supply a row for each scheduled capture, including unknowns. Only a complete response can establish an absent overview or exact linked URL. Keep saved references for review. Counts depend on the operator declaring the complete schedule.
* questions distinguishes generated suggestions, People Also Ask, Bing grounding and recorded provider traces. A trace applies only to its own execution. None establishes Google's internal retrieval sequence.
* requests uses normalized edge logs. A verified flag needs trusted upstream verification with edge_verified or verified_ip_range. This adapter does not authenticate raw user agents. Supply stable IDs, exclude private URL parameters and retain raw logs outside the delivery. Crawl counts cover supplied requests only. A denial is a lead for investigation.
* outcomes uses one nonnegative session count and qualified-session count per calendar date, channel and changed URL, with one credit per session. Supply zeros explicitly. Missing rows suppress rates. No sales, revenue or causal attribution is inferred.

## OpenSearch handoff

mapping.json defines strict field types. bulk.ndjson contains create actions and sanitized documents keyed by a digest of site, evidence class and request ID. query.json groups indexed documents by day and category. Use an isolated private index per study. Check item-level errors, compare indexed counts against unique edge requests, and verify duplicate creates as conflicts before accepting a replay. No cluster writes are performed here. Keep fixture and observed indexes separate.
