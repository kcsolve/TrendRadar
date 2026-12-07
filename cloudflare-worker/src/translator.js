/**
 * 低額度消耗多語種批次翻譯引擎（前置於關鍵字匹配、多源驗證與熱度分析之前）
 *
 * 設計重點（保護 Cloudflare 免費額度）：
 * 1. 使用輕量模型（預設 @cf/meta/llama-3.1-8b-instruct-fast），Neurons 消耗僅為 70B 模型的約 1/10。
 * 2. 搭配 KV 單鍵翻譯快取（trans_cache，7 日有效），已譯新聞 0 次 AI 呼叫直接復用。
 * 3. 批次打包：英文每批 25 條、非英文（日／韓等）每批 15 條，並設單次上限（預設 5 批）。
 * 4. 非英文橋接策略：日文／韓文等先譯為英文（englishTitle），再轉譯為地道繁體中文（title），
 *    同時保留 originalTitle 供前端「原文」按鈕一鍵展開對照。
 */

import { fingerprintNews } from "./matcher.js";

const NON_EN_BATCH_SIZE = 15;
const EN_BATCH_SIZE = 25;
const DEFAULT_MAX_BATCHES = 5;

export function detectSourceLang(item) {
  if (item.sourceLang) return item.sourceLang;
  if (item.lang) return item.lang;
  const text = String(item.title || "");
  if (/[\u3040-\u30ff]/.test(text)) return "ja";
  if (/[\uac00-\ud7af]/.test(text)) return "ko";
  if (/[\u4e00-\u9fff]/.test(text)) return "zh";
  return "en";
}

function parseJsonArrayFromModel(raw) {
  if (Array.isArray(raw)) return raw;
  if (raw && typeof raw === "object") {
    if (Array.isArray(raw.items)) return raw.items;
    if (Array.isArray(raw.results)) return raw.results;
    return [raw];
  }
  if (!raw || typeof raw !== "string") return [];
  const trimmed = raw.trim();
  const start = trimmed.indexOf("[");
  const end = trimmed.lastIndexOf("]");
  if (start === -1 || end === -1 || end <= start) return [];

  const candidate = trimmed.slice(start, end + 1);
  try {
    const parsed = JSON.parse(candidate);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    // Fallback: extract individual JSON objects if trailing comma or truncation occurred
    const objs = [];
    const re = /\{[^{}]+\}/g;
    let m;
    while ((m = re.exec(candidate)) !== null) {
      try {
        objs.push(JSON.parse(m[0]));
      } catch {
        // ignore malformed item
      }
    }
    return objs;
  }
}

async function runLightModel(env, systemPrompt, userPrompt) {
  if (env.AI_API_KEY) {
    const baseUrl = (env.AI_API_BASE || "https://api.openai.com/v1").replace(/\/$/, "");
    const model = env.TRANSLATE_API_MODEL || env.AI_MODEL || "gpt-4o-mini";
    const res = await fetch(`${baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${env.AI_API_KEY}`,
      },
      body: JSON.stringify({
        model,
        temperature: 0.1,
        max_tokens: 1800,
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userPrompt },
        ],
      }),
    });
    if (!res.ok) throw new Error(`Translate API HTTP ${res.status}`);
    const data = await res.json();
    return {
      model,
      text: data?.choices?.[0]?.message?.content?.trim() || "",
    };
  }

  if (!env.AI) {
    return { model: "disabled", text: "" };
  }

  const model = env.TRANSLATE_AI_MODEL || "@cf/meta/llama-3.1-8b-instruct-fast";
  const result = await env.AI.run(model, {
    messages: [
      { role: "system", content: systemPrompt },
      { role: "user", content: userPrompt },
    ],
    max_tokens: 1800,
    temperature: 0.1,
  });

  const rawPayload =
    result?.response ??
    result?.result?.response ??
    result?.choices?.[0]?.message?.content ??
    "";

  const text = typeof rawPayload === "string" ? rawPayload.trim() : rawPayload;

  return { model, text };
}

async function translateNonEnglishBatch(env, batch) {
  const input = batch.map((entry, idx) => ({
    i: idx,
    lang: entry.lang,
    t: entry.rawTitle,
  }));

  const systemPrompt = [
    "You are a fast, accurate multilingual news headline translator.",
    "For each item (Japanese, Korean, German, French, etc.):",
    "1) First translate it accurately into concise English (field \"en\").",
    "2) Then translate from English into natural Hong Kong/Taiwan Traditional Chinese (field \"zh\"). Never use Simplified Chinese.",
    "Return ONLY a valid JSON array with exact schema: [{\"i\":0,\"en\":\"...\",\"zh\":\"...\"}]",
    "Keep company names, ticker symbols, and numbers exact. Do not add explanations or markdown.",
  ].join("\n");

  const { model, text } = await runLightModel(env, systemPrompt, JSON.stringify(input));
  const parsed = parseJsonArrayFromModel(text);
  const byIdx = new Map();
  for (const row of parsed) {
    const idx = Number(row?.i);
    if (Number.isInteger(idx) && row?.zh) {
      byIdx.set(idx, {
        en: String(row.en || "").trim(),
        zh: String(row.zh || "").trim(),
      });
    }
  }
  return { model, byIdx };
}

