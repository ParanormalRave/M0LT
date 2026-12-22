import { promises as fs } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createStore, type Store, type Upgrade } from "./store/db.ts";
import { addUpgrade } from "./store/db.ts";
import { cloneTargetRepo, readManifest, getLatestStable, type Manifest } from "./tools/scout.ts";
import { queryOsv } from "./tools/sentry.ts";
import { testUpgrade, type TestUpgradeResult, type CommandRunner } from "./tools/tester.ts";
import { runFixer } from "./tools/fixer.ts";
import { buildReport, postDiscord, type MorningReport, type PostDiscordOptions } from "./tools/herald.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export interface RunConfig {
  repoUrl: string;
  dbPath: string;
  logFile: string;
}

/** Config from env: M0LT_REPO_URL, M0LT_DB_PATH (default data/m0lt.db), M0LT_LOG_FILE (default logs/m0lt.log). */
export function configFromEnv(env: NodeJS.ProcessEnv = process.env): RunConfig {
  return {
    repoUrl: env.M0LT_REPO_URL ?? "",
    dbPath: env.M0LT_DB_PATH ?? "data/m0lt.db",
    logFile: env.M0LT_LOG_FILE ?? "logs/m0lt.log",
  };
}

export interface RunDeps {
  store: Store;
  config?: Partial<RunConfig>;
  env?: NodeJS.ProcessEnv;
  fetchImpl?: typeof fetch;
  discordWebhookUrl?: string;
  discordReportUrl?: string;
  testRunner?: CommandRunner;
  sleepImpl?: (ms: number) => Promise<void>;
  loopIntervalMs?: number;
  heartbeatMs?: number;
  cloneTargetRepoImpl?: typeof cloneTargetRepo;
  readManifestImpl?: typeof readManifest;
  getLatestStableImpl?: typeof getLatestStable;
  queryOsvImpl?: typeof queryOsv;
  testUpgradeImpl?: typeof testUpgrade;
  runFixerImpl?: typeof runFixer;
  buildReportImpl?: typeof buildReport;
  postDiscordImpl?: typeof postDiscord;
}

export interface RunCycleResult {
  runId: string;
  resumed: boolean;
  finished: boolean;
  completed: string[];
  skipped: string[];
  failed: string[];
}

type StepOutcome = "completed" | "skipped" | "failed";

interface StepContext {
  store: Store;
  runId: string;
  logFile: string;
}

interface ScoutStepDetail {
  repoDir: string;
}

interface TestStepDetail {
  passed: boolean;
  exitCode: number | null;
  outputTail: string;
}

interface VerdictCounts {
  urgent: number;
  fixed: number;
  safe: number;
  review: number;
  breaks: number;
}

/** Appends one line to the log file. Best-effort: the durable record is store.addLog. */
async function appendLogLine(
  logFile: string,
  at: string,
  agent: string,
  event: string,
  key: string,
  detail: string | null
): Promise<void> {
  try {
    await fs.appendFile(logFile, `${at} ${agent} ${event} ${key} ${detail ?? ""}\n`, "utf-8");
  } catch {
    // best-effort: log-file failures must not break the cycle
  }
}

/** Logs one event with a single ISO timestamp to both the log file and the store's log table. */
async function logEvent(
  ctx: StepContext,
  agent: string,
  event: string,
  key: string,
  detail: string | null
): Promise<void> {
  const at = new Date().toISOString();
  ctx.store.addLog(ctx.runId, at, agent, event, key, detail);
  await appendLogLine(ctx.logFile, at, agent, event, key, detail);
}

/**
 * Wraps one step: if store.isDone(runId, key) skip; else run it, then store.markDone(runId, key).
 * If the step throws, it is NOT marked done so the next cycle retries it; the
 * failure is logged and the cycle continues with the remaining steps.
 */
