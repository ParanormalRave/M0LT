import { describe, it, before, after } from "node:test";
import assert from "node:assert";
import http from "http";
import fs from "fs";
import os from "os";
import path from "path";
import { createStore, addUpgrade } from "../store/db.ts";
import { app } from "./server.ts";

let server: http.Server;
let baseUrl: string;

const RUN_ID = "run_2026-12-19_0100";
const PROJECT = "ParanormalRave/sample-node-app";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "m0lt-api-"));
const seededDbPath = path.join(tmpDir, "seeded.db");
const emptyDbPath = path.join(tmpDir, "empty.db");

function useDb(dbFilePath: string): void {
  process.env.M0LT_DB_PATH = dbFilePath;
}

function seedRun(): void {
  const store = createStore(seededDbPath);
  try {
    store._db
      .prepare(
        `INSERT INTO runs (id, project, status, started_at, finished_at, restarts)
         VALUES (?, ?, 'finished', ?, ?, 1)`
      )
      .run(RUN_ID, PROJECT, "2026-12-19T01:00:00+01:00", "2026-12-19T07:12:00+01:00");

    // Scout records the manifest's oldest dependency in its step detail.
    store.markDone(
      RUN_ID,
      "scout",
      JSON.stringify({
        repoDir: "/tmp/work/repo",
        oldest: { name: "moment", version: "2.24.0", ageDays: 2190 },
      })
    );

    // axios: URGENT with CVE info
    addUpgrade(store, RUN_ID, "axios", "1.6.0", "1.7.9");
    store.setVerdict(RUN_ID, "axios", "URGENT", {
      detail: JSON.stringify({
        cve: { id: "CVE-2024-39338", severity: "HIGH", fixedIn: "1.7.9" },
        testsPassed: 42,
        testsTotal: 42,
        changelog: "https://github.com/axios/axios/releases/tag/v1.7.9",
        reason: "Known vulnerability in the installed version; upgrade passes all tests.",
      }),
    });

    // express: FIXED with fix info
    addUpgrade(store, RUN_ID, "express", "4.19.2", "4.21.2");
    store.recordFixAttempt(RUN_ID, "express");
    store.setVerdict(RUN_ID, "express", "FIXED", {
      fix_branch: "m0lt/fix-express-4.21.2",
      sonar_gate: "PASSED",
      detail: JSON.stringify({
        fix: { by: "tirion", linesAdded: 12, linesRemoved: 8 },
        changelog: "https://github.com/expressjs/express/releases/tag/4.21.2",
        reason: "2 tests failed after the upgrade; Tirion fixed them on attempt 1 and the quality gate passed.",
      }),
    });

    // dotenv: SAFE
    addUpgrade(store, RUN_ID, "dotenv", "16.4.5", "16.4.7");
    store.setVerdict(RUN_ID, "dotenv", "SAFE", {
      detail: JSON.stringify({
        changelog: "https://github.com/motdotlab/dotenv/releases/tag/v16.4.7",
        reason: "Patch release; all tests pass.",
      }),
    });

    // zod: REVIEW
    addUpgrade(store, RUN_ID, "zod", "3.22.4", "3.24.1");
    store.setVerdict(RUN_ID, "zod", "REVIEW", {
      detail: JSON.stringify({
        changelog: "https://github.com/colinhacks/zod/releases/tag/v3.24.1",
        reason: "Tests pass, but the changelog mentions behaviour changes in error messages. A human should look.",
      }),
    });

    // mongoose: BREAKS with 2 fix attempts
    addUpgrade(store, RUN_ID, "mongoose", "7.6.3", "8.9.0");
    store.recordFixAttempt(RUN_ID, "mongoose");
    store.recordFixAttempt(RUN_ID, "mongoose");
    store.setVerdict(RUN_ID, "mongoose", "BREAKS", {
      detail: JSON.stringify({
        fix: { by: "tirion", linesAdded: 0, linesRemoved: 0 },
        changelog: "https://github.com/Automattic/mongoose/releases/tag/8.9.0",
        reason: "Major version: 9 tests fail. Tirion tried twice and could not fix it safely.",
      }),
    });

    // 10 log entries across the 5 agents (Scout 2, Sentry 2, Tester 3, Fixer 2, Herald 1)
    const logEntries: Array<[string, string, string, string | null]> = [
      ["2026-12-19T01:00:05+01:00", "Scout", "started", "scout_start", "Scanning manifest"],
      ["2026-12-19T01:00:10+01:00", "Scout", "completed", "scout_done", "Found 5 outdated packages"],
      ["2026-12-19T01:00:15+01:00", "Sentry", "started", "sentry_start", "Checking OSV for vulnerabilities"],
      ["2026-12-19T01:00:30+01:00", "Sentry", "completed", "sentry_done", "Found 1 CVE in axios"],
      ["2026-12-19T01:01:00+01:00", "Tester", "started", "tester_start", "Testing axios upgrade"],
      ["2026-12-19T01:05:00+01:00", "Tester", "completed", "tester_done", "axios upgrade passed"],
      ["2026-12-19T01:06:00+01:00", "Tester", "failed", "tester_failed", "mongoose upgrade broke 9 tests"],
      ["2026-12-19T01:11:00+01:00", "Fixer", "started", "fixer_start", "Tirion fixing mongoose"],
      ["2026-12-19T01:15:00+01:00", "Fixer", "completed", "fixer_done", "Mongoose fix did not pass the gate"],
      ["2026-12-19T01:16:00+01:00", "Herald", "completed", "herald_done", "Morning Report posted"],
    ];
    for (const [at, agent, event, key, detail] of logEntries) {
      store.addLog(RUN_ID, at, agent, event, key, detail);
    }
  } finally {
    store.close();
  }
}

