/*
 * Optional end-to-end smoke test for the browser UI.
 *
 * Launches a local Chrome/Edge in headless mode with the DevTools protocol and
 * drives the real page: boot, parameterised run to budget, generation step,
 * individual selection, game deployment, canvas pixel check and parameter sweep.
 *
 * Usage:
 *   node engine/scripts/browser_e2e.mjs
 *   CHROME_PATH="C:\path\to\chrome.exe" node engine/scripts/browser_e2e.mjs
 *
 * The script exits 0 with a SKIP message when no Chromium browser is found, so
 * it is safe to run on machines without a browser.  It is intentionally not
 * part of run_acceptance.py (the formal gates stay headless-core only).
 */
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..", "..");
const pageUrl = pathToFileURL(join(root, "prototype", "index.html")).href;
const PORT = 9333;

const candidates = [
  process.env.CHROME_PATH,
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "C:/Program Files/Microsoft/Edge/Application/msedge.exe",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
].filter(Boolean);

const browserPath = candidates.find((p) => existsSync(p));
if (!browserPath) {
  console.log("SKIP browser_e2e: no Chromium browser found (set CHROME_PATH to enable).");
  process.exit(0);
}

const profile = mkdtempSync(join(tmpdir(), "tdlab-e2e-"));
const browser = spawn(browserPath, [
  "--headless=new",
  "--disable-gpu",
  "--no-sandbox",
  "--no-first-run",
  "--disable-extensions",
  "--remote-allow-origins=*",
  "--allow-file-access-from-files",
  "--user-data-dir=" + profile,
  "--remote-debugging-port=" + PORT,
  "about:blank"
], { stdio: "ignore" });

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
let failures = 0;
function check(name, cond, detail) {
  if (cond) console.log("PASS " + name + (detail ? " — " + detail : ""));
  else { failures += 1; console.log("FAIL " + name + (detail ? " — " + detail : "")); }
}

async function waitFor(fn, timeoutMs, label) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    if (await fn()) return true;
    await sleep(120);
  }
  throw new Error("timeout waiting for " + label);
}

let ws;
let nextId = 0;
const pending = new Map();
const errors = [];

function send(method, params = {}) {
  return new Promise((resolve, reject) => {
    const id = ++nextId;
    pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params }));
  });
}

async function evaluate(expression) {
  const res = await send("Runtime.evaluate", {
    expression,
    awaitPromise: true,
    returnByValue: true
  });
  if (res.exceptionDetails) {
    throw new Error("evaluate failed: " + JSON.stringify(res.exceptionDetails.exception?.description || res.exceptionDetails.text));
  }
  return res.result ? res.result.value : undefined;
}

