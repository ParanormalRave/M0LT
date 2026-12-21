import { describe, it, before, after } from "node:test";
import assert from "node:assert";
import http from "http";
import { app } from "./server.ts";

let server: http.Server;
let baseUrl: string;

before(() => {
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

describe("Mock API routes", () => {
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
});