import { execFile } from "node:child_process";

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
  const files = /(\d+) files? changed/.exec(stat);
  const added = /(\d+) insertions?\(\+\)/.exec(stat);
  const removed = /(\d+) deletions?\(-\)/.exec(stat);
  return {
    filesChanged: files ? Number.parseInt(files[1], 10) : 0,
    linesAdded: added ? Number.parseInt(added[1], 10) : 0,
    linesRemoved: removed ? Number.parseInt(removed[1], 10) : 0
  };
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

