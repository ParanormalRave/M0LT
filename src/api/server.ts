import express, { type Request, type Response, type NextFunction } from "express";
import cors from "cors";
import fs from "fs";
import path from "path";
import { fileURLToPath, pathToFileURL } from "url";
import { createStore, type Run, type Upgrade } from "../store/db.ts";
import { buildReport, type MorningReport } from "../tools/herald.ts";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.disable("x-powered-by");
const PORT = 3001;

const allowedOrigins = (process.env.M0LT_CORS_ORIGINS ?? "http://localhost:5173")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

app.use(cors({ origin: allowedOrigins, methods: ["GET"] }));
app.use(express.json());

type RealStore = ReturnType<typeof createStore>;

/** Database path from M0LT_DB_PATH (default data/m0lt.db), read per request. */
function dbPath(): string {
  return process.env.M0LT_DB_PATH ?? "data/m0lt.db";
}

/** Opens the SQLite store for one request, creating its directory and schema on demand. */
function withStore<T>(fn: (store: RealStore) => T): T {
  const p = dbPath();
  try {
    fs.mkdirSync(path.dirname(path.resolve(p)), { recursive: true });
  } catch {
    // best-effort: failures here surface as a 500 from the error handler
  }
  const store = createStore(p);
  try {
    return fn(store);
  } finally {
    store.close();
  }
}

/** All runs, newest first. */
function listRuns(store: RealStore): Run[] {
  return store._db
    .prepare(
      "SELECT id, project, status, started_at, finished_at, restarts FROM runs ORDER BY started_at DESC, rowid DESC"
    )
    .all() as Run[];
}

function getRunById(store: RealStore, runId: string): Run | null {
  const row = store._db
    .prepare("SELECT id, project, status, started_at, finished_at, restarts FROM runs WHERE id = ?")
    .get(runId) as Run | undefined;
  return row ?? null;
}

/** Same headline logic the Herald report uses, so run summaries match the report. */
function headlineFromUpgrades(upgrades: Upgrade[]): string {
  const counts = { urgent: 0, fixed: 0, safe: 0, review: 0, breaks: 0 };
  for (const u of upgrades) {
    if (u.verdict === "URGENT") counts.urgent++;
    else if (u.verdict === "FIXED") counts.fixed++;
    else if (u.verdict === "SAFE") counts.safe++;
    else if (u.verdict === "REVIEW") counts.review++;
    else if (u.verdict === "BREAKS") counts.breaks++;
  }
  const parts: string[] = [];
  if (counts.urgent > 0) parts.push(`${counts.urgent} urgent`);
  if (counts.fixed > 0) parts.push(`${counts.fixed} fixed`);
  if (counts.safe > 0) parts.push(`${counts.safe} safe`);
  if (counts.review > 0) parts.push(`${counts.review} review`);
  if (counts.breaks > 0) parts.push(`${counts.breaks} breaks`);
  if (parts.length === 0) {
    return "All dependencies up to date";
  }
  return `${parts.join(", ")} while you slept`;
}

function runSummaryFor(store: RealStore, run: Run) {
  return {
    runId: run.id,
    project: run.project,
    startedAt: run.started_at,
    finishedAt: run.finished_at,
    headline: headlineFromUpgrades(store.listUpgrades(run.id)),
  };
}

/**
 * Upgrade rows keep their rich API detail (cve, test counts, fix metrics) as JSON
 * in the upgrade's detail column; a plain string is treated as the reason.
 */
function parseDetail(detail: string | null): Record<string, any> {
  if (!detail) return {};
  try {
    const parsed = JSON.parse(detail);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed as Record<string, any>;
    }
    return { reason: String(parsed) };
  } catch {
    return { reason: detail };
  }
}

/** Maps one store upgrade row to the upgrade shape from docs/morning-report.example.json. */
function toApiUpgrade(row: Upgrade, project: string) {
  const extras = parseDetail(row.detail);
  const hasFix = row.fix_attempts > 0 || row.fix_branch !== null || extras.fix != null;
  return {
    name: row.name,
    from: row.from_version,
    to: row.to_version,
    verdict: row.verdict,
    cve: extras.cve ?? null,
    fixAttempts: row.fix_attempts,
    testsPassed: extras.testsPassed ?? null,
    testsTotal: extras.testsTotal ?? null,
    fix: hasFix
      ? {
          by: extras.fix?.by ?? "tirion",
          branch: row.fix_branch,
          sonarGate:
            row.sonar_gate === "PASSED" ? ("PASSED" as const) : row.sonar_gate === "FAILED" ? ("FAILED" as const) : null,
          linesAdded: extras.fix?.linesAdded ?? 0,
          linesRemoved: extras.fix?.linesRemoved ?? 0,
          compareUrl:
            extras.fix?.compareUrl ??
            (row.fix_branch ? `https://github.com/${project}/compare/main...${row.fix_branch}` : null),
        }
      : null,
    changelog: extras.changelog ?? null,
    reason: extras.reason ?? null,
  };
}

