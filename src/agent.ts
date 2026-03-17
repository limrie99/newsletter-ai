import OpenAI from "openai";
import { zodResponseFormat } from "openai/helpers/zod.js";
import { z } from "zod";

// ── Schemas ──────────────────────────────────────────────────────────────────

export const ArticleSchema = z.object({
  title: z.string(),
  url: z.string(),
  source: z.string(),
  read_time: z.string(),
  summary: z.string(),
  section: z.enum(["headlines", "deep_dives", "engineering", "misc"]),
});

export const QuickLinkSchema = z.object({
  title: z.string(),
  url: z.string(),
  source: z.string(),
  summary: z.string(),
});

export const NewsletterSchema = z.object({
  date_label: z.string(),
  articles: z.array(ArticleSchema),
  quick_links: z.array(QuickLinkSchema),
});

export type Article = z.infer<typeof ArticleSchema>;
export type QuickLink = z.infer<typeof QuickLinkSchema>;
export type Newsletter = z.infer<typeof NewsletterSchema>;

// YouTube video — fetched directly from YouTube Data API, not through LLM
export type VideoData = {
  title: string;
  url: string;          // https://youtube.com/watch?v=ID
  channel: string;
  views: string;        // formatted: "142K views"
  published_ago: string; // "3 hours ago", "12 hours ago"
  description: string;  // first 150 chars of YouTube description
};

// Full newsletter = LLM output + YouTube picks
export type FullNewsletter = Newsletter & { youtube_picks: VideoData[] };

// ── Prompts ───────────────────────────────────────────────────────────────────

const WRITER_SYSTEM = `\
You are the editor of Doug's Daily Debrief. Write concise, factual, scannable newsletter content.

Sections to populate:
- "headlines": Major product launches, company announcements, funding news (3-4 articles)
- "deep_dives": In-depth analysis, long reads, opinion pieces (2 articles)
- "engineering": Developer tools, new APIs, open-source releases, technical how-tos (2-3 articles)
- "misc": Everything else — interesting AI stories that don't fit above (1-2 articles)
- quick_links: 3-5 short items, 1 sentence each

Rules:
- Summaries: 2-3 sentences max. Specific facts, numbers, names. No filler.
- read_time: estimate based on article depth (e.g. "2 minute read", "5 minute read")
- Never say "exciting" or "revolutionary" — show, don't hype
- CRITICAL: Only use URLs that appear verbatim in the research. Do not invent or modify URLs.`;

// ── Agent ─────────────────────────────────────────────────────────────────────

export class NewsletterAgent {
  private researchClient: OpenAI;
  private writeClient: OpenAI;

  constructor() {
    this.researchClient = new OpenAI({
      baseURL: "https://api.perplexity.ai",
      apiKey: process.env.PERPLEXITY_API_KEY,
    });
    this.writeClient = new OpenAI({
      baseURL: "https://routellm.abacus.ai/v1",
      apiKey: process.env.ABACUS_API_KEY,
    });
  }

  async generate(): Promise<FullNewsletter> {
    console.log("\n📡  Phase 1/2 — Researching latest AI news...\n");

    // Run news research and YouTube fetch in parallel
    const [{ text: researchText, citations }, youtube_picks] = await Promise.all([
      this.research(),
      this.fetchYouTubeVideos(),
    ]);

    console.log("\n\n✍️   Phase 2/2 — Writing newsletter...");
    const draft = await this.write(researchText, citations);

    console.log("\n🔗  Validating links...");
    const newsletter = await this.validateUrls(draft, citations);

    return { ...newsletter, youtube_picks };
  }

  // ── Phase 1a: News Research (4 parallel Perplexity searches) ─────────────