async function runStep(
  ctx: StepContext,
  key: string,
  agent: string,
  fn: () => Promise<string | null>
): Promise<StepOutcome> {
  if (ctx.store.isDone(ctx.runId, key)) {
    await logEvent(ctx, agent, "skipped", `${key}.skip`, "already done");
    return "skipped";
  }
  await logEvent(ctx, agent, "started", `${key}.start`, null);
  try {
    const detail = await fn();
    ctx.store.markDone(ctx.runId, key, detail);
    await logEvent(ctx, agent, "completed", `${key}.done`, detail);
    return "completed";
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    await logEvent(ctx, agent, "failed", `${key}.error`, message);
    return "failed";
  }
}

/** Strips the leading range operators from a semver range (e.g. "^4.18.0" -> "4.18.0"). */
export function baseVersion(range: string): string {
  return range.trim().replace(/^[^0-9]*/, "").split(/\s+/)[0] ?? "";
}

/** Derives a project label ("owner/repo") from an https repo URL. */
export function projectFromRepoUrl(repoUrl: string): string {
  try {
    const url = new URL(repoUrl);
    const parts = url.pathname.replace(/^\/+/, "").replace(/\.git$/, "");
    return parts || repoUrl;
  } catch {
    return repoUrl || "unknown";
  }
}

/** True when every step the run needs is done, so the run can be finished. */
function allStepsDone(store: Store, runId: string, readStepDetail: (runId: string, key: string) => string | null): boolean {
  if (!store.isDone(runId, "scout")) return false;
  if (!store.isDone(runId, "herald")) return false;
  for (const upgrade of store.listUpgrades(runId)) {
    if (!store.isDone(runId, `sentry:${upgrade.name}`)) return false;
    if (!store.isDone(runId, `test:${upgrade.name}`)) return false;
    const testDetail = readStepDetail(runId, `test:${upgrade.name}`);
    let failed = false;
    try {
      failed = testDetail ? JSON.parse(testDetail).passed === false : false;
    } catch {
      failed = false;
    }
    if (failed && !store.isDone(runId, `fix:${upgrade.name}`)) return false;
  }
  return true;
}

function getVerdictCountsFromUpgrades(upgrades: Upgrade[]): VerdictCounts {
  const counts: VerdictCounts = { urgent: 0, fixed: 0, safe: 0, review: 0, breaks: 0 };
  for (const u of upgrades) {
    if (u.verdict === "URGENT") counts.urgent++;
    else if (u.verdict === "FIXED") counts.fixed++;
    else if (u.verdict === "SAFE") counts.safe++;
    else if (u.verdict === "REVIEW") counts.review++;
    else if (u.verdict === "BREAKS") counts.breaks++;
  }
  return counts;
}

function getPreviousVerdictCounts(store: Store & { _db: any }, currentRunId: string): VerdictCounts | null {
  const row = store._db.prepare(
    "SELECT id FROM runs WHERE status = 'finished' AND id != ? ORDER BY started_at DESC LIMIT 1"
  ).get(currentRunId) as { id: string } | undefined;

  if (!row) return null;

  const upgrades = store.listUpgrades(row.id);
  return getVerdictCountsFromUpgrades(upgrades);
}

function verdictCountsEqual(a: VerdictCounts | null, b: VerdictCounts): boolean {
  if (!a) return false;
  return a.urgent === b.urgent && a.fixed === b.fixed && a.safe === b.safe && a.review === b.review && a.breaks === b.breaks;
}

/**
 * runCycle chains the existing tools from src/tools into one governed cycle:
 * scout (clone, manifest, latest stable per dependency; outdated ones become upgrade rows),
 * sentry per upgrade (queryOsv; a CVE marks it URGENT),
 * tester per upgrade (testUpgrade; pass -> SAFE, URGENT stays URGENT),
 * fixer for upgrades whose tests failed (runFixer),
 * herald (buildReport, then postDiscord only if verdict counts differ from previous finished run),
 * and finally finishRun.
 * Every dependency is injectable via deps.
 */

