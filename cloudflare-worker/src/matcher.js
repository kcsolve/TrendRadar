/**
 * 關鍵字規則引擎、複合熱度評分與跨批次合併
 */

import { analyzeBatchAuthenticity } from "./authenticity.js";

export function normalizeText(str) {
  return String(str || "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * 輕量穩定指紋（FNV-1a 32-bit hex），用於跨批次增量去重
 */
export function fingerprintNews(platformId, title) {
  const input = `${platformId}::${normalizeText(title)}`;
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
}

function containsKeyword(titleLower, keyword) {
  const kw = normalizeText(keyword);
  if (!kw) return false;
  // Short pure-ASCII tokens like "ai" or "fed" use word boundaries to avoid matching "said"/"federal" false positives
  if (/^[a-z0-9&]+$/.test(kw) && kw.length <= 3) {
    const escaped = kw.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const re = new RegExp(`(^|[^a-z0-9])${escaped}([^a-z0-9]|$)`, "i");
    return re.test(titleLower);
  }
  return titleLower.includes(kw);
}

export function matchKeywordGroups(title, keywordGroups, globalFilterWords = []) {
  const titleLower = normalizeText(title);
  if (!titleLower) return [];

  if (globalFilterWords.some((fw) => containsKeyword(titleLower, fw))) {
    return [];
  }

  if (!keywordGroups || keywordGroups.length === 0) {
    return ["全部熱點"];
  }

  const matched = [];
  for (const group of keywordGroups) {
    const excludes = group.exclude || [];
    if (excludes.some((ex) => containsKeyword(titleLower, ex))) {
      continue;
    }

    const required = group.required || [];
    if (required.length > 0 && !required.every((req) => containsKeyword(titleLower, req))) {
      continue;
    }

    const normal = group.normal || [];
    if (normal.length > 0 && !normal.some((kw) => containsKeyword(titleLower, kw))) {
      continue;
    }

    matched.push(group.key);
  }

  return matched;
}

export function classifyIncident(title, incidentRules) {
  if (!incidentRules || !Array.isArray(incidentRules.subtypes)) {
    return { isIncident: false, subtypes: [] };
  }
  const titleLower = normalizeText(title);
  if (!titleLower) return { isIncident: false, subtypes: [] };

  const excludes = incidentRules.exclude || [];
  if (excludes.some((ex) => containsKeyword(titleLower, ex))) {
    return { isIncident: false, subtypes: [] };
  }

  const matchedSubtypes = [];
  for (const sub of incidentRules.subtypes) {
    if ((sub.keywords || []).some((kw) => containsKeyword(titleLower, kw))) {
      matchedSubtypes.push(sub.label);
    }
  }

  return {
    isIncident: matchedSubtypes.length > 0,
    subtypes: matchedSubtypes,
  };
}

export function calculateWeight(ranks, count, weightConfig) {
  if (!ranks || ranks.length === 0) return 0;
  const threshold = weightConfig.rankThreshold ?? 5;
  const rankScores = ranks.map((r) => 11 - Math.min(r, 10));
  const rankScore = rankScores.reduce((a, b) => a + b, 0) / ranks.length;
  const freqScore = Math.min(count, 10) * 10;
  const highRankCount = ranks.filter((r) => r <= threshold).length;
  const hotnessScore = (highRankCount / ranks.length) * 100;

  const total =
    rankScore * (weightConfig.rankWeight ?? 0.55) +
    freqScore * (weightConfig.frequencyWeight ?? 0.25) +
    hotnessScore * (weightConfig.hotnessWeight ?? 0.2);

  return Math.round(total * 100) / 100;
}

/**
 * 合併當日已有紀錄與本次抓取結果，並標記哪些屬於「未曾推播過的新增消息」
 */
export function aggregateDayData({
  dateStr,
  timeLabel,
  collectedItems,
  sourceStats,
  failedSources,
  existingDay,
  previousDayFps,
  sentIndex,
  keywordGroups,
  globalFilterWords,
  incidentRules,
  weightConfig,
}) {
  const map = new Map();

  // Seed with existing day items (if any)
  if (existingDay && Array.isArray(existingDay.allNews)) {
    for (const item of existingDay.allNews) {
      const fp = item.fp || fingerprintNews(item.platformId, item.originalTitle || item.title);
      map.set(fp, { ...item, fp, isNewInBatch: false });
    }
  }

  const newlyMatchedItems = [];

  for (const raw of collectedItems) {
    const originalTitle = raw.originalTitle || raw.title;
    const englishTitle = raw.englishTitle || "";
    const sourceLang = raw.sourceLang || raw.lang || "zh";
    const translated = Boolean(raw.translated);
    const fp = fingerprintNews(raw.platformId, originalTitle);

    // Match rules against the translated Chinese title (plus English/original brand names as fallback)
    const matchText = [raw.title, englishTitle, originalTitle].filter(Boolean).join(" ");
    const matchedGroups = matchKeywordGroups(matchText, keywordGroups, globalFilterWords);
    const incident = classifyIncident(matchText, incidentRules);
    const alreadySent = Boolean(sentIndex && sentIndex[fp]);
    const isCarryover = Boolean(previousDayFps && previousDayFps.has(fp));
    const isRelevant = matchedGroups.length > 0 || incident.isIncident;

    if (!map.has(fp)) {
      const ranks = [raw.rank || 1];
      const entry = {
        fp,
        title: raw.title,
        originalTitle,
        englishTitle,
        sourceLang,
        translated,
        url: raw.url || raw.mobileUrl || "",
        platformId: raw.platformId,
        platformName: raw.platformName,
        category: raw.category || "cn",
        ranks,
        bestRank: ranks[0],
        count: 1,
        firstTime: timeLabel,
        lastTime: timeLabel,
        publishedAt: raw.publishedAt || "",
        summary: raw.summary || "",
        matchedGroups,
        isIncident: incident.isIncident,
        incidentSubtypes: incident.subtypes,
        isCarryover,
        weight: calculateWeight(ranks, 1, weightConfig),
        isNewInBatch: !alreadySent,
      };
      map.set(fp, entry);
      if (isRelevant && !alreadySent) {
        newlyMatchedItems.push(entry);
      }
    } else {
      const entry = map.get(fp);
      const r = raw.rank || 1;
      if (!entry.ranks.includes(r)) {
        entry.ranks.push(r);
        entry.ranks.sort((a, b) => a - b);
      }
      entry.bestRank = entry.ranks[0];
      entry.count += 1;
      entry.lastTime = timeLabel;
      // Upgrade title if newly translated
      if (translated && raw.title) {
        entry.title = raw.title;
        entry.originalTitle = originalTitle;
        entry.englishTitle = englishTitle || entry.englishTitle || "";
        entry.sourceLang = sourceLang;
        entry.translated = true;
      }
      if (!entry.url && (raw.url || raw.mobileUrl)) {
        entry.url = raw.url || raw.mobileUrl;
      }
      entry.matchedGroups = matchedGroups;
      entry.isIncident = incident.isIncident;
      entry.incidentSubtypes = incident.subtypes;
      entry.weight = calculateWeight(entry.ranks, entry.count, weightConfig);
      entry.isNewInBatch = !alreadySent;

      if (isRelevant && !alreadySent) {
        newlyMatchedItems.push(entry);
      }
    }
  }

  const rawAllNews = Array.from(map.values()).sort(
    (a, b) => b.weight - a.weight || a.bestRank - b.bestRank || b.count - a.count
  );

  // Layer 1：水軍／廣告軟文／帶風向風險分析 + 跨來源交叉驗證
  const allNews = analyzeBatchAuthenticity(rawAllNews);
  const byFp = new Map(allNews.map((item) => [item.fp, item]));
  const enrichedNewlyMatched = newlyMatchedItems
    .map((item) => byFp.get(item.fp) || item)
    .sort((a, b) => b.weight - a.weight || a.bestRank - b.bestRank);

  // Build grouped structure preserving configured keyword group order
  const groupBuckets = new Map();
  for (const g of keywordGroups) {
    groupBuckets.set(g.key, []);
  }
  for (const item of allNews) {
    if (item.matchedGroups && item.matchedGroups.length > 0) {
      const primaryGroup = item.matchedGroups[0];
      if (!groupBuckets.has(primaryGroup)) groupBuckets.set(primaryGroup, []);
      groupBuckets.get(primaryGroup).push(item);
    }
  }

  const wordGroups = [];
  for (const [key, items] of groupBuckets.entries()) {
    if (items.length === 0) continue;
    const categories = Array.from(new Set(items.map((i) => i.category)));
    const platforms = Array.from(new Set(items.map((i) => i.platformName)));
    wordGroups.push({
      key,
      count: items.length,
      newCount: items.filter((i) => i.isNewInBatch).length,
      flaggedCount: items.filter(
        (i) => i.authenticity?.level === "high_risk" || i.authenticity?.level === "caution"
      ).length,
      categories,
      platforms,
      items,
    });
  }

  const batches = existingDay && Array.isArray(existingDay.batches) ? [...existingDay.batches] : [];
  if (!batches.includes(timeLabel)) batches.push(timeLabel);

  const categoryCounts = { hk: 0, global: 0, cn: 0 };
  let flaggedNews = 0;
  let highRiskNews = 0;
  let verifiedNews = 0;
  for (const item of allNews) {
    if (categoryCounts[item.category] !== undefined) {
      categoryCounts[item.category] += 1;
    }
    const lvl = item.authenticity?.level;
    if (lvl === "high_risk") {
      flaggedNews += 1;
      highRiskNews += 1;
    } else if (lvl === "caution") {
      flaggedNews += 1;
    } else if (lvl === "verified") {
      verifiedNews += 1;
    }
  }

  // Build separate incident list so accidents/disasters are clearly isolated
  const incidentNews = allNews.filter((i) => i.isIncident);

  const matchedCount = allNews.filter((i) => i.matchedGroups.length > 0).length;

  return {
    dayRecord: {
      date: dateStr,
      updatedAt: new Date().toISOString(),
      latestTimeLabel: timeLabel,
      batches,
      summary: {
        totalNews: allNews.length,
        matchedNews: matchedCount,
        newMatchedNews: enrichedNewlyMatched.length,
        incidentNews: incidentNews.length,
        flaggedNews,
        highRiskNews,
        verifiedNews,
        activeSources: sourceStats.filter((s) => s.ok).length,
        failedSourcesCount: failedSources.length,
        categoryCounts,
      },
      sourceStats,
      failedSources,
      aiDigest: existingDay?.aiDigest || null,
      incidentNews,
      wordGroups,
      allNews,
    },
    newlyMatchedItems: enrichedNewlyMatched,
  };
}