before(() => {
  seedRun();
  useDb(seededDbPath);
  return new Promise<void>((resolve) => {
    server = app.listen(0, () => {
      const port = (server.address() as any).port;
      baseUrl = `http://localhost:${port}`;
      console.log(`Test server started on ${baseUrl}`);
      resolve();
    });
  });
});

after(() => {
  return new Promise<void>((resolve) => {
    server.close(() => {
      console.log("Test server stopped");
      fs.rmSync(tmpDir, { recursive: true, force: true });
      resolve();
    });
  });
});

async function fetchJson(path: string) {
  return new Promise<any>((resolve, reject) => {
    http.get(`${baseUrl}${path}`, (res) => {
      let data = "";
      res.on("data", (chunk) => (data += chunk));
      res.on("end", () => {
        try {
          resolve({ status: res.statusCode, body: JSON.parse(data) });
        } catch {
          resolve({ status: res.statusCode, body: data });
        }
      });
    }).on("error", reject);
  });
}

describe("API routes", () => {
  it("GET /health returns 200", async () => {
    const { status, body } = await fetchJson("/health");
    assert.strictEqual(status, 200);
    assert.deepStrictEqual(body, { ok: true });
  });

  it("GET /api/runs returns 200 with array", async () => {
    const { status, body } = await fetchJson("/api/runs");
    assert.strictEqual(status, 200);
    assert.ok(Array.isArray(body));
    assert.strictEqual(body.length, 1);
  });

  it("GET /api/runs/latest returns 200", async () => {
    const { status, body } = await fetchJson("/api/runs/latest");
    assert.strictEqual(status, 200);
    assert.ok(body.runId);
  });

  it("GET /api/runs/:runId returns 200 for valid runId", async () => {
    const { status, body } = await fetchJson("/api/runs/run_2026-12-19_0100");
    assert.strictEqual(status, 200);
    assert.strictEqual(body.runId, "run_2026-12-19_0100");
  });

  it("GET /api/runs/:runId returns 404 for unknown runId", async () => {
    const { status, body } = await fetchJson("/api/runs/unknown");
    assert.strictEqual(status, 404);
    assert.deepStrictEqual(body, { error: "run not found" });
  });

  it("GET /api/runs/:runId/upgrades returns 200", async () => {
    const { status, body } = await fetchJson("/api/runs/run_2026-12-19_0100/upgrades");
    assert.strictEqual(status, 200);
    assert.ok(Array.isArray(body));
    assert.strictEqual(body.length, 5);
    // Check new fields
    const axios = body.find((u: any) => u.name === "axios");
    assert.ok(axios);
    assert.deepStrictEqual(axios.cve, { id: "CVE-2024-39338", severity: "HIGH", fixedIn: "1.7.9" });
    assert.strictEqual(axios.fixAttempts, 0);
    assert.strictEqual(axios.testsPassed, 42);
    assert.strictEqual(axios.testsTotal, 42);

    const express = body.find((u: any) => u.name === "express");
    assert.ok(express);
    assert.strictEqual(express.fixAttempts, 1);
    assert.deepStrictEqual(express.fix, {
      by: "tirion",
      branch: "m0lt/fix-express-4.21.2",
      sonarGate: "PASSED",
      linesAdded: 12,
      linesRemoved: 8,
      compareUrl: "https://github.com/ParanormalRave/sample-node-app/compare/main...m0lt/fix-express-4.21.2"
    });
  });

  it("GET /api/runs/:runId/log returns 200", async () => {
    const { status, body } = await fetchJson("/api/runs/run_2026-12-19_0100/log");
    assert.strictEqual(status, 200);
    assert.ok(Array.isArray(body));
    assert.strictEqual(body.length, 10);
  });

  it("GET /api/runs/:runId/log?after=5 returns filtered logs", async () => {
    const { status, body } = await fetchJson("/api/runs/run_2026-12-19_0100/log?after=5");
    assert.strictEqual(status, 200);
    assert.ok(Array.isArray(body));
    assert.ok(body.every((log: any) => log.id > 5));
  });

  it("GET /api/reports/latest returns 200 with full report", async () => {
    const { status, body } = await fetchJson("/api/reports/latest");
    assert.strictEqual(status, 200);
    assert.ok(body.runId);
    assert.ok(body.upgrades);
    // Check new fields in report
    assert.ok(body.agents);
    assert.strictEqual(body.agents.length, 5);
    body.agents.forEach((agent: any) => {
      assert.ok(agent.name);
      assert.ok(agent.role);
      assert.ok(typeof agent.steps === "number");
      assert.ok(typeof agent.ms === "number");
    });
    assert.ok(body.oldest);
    assert.strictEqual(body.oldest.name, "moment");
    assert.strictEqual(body.oldest.version, "2.24.0");
    assert.strictEqual(body.oldest.ageDays, 2190);
  });

  it("GET /api/reports/:runId returns 200 for valid runId", async () => {
    const { status, body } = await fetchJson("/api/reports/run_2026-12-19_0100");
    assert.strictEqual(status, 200);
    assert.strictEqual(body.runId, "run_2026-12-19_0100");
  });

  it("GET /api/reports/:runId returns 404 for unknown runId", async () => {
    const { status, body } = await fetchJson("/api/reports/unknown");
    assert.strictEqual(status, 404);
    assert.deepStrictEqual(body, { error: "run not found" });
  });

  it("report contains all 5 verdicts: SAFE, FIXED, REVIEW, BREAKS, URGENT", async () => {
    const { status, body } = await fetchJson("/api/reports/latest");
    assert.strictEqual(status, 200);
    const verdicts = body.upgrades.map((u: any) => u.verdict);
    assert.ok(verdicts.includes("SAFE"));
    assert.ok(verdicts.includes("FIXED"));
    assert.ok(verdicts.includes("REVIEW"));
    assert.ok(verdicts.includes("BREAKS"));
    assert.ok(verdicts.includes("URGENT"));
  });

  it("upgrade cve is object with id, severity, fixedIn or null", async () => {
    const { status, body } = await fetchJson("/api/reports/latest");
    assert.strictEqual(status, 200);
    const axios = body.upgrades.find((u: any) => u.name === "axios");
    assert.ok(axios);
    assert.ok(axios.cve && typeof axios.cve === "object");
    assert.strictEqual(axios.cve.id, "CVE-2024-39338");
    assert.strictEqual(axios.cve.severity, "HIGH");
    assert.strictEqual(axios.cve.fixedIn, "1.7.9");

    const safe = body.upgrades.find((u: any) => u.name === "dotenv");
    assert.ok(safe);
    assert.strictEqual(safe.cve, null);
  });

  it("upgrade fix has linesAdded, linesRemoved, compareUrl or null", async () => {
    const { status, body } = await fetchJson("/api/reports/latest");
    assert.strictEqual(status, 200);
    const express = body.upgrades.find((u: any) => u.name === "express");
    assert.ok(express);
    assert.ok(express.fix);
    assert.strictEqual(express.fix.linesAdded, 12);
    assert.strictEqual(express.fix.linesRemoved, 8);
    assert.ok(express.fix.compareUrl?.startsWith("https://github.com/"));

    const breaks = body.upgrades.find((u: any) => u.name === "mongoose");
    assert.ok(breaks);
    assert.ok(breaks.fix);
    assert.strictEqual(breaks.fix.branch, null);
    assert.strictEqual(breaks.fix.sonarGate, null);
    assert.strictEqual(breaks.fix.linesAdded, 0);
    assert.strictEqual(breaks.fix.linesRemoved, 0);
    assert.strictEqual(breaks.fix.compareUrl, null);
  });

  it("sonarGate is uppercase PASSED, FAILED or null", async () => {
    const { status, body } = await fetchJson("/api/reports/latest");
    assert.strictEqual(status, 200);
    const express = body.upgrades.find((u: any) => u.name === "express");
    assert.strictEqual(express.fix.sonarGate, "PASSED");

    const breaks = body.upgrades.find((u: any) => u.name === "mongoose");
    assert.strictEqual(breaks.fix.sonarGate, null);
  });

  it("empty database → /api/runs is [] and latest routes return 404", async () => {
    useDb(emptyDbPath);
    try {
      const runs = await fetchJson("/api/runs");
      assert.strictEqual(runs.status, 200);
      assert.deepStrictEqual(runs.body, []);

      const latestRun = await fetchJson("/api/runs/latest");
      assert.strictEqual(latestRun.status, 404);
      assert.deepStrictEqual(latestRun.body, { error: "no runs found" });

      const latestReport = await fetchJson("/api/reports/latest");
      assert.strictEqual(latestReport.status, 404);
      assert.deepStrictEqual(latestReport.body, { error: "no runs found" });
    } finally {
      useDb(seededDbPath);
    }
  });

  it("unknown runId → 404 on every run-scoped route", async () => {
    const upgrades = await fetchJson("/api/runs/does-not-exist/upgrades");
    assert.strictEqual(upgrades.status, 404);
    assert.deepStrictEqual(upgrades.body, { error: "run not found" });

    const log = await fetchJson("/api/runs/does-not-exist/log");
    assert.strictEqual(log.status, 404);
    assert.deepStrictEqual(log.body, { error: "run not found" });

    const report = await fetchJson("/api/reports/does-not-exist");
    assert.strictEqual(report.status, 404);
    assert.deepStrictEqual(report.body, { error: "run not found" });
  });
});
