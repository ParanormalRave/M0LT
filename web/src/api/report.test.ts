import { afterEach, describe, expect, it, vi } from "vitest";
import {
  fetchReport,
  isMorningReport,
  parseMockParam,
  parseRoute,
} from "./report";
import type { MorningReport } from "../types/report";
import mockReport from "../mocks/mock-report.json";

const report = mockReport as unknown as MorningReport;

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json" },
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("parseRoute", () => {
  it("reads /r/:runId", () => {
    expect(parseRoute("/r/run-17")).toEqual({ runId: "run-17" });
    expect(parseRoute("/r/run-17/")).toEqual({ runId: "run-17" });
  });

  it("defaults to latest for /, unknown paths and empty ids", () => {
    expect(parseRoute("/")).toEqual({ runId: "latest" });
    expect(parseRoute("/anything/else")).toEqual({ runId: "latest" });
    expect(parseRoute("/r/")).toEqual({ runId: "latest" });
    expect(parseRoute("")).toEqual({ runId: "latest" });
  });

  it("decodes encoded run ids", () => {
    expect(parseRoute("/r/run%2042")).toEqual({ runId: "run 42" });
  });
});

describe("parseMockParam", () => {
  it("accepts only known variants", () => {
    expect(parseMockParam("?mock=all-safe")).toBe("all-safe");
    expect(parseMockParam("?mock=bad-night")).toBe("bad-night");
    expect(parseMockParam("?mock=default")).toBe("default");
    expect(parseMockParam("?mock=nope")).toBeNull();
    expect(parseMockParam("")).toBeNull();
  });
});

describe("isMorningReport guard", () => {
  it("accepts the bundled mock", () => {
    expect(isMorningReport(report)).toBe(true);
  });

  it("rejects non-objects, missing fields and bad verdicts", () => {
    expect(isMorningReport(null)).toBe(false);
    expect(isMorningReport("nope")).toBe(false);
    expect(isMorningReport({})).toBe(false);

    const { runId: _runId, ...withoutRunId } = report;
    expect(isMorningReport(withoutRunId)).toBe(false);

    const badVerdict = {
      ...report,
      upgrades: [{ name: "x", from: "1", to: "2", verdict: "MAYBE" }],
    };
    expect(isMorningReport(badVerdict)).toBe(false);
  });

  it("rejects totals without the contract fields (e.g. missing dependencies)", () => {
    const { dependencies: _deps, ...totals } = report.totals;
    expect(isMorningReport({ ...report, totals })).toBe(false);
  });

  it("rejects agents without steps", () => {
    const agents = report.agents.map(({ steps: _steps, ...agent }) => agent);
    expect(isMorningReport({ ...report, agents })).toBe(false);
  });

  it("rejects arrays that are not arrays", () => {
    expect(isMorningReport({ ...report, upgrades: "none" })).toBe(false);
    expect(isMorningReport({ ...report, agents: {} })).toBe(false);
  });
});

describe("fetchReport fallback rules", () => {
  it("returns the forced mock in any environment", async () => {
    const result = await fetchReport("run-17", { mock: "all-safe", dev: false });
    expect(result).toEqual({
      status: "ok",
      report: expect.objectContaining({ runId: "run_2026-12-18_2310" }),
      source: "mock",
    });
  });

  it("returns api data when the response passes the guard", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => jsonResponse(report)));
    const result = await fetchReport("run-17", { dev: false });
    expect(result.status).toBe("ok");
    if (result.status === "ok") expect(result.source).toBe("api");
  });

  it("treats HTTP 404 as not-found, even in dev (never a mock)", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => jsonResponse({}, 404)));
    expect(await fetchReport("ghost", { dev: true })).toEqual({
      status: "not-found",
    });
  });

  it("in production, an unreachable API is an error, never mock data", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("network down");
      }),
    );
    const result = await fetchReport("latest", { dev: false });
    expect(result.status).toBe("error");
    if (result.status === "error") expect(result.message).toBe("network down");
  });

  it("in production, a response failing the guard is an error", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => jsonResponse({ hello: "world" })));
    const result = await fetchReport("latest", { dev: false });
    expect(result.status).toBe("error");
    if (result.status === "error") {
      expect(result.message).toContain("contract guard");
    }
  });

  it("in dev, a failing response falls back to the mock with source=mock", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => jsonResponse({ hello: "world" })));
    const result = await fetchReport("latest", { dev: true });
    expect(result.status).toBe("ok");
    if (result.status === "ok") {
      expect(result.source).toBe("mock");
      expect(result.report.runId).toBe("run_2026-12-19_0100");
    }
  });

  it("in dev, HTML from the SPA fallback falls back to the mock", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("<!doctype html>", { status: 200 })),
    );
    const result = await fetchReport("latest", { dev: true });
    expect(result.status).toBe("ok");
    if (result.status === "ok") expect(result.source).toBe("mock");
  });
});
