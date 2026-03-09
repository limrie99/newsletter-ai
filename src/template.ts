import type { FullNewsletter, Article, QuickLink, VideoData } from "./agent.js";

// ── Section config ─────────────────────────────────────────────────────────

const SECTIONS: {
  key: Article["section"];
  label: string;
  emoji: string;
}[] = [
  { key: "headlines",  label: "Headlines & Launches",  emoji: "🚀" },
  { key: "deep_dives", label: "Deep Dives & Analysis",  emoji: "🧠" },
  { key: "engineering",label: "Engineering & Research", emoji: "🧑‍💻" },
  { key: "misc",       label: "Miscellaneous",          emoji: "🎁" },
];

// ── Helpers ────────────────────────────────────────────────────────────────

function esc(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function renderArticle(article: Article): string {
  return `
    <table width="100%" cellpadding="0" cellspacing="0" style="margin-bottom:20px;">
      <tr>
        <td>
          <p style="margin:0 0 4px 0;">
            <a href="${esc(article.url)}"
               style="font-size:15px;font-weight:700;color:#0f172a;
                      text-decoration:none;line-height:1.4;">
              ${esc(article.title)}
            </a>
            <span style="font-size:13px;color:#94a3b8;font-weight:400;">
              &nbsp;(${esc(article.read_time)})
            </span>
          </p>
          <p style="margin:0;font-size:14px;color:#475569;line-height:1.65;">
            ${esc(article.summary)}
          </p>
        </td>
      </tr>
    </table>`;
}

function renderVideo(video: VideoData): string {
  return `
    <table width="100%" cellpadding="0" cellspacing="0" style="margin-bottom:16px;">
      <tr>
        <td>
          <p style="margin:0 0 3px 0;">
            <a href="${esc(video.url)}"
               style="font-size:15px;font-weight:700;color:#0f172a;text-decoration:none;line-height:1.4;">
              ${esc(video.title)}
            </a>
          </p>
          <p style="margin:0 0 4px 0;font-size:13px;color:#64748b;">
            ${esc(video.channel)}
            &nbsp;·&nbsp;
            <span style="color:#dc2626;font-weight:600;">${esc(video.views)}</span>
            &nbsp;·&nbsp;${esc(video.published_ago)}
          </p>
          <p style="margin:0;font-size:13px;color:#64748b;line-height:1.55;">
            ${esc(video.description)}
          </p>
        </td>
      </tr>
    </table>`;
}

function renderQuickLink(link: QuickLink): string {
  return `
    <p style="margin:0 0 12px 0;font-size:14px;color:#334155;line-height:1.6;">
      <a href="${esc(link.url)}"
         style="font-weight:700;color:#0f172a;text-decoration:none;">
        ${esc(link.title)}
      </a>
      <span style="color:#94a3b8;font-size:13px;"> (${esc(link.source)})</span>
      &nbsp;${esc(link.summary)}
    </p>`;
}

function renderSection(articles: Article[], label: string, emoji: string): string {
  if (articles.length === 0) return "";

  return `
    <!-- ── ${label} ── -->
    <table width="100%" cellpadding="0" cellspacing="0" style="margin-bottom:8px;">
      <tr>
        <td style="padding-bottom:14px;border-bottom:2px solid #0f172a;">
          <p style="margin:0;font-size:17px;font-weight:800;color:#0f172a;
                    font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;">
            ${emoji}&nbsp; ${esc(label)}
          </p>
        </td>
      </tr>
    </table>
    <table width="100%" cellpadding="0" cellspacing="0" style="margin-bottom:28px;margin-top:16px;">
      <tr>
        <td>
          ${articles.map(renderArticle).join("")}
        </td>
      </tr>
    </table>`;
}

// ── Main render ────────────────────────────────────────────────────────────

export function renderHtml(newsletter: FullNewsletter): string {
  const bySection = (key: Article["section"]) =>
    newsletter.articles.filter((a) => a.section === key);

  const sectionsHtml = SECTIONS.map((s) =>
    renderSection(bySection(s.key), s.label, s.emoji)
  ).join("");

  const quickLinksHtml =
    newsletter.quick_links.length > 0
      ? `
    <!-- ── Quick Links ── -->
    <table width="100%" cellpadding="0" cellspacing="0" style="margin-bottom:8px;">
      <tr>
        <td style="padding-bottom:14px;border-bottom:2px solid #0f172a;">
          <p style="margin:0;font-size:17px;font-weight:800;color:#0f172a;
                    font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;">
            ⚡&nbsp; Quick Links
          </p>
        </td>
      </tr>
    </table>
    <table width="100%" cellpadding="0" cellspacing="0" style="margin-bottom:28px;margin-top:16px;">
      <tr>
        <td>
          ${newsletter.quick_links.map(renderQuickLink).join("")}
        </td>
      </tr>
    </table>`
      : "";

  const youtubeHtml =
    newsletter.youtube_picks.length > 0
      ? `
    <!-- ── YouTube ── -->
    <table width="100%" cellpadding="0" cellspacing="0" style="margin-bottom:8px;">
      <tr>
        <td style="padding-bottom:14px;border-bottom:2px solid #dc2626;">
          <p style="margin:0;font-size:17px;font-weight:800;color:#0f172a;
                    font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;">
            📺&nbsp; Top AI Videos Right Now
          </p>
        </td>
      </tr>
    </table>
    <table width="100%" cellpadding="0" cellspacing="0" style="margin-bottom:32px;margin-top:16px;">
      <tr>
        <td>
          ${newsletter.youtube_picks.map(renderVideo).join("")}
        </td>
      </tr>
    </table>`
      : "";

  // Strip "TLDR AI " prefix if present in date label
  const dateStr = newsletter.date_label.replace(/^(TLDR AI\s*|Doug's Daily Debrief\s*)/i, "");

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>${esc(newsletter.date_label)}</title>
  <style>
    body { margin:0; padding:0; background:#f1f5f9;
           font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif; }
    a { color: inherit; }
    @media(max-width:620px) {
      .wrap { width:100% !important; }
      .pad  { padding: 24px 18px !important; }
    }
  </style>
</head>
<body>

<!-- Wrapper -->
<table width="100%" cellpadding="0" cellspacing="0"
       style="background:#f1f5f9;padding:28px 16px;">
  <tr><td align="center">

  <!-- Container -->
  <table class="wrap" width="600" cellpadding="0" cellspacing="0"
         style="max-width:600px;width:100%;">

    <!-- ══ HEADER ══ -->
    <tr>
      <td style="background:#fff;padding:0;border-radius:0;">

        <!-- Top bar -->
        <table width="100%" cellpadding="0" cellspacing="0">
          <tr>
            <td style="background:#0f172a;padding:14px 32px;">
              <table width="100%" cellpadding="0" cellspacing="0">
                <tr>
                  <td>
                    <p style="margin:0;font-size:11px;font-weight:700;
                              letter-spacing:2px;text-transform:uppercase;
                              color:#64748b;">
                      Daily AI Briefing
                    </p>
                  </td>
                  <td align="right">
                    <p style="margin:0;font-size:11px;font-weight:800;
                              letter-spacing:2px;text-transform:uppercase;
                              color:#818cf8;">
                      FRESH
                    </p>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
        </table>

        <!-- Title row -->
        <table width="100%" cellpadding="0" cellspacing="0">
          <tr>
            <td style="background:#0f172a;padding:20px 32px 24px;">
              <p style="margin:0;font-size:26px;font-weight:900;
                        letter-spacing:-0.5px;color:#fff;
                        font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;">
                Doug's <span style="color:#818cf8;">Daily Debrief</span>
                <span style="font-size:14px;font-weight:400;color:#64748b;
                             letter-spacing:0;margin-left:12px;">
                  ${esc(dateStr)}
                </span>
              </p>
            </td>
          </tr>
        </table>

      </td>
    </tr>

    <!-- ══ BODY ══ -->
    <tr>
      <td class="pad"
          style="background:#fff;padding:28px 32px 36px;
                 border-top:1px solid #e2e8f0;">

        ${youtubeHtml}
        ${sectionsHtml}
        ${quickLinksHtml}

        <!-- Footer note -->
        <table width="100%" cellpadding="0" cellspacing="0"
               style="border-top:1px solid #e2e8f0;margin-top:8px;">
          <tr>
            <td style="padding-top:24px;text-align:center;">
              <p style="margin:0 0 6px;font-size:12px;color:#94a3b8;">
                Generated by <strong style="color:#64748b;">Doug's Daily Debrief</strong>
                &nbsp;·&nbsp; Powered by Perplexity + Abacus RouteLLM
              </p>
              <p style="margin:0;font-size:11px;color:#cbd5e1;">
                If you have feedback, just reply to this email.
              </p>
            </td>
          </tr>
        </table>

      </td>
    </tr>

  </table>
  </td></tr>
</table>

</body>
</html>`;
}