const NETWORK_ERRORS = ["ETIMEDOUT", "ECONNRESET", "EAI_AGAIN", "ENOTFOUND", "ECONNREFUSED"];

/** True when the sandbox couldn't download packages, so the tests never really ran. */
function isNetworkFailure(output: string): boolean {
  return NETWORK_ERRORS.some((code) => output.includes(code));
}

export async function runCycle(deps: RunDeps): Promise<RunCycleResult> {
  const config: RunConfig = {
    ...configFromEnv(deps.env ?? process.env),
    ...(deps.config ?? {}),
  };
  const store = deps.store;
  const fetchImpl = deps.fetchImpl ?? globalThis.fetch;
  const webhookUrl = deps.discordWebhookUrl ?? process.env.M0LT_DISCORD_WEBHOOK ?? "";

  const reportUrl = deps.discordReportUrl ?? process.env.M0LT_REPORT_URL ?? "";
  // The store returned by createStore carries _db and _insertUpgrade; these casts
  // only widen the injected (real) store for addUpgrade and readStepDetail.
  const storeAug = store as Store & { _db: any; _insertUpgrade: any };
  const readStepDetail = (runId: string, key: string): string | null => {
    const row = storeAug._db
      .prepare("SELECT detail FROM steps WHERE run_id = ? AND key = ? AND status = 'done'")
      .get(runId, key) as { detail: string | null } | undefined;
    return row ? row.detail : null;
  };

  // Ensure the log directory exists before the first line is appended.
  try {
    await fs.mkdir(path.dirname(config.logFile) || ".", { recursive: true });
  } catch {
    // best-effort: appendLogLine also swallows write errors
  }

  // 1. If store.getActiveRun() exists -> resumeRun, else startRun.
  const active = store.getActiveRun();
  let resumed = false;
  let run;
  if (active) {
    run = store.resumeRun(active.id);
    resumed = true;
    await appendLogLine(
      config.logFile,
      new Date().toISOString(),
      "system",
      "resumed",
      "run.resumed",
      `Restart ${run.restarts}`
    );
  } else {
    run = store.startRun(projectFromRepoUrl(config.repoUrl));
    await logEvent({ store, runId: run.id, logFile: config.logFile }, "system", "started", "run.start", run.project);
  }
  const runId = run.id;

  const ctx: StepContext = { store, runId, logFile: config.logFile };
  const completed: string[] = [];
  const skipped: string[] = [];
  const failed: string[] = [];

  const track = (key: string, outcome: StepOutcome): void => {
    if (outcome === "completed") completed.push(key);
    else if (outcome === "skipped") skipped.push(key);
    else failed.push(key);
  };

  // --- scout: cloneTargetRepo, readManifest, getLatestStable per dependency; record each outdated one as an upgrade row. ---
  let repoDir: string | null = null;
  const scoutOutcome = await runStep(ctx, "scout", "scout", async () => {
    const clone = await (deps.cloneTargetRepoImpl ?? cloneTargetRepo)(config.repoUrl, runId);
    repoDir = clone.repoDir;
    const manifest = await (deps.readManifestImpl ?? readManifest)(clone.repoDir);
    const existing = new Set(store.listUpgrades(runId).map((u: Upgrade) => u.name));
    const all = { ...manifest.dependencies, ...manifest.devDependencies };
    let outdated = 0;
    for (const [name, range] of Object.entries(all)) {
      try {
        const latest = await (deps.getLatestStableImpl ?? getLatestStable)(name, fetchImpl);
        const current = baseVersion(range);
        if (latest === current) continue;
        if (existing.has(name)) continue;
        addUpgrade(storeAug, runId, name, current, latest);
        outdated++;
        await logEvent(ctx, "scout", "completed", `scout.dep.${name}`, `${current} -> ${latest}`);
      } catch (error) {
        // One dependency failing must not stop the others.
        await logEvent(
          ctx,
          "scout",
          "failed",
          `scout.dep.${name}`,
          error instanceof Error ? error.message : String(error)
        );
      }
    }
    const detail: ScoutStepDetail = { repoDir: clone.repoDir };
    return JSON.stringify(detail);
  });
  track("scout", scoutOutcome);

  if (!repoDir) {
    const scoutDetail = readStepDetail(runId, "scout");
    if (scoutDetail) {
      try {
        repoDir = (JSON.parse(scoutDetail) as ScoutStepDetail).repoDir;
      } catch {
        repoDir = null;
      }
    }
  }

  // --- sentry: queryOsv per upgrade; a CVE marks it URGENT. ---
  for (const upgrade of store.listUpgrades(runId)) {
    const outcome = await runStep(ctx, `sentry:${upgrade.name}`, "sentry", async () => {
      const vulns = await (deps.queryOsvImpl ?? queryOsv)(upgrade.name, upgrade.from_version, fetchImpl);
      if (vulns.length > 0) {
        const summary = vulns.map((v) => `${v.id} (${v.severity})`).join(", ");
        store.setVerdict(runId, upgrade.name, "URGENT", { detail: summary });
      }
      return JSON.stringify({ checked: upgrade.from_version, vulnerabilities: vulns.length });
    });
    track(`sentry:${upgrade.name}`, outcome);
  }

  // --- tester: testUpgrade per upgrade; pass -> SAFE (URGENT stays URGENT). ---
  for (const upgrade of store.listUpgrades(runId)) {
    const current = upgrade;
    const outcome = await runStep(ctx, `test:${upgrade.name}`, "tester", async () => {
      if (!repoDir) {
        throw new Error("repoDir unavailable: scout step did not complete");
      }
      const result = await (deps.testUpgradeImpl ?? testUpgrade)(
        repoDir,
        runId,
        current.name,
        current.to_version,
        deps.testRunner
      );
            if (!result.passed && isNetworkFailure(result.outputTail)) {
        store.setVerdict(runId, current.name, "REVIEW", {
          detail: "Couldn't download packages (network error), so it wasn't tested yet. M0LT will retry.",
        });
        throw new Error(`network error while installing ${current.name}; will retry`);
      }
      if (result.passed && current.verdict !== "URGENT") {
        store.setVerdict(runId, current.name, "SAFE", { detail: "all tests pass" });
      }
      const detail: TestStepDetail = {
        passed: result.passed,
        exitCode: result.exitCode,
        outputTail: result.outputTail,
      };
      return JSON.stringify(detail);
    });
    track(`test:${upgrade.name}`, outcome);
  }

  // --- fixer: runFixer for upgrades whose tests failed. ---
  for (const upgrade of store.listUpgrades(runId)) {
    const testDetail = readStepDetail(runId, `test:${upgrade.name}`);
    if (!testDetail) continue;
    let parsed: TestStepDetail;
    try {
      parsed = JSON.parse(testDetail) as TestStepDetail;
    } catch {
      continue;
    }
    if (parsed.passed !== false) continue;
    const outcome = await runStep(ctx, `fix:${upgrade.name}`, "fixer", async () => {
      if (!repoDir) {
        throw new Error("repoDir unavailable: scout step did not complete");
      }
      const fix = await (deps.runFixerImpl ?? runFixer)({
        store,
        runId,
        name: upgrade.name,
        fromVersion: upgrade.from_version,
        toVersion: upgrade.to_version,
        repoDir,
        failingOutput: parsed.outputTail ?? "",
      });
      return JSON.stringify({ verdict: fix.verdict, attempts: fix.attempts });
    });
    track(`fix:${upgrade.name}`, outcome);
  }
if (failed.length === 0) {
  // --- herald: buildReport, then postDiscord only when verdict counts differ from previous finished run. ---
  const heraldOutcome = await runStep(ctx, "herald", "herald", async () => {
    const report = await (deps.buildReportImpl ?? buildReport)(config.dbPath, runId);
    const currentCounts = getVerdictCountsFromUpgrades(store.listUpgrades(runId));
    const previousCounts = getPreviousVerdictCounts(storeAug, runId);

    let shouldPost = true;
    if (verdictCountsEqual(previousCounts, currentCounts)) {
      shouldPost = false;
      await logEvent(ctx, "herald", "skipped", "herald.post", "verdict counts unchanged from previous run");
    } else if (webhookUrl) {
      await (deps.postDiscordImpl ?? postDiscord)(report, webhookUrl, {
        fetchImpl,
                ...(reportUrl ? { reportUrl } : {}),
      } as PostDiscordOptions);
    } else {
      await logEvent(ctx, "herald", "skipped", "herald.post", "discord webhook not configured");
    }

    return JSON.stringify({ headline: report.headline, posted: Boolean(shouldPost && webhookUrl) });
  });
  track("herald", heraldOutcome);
}
  // --- finishRun (only when every step is done, so failed steps are retried next cycle). ---
  let finished = false;
  if (allStepsDone(store, runId, readStepDetail)) {
    store.finishRun(runId);
    finished = true;
    await logEvent(ctx, "system", "finished", "run.finish", "all steps done");
  }

  return { runId, resumed, finished, completed, skipped, failed };
}