/**
 * The scout step records the manifest's oldest dependency in its step detail;
 * the report surfaces it as report.oldest.
 */
function oldestForRun(store: RealStore, runId: string): MorningReport["oldest"] {
  const rows = store._db
    .prepare("SELECT detail FROM steps WHERE run_id = ? AND status = 'done'")
    .all(runId) as Array<{ detail: string | null }>;
  for (const row of rows) {
    const extras = parseDetail(row.detail);
    if (extras.oldest && typeof extras.oldest === "object") {
      return extras.oldest as MorningReport["oldest"];
    }
  }
  return null;
}

/**
 * Builds the Morning Report with buildReport from src/tools/herald.ts, then enriches
 * it with the per-upgrade detail and the oldest dependency kept in the store.
 * Returns null when the run is unknown.
 */
async function buildApiReport(runId: string): Promise<MorningReport | null> {
  const run = withStore((store) => getRunById(store, runId));
  if (!run) return null;
  const report = await buildReport(dbPath(), runId);
  withStore((store) => {
    // listUpgrades keeps the store's ordering (URGENT first).
    report.upgrades = store.listUpgrades(runId).map((u) => toApiUpgrade(u, run.project));
    const oldest = oldestForRun(store, runId);
    if (oldest) report.oldest = oldest;
  });
  return report;
}

// Health check
app.get("/health", (_req: Request, res: Response) => {
  res.json({ ok: true });
});

// All runs, newest first
app.get("/api/runs", (_req: Request, res: Response) => {
  const summaries = withStore((store) => listRuns(store).map((run) => runSummaryFor(store, run)));
  res.json(summaries);
});

// Latest run (404 when the database has no runs yet)
app.get("/api/runs/latest", (_req: Request, res: Response) => {
  const latest = withStore((store) => {
    const runs = listRuns(store);
    return runs.length > 0 ? runSummaryFor(store, runs[0]) : null;
  });
  if (!latest) {
    return res.status(404).json({ error: "no runs found" });
  }
  res.json(latest);
});

// One run by id (404 if unknown)
app.get("/api/runs/:runId", (req: Request, res: Response) => {
  const summary = withStore((store) => {
    const run = getRunById(store, req.params.runId);
    return run ? runSummaryFor(store, run) : null;
  });
  if (!summary) {
    return res.status(404).json({ error: "run not found" });
  }
  res.json(summary);
});

// Upgrades for one run, URGENT first (the store's ordering)
app.get("/api/runs/:runId/upgrades", (req: Request, res: Response) => {
  const upgrades = withStore((store) => {
    const run = getRunById(store, req.params.runId);
    if (!run) return null;
    return store.listUpgrades(run.id).map((u) => toApiUpgrade(u, run.project));
  });
  if (!upgrades) {
    return res.status(404).json({ error: "run not found" });
  }
  res.json(upgrades);
});

// Append-only log for one run, entries after the given id
app.get("/api/runs/:runId/log", (req: Request, res: Response) => {
  const entries = withStore((store) => {
    const run = getRunById(store, req.params.runId);
    if (!run) return null;
    const after = req.query.after ? Number.parseInt(req.query.after as string, 10) : 0;
    const logs = Number.isFinite(after) ? store.getLog(run.id, after) : [];
    return logs.map(({ id, at, agent, event, key, detail }) => ({ id, at, agent, event, key, detail }));
  });
  if (!entries) {
    return res.status(404).json({ error: "run not found" });
  }
  res.json(entries);
});

// Latest report (404 when the database has no runs yet)
app.get("/api/reports/latest", (_req: Request, res: Response, next: NextFunction) => {
  const latestId = withStore((store) => listRuns(store)[0]?.id ?? null);
  if (!latestId) {
    return res.status(404).json({ error: "no runs found" });
  }
  buildApiReport(latestId).then(
    (report) => {
      if (!report) {
        return res.status(404).json({ error: "run not found" });
      }
      res.json(report);
    },
    next
  );
});

// Report for one run (404 if unknown)
app.get("/api/reports/:runId", (req: Request, res: Response, next: NextFunction) => {
  buildApiReport(req.params.runId).then(
    (report) => {
      if (!report) {
        return res.status(404).json({ error: "run not found" });
      }
      res.json(report);
    },
    next
  );
});

// 404 handler for unknown routes
app.use((_req: Request, res: Response) => {
  res.status(404).json({ error: "not found" });
});

// Error handler
app.use((_err: Error, _req: Request, res: Response, _next: NextFunction) => {
  res.status(500).json({ error: "internal server error" });
});

export { app };

// Only start the server when run directly, not when imported (e.g. by the tests)
if (pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  app.listen(PORT, () => {
    console.log(`M0LT API server running on http://localhost:${PORT}`);
  });
}
