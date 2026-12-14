# From a search change to an editorial decision

An SEO lead needs to know whether to pause a rollout. An editor needs to know whether the evidence supports changing a sentence. These decisions can differ.

## Try it offline

Use Node.js 22 or later from the extracted source directory. No install step is needed.

```sh
npm test
npm run intelligence
npm run operations
node bin/operations.mjs brief output/intelligence/example.json > output/brief.json
```

Open `output/intelligence/decision.html`. The fictional study has 168 of 168 search cells. Daily clicks fell by 18 per page relative to controls. Qualified organic sessions rose from 8 to 10 per day on changed pages. The team pauses expansion, checks lead quality and requests another AI capture. The study cannot attribute the change to AI or establish a business impact.

Try a missing row and a competitor comparison with the same evidence.

```sh
node --input-type=module <<'JS'
import {writeFileSync} from 'node:fs';
import {example} from './src/study-example.mjs';
const bundle=example();
const slots=bundle.data.captures.map(c=>c.timestamp);
writeFileSync('output/panel.json',JSON.stringify({bundle,slots,competitor:'https://other.example/guide'}));
bundle.search.rows.pop();
writeFileSync('output/gap.json',JSON.stringify(bundle));
JS
node bin/operations.mjs panel output/panel.json
node bin/operations.mjs brief output/gap.json
```

Expect 20 readable slots and one unknown. The partial study should say “repair comparison” with an unknown estimate. For an actual study declare expected slots independently so missing captures remain visible.

## Command reference

Run `node bin/operations.mjs COMMAND INPUT.json` followed by the listed flags in order. Each command prints its result to stdout. Exit 1 means stop and inspect inputs or the provider. Use trusted files up to 8 MiB each. Paths resolve from the working directory. Use UTC timestamps, lowercase SHA-256 hex and canonical HTTPS URLs. Keep credentials in environment variables. Use a private working directory outside the checkout and set `umask 077`. Never commit outputs or send raw session data to model providers.

The original ten checks live in the [rollout](rollout.md), [search diagnostics](search-diagnostics.md), [discovery and outcomes](intelligence.md) and [agent receipt](../README.md) workflows. The following commands add collection, evaluation and delivery. A bundle follows the structure of `output/intelligence/example.json`. Use independently collected observed evidence for every section of a real study. Never relabel the fixture.

