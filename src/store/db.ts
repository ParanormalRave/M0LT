import { DatabaseSync } from "node:sqlite";
import fs from "fs";
import path from "path";

export interface Run {
  id: string;
  project: string;
  status: "running" | "finished" | "failed";
  started_at: string;
  finished_at: string | null;
  restarts: number;
}

export interface Step {
  run_id: string;
  key: string;
  status: "done";
  detail: string | null;
  finished_at: string;
}

export interface Upgrade {
  run_id: string;
  name: string;
  from_version: string;
  to_version: string;
  verdict: "SAFE" | "FIXED" | "REVIEW" | "BREAKS" | "URGENT" | null;
  fix_attempts: number;
  fix_branch: string | null;
  sonar_gate: string | null;
  detail: string | null;
}

export interface LogEntry {
  id: number;
  run_id: string;
  at: string;
  agent: string;
  event: string;
  key: string;
  detail: string | null;
}

export interface Store {
  startRun(project: string): Run;
  getActiveRun(): Run | null;
  resumeRun(runId: string): Run;
  isDone(runId: string, key: string): boolean;
  markDone(runId: string, key: string, detail: string | null): void;
  recordFixAttempt(runId: string, name: string): number;
  setVerdict(runId: string, name: string, verdict: Upgrade["verdict"], fields: { fix_branch?: string; sonar_gate?: string; detail?: string }): void;
  listUpgrades(runId: string): Upgrade[];
  addLog(runId: string, at: string, agent: string, event: string, key: string, detail: string | null): LogEntry;
  getLog(runId: string, afterId: number): LogEntry[];
  finishRun(runId: string): void;
  close(): void;
}

const VERDICT_ORDER = {
  URGENT: 0,
  FIXED: 1,
  BREAKS: 2,
  REVIEW: 3,
  SAFE: 4,
  null: 5
} as const;

function openDb(filePath: string): DatabaseSync {
  const db = new DatabaseSync(filePath, { open: true });
  db.exec("PRAGMA journal_mode = WAL;");
  db.exec("PRAGMA synchronous = FULL;");
  db.exec("PRAGMA foreign_keys = ON;");
  return db;
}

