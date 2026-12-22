import { describe, it, before, after } from "node:test";
import assert from "node:assert";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { runCycle, runLoop, configFromEnv, type RunCycleResult, type RunDeps } from "./run.ts";
import { createStore, addUpgrade, type Store } from "./store/db.ts";

interface Harness {
  store: Store;
  deps: RunDeps;
  dbPath: string;
  logFile: string;
  repoDir: string;
  calls: {
    clone: string[];
    manifest: string[];
    latest: string[];
    osv: string[];
    test: string[];
    fixer: string[];
    buildReport: string[];
    postDiscord: string[];
  };
}

function makeHarness(opts: {
  testPass?: (name: string) => boolean;
  cves?: string[];
  failGetLatestFor?: string[];
  crashPostDiscord?: boolean;
} = {}): Harness {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "m0lt-run-"));
  const dbPath = path.join(dir, "test.db");
  const logFile = path.join(dir, "m0lt.log");
  const repoDir = path.join(dir, "repo");
  fs.mkdirSync(repoDir, { recursive: true });
  fs.writeFileSync(path.join(repoDir, "package.json"), JSON.stringify({ name: "fixture" }));

  const store = createStore(dbPath);
  const calls = {
    clone: [] as string[],
    manifest: [] as string[],
    latest: [] as string[],
    osv: [] as string[],
    test: [] as string[],
    fixer: [] as string[],
    buildReport: [] as string[],
    postDiscord: [] as string[],
  };

  const env = {
    M0LT_REPO_URL: "https://github.com/example/app",
    M0LT_DB_PATH: dbPath,
    M0LT_LOG_FILE: logFile,
  };
  const config = configFromEnv(env);

  const deps: RunDeps = {
    store,
    env,
    config,
    discordWebhookUrl: "https://discord.com/api/webhooks/test",
    cloneTargetRepoImpl: async (url: string, runId: string) => {
      calls.clone.push(`${url}:${runId}`);
      return { repoDir, reused: false };
    },
    readManifestImpl: async (dir: string) => {
      calls.manifest.push(dir);
      return {
        name: "fixture",
        dependencies: { express: "^4.18.0", lodash: "^4.17.0" },
        devDependencies: {},
      };
    },
    getLatestStableImpl: async (name: string) => {
      calls.latest.push(name);
      if (opts.failGetLatestFor?.includes(name)) {
        throw new Error(`registry down for ${name}`);
      }
      return name === "express" ? "4.21.2" : "4.17.21";
    },
    queryOsvImpl: async (name: string, version: string) => {
      calls.osv.push(`${name}@${version}`);
      return (opts.cves ?? []).includes(name)
        ? [{ id: "CVE-2024-1234", summary: "test vuln", severity: "HIGH", fixedIn: null }]
        : [];
    },
    testUpgradeImpl: async (dir: string, runId: string, name: string, toVersion: string) => {
      calls.test.push(`${name}@${toVersion}`);
      const pass = opts.testPass ? opts.testPass(name) : true;
      return {
        passed: pass,
        exitCode: pass ? 0 : 1,
        durationMs: 10,
        outputTail: pass ? "ok" : "1 failing",
        lockfile: false,
      };
    },
    runFixerImpl: async (o: { store: Store; runId: string; name: string }) => {
      calls.fixer.push(o.name);
      o.store.setVerdict(o.runId, o.name, "FIXED", {
        fix_branch: `m0lt/fix-${o.name}`,
        sonar_gate: "PASSED",
      });
      return { fixed: true, verdict: "FIXED", attempts: 1 };
    },
    buildReportImpl: async (dbPath: string, runId: string) => {
      calls.buildReport.push(runId);
      return {
        runId,
        project: "example/app",
        startedAt: new Date().toISOString(),
        finishedAt: new Date().toISOString(),
        hoursUnattended: 0.1,
        restartsSurvived: 0,
        headline: "test headline",
        totals: { dependencies: 2, outdated: 2, safe: 0, fixed: 0, review: 0, breaks: 0, urgent: 0 },
        oldest: null,
        upgrades: [],
        agents: [],
      };
    },
    postDiscordImpl: async (report: { headline: string }, webhookUrl: string) => {
      calls.postDiscord.push(report.headline);
      if (opts.crashPostDiscord) {
        throw new Error("discord exploded");
      }
    },
  };

  return { store, deps, dbPath, logFile, repoDir, calls };
}

