import { describe, expect, it } from "vitest";
import { formatDuration, formatRunRange, formatWeekdayDate } from "./format";

describe("formatDuration — spec examples (agents[].ms)", () => {
  it("formats the three spec examples exactly", () => {
    expect(formatDuration(4000)).toBe("4s");
    expect(formatDuration(1_840_000)).toBe("30m 40s");
    expect(formatDuration(3_720_000)).toBe("1h 2m");
  });

  it("formats seconds under a minute", () => {
    expect(formatDuration(0)).toBe("0s");
    expect(formatDuration(999)).toBe("1s");
    expect(formatDuration(59_400)).toBe("59s");
  });

  it("omits a zero seconds part in minutes", () => {
    expect(formatDuration(60_000)).toBe("1m");
    expect(formatDuration(305_000)).toBe("5m 5s");
    expect(formatDuration(3_599_000)).toBe("59m 59s");
  });

  it("omits a zero minutes part in hours", () => {
    expect(formatDuration(3_600_000)).toBe("1h");
    expect(formatDuration(7_200_000)).toBe("2h");
  });

  it("clamps invalid or negative input", () => {
    expect(formatDuration(-1)).toBe("0s");
    expect(formatDuration(Number.NaN)).toBe("0s");
  });
});

describe("formatRunRange — card 1 label (viewer timezone)", () => {
  // A UTC run that crosses midnight: starts Sat 19 Dec 22:00Z.
  const started = "2026-12-19T22:00:00+00:00";
  const finished = "2026-12-20T05:12:00+00:00";

  it("UTC: date from startedAt, both clocks as sent", () => {
    expect(formatRunRange(started, finished, "UTC")).toBe(
      "SAT 19 DEC · 22:00 → 05:12",
    );
  });

  it("Africa/Lagos (UTC+1) shifts both clocks by one hour", () => {
    expect(formatRunRange(started, finished, "Africa/Lagos")).toBe(
      "SAT 19 DEC · 23:00 → 06:12",
    );
  });

  it("America/Los_Angeles (UTC−8) puts the finish on the previous local day", () => {
    expect(formatRunRange(started, finished, "America/Los_Angeles")).toBe(
      "SAT 19 DEC · 14:00 → 21:12",
    );
  });

  it("returns empty for unparseable input (element hides, no crash)", () => {
    expect(formatRunRange("nope", finished, "UTC")).toBe("");
    expect(formatRunRange(started, "", "UTC")).toBe("");
  });
});

describe("formatWeekdayDate — greeting subline", () => {
  const finished = "2026-12-19T07:12:00+01:00";

  it("renders weekday + date in the given zone", () => {
    expect(formatWeekdayDate(finished, "UTC")).toBe("Sat 19 Dec");
    expect(formatWeekdayDate(finished, "Africa/Lagos")).toBe("Sat 19 Dec");
  });

  it("rolls back a day in Los Angeles", () => {
    expect(formatWeekdayDate(finished, "America/Los_Angeles")).toBe(
      "Fri 18 Dec",
    );
  });

  it("returns empty for unparseable input", () => {
    expect(formatWeekdayDate("nope", "UTC")).toBe("");
  });
});
