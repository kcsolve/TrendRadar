/**
 * AI 內容精華生成模組（Phase 1 推播 + Phase 2 網頁看板共用）
 * 支援兩種零伺服器呼叫方式：
 *   1. OpenAI / Gemini 相容 API（若設定了 env.AI_API_KEY）
 *   2. Cloudflare Workers AI 免費內建模型（若綁定了 env.AI）
 */

import { CATEGORY_LABELS } from "./config.js";

function buildPrompt(dayRecord, focusItems) {
  const topList = focusItems.slice(0, 28).map((item, idx) => {
    const cat = CATEGORY_LABELS[item.category] || item.category;
    const grp = item.isIncident
      ? `意外災難:${(item.incidentSubtypes || []).join("/") || "突發"}`
      : item.matchedGroups?.[0] || "精選";
    const auth = item.authenticity;
    const riskNote =
      auth && (auth.level === "high_risk" || auth.level === "caution")
        ? ` | 規則風險:${auth.score}分(${auth.reasons.join("、")})`
        : auth && auth.level === "verified"
          ? ` | 多源驗證:${auth.crossSourceCount}來源`
          : "";
    return `${idx + 1}. [${cat} | ${item.platformName} | 主題:${grp}${riskNote}] ${item.title}`;
  });

  const systemPrompt = [
    "你是一位專注科技、財經、香港／國際時事與輿論風向識別的情報分析師。",
    "請根據提供的多來源新聞標題（包含香港本地、海外英文媒體及內地熱榜，並附帶系統初步計算的跨來源驗證與軟文風險提示），用精煉、客觀、易讀的繁體中文撰寫每日情報精華。",
    "請嚴格按照以下四個段落輸出（總字數控制在 450 字以內，不要編造未提及的事實）：",
    "1. 【一句話總覽】：用 1 句概括今日最關鍵主線。",
    "2. 【核心重點】（3 至 5 點）：每點以「• 」開頭，合併同類事件，優先聚焦有多來源交叉驗證的實質新聞，若涉及英文新聞請直接翻譯並提煉重點。",
    "3. 【⚠️ 疑似公關軟文／帶風向提醒】：挑出今日最像「品牌公關造勢、商業買榜、水軍拉踩或情緒引戰」的 1 至 3 條內容，簡短點出其可能立場或話術特徵；若今日清單皆屬正常客觀報導，則直接寫「今日未見明顯買榜或帶風向異常」。",
    "4. 【值得留意】：1 句提示後續值得追蹤的方向或風險。",
  ].join("\n");

  const userPrompt = `日期：${dayRecord.date}\n以下為今日篩選後的高權重關注新聞：\n\n${topList.join("\n")}`;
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
      temperature: 0.3,
      max_tokens: 700,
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
  const model = env.WORKERS_AI_MODEL || "@cf/meta/llama-3.1-8b-instruct";
  const result = await env.AI.run(model, {
    messages: [
      { role: "system", content: systemPrompt },
      { role: "user", content: userPrompt },
    ],
    max_tokens: 700,
    temperature: 0.3,
  });

  const text = (result?.response || result?.result?.response || "").trim();
  if (!text) throw new Error("Empty response from Workers AI");
  return { provider: "cloudflare-workers-ai", model, text };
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

    return {
      ...output,
      generatedAt: new Date().toISOString(),
      itemCount: Math.min(focusItems.length, 28),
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