function cleanup(h: Harness): void {
  h.store.close();
  fs.rmSync(path.dirname(h.dbPath), { recursive: true, force: true });
}

describe("runCycle", () => {
  it("full cycle reaches finishRun", async () => {
    const h = makeHarness();
    const result = await runCycle(h.deps);

    assert.strictEqual(result.resumed, false);
    assert.strictEqual(result.finished, true);
    assert.deepStrictEqual(result.completed.sort(), [
      "herald",
      "scout",
      "sentry:express",
      "sentry:lodash",
      "test:express",
      "test:lodash",
    ]);
    assert.deepStrictEqual(result.skipped, []);
    assert.deepStrictEqual(result.failed, []);

    const upgrades = h.store.listUpgrades(result.runId);
    assert.strictEqual(upgrades.length, 2);
    const express = upgrades.find(u => u.name === "express");
    const lodash = upgrades.find(u => u.name === "lodash");
    assert.ok(express);
    assert.strictEqual(express.verdict, "SAFE");
    assert.strictEqual(express.from_version, "4.18.0");
    assert.strictEqual(express.to_version, "4.21.2");
    assert.ok(lodash);
    assert.strictEqual(lodash.verdict, "SAFE");

    // finishRun was reached: no active run remains
    assert.strictEqual(h.store.getActiveRun(), null);

    // each step logged with ISO timestamp to the log file
    const logText = fs.readFileSync(h.logFile, "utf-8");
    const lines = logText.trim().split("\n");
    assert.ok(lines.length >= 7);
    for (const line of lines) {
      assert.match(line, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z /);
    }
    assert.ok(logText.includes("scout"));
    assert.ok(logText.includes("sentry:express"));
    assert.ok(logText.includes("herald"));

    // and to store.addLog
    const logs = h.store.getLog(result.runId, 0);
    assert.ok(logs.some(l => l.agent === "scout" && l.event === "completed"));
    assert.ok(logs.some(l => l.agent === "herald" && l.event === "completed"));
    assert.ok(logs.every(l => !isNaN(Date.parse(l.at))));

    cleanup(h);
  });

  it("URGENT stays URGENT when tests pass; tester marks others SAFE", async () => {
    const h = makeHarness({ cves: ["express"] });
    const result = await runCycle(h.deps);

    assert.strictEqual(result.finished, true);
    const upgrades = h.store.listUpgrades(result.runId);
    const express = upgrades.find(u => u.name === "express");
    const lodash = upgrades.find(u => u.name === "lodash");
    assert.ok(express);
    assert.strictEqual(express.verdict, "URGENT"); // CVE found, tests pass -> stays URGENT
    assert.ok(lodash);
    assert.strictEqual(lodash.verdict, "SAFE");
    cleanup(h);
  });

  it("failed tests go to the fixer", async () => {
    const h = makeHarness({ testPass: (name) => name !== "lodash" });
    const result = await runCycle(h.deps);

    assert.strictEqual(result.finished, true);
    assert.ok(result.completed.includes("fix:lodash"));
    assert.deepStrictEqual(h.calls.fixer, ["lodash"]);

    const upgrades = h.store.listUpgrades(result.runId);
    const lodash = upgrades.find(u => u.name === "lodash");
    assert.ok(lodash);
    assert.strictEqual(lodash.verdict, "FIXED");
    cleanup(h);
  });

  it("restart after a simulated crash resumes and skips done steps", async () => {
    const h = makeHarness();
    // Simulate a crash: the run got through scout and one sentry step, then died.
    const run = h.store.startRun("example/app");
    h.store.markDone(run.id, "scout", JSON.stringify({ repoDir: h.repoDir }));
    addUpgrade(h.store, run.id, "express", "4.18.0", "4.21.2");
    addUpgrade(h.store, run.id, "lodash", "4.17.0", "4.17.21");
    h.store.markDone(run.id, "sentry:express", JSON.stringify({ checked: "4.18.0", vulnerabilities: 0 }));

    const result = await runCycle(h.deps);

    assert.strictEqual(result.resumed, true);
    assert.strictEqual(result.runId, run.id);
    assert.strictEqual(result.finished, true);

    // done steps skipped: scout never re-ran, sentry:express never re-queried
    assert.deepStrictEqual(result.skipped.sort(), ["scout", "sentry:express"]);
    assert.deepStrictEqual(h.calls.clone, []);
    assert.deepStrictEqual(h.calls.manifest, []);
    assert.deepStrictEqual(h.calls.latest, []);
    assert.ok(!h.calls.osv.some(c => c.startsWith("express@")));

    // remaining steps ran
    assert.ok(result.completed.includes("sentry:lodash"));
    assert.ok(result.completed.includes("test:express"));
    assert.ok(result.completed.includes("test:lodash"));
    assert.ok(result.completed.includes("herald"));

    // resume was logged
    const logs = h.store.getLog(run.id, 0);
    assert.ok(logs.some(l => l.event === "run.resumed"));
    assert.strictEqual(h.store.getActiveRun(), null);
    cleanup(h);
  });

  it("a thrown step is retried on the next cycle and then finishes", async () => {
    const h = makeHarness({ crashPostDiscord: true });
    const first = await runCycle(h.deps);

    // herald threw -> not marked done -> run stays active for retry
    assert.strictEqual(first.finished, false);
    assert.deepStrictEqual(first.failed, ["herald"]);
    assert.ok(h.store.getActiveRun());

    // simulate the crash being fixed and the process restarting
    h.deps.postDiscordImpl = async () => {
      h.calls.postDiscord.push("retried");
    };
    const second = await runCycle(h.deps);

    assert.strictEqual(second.resumed, true);
    assert.strictEqual(second.runId, first.runId);
    assert.strictEqual(second.finished, true);
    assert.deepStrictEqual(second.failed, []);
    assert.ok(second.skipped.includes("scout"));
    assert.ok(second.completed.includes("herald"));
    assert.strictEqual(h.store.getActiveRun(), null);
    cleanup(h);
  });

  it("one failing dependency does not stop the others", async () => {
    const h = makeHarness({ failGetLatestFor: ["express"] });
    const result = await runCycle(h.deps);

    // express's registry lookup failed but lodash still got through scout
    assert.ok(result.completed.includes("scout"));
    const upgrades = h.store.listUpgrades(result.runId);
    assert.ok(upgrades.some(u => u.name === "lodash"));
    assert.ok(!upgrades.some(u => u.name === "express"));

    // sentry/tester ran for lodash even though express failed in scout
    assert.ok(result.completed.includes("sentry:lodash"));
    assert.ok(result.completed.includes("test:lodash"));
    assert.strictEqual(result.finished, true);
    cleanup(h);
  });

  it("one throwing upgrade step does not stop the others", async () => {
    const h = makeHarness();
    // express's sentry query throws, lodash's works
    h.deps.queryOsvImpl = async (name: string, version: string) => {
      h.calls.osv.push(`${name}@${version}`);
      if (name === "express") throw new Error("osv down");
      return [];
    };
    const result = await runCycle(h.deps);

    assert.deepStrictEqual(result.failed, ["sentry:express"]);
    // lodash unaffected
    assert.ok(result.completed.includes("sentry:lodash"));
    assert.ok(result.completed.includes("test:express"));
    assert.ok(result.completed.includes("test:lodash"));
    // run stays active so the next cycle retries sentry:express
    assert.strictEqual(result.finished, false);
    assert.ok(h.store.getActiveRun());
    assert.strictEqual(h.store.isDone(result.runId, "sentry:express"), false);
    cleanup(h);
  });
});

