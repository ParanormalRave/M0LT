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
