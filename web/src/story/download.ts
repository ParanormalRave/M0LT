/**
 * The whole report as a file to keep: Markdown for the repo or a wiki, PDF to read or print.
 * Both say the same things as the cards, and leave out what the report doesn't record.
 */
import type { MorningReport, Upgrade, Verdict } from "../types/report";
import { countOf, crewOf, hasRealTimes, nightSentence, testWords, untestedCount, urgentAdvice } from "./night";
import { ageInWords, clockTime, shortDate, workTime } from "./format";
import { verdictLooks, verdictOrder } from "./verdicts";

/** Section titles, most serious first. */
export const sectionTitles: Record<Verdict, string> = {
  URGENT: "Urgent: security holes",
  BREAKS: "Couldn't be fixed",
  REVIEW: "Needs a look",
  FIXED: "Fixed by Tirion",
  SAFE: "Safe to merge",
};

/** One line saying when the night ran. */
function whenLine(report: MorningReport): string {
  const end = report.finishedAt ? ` to ${clockTime(report.finishedAt)}` : ", still running";
  return `${shortDate(report.startedAt)}, ${clockTime(report.startedAt)}${end} (${report.hoursUnattended} hours unattended)`;
}

/** The facts about one upgrade, as short lines. Missing facts are left out. */
export function upgradeFacts(upgrade: Upgrade): string[] {
  const facts: string[] = [];
  if (upgrade.cve) facts.push(`Security hole: ${upgrade.cve.id}, ${upgrade.cve.severity.toLowerCase()}${upgrade.cve.fixedIn ? `, fixed since ${upgrade.cve.fixedIn}` : ""}`);
  const tests = testWords(upgrade);
  if (tests) facts.push(`Tests: ${tests}`);
  if (upgrade.fixAttempts > 0) facts.push(`Fix attempts: ${upgrade.fixAttempts}`);
  if (upgrade.fix?.sonarGate) facts.push(`SonarQube gate: ${upgrade.fix.sonarGate.toLowerCase()}`);
  if (upgrade.fix && upgrade.fix.linesAdded + upgrade.fix.linesRemoved > 0) facts.push(`Patch: ${upgrade.fix.linesAdded} lines in, ${upgrade.fix.linesRemoved} out`);
  if (upgrade.fix?.branch) facts.push(`Branch: ${upgrade.fix.branch}`);
  if (upgrade.verdict === "URGENT") facts.push(urgentAdvice(upgrade));
  if (upgrade.reason) facts.push(upgrade.reason);
  return facts;
}

/** Links for one upgrade, as [label, address] pairs. */
function upgradeLinks(upgrade: Upgrade): [string, string][] {
  const links: [string, string][] = [];
  if (upgrade.cve) links.push([`Read about ${upgrade.cve.id}`, `https://osv.dev/vulnerability/${encodeURIComponent(upgrade.cve.id)}`]);
  if (upgrade.fix?.compareUrl) links.push(["Review the patch", upgrade.fix.compareUrl]);
  if (upgrade.changelog) links.push(["What changed", upgrade.changelog]);
  return links;
}

/** What the crew did, as rows of name, job and work. */
function crewRows(report: MorningReport): [string, string, string][] {
  const crew = crewOf(report);
  const timed = hasRealTimes(crew);
  return crew.map((agent) => [agent.name, agent.role, timed ? workTime(agent.ms) : countOf(agent.steps, "step")]);
}

const restartLine = (report: MorningReport) =>
  report.restartsSurvived === 0 ? "No restarts." : `Survived ${countOf(report.restartsSurvived, "restart")} without doing any work twice.`;

const fileName = (report: MorningReport, extension: string) =>
  `m0lt-morning-report-${report.startedAt.slice(0, 10)}-${report.runId}.${extension}`.replace(/[^\w.-]+/g, "-");

