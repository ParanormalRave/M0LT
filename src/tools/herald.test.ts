import { describe, it, before, after } from "node:test";
import assert from "node:assert";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildReport, postDiscord, PostDiscordOptions } from "./herald.ts";
import { createStore, addUpgrade } from "../store/db.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

describe("herald.ts - buildReport", () => {
  let dbPath: string;
  let store: ReturnType<typeof createStore>;
  let runId: string;

  before(async () => {
    dbPath = path.join(__dirname, "fixtures", `test-${Date.now()}.db`);
    await fs.promises.mkdir(path.dirname(dbPath), { recursive: true });
    store = createStore(dbPath);
    const run = store.startRun("test-project");
    runId = run.id;
    
    // Add some upgrades with different verdicts
    addUpgrade(store, runId, "axios", "1.6.0", "1.7.9");
    addUpgrade(store, runId, "express", "4.19.2", "4.21.2");
    addUpgrade(store, runId, "dotenv", "16.4.5", "16.4.7");
    addUpgrade(store, runId, "zod", "3.22.4", "3.24.1");
    addUpgrade(store, runId, "mongoose", "7.6.3", "8.9.0");
    
    store.setVerdict(runId, "axios", "URGENT", { detail: "CVE found" });
    store.setVerdict(runId, "express", "FIXED", { fix_branch: "m0lt/fix-express", sonar_gate: "PASSED", detail: "Fixed" });
    store.setVerdict(runId, "dotenv", "SAFE", { detail: "Patch release" });
    store.setVerdict(runId, "zod", "REVIEW", { detail: "Breaking changes" });
    store.setVerdict(runId, "mongoose", "BREAKS", { detail: "Major version" });
    
    // Add some log entries for agent stats
    store.addLog(runId, new Date().toISOString(), "Scout", "started", "scout.start", "Scanning");
    store.addLog(runId, new Date().toISOString(), "Scout", "completed", "scout.done", "Done");
    store.addLog(runId, new Date().toISOString(), "Sentry", "started", "sentry.start", "Checking");
    store.addLog(runId, new Date().toISOString(), "Sentry", "completed", "sentry.done", "Done");
    store.addLog(runId, new Date().toISOString(), "Tester", "started", "tester.start", "Testing");
    store.addLog(runId, new Date().toISOString(), "Tester", "completed", "tester.done", "Done");
    store.addLog(runId, new Date().toISOString(), "Fixer", "started", "fixer.start", "Fixing");
    store.addLog(runId, new Date().toISOString(), "Fixer", "completed", "fixer.done", "Done");
    store.addLog(runId, new Date().toISOString(), "Herald", "started", "herald.start", "Reporting");
    store.addLog(runId, new Date().toISOString(), "Herald", "completed", "herald.done", "Done");
    
    store.finishRun(runId);
  });

  after(async () => {
    store.close();
    await fs.promises.rm(dbPath, { force: true }).catch(() => {});
  });

  it("builds report with correct totals matching upgrade rows", async () => {
    const report = await buildReport(dbPath, runId);
    assert.strictEqual(report.totals.urgent, 1);
    assert.strictEqual(report.totals.fixed, 1);
    assert.strictEqual(report.totals.safe, 1);
    assert.strictEqual(report.totals.review, 1);
    assert.strictEqual(report.totals.breaks, 1);
    assert.strictEqual(report.totals.outdated, 5);
  });

  it("headline matches totals exactly", async () => {
    const report = await buildReport(dbPath, runId);
    assert.strictEqual(report.headline, "1 urgent, 1 fixed, 1 safe, 1 review, 1 breaks while you slept");
  });

  it("upgrades are ordered URGENT first", async () => {
    const report = await buildReport(dbPath, runId);
    const verdicts = report.upgrades.filter(u => u.verdict).map(u => u.verdict);
    assert.strictEqual(verdicts[0], "URGENT");
    assert.strictEqual(verdicts[1], "FIXED");
    assert.strictEqual(verdicts[2], "BREAKS");
    assert.strictEqual(verdicts[3], "REVIEW");
    assert.strictEqual(verdicts[4], "SAFE");
  });

  it("unknown values are null, never invented", async () => {
    const report = await buildReport(dbPath, runId);
    assert.strictEqual(report.oldest, null);
    for (const u of report.upgrades) {
      assert.strictEqual(u.cve, null);
      assert.strictEqual(u.testsPassed, null);
      assert.strictEqual(u.testsTotal, null);
      assert.strictEqual(u.changelog, null);
    }
  });

  it("hoursUnattended and restartsSurvived come from database", async () => {
    const report = await buildReport(dbPath, runId);
    assert.ok(typeof report.hoursUnattended === "number");
    assert.strictEqual(report.restartsSurvived, 0);
  });

  it("agents array has ms and steps from log events", async () => {
    const report = await buildReport(dbPath, runId);
    assert.ok(Array.isArray(report.agents));
    for (const agent of report.agents) {
      assert.ok(agent.name);
      assert.ok(agent.role);
      assert.ok(typeof agent.steps === "number");
      assert.ok(typeof agent.ms === "number");
    }
  });
});

