# Should we expand the new brake-pad template?

An SEO lead sees a decline after two guides move their fitment tables. An editor also has a documented gap about replacing pads without rotors. The team needs two decisions. Should it extend the template? Should the editor prepare a correction?

Run `npm run investigate` from the project root with Node 22 or later. Open `output/rollout/review.html`. Expand the question below the first chart. Inspect `output/rollout/review.json` for dates, inputs and the original editorial verdict.

| Fictional replay | Changed pages | Untouched pages | Difference | Next action |
|---|---:|---:|---:|---|
| Loss concentrated on new template | −20 | −2 | −18 | Pause expansion and inspect the release |
| Same loss across groups | −20 | −20 | 0 | Check wider demand and measurement |

Units are mean organic clicks per page per day. Two pages per group, 14 days before and seven days starting on November 21, 2026. Only comparison clicks differ. The same fictional platform trial appears in both. Both preserve the proposal to address the factual gap. Neither authorizes publishing or determines causality.

## Bring a private case

1. Copy [the plan](../fixtures/pad-rollout.json). Before launch, fix one site, market, platform, product, launch ID, matched page lists and minimum meaningful absolute gap. Match comparable traffic levels, intent, seasonality and page type. Include at least two unique canonical URLs per group. The program checks scope and overlap. The analyst owns matching quality.
2. Record page-level releases in deployments. Use the first full day on the new template as launch day. Use one reporting timezone. Supply daily per-URL organic click counts for all 21 dates. Mark coverage complete only after checking measurement continuity. Missing rows or nulls hold the comparison. An observed zero counts.
3. Supply a saved [citation triage case](../fixtures/search-evidence-delta.json) with matching ID, target URL, country, platform and overlapping capture interval. The source-backed content decision stays separate from page traffic. An AI citation is not an organic click. The data owner must label fixture and observed records honestly.
4. Run the following offline example, substituting your files and a fresh output directory per investigation.

```sh
node bin/investigate.mjs review fixtures/pad-rollout.json fixtures/search-evidence-delta.json output/local
```

The daily alert compares the changed-minus-comparison gap with its pre-launch median. Flag absolute deviations at least as large as the greater of the minimum gap and three scaled median absolute deviations (1.4826 × MAD). A flat baseline uses the minimum gap. This is a descriptive screen. The weekly decision uses the predeclared minimum gap on the difference in mean changes. A pre-period gap shift between weeks at or above that minimum, incomplete tracking, or another recorded deployment touching either group blocks the decision. Invalid dates, scope or duplicate measurements fail validation. A gain requires replication before expanding. An adverse gap prompts investigation before any rollback.

## Optional outside context

[Search and AI changepoints by JR Oakes](https://github.com/jroakes/search-ai-changepoints) supplies a curated chronology and vendor sources. Its event data is licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). SERP Delta independently computes a local comparison and calls its existing editorial review. It filters and labels external dates for context. No upstream implementation or actual feed records ship in this example.

```sh
node bin/investigate.mjs snapshot upstream
# If offline, use a previously saved copy of the upstream docs/events.json instead
node bin/investigate.mjs snapshot events.json
```

Use either snapshot command. The command prints a file under output/snapshots. Set SNAP to its path and PIN to the 64-character filename stem recorded at intake. Store that digest separately. The pin covers the original feed bytes. Local metadata is not signed.

```sh
node bin/investigate.mjs review fixtures/pad-rollout.json fixtures/search-evidence-delta.json output/context "$SNAP" "$PIN"
```

The report records the snapshot hash, import time, publisher and source URLs for matched events. A saved file's import time need not equal its original collection time. A later snapshot cannot establish historical knowledge. Events added after the study are marked retrospective in JSON and HTML when the feed provides an added date. Exact platform, product and country or global coverage are required. Region groups are not inferred. Approximate week and month starts use conservative 7- and 31-day spans. With no end date, an exact start is a single day. No matches means no matching records within this window and scope. It cannot rule out external changes.

If a download or integrity check fails, use a trusted saved file or run without context. Never substitute external events for page measurements. Keep real URLs, analytics, release logs and snapshots private.
