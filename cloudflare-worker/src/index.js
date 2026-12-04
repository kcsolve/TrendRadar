/**
 * TrendRadar Edge - Cloudflare Worker 主入口
 * - scheduled(): Cron Trigger 定時執行（多來源採集 -> 規則篩選 -> AI 精華 -> KV 持久化 -> Telegram 推播）
 * - fetch(): 提供 Phase 2 內建網頁看板 + JSON API + 手動觸發端點
 */

import {
  SOURCES,
  KEYWORD_GROUPS,
  GLOBAL_FILTER_WORDS,
  INCIDENT_RULES,
  WEIGHT_CONFIG,
} from "./config.js";
import { collectAllSources } from "./collectors.js";
import { aggregateDayData } from "./matcher.js";
import { generateAiDigest } from "./ai.js";
import { sendTelegramDigest } from "./telegram.js";
import {
  loadSentIndex,
  saveSentIndex,
  loadDayRecord,
  loadManifest,
  saveDayAndManifest,
} from "./storage.js";
import { renderDashboardHtml } from "./dashboard.js";

function getLocalDateAndTime(offsetHours = 8) {
  const shifted = new Date(Date.now() + offsetHours * 3600 * 1000);
  const yyyy = shifted.getUTCFullYear();
  const mm = String(shifted.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(shifted.getUTCDate()).padStart(2, "0");
  const hh = String(shifted.getUTCHours()).padStart(2, "0");
  const mi = String(shifted.getUTCMinutes()).padStart(2, "0");
  return {
    dateStr: `${yyyy}-${mm}-${dd}`,
    timeLabel: `${hh}:${mi}`,
  };
}

export async function runPipeline(env, options = {}) {
  const offsetHours = Number(env.TIMEZONE_OFFSET_HOURS || 8);
  const pushMode = options.pushMode || env.PUSH_MODE || "daily";
  const maxPerGroup = Number(env.MAX_TELEGRAM_ITEMS_PER_GROUP || 5);
  const maxHistoryDays = Number(env.MAX_HISTORY_DAYS || 30);
  const shouldPushTelegram = options.pushTelegram !== false;

  const { dateStr, timeLabel } = getLocalDateAndTime(offsetHours);

  // 1. 並行抓取香港 RSS + 海外英文 RSS + NewsNow 熱榜
  const { items, sourceStats, failedSources } = await collectAllSources(SOURCES);

  // 2. 讀取 KV 去重索引與當日已有記錄（僅 2 次 KV Read）
  const [sentIndex, existingDay] = await Promise.all([
    loadSentIndex(env),
    loadDayRecord(env, dateStr),
  ]);

  // 3. 關鍵字過濾、意外／災難獨立分類、複合權重計算與增量標記
  const { dayRecord, newlyMatchedItems } = aggregateDayData({
    dateStr,
    timeLabel,
    collectedItems: items,
    sourceStats,
    failedSources,
    existingDay,
    sentIndex,
    keywordGroups: KEYWORD_GROUPS,
    globalFilterWords: GLOBAL_FILTER_WORDS,
    incidentRules: INCIDENT_RULES,
    weightConfig: WEIGHT_CONFIG,
  });

  // 4. 決定需要 AI 摘要與推播的焦點新聞
  const focusItems =
    pushMode === "incremental"
      ? newlyMatchedItems
      : dayRecord.allNews.filter((i) => i.matchedGroups.length > 0 || i.isIncident);

  if (focusItems.length > 0) {
    const aiDigest = await generateAiDigest(env, dayRecord, focusItems);
    if (aiDigest && aiDigest.text) {
      dayRecord.aiDigest = aiDigest;
    }
  }

  // 5. 發送 Telegram 推播
  let telegramResult = { sent: false, reason: "Skipped by option", count: 0 };
  if (shouldPushTelegram) {
    const hideHighRisk =
      String(env.HIDE_HIGH_RISK_IN_TELEGRAM || "false").toLowerCase() === "true";
    const includeIncidents =
      String(env.INCLUDE_INCIDENTS_IN_TELEGRAM || "true").toLowerCase() !== "false";
    telegramResult = await sendTelegramDigest(env, {
      dayRecord,
      pushMode,
      maxItemsPerGroup: maxPerGroup,
      dashboardUrl: env.DASHBOARD_URL || options.originUrl || "",
      hideHighRisk,
      includeIncidents,
    });
  }

  // 6. 寫入 KV（去重指紋 + 當日快照 + 日期索引，僅 3 次 KV Write）
  const sentFingerprints = telegramResult.sent
    ? focusItems.map((i) => i.fp)
    : [];

  await Promise.all([
    saveDayAndManifest(env, dayRecord, maxHistoryDays),
    sentFingerprints.length > 0
      ? saveSentIndex(env, sentIndex, sentFingerprints)
      : Promise.resolve(),
  ]);

  return {
    ok: true,
    date: dateStr,
    time: timeLabel,
    pushMode,
    summary: dayRecord.summary,
    failedSources,
    hasAiDigest: Boolean(dayRecord.aiDigest && dayRecord.aiDigest.text),
    telegram: telegramResult,
  };
}

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data, null, 2), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}

