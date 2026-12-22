import { describe, it, beforeEach, afterEach } from "node:test";
import assert from "node:assert";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  tirionFix,
  TirionFixOptions,
  CommandRunner,
  guardChangedFiles,
  revertChanges,
  attemptFix,
  runFixer,
  ResultJsonSummary,
  GuardChangedFilesResult,
} from "./fixer.ts";
import { TestUpgradeResult } from "./tester.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

interface RecordedCall {
  file: string;
  args: string[];
  cwd: string;
  env?: Record<string, string>;
}

interface FakeRunnerBehavior {
  exitCode?: number;
  stdout?: string;
  stderr?: string;
}

function makeFakeRunner(
  calls: RecordedCall[],
  behavior: FakeRunnerBehavior = {},
): CommandRunner {
  return async (
    file: string,
    args: string[],
    options: { cwd: string; env?: Record<string, string> },
  ): Promise<string> => {
    calls.push({ file, args, cwd: options.cwd, env: options.env });

    // Simulate process exit codes: 0 = success, 143 = SIGTERM, 75 = EX_DATAERR, else = generic failure
    const exitCode = behavior.exitCode ?? 0;
    if (exitCode !== 0) {
      // Reject with an error carrying the exit code (like execFile's error.code)
      const err: any = new Error(`tirion exited with ${exitCode}`);
      err.code = exitCode;
      err.stdout = behavior.stdout ?? "";
      err.stderr = behavior.stderr ?? "";
      throw err;
    }
    return behavior.stdout ?? "";
  };
}

function baseOptions(
  overrides: Partial<TirionFixOptions> = {},
): TirionFixOptions {
  return {
    repoDir: "/work/repo",
    name: "express",
    fromVersion: "4.19.2",
    toVersion: "4.21.2",
    failingOutput: "Expected 42 but got 17",
    ...overrides,
  };
}

function findArg(call: RecordedCall, flag: string): string | undefined {
  const idx = call.args.indexOf(flag);
  if (idx < 0 || idx + 1 >= call.args.length) return undefined;
  return call.args[idx + 1];
}

describe("fixer.ts - tirionFix", () => {
  let calls: RecordedCall[] = [];

  beforeEach(() => {
    calls = [];
  });

  afterEach(() => {
    calls = [];
  });

  // ----- rejection tests (runner not needed) -----

  it("rejects an invalid package name before running", async () => {
    await assert.rejects(
      tirionFix(baseOptions({ name: "INVALID@NAME" })),
      /Invalid package name/,
    );
    assert.strictEqual(
      calls.length,
      0,
      "no command may run for invalid package name",
    );
  });

  it("rejects an invalid fromVersion before running", async () => {
    await assert.rejects(
      tirionFix(baseOptions({ fromVersion: "not-a-version" })),
      /Invalid version/,
    );
    assert.strictEqual(
      calls.length,
      0,
      "no command may run for invalid version",
    );
  });

  it("rejects an invalid toVersion before running", async () => {
    await assert.rejects(
      tirionFix(baseOptions({ toVersion: "also-bad" })),
      /Invalid version/,
    );
    assert.strictEqual(
      calls.length,
      0,
      "no command may run for invalid version",
    );
  });

  // ----- runner-based tests -----

  it("runs tirion with the exact expected arguments", async () => {
    const runner = makeFakeRunner(calls, {
      exitCode: 0,
      stdout: JSON.stringify({ ok: true, summary: "done" }),
    });
    const result = await tirionFix({ ...baseOptions(), runner });
    assert.strictEqual(calls.length, 1, "exactly one tirion call");
    const call = calls[0];
    assert.strictEqual(call.file, process.env.TIRION_BIN ?? "/usr/bin/node");
    assert.ok(call.args.includes("-C"));
    assert.ok(call.args.includes("/work/repo"));
    assert.strictEqual(
      findArg(call, "--prompt"),
      "express was upgraded from 4.19.2 to 4.21.2 and these tests now fail: Expected 42 but got 17. Fix the application code so the tests pass on 4.21.2. Do not edit any test file, package.json or package-lock.json.",
    );
    assert.strictEqual(findArg(call, "--format"), "result-json");
    assert.strictEqual(
      findArg(call, "--prompt-permission-mode"),
      "fail-on-ask",
    );
    assert.strictEqual(findArg(call, "--access"), "workspace");
    assert.ok(call.args.includes("--ephemeral"));
    assert.strictEqual(findArg(call, "--max-model-requests"), "40");
    assert.strictEqual(findArg(call, "--timeout"), "600");
    assert.strictEqual(result.ok, true);
    assert.strictEqual(result.summary, "done");
  });

  it("does not include --build-base-model when model is unset", async () => {
    const runner = makeFakeRunner(calls, { exitCode: 0 });
    await tirionFix({ ...baseOptions(), runner });
    const call = calls[calls.length - 1];
    assert.strictEqual(
      findArg(call, "--build-base-model"),
      undefined,
      "must not add --build-base-model without model",
    );
  });

  it("includes --build-base-model with model value when model is set", async () => {
    const runner = makeFakeRunner(calls, { exitCode: 0 });
    await tirionFix({ ...baseOptions({ model: "my-model" }), runner });
    const call = calls[calls.length - 1];
    assert.strictEqual(findArg(call, "--build-base-model"), "my-model");
  });

  it("maps exit code 143 to reason timeout", async () => {
    const runner = makeFakeRunner(calls, { exitCode: 143 });
    const result = await tirionFix({ ...baseOptions(), runner });
    assert.strictEqual(result.ok, false);
    assert.strictEqual(result.reason, "timeout");
    assert.strictEqual(result.summary, null);
  });

  it("maps exit code 75 to reason connection-lost", async () => {
    const runner = makeFakeRunner(calls, { exitCode: 75 });
    const result = await tirionFix({ ...baseOptions(), runner });
    assert.strictEqual(result.ok, false);
    assert.strictEqual(result.reason, "connection-lost");
    assert.strictEqual(result.summary, null);
  });

  it("maps any other non-zero exit code to tirion-failed with outputTail", async () => {
    const runner = makeFakeRunner(calls, {
      exitCode: 1,
      stdout: "x".repeat(5000),
    });
    const result = await tirionFix({ ...baseOptions(), runner });
    assert.strictEqual(result.ok, false);
    assert.strictEqual(result.reason, "tirion-failed");
    assert.strictEqual(
      result.outputTail?.length,
      4000,
      "outputTail must be capped at 4000",
    );
    assert.ok(result.outputTail?.endsWith("x"));
  });

  it("keeps ok=true and summary=null when result-json does not parse", async () => {
    const runner = makeFakeRunner(calls, { exitCode: 0, stdout: "not json" });
    const result = await tirionFix({ ...baseOptions(), runner });
    assert.strictEqual(result.ok, true);
    assert.strictEqual(result.summary, null);
  });
});

