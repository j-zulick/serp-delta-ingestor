import { spawn } from "node:child_process";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

const [executable, profile, page, ...flags] = process.argv.slice(2);
const chrome = spawn(executable, [...flags, "--remote-debugging-port=0", "--user-data-dir=" + profile, page],
  { stdio: ["ignore", "ignore", "inherit"] });
let socket;
let launchError;
chrome.on("error", error => { launchError = error; });

const deadline = Date.now() + 25_000;
async function until(check, label) {
  while (Date.now() < deadline) {
    if (launchError) throw launchError;
    if (chrome.exitCode !== null || chrome.signalCode) throw new Error("Chrome exited during " + label);
    const result = await check();
    if (result) return result;
    await sleep(100);
  }
  throw new Error("Timed out " + label);
}

try {
  const port = await until(async () => {
    const active = await readFile(join(profile, "DevToolsActivePort"), "utf8").catch(error => {
      if (error.code !== "ENOENT") throw error;
      return "";
    });
    return active.split("\n")[0];
  }, "waiting for the temporary Chrome profile");
  const target = await until(async () => {
    const response = await fetch("http://127.0.0.1:" + port + "/json/list", { signal: AbortSignal.timeout(2000) });
    const pages = await response.json();
    return pages.find(entry => entry.type === "page" && entry.url === page)?.webSocketDebuggerUrl;
  }, "waiting for the dashboard tab");
  socket = new WebSocket(target);
  await until(() => socket.readyState === WebSocket.OPEN, "opening the dashboard test connection");
  let id = 0;
  async function readStatus() {
    const messageId = ++id;
    const reply = new Promise(resolve => {
      socket.addEventListener("message", function receive(event) {
        const message = JSON.parse(event.data);
        if (message.id !== messageId) return;
        socket.removeEventListener("message", receive);
        resolve(message);
      });
    });
    socket.send(JSON.stringify({
      id: messageId, method: "Runtime.evaluate",
      params: {
        expression: "document.body ? { ...document.body.dataset } : null",
        returnByValue: true,
      },
    }));
    const message = await Promise.race([reply, sleep(2000, null, { ref: false })]);
    return message?.result?.result?.value;
  }
  let current;
  try {
    await until(async () => {
      current = await readStatus();
      if (current?.smokeError) throw new Error(current.smokeError);
      return current?.smoke === "passed";
    }, "waiting for the dashboard assertions");
  } catch (error) {
    throw new Error(error.message + " at phase " + (current?.smokePhase ?? "startup"));
  }
  console.log("Dashboard smoke passed");
} finally {
  socket?.close();
  chrome.kill();
}