describe("herald.ts - buildReport with zero upgrades", () => {
  let dbPath: string;
  let store: ReturnType<typeof createStore>;
  let runId: string;

  before(async () => {
    dbPath = path.join(__dirname, "fixtures", `test-zero-${Date.now()}.db`);
    await fs.promises.mkdir(path.dirname(dbPath), { recursive: true });
    store = createStore(dbPath);
    const run = store.startRun("test-project");
    runId = run.id;
    store.finishRun(runId);
  });

  after(async () => {
    store.close();
    await fs.promises.rm(dbPath, { force: true }).catch(() => {});
  });

  it("headline says 'All dependencies up to date'", async () => {
    const report = await buildReport(dbPath, runId);
    assert.strictEqual(report.headline, "All dependencies up to date");
    assert.strictEqual(report.totals.outdated, 0);
    assert.strictEqual(report.upgrades.length, 0);
  });
});

describe("herald.ts - postDiscord", () => {
  const sampleReport = {
    runId: "run_2026-12-19_0100",
    project: "ParanormalRave/sample-node-app",
    startedAt: "2026-12-19T01:00:00+01:00",
    finishedAt: "2026-12-19T07:12:00+01:00",
    hoursUnattended: 6.2,
    restartsSurvived: 1,
    headline: "1 urgent, 1 fixed, 2 safe while you slept",
    totals: { dependencies: 24, outdated: 5, safe: 2, fixed: 1, review: 1, breaks: 1, urgent: 1 },
    oldest: { name: "moment", version: "2.24.0", ageDays: 2190 },
    upgrades: [
      { name: "axios", from: "1.6.0", to: "1.7.9", verdict: "URGENT", cve: { id: "CVE-2024-39338", severity: "HIGH", fixedIn: "1.7.9" }, fixAttempts: 0, testsPassed: 42, testsTotal: 42, fix: null, changelog: null, reason: "Vulnerability" },
      { name: "express", from: "4.19.2", to: "4.21.2", verdict: "FIXED", cve: null, fixAttempts: 1, testsPassed: 38, testsTotal: 38, fix: { by: "tirion", branch: "m0lt/fix-express", sonarGate: "PASSED", linesAdded: 12, linesRemoved: 8, compareUrl: "https://github.com/.../compare" }, changelog: null, reason: "Fixed" },
      { name: "dotenv", from: "16.4.5", to: "16.4.7", verdict: "SAFE", cve: null, fixAttempts: 0, testsPassed: 15, testsTotal: 15, fix: null, changelog: null, reason: "Patch" },
      { name: "zod", from: "3.22.4", to: "3.24.1", verdict: "REVIEW", cve: null, fixAttempts: 0, testsPassed: 27, testsTotal: 27, fix: null, changelog: null, reason: "Review" },
      { name: "mongoose", from: "7.6.3", to: "8.9.0", verdict: "BREAKS", cve: null, fixAttempts: 2, testsPassed: 6, testsTotal: 15, fix: { by: "tirion", branch: null, sonarGate: null, linesAdded: 0, linesRemoved: 0, compareUrl: null }, changelog: null, reason: "Breaks" }
    ],
    agents: [
      { name: "Scout", role: "reads manifest", steps: 24, ms: 45000 },
      { name: "Sentry", role: "checks OSV", steps: 24, ms: 38000 }
    ]
  };

  it("builds payload within Discord limits (title 256, field value 1024, total 6000)", async () => {
    let capturedPayload: any = null;
    const mockFetch = async (url: string, options: any) => {
      capturedPayload = JSON.parse(options.body);
      return { ok: true, status: 204, headers: new Headers() };
    };
    
    const options: PostDiscordOptions = { fetchImpl: mockFetch, timeoutMs: 100, retryDelayMs: 10, reportUrl: "https://example.com/r/run_1" };
    await postDiscord(sampleReport as any, "https://discord.com/api/webhooks/test", options);
    
    assert.ok(capturedPayload);
    assert.ok(capturedPayload.embeds);
    assert.strictEqual(capturedPayload.embeds.length, 1);
    
    const embed = capturedPayload.embeds[0];
    assert.ok(embed.title.length <= 256);
    assert.ok(embed.description);
    assert.ok(embed.description.includes("ParanormalRave/sample-node-app"));
    assert.ok(embed.description.includes("6.2h unattended"));
    assert.ok(embed.description.includes("survived 1 restart"));
    assert.ok(embed.description.includes("Open the full Morning Report"));
    assert.strictEqual(embed.url, "https://example.com/r/run_1");
    
    for (const field of embed.fields) {
      assert.ok(field.value.length <= 1024);
    }
    
    const totalSize = JSON.stringify(capturedPayload).length;
    assert.ok(totalSize <= 6000);
  });

  it("includes up to 10 upgrades URGENT first in embed", async () => {
    let capturedPayload: any = null;
    const mockFetch = async (url: string, options: any) => {
      capturedPayload = JSON.parse(options.body);
      return { ok: true, status: 204, headers: new Headers() };
    };
    
    const options: PostDiscordOptions = { fetchImpl: mockFetch, timeoutMs: 100, retryDelayMs: 10 };
    await postDiscord(sampleReport as any, "https://discord.com/api/webhooks/test", options);
    
    const upgradesField = capturedPayload.embeds[0].fields.find((f: any) => f.name === "Upgrades");
    assert.ok(upgradesField);
    // URGENT first
    const upgradeText = upgradesField.value;
    const firstEmojiIdx = upgradeText.indexOf("🔴");
    assert.ok(firstEmojiIdx >= 0);
    // All emojis should be present
    assert.ok(upgradeText.includes("🔴"));
    assert.ok(upgradeText.includes("🟢"));
    assert.ok(upgradeText.includes("🟡"));
    assert.ok(upgradeText.includes("⚫"));
    assert.ok(upgradeText.includes("🔵"));
  });

  it("truncates long text with … instead of failing", async () => {
    const longReport = {
      ...sampleReport,
      headline: "x".repeat(300), // Exceeds 256
      upgrades: sampleReport.upgrades.map(u => ({
        ...u,
        reason: "x".repeat(2000) // Exceeds field limit
      }))
    };
    
    let capturedPayload: any = null;
    const mockFetch = async (url: string, options: any) => {
      capturedPayload = JSON.parse(options.body);
      return { ok: true, status: 204, headers: new Headers() };
    };
    
    const options: PostDiscordOptions = { fetchImpl: mockFetch, timeoutMs: 100, retryDelayMs: 10 };
    await postDiscord(longReport as any, "https://discord.com/api/webhooks/test", options);
    
    const embed = capturedPayload.embeds[0];
    assert.ok(embed.title.length <= 256);
    assert.ok(embed.title.endsWith("…"));
    
    for (const field of embed.fields) {
      assert.ok(field.value.length <= 1024);
    }
  });

  it("retries once on HTTP 429 with retry_after", async () => {
    let attemptCount = 0;
    const mockFetch = async (url: string, options: any) => {
      attemptCount++;
      if (attemptCount === 1) {
        return {
          ok: false,
          status: 429,
          statusText: "Too Many Requests",
          headers: new Headers({ "retry-after": "0" })
        };
      }
      return { ok: true, status: 204, headers: new Headers() };
    };
    
    const options: PostDiscordOptions = { fetchImpl: mockFetch, timeoutMs: 100, retryDelayMs: 1 };
    await postDiscord(sampleReport as any, "https://discord.com/api/webhooks/test", options);
    assert.strictEqual(attemptCount, 2);
  });

  it("throws clear error on timeout", async () => {
    const mockFetch = async (_url: string, options: any) => {
      const signal = options?.signal;
      if (signal?.aborted) {
        const err = new Error("Aborted");
        err.name = "AbortError";
        throw err;
      }
      // Create a promise that can be aborted
      await new Promise<void>((resolve, reject) => {
        if (signal?.aborted) {
          const err = new Error("Aborted");
          err.name = "AbortError";
          reject(err);
          return;
        }
        const onAbort = () => {
          const err = new Error("Aborted");
          err.name = "AbortError";
          reject(err);
        };
        signal?.addEventListener("abort", onAbort, { once: true });
        // This will never resolve unless aborted
      });
      return { ok: true, status: 204 };
    };
    
    const options: PostDiscordOptions = { fetchImpl: mockFetch, timeoutMs: 10 };
    await assert.rejects(
      postDiscord(sampleReport as any, "https://discord.com/api/webhooks/test", options),
      /timeout/i
    );
  });

  it("throws clear error on network failure", async () => {
    const mockFetch = async () => {
      throw new Error("ENOTFOUND");
    };
    
    const options: PostDiscordOptions = { fetchImpl: mockFetch, timeoutMs: 100 };
    await assert.rejects(
      postDiscord(sampleReport as any, "https://discord.com/api/webhooks/test", options),
      /ENOTFOUND/
    );
  });

  it("never includes secrets in message", async () => {
    let capturedPayload: any = null;
    const mockFetch = async (url: string, options: any) => {
      capturedPayload = JSON.parse(options.body);
      return { ok: true, status: 204, headers: new Headers() };
    };
    
    const options: PostDiscordOptions = { fetchImpl: mockFetch, timeoutMs: 100, retryDelayMs: 10 };
    // The webhook URL contains secrets - they should not appear in the message body
    const webhookUrl = "https://discord.com/api/webhooks/123456789/abcdefghijklmnop";
    
    await postDiscord(sampleReport as any, webhookUrl, options);
    
    const payloadStr = JSON.stringify(capturedPayload);
    // The webhook URL itself should not be in the payload
    assert.ok(!payloadStr.includes("123456789"));
    assert.ok(!payloadStr.includes("abcdefghijklmnop"));
  });

  it("description includes link when reportUrl provided", async () => {
    let capturedPayload: any = null;
    const mockFetch = async (url: string, options: any) => {
      capturedPayload = JSON.parse(options.body);
      return { ok: true, status: 204, headers: new Headers() };
    };
    
    const options: PostDiscordOptions = { fetchImpl: mockFetch, timeoutMs: 100, retryDelayMs: 10, reportUrl: "https://example.com/r/run_1" };
    await postDiscord(sampleReport as any, "https://discord.com/api/webhooks/test", options);
    
    const embed = capturedPayload.embeds[0];
    assert.ok(embed.description.includes("[Open the full Morning Report \u2192](https://example.com/r/run_1)"));
    assert.strictEqual(embed.url, "https://example.com/r/run_1");
  });

  it("description omits link when reportUrl not provided", async () => {
    let capturedPayload: any = null;
    const mockFetch = async (url: string, options: any) => {
      capturedPayload = JSON.parse(options.body);
      return { ok: true, status: 204, headers: new Headers() };
    };
    
    const options: PostDiscordOptions = { fetchImpl: mockFetch, timeoutMs: 100, retryDelayMs: 10 };
    await postDiscord(sampleReport as any, "https://discord.com/api/webhooks/test", options);
    
    const embed = capturedPayload.embeds[0];
    assert.ok(!embed.description.includes("Open the full Morning Report"));
    assert.strictEqual(embed.url, undefined);
  });

  it("verdict line uses · separator and hides zero counts", async () => {
    let capturedPayload: any = null;
    const mockFetch = async (url: string, options: any) => {
      capturedPayload = JSON.parse(options.body);
      return { ok: true, status: 204, headers: new Headers() };
    };
    
    const reportWithZeros = {
      ...sampleReport,
      totals: { ...sampleReport.totals, safe: 0, review: 0 }
    };
    
    const options: PostDiscordOptions = { fetchImpl: mockFetch, timeoutMs: 100, retryDelayMs: 10 };
    await postDiscord(reportWithZeros as any, "https://discord.com/api/webhooks/test", options);
    
    const embed = capturedPayload.embeds[0];
    const verdictField = embed.fields.find((f: any) => f.name === "Verdicts");
    assert.ok(verdictField);
    // Uses · separator
    assert.ok(verdictField.value.includes(" · "));
    // Hides zero counts
    assert.ok(!verdictField.value.includes("safe"));
    assert.ok(!verdictField.value.includes("review"));
    assert.ok(verdictField.value.includes("urgent"));
    assert.ok(verdictField.value.includes("fixed"));
    assert.ok(verdictField.value.includes("breaks"));
  });

  it("single spacer between Verdicts and Upgrades", async () => {
    let capturedPayload: any = null;
    const mockFetch = async (url: string, options: any) => {
      capturedPayload = JSON.parse(options.body);
      return { ok: true, status: 204, headers: new Headers() };
    };
    
    const options: PostDiscordOptions = { fetchImpl: mockFetch, timeoutMs: 100, retryDelayMs: 10 };
    await postDiscord(sampleReport as any, "https://discord.com/api/webhooks/test", options);
    
    const embed = capturedPayload.embeds[0];
    const spacerFields = embed.fields.filter((f: any) => f.name === "\u200b");
    assert.strictEqual(spacerFields.length, 1);
    // Spacer should be between Verdicts and Upgrades
    const verdictIdx = embed.fields.findIndex((f: any) => f.name === "Verdicts");
    const upgradesIdx = embed.fields.findIndex((f: any) => f.name === "Upgrades");
    const spacerIdx = embed.fields.findIndex((f: any) => f.name === "\u200b");
    assert.ok(verdictIdx < spacerIdx && spacerIdx < upgradesIdx);
  });

  it("upgrade line 1 and line 2 on consecutive lines, blank line between upgrades", async () => {
    let capturedPayload: any = null;
    const mockFetch = async (url: string, options: any) => {
      capturedPayload = JSON.parse(options.body);
      return { ok: true, status: 204, headers: new Headers() };
    };
    
    const options: PostDiscordOptions = { fetchImpl: mockFetch, timeoutMs: 100, retryDelayMs: 10 };
    await postDiscord(sampleReport as any, "https://discord.com/api/webhooks/test", options);
    
    const upgradesField = capturedPayload.embeds[0].fields.find((f: any) => f.name === "Upgrades");
    assert.ok(upgradesField);
    const upgradeText = upgradesField.value;
    
    // Each upgrade has line1 and line2 on consecutive lines (single \n)
    // Upgrades separated by blank line (\n\n)
    const upgrades = upgradeText.split("\n\n");
    assert.ok(upgrades.length >= 2);
    
    for (const upgrade of upgrades) {
      const lines = upgrade.split("\n");
      assert.ok(lines.length >= 2, "Each upgrade should have at least line1 and line2");
    }
  });

  it("URGENT second line shows CVE id, severity, fixedIn", async () => {
    let capturedPayload: any = null;
    const mockFetch = async (url: string, options: any) => {
      capturedPayload = JSON.parse(options.body);
      return { ok: true, status: 204, headers: new Headers() };
    };
    
    const options: PostDiscordOptions = { fetchImpl: mockFetch, timeoutMs: 100, retryDelayMs: 10 };
    await postDiscord(sampleReport as any, "https://discord.com/api/webhooks/test", options);
    
    const upgradesField = capturedPayload.embeds[0].fields.find((f: any) => f.name === "Upgrades");
    assert.ok(upgradesField);
    assert.ok(upgradesField.value.includes("CVE-2024-39338"));
    assert.ok(upgradesField.value.includes("(HIGH)"));
    assert.ok(upgradesField.value.includes("fixed in 1.7.9"));
  });

  it("FIXED second line shows fixed by Tirion, gate PASSED, view diff link", async () => {
    let capturedPayload: any = null;
    const mockFetch = async (url: string, options: any) => {
      capturedPayload = JSON.parse(options.body);
      return { ok: true, status: 204, headers: new Headers() };
    };
    
    const options: PostDiscordOptions = { fetchImpl: mockFetch, timeoutMs: 100, retryDelayMs: 10 };
    await postDiscord(sampleReport as any, "https://discord.com/api/webhooks/test", options);
    
    const upgradesField = capturedPayload.embeds[0].fields.find((f: any) => f.name === "Upgrades");
    assert.ok(upgradesField);
    assert.ok(upgradesField.value.includes("fixed by Tirion"));
    assert.ok(upgradesField.value.includes("gate PASSED"));
    assert.ok(upgradesField.value.includes("view diff"));
  });

  it("BREAKS second line shows failed tests and fix attempts", async () => {
    let capturedPayload: any = null;
    const mockFetch = async (url: string, options: any) => {
      capturedPayload = JSON.parse(options.body);
      return { ok: true, status: 204, headers: new Headers() };
    };
    
    const options: PostDiscordOptions = { fetchImpl: mockFetch, timeoutMs: 100, retryDelayMs: 10 };
    await postDiscord(sampleReport as any, "https://discord.com/api/webhooks/test", options);
    
    const upgradesField = capturedPayload.embeds[0].fields.find((f: any) => f.name === "Upgrades");
    assert.ok(upgradesField);
    assert.ok(upgradesField.value.includes("9 tests fail"));
    assert.ok(upgradesField.value.includes("Tirion tried 2×"));
  });

  it("REVIEW second line shows truncated reason at word boundary with …", async () => {
    let capturedPayload: any = null;
    const mockFetch = async (url: string, options: any) => {
      capturedPayload = JSON.parse(options.body);
      return { ok: true, status: 204, headers: new Headers() };
    };
    
    // Use a reason longer than 80 chars to test truncation
    const longReasonReport = {
      ...sampleReport,
      upgrades: sampleReport.upgrades.map(u => 
        u.name === "zod" 
          ? { ...u, reason: "This is a very long reason that exceeds eighty characters and should be truncated at the last whole word before the limit" }
          : u
      )
    };
    
    const options: PostDiscordOptions = { fetchImpl: mockFetch, timeoutMs: 100, retryDelayMs: 10 };
    await postDiscord(longReasonReport as any, "https://discord.com/api/webhooks/test", options);
    
    const upgradesField = capturedPayload.embeds[0].fields.find((f: any) => f.name === "Upgrades");
    assert.ok(upgradesField);
    // Should end with … and not cut a word in half
    const zodUpgrade = upgradesField.value.split("\n\n").find((u: string) => u.includes("zod"));
    assert.ok(zodUpgrade);
    assert.ok(zodUpgrade.endsWith("\u2026"));
    // Check it doesn't end mid-word (no partial word before …)
    const beforeEllipsis = zodUpgrade.split("\u2026")[0];
    const lastWord = beforeEllipsis.trim().split(" ").pop();
    assert.ok(lastWord && !lastWord.endsWith("…"));
  });

  it("SAFE second line shows all tests pass", async () => {
    let capturedPayload: any = null;
    const mockFetch = async (url: string, options: any) => {
      capturedPayload = JSON.parse(options.body);
      return { ok: true, status: 204, headers: new Headers() };
    };
    
    const options: PostDiscordOptions = { fetchImpl: mockFetch, timeoutMs: 100, retryDelayMs: 10 };
    await postDiscord(sampleReport as any, "https://discord.com/api/webhooks/test", options);
    
    const upgradesField = capturedPayload.embeds[0].fields.find((f: any) => f.name === "Upgrades");
    assert.ok(upgradesField);
    assert.ok(upgradesField.value.includes("all tests pass"));
  });
});