describe("fixer.ts - guardChangedFiles and revertChanges", () => {
  let calls: RecordedCall[] = [];

  beforeEach(() => {
    calls = [];
  });

  afterEach(() => {
    calls = [];
  });

  function makeGitRunner(
    diffOutput: string,
    untrackedOutput: string,
  ): CommandRunner {
    return async (
      file: string,
      args: string[],
      options: { cwd: string; env?: Record<string, string> },
    ): Promise<string> => {
      calls.push({ file, args, cwd: options.cwd, env: options.env });
      if (args.some((arg) => arg === "diff")) return diffOutput;
      if (args.some((arg) => arg === "ls-files")) return untrackedOutput;
      return "";
    };
  }

  it("returns ok for an app-only change", async () => {
    const runner = makeGitRunner("src/app.ts\n", "");
    const result = await guardChangedFiles("/work/repo", runner);
    assert.strictEqual(result.ok, true);
    assert.deepStrictEqual(result.changed, ["src/app.ts"]);
    assert.deepStrictEqual(result.forbidden, []);
    assert.strictEqual(
      calls.length,
      2,
      "guardChangedFiles runs diff and ls-files",
    );
    assert.strictEqual(calls[0].file, "/usr/bin/git");
    assert.deepStrictEqual(calls[0].args, [
      "-C",
      "/work/repo",
      "diff",
      "--name-only",
    ]);
    assert.deepStrictEqual(calls[1].args, [
      "-C",
      "/work/repo",
      "ls-files",
      "--others",
      "--exclude-standard",
    ]);
  });

  it("rejects an edited test file", async () => {
    const runner = makeGitRunner("src/foo.test.ts\n", "");
    const result = await guardChangedFiles("/work/repo", runner);
    assert.strictEqual(result.ok, false);
    assert.deepStrictEqual(result.changed, ["src/foo.test.ts"]);
    assert.deepStrictEqual(result.forbidden, ["src/foo.test.ts"]);
  });

  it("rejects an edited package.json", async () => {
    const runner = makeGitRunner("package.json\n", "");
    const result = await guardChangedFiles("/work/repo", runner);
    assert.strictEqual(result.ok, false);
    assert.deepStrictEqual(result.changed, ["package.json"]);
    assert.deepStrictEqual(result.forbidden, ["package.json"]);
  });

  it("rejects a new file in tests/", async () => {
    const runner = makeGitRunner("", "tests/unit/helper.ts\n");
    const result = await guardChangedFiles("/work/repo", runner);
    assert.strictEqual(result.ok, false);
    assert.deepStrictEqual(result.changed, ["tests/unit/helper.ts"]);
    assert.deepStrictEqual(result.forbidden, ["tests/unit/helper.ts"]);
  });

  it("rejects a spec file outside test directories", async () => {
    const runner = makeGitRunner("src/widget.spec.ts\n", "");
    const result = await guardChangedFiles("/work/repo", runner);
    assert.strictEqual(result.ok, false);
    assert.deepStrictEqual(result.forbidden, ["src/widget.spec.ts"]);
  });

  it("revertChanges runs git checkout -- . and git clean -fd", async () => {
    const runner = makeFakeRunner(calls);
    await revertChanges("/work/repo", runner);
    assert.strictEqual(calls.length, 2, "revertChanges runs both commands");
    assert.deepStrictEqual(calls[0].args, ["checkout", "--", "."]);
    assert.deepStrictEqual(calls[1].args, ["clean", "-fd"]);
    assert.strictEqual(calls[0].file, "/usr/bin/git");
    assert.strictEqual(calls[1].file, "/usr/bin/git");
    assert.strictEqual(calls[0].cwd, "/work/repo");
    assert.strictEqual(calls[1].cwd, "/work/repo");
  });
});

