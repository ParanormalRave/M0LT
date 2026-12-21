import { describe, it, before, after } from "node:test";
import assert from "node:assert";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { createStore, addUpgrade } from "./db.ts";

let dbPath: string;
let store: ReturnType<typeof createStore>;

before(() => {
  const __filename = fileURLToPath(import.meta.url);
  const __dirname = path.dirname(__filename);
  dbPath = path.join(__dirname, `test-${Date.now()}.db`);
  store = createStore(dbPath);
});

after(() => {
  store.close();
  if (fs.existsSync(dbPath)) {
    fs.unlinkSync(dbPath);
  }
});

describe("Store - Rule 1: One run at a time", () => {
  it("startRun creates a new run", () => {
    const run = store.startRun("test-project");
    assert.ok(run.id.startsWith("run_"));
    assert.strictEqual(run.project, "test-project");
    assert.strictEqual(run.status, "running");
    assert.strictEqual(run.restarts, 0);
    assert.ok(run.started_at);
    assert.strictEqual(run.finished_at, null);
  });

  it("getActiveRun returns the running run", () => {
    const run = store.getActiveRun();
    assert.ok(run);
    assert.strictEqual(run?.status, "running");
  });

  it("startRun throws if a run is already running", () => {
    assert.throws(() => store.startRun("another-project"), /already running/);
  });
});

describe("Store - Rule 2: Resume after crash", () => {
  let runId: string;

  before(() => {
    runId = store.getActiveRun()!.id;
  });

  it("resumeRun increments restarts and logs run.resumed", () => {
    const run = store.resumeRun(runId);
    assert.strictEqual(run.restarts, 1);

    const logs = store.getLog(runId, 0);
    const resumedLog = logs.find(l => l.event === "run.resumed");
    assert.ok(resumedLog);
    assert.strictEqual(resumedLog.detail, "Restart 1");
  });
});

describe("Store - Rule 3: Checkpointed steps", () => {
  let runId: string;

  before(() => {
    runId = store.getActiveRun()!.id;
  });

  it("isDone returns false for unknown step", () => {
    assert.strictEqual(store.isDone(runId, "unknown-step"), false);
  });

  it("markDone marks a step as done", () => {
    store.markDone(runId, "scout-complete", "Found 5 outdated");
    assert.strictEqual(store.isDone(runId, "scout-complete"), true);
  });

  it("markDone is idempotent - calling twice does not fail", () => {
    store.markDone(runId, "scout-complete", "Updated detail");
    assert.strictEqual(store.isDone(runId, "scout-complete"), true);
  });

  it("persists across close/reopen", () => {
    store.close();

    const store2 = createStore(dbPath);
    assert.strictEqual(store2.isDone(runId, "scout-complete"), true);

    store2.close();
    store = createStore(dbPath);
  });
});

describe("Store - Rule 4: Fixer max 2 attempts", () => {
  let runId: string;

  before(() => {
    runId = store.getActiveRun()!.id;
    addUpgrade(store, runId, "express", "4.19.2", "4.21.2");
  });

  it("recordFixAttempt increments fix_attempts", () => {
    const attempts = store.recordFixAttempt(runId, "express");
    assert.strictEqual(attempts, 1);
  });

  it("recordFixAttempt allows second attempt", () => {
    const attempts = store.recordFixAttempt(runId, "express");
    assert.strictEqual(attempts, 2);
  });

  it("recordFixAttempt throws on third attempt", () => {
    assert.throws(() => store.recordFixAttempt(runId, "express"), /exceeded/);
  });
});