async function translateEnglishBatch(env, batch) {
  const input = batch.map((entry, idx) => ({
    i: idx,
    t: entry.rawTitle,
  }));

  const systemPrompt = [
    "You are a fast, accurate English-to-Traditional-Chinese news headline translator.",
    "Translate each English headline into concise, natural Traditional Chinese (繁體中文，不可用簡體字).",
    "Keep well-known tech/finance brand names accurate (e.g. NVIDIA, OpenAI, Anthropic, Tesla, Apple, Nasdaq).",
    "Return ONLY a valid JSON array with exact schema: [{\"i\":0,\"zh\":\"...\"}]",
    "Do not add explanations or markdown.",
  ].join("\n");

  const { model, text } = await runLightModel(env, systemPrompt, JSON.stringify(input));
  const parsed = parseJsonArrayFromModel(text);
  const byIdx = new Map();
  for (const row of parsed) {
    const idx = Number(row?.i);
    if (Number.isInteger(idx) && row?.zh) {
      byIdx.set(idx, {
        en: "",
        zh: String(row.zh || "").trim(),
      });
    }
  }
  return { model, byIdx };
}

/**
 * 將採集到的外語新聞統一翻譯為繁體中文（保留原文與英文橋接譯文）
 */
export async function translateCollectedItems(env, collectedItems, existingCache = {}) {
  const enabled = String(env.ENABLE_TRANSLATION || "true").toLowerCase() !== "false";
  const maxBatches = Number(env.MAX_TRANSLATE_BATCHES || DEFAULT_MAX_BATCHES);
  const nextCache = { ...existingCache };

  let cachedHits = 0;
  let newlyTranslated = 0;
  let batchesUsed = 0;
  let modelUsed = null;
  const errors = [];

  // Map items with language detection & cache check
  const pendingNonEn = [];
  const pendingEn = [];
  const workItems = collectedItems.map((item) => {
    const lang = detectSourceLang(item);
    const rawTitle = String(item.title || "").trim();
    const fp = fingerprintNews(item.platformId, rawTitle);

    if (lang === "zh" || !enabled) {
      return {
        ...item,
        sourceLang: lang,
        originalTitle: rawTitle,
        englishTitle: "",
        translated: false,
      };
    }

    const hit = nextCache[fp];
    if (hit && hit.zh) {
      cachedHits += 1;
      return {
        ...item,
        title: hit.zh,
        originalTitle: rawTitle,
        englishTitle: hit.en || "",
        sourceLang: lang,
        translated: true,
      };
    }

    const ref = {
      item: {
        ...item,
        sourceLang: lang,
        originalTitle: rawTitle,
        englishTitle: "",
        translated: false,
      },
      fp,
      lang,
      rawTitle,
    };

    if (lang === "en") pendingEn.push(ref);
    else pendingNonEn.push(ref);

    return ref.item;
  });

  // Only invoke AI if bound/configured
  if (enabled && (env.AI || env.AI_API_KEY)) {
    // 1. Prioritize Non-English (JA / KO / DE / FR -> EN -> ZH-Hant) first so Asian feeds are always translated
    for (let i = 0; i < pendingNonEn.length && batchesUsed < maxBatches; i += NON_EN_BATCH_SIZE) {
      const slice = pendingNonEn.slice(i, i + NON_EN_BATCH_SIZE);
      batchesUsed += 1;
      try {
        const { model, byIdx } = await translateNonEnglishBatch(env, slice);
        modelUsed = model;
        slice.forEach((entry, idx) => {
          const tr = byIdx.get(idx);
          if (tr && tr.zh) {
            entry.item.title = tr.zh;
            entry.item.englishTitle = tr.en || "";
            entry.item.translated = true;
            nextCache[entry.fp] = {
              zh: tr.zh,
              en: tr.en || "",
              lang: entry.lang,
              ts: Date.now(),
            };
            newlyTranslated += 1;
          }
        });
      } catch (err) {
        errors.push(`non-en batch ${batchesUsed}: ${err?.message || err}`);
      }
    }

    // 2. Then translate English -> ZH-Hant in compact 25-item batches
    for (let i = 0; i < pendingEn.length && batchesUsed < maxBatches; i += EN_BATCH_SIZE) {
      const slice = pendingEn.slice(i, i + EN_BATCH_SIZE);
      batchesUsed += 1;
      try {
        const { model, byIdx } = await translateEnglishBatch(env, slice);
        modelUsed = modelUsed || model;
        slice.forEach((entry, idx) => {
          const tr = byIdx.get(idx);
          if (tr && tr.zh) {
            entry.item.title = tr.zh;
            entry.item.translated = true;
            nextCache[entry.fp] = {
              zh: tr.zh,
              en: "",
              lang: "en",
              ts: Date.now(),
            };
            newlyTranslated += 1;
          }
        });
      } catch (err) {
        errors.push(`en batch ${batchesUsed}: ${err?.message || err}`);
      }
    }
  }

  return {
    items: workItems,
    updatedCache: nextCache,
    cacheDirty: newlyTranslated > 0,
    stats: {
      enabled,
      cachedHits,
      newlyTranslated,
      pendingSkipped: Math.max(0, pendingNonEn.length + pendingEn.length - newlyTranslated),
      batchesUsed,
      model: modelUsed,
      errors,
    },
  };
}