// New describe block for attemptFix with fakes

describe("fixer.ts - attemptFix with fakes", () => {
  const runId = "run_1";
  const name = "express";
  const fromVersion = "4.19.2";
  const toVersion = "4.21.2";
  const repoDir = "/work/repo";
  const failingOutput = "Expected 42 but got 17";

  let tirionResults: Array<{
    ok: boolean;
    reason?: string;
    outputTail?: string;
  }> = [];
  let guardResults: Array<{
    ok: boolean;
    changed: string[];
    forbidden: string[];
  }> = [];
  let testResults: Array<{ passed: boolean; outputTail: string }> = [];
  let revertCalls = 0;
  let attemptCalls = 0;
  const logCalls: Array<{ agent: string; event: string }> = [];

  beforeEach(() => {
    tirionResults = [];
    guardResults = [];
    testResults = [];
    revertCalls = 0;
    attemptCalls = 0;
    logCalls.length = 0;
  });

  const tirionFixImpl = async (
    _opts: TirionFixOptions,
  ): Promise<ResultJsonSummary> => {
    const next = tirionResults.shift();
    return {
      ok: next?.ok ?? false,
      reason: next?.reason ?? "tirion-failed",
      outputTail: next?.outputTail,
      summary: null,
    };
  };

  const guardChangedFilesImpl = async (
    _repoDir: string,
  ): Promise<GuardChangedFilesResult> => {
    const next = guardResults.shift();
    return {
      ok: next?.ok ?? true,
      changed: next?.changed ?? [],
      forbidden: next?.forbidden ?? [],
    };
  };

  const revertChangesImpl = async (_repoDir: string): Promise<void> => {
    revertCalls += 1;
  };

  const testUpgradeImpl = async (
    _repoDir: string,
    _runId: string,
    _name: string,
    _toVersion: string,
  ): Promise<TestUpgradeResult> => {
    const next = testResults.shift();
    return {
      passed: next?.passed ?? false,
      exitCode: 0,
      durationMs: 1,
      outputTail: next?.outputTail ?? "output-tail",
      lockfile: false,
    };
  };

  function makeStore() {
    let calls = 0;
    return {
      startRun: () => {
        throw new Error("not used");
      },
      getActiveRun: () => null,
      resumeRun: () => {
        throw new Error("not used");
      },
      isDone: () => false,
      markDone: () => {},
      recordFixAttempt: (_runId: string, _name: string): number => {
        calls += 1;
        attemptCalls += 1;
        if (calls > 2) throw new Error("Fix attempts exceeded (max 2)");
        return calls;
      },
      setVerdict: () => {},
      listUpgrades: () => [],
      addLog: (
        _runId: string,
        _at: string,
        agent: string,
        event: string,
        _key: string,
        _detail: string | null,
      ): void => {
        logCalls.push({ agent, event });
      },
      getLog: () => [],
      finishRun: () => {},
      close: () => {},
    };
  }

  const attemptOptions = (
    overrides: Record<string, unknown> = {},
  ): Record<string, unknown> => ({
    store: makeStore(),
    runId,
    name,
    fromVersion,
    toVersion,
    repoDir,
    failingOutput,
    tirionFix: tirionFixImpl,
    guardChangedFiles: guardChangedFilesImpl,
    revertChanges: revertChangesImpl,
    testUpgrade: testUpgradeImpl,
    ...overrides,
  });

  it("passes on attempt 1", async () => {
    tirionResults = [{ ok: true }];
    guardResults = [{ ok: true, changed: ["src/app.ts"], forbidden: [] }];
    testResults = [{ passed: true, outputTail: "" }];
    const result = await attemptFix(attemptOptions());
    assert.strictEqual(result.fixed, true);
    assert.strictEqual(result.attempts, 1);
    assert.strictEqual(revertCalls, 0);
  });

  it("fails then passes on attempt 2", async () => {
    tirionResults = [{ ok: false }, { ok: true }];
    guardResults = [{ ok: true, changed: ["src/app.ts"], forbidden: [] }];
    testResults = [{ passed: true, outputTail: "" }];
    const result = await attemptFix(attemptOptions());
    assert.strictEqual(result.fixed, true);
    assert.strictEqual(result.attempts, 2);
    assert.strictEqual(revertCalls, 1);
  });

  it("fails twice → fixed false", async () => {
    tirionResults = [{ ok: false }, { ok: false }];
    guardResults = [];
    testResults = [];
    const result = await attemptFix(attemptOptions());
    assert.strictEqual(result.fixed, false);
    assert.strictEqual(result.attempts, 2);
    assert.strictEqual(revertCalls, 2);
  });

  it("guard rejection → revertChanges called and retried", async () => {
    tirionResults = [{ ok: true }, { ok: true }];
    guardResults = [
      {
        ok: false,
        changed: ["src/app.test.ts"],
        forbidden: ["src/app.test.ts"],
      },
      { ok: true, changed: ["src/app.ts"], forbidden: [] },
    ];
    testResults = [{ passed: true, outputTail: "" }];
    const result = await attemptFix(attemptOptions());
    assert.strictEqual(result.fixed, true);
    assert.strictEqual(result.attempts, 2);
    assert.strictEqual(revertCalls, 1);
  });

  it("never more than 2 recordFixAttempt calls", async () => {
    tirionResults = [{ ok: false }, { ok: false }];
    guardResults = [];
    testResults = [];
    const result = await attemptFix(attemptOptions());
    assert.strictEqual(result.fixed, false);
    assert.strictEqual(
      attemptCalls,
      2,
      "recordFixAttempt must be called at most twice",
    );
    assert.ok(attemptCalls <= 2);
  });

  it("fixer log entries exist", async () => {
    tirionResults = [{ ok: true }];
    guardResults = [{ ok: true, changed: ["src/app.ts"], forbidden: [] }];
    testResults = [{ passed: true, outputTail: "" }];
    await attemptFix(attemptOptions());
    const events = new Set(logCalls.map((entry) => entry.event));
    assert.ok(events.has("attempt"), "attempt log entry");
    assert.ok(events.has("tirionFix"), "tirionFix log entry");
    assert.ok(events.has("guardChangedFiles"), "guardChangedFiles log entry");
    assert.ok(events.has("testUpgrade"), "testUpgrade log entry");
    for (const entry of logCalls) {
      assert.strictEqual(
        entry.agent,
        "fixer",
        "every fixer log entry is from agent fixer",
      );
    }
  });
});
const runId = "run_1";
const name = "express";
const fromVersion = "4.21.2";
const toVersion = "5.0.0";
const repoDir = "/work/repo";
const failingOutput = "Expected 42 but got 17";

