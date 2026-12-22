import { jsonObjectSchema, tool, type JsonObject } from "@future-agi/omega-core";
import { cloneTargetRepo, readManifest, getLatestStable } from "./tools/scout.ts";
import { queryOsv } from "./tools/sentry.ts";
import { testUpgrade } from "./tools/tester.ts";
import { buildReport, postDiscord } from "./tools/herald.ts";

const scaffoldToolInput = jsonObjectSchema({}, {
  additionalProperties: true,
  description: "Scaffolded tool input. Replace with a stricter schema before production."
});

const cloneTargetRepoTool = tool({
  name: "clone_target_repo",
  description: "Shallow-clone a repository into work/<runId>/repo using git clone --depth 1. Only https:// URLs allowed.",
  inputSchema: jsonObjectSchema({
    properties: {
      runId: { type: "string" },
      repoUrl: { type: "string" }
    },
    required: ["runId", "repoUrl"],
    additionalProperties: false
  }),
  annotations: {
    title: "Clone Target Repo",
    readOnly: false,
    destructive: false,
    idempotent: true,
    risk: "low",
    approval: { mode: "never", reason: "Only writes inside work/. Unattended by design." },
    evidence: { required: true, kinds: ["argument_keys", "content_preview"], maxPreviewChars: 1200 },
    provenance: { kind: "local", source: "m0lt" }
  },
  async execute(input: JsonObject) {
    const { runId, repoUrl } = input as { runId: string; repoUrl: string };
    const result = await cloneTargetRepo(repoUrl, runId);
    return { tool: "clone_target_repo", status: "success", repoDir: result.repoDir, reused: result.reused } as JsonObject;
  }
});

const readManifestTool = tool({
  name: "read_manifest",
  description: "Read package.json and return dependencies and devDependencies as name -> version range.",
  inputSchema: jsonObjectSchema({
    properties: {
      runId: { type: "string" }
    },
    required: ["runId"],
    additionalProperties: false
  }),
  annotations: {
    title: "Read Manifest",
    readOnly: true,
    destructive: false,
    idempotent: true,
    risk: "low",
    approval: { mode: "never", reason: "Read-only." },
    evidence: { required: true, kinds: ["argument_keys", "content_preview"], maxPreviewChars: 1200 },
    provenance: { kind: "local", source: "m0lt" }
  },
  async execute(input: JsonObject) {
    const { runId } = input as { runId: string };
    const workDir = new URL(`../../work/${runId}/repo`, import.meta.url).pathname;
    const manifest = await readManifest(workDir);
    return { tool: "read_manifest", status: "success", ...manifest } as JsonObject;
  }
});

const getLatestStableTool = tool({
  name: "get_latest_stable",
  description: "Fetch the latest stable version from npm registry (no pre-releases).",
  inputSchema: jsonObjectSchema({
    properties: {
      name: { type: "string" },
      current: { type: "string" }
    },
    required: ["name", "current"],
    additionalProperties: false
  }),
  annotations: {
    title: "Get Latest Stable",
    readOnly: true,
    destructive: false,
    idempotent: true,
    risk: "low",
    approval: { mode: "never", reason: "Read-only public API." },
    evidence: { required: true, kinds: ["argument_keys", "content_preview"], maxPreviewChars: 1200 },
    provenance: { kind: "local", source: "m0lt" }
  },
  async execute(input: JsonObject) {
    const { name } = input as { name: string; current: string };
    const version = await getLatestStable(name);
    return { tool: "get_latest_stable", status: "success", name, latest: version } as JsonObject;
  }
});

const queryOsvTool = tool({
  name: "query_osv",
  description: "Check a package version against OSV.dev for known vulnerabilities.",
  inputSchema: jsonObjectSchema({
    properties: {
      name: { type: "string" },
      version: { type: "string" }
    },
    required: ["name", "version"],
    additionalProperties: false
  }),
  annotations: {
    title: "Query OSV",
    readOnly: true,
    destructive: false,
    idempotent: true,
    risk: "low",
    approval: { mode: "never", reason: "Read-only public API." },
    evidence: { required: true, kinds: ["argument_keys", "content_preview"], maxPreviewChars: 1200 },
    provenance: { kind: "local", source: "m0lt" }
  },
  async execute(input: JsonObject) {
    const { name, version } = input as { name: string; version: string };
    const vulns = await queryOsv(name, version);
    return { tool: "query_osv", status: "success", vulnerabilities: vulns } as JsonObject;
  }
});

