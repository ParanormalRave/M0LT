import { createStore } from "../store/db.ts";

export interface UpgradeRow {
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

export interface RunRow {
  id: string;
  project: string;
  status: "running" | "finished" | "failed";
  started_at: string;
  finished_at: string | null;
  restarts: number;
}

export interface MorningReport {
  runId: string;
  project: string;
  startedAt: string;
  finishedAt: string;
  hoursUnattended: number;
  restartsSurvived: number;
  headline: string;
  totals: {
    dependencies: number;
    outdated: number;
    safe: number;
    fixed: number;
    review: number;
    breaks: number;
    urgent: number;
  };
  oldest: { name: string; version: string; ageDays: number } | null;
  upgrades: Array<{
    name: string;
    from: string;
    to: string;
    verdict: "SAFE" | "FIXED" | "REVIEW" | "BREAKS" | "URGENT" | null;
    cve: { id: string; severity: string; fixedIn: string } | null;
    fixAttempts: number;
    testsPassed: number | null;
    testsTotal: number | null;
    fix: {
      by: string;
      branch: string | null;
      sonarGate: "PASSED" | "FAILED" | null;
      linesAdded: number;
      linesRemoved: number;
      compareUrl: string | null;
    } | null;
    changelog: string | null;
    reason: string | null;
  }>;
  agents: Array<{
    name: string;
    role: string;
    steps: number;
    ms: number;
  }>;
}

function generateHeadline(totals: MorningReport["totals"]): string {
  const parts: string[] = [];
  if (totals.urgent > 0) parts.push(`${totals.urgent} urgent`);
  if (totals.fixed > 0) parts.push(`${totals.fixed} fixed`);
  if (totals.safe > 0) parts.push(`${totals.safe} safe`);
  if (totals.review > 0) parts.push(`${totals.review} review`);
  if (totals.breaks > 0) parts.push(`${totals.breaks} breaks`);

  if (parts.length === 0) {
    return "All dependencies up to date";
  }

  return `${parts.join(", ")} while you slept`;
}

function truncate(str: string, maxLen: number): string {
  if (str.length <= maxLen) return str;
  return str.slice(0, maxLen - 1) + "\u2026";
}

function truncateFields(
  obj: Record<string, string>,
  maxTotal: number,
): Record<string, string> {
  let total = Object.values(obj).reduce((sum, v) => sum + v.length, 0);
  if (total <= maxTotal) return obj;

  const keys = Object.keys(obj);
  const result: Record<string, string> = { ...obj };
  let i = 0;
  while (total > maxTotal && i < keys.length) {
    const key = keys[i];
    const excess = total - maxTotal;
    const newLen = Math.max(1, result[key].length - excess - 1);
    result[key] = truncate(result[key], newLen);
    total = Object.values(result).reduce((sum, v) => sum + v.length, 0);
    i++;
  }
  return result;
}

export async function buildReport(
  dbPath: string,
  runId: string,
): Promise<MorningReport> {
  const store = createStore(dbPath);

  try {
    // Get run info
    const run = store._db
      .prepare("SELECT * FROM runs WHERE id = ?")
      .get(runId) as RunRow | undefined;
    if (!run) {
      throw new Error(`Run ${runId} not found`);
    }

    // Get upgrades
    const upgrades = store.listUpgrades(runId);

    // Count totals
    const totals = {
      dependencies: 0,
      outdated: upgrades.length,
      safe: 0,
      fixed: 0,
      review: 0,
      breaks: 0,
      urgent: 0,
    };

    for (const u of upgrades) {
      if (u.verdict === "SAFE") totals.safe++;
      else if (u.verdict === "FIXED") totals.fixed++;
      else if (u.verdict === "REVIEW") totals.review++;
      else if (u.verdict === "BREAKS") totals.breaks++;
      else if (u.verdict === "URGENT") totals.urgent++;
    }

    // Calculate hours unattended
    const startedAt = new Date(run.started_at).getTime();
    const finishedAt = run.finished_at
      ? new Date(run.finished_at).getTime()
      : Date.now();
    const hoursUnattended =
      Math.round(((finishedAt - startedAt) / (1000 * 60 * 60)) * 10) / 10;

    // Get logs for agent stats
    const logs = store.getLog(runId, 0);
    const agentStats = new Map<
      string,
      { steps: number; ms: number; role: string }
    >();

    const roleMap: Record<string, string> = {
      scout: "reads the manifest and finds newer stable versions",
      sentry: "checks each package against OSV for known vulnerabilities",
      tester: "tests each upgrade in a clean Podman sandbox",
      fixer: "asks Tirion to fix broken upgrades and checks the SonarQube gate",
      herald: "writes the Morning Report and posts it to Discord",
      system: "starts, resumes and finishes the run",
    };
    const stepStarts = new Map<string, number>();

    for (const log of logs) {
      if (!agentStats.has(log.agent)) {
        agentStats.set(log.agent, {
          steps: 0,
          ms: 0,
          role: roleMap[log.agent.toLowerCase()] ?? "unknown",
        });
      }
      const stats = agentStats.get(log.agent)!;
      const dot = log.key.lastIndexOf(".");
      const step = `${log.agent}|${dot === -1 ? log.key : log.key.slice(0, dot)}`;
      const at = Date.parse(log.at);

      if (log.event === "started") {
        stats.steps++;
        stepStarts.set(step, at);
      } else if (log.event === "completed" || log.event === "failed") {
        const began = stepStarts.get(step);
        if (began !== undefined && !Number.isNaN(at)) {
          stats.ms += Math.max(0, at - began);
          stepStarts.delete(step);
        }
      }
    }

    // Build upgrades array with full detail
    const reportUpgrades = upgrades.map((u) => ({
      name: u.name,
      from: u.from_version,
      to: u.to_version,
      verdict: u.verdict,
      cve: null,
      fixAttempts: u.fix_attempts,
      testsPassed: null,
      testsTotal: null,
      fix: u.fix_branch
        ? {
            by: "tirion",
            branch: u.fix_branch,
            sonarGate:
              u.sonar_gate === "PASSED"
                ? "PASSED"
                : u.sonar_gate === "FAILED"
                  ? "FAILED"
                  : null,
            linesAdded: 0,
            linesRemoved: 0,
            compareUrl: u.fix_branch
              ? `https://github.com/${run.project}/compare/main...${u.fix_branch}`
              : null,
          }
        : null,
      changelog: null,
      reason: u.detail,
    }));

    const oldest = null;

    const agents = Array.from(agentStats.entries()).map(
      ([name, { steps, ms, role }]) => ({
        name,
        role,
        steps,
        ms,
      }),
    );

    const report: MorningReport = {
      runId: run.id,
      project: run.project,
      startedAt: run.started_at,
      finishedAt: run.finished_at ?? new Date().toISOString(),
      hoursUnattended,
      restartsSurvived: run.restarts,
      headline: generateHeadline(totals),
      totals,
      oldest,
      upgrades: reportUpgrades,
      agents,
    };

    return report;
  } finally {
    store.close();
  }
}

export interface PostDiscordOptions {
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  retryDelayMs?: number;
  reportUrl?: string;
}

export async function postDiscord(
  report: MorningReport,
  webhookUrl: string,
  options: PostDiscordOptions = {},
): Promise<void> {
  // Build description
  const descParts = [];
  descParts.push(
    `${report.project} \u00b7 ${report.hoursUnattended}h unattended \u00b7 survived ${report.restartsSurvived} restart${report.restartsSurvived !== 1 ? "s" : ""}`,
  );

  if (options.reportUrl) {
    descParts.push("");
    descParts.push(
      `[Open the full Morning Report \u2192](${options.reportUrl})`,
    );
  }
  const description = descParts.join("\n");

  // Build verdict line - only show non-zero counts, URGENT first
  const verdictParts = [];
  if (report.totals.urgent > 0)
    verdictParts.push(`\u{1F534} ${report.totals.urgent} urgent`);
  if (report.totals.fixed > 0)
    verdictParts.push(`\u{1F7E2} ${report.totals.fixed} fixed`);
  if (report.totals.review > 0)
    verdictParts.push(`\u{1F7E1} ${report.totals.review} review`);
  if (report.totals.breaks > 0)
    verdictParts.push(`\u{26AB} ${report.totals.breaks} breaks`);
  if (report.totals.safe > 0)
    verdictParts.push(`\u{1F535} ${report.totals.safe} safe`);
  const verdictLine = verdictParts.join(" \u00b7 ");

  // Build upgrade details
  const upgradeFields = report.upgrades
    .filter((u) => u.verdict)
    .slice(0, 10)
    .map((u) => {
      const emoji =
        u.verdict === "URGENT"
          ? "\u{1F534}"
          : u.verdict === "FIXED"
            ? "\u{1F7E2}"
            : u.verdict === "SAFE"
              ? "\u{1F535}"
              : u.verdict === "REVIEW"
                ? "\u{1F7E1}"
                : "\u{26AB}";
      let line1 = `${emoji} **${u.name}** \`${u.from} \u2192 ${u.to}\` \u00b7 ${u.verdict}`;
      let line2 = "";

      switch (u.verdict) {
        case "URGENT":
          if (u.cve) {
            line2 = `\u21b3 ${u.cve.id} (${u.cve.severity})`;
            if (u.cve.fixedIn) line2 += ` \u00b7 fixed in ${u.cve.fixedIn}`;
          }
          break;
        case "FIXED":
          if (u.fix) {
            line2 = `\u21b3 fixed by Tirion`;
            if (u.fix.sonarGate === "PASSED") line2 += ` \u00b7 gate PASSED`;
            if (u.fix.compareUrl)
              line2 += ` \u00b7 [view diff](${u.fix.compareUrl})`;
          }
          break;
        case "BREAKS":
          if (u.testsTotal !== null && u.testsPassed !== null) {
            const failed = u.testsTotal - u.testsPassed;
            line2 = `\u21b3 ${failed} tests fail`;
            if (u.fixAttempts > 0)
              line2 += ` \u00b7 Tirion tried ${u.fixAttempts}\u00d7`;
          }
          break;
        case "REVIEW":
          if (u.reason) {
            // Truncate at last whole word before 80 chars, then add \u2026
            const maxLen = 80;
            if (u.reason.length > maxLen) {
              const truncated = u.reason.slice(0, maxLen);
              const lastSpace = truncated.lastIndexOf(" ");
              line2 = `\u21b3 ${lastSpace > 0 ? truncated.slice(0, lastSpace) : truncated}\u2026`;
            } else {
              line2 = `\u21b3 ${u.reason}`;
            }
          }
          break;
        case "SAFE":
          line2 = `\u21b3 all tests pass`;
          break;
      }

      return line2 ? `${line1}\n${line2}` : line1;
    })
    .join("\n\n");

  // Build fields with spacer
  const fields: Array<{ name: string; value: string; inline?: boolean }> = [];

  // Verdicts section
  if (verdictLine) {
    fields.push({
      name: "Verdicts",
      value: truncate(verdictLine, 1024),
      inline: false,
    });
  }

  // Single spacer between sections
  if (verdictLine && upgradeFields) {
    fields.push({ name: "\u200b", value: "\u200b", inline: false });
  }

  // Upgrades section
  if (upgradeFields) {
    fields.push({
      name: "Upgrades",
      value: truncate(upgradeFields, 1024),
      inline: false,
    });
  }

  // Build payload
  const payload = {
    embeds: [
      {
        title: truncate(report.headline, 256),
        url: options.reportUrl,
        description: truncate(description, 4096),
        color:
          report.totals.urgent > 0
            ? 0xff0000
            : report.totals.fixed > 0
              ? 0x00ff00
              : 0x0000ff,
        fields,
        timestamp: new Date().toISOString(),
        footer: {
          text: "M0LT Morning Report \u00b7 tested in Podman \u00b7 checked by SonarQube",
        },
      },
    ],
  };

  // Check total size
  const payloadStr = JSON.stringify(payload);
  if (payloadStr.length > 6000) {
    // Truncate fields to fit
    const maxFieldsLen =
      6000 - (payloadStr.length - JSON.stringify(fields).length);
    const truncatedFields = truncateFields(
      Object.fromEntries(fields.map((f) => [f.name, f.value])),
      maxFieldsLen,
    );
    payload.embeds[0].fields = fields.map((f) => ({
      ...f,
      value: truncatedFields[f.name] ?? f.value,
    }));
  }

  const {
    fetchImpl = globalThis.fetch,
    timeoutMs = 10000,
    retryDelayMs = 1000,
  } = options;

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetchImpl(webhookUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    clearTimeout(timeoutId);

    if (response.status === 429) {
      const retryAfter = response.headers.get("retry-after");
      const waitMs = retryAfter
        ? Number.parseInt(retryAfter, 10) * 1000
        : retryDelayMs;
      await new Promise((r) => setTimeout(r, waitMs));

      // Retry once
      const retryResponse = await fetchImpl(webhookUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      if (!retryResponse.ok) {
        throw new Error(
          `Discord webhook failed after retry: ${retryResponse.status} ${retryResponse.statusText}`,
        );
      }
      return;
    }

    if (!response.ok) {
      throw new Error(
        `Discord webhook failed: ${response.status} ${response.statusText}`,
      );
    }
  } catch (error) {
    clearTimeout(timeoutId);
    if (error instanceof Error && error.name === "AbortError") {
      throw new Error(`Discord webhook timeout after ${timeoutMs}ms`);
    }
    throw error;
  } finally {
    clearTimeout(timeoutId);
  }
}