/** The report as Markdown. */
export function reportMarkdown(report: MorningReport, pageUrl: string): string {
  const lines: string[] = [
    "# M0LT Morning Report", "",
    `**${report.project}**  `, `${whenLine(report)}`, "",
    `> ${nightSentence(report)}`, "",
    "| Result | Upgrades |", "| --- | --- |",
    ...verdictOrder.map((verdict) => `| ${sectionTitles[verdict]} | ${report.upgrades.filter((item) => item.verdict === verdict).length} |`),
  ];
  if (untestedCount(report) > 0) lines.push(`| Not tested yet | ${untestedCount(report)} |`);
  if (report.cveCheck === "failed") lines.push("", "**Warning:** the security check didn't work last night, so security holes may be missing.");

  for (const verdict of verdictOrder) {
    const upgrades = report.upgrades.filter((item) => item.verdict === verdict);
    if (upgrades.length === 0) continue;
    lines.push("", `## ${sectionTitles[verdict]}`, "");
    for (const upgrade of upgrades) {
      lines.push(`### ${upgrade.name}: ${upgrade.from} to ${upgrade.to}`, "");
      upgradeFacts(upgrade).forEach((fact) => lines.push(`- ${fact}`));
      upgradeLinks(upgrade).forEach(([label, url]) => lines.push(`- [${label}](${url})`));
      if (verdict === "SAFE") lines.push(`- Install: \`npm install ${upgrade.name}@${upgrade.to}\``);
      lines.push("");
    }
  }
  const untested = report.upgrades.filter((item) => item.verdict === null);
  if (untested.length > 0) {
    lines.push("## Not tested yet", "");
    untested.forEach((upgrade) => lines.push(`- ${upgrade.name}: ${upgrade.from} to ${upgrade.to}`));
    lines.push("");
  }
  const crew = crewRows(report);
  if (crew.length > 0) {
    lines.push("## The night shift", "", "| Agent | Job | Work |", "| --- | --- | --- |", ...crew.map((row) => `| ${row.join(" | ")} |`), "");
  }
  lines.push(restartLine(report));
  if (report.oldest) lines.push(`Oldest package still in use: ${report.oldest.name} ${report.oldest.version}, ${ageInWords(report.oldest.ageDays)} old.`);
  lines.push("", "---", `Made by M0LT from run \`${report.runId}\`. [Open the report](${pageUrl})`, "");
  return lines.join("\n").replace(/\n{3,}/g, "\n\n");
}

function saveFile(name: string, contents: Blob) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(contents);
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(link.href), 4000);
}

export function downloadMarkdown(report: MorningReport) {
  saveFile(fileName(report, "md"), new Blob([reportMarkdown(report, window.location.href)], { type: "text/markdown;charset=utf-8" }));
}

/** Turns "#D21F3C" into [210, 31, 60]. */
const rgb = (hex: string): [number, number, number] => [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16)) as [number, number, number];

