import { execFile } from "node:child_process";
import type { Store } from "../store/db.ts";
import { testUpgrade, type TestUpgradeResult } from "./tester.ts";

// Absolute path so git never resolves through PATH; execFile takes argv only, never a shell string.
const GIT_BIN = "/usr/bin/git";
const GIT_AUTHOR = "M0LT <m0lt@users.noreply.github.com>";
const GITHUB_API = "https://api.github.com";
const SONAR_API = "https://sonarcloud.io";
const BASIC_AUTH_RE = /Authorization:\s*Basic\s+[A-Za-z0-9+/=]+/g;

/** Runs a command and resolves with stdout, or rejects on failure. */
export interface CommandRunner {
  (file: string, args: string[], options: { cwd: string; env?: Record<string, string> }): Promise<string>;
}

export interface PushFixBranchOptions {
  repoDir: string;
  ownerRepo: string;
  name: string;
  toVersion: string;
  token: string;
  report: string;
  /** Optional branch override; defaults to buildFixBranch(name, toVersion). */
  branch?: string;
  fetchImpl?: typeof fetch;
  runCommand?: CommandRunner;
}

export interface FixBranchResult {
  branch: string;
  prNumber: number;
  prUrl: string;
  compareUrl: string;
  linesAdded: number;
  linesRemoved: number;
  filesChanged: number;
}

export interface GetSonarGateOptions {
  projectKey: string;
  pullRequest: number;
  sonarToken: string;
  /** Delay between polls; defaults to 15 seconds. */
  pollIntervalMs?: number;
  /** Give up after this long; defaults to 10 minutes. */
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
  /** Injectable clock; defaults to Date.now. */
  now?: () => number;
  /** Injectable sleep; defaults to setTimeout. */
  sleep?: (ms: number) => Promise<void>;
  /** Injectable for uniformity with pushFixBranch; getSonarGate itself runs no local commands. */
  runCommand?: CommandRunner;
}

export type SonarGateResult = "PASSED" | "FAILED" | null;

/** Strips Basic auth material and any supplied secrets from text that may reach errors. */
function redactSecrets(text: string, ...secrets: Array<string | undefined>): string {
  let out = text.replace(BASIC_AUTH_RE, "Authorization: Basic [REDACTED]");
  for (const secret of secrets) {
    if (secret) out = out.split(secret).join("[REDACTED]");
  }
  return out;
}

function toCleanError(error: unknown, ...secrets: Array<string | undefined>): Error {
  const message = error instanceof Error ? error.message : String(error);
  return new Error(redactSecrets(message, ...secrets));
}

/** Branch name is "m0lt/fix-<name>-<toVersion>"; "/" and "@" in the name become "-". */
export function buildFixBranch(name: string, toVersion: string): string {
  return `m0lt/fix-${name.replace(/[/@]/g, "-")}-${toVersion}`;
}

/** Throws if the branch is main or does not start with "m0lt/fix-", so main is never pushed to. */
export function assertSafeFixBranch(branch: string): void {
  if (branch === "main") {
    throw new Error("refusing to operate on branch main");
  }
  if (!branch.startsWith("m0lt/fix-")) {
    throw new Error(`invalid fix branch "${branch}": must start with "m0lt/fix-"`);
  }
}

function validatePackageName(name: string): boolean {
  // npm package name rules: lowercase, can include @scope/, hyphens, underscores, dots
  // Must not start with . or _
  if (name.startsWith("@")) {
    const parts = name.split("/");
    if (parts.length !== 2) return false;
    const scope = parts[0].slice(1); // Remove @
    const pkg = parts[1];
    if (!scope || !pkg) return false;
    if (scope.startsWith(".") || scope.startsWith("_")) return false;
    if (pkg.startsWith(".") || pkg.startsWith("_")) return false;
    if (!/^[a-z0-9][a-z0-9._-]*$/.test(scope)) return false;
    if (!/^[a-z0-9][a-z0-9._-]*$/.test(pkg)) return false;
    return true;
  }
  // Unscoped package
  if (!name || name.startsWith(".") || name.startsWith("_")) return false;
  if (!/^[a-z0-9][a-z0-9._-]*$/.test(name)) return false;
  return true;
}

