# Fictional case study of a brake-pad guide in AI Overview

A fictional parts retailer publishes a guide at `garage.example/guides/front-brake-pads`. In the first synthetic capture for **front brake pads**, the guide ranks first in organic results. In the follow-up captures, it keeps that rank and appears as an AI Overview source. These captures cannot tell us whether an edit caused the citation or how long it lasted. All dates are illustrative.

The keyless replay uses synthetic data only. It covers three editorial questions. The proposed edit cites a synthetic service record that lists pads and rotors as separate line items. The price question stays on hold until there is a current estimate for the vehicle and market that states whether labor and rotors are included. The safety question stays on hold until authoritative guidance addresses the vehicle and the reported symptoms. The replay excludes an out-of-scope related search and holds a separate capture because its AI Overview coverage is unknown.

## Where Ahrefs MCP fits

Ahrefs MCP can gather keyword ideas and market-level metrics for a list, then filter and prioritize a shortlist in one workflow. Keep the shortlist separate from People Also Ask and related searches displayed in saved SERP captures. The public fixture shows the handoff in [brake-pad-keywords.json](../fixtures/brake-pad-keywords.json). The keyword map documents the selected inputs and target page. The [saved-capture fixture](../fixtures/brake-pad-case.json) is the runnable input. The replay reads the saved captures locally without calling Ahrefs MCP or requiring credentials. [Ahrefs Keywords Explorer documentation](https://docs.ahrefs.com/en/api/reference/keywords-explorer)

Run the replay with Node.js 22 or newer.

```sh
npm run agent --silent -- fixtures/brake-pad-case.json > brake-pad-receipt.json
```

Open [the dashboard](../dashboard/index.html), choose **Brake-pad case study**, or load the receipt. Review the citation observations and the editorial dispositions before downloading the review packet. Each opportunity includes the capture IDs behind it. The proposed edit links to its synthetic source excerpt.

## Act-or-hold exercise

Every page, score, capture and shop record in this exercise is fictional. The exercise uses no Ahrefs data and records no real editor’s decisions.

**Frozen inputs.** Both packets ask the same editorial question: *Can I replace front brake pads without replacing the rotors?* They target the U.S. market, the keyword **front brake pads**, the AI Overview surface, and the page `https://garage.example/guides/front-brake-pads` at revision `exercise-r1`. The current copy in the **Pads and rotors** section reads “Pads and rotors are usually replaced together.” The illustrative timeline starts with an observation of `fictional-shop-records` on November 30, 2026, followed by review on December 3, 2026 at 07:00 UTC. In both packets, the saved capture lists the exact target URL, and the target topic score (31) trails the competitor average (68). One competitor score is missing and stays unknown.

**One material difference.** Each packet contains a catalog line saying pads and rotors are sold separately and a matching sentence for a different vehicle. The engine ignores the out-of-scope sentence. Only one packet also contains a rotor measurement for the same vehicle. Otherwise, the two packets are identical apart from their case IDs.

**Try it blind.** Read [act-or-hold-exercise.json](../fixtures/act-or-hold-exercise.json) and decide whether to act on or hold each packet before replaying it.

```sh
npm run agent --silent -- fixtures/act-or-hold-exercise.json > act-or-hold-receipt.json
```

**Check the key.** [act-or-hold-key.json](../fixtures/act-or-hold-key.json) identifies the baseline and intervention, lists the expected decisions, and includes a response written for a **fictional editor**.

| Packet | Role | Replay decision | Fictional editor's call | What would reverse it |
| --- | --- | --- | --- | --- |
| `packet-a` | Intervention: adds the rotor measurement | `propose_edit` / `source_backed_gap`, pending human review | Act. Send the cited sentence to review. | Removing the measurement, moving it to another vehicle scope, a mismatched coverage market, a capture without the exact URL, an unknown or non-trailing target score, or a different page revision |
| `packet-b` | Baseline | `hold` / `source_passage_missing` | Hold. Keep the current copy and request a measurement for this vehicle. | A dated measurement for the same vehicle showing both rotors above minimum thickness |

In `packet-a`, the proposed copy is the measurement sentence. Its citation includes the source key `fictional-shop-records/example-sedan-front-us/rotor-measurement`, its offsets in the record, its URL and the observation date. The replay checks the bindings between scope, market, page and revision. It does not judge whether a measurement is mechanically adequate. That decision stays with the human reviewer, and a measurement below the stamped minimum should be rejected even if it is cited.