  private async research(): Promise<{ text: string; citations: string[] }> {
    const searches = [
      {
        label: "🚀 Headlines & Launches",
        query:
          "AI product launches and company announcements from the past 7 days. " +
          "Search for new AI features, product releases from OpenAI, Google, Anthropic, Meta, Microsoft, xAI, Apple. " +
          "Include tech news from TechCrunch, The Verge, VentureBeat. Return 3-4 articles with title, source, URL, 2-sentence summary.",
      },
      {
        label: "💼 Business & Funding",
        query:
          "AI startup funding rounds, acquisitions, valuations, and partnerships announced in the past 7 days. " +
          "Search TechCrunch, VentureBeat, Bloomberg, Forbes, Reuters. " +
          "Return 2-3 articles with title, source, URL, and 2-sentence summary with specific dollar amounts.",
      },
      {
        label: "🛠️ Engineering & Tools",
        query:
          "New open-source AI tools, developer APIs, framework releases, and technical tutorials published in the past 7 days. " +
          "Search HuggingFace blog, GitHub trending AI repos, developer blogs. " +
          "Return 3 articles with title, source, URL, and 2-sentence summary.",
      },
      {
        label: "🎁 Deep Dives & Misc",
        query:
          "Interesting AI analysis articles, opinion pieces, and deep-dive reads published in the past 7 days. " +
          "Also any quirky, surprising, or unusual AI stories. " +
          "Search Wired, MIT Technology Review, Ars Technica, The Atlantic, Substack. " +
          "Return 3 articles with title, source, URL, and 2-sentence summary.",
      },
    ];

    process.stdout.write("Searching 4 categories in parallel...\n");

    const results = await Promise.all(
      searches.map(({ query }) =>
        this.researchClient.chat.completions.create({
          model: "sonar-pro",
          max_tokens: 1000,
          messages: [
            {
              role: "system",
              content:
                "You are a news researcher. Only report news from the past 7 days. " +
                "For each article: provide the exact title, source name, full URL, and a 2-sentence factual summary. " +
                "Be specific — include real numbers, company names, and facts.",
            },
            { role: "user", content: query },
          ],
        })
      )
    );

    const allCitations: string[] = [];
    const sections = results.map((res, i) => {
      const text = res.choices[0].message.content ?? "";
      // Perplexity returns citations at the response top level
      const cites = ((res as unknown) as { citations?: string[] }).citations ?? [];
      allCitations.push(...cites);
      process.stdout.write(`  ✓ ${searches[i].label} (${cites.length} citations)\n`);
      return `## ${searches[i].label}\n\n${text}`;
    });

    const uniqueCitations = [...new Set(allCitations)];
    process.stdout.write(`  📎 ${uniqueCitations.length} total verified URLs from Perplexity\n`);

    return {
      text: sections.join("\n\n---\n\n"),
      citations: uniqueCitations,
    };
  }

  // ── Phase 1b: YouTube Top Videos (YouTube Data API v3) ────────────────────

  private async fetchYouTubeVideos(): Promise<VideoData[]> {
    const apiKey = process.env.YOUTUBE_API_KEY;
    if (!apiKey) return []; // graceful degradation — section skipped if no key

    try {
      // 48h window so videos have time to accumulate views; still "of the day"
      const since = new Date(Date.now() - 48 * 60 * 60 * 1000).toISOString();

      // 5 parallel searches covering broad AI topic areas
      const queries = [
        "AI news today ChatGPT Claude Gemini OpenAI Anthropic",
        "AI agent automation workflow tools MCP",
        "artificial intelligence tutorial beginner how to build",
        "large language model LLM breakthrough research",
        "AI startup funding enterprise machine learning",
      ];

      type SearchItem = { id: { videoId: string } };
      const searchResults = await Promise.all(
        queries.map(async (q) => {
          const params = new URLSearchParams({
            q,
            type: "video",
            order: "relevance",
            publishedAfter: since,
            part: "snippet",
            maxResults: "10",
            relevanceLanguage: "en",
            regionCode: "US",
            key: apiKey,
          });
          const res = await fetch(
            `https://www.googleapis.com/youtube/v3/search?${params}`
          );
          const data = (await res.json()) as { items?: SearchItem[] };
          return data.items ?? [];
        })
      );

      // Deduplicate
      const seen = new Set<string>();
      const allVideoIds: string[] = [];
      for (const items of searchResults) {
        for (const item of items) {
          const vid = item.id?.videoId;
          if (vid && !seen.has(vid)) {
            seen.add(vid);
            allVideoIds.push(vid);
          }
        }
      }

      if (allVideoIds.length === 0) return [];

      // Step 2: Get statistics + duration for all candidates in one API call
      const statsParams = new URLSearchParams({
        id: allVideoIds.join(","),
        part: "statistics,snippet,contentDetails",
        key: apiKey,
      });

      const statsRes = await fetch(
        `https://www.googleapis.com/youtube/v3/videos?${statsParams}`
      );
      const statsData = (await statsRes.json()) as {
        items?: {
          id: string;
          snippet: {
            title: string;
            channelTitle: string;
            publishedAt: string;
            description: string;
          };
          contentDetails: { duration: string };
          statistics: { viewCount?: string; likeCount?: string };
        }[];
      };

      if (!statsData.items?.length) return [];

      // Filter out Shorts (< 60s), then rank by engagement score
      // (like-to-view ratio weighted by log of views)
      const sorted = statsData.items
        .filter((v) => {
          if (!v.statistics.viewCount) return false;
          // Parse ISO 8601 duration (PT45S, PT3M12S, PT1H2M, etc.)
          const dur = v.contentDetails.duration;
          const h = dur.match(/(\d+)H/)?.[1] ?? "0";
          const m = dur.match(/(\d+)M/)?.[1] ?? "0";
          const s = dur.match(/(\d+)S/)?.[1] ?? "0";
          const totalSeconds = +h * 3600 + +m * 60 + +s;
          return totalSeconds >= 60;
        })
        .map((v) => {
          const views = Number(v.statistics.viewCount);
          const likes = Number(v.statistics.likeCount ?? 0);
          // Engagement ratio boosted by log(views) so well-viewed videos
          // with strong engagement outrank low-view outliers
          const ratio = views > 0 ? likes / views : 0;
          const score = ratio * Math.log10(Math.max(views, 1));
          return { ...v, _score: score };
        })
        .sort((a, b) => b._score - a._score)
        .slice(0, 5);

      process.stdout.write(
        `  ✓ 📺 YouTube (${sorted.length} top videos from ${allVideoIds.length} candidates)\n`
      );

      return sorted.map((v) => ({
        title: v.snippet.title,
        url: `https://www.youtube.com/watch?v=${v.id}`,
        channel: v.snippet.channelTitle,
        views: formatViews(Number(v.statistics.viewCount ?? 0)),
        published_ago: timeAgo(new Date(v.snippet.publishedAt)),
        description: v.snippet.description.slice(0, 150).trimEnd() +
          (v.snippet.description.length > 150 ? "…" : ""),
      }));
    } catch (err) {
      console.error("  ⚠️  YouTube fetch failed:", (err as Error).message);
      return [];
    }
  }

