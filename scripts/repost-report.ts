import { DatabaseSync } from "node:sqlite";
import { buildReport, postDiscord } from "../src/tools/herald.ts";

const dbPath = process.env.M0LT_DB_PATH ?? "data/demo.db";
const reportUrl = process.env.M0LT_REPORT_URL ?? "";
const webhook = process.env.M0LT_DISCORD_WEBHOOK ?? "";
if (!reportUrl || !webhook) throw new Error("Set M0LT_REPORT_URL and M0LT_DISCORD_WEBHOOK first");

const db = new DatabaseSync(dbPath);
const row = db.prepare("SELECT id FROM runs WHERE status = 'finished' ORDER BY started_at DESC LIMIT 1").get() as { id: string } | undefined;
db.close();
if (!row) throw new Error(`No finished run in ${dbPath}`);

const report = await buildReport(dbPath, row.id);
await postDiscord(report, webhook, { reportUrl });
console.log("posted:", report.headline);