| Area | Command and flags | JSON input and acceptance |
| --- | --- | --- |
| 11 | `search` with `--live` | Supply `{plan,devices}` for an observed study and uppercase device names. Uses the HTTPS URL-prefix property, 14 days before launch and 7 starting on launch. Save the result as the bundle's search field. Missing cells stay partial. |
| 12 | `capture` with `--live` | Supply a SerpApi context as shown below. One uncached request returns a normalized organic snapshot. Check depth and coverage. A short page is partial. Collect AI answer evidence separately. |
| 13 | `artifact` | Supply `{path,manifest:{type,sha256,source,at,expires}}`. Types are html or png. Checks bytes, expiry, HTML envelope or PNG chunks and CRC. Keeps a manual evidence reference. No rendering, OCR or automatic citation credit. |
| 14 | `panel` or `monitor` | Panel takes `{bundle,slots,competitor}`. Monitor takes `{panel:{scope,slots,competitor},captures:[{scope,at,coverage,links,evidence}]}`. Use a scope ID for exactly one query, market, device and surface. Supply distinct receipt hashes for complete captures. Share counts exact URL hits per readable slot. |
| 15 | `rank` | Supply `{query:{model,vector},passages:[{id,model,vector,text,sha256}]}`. Generate all vectors with one embedding model. The hash binds the passage text. Cosine similarity orders candidates for human support checks. |
| 16 | `fanout` | Supply `{expected,proposed}` as question arrays. Reports precision and recall after case folding, trimming and deduplication. Panel uses recorded provider traces as references. Generated questions are hypotheses. An incomplete trace limits interpretation. |
| 17 | `crawler` | Supply `{ip,path,sha256}` for the trusted client IP and independently pinned [Google common crawler feed](https://developers.google.com/static/search/apis/ipranges/googlebot.json). Older than seven days or future dated gives unknown. Match the agent separately. A range match alone establishes neither a specific bot nor a citation. Other agents require upstream verification. |
| 18 | `index` with `--live --apply` | Supply the entire study. Creates a new content-specific private index and checks every create and readback. Includes site, hashed page, timestamp, request category, normalized agent, status and study kind. Use the returned index with the investigation query. |
| 19 | `analytics` with `--live` | Supply `{property,startDate,endDate}` with a numeric string ID and YYYY-MM-DD dates. Reports sessions by landing path, date and channel in the property timezone. Reconcile dates and market separately. Sampled, thresholded or truncated responses stop the run. Sessions cannot establish qualified leads. |
| 20 | `attribute` | Supply `{touches:[{key,consent,at,campaign}],leads:[{id,key,consent,at}],windowDays:30}` from a consented CRM export. Use opaque IDs. Only one eligible touch and one lead per key can earn credit. Compare held and credited counts with the export. This is a join rule, not causal lift. |
| 21 | `experiment` | Supply `{roster:[[treatmentID,controlID]],results:[{id,converted}]}` with Boolean outcomes. Preassign randomized pairs independently. Missing outcomes hold. Lift is the absolute conversion difference, with an exact two-sided sign test on discordant pairs. |
| 22–23 | `brief` | Supply the entire study. Inspect candidate explanations, evidence gaps, next checks and a revision digest. Causal attribution stays open. |
| 24 | `tick`, `schedule`, `schedule-capture` | Tick takes `{bundle,monitor,intervalMinutes}`. Schedule reloads a file as shown below. Only schedule-capture takes `--live` and requires a matching context and capture budget. |
| 25 | `review` with `--live` | Supply `{bundle,models:["a:model1","b:model2"]}` using actual configured provider IDs. Requires [Crossvet](https://github.com/j-zulick/crossvet) on PATH. Inspect the brief before sending. Check both responses and costs manually. No review can authorize a write. |
| 26 | `proposal`, `deliver` | Proposal takes `{target,previous,copy,evidence}`. Previous and evidence are digests. Deliver requires `--live --apply` and the approved change described below. |
| 27 | `observe` with `--live`, then offline `rollback` | Observe takes `{receipt,stage}`. Rollback takes `{receipt,checks}` and verifies three ordered healthy samples. It never changes production. |
| 28 | `expire` | Supply `{"days":30}`. Inspect due count first. Add `--apply` only for approved deletion of expired alerts and linked claims and snapshots. Separately manage orphan claims, inputs, provider logs, exports and remote index retention. |

## Connect one source at a time

Use read-only Google OAuth access through `GOOGLE_ACCESS_TOKEN` for [Search Console](https://developers.google.com/webmaster-tools/v1/searchanalytics/query) and [GA4](https://developers.google.com/analytics/devguides/reporting/data/v1/rest/v1beta/properties/runReport). Refresh the token externally. Both commands stop after 100 pages of 1,000 rows. Check the original export for omitted rows. A full grid describes only the requested cells.

For [SerpApi](https://serpapi.com/search-api) set `SERPAPI_KEY`. Capture and model review can incur charges. Use an approved query and avoid logging request URLs.

```json
{"provider":"serpapi","engine":"google","market":"us","language":"en","location":"Tampa, Florida, United States","device":"mobile","query":"front brake pads","depth":5}
```

Test local alerts first. This foreground example runs once and installs no service.

```sh
umask 077
export SERP_ALERT_DIR="$(mktemp -d)"
echo '{"monitor":"trial","intervalMinutes":60,"runs":1,"path":"output/intelligence/example.json"}' > output/schedule.json
node bin/operations.mjs schedule output/schedule.json
node bin/operations.mjs schedule output/schedule.json
```

Expect review then duplicate within the same hour. Use 1–31 runs, 1–1440 minutes apart. Update the bundle atomically between runs. Alerts use the supplied study. To collect separate organic snapshots, use an observed bundle and add `context` and `maxCaptures` at least equal to runs. Run `schedule-capture` with `--live`. Reconcile interrupted claims with provider history before retrying. Local alerts do not send email.

## Verify writes in staging first

Use HTTPS origins without paths or trailing slashes and scoped bearer tokens. No redirects are followed.

1. Configure `OPENSEARCH_URL` and `OPENSEARCH_TOKEN` on an isolated cluster. Grant index creation, bulk create and multi-get on the intended index prefix only. Compare verified document count with distinct normalized request IDs. On conflict or partial write, inspect the existing index and reconcile IDs before any retry. The command never drops an index.
2. Configure `CMS_URL` and `CMS_TOKEN` for an operator-controlled gateway. Bind human approval to the proposal key. Supply `{change,approval:{key,action:"approve",at,expires}}` plus gateway proof inside approval. POST `/approvals/verify` must independently authenticate the exact approval and return `{valid:true,key,approver}`. GET `/drafts/{target}` returns `{target,copy}`. PUT accepts `{copy,key}`, must enforce approval and expiry again, quoted SHA-256 If-Match and Idempotency-Key atomically, and returns `{target,key,saved:true}`. Require matching readback. Save the receipt privately. Stop on any mismatch. A draft save does not publish content.
3. After a separately authorized deployment, GET `/serving/{target}` must return fresh `{target,copy,healthy:true}`. Collect a before sample while the new copy is served. Have the release owner restore the old version through their normal process. Collect restored and recheck samples at later times. Require `verified_observations` and confirm gateway logs independently. Never infer a production rollback from sample data.

See [contract tests](../test/operations.test.mjs) and [integration tests](../test/operations-integration.test.mjs) for concrete inputs. They exercise simulated responses. Each connected environment needs its own acceptance run.
