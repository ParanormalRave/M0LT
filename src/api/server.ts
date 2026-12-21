import express, { type Request, type Response, type NextFunction } from "express";
import cors from "cors";
import fs from "fs";
import path from "path";
import { fileURLToPath, pathToFileURL } from "url";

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

// Load mock report
const mockReportPath = path.join(__dirname, "mock-report.json");
const mockReport = JSON.parse(fs.readFileSync(mockReportPath, "utf-8"));

const runSummary = {
  runId: mockReport.runId,
  project: mockReport.project,
  startedAt: mockReport.startedAt,
  finishedAt: mockReport.finishedAt,
  headline: mockReport.headline
};

// Sample log lines
const sampleLogs = [
  { id: 1, at: "2026-12-19T01:00:00+01:00", agent: "Scout", event: "started", key: "scout_start", detail: "Scanning manifest" },
  { id: 2, at: "2026-12-19T01:00:05+01:00", agent: "Scout", event: "completed", key: "scout_done", detail: "Found 5 outdated packages" },
  { id: 3, at: "2026-12-19T01:00:10+01:00", agent: "Sentry", event: "started", key: "sentry_start", detail: "Checking OSV for vulnerabilities" },
  { id: 4, at: "2026-12-19T01:00:20+01:00", agent: "Sentry", event: "completed", key: "sentry_done", detail: "Found 1 CVE in axios" },
  { id: 5, at: "2026-12-19T01:01:00+01:00", agent: "Tester", event: "started", key: "tester_start", detail: "Testing axios upgrade" },
  { id: 6, at: "2026-12-19T01:05:00+01:00", agent: "Tester", event: "completed", key: "tester_done", detail: "axios upgrade passed" },
  { id: 7, at: "2026-12-19T01:06:00+01:00", agent: "Tester", event: "started", key: "tester_start", detail: "Testing express upgrade" },
  { id: 8, at: "2026-12-19T01:10:00+01:00", agent: "Tester", event: "failed", key: "tester_failed", detail: "express upgrade broke 2 tests" },
  { id: 9, at: "2026-12-19T01:11:00+01:00", agent: "Fixer", event: "started", key: "fixer_start", detail: "Tirion fixing express" },
  { id: 10, at: "2026-12-19T01:15:00+01:00", agent: "Fixer", event: "completed", key: "fixer_done", detail: "Express fix passed tests and SonarQube gate" }
];

// Health check
app.get("/health", (_req: Request, res: Response) => {
  res.json({ ok: true });
});

// Get all runs
app.get("/api/runs", (_req: Request, res: Response) => {
  res.json([runSummary]);
});

// Get latest run
app.get("/api/runs/latest", (_req: Request, res: Response) => {
  res.json(runSummary);
});

// Get run by ID
app.get("/api/runs/:runId", (req: Request, res: Response) => {
  if (req.params.runId !== mockReport.runId) {
    return res.status(404).json({ error: "run not found" });
  }
  res.json(runSummary);
});

// Get upgrades for a run
app.get("/api/runs/:runId/upgrades", (req: Request, res: Response) => {
  if (req.params.runId !== mockReport.runId) {
    return res.status(404).json({ error: "run not found" });
  }
  res.json(mockReport.upgrades);
});

// Get logs for a run with optional after parameter
app.get("/api/runs/:runId/log", (req: Request, res: Response) => {
  if (req.params.runId !== mockReport.runId) {
    return res.status(404).json({ error: "run not found" });
  }
  const after = req.query.after ? Number.parseInt(req.query.after as string, 10) : 0;
  const filtered = sampleLogs.filter(log => log.id > after);
  res.json(filtered);
});

// Get latest report
app.get("/api/reports/latest", (_req: Request, res: Response) => {
  res.json(mockReport);
});

// Get report by run ID
app.get("/api/reports/:runId", (req: Request, res: Response) => {
  if (req.params.runId !== mockReport.runId) {
    return res.status(404).json({ error: "run not found" });
  }
  res.json(mockReport);
});

// 404 handler for unknown routes
app.use((_req: Request, res: Response) => {
  res.status(404).json({ error: "not found" });
});

// Error handler
app.use((_err: Error, _req: Request, res: Response, _next: NextFunction) => {
  res.status(500).json({ error: "internal server error" });
});

export { app, mockReport, runSummary, sampleLogs };

// Only start server when run directly, not when imported
if (pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  app.listen(PORT, () => {
    console.log(`Mock API server running on http://localhost:${PORT}`);
  });
}