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
  env?: Record<string, string>;
}

function makeRecordingRunner(
  calls: RecordedCall[],
  behavior: { shortstat?: string; failSubcommand?: string } = {}
): CommandRunner {
  return async (file, args, options) => {
    calls.push({ file, args, cwd: options.cwd, env: options.env });    if (behavior.failSubcommand && args.includes(behavior.failSubcommand)) {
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

function makeSonarResponse(status: string) {
  return {
    ok: true,
    status: 200,
    statusText: "OK",
    json: async () => ({ projectStatus: { status } })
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

function assertNoTokenIn(text: string) {
  assert.ok(!text.includes(GITHUB_TOKEN), `raw token leaked in: ${text}`);
  assert.ok(!text.includes(GITHUB_BASIC), `token base64 leaked in: ${text}`);
  assert.ok(
    !text.includes(Buffer.from(`x-access-token:${GITHUB_TOKEN}`).toString("base64")),
    `token base64 leaked in: ${text}`
  );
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

describe("fixer.ts - pushFixBranch", () => {
  it("pushes via GIT_CONFIG env vars, never -c http.extraHeader, and never leaks the token in git args", async () => {
    const calls: RecordedCall[] = [];
    const runner = makeRecordingRunner(calls);
    const fetchCalls: RecordedFetch[] = [];
    const fetch = makeRecordingFetch(fetchCalls, (i) => makePrResponse(42, "https://github.com/ParanormalRave/sample-node-app/pull/42"));
    await pushFixBranch(baseOptions({ runCommand: runner, fetchImpl: fetch }));
    const pushCall = calls.find(c => c.args.includes("push"));
    assert.ok(pushCall, "expected a git push call");
    assert.ok(!pushCall.args.includes("-c"), "no -c http.extraHeader may be passed to git");
    assert.ok(!pushCall.args.some(a => a.includes("http.extraHeader")), "http.extraHeader must not be a git argument");
    assert.ok(pushCall.args.includes("push"));
    assert.ok(pushCall.args.includes("https://github.com/ParanormalRave/sample-node-app.git"));
    assert.ok(pushCall.args.includes("HEAD:refs/heads/m0lt/fix-express-4.21.2"));

    // Auth must travel through GIT_CONFIG_* environment variables, not args.
    assert.ok(pushCall.env, "push call must record environment");
    assert.strictEqual(pushCall.env!.GIT_CONFIG_COUNT, "1");
    assert.strictEqual(pushCall.env!.GIT_CONFIG_KEY_0, "http.extraHeader");
    assert.match(pushCall.env!.GIT_CONFIG_VALUE_0, /^Authorization: Basic /);

    for (const c of calls) {
      assertNoTokenIn(c.args.join(" "));
    }
  });

  it("refuses main before running any git command", async () => {
    const calls: RecordedCall[] = [];
    const runner = makeRecordingRunner(calls);
    await assert.rejects(
      pushFixBranch(baseOptions({ runCommand: runner, branch: "main" })),
      /refusing to operate on branch main/
    );
    assert.strictEqual(calls.length, 0, "no git command may run before refusing main");
  });

  it("does not leak the token in git error messages when the push fails", async () => {
    const calls: RecordedCall[] = [];
    const runner = makeRecordingRunner(calls, { failSubcommand: "push" });
    await assert.rejects(
      pushFixBranch(baseOptions({ runCommand: runner })),
      (err: any) => {
        assertNoTokenIn(err.message);
        assert.ok(!err.message.includes("ghp_fake_test_token_123"));
        return true;
      }
    );
  });

  it("POSTs a draft PR with base main and returns PR details", async () => {
    const calls: RecordedCall[] = [];
    const runner = makeRecordingRunner(calls);
    const fetchCalls: RecordedFetch[] = [];
    const fetch = makeRecordingFetch(fetchCalls, (i) => makePrResponse(42, "https://github.com/ParanormalRave/sample-node-app/pull/42"));
    const result = await pushFixBranch(baseOptions({ runCommand: runner, fetchImpl: fetch }));
    assert.strictEqual(result.branch, "m0lt/fix-express-4.21.2");
    assert.strictEqual(result.prNumber, 42);
    assert.strictEqual(result.prUrl, "https://github.com/ParanormalRave/sample-node-app/pull/42");
    assert.strictEqual(
      result.compareUrl,
      "https://github.com/ParanormalRave/sample-node-app/compare/main...m0lt/fix-express-4.21.2"
    );
    assert.strictEqual(result.linesAdded, 12);
    assert.strictEqual(result.linesRemoved, 4);
    assert.strictEqual(result.filesChanged, 2);
    assert.strictEqual(fetchCalls.length, 1);
    const call = fetchCalls[0];
    assert.strictEqual(call.url, "https://api.github.com/repos/ParanormalRave/sample-node-app/pulls");
    assert.strictEqual(call.init.method, "POST");
    const body = JSON.parse(call.init.body);
    assert.strictEqual(body.draft, true);
    assert.strictEqual(body.base, "main");
    assert.strictEqual(body.head, "m0lt/fix-express-4.21.2");
    assert.strictEqual(call.init.headers.Authorization, `Bearer ${GITHUB_TOKEN}`);
  });
});

describe("fixer.ts - getSonarGate", () => {
  it("maps OK to PASSED", async () => {
    const fetchCalls: RecordedFetch[] = [];
    const fetch = makeRecordingFetch(fetchCalls, (i) => makeSonarResponse("OK"));
    const result = await getSonarGate({
      projectKey: "test-project",
      pullRequest: 5,
      sonarToken: SONAR_TOKEN,
      fetchImpl: fetch
    });
    assert.strictEqual(result, "PASSED");
    assert.strictEqual(fetchCalls.length, 1);
    assert.ok(fetchCalls[0].url.includes("pullRequest=5"));
  });

  it("maps ERROR to FAILED", async () => {
    const fetchCalls: RecordedFetch[] = [];
    const fetch = makeRecordingFetch(fetchCalls, (i) => makeSonarResponse("ERROR"));
    const result = await getSonarGate({
      projectKey: "test-project",
      pullRequest: 5,
      sonarToken: SONAR_TOKEN,
      fetchImpl: fetch
    });
    assert.strictEqual(result, "FAILED");
    assert.strictEqual(fetchCalls.length, 1);
  });

  it("returns null when polling times out (injectable timers, no real waiting)", async () => {
    const fetchCalls: RecordedFetch[] = [];
    const fetch = makeRecordingFetch(fetchCalls, (i) => makeSonarResponse("PENDING"));
    let t = 0;
    const now = () => t;
    const sleep = async (ms: number) => {
      t += ms;
    };
    const result = await getSonarGate({
      projectKey: "test-project",
      pullRequest: 5,
      sonarToken: SONAR_TOKEN,
      pollIntervalMs: 10,
      timeoutMs: 50,
      fetchImpl: fetch,
      now,
      sleep
    });
    assert.strictEqual(result, null);
    assert.ok(fetchCalls.length > 1, "it must poll more than once before timing out");
  });

  it("sends the pullRequest parameter and a Bearer token", async () => {
    const fetchCalls: RecordedFetch[] = [];
    const fetch = makeRecordingFetch(fetchCalls, (i) => makeSonarResponse("OK"));
    const result = await getSonarGate({
      projectKey: "test-project",
      pullRequest: 7,
      sonarToken: SONAR_TOKEN,
      fetchImpl: fetch
    });
    assert.strictEqual(result, "PASSED");
    assert.ok(fetchCalls[0].url.includes("pullRequest=7"), `url missing pullRequest: ${fetchCalls[0].url}`);
    assert.ok(fetchCalls[0].url.includes("projectKey=test-project"));
    assert.strictEqual(fetchCalls[0].init.headers.Authorization, `Bearer ${SONAR_TOKEN}`);
  });
});
