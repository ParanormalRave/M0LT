import { execFile } from "node:child_process";
import { promises as fs } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const SAFE_PATH = process.platform === "win32"
  ? "C:\\Program Files\\Git\\cmd;C:\\Windows\\System32"
  : "/usr/local/bin:/usr/bin:/bin";
export interface CloneResult {
  repoDir: string;
  reused: boolean;
}

export interface Manifest {
  name: string;
  dependencies: Record<string, string>;
  devDependencies: Record<string, string>;
}

export interface VersionInfo {
  version: string;
  isStable: boolean;
}

function isValidUrl(repoUrl: string): boolean {
  try {
    const url = new URL(repoUrl);
    return url.protocol === "https:";
  } catch {
    return false;
  }
}

function isNormalVersion(version: string): boolean {
  if (version.startsWith("workspace:")) return false;
  if (version.startsWith("file:")) return false;
  if (version.startsWith("link:")) return false;
  if (version.startsWith("git+")) return false;
  if (version.startsWith("http")) return false;
  return true;
}

function isStableVersion(version: string): boolean {
  return !version.includes("-");
}

function getHighestStableVersion(versions: Record<string, any>): string | null {
  const stableVersions = Object.keys(versions)
    .filter(isStableVersion)
    .sort((a, b) => {
      const pa = a.split(".").map(Number);
      const pb = b.split(".").map(Number);
      for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
        const va = pa[i] ?? 0;
        const vb = pb[i] ?? 0;
        if (va !== vb) return vb - va;
      }
      return 0;
    });
  return stableVersions[0] ?? null;
}

export async function cloneTargetRepo(repoUrl: string, runId: string): Promise<CloneResult> {
  if (!isValidUrl(repoUrl)) {
    throw new Error("Only https:// URLs are allowed");
  }

  const workDir = path.join(__dirname, "..", "..", "work", runId);
  const repoDir = path.join(workDir, "repo");

  await fs.mkdir(workDir, { recursive: true });

  const reused = await fs.access(repoDir).then(() => true).catch(() => false);

  if (!reused) {
    await new Promise<void>((resolve, reject) => {
      const child = execFile("/usr/bin/git", ["clone", "--depth", "1", repoUrl, repoDir], { env: { ...process.env, PATH: SAFE_PATH } }, (error) => {
        if (error) {
          reject(new Error(`git clone failed: ${error.message}`));
        } else {
          resolve();
        }
      });
    });
  }

  return { repoDir, reused };
}

export async function readManifest(repoDir: string): Promise<Manifest> {
  const pkgPath = path.join(repoDir, "package.json");
  const content = await fs.readFile(pkgPath, "utf-8");
  const pkg = JSON.parse(content);

  const dependencies: Record<string, string> = {};
  const devDependencies: Record<string, string> = {};

  for (const [name, version] of Object.entries(pkg.dependencies ?? {})) {
    if (typeof version === "string" && isNormalVersion(version)) {
      dependencies[name] = version;
    }
  }

  for (const [name, version] of Object.entries(pkg.devDependencies ?? {})) {
    if (typeof version === "string" && isNormalVersion(version)) {
      devDependencies[name] = version;
    }
  }

  return {
    name: pkg.name ?? "unknown",
    dependencies,
    devDependencies
  };
}

export async function getLatestStable(packageName: string, fetchImpl: typeof fetch = globalThis.fetch): Promise<string> {
  const url = `https://registry.npmjs.org/${encodeURIComponent(packageName)}`;

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 10000);

  try {
    const response = await fetchImpl(url, { signal: controller.signal });
    clearTimeout(timeoutId);

    if (!response.ok) {
      throw new Error(`npm registry returned ${response.status}`);
    }

    const data = await response.json();
    const latest = data["dist-tags"]?.latest;

    if (latest && isStableVersion(latest)) {
      return latest;
    }

    const highestStable = getHighestStableVersion(data.versions ?? {});
    if (highestStable) {
      return highestStable;
    }

    throw new Error(`No stable version found for ${packageName}`);
  } catch (error) {
    clearTimeout(timeoutId);
    if (error instanceof Error && error.name === "AbortError") {
      throw new Error(`Timeout fetching ${packageName} after 10 seconds`);
    }
    throw error;
  }
}