function validateVersion(version: string): boolean {
  // Basic semver-like validation: digits, dots, hyphens, plus for pre-release/build
  return /^[0-9]+(\.[0-9]+)*(-[0-9A-Za-z.-]+)?(\+[0-9A-Za-z.-]+)?$/.test(version);
}

function defaultRunCommand(file: string, args: string[], options: { cwd: string; env?: Record<string, string> }): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(file, args, { cwd: options.cwd, env: options.env, encoding: "utf8" }, (error, stdout, stderr) => {
      if (error) {
        // execFile embeds the full command line in error.message; redact auth material.
        reject(new Error(redactSecrets(`${error.message}${stderr ? `\n${stderr}` : ""}`)));
      } else {
        resolve(String(stdout));
      }
    });
  });
}

/** Parses " N files changed, N insertions(+), N deletions(-)"; missing parts count as 0. */
function parseShortstat(stat: string): { filesChanged: number; linesAdded: number; linesRemoved: number } {
  const result = { filesChanged: 0, linesAdded: 0, linesRemoved: 0 };
  for (const part of stat.split(",")) {
    const trimmed = part.trim();
    const count = Number.parseInt(trimmed, 10);
    if (Number.isNaN(count)) continue;
    if (trimmed.includes("file")) result.filesChanged = count;
    else if (trimmed.includes("insertion")) result.linesAdded = count;
    else if (trimmed.includes("deletion")) result.linesRemoved = count;
  }
  return result;
}
/** Bump one dependency in place via a Podman container, then verify the result with the fix pipeline. */
export async function bumpDependency(repoDir: string, name: string, version: string, runner: CommandRunner): Promise<void> {
  if (!validatePackageName(name)) {
    throw new Error(`Invalid package name: ${name}`);
  }
  if (!validateVersion(version)) {
    throw new Error(`Invalid version: ${version}`);
  }

  const podmanArgs = [
    "run", "--rm",
    "--userns=keep-id",
    "-v", `${repoDir}:/app:Z`,
    "-w", "/app",
    "docker.io/library/node:24-slim",
    "npm", "install", `${name}@${version}`, "--save-exact", "--package-lock-only", "--ignore-scripts"
  ];

  await runner("podman", podmanArgs, { cwd: repoDir });
}

export async function pushFixBranch(options: PushFixBranchOptions): Promise<FixBranchResult> {
  const {
    repoDir,
    ownerRepo,
    name,
    toVersion,
    token,
    report,
    branch: branchOverride,
    fetchImpl = globalThis.fetch,
    runCommand = defaultRunCommand
  } = options;

  const branch = branchOverride ?? buildFixBranch(name, toVersion);
  assertSafeFixBranch(branch);
  const title = `fix: upgrade ${name} to ${toVersion}`;

  try {
    const git = (args: string[], opts?: { env?: Record<string, string> }) => runCommand(GIT_BIN, args, { cwd: repoDir, ...opts });

    await git(["checkout", "-b", branch]);
    await git(["add", "-A"]);
    await git([
      "-c", "user.name=M0LT",
      "-c", "user.email=m0lt@users.noreply.github.com",
      "commit", "--author", GIT_AUTHOR,
      "-m", title
    ]);

    // The auth header reaches git only through environment variables, never as a command argument,
    // so it never appears in git's argument logging, remote URLs, or error messages.
    const basicAuth = Buffer.from(`x-access-token:${token}`).toString("base64");
    const remoteUrl = `https://github.com/${ownerRepo}.git`;
    await git(
      ["push", remoteUrl, `HEAD:refs/heads/${branch}`],
      {
        env: {
          GIT_CONFIG_COUNT: "1",
          GIT_CONFIG_KEY_0: "http.extraHeader",
          GIT_CONFIG_VALUE_0: `Authorization: Basic ${basicAuth}`
        }
      }
    );

    const { filesChanged, linesAdded, linesRemoved } = parseShortstat(
      await git(["diff", "--shortstat", "HEAD~1", "HEAD"])
    );

    const prResponse = await fetchImpl(`${GITHUB_API}/repos/${ownerRepo}/pulls`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ title, head: branch, base: "main", body: report, draft: true })
    });
    if (!prResponse.ok) {
      throw new Error(`failed to create draft pull request: ${prResponse.status} ${prResponse.statusText}`);
    }
    const pr = await prResponse.json() as { number: number; html_url: string };

    return {
      branch,
      prNumber: pr.number,
      prUrl: pr.html_url,
      compareUrl: `https://github.com/${ownerRepo}/compare/main...${branch}`,
      linesAdded,
      linesRemoved,
      filesChanged
    };
  } catch (error) {
    // Never let the token, raw or base64, escape in a thrown error.
    throw toCleanError(error, token);
  }
}

