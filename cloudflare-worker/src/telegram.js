/**
 * Telegram Bot 精準推播器（支援 HTML 格式與 4096 字元安全分批）
 */

const MAX_TELEGRAM_LEN = 3900;

export function escapeHtml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function categoryBadge(cat) {
  if (cat === "hk") return "🇭🇰";
  if (cat === "global") return "🌍";
  return "🔥";
}

function authenticityTag(item) {
  const level = item.authenticity?.level;
  if (level === "high_risk") return "🔴[疑似買榜/廣告] ";
  if (level === "caution") return "🟡[疑似帶風向] ";
  if (level === "verified") return "🟢 ";
  return "";
}

export function formatTelegramMessages({
  dayRecord,
  pushMode,
  maxItemsPerGroup = 5,
  dashboardUrl = "",
  hideHighRisk = false,
  includeIncidents = true,
}) {
  const { date, latestTimeLabel, summary, wordGroups, incidentNews = [], aiDigest } = dayRecord;
  const modeLabel = pushMode === "incremental" ? "即時異動監控" : "每日情報精選";

  const blocks = [];

  // Header
  const c = summary.categoryCounts || {};
  const incidentNote =
    summary.incidentNews > 0 ? `｜🚨 意外/災難 <b>${summary.incidentNews}</b>` : "";
  const flagNote =
    summary.flaggedNews > 0
      ? `｜⚠️ 疑似軟文/風向 <b>${summary.flaggedNews}</b>`
      : "";
  blocks.push(
    [
      `📡 <b>TrendRadar Edge · ${escapeHtml(modeLabel)}</b>`,
      `🗓 ${escapeHtml(date)} ${escapeHtml(latestTimeLabel)} (HKT)`,
      `📊 關注命中 <b>${summary.matchedNews}</b> 條（新增 <b>${summary.newMatchedNews}</b>）｜🇭🇰 ${c.hk || 0} · 🌍 ${c.global || 0} · 🔥 ${c.cn || 0}${incidentNote}${flagNote}`,
    ].join("\n")
  );

  // AI Digest (if available)
  if (aiDigest && aiDigest.text) {
    blocks.push(`🤖 <b>AI 重點精華與風向審計</b>\n${escapeHtml(aiDigest.text)}`);
  }

  let includedAnyItem = false;

  // Dedicated Incidents / Disasters Section (isolated from regular tech/finance topics)
  if (includeIncidents && incidentNews.length > 0) {
    const incidents =
      pushMode === "incremental"
        ? incidentNews.filter((i) => i.isNewInBatch)
        : incidentNews;

    if (incidents.length > 0) {
      includedAnyItem = true;
      const lines = [`\n🚨 <b>【意外・災難・人身事故】</b>（${incidents.length} 條）`];
      const shown = incidents.slice(0, maxItemsPerGroup);
      shown.forEach((item, idx) => {
        const badge = categoryBadge(item.category);
        const newTag = item.isNewInBatch ? "🆕 " : "";
        const subTag =
          item.incidentSubtypes && item.incidentSubtypes.length
            ? `[${escapeHtml(item.incidentSubtypes[0])}] `
            : "";
        const titleSafe = escapeHtml(item.title);
        const titlePart = item.url
          ? `<a href="${escapeHtml(item.url)}">${titleSafe}</a>`
          : titleSafe;
        lines.push(
          `${idx + 1}. ${newTag}${badge} <b>${subTag}</b><i>[${escapeHtml(item.platformName)}]</i> ${titlePart}`
        );
      });
      if (incidents.length > shown.length) {
        lines.push(`   <i>…另有 ${incidents.length - shown.length} 條事故快訊，請到網頁看板「意外／災難」分頁查閱</i>`);
      }
      blocks.push(lines.join("\n"));
    }
  }

  // Regular Keyword groups (exclude items already listed under dedicated Incidents section to avoid duplication)
  for (const grp of wordGroups) {
    let items =
      pushMode === "incremental"
        ? grp.items.filter((i) => i.isNewInBatch)
        : grp.items;

    if (includeIncidents) {
      items = items.filter((i) => !i.isIncident);
    }

    if (hideHighRisk) {
      items = items.filter((i) => i.authenticity?.level !== "high_risk");
    }

    if (items.length === 0) continue;
    includedAnyItem = true;

    const lines = [`\n<b>【${escapeHtml(grp.key)}】</b>（${items.length} 條）`];
    const shown = items.slice(0, maxItemsPerGroup);

    shown.forEach((item, idx) => {
      const badge = categoryBadge(item.category);
      const newTag = item.isNewInBatch ? "🆕 " : "";
      const riskTag = authenticityTag(item);
      const titleSafe = escapeHtml(item.title);
      const titlePart = item.url
        ? `<a href="${escapeHtml(item.url)}">${titleSafe}</a>`
        : titleSafe;
      lines.push(
        `${idx + 1}. ${newTag}${riskTag}${badge} <i>[${escapeHtml(item.platformName)}]</i> ${titlePart}`
      );
    });

    if (items.length > shown.length) {
      lines.push(`   <i>…另有 ${items.length - shown.length} 條，請到網頁看板瀏覽</i>`);
    }

    blocks.push(lines.join("\n"));
  }

  if (!includedAnyItem) {
    return [];
  }

  if (dashboardUrl) {
    blocks.push(
      `\n🌐 <a href="${escapeHtml(dashboardUrl)}">打開 TrendRadar 網頁看板（查閱完整清單與 AI 精華）</a>`
    );
  }

  // Split safely under Telegram 4096 char limit
  const messages = [];
  let current = "";
  for (const block of blocks) {
    const candidate = current ? `${current}\n\n${block}` : block;
    if (candidate.length <= MAX_TELEGRAM_LEN) {
      current = candidate;
    } else {
      if (current) messages.push(current);
      if (block.length <= MAX_TELEGRAM_LEN) {
        current = block;
      } else {
        // Hard split oversized single block by lines
        let chunk = "";
        for (const line of block.split("\n")) {
          if ((chunk + "\n" + line).length > MAX_TELEGRAM_LEN) {
            if (chunk) messages.push(chunk);
            chunk = line;
          } else {
            chunk = chunk ? `${chunk}\n${line}` : line;
          }
        }
        current = chunk;
      }
    }
  }
  if (current) messages.push(current);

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
    return { sent: false, reason: "No matching items to push", count: 0 };
  }

  const endpoint = `https://api.telegram.org/bot${token}/sendMessage`;
  const results = [];

  for (let i = 0; i < messages.length; i++) {
    const text =
      messages.length > 1 ? `${messages[i]}\n\n<i>(${i + 1}/${messages.length})</i>` : messages[i];

    const res = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: chatId,
        text,
        parse_mode: "HTML",
        disable_web_page_preview: true,
      }),
    });

    const data = await res.json();
    if (!res.ok || !data.ok) {
      throw new Error(`Telegram API error: ${data?.description || res.status}`);
    }
    results.push(data.result?.message_id);
  }

  return { sent: true, count: messages.length, messageIds: results };
}