/** Writes a timestamped heartbeat line to the log file every heartbeatMs while waiting. */
export async function waitWithHeartbeat(
  logFile: string,
  intervalMs: number,
  heartbeatMs: number,
  nextCycleAt: Date,
  shouldStop: () => boolean,
  sleepImpl: (ms: number) => Promise<void>
): Promise<void> {
  const endTime = Date.now() + intervalMs;
  while (Date.now() < endTime && !shouldStop()) {
    const remaining = endTime - Date.now();
    const waitTime = Math.min(heartbeatMs, remaining);
    await sleepImpl(waitTime);

    if (shouldStop()) break;

    await appendLogLine(
      logFile,
      new Date().toISOString(),
      "system",
      "heartbeat",
      "idle",
      `next cycle at ${nextCycleAt.toISOString()}`
    );
  }
}

/** Runs runCycle repeatedly with a configurable interval, heartbeating while idle. */
export async function runLoop(deps: RunDeps): Promise<void> {
  const config: RunConfig = {
    ...configFromEnv(deps.env ?? process.env),
    ...(deps.config ?? {}),
  };
  const store = deps.store;
  const sleepImpl = deps.sleepImpl ?? ((ms: number) => new Promise((resolve) => setTimeout(resolve, ms)));
  const intervalMs = deps.loopIntervalMs ?? (Number.parseInt(process.env.M0LT_INTERVAL_MINUTES || "60", 10) * 60 * 1000);
  const heartbeatMs = deps.heartbeatMs ?? 5 * 60 * 1000;

  let stopping = false;

  const handleSignal = () => {
    stopping = true;
  };

  process.on("SIGTERM", handleSignal);
  process.on("SIGINT", handleSignal);

  try {
    while (!stopping) {
      await runCycle(deps);

      if (stopping) break;

      const nextCycleAt = new Date(Date.now() + intervalMs);
      await waitWithHeartbeat(
        config.logFile,
        intervalMs,
        heartbeatMs,
        nextCycleAt,
        () => stopping,
        sleepImpl
      );
    }
  } finally {
    process.off("SIGTERM", handleSignal);
    process.off("SIGINT", handleSignal);
  }

  await appendLogLine(
    config.logFile,
    new Date().toISOString(),
    "system",
    "stopping",
    "run.stopping",
    "Received stop signal"
  );
}

/** CLI entry point: --loop runs forever, otherwise runs once. */
async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const loop = args.includes("--loop");

  const config = configFromEnv();
  const store = createStore(config.dbPath);

  try {
    if (loop) {
      await runLoop({ store, config });
    } else {
      await runCycle({ store, config });
    }
  } finally {
    store.close();
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  await main();
}