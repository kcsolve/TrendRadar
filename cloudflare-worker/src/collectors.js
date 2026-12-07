/**
 * 多來源並行採集器（原生 Cloudflare Workers，零外部依賴）
 * - 支援 NewsNow JSON API
 * - 支援標準 RSS 2.0 及 Atom XML（涵蓋香港媒體與海外英文媒體）
 */

const USER_AGENT =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

export function decodeHtmlEntities(str) {
  if (!str) return "";
  return str
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, num) => String.fromCodePoint(Number(num)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function extractTag(block, tagName) {
  const re = new RegExp(`<${tagName}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tagName}>`, "i");
  const m = block.match(re);
  return m ? m[1].trim() : "";
}

function extractAtomLink(block) {
  // Prefer rel="alternate" or first href
  const alt = block.match(/<link[^>]+rel=["']alternate["'][^>]+href=["']([^"']+)["'][^>]*\/?>/i);
  if (alt) return alt[1].trim();
  const anyHref = block.match(/<link[^>]+href=["']([^"']+)["'][^>]*\/?>/i);
  if (anyHref) return anyHref[1].trim();
  return decodeHtmlEntities(extractTag(block, "link"));
}

export function parseRssOrAtom(xmlText, source) {
  const items = [];
  if (!xmlText || typeof xmlText !== "string") return items;

  // Detect RSS <item> vs Atom <entry>
  const rssMatches = xmlText.match(/<item\b[\s\S]*?<\/item>/gi);
  const blocks = rssMatches && rssMatches.length > 0
    ? rssMatches
    : xmlText.match(/<entry\b[\s\S]*?<\/entry>/gi) || [];

  const limit = source.limit || 20;

  for (let i = 0; i < Math.min(blocks.length, limit); i++) {
    const block = blocks[i];
    const title = decodeHtmlEntities(extractTag(block, "title"));
    if (!title) continue;

    const url =
      rssMatches && rssMatches.length > 0
        ? decodeHtmlEntities(extractTag(block, "link"))
        : extractAtomLink(block);

    const pubDate =
      decodeHtmlEntities(extractTag(block, "pubDate")) ||
      decodeHtmlEntities(extractTag(block, "published")) ||
      decodeHtmlEntities(extractTag(block, "updated"));

    const summary = decodeHtmlEntities(
      extractTag(block, "description") || extractTag(block, "summary")
    ).slice(0, 180);

    items.push({
      title,
      url: url || "",
      mobileUrl: "",
      rank: i + 1,
      platformId: source.id,
      platformName: source.name,
      category: source.category,
      lang: source.lang || "zh",
      publishedAt: pubDate || "",
      summary,
    });
  }

  return items;
}

async function fetchWithTimeout(url, timeoutMs = 10000, retries = 1) {
  let lastErr = null;
  for (let attempt = 0; attempt <= retries; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(url, {
        headers: {
          "User-Agent": USER_AGENT,
          Accept:
            "application/rss+xml, application/atom+xml, application/xml, application/json, text/xml, */*",
          "Accept-Language": "zh-HK,zh-TW;q=0.9,en-US;q=0.8,en;q=0.7",
        },
        signal: controller.signal,
      });
      if (res.ok) return res;
      lastErr = new Error(`HTTP ${res.status}`);
      // Only retry transient 5xx / 429 errors
      if (res.status < 500 && res.status !== 429) {
        throw lastErr;
      }
    } catch (err) {
      lastErr = err;
    } finally {
      clearTimeout(timer);
    }
    if (attempt < retries) {
      await new Promise((r) => setTimeout(r, 900));
    }
  }
  throw lastErr || new Error("Fetch failed");
}

async function fetchRssSource(source) {
  if (source.type === "hn-algolia") {
    const res = await fetchWithTimeout(source.url, 8000);
    const json = await res.json();
    const hits = Array.isArray(json?.hits) ? json.hits : [];
    const items = hits
      .slice(0, source.limit || 20)
      .map((h, idx) => ({
        title: decodeHtmlEntities(h.title || ""),
        url: h.url || `https://news.ycombinator.com/item?id=${h.objectID}`,
        mobileUrl: "",
        rank: idx + 1,
        platformId: source.id,
        platformName: source.name,
        category: source.category,
        lang: source.lang || "en",
        publishedAt: h.created_at || "",
        summary: h.points ? `Hacker News 熱度 ${h.points} pts · ${h.num_comments || 0} 則討論` : "",
      }))
      .filter((x) => x.title);
    return { source, items };
  }

  const res = await fetchWithTimeout(source.url, 8000);
  const xml = await res.text();
  const items = parseRssOrAtom(xml, source);
  return { source, items };
}

async function fetchNewsNowSource(source) {
  const url = `https://newsnow.busiyi.world/api/s?id=${encodeURIComponent(source.id)}&latest`;
  const res = await fetchWithTimeout(url, 8000);
  const json = await res.json();

  if (!json || (json.status !== "success" && json.status !== "cache") || !Array.isArray(json.items)) {
    throw new Error(`Invalid NewsNow status: ${json?.status || "unknown"}`);
  }

  const limit = source.limit || 20;
  const items = json.items
    .slice(0, limit)
    .map((item, idx) => ({
      title: decodeHtmlEntities(item.title || ""),
      url: item.url || "",
      mobileUrl: item.mobileUrl || "",
      rank: idx + 1,
      platformId: source.id,
      platformName: source.name,
      category: source.category || "cn",
      lang: source.lang || "zh",
      publishedAt: "",
      summary: "",
    }))
    .filter((x) => x.title);

  return { source, items };
}

export async function collectAllSources(sourcesConfig) {
  const tasks = [
    ...(sourcesConfig.hkRss || []).map((s) => fetchRssSource(s)),
    ...(sourcesConfig.globalRss || []).map((s) => fetchRssSource(s)),
    ...(sourcesConfig.newsnow || []).map((s) => fetchNewsNowSource(s)),
  ];

  const settled = await Promise.allSettled(tasks);
  const items = [];
  const sourceStats = [];
  const failedSources = [];

  const allSourceMeta = [
    ...(sourcesConfig.hkRss || []),
    ...(sourcesConfig.globalRss || []),
    ...(sourcesConfig.newsnow || []),
  ];

  settled.forEach((result, idx) => {
    const meta = allSourceMeta[idx];
    if (result.status === "fulfilled") {
      const collected = result.value.items || [];
      items.push(...collected);
      sourceStats.push({
        id: meta.id,
        name: meta.name,
        category: meta.category,
        count: collected.length,
        ok: true,
      });
    } else {
      failedSources.push({
        id: meta.id,
        name: meta.name,
        category: meta.category,
        error: result.reason?.message || String(result.reason),
      });
      sourceStats.push({
        id: meta.id,
        name: meta.name,
        category: meta.category,
        count: 0,
        ok: false,
      });
    }
  });

  return { items, sourceStats, failedSources };
}