/** The report as an A4 PDF, in the same colours as the cards. Loaded only when asked for. */
export async function downloadPdf(report: MorningReport) {
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({ unit: "pt", format: "a4" });
  const width = doc.internal.pageSize.getWidth();
  const height = doc.internal.pageSize.getHeight();
  const edge = 48;
  const text = width - edge * 2;
  let y = 0;

  const roomFor = (needed: number) => {
    if (y + needed <= height - edge) return;
    doc.addPage();
    y = edge;
  };
  const write = (words: string, size: number, style: "normal" | "bold" = "normal", colour = "#1B1F33", indent = 0) => {
    doc.setFont("helvetica", style).setFontSize(size).setTextColor(...rgb(colour));
    const wrapped: string[] = doc.splitTextToSize(words, text - indent);
    for (const line of wrapped) {
      roomFor(size * 1.35);
      doc.text(line, edge + indent, y + size);
      y += size * 1.35;
    }
  };

  // Header
  doc.setFillColor(...rgb("#0F1533")).rect(0, 0, width, 118, "F");
  doc.setFont("helvetica", "bold").setFontSize(26).setTextColor(255, 255, 255).text("M0LT Morning Report", edge, 56);
  doc.setFont("helvetica", "normal").setFontSize(12).setTextColor(...rgb("#C9CFEA"));
  doc.text(report.project, edge, 80).text(whenLine(report), edge, 98);
  y = 140;
  write(nightSentence(report), 15, "bold");
  y += 8;
  if (report.cveCheck === "failed") { write("Warning: the security check didn't work last night, so security holes may be missing.", 11, "bold", "#B0122B"); y += 6; }

  // At a glance: one coloured block per result
  const blocks = verdictOrder.map((verdict) => ({ verdict, count: report.upgrades.filter((item) => item.verdict === verdict).length }));
  const blockWidth = (text - 4 * 8) / 5;
  blocks.forEach(({ verdict, count }, index) => {
    const look = verdictLooks[verdict];
    const x = edge + index * (blockWidth + 8);
    doc.setFillColor(...rgb(look.paper)).roundedRect(x, y, blockWidth, 58, 4, 4, "F");
    doc.setTextColor(...rgb(look.ink)).setFont("helvetica", "bold").setFontSize(22).text(String(count), x + 10, y + 28);
    doc.setFont("helvetica", "normal").setFontSize(9.5).text(look.meaning, x + 10, y + 46);
  });
  y += 82;

  for (const verdict of verdictOrder) {
    const upgrades = report.upgrades.filter((item) => item.verdict === verdict);
    if (upgrades.length === 0) continue;
    const look = verdictLooks[verdict];
    roomFor(70);
    doc.setFillColor(...rgb(look.paper)).rect(edge, y, text, 28, "F");
    doc.setTextColor(...rgb(look.ink)).setFont("helvetica", "bold").setFontSize(13).text(`${sectionTitles[verdict]} (${upgrades.length})`, edge + 10, y + 19);
    y += 40;
    for (const upgrade of upgrades) {
      roomFor(40);
      write(`${upgrade.name}   ${upgrade.from} to ${upgrade.to}`, 12.5, "bold");
      upgradeFacts(upgrade).forEach((fact) => write(fact, 10.5, "normal", "#2D3352", 12));
      if (verdict === "SAFE") write(`npm install ${upgrade.name}@${upgrade.to}`, 10, "normal", "#4A5070", 12);
      for (const [label, url] of upgradeLinks(upgrade)) {
        roomFor(16);
        doc.setFont("helvetica", "normal").setFontSize(10.5).setTextColor(...rgb("#1F5FE0"));
        doc.textWithLink(label, edge + 12, y + 10.5, { url });
        y += 15;
      }
      y += 10;
    }
    y += 6;
  }

  const untested = report.upgrades.filter((item) => item.verdict === null);
  if (untested.length > 0) {
    roomFor(50);
    write("Not tested yet", 13, "bold");
    untested.forEach((upgrade) => write(`${upgrade.name}   ${upgrade.from} to ${upgrade.to}`, 10.5, "normal", "#2D3352", 12));
    y += 10;
  }

  const crew = crewRows(report);
  if (crew.length > 0) {
    roomFor(60 + crew.length * 18);
    write("The night shift", 13, "bold");
    y += 4;
    for (const [name, role, work] of crew) {
      doc.setFont("helvetica", "normal").setFontSize(10.5);
      const roleLines: string[] = doc.splitTextToSize(role, text - 90 - 70);
      roomFor(14 * roleLines.length + 6);
      doc.setFont("helvetica", "bold").setTextColor(...rgb("#1B1F33")).text(name, edge, y + 10.5);
      doc.setFont("helvetica", "normal").setTextColor(...rgb("#2D3352")).text(roleLines, edge + 90, y + 10.5, { lineHeightFactor: 1.3 });
      doc.text(work, edge + text, y + 10.5, { align: "right" });
      y += 14 * roleLines.length + 6;
    }
    y += 6;
  }
  write(restartLine(report), 10.5, "normal", "#2D3352");
  if (report.oldest) write(`Oldest package still in use: ${report.oldest.name} ${report.oldest.version}, ${ageInWords(report.oldest.ageDays)} old.`, 10.5, "normal", "#2D3352");

  // Footer on every page
  const pages = doc.getNumberOfPages();
  for (let page = 1; page <= pages; page++) {
    doc.setPage(page).setFont("helvetica", "normal").setFontSize(8.5).setTextColor(...rgb("#7A809E"));
    doc.text(`M0LT, run ${report.runId}`, edge, height - 22);
    doc.text(`Page ${page} of ${pages}`, width - edge, height - 22, { align: "right" });
  }
  doc.save(fileName(report, "pdf"));
}
