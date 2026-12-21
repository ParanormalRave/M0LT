import { describe, it } from "node:test";
import assert from "node:assert";
import {
  pushFixBranch,
  getSonarGate,
  buildFixBranch,
  assertSafeFixBranch,
  CommandRunner,
  PushFixBranchOptions
} from "./fixer.ts";

// Fake secrets only; no real git, GitHub or SonarQube is touched in this file.
const GITHUB_TOKEN = "ghp_fake_test_token_123";
const GITHUB_BASIC = Buffer.from(`x-access-token:${GITHUB_TOKEN}`).toString("base64");
const SONAR_TOKEN = "squ_fake_sonar_token_456";

interface RecordedCall {
  file: string;
  args: string[];
  cwd: string;
}

function makeRecordingRunner(
  calls: RecordedCall[],
  behavior: { shortstat?: string; failSubcommand?: string } = {}
): CommandRunner {
  return async (file, args, options) => {
    calls.push({ file, args, cwd: options.cwd });
    if (behavior.failSubcommand && args.includes(behavior.failSubcommand)) {
      // Mimic execFile, which embeds the full command line in the error message.
      throw new Error(`Command failed: ${file} ${args.join(" ")}`);
    }
    if (args.includes("diff")) {
      return behavior.shortstat ?? " 2 files changed, 12 insertions(+), 4 deletions(-)";
    }
    return "";
  };
}

interface RecordedFetch {
  url: string;
  init: any;
}

function makeRecordingFetch(calls: RecordedFetch[], respond: (index: number) => any): typeof fetch {
  return (async (url: any, init?: any) => {
    calls.push({ url, init });
    return respond(calls.length - 1);
  }) as unknown as typeof fetch;
}

function makePrResponse(number: number, url: string) {
  return {
    ok: true,
    status: 201,
    statusText: "Created",
    json: async () => ({ number, html_url: url })
  };
}

function baseOptions(overrides: Partial<PushFixBranchOptions> = {}): PushFixBranchOptions {
  return {
    repoDir: "/work/run-1/repo",
    ownerRepo: "ParanormalRave/sample-node-app",
    name: "express",
    toVersion: "4.21.2",
    token: GITHUB_TOKEN,
    report: "express 4.19.2 -> 4.21.2 tested in Podman; all tests pass.",
    ...overrides
  };
}

describe("fixer.ts - buildFixBranch", () => {
  it("uses the m0lt/fix-<name>-<toVersion> format", () => {
    assert.strictEqual(buildFixBranch("express", "4.21.2"), "m0lt/fix-express-4.21.2");
  });

  it("replaces / and @ in the package name with -", () => {
    assert.strictEqual(buildFixBranch("@babel/core", "7.26.0"), "m0lt/fix--babel-core-7.26.0");
  });
});

describe("fixer.ts - assertSafeFixBranch", () => {
  it("refuses main", () => {
    assert.throws(() => assertSafeFixBranch("main"), /main/);
  });

  it("refuses branches that do not start with m0lt/fix-", () => {
    assert.throws(() => assertSafeFixBranch("feature/upgrade"), /m0lt\/fix-/);
    assert.throws(() => assertSafeFixBranch(""), /m0lt\/fix-/);
  });

  it("accepts a well-formed fix branch", () => {
    assert.doesNotThrow(() => assertSafeFixBranch("m0lt/fix-express-4.21.2"));
  });
});
