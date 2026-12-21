/**
 * Loads the Morning Report and its run log.
 * A failed request is reported as a failure. Sample data is only ever shown when
 * the address asks for it (?sample=...) or in a demo build, and is always labelled.
 */
import type { MorningReport, RunLogLine } from "../types/report";
import { sampleNights, type SampleName } from "../mocks/sampleNights";

/** Empty means "same address as this page", which is how the API serves it in production. */
const API_BASE = (import.meta.env.VITE_API_BASE ?? "").replace(/\/+$/, "");
const IS_DEMO = import.meta.env.VITE_DEMO === "true";
const TIMEOUT_MS = 8000;

export type LoadResult =
  | { kind: "ready"; report: MorningReport; log: RunLogLine[]; sample: SampleName | null }
  | { kind: "not-found" }
  | { kind: "unreachable" };

/** Reads the run id from /r/:runId. Any other address means the latest night. */
export function readRunId(pathname: string): string {
  const match = pathname.match(/\/r\/([^/]+)\/?$/);
  return match ? decodeURIComponent(match[1]) : "latest";
}

/** Reads ?sample=name. A demo build falls back to the mixed night. */
export function readSampleName(search: string): SampleName | null {
  const requested = new URLSearchParams(search).get("sample");
  if (requested && requested in sampleNights) return requested as SampleName;
  return IS_DEMO ? "example" : null;
}

/** Fetches JSON and gives up after a few seconds so nobody waits on a dead server. */
async function fetchJson(path: string): Promise<Response> {
  return fetch(`${API_BASE}${path}`, {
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