export async function getSonarGate(options: GetSonarGateOptions): Promise<SonarGateResult> {
  const {
    projectKey,
    pullRequest,
    sonarToken,
    pollIntervalMs = 15_000,
    timeoutMs = 10 * 60 * 1000,
    fetchImpl = globalThis.fetch,
    now = defaultNow,
    sleep = defaultSleep
  } = options;

  const url = `${SONAR_API}/api/qualitygates/project_status?projectKey=${encodeURIComponent(projectKey)}&pullRequest=${encodeURIComponent(String(pullRequest))}`;
  const deadline = now() + timeoutMs;

  for (;;) {
    let status: string | undefined;
    try {
      const response = await fetchImpl(url, { headers: { Authorization: `Bearer ${sonarToken}` } });
      if (response.ok) {
        const data = await response.json() as { projectStatus?: { status?: string } };
        status = data.projectStatus?.status;
      }
    } catch {
      // Network or decoding failure: the analysis may not exist yet; keep polling.
    }

    if (status === "OK") return "PASSED";
    if (status === "ERROR") return "FAILED";
    if (now() + pollIntervalMs > deadline) return null; // timeout: null, never PASSED
    await sleep(pollIntervalMs);
  }
}

function defaultNow(): number {
  return Date.now();
}

function defaultSleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

/** Result returned by Tirion's --format result-json output. */
export interface ResultJsonSummary {
  ok?: boolean;
  summary?: string | null;
  reason?: "timeout" | "connection-lost" | "tirion-failed";
  outputTail?: string;
}

/** Options for tirionFix, mirroring the validation rules tester.ts applies. */
export interface TirionFixOptions {
  repoDir: string;
  name: string;
  fromVersion: string;
  toVersion: string;
  failingOutput: string;
  /** Defaults to process.env.TIRION_BIN. */
  tirionBin?: string;
  /** Optional base model override; defaults to process.env.M0LT_FIX_MODEL. */
  model?: string;
  timeoutSeconds?: number;
  /** Injectable runner of the same CommandRunner style as pushFixBranch. */
  runner?: CommandRunner;
}

/** Runs Tirion headless to repair app code after a dependency upgrade broke the tests. */
export async function tirionFix(opts: TirionFixOptions): Promise<ResultJsonSummary> {
  const {
    repoDir,
    name,
    fromVersion,
    toVersion,
    failingOutput,
    tirionBin = process.env.TIRION_BIN ?? "/usr/bin/node",
    model = process.env.M0LT_FIX_MODEL,
    timeoutSeconds = 600,
    runner: injectedRunner
  } = opts;

  if (!validatePackageName(name)) {
    throw new Error(`Invalid package name: ${name}`);
  }
  if (!validateVersion(fromVersion)) {
    throw new Error(`Invalid version: ${fromVersion}`);
  }
  if (!validateVersion(toVersion)) {
    throw new Error(`Invalid version: ${toVersion}`);
  }

  const promptText =
    `${name} was upgraded from ${fromVersion} to ${toVersion} and these tests now fail: ${failingOutput}. Fix the application code so the tests pass on ${toVersion}. Do not edit any test file, package.json or package-lock.json.`;

  const args: string[] = [
    "--prompt", promptText,
    "--format", "result-json",
    "--prompt-permission-mode", "fail-on-ask",
    "--access", "workspace",
    "--ephemeral",
    "--max-model-requests", "40",
    "--timeout", String(timeoutSeconds),
    ...(model ? ["--build-base-model", model] : [])
  ];

  const run = injectedRunner ?? defaultTirionRunner;
  const result: ResultJsonSummary = { ok: false, summary: null };

  try {
    const stdout = await run(tirionBin, ["-C", repoDir, ...args], { cwd: repoDir });
    return {
      ok: true,
      summary: parseResultJsonSummary(stdout)
    };
  } catch (error) {
    const err = error as Error & { code?: number | string; stdout?: string; stderr?: string };
    const exitCode = err.code === undefined ? undefined : Number(err.code);
    const stdout = err.stdout ?? "";
    const stderr = err.stderr ?? "";

    if (exitCode === 143) {
      return { ok: false, reason: "timeout", summary: null };
    }
    if (exitCode === 75) {
      return { ok: false, reason: "connection-lost", summary: null };
    }
    const combined = stdout ? (stderr ? `${stdout}\n${stderr}` : stdout) : stderr;
    return {
      ok: false,
      reason: "tirion-failed",
      outputTail: combined.slice(-4000),
      summary: null
    };
  }
}

