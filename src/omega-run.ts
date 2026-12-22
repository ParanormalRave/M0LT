import { appendFileSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import {
  AgentWorkflowRunner, EchoModelProvider, OmegaRuntime, ProviderRegistry, ToolRegistry,
  defineWorkflow, inputStep, jsonObjectSchema, outputStep, tool, toolStep,
  type AgentWorkflowCheckpoint, type AgentWorkflowStreamEvent, type JsonObject,
} from "@future-agi/omega-core";
import { createStore, type Store } from "./store/db.ts";
import {
  configFromEnv, startCycle, scoutStage, sentryStage, testerStage, fixerStage, heraldStage, finishCycle,
  waitWithHeartbeat, type CycleState,
} from "./run.ts";

// The hackathon asks for the run log in a runs/ folder.
process.env.M0LT_LOG_FILE ??= "runs/night-shift.log";
const RUNS_DIR = process.env.M0LT_RUNS_DIR ?? "runs";
const CHECKPOINT_FILE = path.join(RUNS_DIR, "omega-checkpoint.json");
const CHECKPOINT_LOG = path.join(RUNS_DIR, "omega-checkpoints.jsonl");
const config = configFromEnv();

let store: Store;
let cycle: CycleState | null = null;

/** Every agent step shares one cycle. After a crash it is rebuilt from the store: the run resumes, done work is skipped. */
async function getCycle(): Promise<CycleState> {
  cycle ??= await startCycle({ store });
  return cycle;
}

function log(line: string): void {
  mkdirSync(path.dirname(config.logFile), { recursive: true });
  appendFileSync(config.logFile, `${new Date().toISOString()} ${line}\n`);
}

/** Wraps one M0LT agent's stage as an Omega tool, so Omega runs it and checkpoints after it. */
function agentTool(name: string, description: string, stage: (s: CycleState) => Promise<unknown>) {
  return tool({
    name,
    description,
    inputSchema: jsonObjectSchema({}, { required: [], additionalProperties: true }),
    annotations: {
      title: name,
      readOnly: false,
      destructive: false,
      idempotent: true,
      risk: "low",
      approval: { mode: "never", reason: "Unattended night shift; every step is checkpointed and safe to repeat." },
      provenance: { kind: "local", source: "m0lt" },
    },
    async execute() {
      const s = await getCycle();
      await stage(s);
      return { agent: name, runId: s.runId, completed: s.completed.length, skipped: s.skipped.length, failed: s.failed.length } as JsonObject;
    },
  });
}

const agents = [
  agentTool("m0lt_scout", "Scout: clones the repo and finds newer stable versions.", scoutStage),
  agentTool("m0lt_sentry", "Sentry: checks current versions against OSV for vulnerabilities.", sentryStage),
  agentTool("m0lt_tester", "Tester: tests each upgrade alone in a clean Podman container.", testerStage),
  agentTool("m0lt_fixer", "Fixer: hands broken upgrades to Tirion and checks the SonarQube gate.", fixerStage),
  agentTool("m0lt_herald", "Herald: builds the Morning Report and posts it to Discord.", heraldStage),
  agentTool("m0lt_finish", "Closes the run once every step is done.", async (s) => {
    await finishCycle(s);
    cycle = null;
  }),
];

const workflow = defineWorkflow({
  id: "m0lt-night-shift",
  name: "M0LT Night Shift",
  description: "Scout, Sentry, Tester, Fixer and Herald hand work to each other; Omega checkpoints after every agent.",
  steps: [
    inputStep("input"),
    toolStep("scout", agents[0], { label: "Scout", arguments: {} }),
    toolStep("sentry", agents[1], { label: "Sentry", arguments: {} }),
    toolStep("tester", agents[2], { label: "Tester", arguments: {} }),
    toolStep("fixer", agents[3], { label: "Fixer", arguments: {} }),
    toolStep("herald", agents[4], { label: "Herald", arguments: {} }),
    toolStep("finish", agents[5], { label: "Finish", arguments: {} }),
    outputStep("final"),
  ],
});

/** Saves the checkpoint safely: write a temp file, then rename, so a kill mid-write keeps the old one. */
function saveCheckpoint(checkpoint: AgentWorkflowCheckpoint, ev: AgentWorkflowStreamEvent): void {
  mkdirSync(RUNS_DIR, { recursive: true });
  writeFileSync(`${CHECKPOINT_FILE}.tmp`, JSON.stringify(checkpoint));
  renameSync(`${CHECKPOINT_FILE}.tmp`, CHECKPOINT_FILE);
  appendFileSync(CHECKPOINT_LOG, JSON.stringify({ at: ev.timestamp, superstep: ev.superstep ?? null, next: ev.nextNodeIds ?? [] }) + "\n");
}

function loadCheckpoint(): AgentWorkflowCheckpoint | null {
  if (!existsSync(CHECKPOINT_FILE)) return null;
  try {
    return JSON.parse(readFileSync(CHECKPOINT_FILE, "utf-8")) as AgentWorkflowCheckpoint;
  } catch {
    return null;
  }
}

const LOGGED_KINDS = new Set(["workflow.step.started", "workflow.step.finished", "workflow.step.failed", "workflow.finished", "workflow.failed"]);

async function onEvent(ev: AgentWorkflowStreamEvent): Promise<void> {
  if (ev.path && ev.path.length > 0) return;
  if (ev.kind === "workflow.checkpointed" && ev.checkpoint) saveCheckpoint(ev.checkpoint, ev);
  if (LOGGED_KINDS.has(ev.kind)) log(`omega ${ev.kind} ${ev.nodeId ?? ev.workflowRunId} ${ev.error ?? ""}`.trimEnd());
  if (ev.kind === "workflow.finished") rmSync(CHECKPOINT_FILE, { force: true });
}

/** One night-shift cycle on Omega: resume from the saved checkpoint if there is one, else start fresh. */
async function runOnce(runner: AgentWorkflowRunner): Promise<void> {
  cycle = null;
  const saved = loadCheckpoint();
  if (saved) {
    log("omega resumed workflow from saved checkpoint");
    try {
      const input = (saved as unknown as { state?: { input?: JsonObject } }).state?.input ?? { repoUrl: config.repoUrl };
      await runner.resume(workflow.workflow, { input }, { checkpoint: saved });
      return;
    } catch (error) {
      log(`omega resume failed, starting fresh: ${error instanceof Error ? error.message : String(error)}`);
      rmSync(CHECKPOINT_FILE, { force: true });
    }
  }
  await runner.run(workflow.workflow, { input: { repoUrl: config.repoUrl } });
}

async function main(): Promise<void> {
  store = createStore(config.dbPath);
  const tools = new ToolRegistry();
  for (const t of agents) tools.register(t);
  const runtime = new OmegaRuntime({ tools, providers: new ProviderRegistry().register(new EchoModelProvider()) });
  const runner = new AgentWorkflowRunner({ runtime, journal: false, onEvent });

  const once = process.argv.includes("--once");
  let stopping = false;
  const stop = (): void => {
    if (stopping) process.exit(130); // second Ctrl+C: stop now (the checkpoint is already on disk)
    stopping = true;
  };
  process.on("SIGTERM", stop);
  process.on("SIGINT", stop);

  log("omega night shift started");
  try {
    do {
      try {
        await runOnce(runner);
      } catch (error) {
        log(`omega cycle error: ${error instanceof Error ? error.stack : String(error)}`);
      }
      if (once || stopping) break;
      const intervalMs = Number.parseInt(process.env.M0LT_INTERVAL_MINUTES || "60", 10) * 60_000;
      await waitWithHeartbeat(config.logFile, intervalMs, 5 * 60_000, new Date(Date.now() + intervalMs), () => stopping,
        (ms) => new Promise((resolve) => setTimeout(resolve, ms)));
    } while (!stopping);
  } finally {
    log("omega night shift stopping");
    store.close();
  }
}

await main();
