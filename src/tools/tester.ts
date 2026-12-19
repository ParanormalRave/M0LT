import { execFile } from "node:child_process";
import { promises as fs } from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";

export interface TestUpgradeResult {
  passed: boolean;
  exitCode: number | null;
  durationMs: number;
  outputTail: string;
  lockfile: boolean;
}

export interface CommandRunner {
  (command: string, args: string[], options: { cwd: string; timeout: number; maxOutput: number; env?: NodeJS.ProcessEnv }): Promise<{ exitCode: number | null; stdout: string; stderr: string; timedOut: boolean }>;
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

function createDefaultRunner(): CommandRunner {
  return async (command, args, options) => {
    const { cwd, timeout, maxOutput, env } = options;
    return new Promise((resolve) => {
      let stdout = "";
      let stderr = "";
      let timedOut = false;

      const child = execFile(command, args, { cwd, timeout, maxBuffer: maxOutput, env }, (error, _stdout, _stderr) => {
        stdout = _stdout;
        stderr = _stderr;
        if (error && error.name === "TimeoutError") {
          timedOut = true;
          resolve({ exitCode: null, stdout, stderr, timedOut: true });
        } else {
          resolve({ exitCode: error ? (error as any).code ?? 1 : 0, stdout, stderr, timedOut: false });
        }
      });

      child.on("error", (err) => {
        if (!timedOut) {
          resolve({ exitCode: null, stdout, stderr, timedOut: false });
        }
      });
    });
  };
}

export async function testUpgrade(
  repoDir: string,
  runId: string,
  name: string,
  toVersion: string,
  runner: CommandRunner = createDefaultRunner()
): Promise<TestUpgradeResult> {
  if (!validatePackageName(name)) {
    throw new Error(`Invalid package name: ${name}`);
  }
  if (!validateVersion(toVersion)) {
    throw new Error(`Invalid version: ${toVersion}`);
  }

  const tempDir = path.join(path.dirname(repoDir), `test-${runId}-${name}-${randomUUID()}`);
  const startTime = Date.now();

  try {
    // Copy repo to temp directory
    await fs.cp(repoDir, tempDir, { recursive: true });

    // Check for package-lock.json to decide between npm ci and npm install
    const hasLockfile = await fs.access(path.join(tempDir, "package-lock.json")).then(() => true).catch(() => false);
    const installCmd = hasLockfile ? "npm ci" : "npm install";

    // Build podman command with custom config directories to avoid sandbox issues
    const podmanConfigDir = path.join(tempDir, ".podman");
    const podmanRunDir = path.join(tempDir, ".podman-run");
    await fs.mkdir(podmanConfigDir, { recursive: true });
    await fs.mkdir(podmanRunDir, { recursive: true });
    
    // Set environment variables to redirect podman's config/runtime directories
    const env = {
      ...process.env,
      CONTAINERS_STORAGE_CONF: path.join(podmanConfigDir, "storage.conf"),
      XDG_RUNTIME_DIR: podmanRunDir,
      HOME: tempDir
    };

    // Create minimal storage.conf
    await fs.writeFile(path.join(podmanConfigDir, "storage.conf"), 
      `[storage]
driver = "overlay"
runroot = "${podmanRunDir}"
graphroot = "${podmanConfigDir}"
`);

    const podmanArgs = [
      "--root", podmanConfigDir,
      "--runroot", podmanRunDir,
      "run", "--rm",
      "--userns=keep-id",
      "--memory=2g",
      "--cpus=2",
      "-v", `${tempDir}:/app:Z`,
      "-w", "/app",
      "docker.io/library/node:24-slim",
      "sh", "-c",
      `${installCmd} && npm install ${name}@${toVersion} --save-exact && npm test`
    ];

    const { exitCode, stdout, stderr, timedOut } = await runner("podman", podmanArgs, {
      cwd: tempDir,
      timeout: 10 * 60 * 1000, // 10 minutes
      maxOutput: 1024 * 1024, // 1MB
      env
    });

    const durationMs = Date.now() - startTime;
    const combined = stderr ? `${stdout}\n${stderr}` : stdout;
    const outputTail = combined.slice(-4000);

    return {
      passed: !timedOut && exitCode === 0,
      exitCode: timedOut ? null : exitCode,
      durationMs,
      outputTail,
      lockfile: hasLockfile
    };
  } finally {
    // Always clean up temp directory
    await fs.rm(tempDir, { recursive: true, force: true }).catch(() => {});
  }
}