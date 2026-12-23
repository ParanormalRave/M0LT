/**
 * Loads the Morning Report and its run log.
 * A failed request is reported as a failure. Sample data is only ever shown when
 * the address asks for it (?sample=...) or in a demo build, and is always labelled.
 */
import type { MorningReport, RunLogLine } from "../types/report";
import { sampleNights, type SampleName } from "../mocks/sampleNights";

/** Empty means "same address as this page", which is how the API serves it in production. */
function trimTrailingSlashes(value: string): string {
  let end = value.length;
  while (end > 0 && value[end - 1] === "/") end--;
  return value.slice(0, end);
}
const API_BASE = trimTrailingSlashes(import.meta.env.VITE_API_BASE ?? "");
const IS_DEMO = import.meta.env.VITE_DEMO === "true";
/** Static build (Vercel): the report files are exported into /data, so no API server is needed. */
const IS_STATIC = import.meta.env.VITE_STATIC === "true";

/** /api/reports/latest -> /data/reports/latest.json, /api/runs/<id>/log -> /data/runs/<id>/log.json */
function staticPath(path: string): string {
  return `/data${path.slice("/api".length)}.json`;
}
const TIMEOUT_MS = 8000;

export type LoadResult =
  | { kind: "ready"; report: MorningReport; log: RunLogLine[]; sample: SampleName | null }
  | { kind: "not-found" }
  | { kind: "unreachable" };

/** Reads the run id from /r/:runId. Any other address means the latest night. */
const RUN_ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;

/** Reads the run id from /r/:runId. Anything else, or a strange id, means the latest night. */
export function readRunId(pathname: string): string {
  const parts = pathname.split("/").filter(Boolean);
  if (parts.length !== 2 || parts[0] !== "r") return "latest";
  try {
    const id = decodeURIComponent(parts[1]);
    return RUN_ID_PATTERN.test(id) ? id : "latest";
  } catch {
    return "latest";
  }
}

/** Reads ?sample=name. A demo build falls back to the mixed night. */
export function readSampleName(search: string): SampleName | null {
  const requested = new URLSearchParams(search).get("sample");
  if (requested && requested in sampleNights) return requested as SampleName;
  return IS_DEMO ? "example" : null;
}

/** Fetches JSON and gives up after a few seconds so nobody waits on a dead server. */
async function fetchJson(path: string): Promise<Response> {
  if (!/^\/api\/[A-Za-z0-9_/-]+$/.test(path)) throw new Error("Refusing an unexpected API path");
  return fetch(IS_STATIC ? staticPath(path) : `${API_BASE}${path}`, {
    headers: { accept: "application/json" },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
}

/** The log only adds detail to one card, so a failure here leaves it empty. */
async function loadRunLog(runId: string): Promise<RunLogLine[]> {
  try {
    const response = await fetchJson(`/api/runs/${encodeURIComponent(runId)}/log`);
    const lines: unknown = response.ok ? await response.json() : [];
    return Array.isArray(lines) ? (lines as RunLogLine[]) : [];
  } catch {
    return [];
  }
}

/** Loads one night, either from the API or from a named sample. */
export async function loadNight(runId: string, sample: SampleName | null): Promise<LoadResult> {
  if (sample) return { kind: "ready", ...sampleNights[sample], sample };
  try {
    const response = await fetchJson(`/api/reports/${encodeURIComponent(runId)}`);
    if (response.status === 404) return { kind: "not-found" };
    if (!response.ok) return { kind: "unreachable" };
    const report = (await response.json()) as MorningReport;
    return { kind: "ready", report, log: await loadRunLog(report.runId), sample: null };
  } catch {
    return { kind: "unreachable" };
  }
}