describe("loop mode", () => {
  it("writes heartbeat lines to the log while idle", async () => {
    const h = makeHarness();

    // Fake timers: use a mock sleep that resolves immediately so the wait loop
    // runs fast, and short intervals so heartbeats fire several times.
    let stopRequested = false;
    const sleepImpl = async (_ms: number) => {
      await new Promise((r) => setTimeout(r, 1));
    };

    const intervalMs = 30;
    const heartbeatMs = 10;

    // Run one cycle to populate the log file, then stop.
    await runCycle(h.deps);
    const before = fs.readFileSync(h.logFile, "utf-8").split("\n").length;

    // Simulate the idle wait with heartbeats (exported behavior tested via runLoop is
    // exercised here by driving waitWithHeartbeat through a single loop iteration).
    const { waitWithHeartbeat } = await import("./run.ts") as any;
    const nextCycleAt = new Date(Date.now() + intervalMs);
    await waitWithHeartbeat(h.logFile, intervalMs, heartbeatMs, nextCycleAt, () => stopRequested, sleepImpl);

    const after = fs.readFileSync(h.logFile, "utf-8");
    const heartbeatLines = after.split("\n").filter((l) => l.includes("heartbeat"));

    assert.ok(heartbeatLines.length >= 1, "expected at least one heartbeat line");
    for (const line of heartbeatLines) {
      assert.match(line, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z /);
      assert.ok(line.includes("idle"));
      assert.ok(line.includes("next cycle at"));
    }

    cleanup(h);
  });

  it("herald posts when no previous finished run exists", async () => {
    const h = makeHarness();
    const result = await runCycle(h.deps);
    assert.strictEqual(result.finished, true);
    assert.strictEqual(h.calls.postDiscord.length, 1, "first run should post");
    cleanup(h);
  });

  it("herald is skipped when verdict counts are unchanged from the previous finished run", async () => {
    const h = makeHarness();

    // First cycle: runs and finishes, posts the report.
    const first = await runCycle(h.deps);
    assert.strictEqual(first.finished, true);
    assert.strictEqual(h.calls.postDiscord.length, 1);

    // Second cycle against the same DB: same dependencies, same verdicts -> skip.
    const second = await runCycle(h.deps);
    assert.strictEqual(second.finished, true);
    assert.strictEqual(second.runId !== first.runId, true, "a new run should have started");
    assert.strictEqual(h.calls.postDiscord.length, 1, "postDiscord must not run again when counts match");

    // The herald step itself still completed (marked done) even though posting was skipped.
    assert.ok(second.completed.includes("herald"));
    assert.strictEqual(h.store.isDone(second.runId, "herald"), true);

    const logs = h.store.getLog(second.runId, 0);
    assert.ok(logs.some((l) => l.agent === "herald" && l.event === "skipped" && (l.detail ?? "").includes("unchanged")));

    cleanup(h);
  });

  it("herald posts when verdict counts differ from the previous finished run", async () => {
    const h = makeHarness();

    // First cycle with a CVE-free run.
    await runCycle(h.deps);
    assert.strictEqual(h.calls.postDiscord.length, 1);

    // Second cycle where express now has a CVE: counts differ -> post again.
    (h.deps as any).queryOsvImpl = async (name: string, version: string) => {
      h.calls.osv.push(`${name}@${version}`);
      if (name === "express") {
        return [{ id: "CVE-2024-1234", summary: "test vuln", severity: "HIGH", fixedIn: null }];
      }
      return [];
    };

    const second = await runCycle(h.deps);
    assert.strictEqual(second.finished, true);
    assert.strictEqual(h.calls.postDiscord.length, 2, "counts changed, must post");

    cleanup(h);
  });

  it("stops cleanly on signal: current cycle finishes, stopping is logged", async () => {
    const h = makeHarness();

    // Fake timers: sleepImpl resolves immediately; the stop flag flips after
    // the first cycle so the loop exits like a SIGTERM/SIGINT would cause.
    let stopRequested = false;
    const sleepImpl = async (_ms: number) => {
      await new Promise((r) => setTimeout(r, 1));
    };

    // Spy on the signal handlers registered by runLoop.
    const handlers: Record<string, () => void> = {};
    const originalOn = process.on.bind(process);
    (process as any).on = ((event: string, handler: (...args: any[]) => void) => {
      handlers[event] = handler;
      return originalOn(event, handler);
    });

    try {
      const loopPromise = runLoop({
        ...h.deps,
        sleepImpl,
        loopIntervalMs: 20,
        heartbeatMs: 10,
      });

      // Give the loop a moment to register handlers and run one cycle.
      await new Promise((r) => setTimeout(r, 50));

      // Simulate SIGTERM.
      assert.ok(typeof handlers["SIGTERM"] === "function", "SIGTERM handler registered");
      assert.ok(typeof handlers["SIGINT"] === "function", "SIGINT handler registered");
      handlers["SIGTERM"]();
      stopRequested = true;

      await loopPromise;
    } finally {
      (process as any).on = originalOn;
    }

    const logText = fs.readFileSync(h.logFile, "utf-8");
    assert.ok(logText.includes("stopping"), "expected a stopping line in the log file");

    // The run that was in flight must have been finished (not left active).
    assert.strictEqual(h.store.getActiveRun(), null);

    cleanup(h);
  });
});
