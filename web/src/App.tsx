import { useEffect, useState } from "react";
import { fetchReport, parseMockParam, parseRoute } from "./api/report";
import type { MorningReport, RunLogLine } from "./types/report";
import { fetchRunLog } from "./api/report";

interface State {
  report: MorningReport | null;
  log: RunLogLine[];
  source?: "api" | "mock";
  error?: string;
}

/**
 * TEMPORARY debug view for the scaffold phase (phase 2).
 * Replaced by StoryShell + the card components in phases 3-4 — delete this
 * dump when the shell lands; it exists only to prove route → fetch → mock
 * fallback works end to end.
 */
export default function App() {
  const { runId } = parseRoute(window.location.pathname);
  const mock = parseMockParam(window.location.search);
  const [state, setState] = useState<State>({ report: null, log: [] });

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const { report, source } = await fetchReport(runId, { mock });
        const log = await fetchRunLog(report.runId);
        if (!cancelled) setState({ report, log, source });
      } catch (error) {
        if (!cancelled) {
          setState({
            report: null,
            log: [],
            error: error instanceof Error ? error.message : String(error),
          });
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [runId, mock]);

  if (state.error) return <pre>{`error: ${state.error}`}</pre>;
  if (!state.report) return <pre>loading…</pre>;

  return (
    <pre>
      {`source: ${state.source}\nrunId: ${runId} (route) / ${state.report.runId} (report)\nmock: ${mock ?? "none"}\n\n`}
      {JSON.stringify(state.report, null, 2)}
      {`\n\nlog lines: ${state.log.length}`}
    </pre>
  );
}