function defaultTirionRunner(file: string, args: string[], options: { cwd: string; env?: Record<string, string> }): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(file, args, { cwd: options.cwd, env: options.env, encoding: "utf8", maxBuffer: 1024 * 1024 }, (error, stdout, stderr) => {
      if (error) {
        (error as Error & { stdout?: string; stderr?: string }).stdout = stdout;
        (error as Error & { stdout?: string; stderr?: string }).stderr = stderr;
        reject(error);
      } else {
        resolve(String(stdout));
      }
    });
  });
}


/** Result of guardChangedFiles: every changed path, the forbidden subset, and whether the change is app-only. */
export interface GuardChangedFilesResult {
  ok: boolean;
  changed: string[];
  forbidden: string[];
}

const FORBIDDEN_PATH_SEGMENTS = new Set(["test", "tests", "__tests__"]);

function splitPaths(output: string): string[] {
  return output.split("\n").map(line => line.trim()).filter(Boolean);
}

/** True when the path is outside app code: test/spec files, test directories, lockfiles, or CI config. */
function isForbiddenPath(filePath: string): boolean {
  if (/\.(test|spec)\./.test(filePath)) return true;
  const segments = filePath.split("/");
  if (segments.some(segment => FORBIDDEN_PATH_SEGMENTS.has(segment))) return true;
  if (filePath === "package.json" || filePath === "package-lock.json") return true;
  if (filePath.startsWith(".github/")) return true;
  return false;
}

/** Lists changed tracked files plus new untracked files, then flags anything outside app code. */
export async function guardChangedFiles(
  repoDir: string,
  runner: CommandRunner = defaultRunCommand
): Promise<GuardChangedFilesResult> {
  const runGit = (args: string[]) => runner(GIT_BIN, ["-C", repoDir, ...args], { cwd: repoDir });

  const diffOutput = await runGit(["diff", "--name-only"]);
  const untrackedOutput = await runGit(["ls-files", "--others", "--exclude-standard"]);

  const changed = splitPaths(`${diffOutput}\n${untrackedOutput}`);
  const forbidden = changed.filter(isForbiddenPath);

  return { ok: forbidden.length === 0, changed, forbidden };
}

/** Undoes a rejected fix attempt: discard working-tree changes and remove untracked files. */
export async function revertChanges(repoDir: string, runner: CommandRunner = defaultRunCommand): Promise<void> {
  const runGit = (args: string[]) => runner(GIT_BIN, args, { cwd: repoDir });

  await runGit(["checkout", "--", "."]);
  await runGit(["clean", "-fd"]);
}

function parseResultJsonSummary(stdout: string): string | null {
  try {
    const data = JSON.parse(stdout) as Record<string, unknown>;
    if (data && typeof data === "object") {
      const summary = data["summary"];
      if (typeof summary === "string") return summary;
      const result = data["result"];
      if (result && typeof result === "object") {
        const nestedSummary = (result as Record<string, unknown>)["summary"];
        if (typeof nestedSummary === "string") return nestedSummary;
      }
    }
  } catch {
    // result-json failed to parse: ok stays true, summary stays null
  }
  return null;
}

/** Options for attemptFix. tirionFix/guardChangedFiles/revertChanges/testUpgrade default to the real implementations. */
export interface AttemptFixOptions {
  store: Store;
  runId: string;
  name: string;
  fromVersion: string;
  toVersion: string;
  repoDir: string;
  failingOutput: string;
  tirionFix?: (opts: TirionFixOptions) => Promise<ResultJsonSummary>;
  guardChangedFiles?: (repoDir: string, runner?: CommandRunner) => Promise<GuardChangedFilesResult>;
  revertChanges?: (repoDir: string, runner?: CommandRunner) => Promise<void>;
  testUpgrade?: (repoDir: string, runId: string, name: string, toVersion: string, runner?: CommandRunner) => Promise<TestUpgradeResult>;
}

