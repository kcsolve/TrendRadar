/**
 * AI 每日全網熱點精華與風向排查模組（忠於 TrendRadar 原意）
 * - 按地區配額（🇭🇰 香港 / 🌍 海外英文 / 🔥 內地熱榜）均衡抽樣，確保三大來源皆有代表性
 * - 嚴格區分「實質新聞」與「疑似買榜／軟文／帶風向」，避免模型對正常新聞胡亂扣帽子
 */

import { CATEGORY_LABELS } from "./config.js";

function extractEventTokens(title) {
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

function isDuplicateEvent(candidateTokens, pickedTokenSets) {
  if (!candidateTokens.size) return false;
  for (const existing of pickedTokenSets) {
    if (!existing.size) continue;
    let shared = 0;
    for (const t of candidateTokens) {
      if (existing.has(t)) shared += 1;
    }
    const ratio = shared / Math.min(candidateTokens.size, existing.size);
    if (ratio >= 0.36) return true;
  }
  return false;
}

/**
 * 按地區配額均衡挑選送交 AI 分析的全網焦點清單（預設 42 條）：
 * - 先納入系統標記的高風險／疑似帶風向項目（最多 5 條）
 * - 保證 🇭🇰 香港（至少 12 條）、🌍 海外英文（至少 12 條）、🔥 內地熱榜（至少 12 條）均衡覆蓋
 * - 內建跨區事件詞組去重，避免同一件事同時以中英文或跨平台重複佔位
 */
export function selectDigestFocusItems(dayRecord, { pushMode = "daily", maxItems = 42 } = {}) {
  const allNews = Array.isArray(dayRecord?.allNews) ? dayRecord.allNews : [];
  const pool = allNews.filter((item) => {
    if (item.isIncident) return false;
    if (pushMode === "incremental" && !item.isNewInBatch) return false;
    return true;
  });

  if (pool.length === 0) return [];

  const picked = [];
  const seen = new Set();
  const cleanTokenSets = [];

  const addItem = (item, { dedupeEvent = true } = {}) => {
    if (!item || seen.has(item.fp) || picked.length >= maxItems) return false;
    const tokens = extractEventTokens(item.title);
    if (dedupeEvent && isDuplicateEvent(tokens, cleanTokenSets)) {
      return false;
    }
    seen.add(item.fp);
    picked.push(item);
    if (dedupeEvent) cleanTokenSets.push(tokens);
    return true;
  };

  // Prioritize genuinely NEW stories today (!isCarryover), then matched focus items, then weight
  const rankWithinCat = (items) =>
    items.slice().sort((a, b) => {
      const aFresh = a.isCarryover ? 0 : 1;
      const bFresh = b.isCarryover ? 0 : 1;
      if (bFresh !== aFresh) return bFresh - aFresh;
      const am = a.matchedGroups?.length > 0 ? 1 : 0;
      const bm = b.matchedGroups?.length > 0 ? 1 : 0;
      if (bm !== am) return bm - am;
      return b.weight - a.weight || a.bestRank - b.bestRank;
    });

  // 1. Always include up to 5 system-flagged items so AI audit sees real suspicious candidates
  const flagged = pool
    .filter((i) => i.authenticity?.level === "high_risk" || i.authenticity?.level === "caution")
    .sort((a, b) => (b.authenticity?.score || 0) - (a.authenticity?.score || 0));
  for (const item of flagged.slice(0, 5)) {
    addItem(item, { dedupeEvent: false });
  }

  // 2. Enforce balanced regional quotas: HK (12), Global (12), CN (12)
  const quotas = [
    { cat: "hk", target: 12 },
    { cat: "global", target: 12 },
    { cat: "cn", target: 12 },
  ];

  for (const { cat, target } of quotas) {
    const candidates = rankWithinCat(pool.filter((i) => i.category === cat));
    let count = picked.filter((i) => i.category === cat).length;
    for (const item of candidates) {
      if (count >= target) break;
      if (addItem(item, { dedupeEvent: true })) count += 1;
    }
  }

  // 3. Fill remaining slots by overall highest weight
  const rest = rankWithinCat(pool);
  for (const item of rest) {
    if (picked.length >= maxItems) break;
    addItem(item, { dedupeEvent: true });
  }

  return picked;
}

function buildPrompt(dayRecord, focusItems) {
  const cleanItems = focusItems.filter(
    (i) => i.authenticity?.level !== "high_risk" && i.authenticity?.level !== "caution"
  );
  const flaggedItems = focusItems.filter(
    (i) => i.authenticity?.level === "high_risk" || i.authenticity?.level === "caution"
  );

  const formatLine = (item, idx) => {
    const cat = CATEGORY_LABELS[item.category] || item.category;
    const grp = item.matchedGroups?.[0] || "熱點";
    const auth = item.authenticity;
    const tag =
      auth && (auth.level === "high_risk" || auth.level === "caution")
        ? ` | ⚠️系統風險:${auth.score}分(${auth.reasons.join("、")})`
        : auth && auth.level === "verified"
          ? ` | 🟢多源驗證(${auth.crossSourceCount}來源)`
          : "";
    return `${idx + 1}. [${cat} | ${item.platformName} | ${grp}${tag}] ${item.title}`;
  };

  const cleanBlock = cleanItems.map(formatLine).join("\n");
  const flaggedBlock = flaggedItems.length
    ? flaggedItems.map(formatLine).join("\n")
    : "（系統規則本次未檢出明顯買榜或軟文候選）";

  const systemPrompt = [
    "你是 TrendRadar 全網熱點情報分析師，專精跨區新聞降噪提煉與公關軟文／買榜風向審計。",
    "寫作硬性規則：",
    "- 全文必須統一使用地道【繁體中文】（嚴禁簡體字，例如「華為、黃仁勳、晶片、聽證會、美聯儲、網絡安全」）。",
    "- 不可使用任何 Markdown 星號（不要輸出 ** 或 ###），直接用【段落標題】即可。",
    "- 總字數控制在 750 至 1,000 字內（維持一封 Telegram 訊息內輕鬆閱讀），絕不編造清單以外的事實。",
    "- 不要寫【一句話總覽】，直接進入以下三個段落。",
    "- 【禁止贅字開場】：每條已用 🇭🇰／🌍／🔥 標明地區，嚴禁再寫「香港新聞報導，」「海外英文新聞報導，」「內地熱榜報導，」「被系統標記為…」等機械字眼；icon 後直接寫事件主詞與重點！",
    "- 【嚴格去重】：所有核心熱點必須是互不重複的事件！同一主題（例如「港股下跌」或「黃仁勳聽證會」）全篇最多只准出現 1 次；若多區同時報導同一事件，請合併成 1 條寫清重點，再挑選其他有價值的事件補滿。",
    "- 【嚴格上下互斥】：放入下方【⚠️ 排查】的事件，絕對不可再出現於上方【今日核心熱點】。",
    "",
    "請嚴格按照以下三個段落輸出：",
    "【今日核心熱點】",
    "從「清單 A」挑選 12 至 15 件互不重複、最具資訊價值的當日焦點（均衡覆蓋：4–5 條 🇭🇰 香港本地／港股／政策、4–5 條 🌍 海外英文科技／國際／美股、4–5 條 🔥 內地財經／科技／社會焦點），按 🇭🇰 → 🌍 → 🔥 順序排列，每條嚴格以「• 🇭🇰 」「• 🌍 」「• 🔥 」開頭，每條精煉 1 句交代核心事實或數據。",
    "",
    "【⚠️ 疑似公關軟文／買榜／帶風向排查】",
    "只針對「清單 B」或確有商業吹捧／銷量造勢／單平台買榜／情緒引戰特徵的條目點評，格式為「• <地區icon> <事件名稱>：<一句人話點出話術或單平台買榜特徵>」（不要提及「系統標記」「候選」等技術字眼）。",
    "嚴禁把正常聽證會、財經併購、股市數據誤判成軟文！若只有 1 條符合就只寫 1 條；若完全沒有，直接寫「今日未見明顯買榜、軟文或帶風向異常」。",
    "",
    "【值得留意】",
    "用 1 至 2 句具體指出後續最值得跟進的特定時間點、政策或市場風險（避免空泛套話）。",
  ].join("\n");

  const c = dayRecord.summary?.categoryCounts || {};
  const userPrompt = [
    `日期：${dayRecord.date}（全網共 ${dayRecord.summary?.totalNews || 0} 條｜🇭🇰 香港 ${c.hk || 0} · 🌍 海外 ${c.global || 0} · 🔥 內地熱榜 ${c.cn || 0}）`,
    "",
    `=== 清單 A：正常客觀新聞（共 ${cleanItems.length} 條，供【今日核心熱點】使用）===`,
    cleanBlock,
    "",
    `=== 清單 B：系統標記疑似軟文／買榜／帶風向候選（共 ${flaggedItems.length} 條，僅供下方【⚠️ 排查】使用，不可放入上方核心熱點）===`,
    flaggedBlock,
  ].join("\n");
  return { systemPrompt, userPrompt };
}

async function callOpenAiCompatible(env, systemPrompt, userPrompt) {
  const baseUrl = (env.AI_API_BASE || "https://api.openai.com/v1").replace(/\/$/, "");
  const model = env.AI_MODEL || "gpt-4o-mini";

  const res = await fetch(`${baseUrl}/chat/completions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${env.AI_API_KEY}`,
    },
    body: JSON.stringify({
      model,
      temperature: 0.25,
      max_tokens: 900,
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: userPrompt },
      ],
    }),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`AI API HTTP ${res.status}: ${errText.slice(0, 200)}`);
  }

  const data = await res.json();
  const text = data?.choices?.[0]?.message?.content?.trim();
  if (!text) throw new Error("Empty response from AI API");
  return { provider: "openai-compatible", model, text };
}

