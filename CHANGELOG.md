# 1.5.1

[Download the investigation dashboard](https://github.com/j-zulick/serp-delta-ingestor/releases/download/v1.5.1/search-intelligence-dashboard.html) and open it in a browser.

- The examples and citation-triage demo now use a fictional automotive page.
- The brake-pad case study uses an invented retailer and synthetic data only.
- The packaged dashboard check follows the new example.
- CI tests Node 22 and 26 before release and pins actions by SHA.
- No application code or decision logic changed.

# 1.5.0

[Try the decision brief and operator guide](https://github.com/j-zulick/serp-delta-ingestor/blob/v1.5.0/docs/operations.md) with `npm run operations` on Node.js 22 or later.

- Investigate incomplete comparisons, monitor competitor citations, rank supplied passage embeddings and compare proposed questions with recorded traces.
- Collect Search Console, GA4 and SerpApi data on demand. Check Google crawler ranges and verify OpenSearch writes by readback.
- Evaluate consented CRM exports and paired holdouts. Run local alerts, request Crossvet review, deliver approved drafts through a gateway and check rollback observations.
- Keep network use, writes and retention cleanup opt-in. Examples use fictional data. External integrations require configuration and live acceptance.

# 1.4.0

[Download the investigation dashboard](https://github.com/j-zulick/serp-delta-ingestor/releases/download/v1.4.0/search-intelligence-dashboard.html) and open it locally. Expand each question to see which evidence would change the decision.

- Compare changed and untouched pages over two baseline weeks and a launch week. Hold decisions when coverage is incomplete or releases overlap.
- Investigate saved Google Search Console data by device. Keep AI citations, crawler requests and qualified sessions separate.
- Replay the fictional study with `npm run intelligence` or change the comparison in `npm run investigate`. No API keys required.
- Optionally import dated events from [Search and AI changepoints by JR Oakes](https://github.com/jroakes/search-ai-changepoints). The event data carries a [CC BY 4.0 license](https://creativecommons.org/licenses/by/4.0/). No external event dataset is bundled.

The examples demonstrate software behavior. Live analytics, live OpenSearch indexing and causal business effects have not been verified.

# 1.3.0

- Keep Bing query and cited-page counts separate. Only a page count for the target URL is a lead; reported zero and unreported counts hold with distinct reasons.
- Add a change timeline that lists nearby dated events and holds causal attribution, using the exact-URL snippet comparison as local evidence only when it matches the case's page, keyword and market.

- Add an optional, off-by-default Jev passage check for CLI citation triage. An unsupported or unavailable response holds the proposal. Replay synthetic outcomes with no key.
- Live provider calls were not exercised for this release.

# 1.2.0

- Compare saved Ahrefs AI Content Helper topic scores with the evidence an editor would need to revise an exact page.
- Show a proposed edit, an investigation lead, and a coverage hold in the keyless bike-storage demo. Use the same triage input through CLI and MCP.
- Export and replay a local editorial decision tied to the current and proposed copy, saved citation, coverage record, and supporting passage.

# 1.1.0

- Search saved editorial contexts and combine decision, device, provider/engine, AI Overview coverage, and reason filters.
- Inspect counts for each facet under the other active filters, including zero matches. Coverage reflects the saved decision window and distinguishes verified absence, mixed observations, and unknown coverage.
- Link to built-in fixture filters. Imported receipts and search text stay local, and filtering preserves the existing editorial packet and approval workflow.

# 1.0.0

- Record a local editorial approval, revision request, or dismissal for the brake-pad case.
- Bind the decision to the target page, base revision, current copy, and draft SHA-256.
- Export and replay the editorial handoff and download the approved local page. Hold the preview when the page revision or copy changes.
- Preserve the keyless case, CLI contracts, and read-only MCP review tool.

# 0.4.0

- Add a fictional case study of a brake-pad guide with a keyless replay of synthetic captures.
- Match configured People Also Ask and related-search opportunities to saved captures and show their editorial dispositions.
- Preserve supported before-and-after copy and report the observations behind each opportunity in the portable packet.
- Package and verify the intended release version from the tested main commit.

# 0.3.0

- Add a keyless review queue for repeated saved SERP captures and preserve the pair workflow.
- Group by capture context, deduplicate saved observations, and explain review, watch, and capture holds using the latest three observation times.
- Inspect both coverage channels, the recorded ranking and citation changes, and the supporting editorial excerpts in the standalone dashboard. Download and replay a portable review packet.
- Import single-engine SerpVet history with optional saved result and coverage evidence, verified with sanitized offline fixtures.

# 0.2.0

Code-first agent release for SERP Delta Ingestor. Adds a coordinator, bounded worker roles, a replayable JSON receipt, an MCP tool and optional model ordering. The verified agent path runs without workflow orchestration setup.

- Compare matched organic rankings and AI Overview citations, including before/after movement. Hold on mismatched context, incomplete captures, unknown citation coverage, or non-increasing observation time.
- Run the capture comparator and section-drafting workers in parallel. The supervisor requires both a comparable capture and supported draft sections before issuing a review digest.
- Retain existing and proposed copy, source links, exact excerpts and offsets. The browser dashboard reads saved agent receipts and retains the original side-by-side view.
- Preserve readable review holds when a saved envelope has conflicting search settings, missing results, or missing citation coverage.
- The CMS guide preserves the historical Fibery editorial example and documents Notion and headless draft and preview integration paths for DatoCMS, WordPress, Drupal, Umbraco and custom CMSs.
