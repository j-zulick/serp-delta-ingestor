import { spawn } from "node:child_process";
import { pathToFileURL } from "node:url";

const [chrome, page, ...flags] = process.argv.slice(2);
const browser = spawn(chrome, [...flags, "--remote-debugging-pipe", "about:blank"], {
  stdio: ["ignore", "ignore", "inherit", "pipe", "pipe"],
});
const requests = new Map();
const events = new Map();
let nextId = 0;
let pending = "";

browser.stdio[4].setEncoding("utf8").on("data", data => {
  const frames = (pending + data).split("\0");
  pending = frames.pop();
  for (const frame of frames) {
    const message = JSON.parse(frame);
    const request = requests.get(message.id);
    if (request) {
      requests.delete(message.id);
      if (message.error) request.reject(new Error(message.error.message));
      else request.resolve(message.result);
    }
    const eventKey = message.sessionId + ":" + message.method;
    const event = events.get(eventKey);
    if (event) {
      events.delete(eventKey);
      event();
    }
  }
});

function command(method, params = {}, sessionId) {
  return new Promise((resolve, reject) => {
    const id = ++nextId;
    requests.set(id, { resolve, reject });
    browser.stdio[3].write(JSON.stringify({ id, method, params, sessionId }) + "\0");
  });
}

async function check() {
  const { targetId } = await command("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await command("Target.attachToTarget", { targetId, flatten: true });
  await command("Page.enable", {}, sessionId);
  const loaded = new Promise(resolve => events.set(sessionId + ":Page.loadEventFired", resolve));
  const navigation = await command("Page.navigate", { url: pathToFileURL(page).href }, sessionId);
  if (navigation.errorText) throw new Error(navigation.errorText);
  await loaded;
  const expression = `new Promise(resolve => {
    function status() { return { ...document.body.dataset }; }
    const observer = new MutationObserver(() => {
      const result = status();
      if (result.smoke === "passed" || result.smokeError) finish(result);
    });
    function finish(result) { observer.disconnect(); resolve(result); }
    observer.observe(document.body, { attributes: true });
    const result = status();
    if (result.smoke === "passed" || result.smokeError) finish(result);
    else setTimeout(() => finish(status()), 10000);
  })`;
  const { result, exceptionDetails } = await command("Runtime.evaluate", {
    expression, awaitPromise: true, returnByValue: true,
  }, sessionId);
  if (exceptionDetails || result.value?.smoke !== "passed") {
    throw new Error("Dashboard smoke failed: " + JSON.stringify(result.value ?? exceptionDetails));
  }
}

let timer;
try {
  const browserExit = new Promise((_, reject) => {
    browser.once("error", reject);
    browser.once("exit", code => reject(new Error("Chrome exited before verification: " + code)));
  });
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error("Chrome verification exceeded 20 seconds")), 20000);
  });
  await Promise.race([check(), browserExit, timeout]);
  console.log("Dashboard smoke passed");
} finally {
  clearTimeout(timer);
  browser.kill();
}