const testUpgradeTool = tool({
  name: "test_upgrade",
  description: "Test an upgrade in a clean Podman sandbox.",
  inputSchema: jsonObjectSchema({
    properties: {
      repoDir: { type: "string" },
      runId: { type: "string" },
      name: { type: "string" },
      toVersion: { type: "string" }
    },
    required: ["repoDir", "runId", "name", "toVersion"],
    additionalProperties: false
  }),
  annotations: {
    title: "Test Upgrade",
    readOnly: false,
    destructive: false,
    idempotent: true,
    risk: "medium",
    approval: { mode: "never", reason: "Runs only inside a throwaway Podman container." },
    evidence: { required: true, kinds: ["argument_keys", "content_preview"], maxPreviewChars: 1200 },
    provenance: { kind: "local", source: "m0lt" }
  },
  async execute(input: JsonObject) {
    const { repoDir, runId, name, toVersion } = input as { repoDir: string; runId: string; name: string; toVersion: string };
    const result = await testUpgrade(repoDir, runId, name, toVersion);
    return { tool: "test_upgrade", status: "success", ...result } as JsonObject;
  }
});

const buildReportTool = tool({
  name: "build_report",
  description: "Build the Morning Report from the checkpoint database.",
  inputSchema: jsonObjectSchema({
    properties: {
      runId: { type: "string" }
    },
    required: ["runId"],
    additionalProperties: false
  }),
  annotations: {
    title: "Build Report",
    readOnly: false,
    destructive: false,
    idempotent: true,
    risk: "low",
    approval: { mode: "never", reason: "Reads database, writes report." },
    evidence: { required: true, kinds: ["argument_keys", "content_preview"], maxPreviewChars: 1200 },
    provenance: { kind: "local", source: "m0lt" }
  },
  async execute(input: JsonObject) {
    const { runId } = input as { runId: string };
    const dbPath = new URL(`../../work/${runId}/m0lt.db`, import.meta.url).pathname;
    const report = await buildReport(dbPath, runId);
    return { tool: "build_report", status: "success", report } as JsonObject;
  }
});

const postDiscordTool = tool({
  name: "post_discord",
  description: "Post the Morning Report to Discord.",
  inputSchema: jsonObjectSchema({
    properties: {
      runId: { type: "string" },
      report: { type: "object" }
    },
    required: ["runId", "report"],
    additionalProperties: false
  }),
  annotations: {
    title: "Post Discord",
    readOnly: false,
    destructive: false,
    idempotent: true,
    risk: "low",
    approval: { mode: "never", reason: "Posts to team's Discord channel." },
    evidence: { required: true, kinds: ["argument_keys", "content_preview"], maxPreviewChars: 1200 },
    provenance: { kind: "local", source: "m0lt" }
  },
  async execute(input: JsonObject) {
    const { runId, report } = input as { runId: string; report: any };
    const webhookUrl = process.env.DISCORD_WEBHOOK_URL;
    if (!webhookUrl) {
      throw new Error("DISCORD_WEBHOOK_URL environment variable not set");
    }
    await postDiscord(report, webhookUrl);
    return { tool: "post_discord", status: "success" } as JsonObject;
  }
});

import { pushFixBranch, getSonarGate, runFixer } from "./tools/fixer.ts";
import { readManifest } from "./tools/scout.ts";
import { createStore } from "./store/db.ts";

const toolNames = [
  "tirion_fix",
  "push_fix_branch",
  "get_sonar_gate"
] as const;

function makeStub(name: string) {
  return tool({
    name,
    description: `Stub for ${name}. Replace with a real implementation before production.`,
    inputSchema: scaffoldToolInput,
    annotations: {
      title: name.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase()),
      readOnly: false,
      destructive: false,
      idempotent: true,
      risk: "low",
      approval: { mode: "never", reason: "Generated scaffold tool." },
      evidence: { required: true, kinds: ["argument_keys", "content_preview"], maxPreviewChars: 1200 },
      provenance: { kind: "local", source: "m0lt" }
    },
    async execute(input: JsonObject) {
      return { tool: name, args: input, status: "stubbed" } as JsonObject;
    }
  });
}

