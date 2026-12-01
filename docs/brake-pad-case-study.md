# How a brake-pad page became an AI Overview source

In the supplied Ahrefs SERP Overview screenshot for the Google query **brakes**, AutoZone's brake-pad page appeared organically on November 20, 2026. On November 26 the page was listed as an AI Overview source and also remained listed organically. The image shows two observations. It supports an observed change in citation visibility. Establishing persistence or the effect of an edit requires additional evidence. The People Also Ask boxes are collapsed in the screenshot.

The keyless replay uses synthetic captures and a synthetic page. Each follow-up shows the demo page as an AI Overview source while its organic rank stays the same. The demo includes the supplied front brake pads keyword and three editorial questions. One question supports a cited clarification in the demo. The cost and safety questions need more evidence. A bicycle brake-pad related search is excluded, and a separate capture with unknown AI Overview coverage stays held.

## Where Ahrefs MCP fits

Ahrefs MCP can gather keyword ideas and market-level metrics for a list, then filter and prioritize a shortlist in one workflow. Keep the shortlist separate from People Also Ask and related searches displayed in saved SERP captures. The public fixture shows the handoff in [brake-pad-keywords.json](../fixtures/brake-pad-keywords.json). The keyword map documents the selected inputs and target page. The [saved-capture fixture](../fixtures/brake-pad-case.json) is the runnable input. The replay uses no API keys or account access. [Ahrefs Keywords Explorer documentation](https://docs.ahrefs.com/en/api/reference/keywords-explorer)

Run the replay with Node.js 22 or newer.

```sh
npm run agent --silent -- fixtures/brake-pad-case.json > brake-pad-receipt.json
```

Open [the dashboard](../dashboard/index.html), choose **Brake-pad case study**, or load the receipt. Review the citation observations and the editorial dispositions before downloading the review packet. Each opportunity includes the capture IDs behind it. The proposed edit links to its synthetic source excerpt.
