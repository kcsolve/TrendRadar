/**
 * 跨日故事線與同主角聚合引擎（Storyline & Protagonist Timeline Clustering）
 *
 * 解決痛點：
 * 1. 同一條新聞（相同 fp）喺週末或慢更新 RSS 連續出現 2–4 日 → 自動摺疊成 1 條並標記「🔁 連續掛榜 N 日」，唔再重複洗版。
 * 2. 相同主角／事件喺唔同日期出現「新跟進」或「不同角度報道」（例如 Nvidia 聽證會 → 司法部回應）
 *    → 自動組合喺同一張故事線時間軸卡片，清晰標註「🆕 今日新進展」同前期脈絡。
 */

export const STORYLINE_ENTITIES = [
  {
    id: "nvidia",
    label: "NVIDIA / 黃仁勳",
    color: "#10b981",
    re: /(nvidia|輝達|辉达|英偉達|英伟达|黃仁勳|黄仁勋|jensen huang)/i,
  },
  {
    id: "tesla-spacex",
    label: "Tesla / SpaceX / 馬斯克",
    color: "#ec4899",
    re: /(tesla|特斯拉|spacex|馬斯克|马斯克|\bmusk\b)/i,
  },
  {
    id: "central-banks",
    label: "央行 / 利率 / 通脹 CPI",
    color: "#f59e0b",
    re: /(美聯儲|美联储|聯儲局|\bfed\b|超級央行|日本央行|日銀|韓國央行|歐洲央行|拉加德|減息|降息|加息|利率|\bcpi\b|通脹|通胀|非農|非农|warsh)/i,
  },
  {
    id: "ai-models",
    label: "OpenAI / Anthropic / 大模型",
    color: "#6366f1",
    re: /(openai|chatgpt|anthropic|claude|deepseek|gemini|deepmind|\bllm\b|大模型|ai\s*代理|ai\s*agent|生成式\s*ai|人工智能)/i,
  },
  {
    id: "cyber-quantum",
    label: "網絡安全 / 量子加密",
    color: "#14b8a6",
    re: /(網絡安全|网络安全|網安|网安|量子|quantum|後量子|加密論文|加密算法|\bnsa\b|cybersecurity|cyberattack|千年蟲)/i,
  },
  {
    id: "hk-market",
    label: "港股 / 恒指 / 港交所",
    color: "#e11d48",
    re: /(恒指|恆指|港股|港交所|\badr\b|阿里巴巴|騰訊|腾讯|延長交易)/i,
  },
  {
    id: "us-market",
    label: "美股 / 納指 / 華爾街",
    color: "#0284c7",
    re: /(美股|道指|納指|纳指|nasdaq|s&p|華爾街|华尔街|23小時交易|期指)/i,
  },
  {
    id: "crypto",
    label: "比特幣 / 加密貨幣",
    color: "#f97316",
    re: /(比特幣|比特币|bitcoin|\bbtc\b|加密貨幣|加密货币|幣圈|币圈|加密概念)/i,
  },
  {
    id: "chips-asia",
    label: "晶片 / 半導體 / 三星 / 台積電",
    color: "#8b5cf6",
    re: /(芯片|晶片|半導體|半导体|tsmc|台積電|台积电|三星|samsung|海力士|hbm|光刻|光通信)/i,
  },
  {
    id: "big-tech",
    label: "華為 / 蘋果 / Amazon / 科技巨頭",
    color: "#ef4444",
    re: /(華為|华为|鴻蒙|apple|蘋果|苹果|iphone|amazon|亞馬遜|亚马逊|microsoft|微軟|微软|google|谷歌|meta|字節|字节)/i,
  },
  {
    id: "trump-us",
    label: "特朗普 / 美國政經與外交",
    color: "#0ea5e9",
    re: /(特朗普|川普|\btrump\b|博爾頓|bolton|參議院|参议院|司法部長|關稅|关税|白宮|白宫)/i,
  },
  {
    id: "hk-local",
    label: "香港本地政策 / 交通 / 民生",
    color: "#f43f5e",
    re: /(香港|天文台|國際刑警|周一鳴|警務|中九龍繞道|九巴|城巴|港鐵|金管局|證監會|樓市|財政司|政府擬)/i,
  },
  {
    id: "jp-kr-macro",
    label: "日本 / 韓國 宏觀與政策",
    color: "#06b6d4",
    re: /(日本|神戶|東京|日圓|日元|日經|韓國|韩国|首爾|韓元|韓聯社)/i,
  },
];