async function callWorkersAi(env, systemPrompt, userPrompt) {
  const configured = env.WORKERS_AI_MODEL || "@cf/meta/llama-3.3-70b-instruct-fp8-fast";
  const candidates = Array.from(
    new Set([
      configured,
      "@cf/meta/llama-3.3-70b-instruct-fp8-fast",
      "@cf/qwen/qwen2.5-coder-32b-instruct",
      "@cf/meta/llama-3.1-8b-instruct-fast",
    ])
  );

  let lastErr = null;
  for (const model of candidates) {
    try {
      const result = await env.AI.run(model, {
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userPrompt },
        ],
        max_tokens: 1500,
        temperature: 0.25,
      });

      const text = (
        result?.response ||
        result?.result?.response ||
        result?.choices?.[0]?.message?.content ||
        ""
      ).trim();

      if (text) {
        return { provider: "cloudflare-workers-ai", model, text };
      }
      lastErr = new Error(`Empty response from ${model}: ${JSON.stringify(result).slice(0, 160)}`);
    } catch (err) {
      lastErr = err;
    }
  }

  throw lastErr || new Error("All Workers AI models failed");
}

export async function generateAiDigest(env, dayRecord, focusItems) {
  if (String(env.ENABLE_AI_SUMMARY || "true").toLowerCase() === "false") {
    return null;
  }
  if (!focusItems || focusItems.length === 0) {
    return null;
  }

  const { systemPrompt, userPrompt } = buildPrompt(dayRecord, focusItems);

  try {
    let output = null;
    if (env.AI_API_KEY) {
      output = await callOpenAiCompatible(env, systemPrompt, userPrompt);
    } else if (env.AI) {
      output = await callWorkersAi(env, systemPrompt, userPrompt);
    } else {
      return null;
    }

    // Strip stray markdown bold markers for clean plain-text storage
    const cleanText = output.text
      .replace(/^#{1,4}\s*/gm, "")
      .replace(/\*\*(.+?)\*\*/g, "$1")
      .trim();

    return {
      ...output,
      text: cleanText,
      scope: "all-trends",
      itemCount: focusItems.length,
      generatedAt: new Date().toISOString(),
    };
  } catch (err) {
    console.error("AI digest generation failed:", err?.message || err);
    return {
      provider: "error",
      model: "",
      text: "",
      error: err?.message || String(err),
      generatedAt: new Date().toISOString(),
    };
  }
}
