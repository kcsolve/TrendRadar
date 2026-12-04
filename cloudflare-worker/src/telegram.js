/**
 * Telegram Bot 精簡推播器
 * - 只發放「全網熱點 AI 摘要＋風向排查」（唔洗版貼長清單）
 * - 訊息最底直接附帶一粒 Inline Button 按鈕一鍵打開網頁看板
 */

const MAX_TELEGRAM_LEN = 3900;
const DEFAULT_DASHBOARD_URL = "https://trendradar-edge.kcsolve.workers.dev/";

export function escapeHtml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/**
 * 將 AI 輸出的純文字段落標題（【...】）或殘留 Markdown 粗體轉為乾淨 Telegram HTML 粗體
 */
export function formatDigestToTelegramHtml(text) {
  let escaped = escapeHtml(text || "");
  // Convert any **bold** into <b>bold</b>
  escaped = escaped.replace(/\*\*(.+?)\*\*/g, "<b>$1</b>");
  // Bold section headers like 【一句話總覽】 when on their own line
  escaped = escaped.replace(/^(【[^】]+】)$/gm, "<b>$1</b>");
  return escaped;
}

export function buildDashboardKeyboard(dashboardUrl) {
  const url = (dashboardUrl || DEFAULT_DASHBOARD_URL).trim();
  if (!url) return undefined;
  return {
    inline_keyboard: [
      [
        {
          text: "🌐 即刻打開 TrendRadar 完整看板",
          url,
        },
      ],
    ],
  };
}

export function formatTelegramMessages({
  dayRecord,
  focusItems = [],
  pushMode = "daily",
}) {
  const { date, latestTimeLabel, summary, aiDigest } = dayRecord;

  if (pushMode === "incremental" && focusItems.length === 0) {
    return [];
  }

  const c = summary?.categoryCounts || {};
  const flagNote =
    summary?.flaggedNews > 0 ? `｜⚠️ 標記疑似軟文/風向 <b>${summary.flaggedNews}</b>` : "";
  const header = [
    `📡 <b>TrendRadar · 每日全網熱點 AI 摘要</b>`,
    `🗓 ${escapeHtml(date)} ${escapeHtml(latestTimeLabel)} (HKT)`,
    `📊 收錄 <b>${summary?.totalNews || 0}</b> 條（關注命中 <b>${summary?.matchedNews || 0}</b>）｜🇭🇰 ${c.hk || 0} · 🌍 ${c.global || 0} · 🔥 ${c.cn || 0}${flagNote}`,
  ].join("\n");

  let body = "";
  if (aiDigest && aiDigest.text) {
    body = formatDigestToTelegramHtml(aiDigest.text);
  } else if (focusItems.length > 0) {
    const fallbackLines = focusItems.slice(0, 6).map((item, idx) => {
      const titleSafe = escapeHtml(item.title);
      const linkPart = item.url
        ? `<a href="${escapeHtml(item.url)}">${titleSafe}</a>`
        : titleSafe;
      return `${idx + 1}. <i>[${escapeHtml(item.platformName)}]</i> ${linkPart}`;
    });
    body = `<i>（AI 摘要暫時不可用，以下列出最高權重全網焦點）</i>\n${fallbackLines.join("\n")}`;
  } else {
    return [];
  }

  const fullText = `${header}\n\n${body}`;
  if (fullText.length <= MAX_TELEGRAM_LEN) {
    return [fullText];
  }

  const messages = [];
  let chunk = "";
  for (const line of fullText.split("\n")) {
    if ((chunk + "\n" + line).length > MAX_TELEGRAM_LEN) {
      if (chunk) messages.push(chunk);
      chunk = line;
    } else {
      chunk = chunk ? `${chunk}\n${line}` : line;
    }
  }
  if (chunk) messages.push(chunk);
  return messages;
}

export async function sendTelegramDigest(env, payload) {
  const token = env.TELEGRAM_BOT_TOKEN;
  const chatId = env.TELEGRAM_CHAT_ID;

  if (!token || !chatId) {
    return { sent: false, reason: "Missing TELEGRAM_BOT_TOKEN or TELEGRAM_CHAT_ID", count: 0 };
  }

  const messages = formatTelegramMessages(payload);
  if (messages.length === 0) {
    return { sent: false, reason: "No AI summary or focus items to push", count: 0 };
  }

  const endpoint = `https://api.telegram.org/bot${token}/sendMessage`;
  const replyMarkup = buildDashboardKeyboard(payload.dashboardUrl || env.DASHBOARD_URL);
  const results = [];

  for (let i = 0; i < messages.length; i++) {
    const isLast = i === messages.length - 1;
    const text =
      messages.length > 1 ? `${messages[i]}\n\n<i>(${i + 1}/${messages.length})</i>` : messages[i];

    const body = {
      chat_id: chatId,
      text,
      parse_mode: "HTML",
      disable_web_page_preview: true,
    };
    if (isLast && replyMarkup) {
      body.reply_markup = replyMarkup;
    }

    const res = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });

    const data = await res.json();
    if (!res.ok || !data.ok) {
      throw new Error(`Telegram API error: ${data?.description || res.status}`);
    }
    results.push(data.result?.message_id);
  }

  return { sent: true, count: messages.length, messageIds: results };
}