function extractTitleBigrams(title) {
  const clean = String(title || "")
    .toLowerCase()
    .replace(/[^\u4e00-\u9fff0-9a-z]+/g, " ")
    .trim();
  const tokens = new Set();
  for (const w of clean.split(/\s+/)) {
    if (/^[a-z0-9]{3,}$/.test(w)) tokens.add(w);
  }
  const zhChunks = clean.match(/[\u4e00-\u9fff]{2,}/g) || [];
  for (const chunk of zhChunks) {
    for (let i = 0; i < chunk.length - 1; i++) {
      tokens.add(chunk.slice(i, i + 2));
    }
  }
  return tokens;
}

function similarityRatio(a, b) {
  if (!a.size || !b.size) return 0;
  let shared = 0;
  for (const t of a) if (b.has(t)) shared += 1;
  return shared / Math.min(a.size, b.size);
}

/**
 * 接收多日 dayRecord（按日期新到舊排序），產出跨日故事線與去重分析
 */
export function buildStorylines(dayRecords) {
  const validDays = (dayRecords || [])
    .filter((d) => d && d.date && Array.isArray(d.allNews))
    .sort((a, b) => (a.date < b.date ? 1 : -1));

  if (validDays.length === 0) {
    return {
      latestDate: null,
      daysCovered: [],
      stats: { totalRaw: 0, uniqueStories: 0, latestNewStories: 0, latestCarryover: 0 },
      storylines: [],
    };
  }

  const latestDate = validDays[0].date;
  const daysCovered = validDays.map((d) => d.date);

  // 1. Deduplicate identical articles (same fp) across all loaded days, tracking exact date span
  const byFp = new Map();
  let totalRaw = 0;

  // Iterate oldest -> newest so firstSeenDate is accurate and latest metadata wins
  for (const day of [...validDays].reverse()) {
    for (const item of day.allNews) {
      if (item.isIncident) continue;
      totalRaw += 1;
      const fp = item.fp;
      if (!byFp.has(fp)) {
        byFp.set(fp, {
          ...item,
          firstSeenDate: day.date,
          lastSeenDate: day.date,
          seenDates: [day.date],
          daysPersisted: 1,
        });
      } else {
        const existing = byFp.get(fp);
        if (!existing.seenDates.includes(day.date)) {
          existing.seenDates.push(day.date);
          existing.daysPersisted = existing.seenDates.length;
        }
        existing.lastSeenDate = day.date;
        // Keep translated title if available
        if (item.translated && item.title) {
          existing.title = item.title;
          existing.originalTitle = item.originalTitle || existing.originalTitle;
          existing.englishTitle = item.englishTitle || existing.englishTitle;
          existing.translated = true;
        }
        existing.weight = Math.max(existing.weight || 0, item.weight || 0);
        existing.bestRank = Math.min(existing.bestRank || 99, item.bestRank || 99);
      }
    }
  }

  const uniqueItems = Array.from(byFp.values()).map((item) => {
    const isLatestDay = item.lastSeenDate === latestDate;
    const isBrandNewToday = item.firstSeenDate === latestDate;
    const isCarryoverToday = isLatestDay && !isBrandNewToday;
    return {
      ...item,
      isLatestDay,
      isBrandNewToday,
      isCarryoverToday,
    };
  });

  const latestNewStories = uniqueItems.filter((i) => i.isBrandNewToday).length;
  const latestCarryover = uniqueItems.filter((i) => i.isCarryoverToday).length;

  // 2. Group unique stories into Protagonist / Storyline threads
  const threads = [];

  for (const entity of STORYLINE_ENTITIES) {
    const matched = uniqueItems.filter((item) => {
      const hay = [item.title, item.englishTitle, item.originalTitle].filter(Boolean).join(" ");
      return entity.re.test(hay);
    });

    if (matched.length < 2) continue;

    // Sort newest first, brand-new today at very top, then by weight
    matched.sort((a, b) => {
      if (a.firstSeenDate !== b.firstSeenDate) return a.firstSeenDate < b.firstSeenDate ? 1 : -1;
      if (a.isBrandNewToday !== b.isBrandNewToday) return a.isBrandNewToday ? -1 : 1;
      return (b.weight || 0) - (a.weight || 0);
    });

    // Annotate each item relative to earlier items in the same storyline:
    // - "new_followup": brand new today on an entity that ALSO appeared on earlier days!
    // - "carryover": exact same article sitting in RSS for 2+ days
    // - "same_story_angle": very high similarity (>= 0.45) to another source covering the same event
    // - "new_angle": distinct development/angle for the same protagonist
    const hasEarlierDays = matched.some((m) => m.firstSeenDate < latestDate);
    const hasNewToday = matched.some((m) => m.isBrandNewToday);

    const tokenList = matched.map((m) => extractTitleBigrams(m.title));
    const timeline = matched.slice(0, 14).map((item, idx) => {
      let relation = "past";
      let relationLabel = "前期脈絡";

      if (item.isCarryoverToday) {
        relation = "carryover";
        relationLabel = `🔁 連續掛榜 ${item.daysPersisted} 日`;
      } else if (item.isBrandNewToday) {
        // Check if another source on an earlier day had essentially the same headline
        let nearDupEarlier = false;
        for (let j = idx + 1; j < matched.length; j++) {
          if (
            matched[j].firstSeenDate < latestDate &&
            similarityRatio(tokenList[idx], tokenList[j]) >= 0.5
          ) {
            nearDupEarlier = true;
            break;
          }
        }
        if (nearDupEarlier) {
          relation = "same_story_angle";
          relationLabel = "📰 同事件不同媒體轉載";
        } else if (hasEarlierDays) {
          relation = "new_followup";
          relationLabel = "🆕 今日跟進／新發展";
        } else {
          relation = "new_today";
          relationLabel = "✨ 今日新焦點";
        }
      } else {
        relation = "past";
        relationLabel = `${item.firstSeenDate.slice(5)} 前期脈絡`;
      }

      return {
        fp: item.fp,
        title: item.title,
        originalTitle: item.originalTitle || "",
        englishTitle: item.englishTitle || "",
        sourceLang: item.sourceLang || "zh",
        translated: Boolean(item.translated),
        url: item.url || "",
        platformName: item.platformName,
        category: item.category,
        firstSeenDate: item.firstSeenDate,
        lastSeenDate: item.lastSeenDate,
        daysPersisted: item.daysPersisted,
        weight: item.weight,
        relation,
        relationLabel,
        authenticity: item.authenticity || null,
      };
    });

    const newTodayCount = matched.filter((m) => m.isBrandNewToday).length;
    const carryoverCount = matched.filter((m) => m.isCarryoverToday).length;
    const activeDays = Array.from(new Set(matched.flatMap((m) => m.seenDates))).sort();
    const totalWeight = matched.reduce((acc, m) => acc + (m.weight || 1), 0);

    let statusLabel = "過往焦點";
    let statusType = "past";
    if (hasNewToday && hasEarlierDays) {
      statusLabel = `🆕 今日有 ${newTodayCount} 條新跟進`;
      statusType = "evolving";
    } else if (hasNewToday) {
      statusLabel = `✨ 今日新起（${newTodayCount} 條）`;
      statusType = "fresh";
    } else if (carryoverCount > 0) {
      statusLabel = `🔁 今日僅舊聞延續（${carryoverCount} 條）`;
      statusType = "stale";
    }

    threads.push({
      id: entity.id,
      label: entity.label,
      color: entity.color,
      storyCount: matched.length,
      newTodayCount,
      carryoverCount,
      daysSpan: activeDays.length,
      firstDate: activeDays[0],
      lastDate: activeDays[activeDays.length - 1],
      statusType,
      statusLabel,
      totalWeight: Math.round(totalWeight),
      timeline,
    });
  }

  // Sort storylines: evolving follow-ups first, then fresh today, then stale carryover, then past; tie-break by weight
  const priority = { evolving: 3, fresh: 2, stale: 1, past: 0 };
  threads.sort(
    (a, b) =>
      priority[b.statusType] - priority[a.statusType] ||
      b.newTodayCount - a.newTodayCount ||
      b.totalWeight - a.totalWeight
  );

  return {
    latestDate,
    daysCovered,
    stats: {
      totalRaw,
      uniqueStories: uniqueItems.length,
      latestNewStories,
      latestCarryover,
    },
    storylines: threads,
  };
}
