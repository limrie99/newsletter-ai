import { writeFileSync } from "fs";
import { resolve } from "path";
import { execSync } from "child_process";
import { NewsletterAgent } from "./agent.js";
import { renderHtml } from "./template.js";
import { sendNewsletter } from "./mailer.js";

// ── CLI arg parsing ───────────────────────────────────────────────────────────

function parseArgs() {
  const args = process.argv.slice(2);
  let output = "newsletter.html";
  let preview = false;
  let send = false;

  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--output" && args[i + 1]) {
      output = args[++i];
    } else if (args[i] === "--preview") {
      preview = true;
    } else if (args[i] === "--send") {
      send = true;
    } else if (args[i] === "--help" || args[i] === "-h") {
      console.log(`
Doug's Daily Debrief — AI Newsletter Generator

Usage:
  npx tsx src/index.ts [options]

Options:
  --output <file>   Output HTML file (default: newsletter.html)
  --preview         Open generated newsletter in browser
  --send            Email the newsletter to recipients
  --help            Show this help

Example:
  npx tsx src/index.ts --output today.html --preview --send
`);
      process.exit(0);
    }
  }

  return { output, preview, send };
}

// ── Main ──────────────────────────────────────────────────────────────────────

async function main() {
  if (!process.env.PERPLEXITY_API_KEY) {
    console.error("\n❌  PERPLEXITY_API_KEY not set");
    console.error("    export PERPLEXITY_API_KEY=pplx-...\n");
    process.exit(1);
  }
  if (!process.env.ABACUS_API_KEY) {
    console.error("\n❌  ABACUS_API_KEY not set");
    console.error("    export ABACUS_API_KEY=s2_...\n");
    process.exit(1);
  }

  const { output, preview, send } = parseArgs();

  // Header
  console.log("\n" + "═".repeat(52));
  console.log("  🗞️  Doug's Daily Debrief");
  console.log("  Research: Perplexity Sonar Pro  |  Write: Abacus RouteLLM");
  console.log("═".repeat(52));

  // Generate
  let newsletter;
  try {
    const agent = new NewsletterAgent();
    newsletter = await agent.generate();
  } catch (err) {
    console.error(
      "\n❌  Generation failed:",
      err instanceof Error ? err.message : err
    );
    process.exit(1);
  }

  // Render & save
  console.log("\n🎨  Rendering HTML...");
  const html = renderHtml(newsletter);
  const outputPath = resolve(output);
  writeFileSync(outputPath, html, "utf-8");

  console.log("\n" + "═".repeat(52));
  console.log("  ✅  Newsletter ready!");
  console.log("═".repeat(52));
  const bySection = (s: string) =>
    newsletter.articles.filter((a) => a.section === s).length;
  console.log(
    `  Articles  : ${newsletter.articles.length} main + ${newsletter.quick_links.length} quick links — ` +
      `${bySection("headlines")} headlines, ${bySection("deep_dives")} deep dives, ` +
      `${bySection("engineering")} engineering, ${bySection("misc")} misc`
  );
  console.log(`  Videos    : ${newsletter.youtube_picks.length} YouTube picks`);
  console.log(`  Saved to  : ${outputPath}`);
  console.log("═".repeat(52) + "\n");

  // Send email
  if (send) {
    console.log("📧  Sending email...");
    try {
      await sendNewsletter(newsletter);
    } catch (err) {
      console.error("❌  Email failed:", err instanceof Error ? err.message : err);
      process.exit(1);
    }
  }

  // Preview in browser
  if (preview) {
    const url = `file://${outputPath}`;
    try {
      const platform = process.platform;
      if (platform === "darwin") execSync(`open "${outputPath}"`);
      else if (platform === "win32") execSync(`start "${outputPath}"`);
      else execSync(`xdg-open "${outputPath}"`);
      console.log("  🌐  Opened in browser\n");
    } catch {
      console.log(`  🌐  Open in browser: ${url}\n`);
    }
  }
}

main();