function makeRunFixerStore() {
  let attempts = 0;
  return {
    recordFixAttempt: (): number => {
      attempts += 1;
      if (attempts > 2) throw new Error("Fix attempts exceeded (max 2)");
      return attempts;
    },
    addLog: (): void => {},
    setVerdict: (): void => {},
  };
}
// PASSED → FIXED: runFixer returns FIXED
it("calls runFixer with correct args and returns FIXED when tests pass", async () => {
  let runFixerArgs: any;
  const bumpCalled: string[][] = [];
  const pushCalled: string[][] = [];
  const runner: CommandRunner = async (
    _file: string,
    _args: string[],
  ): Promise<string> => {
    return JSON.stringify({ ok: true, summary: "done" });
  };
  const result = await runFixer({
    store: makeRunFixerStore(),
    runId,
    name,
    fromVersion,
    toVersion,
    repoDir,
    failingOutput,
    tirionFix: () => Promise.resolve({ ok: true, summary: "done" }),
    guardChangedFiles: async () => ({ ok: true, changed: [], forbidden: [] }),
    revertChanges: async () => {},
    testUpgrade: async () => ({ passed: true, outputTail: "" }),
    bumpDependency: async (_repoDir, n, version) => {
      bumpCalled.push([n, version]);
    },
    pushFixBranch: async () => {
      pushCalled.push([]);
      return {
        prNumber: 1,
        branch: "m0lt/fix-express-4.21.2",
        linesAdded: 0,
        linesRemoved: 0,
        compareUrl: "x",
      };
    },
    getSonarGate: async () => "PASSED",
    runner,
  });
  assert.strictEqual(result.fixed, true);
  assert.strictEqual(result.verdict, "FIXED");
  assert.strictEqual(result.attempts, 1);
  assert.deepStrictEqual(
    bumpCalled,
    [[name, toVersion]],
    "bumpDependency called with name and version",
  );
  assert.deepStrictEqual(pushCalled, [[]], "pushFixBranch called");
});