/** Attempts to fix a broken upgrade at most twice.
 * Steps per attempt:
 * 1. store.recordFixAttempt (stops if limit reached)
 * 2. tirionFix -> revert on failure, retry with same failingOutput
 * 3. guardChangedFiles -> revert on rejection, retry
 * 4. testUpgrade -> pass returns { fixed: true }; fail reverts and retry uses new outputTail
 * Logs each step with store.addLog under agent "fixer".
 */
export async function attemptFix(opts: AttemptFixOptions): Promise<{ fixed: boolean; attempts: number; summary?: string; lastOutput?: string }> {
  const {
    store,
    runId,
    name,
    fromVersion,
    toVersion,
    repoDir,
    failingOutput,
    tirionFix: tirionFixImpl = tirionFix,
    guardChangedFiles: guardChangedFilesImpl = guardChangedFiles,
    revertChanges: revertChangesImpl = revertChanges,
    testUpgrade: testUpgradeImpl = testUpgrade
  } = opts;

  let attempts = 0;
  let currentFailingOutput = failingOutput;
  const MAX_ATTEMPTS = 2;

  while (attempts < MAX_ATTEMPTS) {
    // 1. record attempt; stop when the store limit is reached.
    try {
      attempts = store.recordFixAttempt(runId, name);
    } catch {
      return { fixed: false, attempts, lastOutput: currentFailingOutput };
    }

    store.addLog(runId, new Date().toISOString(), "fixer", "attempt", "fixer.attempt", `attempt ${attempts}`);

    // 2. tirionFix
    const tirionResult = await tirionFixImpl({
      repoDir,
      name,
      fromVersion,
      toVersion,
      failingOutput: currentFailingOutput
    });

    store.addLog(runId, new Date().toISOString(), "fixer", "tirionFix", "fixer.tirionFix", JSON.stringify({ ok: tirionResult.ok, reason: tirionResult.reason }));

    if (!tirionResult.ok) {
      await revertChangesImpl(repoDir);
      store.addLog(runId, new Date().toISOString(), "fixer", "revertChanges", "fixer.revertChanges", "tirionFix failed");
      continue;
    }

    // 3. guardChangedFiles
    const guardResult = await guardChangedFilesImpl(repoDir);

    store.addLog(runId, new Date().toISOString(), "fixer", "guardChangedFiles", "fixer.guardChangedFiles", JSON.stringify({ ok: guardResult.ok, forbidden: guardResult.forbidden }));

    if (!guardResult.ok) {
      await revertChangesImpl(repoDir);
      store.addLog(runId, new Date().toISOString(), "fixer", "revertChanges", "fixer.revertChanges", "guardChangedFiles rejected");
      continue;
    }

    // 4. testUpgrade
    const testResult = await testUpgradeImpl(repoDir, runId, name, toVersion);

    store.addLog(runId, new Date().toISOString(), "fixer", "testUpgrade", "fixer.testUpgrade", JSON.stringify({ passed: testResult.passed, outputTail: testResult.outputTail }));

    if (testResult.passed) {
      return { fixed: true, attempts, summary: tirionResult.summary ?? null };
    }

    // test failed: revert and retry with the new output tail
    await revertChangesImpl(repoDir);
    store.addLog(runId, new Date().toISOString(), "fixer", "revertChanges", "fixer.revertChanges", "testUpgrade failed");
    currentFailingOutput = testResult.outputTail;
  }

  return { fixed: false, attempts, lastOutput: currentFailingOutput };
}

/** runFixer executes the full fix pipeline: attemptFix → bumpDependency → pushFixBranch → getSonarGate, then stores a verdict. */
/** "owner/repo" from an https GitHub URL, e.g. https://github.com/ParanormalRave/m0lt-demo-app -> ParanormalRave/m0lt-demo-app. */
export function ownerRepoFromUrl(repoUrl: string): string {
  try {
    const parts = new URL(repoUrl).pathname.split("/").filter(Boolean).slice(0, 2);
    if (parts.length < 2) return "";
    const repo = parts[1].endsWith(".git") ? parts[1].slice(0, -4) : parts[1];
    return `${parts[0]}/${repo}`;
  } catch {
    return "";
  }
}