describe("Store - Rule 5: FIXED verdict requirements", () => {
  let runId: string;

  before(() => {
    runId = store.getActiveRun()!.id;
    addUpgrade(store, runId, "axios", "1.6.0", "1.7.9");
    addUpgrade(store, runId, "zod", "3.22.4", "3.24.1");
  });

  it("setVerdict with FIXED requires fix_branch starting with m0lt/fix-", () => {
    assert.throws(
      () => store.setVerdict(runId, "axios", "FIXED", { fix_branch: "other/fix", sonar_gate: "PASSED" }),
      /fix_branch starting with 'm0lt\/fix-'/
    );
  });

  it("setVerdict with FIXED requires sonar_gate = PASSED", () => {
    assert.throws(
      () => store.setVerdict(runId, "axios", "FIXED", { fix_branch: "m0lt/fix-axios", sonar_gate: "FAILED" }),
      /sonar_gate = 'PASSED'/
    );
  });

  it("setVerdict accepts valid FIXED", () => {
    store.setVerdict(runId, "axios", "FIXED", { fix_branch: "m0lt/fix-axios", sonar_gate: "PASSED", detail: "Fixed by Tirion" });
    const upgrades = store.listUpgrades(runId);
    const axios = upgrades.find(u => u.name === "axios");
    assert.strictEqual(axios?.verdict, "FIXED");
    assert.strictEqual(axios?.fix_branch, "m0lt/fix-axios");
    assert.strictEqual(axios?.sonar_gate, "PASSED");
  });

  it("setVerdict accepts other verdicts without extra requirements", () => {
    store.setVerdict(runId, "zod", "REVIEW", { detail: "Needs human review" });
    const upgrades = store.listUpgrades(runId);
    const zod = upgrades.find(u => u.name === "zod");
    assert.strictEqual(zod?.verdict, "REVIEW");
  });
});

describe("Store - Rule 6: URGENT first ordering", () => {
  let runId: string;

  before(() => {
    runId = store.getActiveRun()!.id;
    addUpgrade(store, runId, "safe-pkg", "1.0.0", "1.0.1");
    addUpgrade(store, runId, "urgent-pkg", "2.0.0", "2.1.0");
    addUpgrade(store, runId, "review-pkg", "3.0.0", "3.0.1");

    store.setVerdict(runId, "safe-pkg", "SAFE", {});
    store.setVerdict(runId, "urgent-pkg", "URGENT", {});
    store.setVerdict(runId, "review-pkg", "REVIEW", {});
  });

  it("listUpgrades returns URGENT first, then FIXED, BREAKS, REVIEW, SAFE", () => {
    const upgrades = store.listUpgrades(runId);
    const verdicts = upgrades.map(u => u.verdict).filter(v => v !== null);
    // Includes axios (FIXED), zod (REVIEW) from Rule 5, plus our test upgrades
    assert.deepStrictEqual(verdicts, ["URGENT", "FIXED", "REVIEW", "REVIEW", "SAFE"]);
  });
});

describe("Store - Rule 7: Log is append-only", () => {
  let runId: string;

  before(() => {
    runId = store.getActiveRun()!.id;
  });

  it("addLog appends entries", () => {
    store.addLog(runId, new Date().toISOString(), "Tester", "started", "test.start", "Testing axios");
    store.addLog(runId, new Date().toISOString(), "Tester", "completed", "test.done", "axios passed");

    const logs = store.getLog(runId, 0);
    const testLogs = logs.filter(l => l.key === "test.start" || l.key === "test.done");
    assert.strictEqual(testLogs.length, 2);
  });

  it("getLog with afterId filters correctly", () => {
    const allLogs = store.getLog(runId, 0);
    const lastId = allLogs[allLogs.length - 1].id;
    const filtered = store.getLog(runId, lastId);
    assert.strictEqual(filtered.length, 0);
  });

  it("no update or delete functions exist for log", () => {
    // This is a design check - the Store interface only exposes addLog and getLog
    assert.strictEqual(typeof store.addLog, "function");
    assert.strictEqual(typeof store.getLog, "function");
    assert.strictEqual("updateLog" in store, false);
    assert.strictEqual("deleteLog" in store, false);
  });
});

describe("Store - Rule 8: finishRun", () => {
  let runId: string;

  before(() => {
    runId = store.getActiveRun()!.id;
  });

  it("finishRun sets status to finished and finished_at", () => {
    store.finishRun(runId);

    const run = store.getActiveRun();
    assert.strictEqual(run, null); // No active run anymore

    const finishedRun = store._db.prepare("SELECT * FROM runs WHERE id = ?").get(runId) as any;
    assert.strictEqual(finishedRun.status, "finished");
    assert.ok(finishedRun.finished_at);
  });
});