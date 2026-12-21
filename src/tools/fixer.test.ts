import { describe, it, beforeEach, afterEach } from "node:test";
import assert from "node:assert";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { tirionFix, TirionFixOptions, CommandRunner, guardChangedFiles, revertChanges } from "./fixer.ts";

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

function makeFakeRunner(calls: RecordedCall[], behavior: FakeRunnerBehavior = {}): CommandRunner {
  return async (file: string, args: string[], options: { cwd: string; env?: Record<string, string> }): Promise<string> => {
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

function baseOptions(overrides: Partial<TirionFixOptions> = {}): TirionFixOptions {
  return {
    repoDir: "/work/repo",
    name: "express",
    fromVersion: "4.19.2",
    toVersion: "4.21.2",
    failingOutput: "Expected 42 but got 17",
    ...overrides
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
      /Invalid package name/
    );
    assert.strictEqual(calls.length, 0, "no command may run for invalid package name");
  });

  it("rejects an invalid fromVersion before running", async () => {
    await assert.rejects(
      tirionFix(baseOptions({ fromVersion: "not-a-version" })),
      /Invalid version/
    );
    assert.strictEqual(calls.length, 0, "no command may run for invalid version");
  });

  it("rejects an invalid toVersion before running", async () => {
    await assert.rejects(
      tirionFix(baseOptions({ toVersion: "also-bad" })),
      /Invalid version/
    );
    assert.strictEqual(calls.length, 0, "no command may run for invalid version");
  });

  // ----- runner-based tests -----

  it("runs tirion with the exact expected arguments", async () => {
    const runner = makeFakeRunner(calls, { exitCode: 0, stdout: JSON.stringify({ ok: true, summary: "done" }) });
    const result = await tirionFix({ ...baseOptions(), runner });
    assert.strictEqual(calls.length, 1, "exactly one tirion call");
    const call = calls[0];
    assert.strictEqual(call.file, process.env.TIRION_BIN ?? "/usr/bin/node");
    assert.ok(call.args.includes("-C"));
    assert.ok(call.args.includes("/work/repo"));
    assert.strictEqual(findArg(call, "--prompt"), "express was upgraded from 4.19.2 to 4.21.2 and these tests now fail: Expected 42 but got 17. Fix the application code so the tests pass on 4.21.2. Do not edit any test file, package.json or package-lock.json.");
    assert.strictEqual(findArg(call, "--format"), "result-json");
    assert.strictEqual(findArg(call, "--prompt-permission-mode"), "fail-on-ask");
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
    assert.strictEqual(findArg(call, "--build-base-model"), undefined, "must not add --build-base-model without model");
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
    const runner = makeFakeRunner(calls, { exitCode: 1, stdout: "x".repeat(5000) });
    const result = await tirionFix({ ...baseOptions(), runner });
    assert.strictEqual(result.ok, false);
    assert.strictEqual(result.reason, "tirion-failed");
    assert.strictEqual(result.outputTail?.length, 4000, "outputTail must be capped at 4000");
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

  function makeGitRunner(diffOutput: string, untrackedOutput: string): CommandRunner {
    return async (file: string, args: string[], options: { cwd: string; env?: Record<string, string> }): Promise<string> => {
      calls.push({ file, args, cwd: options.cwd, env: options.env });
      if (args.some(arg => arg === "diff")) return diffOutput;
      if (args.some(arg => arg === "ls-files")) return untrackedOutput;
      return "";
    };
  }

  it("returns ok for an app-only change", async () => {
    const runner = makeGitRunner("src/app.ts\n", "");
    const result = await guardChangedFiles("/work/repo", runner);
    assert.strictEqual(result.ok, true);
    assert.deepStrictEqual(result.changed, ["src/app.ts"]);
    assert.deepStrictEqual(result.forbidden, []);
    assert.strictEqual(calls.length, 2, "guardChangedFiles runs diff and ls-files");
    assert.strictEqual(calls[0].file, "/usr/bin/git");
    assert.deepStrictEqual(calls[0].args, ["-C", "/work/repo", "diff", "--name-only"]);
    assert.deepStrictEqual(calls[1].args, ["-C", "/work/repo", "ls-files", "--others", "--exclude-standard"]);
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
