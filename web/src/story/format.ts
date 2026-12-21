/** Turns raw values into words people read. Times use the reader's own time zone. */

/** "ParanormalRave/sample-node-app" becomes "sample-node-app". */
export function projectName(project: string): string {
  return project.split("/").pop() || project;
}

/** "ParanormalRave/sample-node-app" becomes "ParanormalRave". Null when no owner is given. */
export function ownerName(project: string): string | null {
  const parts = project.replace(/^(https?:\/\/)?(www\.)?github\.com\//i, "").split("/").filter(Boolean);
  return parts.length >= 2 ? parts[0] : null;
}

/** "Sat 19 Dec" */
export function shortDate(isoTime: string, timeZone?: string): string {
  return new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone })
    .format(new Date(isoTime)).replace(",", "");
}

/** "01:00" */
export function clockTime(isoTime: string, timeZone?: string): string {
  return new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", timeZone }).format(new Date(isoTime));
}

/** How long nobody touched anything. Short runs are given in minutes, so 0.4 hours never shows. */
export function timeAlone(hours: number, startedAt: string, finishedAt: string | null): { amount: number; unit: string } {
  if (hours >= 1) return { amount: hours, unit: hours === 1 ? "hour" : "hours" };
  const measured = finishedAt ? (Date.parse(finishedAt) - Date.parse(startedAt)) / 60_000 : Number.NaN;
  const amount = Math.max(1, Math.round(measured > 0 && measured < 60 ? measured : hours * 60));
  return { amount, unit: amount === 1 ? "minute" : "minutes" };
}

/** 45000 becomes "45s", 2460000 becomes "41m", 18200000 becomes "5h 3m". */
export function workTime(milliseconds: number): string {
  const seconds = Math.round(milliseconds / 1000);
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes}m`;
  return minutes % 60 === 0 ? `${minutes / 60}h` : `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
}

/** 2190 becomes "6 years". */
export function ageInWords(days: number): string {
  const [amount, unit] = days >= 365 ? [Math.round(days / 365), "year"] : days >= 30 ? [Math.round(days / 30), "month"] : [days, "day"];
  return `${amount} ${unit}${amount === 1 ? "" : "s"}`;
}

/** True when the first number of the version changes, such as 14.2.3 to 15.1.0. */
export function isMajorJump(from: string, to: string): boolean {
  return Number.parseInt(from, 10) !== Number.parseInt(to, 10);
}
