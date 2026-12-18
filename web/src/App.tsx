import { useEffect, useState } from "react";
import { fetchReport, fetchRunLog, parseMockParam, parseRoute } from "./api/report";

/**
 * TEMPORARY debug view (phase 2/3 scaffold).
 * Replaced in phase 3 by the real loading / not-found / error states and
 * StoryShell — see PART C7. Exists only to prove route → fetch → fallback.
 */
export default function App() {
  const { runId } = parseRoute(window.location.pathname);
  const mock = parseMockParam(window.location.search);
  const [dump, setDump] = useState("loading…");

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const reportResult = await fetchReport(runId, { mock });
      let logLine = "";
      if (reportResult.status === "ok") {
        const logResult = await fetchRunLog(reportResult.report.runId, { mock });
        logLine = `\nlog: ${logResult.status}${
          logResult.status === "ok"
            ? ` (${logResult.lines.length} lines, ${logResult.source})`
            : ""
        }`;
      }
      if (!cancelled) {
        setDump(
          `${JSON.stringify(reportResult, null, 2)}${logLine}\nroute runId: ${runId}\nmock param: ${mock ?? "none"}`,
        );
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [runId, mock]);

  return <pre>{dump}</pre>;
}
