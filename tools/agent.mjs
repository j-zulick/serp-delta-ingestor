import { createReadStream } from "node:fs";
import { readFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import { workflow } from "../src/agent-workflow.mjs";
import { digest, readJson } from "../src/agent-harness/json.mjs";
import { runWorkflow } from "../src/agent-harness/run.mjs";
import { openAIPlanner } from "../src/agent-harness/planner.mjs";
import { serveMcp } from "../src/agent-harness/mcp.mjs";
import { checkPassages, openRouterJev, passageCheck, passageCheckSetting, recordedJev } from "../src/passage-check.mjs";

try {
  const { values, positionals } = parseArgs({
    options: {
      mcp: { type: "boolean" }, help: { type: "boolean" }, model: { type: "string" },
      "history-demo": { type: "boolean" }, "jev-recorded": { type: "string" },
    },
    allowPositionals: true,
  });
  if (values.help) {
    process.stdout.write("Usage: node tools/agent.mjs [input.json|-|--history-demo] [--model MODEL] [--jev-recorded SCENARIO]\n"
      + "Without input, run the bundled pair demo. Use --mcp for a local tools server.\n"
      + "JEV_PASSAGE_CHECK=1 checks each triage proposal's passage with Jev (needs OPENROUTER_API_KEY).\n"
      + "--jev-recorded supporting|not_supporting replays fixtures/jev-recorded.json without a key.\n");
  } else if (values.mcp) {
    if (positionals.length || values.model !== undefined || values["history-demo"] || values["jev-recorded"] !== undefined) {
      throw new TypeError("Use --mcp on its own");
    }
    await serveMcp(workflow);
  } else {
    if (positionals.length > 1) throw new TypeError("Supply one input JSON file or - for stdin");
    const [path] = positionals;
    if (path && values["history-demo"]) throw new TypeError("Use --history-demo without an input file");
    const input = path ? await readJson(path === "-" ? process.stdin : createReadStream(path))
      : values["history-demo"] ? await workflow.historyDemo() : await workflow.demo();
    const recorded = values["jev-recorded"];
    const triage = input?.citation_triage !== undefined;
    if (recorded !== undefined && !triage) throw new TypeError("Use --jev-recorded with a citation_triage input");
    const check = recorded !== undefined ? { ask: recordedJev(JSON.parse(await readFile(
      new URL("../fixtures/jev-recorded.json", import.meta.url))), recorded), source: "recorded" }
      : triage && passageCheckSetting(process.env)
        ? { ask: openRouterJev({ apiKey: process.env.OPENROUTER_API_KEY }), source: "live" } : null;
    const chooseOrder = values.model === undefined ? undefined
      : openAIPlanner({ model: values.model, apiKey: process.env.OPENAI_API_KEY });
    let report = await runWorkflow(workflow, input, { chooseOrder });
    if (check && report.result?.schema === "serp-delta-citation-triage/1") {
      const result = await checkPassages(report.result, check);
      const output_sha256 = digest(result);
      const stage = Math.max(0, ...report.trace.map(row => row.stage)) + 1;
      report = { ...report, result, result_sha256: output_sha256, trace: [...report.trace, {
        stage, id: "passage-check", role: "jev_passage_check", state: "completed",
        source: check.source, model: passageCheck.model, output_sha256,
      }] };
    }
    process.stdout.write(JSON.stringify(report, null, 2) + "\n");
  }
} catch (error) {
  process.stderr.write((error instanceof Error ? error.message : "Agent execution failed") + "\n");
  process.exitCode = 2;
}
