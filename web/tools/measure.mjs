#!/usr/bin/env node
/**
 * measure.mjs — element-rect measurement over CDP, for strict-fidelity
 * comparisons against docs/design/reference-screens/*.html.
 *
 *   node tools/measure.mjs <url> 'div:M0LT;h1:Two upgrades;p:HONEST'
 *
 * Prints JSON: for each [selector, text] pair the DEEPEST element whose
 * textContent starts with `text`, as {x,y,w,h} rounded to whole CSS px,
 * plus the card (.m0lt-shell or x-dc > div) and its first child (the
 * progress bar) when present. Exits non-zero on failure.
 *
 * Runs its own headless Chrome (own profile in the OS temp folder, closed by
 * PID). Windows/macOS/Linux Chrome discovery copied from taste-skill
 * shoot.mjs.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn, execFileSync } from "node:child_process";

const url = process.argv[2];
/**
 * Pairs come as `sel:text;sel:text;…` (the shell mangles embedded quotes),
 * e.g. `div:M0LT;h1:Two upgrades`. A JSON array also works.
 */
const spec = process.argv[3] ?? "";
const pairs = spec.trim().startsWith("[")
  ? JSON.parse(spec)
  : spec
      .split(";")
      .map((part) => part.trim())
      .filter(Boolean)
      .map((part) => {
        const at = part.indexOf(":");
        if (at < 1) throw new Error(`bad pair: ${part}`);
        return [part.slice(0, at), part.slice(at + 1)];
      });
if (!url || !Array.isArray(pairs)) {
  console.error(`usage: measure.mjs <url> 'sel:text;sel:text;…'`);
  process.exit(1);
}

function findChrome() {
  const local = process.env.LOCALAPPDATA
    ? path.join(process.env.LOCALAPPDATA, "Google/Chrome/Application/chrome.exe")
    : null;
  const candidates = [
    process.env.CHROME_PATH,
    "C:/Program Files/Google/Chrome/Application/chrome.exe",
    "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
    local,
    "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
  ];
  const found = candidates.find((p) => p && fs.existsSync(p));
  if (!found) throw new Error("no Chrome found (set CHROME_PATH)");
  return found;
}

const profile = path.join(os.tmpdir(), "m0lt-measure-" + process.pid);
fs.mkdirSync(profile, { recursive: true });

const child = spawn(
  findChrome(),
  [
    "--headless=new",
    `--user-data-dir=${profile}`,
    "--remote-debugging-port=0",
    "--no-first-run",
    "--no-default-browser-check",
    "--disable-extensions",
    "--hide-scrollbars",
    "--mute-audio",
    "--disable-gpu",
    "--window-size=390,844",
    "about:blank",
  ],
  { stdio: "ignore", windowsHide: true },
);
const kill = () => {
  if (child.exitCode != null) return;
  try {
    execFileSync("taskkill", ["/PID", String(child.pid), "/T", "/F"], {
      stdio: "ignore",
    });
  } catch {
    try {
      child.kill();
    } catch {
      /* gone */
    }
  }
};
const guard = setTimeout(() => {
  console.error("measure: timed out");
  kill();
  process.exit(2);
}, 90000);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

try {
  const portFile = path.join(profile, "DevToolsActivePort");
  let port = null;
  for (let i = 0; i < 150 && !port; i += 1) {
    await sleep(100);
    try {
      port = parseInt(fs.readFileSync(portFile, "utf8"), 10) || null;
    } catch {
      /* not yet */
    }
  }
  if (!port) throw new Error("Chrome did not start");

  const version = await (
    await fetch(`http://127.0.0.1:${port}/json/version`)
  ).json();
  const ws = new WebSocket(version.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    ws.addEventListener("open", resolve, { once: true });
    ws.addEventListener("error", reject, { once: true });
  });

  let id = 0;
  const pending = new Map();
  ws.addEventListener("message", (event) => {
    const msg = JSON.parse(event.data);
    if (msg.id && pending.has(msg.id)) {
      pending.get(msg.id)(msg);
      pending.delete(msg.id);
    }
  });
  const send = (method, params = {}, sessionId) =>
    new Promise((resolve) => {
      id += 1;
      pending.set(id, resolve);
      ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
    });

  const { result: { targetId } } = await send("Target.createTarget", {
    url: "about:blank",
  });
  const { result: { sessionId } } = await send("Target.attachToTarget", {
    targetId,
    flatten: true,
  });
  const evalPage = async (expression) => {
    const res = await send(
      "Runtime.evaluate",
      { expression, awaitPromise: true, returnByValue: true },
      sessionId,
    );
    if (res.error) throw new Error(`${res.error.message}`);
    if (res.result?.exceptionDetails) {
      throw new Error(res.result.exceptionDetails.text ?? "evaluate failed");
    }
    return res.result?.result?.value;
  };

  await send("Page.enable", {}, sessionId);
  await send("Runtime.enable", {}, sessionId);
  await send(
    "Emulation.setDeviceMetricsOverride",
    { width: 390, height: 844, deviceScaleFactor: 1, mobile: false },
    sessionId,
  );

  const loaded = new Promise((resolve) => {
    const onMessage = (event) => {
      const msg = JSON.parse(event.data);
      if (msg.method === "Page.loadEventFired") {
        ws.removeEventListener("message", onMessage);
        resolve();
      }
    };
    ws.addEventListener("message", onMessage);
  });
  await send("Page.navigate", { url }, sessionId);
  await Promise.race([loaded, sleep(20000)]);
  await evalPage(
    `new Promise(r => { const t = performance.now(); (function w(){ if (document.documentElement.dataset.ready || performance.now()-t > 7000) r(1); else setTimeout(w, 50); })(); })`,
  );
  await evalPage(
    `document.fonts ? document.fonts.ready.then(() => 1) : 1`,
  );
  await sleep(600);

  const result = await evalPage(`(() => {
    const rect = (el) => {
      if (!el) return null;
      const b = el.getBoundingClientRect();
      return { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height) };
    };
    const deepest = (sel, text) => {
      const all = [...document.querySelectorAll(sel)].filter((e) =>
        e.textContent.trim().startsWith(text),
      );
      return all[all.length - 1] || null;
    };
    const out = { url: location.href };
    const card = document.querySelector(".m0lt-shell") || document.querySelector("x-dc > div");
    out.card = rect(card);
    out.bar = rect(card && card.firstElementChild);
    for (const [sel, text] of ${JSON.stringify(pairs)}) {
      out[sel + "|" + text] = rect(deepest(sel, text));
    }
    return out;
  })()`);

  console.log(JSON.stringify(result, null, 1));
  try {
    await Promise.race([send("Browser.close"), sleep(2000)]);
  } catch {
    /* closing */
  }
} catch (e) {
  console.error("measure:", e.message);
  process.exitCode = 1;
} finally {
  clearTimeout(guard);
  await sleep(300);
  kill();
}
