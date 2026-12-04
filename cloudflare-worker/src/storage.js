/**
 * Cloudflare KV 極簡讀寫儲存層
 * 設計重點：每次排程僅需 3 次 KV Read + 3 次 KV Write，遠低於免費版每日 1,000 Writes 上限。
 */

const SENT_INDEX_KEY = "sent_index";
const MANIFEST_KEY = "manifest";
const SENT_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 天去重視窗

function hasKv(env) {
  return Boolean(env && env.TREND_KV && typeof env.TREND_KV.get === "function");
}

export async function loadSentIndex(env) {
  if (!hasKv(env)) return {};
  const raw = await env.TREND_KV.get(SENT_INDEX_KEY, "json");
  if (!raw || typeof raw !== "object") return {};

  const now = Date.now();
  const pruned = {};
  for (const [fp, ts] of Object.entries(raw)) {
    if (now - Number(ts) < SENT_TTL_MS) {
      pruned[fp] = ts;
    }
  }
  return pruned;
}

export async function saveSentIndex(env, sentIndex, newFingerprints) {
  if (!hasKv(env)) return;
  const now = Date.now();
  const updated = { ...sentIndex };
  for (const fp of newFingerprints) {
    updated[fp] = now;
  }
  await env.TREND_KV.put(SENT_INDEX_KEY, JSON.stringify(updated));
}

export async function loadDayRecord(env, dateStr) {
  if (!hasKv(env)) return null;
  return await env.TREND_KV.get(`day:${dateStr}`, "json");
}

export async function loadManifest(env) {
  if (!hasKv(env)) return { dates: [], updatedAt: null };
  return (await env.TREND_KV.get(MANIFEST_KEY, "json")) || { dates: [], updatedAt: null };
}

export async function saveDayAndManifest(env, dayRecord, maxHistoryDays = 30) {
  if (!hasKv(env)) return;

  // 1. Save full day record (expire automatically after maxHistoryDays + 5 days)
  const expirationTtl = Math.max(7, maxHistoryDays + 5) * 24 * 60 * 60;
  await env.TREND_KV.put(`day:${dayRecord.date}`, JSON.stringify(dayRecord), {
    expirationTtl,
  });

  // 2. Update manifest index
  const manifest = await loadManifest(env);
  const metaEntry = {
    date: dayRecord.date,
    updatedAt: dayRecord.updatedAt,
    latestTimeLabel: dayRecord.latestTimeLabel,
    totalNews: dayRecord.summary.totalNews,
    matchedNews: dayRecord.summary.matchedNews,
    newMatchedNews: dayRecord.summary.newMatchedNews,
    activeSources: dayRecord.summary.activeSources,
    hasAiDigest: Boolean(dayRecord.aiDigest && dayRecord.aiDigest.text),
    categoryCounts: dayRecord.summary.categoryCounts,
  };

  const filtered = (manifest.dates || []).filter((d) => d.date !== dayRecord.date);
  filtered.unshift(metaEntry);
  filtered.sort((a, b) => (a.date < b.date ? 1 : -1));

  const trimmed = filtered.slice(0, maxHistoryDays);
  const nextManifest = {
    updatedAt: dayRecord.updatedAt,
    dates: trimmed,
  };

  await env.TREND_KV.put(MANIFEST_KEY, JSON.stringify(nextManifest));
}
