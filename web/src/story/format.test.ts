import { describe, expect, it } from "vitest";
import { formatDuration } from "./format";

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
