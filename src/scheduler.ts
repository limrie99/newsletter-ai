import cron from "node-cron";
import { writeFileSync } from "fs";
import { NewsletterAgent } from "./agent.js";
import { renderHtml } from "./template.js";
import { sendNewsletter } from "./mailer.js";

async function runDaily(): Promise<void> {
  const ts = new Date().toISOString();
  console.log(`\n[${ts}] 🗞️  Generating daily newsletter...`);

  const agent = new NewsletterAgent();
  const newsletter = await agent.generate();

  // Save a local copy
  const filename = `newsletter-${new Date().toISOString().slice(0, 10)}.html`;
  writeFileSync(filename, renderHtml(newsletter), "utf-8");
  console.log(`  💾  Saved to ${filename}`);

  // Send email
  await sendNewsletter(newsletter);

  console.log(`[${new Date().toISOString()}] ✅  Done!\n`);
}

// Validate required env vars on startup
const missing = ["PERPLEXITY_API_KEY", "ABACUS_API_KEY", "GMAIL_USER", "GMAIL_PASS"]
  .filter((k) => !process.env[k]);

if (missing.length > 0) {
  console.error(`\n❌  Missing env vars: ${missing.join(", ")}`);
  console.error("    Set them before starting the scheduler.\n");
  process.exit(1);
}

// 7:00 AM every day
cron.schedule("0 7 * * *", () => {
  runDaily().catch((err) => console.error("❌  Newsletter failed:", err));
});

console.log("⏰  Scheduler started — newsletter sends at 7:00 AM daily.");
console.log("    Keep this process running (or use pm2 / launchd to auto-restart).\n");
