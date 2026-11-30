# SERP Delta Ingestor

Ingest saved search captures, compare organic rankings and AI Overview citations, and prepare a page revision for editorial review.

## Run the agent

Use Node.js 22 or newer. The default run uses the bundled evidence and runs locally.

```sh
npm run agent --silent
npm run agent --silent -- input.json
npm run agent --silent -- -
```

Supply a JSON object with `search` and `brief`. Use `fixtures/features.json` for the search structure and `fixtures/brief.json` for the brief. Each of `search.before` and `search.after` accepts a normalized capture with `context`, `observed_at`, `coverage` and `results` (rows with `rank`, `url` and `title`), or a saved SerpApi envelope with `format: "serpapi"`, the same metadata and a saved `payload`.

Record AI Overview coverage separately in `search.feature_before` and `search.feature_after`. Use `{ "state": "observed", "links": [...] }` for a captured citation list, `{ "state": "absent" }` for verified absence, and `{ "state": "unknown" }` when coverage is uncertain. Missing coverage holds the review.

Open `dashboard/index.html` and use **Load agent receipt** to view the JSON output. `node bin/review.mjs input.json` retains the raw comparator and brief contract.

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

Run `npm run build`, `git diff --exit-code`, and `npm test`. Run `bash tools/check-dashboard.sh` on a Chrome-capable runner to verify the comparison and hold views. The release workflow packages the source archive, a local demo receipt, and SHA-256 checksums, plus the self-contained browser demo.