export async function runFixer(opts: {
  store: Store;
  runId: string;
  name: string;
  fromVersion: string;
  toVersion: string;
  repoDir: string;
  failingOutput: string;
  tirionFix?: (opts: TirionFixOptions) => Promise<ResultJsonSummary>;
  guardChangedFiles?: (repoDir: string, runner?: CommandRunner) => Promise<GuardChangedFilesResult>;
  revertChanges?: (repoDir: string, runner?: CommandRunner) => Promise<void>;
  testUpgrade?: (repoDir: string, runId: string, name: string, toVersion: string, runner?: CommandRunner) => Promise<TestUpgradeResult>;
  bumpDependency?: (repoDir: string, name: string, version: string, runner: CommandRunner) => Promise<void>;
  pushFixBranch?: (options: PushFixBranchOptions) => Promise<FixBranchResult>;
  getSonarGate?: (options: GetSonarGateOptions) => Promise<SonarGateResult>;
  runner?: CommandRunner
}): Promise<{ fixed: boolean; verdict: string; attempts: number; prNumber?: number; branch?: string; reason?: string }> {
  const {
    store,
    runId,
    name,
    fromVersion,
    toVersion,
    repoDir,
    failingOutput,
    tirionFix: tirionFixImpl = tirionFix,
    guardChangedFiles: guardChangedFilesImpl = guardChangedFiles,
    revertChanges: revertChangesImpl = revertChanges,
    testUpgrade: testUpgradeImpl = testUpgrade,
    bumpDependency: bumpDependencyImpl = bumpDependency,
    pushFixBranch: pushFixBranchImpl = pushFixBranch,
    getSonarGate: getSonarGateImpl = getSonarGate,
    runner = defaultRunCommand
  } = opts;

  const result = await attemptFix({
    store,
    runId,
    name,
    fromVersion,
    toVersion,
    repoDir,
    failingOutput,
    tirionFix: tirionFixImpl,
    guardChangedFiles: guardChangedFilesImpl,
    revertChanges: revertChangesImpl,
    testUpgrade: testUpgradeImpl
  });

  if (!result.fixed) {
    store.setVerdict(runId, name, "BREAKS", { detail: result.lastOutput ?? "" });
    return { fixed: false, verdict: "BREAKS", attempts: result.attempts, reason: result.lastOutput ?? "" };
  }

  // Bump the dependency in place.
  await bumpDependencyImpl(repoDir, name, toVersion, runner);

  // Push the fix branch and create a draft PR.
  const branchResult = await pushFixBranchImpl({
    repoDir,
    ownerRepo: ownerRepoFromUrl(process.env.M0LT_REPO_URL ?? ""),
    name,
    toVersion,
    token: process.env.GITHUB_TOKEN ?? "",
    report: `M0LT upgraded ${name} to ${toVersion}. The upgrade broke the tests, Tirion patched the app code (tests and package.json untouched), and the tests pass again in a clean Podman sandbox. Draft PR: please review before merging.`
  } as PushFixBranchOptions);

  // Check the SonarQube quality gate.
  const gate = await getSonarGateImpl({
    projectKey: process.env.SONAR_PROJECT_KEY ?? name,
    pullRequest: branchResult.prNumber,
    sonarToken: process.env.SONAR_TOKEN ?? ""
  } as GetSonarGateOptions);

  if (gate === "PASSED") {
    store.setVerdict(runId, name, "FIXED", {
      fix_branch: branchResult.branch,
      sonar_gate: "PASSED",
      linesAdded: branchResult.linesAdded,
      linesRemoved: branchResult.linesRemoved,
      detail: branchResult.compareUrl
    });
    return { fixed: true, verdict: "FIXED", attempts: result.attempts, prNumber: branchResult.prNumber, branch: branchResult.branch };
  }

  const reason = gate === null ? "SonarQube gate timeout or unavailable" : gate;
  store.setVerdict(runId, name, "REVIEW", { detail: reason });
  return { fixed: true, verdict: "REVIEW", attempts: result.attempts, prNumber: branchResult.prNumber, branch: branchResult.branch, reason };
}