  // ── Phase 2: Write (Abacus RouteLLM — structured output) ─────────────────

  private async write(research: string, citations: string[]): Promise<Newsletter> {
    const today = new Date().toLocaleDateString("en-US", {
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    });

    const citationBlock =
      citations.length > 0
        ? `\nVERIFIED SOURCE URLs — you MUST only use URLs from this list:\n` +
          citations.map((u) => `  ${u}`).join("\n") +
          "\n"
        : "";

    const prompt =
      `Today: ${today}\n` +
      citationBlock +
      `\nResearch findings:\n${research}\n\n` +
      "---\n" +
      "Write today's Doug's Daily Debrief newsletter using ONLY articles from the research above. " +
      "Assign each article to the correct section. Include 3-5 quick_links for short items. " +
      "CRITICAL: Every url field must be copied exactly from the VERIFIED SOURCE URLs list above — do not modify, shorten, or invent any URL.";

    const result = await this.writeClient.beta.chat.completions.parse({
      model: "route-llm",
      max_tokens: 8000,
      messages: [
        { role: "system", content: WRITER_SYSTEM },
        { role: "user", content: prompt },
      ],
      response_format: zodResponseFormat(NewsletterSchema, "newsletter"),
    });

    const parsed = result.choices[0].message.parsed;
    if (!parsed) {
      throw new Error("Structured output failed — no newsletter generated");
    }

    return parsed;
  }

  // ── Phase 3: URL Validation ───────────────────────────────────────────────

  private async validateUrls(
    newsletter: Newsletter,
    citations: string[]
  ): Promise<Newsletter> {
    const citationSet = new Set(citations);

    const checkUrl = async (url: string): Promise<boolean> => {
      // Fast path: URL is a known-good Perplexity citation
      if (citationSet.has(url)) return true;
      // HEAD request with 6s timeout
      try {
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), 6000);
        const res = await fetch(url, {
          method: "HEAD",
          signal: ctrl.signal,
          redirect: "follow",
          headers: { "User-Agent": "Mozilla/5.0" },
        });
        clearTimeout(timer);
        return res.status < 400;
      } catch {
        // Try GET as fallback (some servers block HEAD)
        try {
          const ctrl2 = new AbortController();
          const timer2 = setTimeout(() => ctrl2.abort(), 6000);
          const res2 = await fetch(url, {
            method: "GET",
            signal: ctrl2.signal,
            redirect: "follow",
            headers: { "User-Agent": "Mozilla/5.0", Range: "bytes=0-0" },
          });
          clearTimeout(timer2);
          return res2.status < 400;
        } catch {
          return false;
        }
      }
    };

    // Check articles
    const articleResults = await Promise.all(
      newsletter.articles.map(async (a) => ({
        article: a,
        ok: await checkUrl(a.url),
      }))
    );

    const validArticles = articleResults
      .filter(({ article, ok }) => {
        if (!ok) console.log(`  ❌  Removed dead link: ${article.url}`);
        else if (!citationSet.has(article.url))
          console.log(`  ✅  Verified (live): ${article.url}`);
        return ok;
      })
      .map(({ article }) => article);

    // Check quick links
    const linkResults = await Promise.all(
      newsletter.quick_links.map(async (l) => ({
        link: l,
        ok: await checkUrl(l.url),
      }))
    );

    const validLinks = linkResults
      .filter(({ link, ok }) => {
        if (!ok) console.log(`  ❌  Removed dead link: ${link.url}`);
        return ok;
      })
      .map(({ link }) => link);

    console.log(
      `  ✓  ${validArticles.length}/${newsletter.articles.length} articles, ` +
        `${validLinks.length}/${newsletter.quick_links.length} quick links passed`
    );

    return { ...newsletter, articles: validArticles, quick_links: validLinks };
  }
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function formatViews(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M views`;
  if (n >= 1_000) return `${Math.round(n / 1_000)}K views`;
  return `${n} views`;
}

function timeAgo(date: Date): string {
  const mins = Math.floor((Date.now() - date.getTime()) / 60_000);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}