try {
  // Wait for the DevTools endpoint.
  let target = null;
  const deadline = Date.now() + 15000;
  while (Date.now() < deadline && !target) {
    try {
      const list = await fetch("http://127.0.0.1:" + PORT + "/json/list").then((r) => r.json());
      target = list.find((t) => t.type === "page");
    } catch (e) {
      await sleep(200);
    }
  }
  if (!target) throw new Error("DevTools endpoint did not start");

  ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    ws.onopen = resolve;
    ws.onerror = reject;
  });
  ws.onmessage = (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id && pending.has(msg.id)) {
      const p = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) p.reject(new Error(msg.error.message));
      else p.resolve(msg.result);
      return;
    }
    if (msg.method === "Runtime.exceptionThrown") {
      errors.push(msg.params.exceptionDetails.exception?.description || msg.params.exceptionDetails.text);
    }
    if (msg.method === "Runtime.consoleAPICalled" && msg.params.type === "error") {
      errors.push(msg.params.args.map((a) => a.value || a.description).join(" "));
    }
  };

  await send("Runtime.enable");
  await send("Page.enable");
  await send("Page.navigate", { url: pageUrl });

  await waitFor(async () => evaluate("typeof window.TDEvo !== 'undefined' && document.querySelectorAll('.pop-card').length > 0"), 15000, "lab boot");
  check("boot populates population", await evaluate("document.querySelectorAll('.pop-card').length") >= 10);
  check("boot draws canvas", await evaluate(`(() => {
    const c = document.getElementById('board');
    const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    let n = 0;
    for (let i = 0; i < d.length; i += 4096) if (d[i] || d[i + 1] || d[i + 2]) n += 1;
    return n;
  })()`) > 20);
  check("default path preview", await evaluate("document.getElementById('gene-total').textContent.length") > 10);

  // Small run to keep the E2E quick.
  await evaluate(`(() => {
    document.getElementById('p-evaluations').value = '80';
    document.getElementById('p-population').value = '10';
    document.getElementById('btn-newrun').click();
    return true;
  })()`);
  await waitFor(async () => (await evaluate("document.getElementById('progress-label').textContent")).includes("/ 80"), 10000, "new run");
  check("new run chips", (await evaluate("document.getElementById('chip-evals').textContent")).includes("/ 80"));

  await evaluate("document.getElementById('btn-run').click(); true");
  await waitFor(async () => {
    const state = await evaluate("document.getElementById('chip-state').textContent");
    return state.includes("budget");
  }, 30000, "run to budget");
  const evals = await evaluate("document.getElementById('chip-evals').textContent");
  check("run spends budget", evals.startsWith("80 / 80"), evals);
  check("events stream grows", await evaluate("document.querySelectorAll('.event-row').length") > 2,
    String(await evaluate("document.querySelectorAll('.event-row').length")) + " rows");
  check("archive populated", !(await evaluate("document.getElementById('chip-archive').textContent")).endsWith("archive 0"));
  check("pipeline counts update", (await evaluate("document.getElementById('pipe-evaluate').textContent")) !== "—",
    await evaluate("document.getElementById('pipe-evaluate').textContent") + " evaluated");
  check("pipeline archive count", (await evaluate("document.getElementById('pipe-archive').textContent")).includes("points"),
    await evaluate("document.getElementById('pipe-archive').textContent"));

  // Select an individual and deploy it.
  await evaluate("document.querySelectorAll('.pop-card')[0].click(); true");
  await waitFor(async () => (await evaluate("document.getElementById('sel-tag').textContent")).length > 0, 5000, "selection");
  await evaluate("document.getElementById('speed').value = '12'; document.getElementById('speed').dispatchEvent(new Event('input')); true");
  await evaluate("document.getElementById('btn-play').click(); true");
  check("wave banner shown on deploy", await evaluate("document.getElementById('wave-banner').classList.contains('show')"));
  await waitFor(async () => {
    const t = await evaluate("document.getElementById('sim-clock').textContent");
    return /t [1-9]/.test(t) || (await evaluate("document.getElementById('chip-state').textContent")).length > 0;
  }, 15000, "playback start");
  await sleep(1200);
  const clock = await evaluate("document.getElementById('sim-clock').textContent");
  check("playback advances", /t [0-9]/.test(clock), clock);
  check("wave banner markup present", await evaluate("!!document.querySelector('#wave-banner b')"));
  const hp = await evaluate("document.getElementById('m-hp').textContent");
  check("base HP updates", hp !== "—", hp);

  // Let playback run to the end at 12x and verify combat counters moved.
  await waitFor(async () => await evaluate("document.getElementById('btn-play').disabled === false"), 60000, "playback end");
  const killed = parseInt(await evaluate("document.getElementById('m-killed').textContent"), 10);
  const leaked = parseInt(await evaluate("document.getElementById('m-leaked').textContent"), 10);
  const spawned = parseInt(await evaluate("document.getElementById('m-spawned').textContent"), 10);
  check("playback resolves combat", spawned > 0 && (killed + leaked + 0) > 0,
    "spawned " + spawned + ", killed " + killed + ", leaked " + leaked);
  const endText = await evaluate("document.getElementById('m-end').textContent");
  check("playback reports end reason", ["completed", "base_destroyed", "timeout"].includes(endText), endText);
  await evaluate("document.getElementById('btn-stop').click(); true");

  // Parameter sweep: 2 presets x 1 seed x tiny budget.
  await evaluate(`(() => {
    document.getElementById('sweep-budget').value = '40';
    document.getElementById('sweep-seeds').value = '1';
    document.getElementById('btn-sweep').click();
    return true;
  })()`);
  await waitFor(async () => evaluate("document.querySelectorAll('#sweep-results tbody tr').length >= 3"), 60000, "sweep");
  const sweepRows = await evaluate("document.querySelectorAll('#sweep-results tbody tr').length");
  check("sweep results table", sweepRows >= 3, sweepRows + " rows");
  check("sweep has hypervolume column", (await evaluate("document.getElementById('sweep-results').textContent")).includes("HV"));

  check("no runtime errors", errors.length === 0, errors.slice(0, 3).join(" | ") || "clean");
} catch (err) {
  failures += 1;
  console.log("FAIL " + err.message);
  if (errors.length) console.log("  console: " + errors.slice(0, 3).join(" | "));
} finally {
  try { if (ws) ws.close(); } catch (e) { /* ignore */ }
  browser.kill();
  await sleep(300);
  try { rmSync(profile, { recursive: true, force: true }); } catch (e) { /* ignore */ }
}

console.log("\n" + (failures === 0 ? "ALL BROWSER E2E CHECKS PASSED" : failures + " FAILURE(S)"));
process.exit(failures === 0 ? 0 : 1);