function initSchema(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS runs (
      id TEXT PRIMARY KEY,
      project TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('running', 'finished', 'failed')),
      started_at TEXT NOT NULL,
      finished_at TEXT,
      restarts INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS steps (
      run_id TEXT NOT NULL,
      key TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status = 'done'),
      detail TEXT,
      finished_at TEXT NOT NULL,
      PRIMARY KEY (run_id, key),
      FOREIGN KEY (run_id) REFERENCES runs(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS upgrades (
      run_id TEXT NOT NULL,
      name TEXT NOT NULL,
      from_version TEXT NOT NULL,
      to_version TEXT NOT NULL,
      verdict TEXT CHECK (verdict IN ('SAFE', 'FIXED', 'REVIEW', 'BREAKS', 'URGENT') OR verdict IS NULL),
      fix_attempts INTEGER NOT NULL DEFAULT 0,
      fix_branch TEXT,
      sonar_gate TEXT,
      detail TEXT,
      PRIMARY KEY (run_id, name),
      FOREIGN KEY (run_id) REFERENCES runs(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS log (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      run_id TEXT NOT NULL,
      at TEXT NOT NULL,
      agent TEXT NOT NULL,
      event TEXT NOT NULL,
      key TEXT NOT NULL,
      detail TEXT,
      FOREIGN KEY (run_id) REFERENCES runs(id) ON DELETE CASCADE
    );
  `);
}

export function createStore(dbPath: string): Store {
  const db = openDb(dbPath);
  initSchema(db);

  const insertRun = db.prepare(`
    INSERT INTO runs (id, project, status, started_at, finished_at, restarts)
    VALUES (?, ?, 'running', ?, NULL, 0)
  `);

  const getActiveRunStmt = db.prepare(`
    SELECT id, project, status, started_at, finished_at, restarts
    FROM runs WHERE status = 'running' LIMIT 1
  `);

  const getRunStmt = db.prepare(`
    SELECT id, project, status, started_at, finished_at, restarts
    FROM runs WHERE id = ?
  `);

  const updateRunRestarts = db.prepare(`
    UPDATE runs SET restarts = restarts + 1 WHERE id = ?
  `);

  const finishRunStmt = db.prepare(`
    UPDATE runs SET status = 'finished', finished_at = ? WHERE id = ?
  `);

  const isDoneStmt = db.prepare(`
    SELECT 1 FROM steps WHERE run_id = ? AND key = ? AND status = 'done'
  `);

  const markDoneStmt = db.prepare(`
    INSERT INTO steps (run_id, key, status, detail, finished_at)
    VALUES (?, ?, 'done', ?, ?)
    ON CONFLICT(run_id, key) DO UPDATE SET
      detail = excluded.detail,
      finished_at = excluded.finished_at
  `);

  const recordFixAttemptStmt = db.prepare(`
    UPDATE upgrades SET fix_attempts = fix_attempts + 1
    WHERE run_id = ? AND name = ? AND fix_attempts < 2
  `);

  const getFixAttemptsStmt = db.prepare(`
    SELECT fix_attempts FROM upgrades WHERE run_id = ? AND name = ?
  `);

  const setVerdictStmt = db.prepare(`
    UPDATE upgrades
    SET verdict = ?, fix_branch = COALESCE(?, fix_branch), sonar_gate = COALESCE(?, sonar_gate), detail = COALESCE(?, detail)
    WHERE run_id = ? AND name = ?
  `);

  const listUpgradesStmt = db.prepare(`
    SELECT run_id, name, from_version, to_version, verdict, fix_attempts, fix_branch, sonar_gate, detail
    FROM upgrades WHERE run_id = ?
    ORDER BY
      CASE verdict
        WHEN 'URGENT' THEN 0
        WHEN 'FIXED' THEN 1
        WHEN 'BREAKS' THEN 2
        WHEN 'REVIEW' THEN 3
        WHEN 'SAFE' THEN 4
        ELSE 5
      END
  `);

  const addLogStmt = db.prepare(`
    INSERT INTO log (run_id, at, agent, event, key, detail)
    VALUES (?, ?, ?, ?, ?, ?)
  `);

  const getLogStmt = db.prepare(`
    SELECT id, run_id, at, agent, event, key, detail
    FROM log WHERE run_id = ? AND id > ?
    ORDER BY id
  `);

  const insertUpgradeStmt = db.prepare(`
    INSERT INTO upgrades (run_id, name, from_version, to_version, verdict, fix_attempts, fix_branch, sonar_gate, detail)
    VALUES (?, ?, ?, ?, NULL, 0, NULL, NULL, NULL)
  `);

  function startRun(project: string): Run {
    const active = getActiveRunStmt.get() as Run | undefined;
    if (active) {
      throw new Error(`Run ${active.id} is already running`);
    }

    const runId = `run_${Date.now()}`;
    const startedAt = new Date().toISOString();
    insertRun.run(runId, project, startedAt);
    return { id: runId, project, status: "running", started_at: startedAt, finished_at: null, restarts: 0 };
  }

  function getActiveRun(): Run | null {
    return (getActiveRunStmt.get() as Run) ?? null;
  }

  function resumeRun(runId: string): Run {
    const run = getRunStmt.get(runId) as Run | undefined;
    if (!run) {
      throw new Error(`Run ${runId} not found`);
    }
    if (run.status !== "running") {
      throw new Error(`Run ${runId} is not running (status: ${run.status})`);
    }
    updateRunRestarts.run(runId);
    const updated = getRunStmt.get(runId) as Run;
    addLogStmt.run(runId, new Date().toISOString(), "system", "run.resumed", "run.resumed", `Restart ${updated.restarts}`);
    return updated;
  }

  function isDone(runId: string, key: string): boolean {
    return !!isDoneStmt.get(runId, key);
  }

  function markDone(runId: string, key: string, detail: string | null): void {
    const finishedAt = new Date().toISOString();
    markDoneStmt.run(runId, key, detail, finishedAt);
  }

  function recordFixAttempt(runId: string, name: string): number {
    const current = getFixAttemptsStmt.get(runId, name) as { fix_attempts: number } | undefined;
    if (!current) {
      throw new Error(`Upgrade ${name} not found in run ${runId}`);
    }
    if (current.fix_attempts >= 2) {
      throw new Error(`Fix attempts exceeded for ${name} (max 2)`);
    }
    recordFixAttemptStmt.run(runId, name);
    return current.fix_attempts + 1;
  }

  function setVerdict(runId: string, name: string, verdict: Upgrade["verdict"], fields: { fix_branch?: string; sonar_gate?: string; detail?: string }): void {
    if (verdict === "FIXED") {
      if (!fields.fix_branch || !fields.fix_branch.startsWith("m0lt/fix-")) {
        throw new Error("FIXED verdict requires fix_branch starting with 'm0lt/fix-'");
      }
      if (fields.sonar_gate !== "PASSED") {
        throw new Error("FIXED verdict requires sonar_gate = 'PASSED'");
      }
    }
    setVerdictStmt.run(verdict, fields.fix_branch ?? null, fields.sonar_gate ?? null, fields.detail ?? null, runId, name);
  }

  function listUpgrades(runId: string): Upgrade[] {
    return listUpgradesStmt.all(runId) as Upgrade[];
  }

  function addLog(runId: string, at: string, agent: string, event: string, key: string, detail: string | null): LogEntry {
    addLogStmt.run(runId, at, agent, event, key, detail);
    const lastId = db.prepare("SELECT last_insert_rowid() as id").get() as { id: number };
    return { id: lastId.id, run_id: runId, at, agent, event, key, detail };
  }

  function getLog(runId: string, afterId: number): LogEntry[] {
    return getLogStmt.all(runId, afterId) as LogEntry[];
  }

  function finishRun(runId: string): void {
    const finishedAt = new Date().toISOString();
    finishRunStmt.run(finishedAt, runId);
  }

  function close(): void {
    db.close();
  }

  return {
    startRun,
    getActiveRun,
    resumeRun,
    isDone,
    markDone,
    recordFixAttempt,
    setVerdict,
    listUpgrades,
    addLog,
    getLog,
    finishRun,
    close,
    // Expose for testing
    _db: db,
    _insertUpgrade: insertUpgradeStmt
  } as Store & { _db: DatabaseSync; _insertUpgrade: any };
}

export function addUpgrade(store: Store & { _insertUpgrade: any }, runId: string, name: string, from_version: string, to_version: string): void {
  store._insertUpgrade.run(runId, name, from_version, to_version);
}