/**
 * Duration formatting for agent run times.
 * Spec examples: agents[].ms → "4s", "30m 40s", "1h 2m".
 *
 * Rules:
 * - under a minute: whole seconds ("4s", "59s")
 * - under an hour: minutes + seconds when non-zero ("30m 40s", "1m", "5m 5s")
 * - an hour or more: hours + minutes when non-zero ("1h 2m", "2h")
 * Negative input clamps to "0s".
 */
export function formatDuration(ms: number): string {
  if (!Number.isFinite(ms) || ms < 0) return "0s";
  const totalSeconds = Math.round(ms / 1000);

  if (totalSeconds < 60) return `${totalSeconds}s`;

  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  if (minutes < 60) {
    return seconds === 0 ? `${minutes}m` : `${minutes}m ${seconds}s`;
  }

  const hours = Math.floor(minutes / 60);
  const restMinutes = minutes % 60;
  return restMinutes === 0 ? `${hours}h` : `${hours}h ${restMinutes}m`;
}

/**
 * Run-range label for card 1, e.g. "SAT 19 DEC · 23:00 → 06:12".
 *
 * The date comes from startedAt; both clocks are rendered in the viewer's
 * timezone (or the IANA `timeZone` given — tests pin Lagos/Los Angeles).
 * Returns "" for unparseable input; callers hide the element then.
 */
export function formatRunRange(
  startedAt: string,
  finishedAt: string,
  timeZone?: string,
): string {
  const start = new Date(startedAt);
  const finish = new Date(finishedAt);
  if (Number.isNaN(start.getTime()) || Number.isNaN(finish.getTime())) {
    return "";
  }
  const zone = timeZone === undefined ? {} : { timeZone };
  const parts = new Intl.DateTimeFormat("en-GB", {
    weekday: "short",
    day: "2-digit",
    month: "short",
    ...zone,
  }).formatToParts(start);
  const part = (type: string): string =>
    parts.find((p) => p.type === type)?.value ?? "";
  const clock = (date: Date): string =>
    new Intl.DateTimeFormat("en-GB", {
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
      ...zone,
    }).format(date);

  const date = `${part("weekday").toUpperCase()} ${part("day")} ${part("month").toUpperCase()}`;
  return `${date} · ${clock(start)} → ${clock(finish)}`;
}

/**
 * Weekday + date for the v2 greeting subline, e.g. "Sat 19 Dec".
 * Viewer timezone by default; "" for unparseable input (caller hides it).
 */
export function formatWeekdayDate(
  iso: string,
  timeZone?: string,
): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const zone = timeZone === undefined ? {} : { timeZone };
  const parts = new Intl.DateTimeFormat("en-GB", {
    weekday: "short",
    day: "2-digit",
    month: "short",
    ...zone,
  }).formatToParts(date);
  const part = (type: string): string =>
    parts.find((p) => p.type === type)?.value ?? "";
  return `${part("weekday")} ${part("day")} ${part("month")}`;
}