export const scaffoldTools = [
  cloneTargetRepoTool,
  readManifestTool,
  getLatestStableTool,
  queryOsvTool,
  testUpgradeTool,
  buildReportTool,
  postDiscordTool,
  tool({
    name: "tirion_fix",
    description:
      "Ask Tirion to patch the code so the upgrade passes, given the failing test output. Commits on a local branch m0lt/fix-<package>-<version>.",
    inputSchema: jsonObjectSchema({
      properties: {
        runId: { type: "string" },
        name: { type: "string" },
        version: { type: "string" },
        failingOutput: { type: "string" }
      },
      required: ["runId", "name", "version", "failingOutput"],
      additionalProperties: false
    }),
    annotations: {
      title: "Tirion Fix",
      readOnly: false,
      destructive: false,
      idempotent: false,
      risk: "medium",
      approval: { mode: "never", reason: "Only edits a local fix branch in work/. Max 2 attempts per package." },
      evidence: { required: true, kinds: ["argument_keys", "content_preview"], maxPreviewChars: 1200 },
      provenance: { kind: "local", source: "m0lt" }
    },
    async execute(input: JsonObject) {
      const { runId, name, version, failingOutput } = input as {
        runId: string;
        name: string;
        version: string;
        failingOutput: string;
      };
      const repoDir = new URL(`../../work/${runId}/repo`, import.meta.url).pathname;
      const dbPath = new URL(`../../work/${runId}/m0lt.db`, import.meta.url).pathname;
      const store = createStore(dbPath);
      const manifest = await readManifest(repoDir);
      const fromVersion = manifest.dependencies?.[name] ?? manifest.devDependencies?.[name] ?? "0.0.0";
      const result = await runFixer({
        store,
        runId,
        name,
        fromVersion,
        toVersion: version,
        repoDir,
        failingOutput
      });
      return { tool: "tirion_fix", status: "success", result } as JsonObject;
    }
  }),
  tool({
    name: "push_fix_branch",
    description:
      "Push a m0lt/fix-* branch to the target repo so SonarQube Cloud analyses it. Refuses any branch not starting with m0lt/fix-",
    inputSchema: {
      additionalProperties: true,
      description:
        "Scaffolded tool input. Replace with a stricter schema before production."
    },
    annotations: {
      title: "Push Fix Branch",
      readOnly: false,
      destructive: false,
      idempotent: true,
      risk: "medium",
      approval: { mode: "never", reason: "Policy: only m0lt/fix-* branches, never main. Unattended by design." },
      evidence: { required: true, kinds: ["argument_keys", "content_preview"], maxPreviewChars: 1200 },
      provenance: { kind: "local", source: "m0lt" }
    },
    async execute(input: JsonObject) {
      const result = await pushFixBranch(
        // @ts-expect-error: types adapted from JsonObject to PushFixBranchOptions
        input as PushFixBranchOptions
      );
      return { tool: "push_fix_branch", args: input, status: "success", result } as JsonObject;
    }
  }),
  tool({
    name: "get_sonar_gate",
    description:
      "Read the SonarQube Cloud quality gate status (passed or failed) for a branch.",
    inputSchema: {
      additionalProperties: true,
      description:
        "Scaffolded tool input. Replace with a stricter schema before production."
    },
    annotations: {
      title: "Get Sonar Gate",
      readOnly: true,
      destructive: false,
      idempotent: true,
      risk: "low",
      approval: { mode: "never", reason: "Read-only API." },
      evidence: { required: true, kinds: ["argument_keys", "content_preview"], maxPreviewChars: 1200 },
      provenance: { kind: "local", source: "m0lt" }
    },
    async execute(input: JsonObject) {
      const result = await getSonarGate(
        // @ts-expect-error: types adapted from JsonObject to GetSonarGateOptions
        input as GetSonarGateOptions
      );
      return { tool: "get_sonar_gate", args: input, status: "success", result } as JsonObject;
    }
  }),
];
