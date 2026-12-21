import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { postDiscord, MorningReport } from "../src/tools/herald.ts";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function main() {
  const webhookUrl = process.env.DISCORD_WEBHOOK_URL;
  if (!webhookUrl) {
    console.error("Error: DISCORD_WEBHOOK_URL environment variable is not set");
    console.error("Please set it in your .env file or export it before running this script");
    process.exit(1);
  }

  const reportUrl = process.env.M0LT_REPORT_URL;
  if (!reportUrl) {
    console.warn("Warning: M0LT_REPORT_URL not set; posting without report link");
  }

  const reportPath = path.join(__dirname, "..", "src", "api", "mock-report.json");
  
  try {
    const reportJson = await readFile(reportPath, "utf-8");
    const report = JSON.parse(reportJson) as MorningReport;
    
    console.log(`Posting sample report for run ${report.runId}...`);
    console.log(`Headline: ${report.headline}`);
    
    const options: { reportUrl?: string } = {};
    if (reportUrl) {
      options.reportUrl = `${reportUrl.replace(/\/$/, '')}/r/${report.runId}`;
    }
    
    await postDiscord(report, webhookUrl, options);
    
    console.log("Sample report posted successfully!");
  } catch (error) {
    console.error("Failed to post sample report:", error instanceof Error ? error.message : error);
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