// FAILED → REVIEW: runFixer returns REVIEW when gate is not PASSED
it("returns REVIEW when runFixer gate is not PASSED", async () => {
  const runner: CommandRunner = async (
    _file: string,
    _args: string[],
  ): Promise<string> => {
    return JSON.stringify({ ok: true, summary: "done" });
  };
  const result = await runFixer({
    store: makeRunFixerStore(),
    runId,
    name,
    fromVersion,
    toVersion,
    repoDir,
    failingOutput,
    tirionFix: () => Promise.resolve({ ok: true, summary: "done" }),
    guardChangedFiles: async () => ({ ok: true, changed: [], forbidden: [] }),
    revertChanges: async () => {},
    testUpgrade: async () => ({ passed: true, outputTail: "" }),
    bumpDependency: async () => {},
    pushFixBranch: async () => ({
      prNumber: 1,
      branch: "m0lt/fix-express-4.21.2",
      linesAdded: 0,
      linesRemoved: 0,
      compareUrl: "x",
    }),
    getSonarGate: async () => null,
    runner,
  });
  assert.strictEqual(result.fixed, true);
  assert.strictEqual(result.verdict, "REVIEW");
  assert.strictEqual(result.attempts, 1);
});

// null → REVIEW: runFixer gate null
it("returns REVIEW when gate is null", async () => {
  const runner: CommandRunner = async (
    _file: string,
    _args: string[],
  ): Promise<string> => {
    return JSON.stringify({ ok: true, summary: "done" });
  };
  const result = await runFixer({
    store: makeRunFixerStore(),
    runId,
    name,
    fromVersion,
    toVersion: null as unknown as string,
    repoDir,
    failingOutput,
    tirionFix: () => Promise.resolve({ ok: true, summary: "done" }),
    guardChangedFiles: async () => ({ ok: true, changed: [], forbidden: [] }),
    revertChanges: async () => {},
    testUpgrade: async () => ({ passed: true, outputTail: "" }),
    bumpDependency: async () => {},
    pushFixBranch: async () => ({
      prNumber: 1,
      branch: "m0lt/fix-express-4.21.2",
      linesAdded: 0,
      linesRemoved: 0,
      compareUrl: "x",
    }),
    getSonarGate: async () => null,
    runner,
  });
  assert.strictEqual(result.fixed, true);
  assert.strictEqual(result.verdict, "REVIEW");
});

// not fixed → BREAKS: runFixer returns BREAKS when attemptFix fails
it("returns BREAKS when not fixed, and pushFixBranch is never called", async () => {
  let pushCalled = false;
  const runner: CommandRunner = async (
    _file: string,
    _args: string[],
  ): Promise<string> => {
    return JSON.stringify({ ok: false, summary: "" });
  };
  const result = await runFixer({
    store: makeRunFixerStore(),
    runId,
    name,
    fromVersion,
    toVersion,
    repoDir,
    failingOutput,
    tirionFix: () =>
      Promise.resolve({
        ok: false,
        reason: "tirion-failed",
        outputTail: "boom",
      }),
    guardChangedFiles: async () => ({ ok: true, changed: [], forbidden: [] }),
    revertChanges: async () => {},
    testUpgrade: async () => ({ passed: false, outputTail: "boom" }),
    bumpDependency: async () => {},
    pushFixBranch: async () => {
      pushCalled = true;
      return {
        prNumber: 1,
        branch: "m0lt/fix-express-4.21.2",
        linesAdded: 0,
        linesRemoved: 0,
        compareUrl: "x",
      };
    },
    getSonarGate: async () => "PASSED",
    runner,
  });
  assert.strictEqual(result.fixed, false);
  assert.strictEqual(result.verdict, "BREAKS");
  assert.ok(!pushCalled, "pushFixBranch must not be called when not fixed");
});