export default {
  async scheduled(event, env, ctx) {
    ctx.waitUntil(
      runPipeline(env).then((res) => {
        console.log("Scheduled pipeline finished:", JSON.stringify(res));
      })
    );
  },

  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const { pathname } = url;

    if (pathname === "/" || pathname === "/index.html") {
      return new Response(renderDashboardHtml(), {
        headers: { "Content-Type": "text/html; charset=utf-8" },
      });
    }

    if (pathname === "/api/health") {
      const totalSources =
        SOURCES.hkRss.length + SOURCES.globalRss.length + SOURCES.newsnow.length;
      return jsonResponse({
        ok: true,
        service: "trendradar-edge",
        totalSources,
        keywordGroups: KEYWORD_GROUPS.length,
        hasKv: Boolean(env.TREND_KV),
        hasTelegram: Boolean(env.TELEGRAM_BOT_TOKEN && env.TELEGRAM_CHAT_ID),
        aiMode: env.AI_API_KEY
          ? "openai-compatible"
          : env.AI
            ? "cloudflare-workers-ai"
            : "disabled",
        pushMode: env.PUSH_MODE || "daily",
      });
    }

    if (pathname === "/api/manifest") {
      const manifest = await loadManifest(env);
      return jsonResponse(manifest);
    }

    if (pathname === "/api/day") {
      const requested = url.searchParams.get("date");
      let dateStr = requested;
      if (!dateStr) {
        const manifest = await loadManifest(env);
        dateStr = manifest.dates?.[0]?.date;
      }
      if (!dateStr) {
        return jsonResponse({ error: "No data available yet" }, 404);
      }
      const record = await loadDayRecord(env, dateStr);
      if (!record) {
        return jsonResponse({ error: `No record found for ${dateStr}` }, 404);
      }
      return jsonResponse(record);
    }

    if (pathname === "/api/trigger" && request.method === "POST") {
      // Optional bearer protection if TRIGGER_SECRET is configured
      if (env.TRIGGER_SECRET) {
        const auth = request.headers.get("Authorization") || "";
        if (auth !== `Bearer ${env.TRIGGER_SECRET}`) {
          return jsonResponse({ error: "Unauthorized" }, 401);
        }
      }

      const pushParam = url.searchParams.get("push");
      const modeParam = url.searchParams.get("mode");
      const result = await runPipeline(env, {
        pushTelegram: pushParam !== "false",
        pushMode: modeParam || undefined,
        originUrl: url.origin,
      });
      return jsonResponse(result);
    }

    return new Response("Not Found", { status: 404 });
  },
};
