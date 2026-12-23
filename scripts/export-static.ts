/** Saves the API's answers as files in web/public/data, for the static (Vercel) build. */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

const API = process.env.API ?? "http://localhost:3001";
const OUT = "web/public/data";

async function get(p: string): Promise<unknown> {
  const response = await fetch(API + p);
  if (!response.ok) throw new Error(`${p} -> ${response.status}`);
  return response.json();
}

function save(rel: string, data: unknown): void {
  const file = path.join(OUT, rel);
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify(data));
  console.log("wrote", file);
}

const runs = (await get("/api/runs")) as Array<{ runId: string; finishedAt: string | null }>;
for (const run of runs.filter((r) => r.finishedAt)) {
  save(`reports/${run.runId}.json`, await get(`/api/reports/${run.runId}`));
  save(`runs/${run.runId}/log.json`, await get(`/api/runs/${run.runId}/log`));
}
if (process.argv.includes("--latest")) save("reports/latest.json", await get("/api/reports/latest"));
