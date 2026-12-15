# SERP Delta Ingestor

SERP Delta helps SEO leads and editors decide whether to expand a page change, investigate a traffic drop or revise a specific passage. Start with saved search captures and page measurements. Every example runs offline on Node.js 22 or later.

## What if traffic falls but qualified visits rise?

**[Download the investigation dashboard](https://github.com/j-zulick/serp-delta-ingestor/releases/download/v1.5.0/search-intelligence-dashboard.html)** · [Example input](https://github.com/j-zulick/serp-delta-ingestor/releases/download/v1.5.0/example-investigation.json) · [How the study works](docs/intelligence.md)

Open the downloaded HTML in a browser and expand the seven explanations. In this fictional brake-pad study, two redesigned pages lost 20 clicks per page per day while two comparison pages lost 2. Qualified organic sessions on the redesigned pages rose from 8 to 10 per day. The team pauses expansion and checks lead quality before deciding on a rollback. One missing AI capture leaves the citation question open.

To reproduce the report from source, run `npm run intelligence` and open `output/intelligence/decision.html`. The example uses saved data formats. It requires no account, live analytics connection or OpenSearch server.

Run `npm run operations` for the decision brief. [Try a missing capture, check competitor citations and set up optional live connections](docs/operations.md). The offline example spends no API credits and makes no external changes.

## Should we expand a page-template rollout?

Two brake-pad guides lost 20 organic clicks per page per day. Would you pause the rollout?
Run `npm run investigate` on Node 22+ and open `output/rollout/review.html`.
Expand the comparison to change just one assumption — how the untouched pages performed.
The rollout recommendation changes while the source-backed editorial recommendation stays the same.

[Review the comparison, evidence rules and optional external event import](docs/rollout.md).
All demo data is fictional. No credentials, network or event database required.

## Decide whether an AI citation deserves an edit

An editor reviewing a fictional guide to front brake pads can compare its saved Ahrefs AI Content Helper topic score with the competitor average, then inspect the citation and source passage before changing the copy. The synthetic demo yields one proposed edit, one lead to investigate, and one hold.

```sh
npm run agent --silent -- fixtures/citation-triage.json > triage-receipt.json
```

Open `dashboard/index.html`, choose **AI Citation Triage**, or load the receipt. Inspect the proposed copy and its exact excerpt. A recorded approval creates a local preview and exports a receipt that can be reopened. Changes to the bound copy or evidence require a new decision.

Pass the fixture's `citation_triage` object to the CLI or MCP tool. Each case identifies the target URL, keyword, country, answer surface, and topic. For a real review, wrap an authorized saved Content Helper response with its receipt ID, keyword, country, and observation timestamp. The runner reads the matching topic, the SERP date, the target score, and the competitor average and page scores. It keeps missing scores unknown. [Example input](fixtures/citation-triage.json) · [Ahrefs AI Content Helper API](https://docs.ahrefs.com/en/api/reference/content-helper/get-topics)

In a connected Ahrefs MCP client, select the `content-helper` tool category and inspect the advertised Topics operation. With authorization for the API-unit charge, request the keyword, country, and target URL, then save the response locally and pass it to the triage runner. The bundled replay uses synthetic data and requires no Ahrefs connection. [Ahrefs MCP tool categories](https://docs.ahrefs.com/en/mcp/docs/tool-categories)

A gap can justify a proposed edit when a saved response contains the exact URL in the same keyword, market, and answer surface, and the page revision has a supporting passage. Coverage and citation observations must fall within 30 days of the recorded review time. Aggregate counts and provider-reported query and URL pairs are leads. The example uses invented pages and measurements.

The distinction between reporting trends and inspecting a specific answer draws on [Bing Webmaster Tools AI Performance reporting](https://blogs.bing.com/webmaster/2026/2/Introducing-AI-Performance-in-Bing-Webmaster-Tools-Public-Preview/).

### Bing counts, direct captures and change timelines

Add `scope` to an aggregate to keep the Bing Webmaster Tools AI Performance exports separate: `"query"` with the grounding query in `keyword`, or `"page"` with the cited page in `url`. A page count above zero for the target URL and answer surface is a research lead. A query count alone names no page, and a count for another page is not a lead. A reported zero holds as `citation_observed_zero`; a scoped `count` of `null` means the export did not report it and holds as `citation_count_unknown`. Only a saved response that links the exact URL can support a proposed edit. A link that does not resolve to that URL, such as a redirect, stays held.

A case can carry a `timeline`: the citation change window, saved dated events, and an optional exact-URL snippet comparison. The runner lists events within 7 days on the same platform and region, and always holds causal attribution: `no_nearby_event`, `overlapping_rollout`, or `contradictory_local_evidence` when the change began before every nearby event or the shown snippet differs from the page. A snippet counts only when it was captured for the case's own page, keyword and market; any other snippet is held as `off_target`. Unavailable or mismatched snippet evidence stays held. [Example input](fixtures/search-evidence-delta.json)

The bundled events and pages are invented. The query and cited-page split follows Tyler Gargula's [Bing WMT AI Performance mapper](https://github.com/tylergargula/bing-webmaster-tools-map-grounding-queries), and the event fields follow JR Oakes's [Search and AI changepoints](https://github.com/jroakes/search-ai-changepoints) feed. No code or event data is copied from either; that feed's event data is CC BY 4.0, so attribute it as "Search and AI changepoints, JR Oakes" if you load it.

### Optional passage check with Jev

Replay the support and hold outcomes without a key:

```sh
npm run agent --silent -- fixtures/citation-triage.json --jev-recorded supporting
npm run agent --silent -- fixtures/citation-triage.json --jev-recorded not_supporting
```

The agent CLI enables the live check only with `JEV_PASSAGE_CHECK=1` and `OPENROUTER_API_KEY`. For each proposed section it sends the proposed copy and up to 4,000 characters of its cited passage to the OpenRouter Decisions API using `typesafe/jev-1.14`, with a 15-second timeout. Use evidence you are permitted to share with the provider. The check can incur provider charges. A probability below 0.5 holds the proposal. A missing, invalid, or unavailable answer also holds it. A missing key stops the run before dispatch.

The receipt records the model, threshold, source and each section’s probability. The passage-check trace binds the resulting receipt digest. The browser, MCP tool, and basic review CLI use the original keyless triage. The recorded outcomes are synthetic. Live provider behavior has not been verified.

## Brake-pad case study

In an author-reported Ahrefs observation from a private screenshot for **brakes**, AutoZone’s brake-pad page appeared organically on November 20, 2026, and appeared in both organic results and AI Overview sources on November 26. Run the keyless synthetic replay to see a cited editorial proposal alongside excluded and held questions. [Case study and Ahrefs MCP handoff](docs/brake-pad-case-study.md)

```sh
npm run agent --silent -- fixtures/brake-pad-case.json > brake-pad-receipt.json
```

To practice the decision, use the [act-or-hold exercise](docs/brake-pad-case-study.md#act-or-hold-exercise). It provides a blind fictional input, a separate key, and a matched baseline and intervention that differ by one rotor measurement.

```sh
npm run agent --silent -- fixtures/act-or-hold-exercise.json > act-or-hold-receipt.json
```

## Review an exact page edit

Open the brake-pad case and select the review item. Compare the existing text, proposed text, and supporting quote. Record a reviewer label and rationale, then **Approve**, **Request revision**, or **Dismiss**. Approval renders the local page preview. Download the editorial handoff JSON and updated page HTML. Load the handoff JSON to replay its decision and verify the same revision and copy. The reviewer label is supplied locally.

A future evaluation can compare SerpVet-assisted research with traditional search for the same cases. Query fan-out and topical entity checks can then be evaluated against that baseline. [Case study](docs/brake-pad-case-study.md)

## Run the agent

Use Node.js 22 or newer. The default run uses the bundled evidence and runs locally.

```sh
npm run agent --silent
npm run agent --silent -- input.json
npm run agent --silent -- -
```

Supply a JSON object with `search` and `brief`. Use `fixtures/features.json` for the search structure and `fixtures/brief.json` for the brief. Each of `search.before` and `search.after` accepts a normalized capture with `context`, `observed_at`, `coverage` and `results` (rows with `rank`, `url` and `title`), or a saved SerpApi envelope with `format: "serpapi"`, the same metadata and a saved `payload`.

Record AI Overview coverage separately in `search.feature_before` and `search.feature_after`. Use `{ "state": "observed", "links": [...] }` for a captured citation list, `{ "state": "absent" }` for verified absence, and `{ "state": "unknown" }` when coverage is uncertain. Missing coverage holds the review.

## Review a saved history

Run `npm run agent --silent -- --history-demo` for a sustained change, an isolated fluctuation, and a coverage hold. The demo uses synthetic data and runs locally without keys.

Supply `{ "history": { "captures": [...] } }` to the CLI or MCP tool. Each entry uses the same organic fields as a pair capture, plus a unique lowercase `id` and an optional `feature` object for AI Overview coverage. Put a recorded session in `context.session`. Add `history.briefs` as an optional list of `{ context, brief }` objects to attach the existing brief input to a matching search context. [Example input](fixtures/history.json)

A batch accepts up to 48 captures across at most 12 contexts. Query, engine, provider, market, device, location, language, depth, and session must match within a context. An unrecorded session stays separate from a recorded value. Each context uses its latest three distinct observation times. Identical normalized captures at the same time count once, even with different IDs. Conflicting captures at a decision-window timestamp hold the item.

| Queue decision | Rule |
| --- | --- |
| Review | The same URL shows the same directional rank or citation change against the baseline in both follow-ups. Both comparisons have complete organic and known AI Overview coverage. |
| Watch | The three captures are comparable and a change appears only once or the two follow-ups show no changes. |
| Needs another capture | Fewer than three distinct observations, conflicting timestamps, mismatched provider settings, incomplete organic coverage, or unknown AI Overview coverage. |

Organic and AI Overview comparison counts are independent. An explicitly absent AI Overview can establish a citation removal. Missing features, missing citation lists, and unknown coverage cannot establish a removal. Each change describes what appeared in the saved observations. An evidence-backed brief still needs a human reviewer. Missing or insufficient brief evidence holds the proposal.

[Download the standalone dashboard](https://github.com/j-zulick/serp-delta-ingestor/releases/latest/download/serp-delta-ingestor-dashboard.html) and open it in a browser. From a checkout, open `dashboard/index.html`. Select an item to inspect its captures, observed changes, and cited before-and-after copy. **Download review packet** exports that item's evidence and decision as JSON. Use **Load receipt or review packet** to replay a saved queue, pair receipt, or exported packet. `node bin/review.mjs input.json` returns the plain pair report or queue.

Choose **Faceted review queue** to compare four synthetic contexts. Search matches words in the saved query, context, and facet fields. Within a facet, any checked value can match. Across facets, each checked group must match. Counts retain the search and all other facet selections. Selecting **Unknown** finds contexts with missing AI Overview evidence in the decision window. **Mixed observed and absent** is a separate, known state.

**Link to fixture filters** shares facet choices and the selected public fixture item. Typed search text and loaded files stay on your device. Filtering leaves the receipt and approval data intact. [Fixture input](fixtures/faceted-queue.json) · [Behavioral inspiration: Nick Roth's Searchlab](https://github.com/rothnic/faceted-search)

## Import SerpVet history

Pass a saved single-engine `serp` history response in `history.serpvet.payload`, with the known capture depth and market in `history.serpvet.depth` and `history.serpvet.market`. The adapter uses the saved search ID, query, engine, device, location, language, session, and timestamp. [SerpVet search guide](https://github.com/j-zulick/serpvet/blob/main/docs/SEARCH.md)

History rows contain metadata. Supply the corresponding saved results and coverage as optional `history.serpvet.evidence` entries with `id`, `organic_coverage`, `results`, and `feature`. Each result uses SerpVet's saved `url`, `title`, per-engine `ranks`, and `segment: "organic"`. The adapter uses that engine's rank and holds missing evidence. Provider-level success and zero omitted AI Overview blocks do not establish capture coverage or verified AI Overview absence. For multi-engine exports, supply normalized captures with explicit per-engine context and coverage. [Sanitized SerpVet fixture](fixtures/serpvet-history.json)

```sh
npm run agent --silent -- fixtures/serpvet-history.json
```

## Features

- Compare matched organic rankings and AI Overview citations, including before/after movement. Hold on mismatched context, incomplete captures, unknown citation coverage, or non-increasing observation time.
- Run the capture comparator and section-drafting workers in parallel. The supervisor requires both a comparable capture and supported draft sections before issuing a review digest.
- Retain existing and proposed copy, source links, exact excerpts and offsets. The browser dashboard reads saved agent receipts and retains the original side-by-side view.
- The CMS guide preserves the original Fibery editorial example and describes Notion, DatoCMS, WordPress, Drupal, Umbraco and custom delivery options.

## Agent runtime and MCP

A Node.js coordinator dispatches named worker roles with at most four active workers and a fixed role and time budget. Receipts include the input digest, planning order, per-worker outcome and output digest, and final result digest. Worker threads separate execution contexts for trusted built-in tools.

To run the MCP server, use `npm run mcp --silent` or configure an MCP client to launch `node /absolute/path/to/tools/agent.mjs --mcp`. The server exposes `review_serp_editorial`. Pass a JSON object in the tool's `input` argument, or omit the argument for the demo. It supports modern `2026-07-28` discovery and legacy initialization.

The default coordinator uses code to determine role eligibility and execution order. To experiment with model ordering, provide `OPENAI_API_KEY` through your environment and set `--model MODEL_ID`. The Responses API receives eligible role IDs and role types. The coordinator requires the model to return the exact eligible set and uses the local workers to determine results. MCP always uses the keyless path.

## Verify

Run `npm run build`, `git diff --exit-code`, and `npm test`. Run `bash tools/check-dashboard.sh` on a Chrome-capable runner to verify the comparison and hold views. The release workflow packages the exact main commit, both standalone dashboards, the example investigation input, a keyless history receipt, and SHA-256 checksums. It replays the dashboard and receipt from signed-out downloads.
