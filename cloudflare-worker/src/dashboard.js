/**
 * Phase 2 內建網頁看板（直接由 Cloudflare Worker 輸出，零額外靜態託管步驟）
 * 特色：
 * - 置頂顯示 AI 每日重點精華
 * - 支援 🇭🇰 香港新聞 / 🌍 海外英文 / 🔥 內地熱榜 多維篩選
 * - 支援歷史日期切換、即時搜尋、深淺色模式
 */

export function renderDashboardHtml() {
  return `<!DOCTYPE html>
<html lang="zh-Hant">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>TrendRadar Edge · AI 每日情報看板</title>
  <style>
    :root {
      --bg: #f6f7fb;
      --surface: #ffffff;
      --subtle: #f1f3f9;
      --border: #e5e7eb;
      --text: #111827;
      --text-2: #4b5563;
      --muted: #6b7280;
      --accent: #4f46e5;
      --accent-soft: rgba(79,70,229,.1);
      --hk: #e11d48;
      --hk-soft: rgba(225,29,72,.1);
      --global: #0284c7;
      --global-soft: rgba(2,132,199,.1);
      --cn: #d97706;
      --cn-soft: rgba(217,119,6,.12);
      --ok: #059669;
      --ok-soft: rgba(5,150,105,.12);
      --radius: 14px;
    }
    [data-theme="dark"] {
      --bg: #0b1020;
      --surface: #131a2e;
      --subtle: #1b243d;
      --border: #25304d;
      --text: #f3f4f6;
      --text-2: #cbd5e1;
      --muted: #94a3b8;
      --accent: #818cf8;
      --accent-soft: rgba(129,140,248,.16);
      --hk: #fb7185;
      --hk-soft: rgba(251,113,133,.16);
      --global: #38bdf8;
      --global-soft: rgba(56,189,248,.16);
      --cn: #fbbf24;
      --cn-soft: rgba(251,191,36,.16);
      --ok: #34d399;
      --ok-soft: rgba(52,211,153,.16);
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      background: var(--bg);
      color: var(--text);
      font-family: -apple-system, BlinkMacSystemFont, "PingFang HK", "Noto Sans TC", system-ui, sans-serif;
      line-height: 1.6;
    }
    a { color: inherit; text-decoration: none; }
    .topbar {
      position: sticky; top: 0; z-index: 20;
      background: color-mix(in srgb, var(--surface) 88%, transparent);
      backdrop-filter: blur(12px);
      border-bottom: 1px solid var(--border);
    }
    .wrap { max-width: 1080px; margin: 0 auto; padding: 0 18px; }
    .topbar-inner {
      display: flex; align-items: center; justify-content: space-between;
      gap: 12px; padding: 14px 18px; flex-wrap: wrap;
    }
    .brand { display: flex; align-items: center; gap: 10px; }
    .logo {
      width: 38px; height: 38px; border-radius: 11px;
      background: linear-gradient(135deg, #4f46e5, #0284c7);
      color: #fff; display: grid; place-items: center; font-weight: 800;
    }
    .brand h1 { margin: 0; font-size: 17px; }
    .brand small { color: var(--muted); font-size: 12px; display: block; }
    .controls { display: flex; gap: 8px; align-items: center; }
    select, button.icon-btn {
      background: var(--subtle); color: var(--text);
      border: 1px solid var(--border); border-radius: 10px;
      padding: 8px 12px; font-size: 13px; cursor: pointer;
    }
    main { padding: 22px 0 48px; }
    .ai-card {
      background: linear-gradient(135deg, color-mix(in srgb, var(--accent) 12%, var(--surface)), var(--surface));
      border: 1px solid color-mix(in srgb, var(--accent) 35%, var(--border));
      border-radius: var(--radius);
      padding: 20px 22px;
      margin-bottom: 20px;
    }
    .ai-header {
      display: flex; align-items: center; justify-content: space-between;
      gap: 10px; margin-bottom: 10px; flex-wrap: wrap;
    }
    .ai-title { font-size: 16px; font-weight: 700; display: flex; align-items: center; gap: 8px; margin: 0; }
    .ai-model { font-size: 11px; padding: 2px 8px; border-radius: 999px; background: var(--accent-soft); color: var(--accent); }
    .ai-body { white-space: pre-wrap; font-size: 14px; color: var(--text-2); }
    .kpi-grid {
      display: grid; grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: 12px; margin-bottom: 20px;
    }
    .kpi {
      background: var(--surface); border: 1px solid var(--border);
      border-radius: var(--radius); padding: 14px 16px;
    }
    .kpi-label { font-size: 12px; color: var(--muted); font-weight: 600; }
    .kpi-val { font-size: 24px; font-weight: 800; margin-top: 4px; }
    .toolbar {
      display: flex; gap: 10px; flex-wrap: wrap; align-items: center;
      margin-bottom: 16px;
    }
    .search {
      flex: 1; min-width: 220px;
      background: var(--surface); border: 1px solid var(--border);
      border-radius: 10px; padding: 9px 12px; color: var(--text); font-size: 14px;
    }
    .pills { display: flex; gap: 8px; flex-wrap: wrap; }
    .pill {
      border: 1px solid var(--border); background: var(--surface); color: var(--text-2);
      border-radius: 999px; padding: 6px 12px; font-size: 12px; font-weight: 600; cursor: pointer;
    }
    .pill.active { background: var(--accent); color: #fff; border-color: var(--accent); }
    .tabs { display: flex; gap: 8px; border-bottom: 1px solid var(--border); margin-bottom: 16px; }
    .tab {
      border: none; background: transparent; color: var(--muted);
      padding: 10px 14px; font-size: 14px; font-weight: 600;
      border-bottom: 2px solid transparent; cursor: pointer;
    }
    .tab.active { color: var(--accent); border-bottom-color: var(--accent); }
    .grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 14px; }
    .card {
      background: var(--surface); border: 1px solid var(--border);
      border-radius: var(--radius); padding: 16px 18px;
    }
    .card-head {
      display: flex; justify-content: space-between; align-items: center;
      padding-bottom: 10px; margin-bottom: 10px; border-bottom: 1px solid var(--border);
    }
    .card-head h3 { margin: 0; font-size: 15px; }
    .list { display: flex; flex-direction: column; gap: 9px; }
    .item {
      padding: 10px 12px; border-radius: 10px; background: var(--subtle);
      border: 1px solid transparent;
    }
    .item:hover { border-color: color-mix(in srgb, var(--accent) 45%, transparent); }
    .item-title { font-size: 14px; font-weight: 600; margin-bottom: 5px; }
    .item-title a:hover { color: var(--accent); text-decoration: underline; }
    .meta { display: flex; gap: 6px; flex-wrap: wrap; font-size: 11px; color: var(--muted); align-items: center; }
    .badge { padding: 1px 7px; border-radius: 6px; font-weight: 600; font-size: 11px; }
    .b-hk { background: var(--hk-soft); color: var(--hk); }
    .b-global { background: var(--global-soft); color: var(--global); }
    .b-cn { background: var(--cn-soft); color: var(--cn); }
    .b-new { background: var(--ok-soft); color: var(--ok); }
    .b-grp { background: var(--accent-soft); color: var(--accent); }
    .b-risk-high { background: rgba(220,38,38,.14); color: #dc2626; }
    .b-risk-mid { background: rgba(217,119,6,.16); color: #d97706; }
    .b-verified { background: var(--ok-soft); color: var(--ok); }
    .b-incident { background: rgba(190,18,60,.14); color: #be123c; }
    [data-theme="dark"] .b-risk-high { color: #f87171; }
    [data-theme="dark"] .b-risk-mid { color: #fbbf24; }
    [data-theme="dark"] .b-incident { color: #fda4af; }
    .risk-reasons { margin-top: 5px; font-size: 11px; color: var(--muted); }
    .empty {
      text-align: center; padding: 40px 18px; color: var(--muted);
      background: var(--surface); border: 1px dashed var(--border); border-radius: var(--radius);
    }
    @media (max-width: 820px) {
      .kpi-grid { grid-template-columns: repeat(2, 1fr); }
      .grid { grid-template-columns: 1fr; }
    }
  </style>
</head>
<body>
  <header class="topbar">
    <div class="wrap topbar-inner">
      <div class="brand">
        <div class="logo">TR</div>
        <div>
          <h1>TrendRadar Edge · AI 情報看板</h1>
          <small id="statusLine">正在讀取 Cloudflare KV 最新數據…</small>
        </div>
      </div>
      <div class="controls">
        <select id="dateSelect" aria-label="選擇日期"></select>
        <button id="themeBtn" class="icon-btn" type="button" title="切換主題">🌙</button>
      </div>
    </div>
  </header>

  <main class="wrap">
    <section id="aiCard" class="ai-card" style="display:none">
      <div class="ai-header">
        <h2 class="ai-title">🤖 AI 每日重點精華</h2>
        <span id="aiModel" class="ai-model"></span>
      </div>
      <div id="aiBody" class="ai-body"></div>
    </section>

    <section class="kpi-grid">
      <div class="kpi"><div class="kpi-label">關注命中</div><div class="kpi-val" id="kMatched">-</div></div>
      <div class="kpi"><div class="kpi-label">🚨 意外／災難／事故</div><div class="kpi-val" id="kIncident">-</div></div>
      <div class="kpi"><div class="kpi-label">🟢 多源交叉驗證</div><div class="kpi-val" id="kVerified">-</div></div>
      <div class="kpi"><div class="kpi-label">⚠️ 疑似廣告／帶風向</div><div class="kpi-val" id="kFlagged">-</div></div>
    </section>

    <div class="tabs">
      <button class="tab active" data-tab="groups">🎯 關注主題精選</button>
      <button class="tab" data-tab="incidents">🚨 意外／災難／事故</button>
      <button class="tab" data-tab="all">🌐 全部來源瀏覽</button>
      <button class="tab" data-tab="flagged">⚠️ 疑似廣告／風向審計</button>
    </div>

    <div class="toolbar">
      <input id="searchInput" class="search" type="search" placeholder="搜尋新聞標題、來源或主題…" />
      <div class="pills" id="catPills">
        <button class="pill active" data-cat="all">全部來源</button>
        <button class="pill" data-cat="hk">🇭🇰 香港新聞</button>
        <button class="pill" data-cat="global">🌍 海外英文</button>
        <button class="pill" data-cat="cn">🔥 內地熱榜</button>
      </div>
      <button class="pill" id="cleanModeBtn" type="button" title="過濾疑似買榜、軟文廣告與帶風向內容">🧹 過濾疑似廣告/水軍</button>
      <button class="pill" id="hideIncidentsBtn" type="button" title="喺科技/財經主看板隱藏意外與傷亡新聞（仍可於🚨分頁檢視）">🙈 隔離意外/事故</button>
    </div>

    <section id="contentArea"></section>
  </main>

  <script>
    const state = { manifest: null, day: null, tab: "groups", cat: "all", q: "", hideFlagged: false, hideIncidents: false };
    const $ = (id) => document.getElementById(id);

    function esc(s) {
      return String(s ?? "").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");
    }
    function catBadge(c) {
      if (c === "hk") return '<span class="badge b-hk">🇭🇰 香港</span>';
      if (c === "global") return '<span class="badge b-global">🌍 海外</span>';
      return '<span class="badge b-cn">🔥 熱榜</span>';
    }
    function authBadge(a) {
      if (!a) return "";
      if (a.level === "high_risk") return '<span class="badge b-risk-high">🔴 疑似買榜/廣告 (' + a.score + '分)</span>';
      if (a.level === "caution") return '<span class="badge b-risk-mid">🟡 疑似帶風向 (' + a.score + '分)</span>';
      if (a.level === "verified") return '<span class="badge b-verified">🟢 ' + esc(a.label) + '</span>';
      return "";
    }
    function incidentBadges(item) {
      if (!item.isIncident) return "";
      const subs = (item.incidentSubtypes && item.incidentSubtypes.length) ? item.incidentSubtypes : ["意外/事故"];
      return subs.map((s) => '<span class="badge b-incident">🚨 ' + esc(s) + '</span>').join("");
    }
    function renderItem(item, showGroup = false) {
      const link = item.url ? '<a href="' + esc(item.url) + '" target="_blank" rel="noopener noreferrer">' + esc(item.title) + '</a>' : esc(item.title);
      const grp = showGroup && item.matchedGroups && item.matchedGroups[0]
        ? '<span class="badge b-grp">' + esc(item.matchedGroups[0]) + '</span>' : "";
      const nw = item.isNewInBatch ? '<span class="badge b-new">NEW</span>' : "";
      const auth = authBadge(item.authenticity);
      const inc = incidentBadges(item);
      const reasons = item.authenticity && item.authenticity.reasons && item.authenticity.reasons.length
        ? '<div class="risk-reasons">觸發信號：' + esc(item.authenticity.reasons.join(" · ")) + '</div>' : "";
      return '<div class="item"><div class="item-title">' + link + '</div><div class="meta">'
        + catBadge(item.category)
        + inc
        + auth
        + '<span>' + esc(item.platformName) + '</span>'
        + '<span>#' + item.bestRank + '</span>'
        + nw + grp
        + '<span>權重 ' + item.weight + '</span>'
        + '</div>' + reasons + '</div>';
    }
    function matchesFilter(item) {
      if (state.cat !== "all" && item.category !== state.cat) return false;
      if (state.hideFlagged && state.tab !== "flagged") {
        const lvl = item.authenticity && item.authenticity.level;
        if (lvl === "high_risk" || lvl === "caution") return false;
      }
      if (state.hideIncidents && state.tab !== "incidents" && item.isIncident) {
        return false;
      }
      if (state.q) {
        const q = state.q.toLowerCase();
        const hay = (item.title + " " + item.platformName + " " + (item.matchedGroups || []).join(" ") + " " + (item.incidentSubtypes || []).join(" ")).toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    }
    function renderContent() {
      const area = $("contentArea");
      if (!state.day) {
        area.innerHTML = '<div class="empty">尚未有爬取記錄。部署後請觸發 <code>POST /api/trigger</code> 或等待 Cron 排程執行。</div>';
        return;
      }
      if (state.tab === "incidents") {
        const list = (state.day.incidentNews || (state.day.allNews || []).filter((i) => i.isIncident)).filter(matchesFilter);
        if (!list.length) {
          area.innerHTML = '<div class="empty">當日未偵測到意外、災難或人身事故相關快訊。</div>';
          return;
        }
        const bySubtype = new Map();
        for (const item of list) {
          const key = (item.incidentSubtypes && item.incidentSubtypes[0]) || "其他意外／事故";
          if (!bySubtype.has(key)) bySubtype.set(key, []);
          bySubtype.get(key).push(item);
        }
        const cards = Array.from(bySubtype.entries()).map(([sub, items]) =>
          '<article class="card"><div class="card-head"><h3>🚨 ' + esc(sub) + '</h3><span class="badge b-incident">' + items.length + ' 條</span></div>'
          + '<div class="list">' + items.map((i) => renderItem(i, false)).join("") + '</div></article>'
        );
        area.innerHTML = '<div class="grid">' + cards.join("") + '</div>';
        return;
      }
      if (state.tab === "flagged") {
        const items = (state.day.allNews || [])
          .filter((i) => i.authenticity && (i.authenticity.level === "high_risk" || i.authenticity.level === "caution"))
          .filter(matchesFilter)
          .sort((a, b) => (b.authenticity?.score || 0) - (a.authenticity?.score || 0));
        area.innerHTML = items.length
          ? '<div class="list">' + items.map((i) => renderItem(i, true)).join("") + '</div>'
          : '<div class="empty">🎉 當日未偵測到明顯疑似買榜、軟文廣告或情緒帶風向內容。</div>';
        return;
      }
      if (state.tab === "groups") {
        const cards = (state.day.wordGroups || []).map((g) => {
          const items = g.items.filter(matchesFilter);
          if (!items.length) return "";
          return '<article class="card"><div class="card-head"><h3>' + esc(g.key) + '</h3><span class="badge b-grp">' + items.length + ' 條</span></div>'
            + '<div class="list">' + items.slice(0, 12).map((i) => renderItem(i, false)).join("") + '</div></article>';
        }).filter(Boolean);
        area.innerHTML = cards.length ? '<div class="grid">' + cards.join("") + '</div>' : '<div class="empty">此篩選條件下未有命中關注詞的新聞。</div>';
      } else {
        const items = (state.day.allNews || []).filter(matchesFilter).slice(0, 80);
        area.innerHTML = items.length ? '<div class="list">' + items.map((i) => renderItem(i, true)).join("") + '</div>' : '<div class="empty">沒有符合搜尋條件的新聞。</div>';
      }
    }
    async function loadDay(dateStr) {
      const r = await fetch("/api/day?date=" + encodeURIComponent(dateStr));
      if (!r.ok) { state.day = null; renderContent(); return; }
      state.day = await r.json();
      const s = state.day.summary || {};
      const c = s.categoryCounts || {};
      $("kMatched").textContent = s.matchedNews ?? 0;
      $("kIncident").textContent = s.incidentNews ?? 0;
      $("kVerified").textContent = s.verifiedNews ?? 0;
      $("kFlagged").textContent = s.flaggedNews ?? 0;
      $("statusLine").textContent = "最後更新：" + state.day.date + " " + (state.day.latestTimeLabel || "") + " (HKT) · 🇭🇰 " + (c.hk ?? 0) + " / 🌍 " + (c.global ?? 0) + " / 🔥 " + (c.cn ?? 0);

      if (state.day.aiDigest && state.day.aiDigest.text) {
        $("aiCard").style.display = "block";
        $("aiModel").textContent = state.day.aiDigest.model || state.day.aiDigest.provider;
        $("aiBody").textContent = state.day.aiDigest.text;
      } else {
        $("aiCard").style.display = "none";
      }
      renderContent();
    }
    async function init() {
      const saved = localStorage.getItem("tr_edge_theme") || (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
      document.documentElement.setAttribute("data-theme", saved);
      $("themeBtn").textContent = saved === "dark" ? "☀️" : "🌙";
      $("themeBtn").onclick = () => {
        const next = document.documentElement.getAttribute("data-theme") === "dark" ? "light" : "dark";
        localStorage.setItem("tr_edge_theme", next);
        document.documentElement.setAttribute("data-theme", next);
        $("themeBtn").textContent = next === "dark" ? "☀️" : "🌙";
      };
      document.querySelectorAll(".tab").forEach((b) => b.onclick = () => {
        state.tab = b.dataset.tab;
        document.querySelectorAll(".tab").forEach((x) => x.classList.toggle("active", x === b));
        renderContent();
      });
      document.querySelectorAll("#catPills .pill").forEach((b) => b.onclick = () => {
        state.cat = b.dataset.cat;
        document.querySelectorAll("#catPills .pill").forEach((x) => x.classList.toggle("active", x === b));
        renderContent();
      });
      $("cleanModeBtn").onclick = () => {
        state.hideFlagged = !state.hideFlagged;
        $("cleanModeBtn").classList.toggle("active", state.hideFlagged);
        renderContent();
      };
      $("hideIncidentsBtn").onclick = () => {
        state.hideIncidents = !state.hideIncidents;
        $("hideIncidentsBtn").classList.toggle("active", state.hideIncidents);
        renderContent();
      };
      $("searchInput").oninput = (e) => { state.q = e.target.value.trim(); renderContent(); };
      $("dateSelect").onchange = (e) => loadDay(e.target.value);

      const res = await fetch("/api/manifest");
      state.manifest = await res.json();
      const dates = state.manifest.dates || [];
      if (!dates.length) {
        $("statusLine").textContent = "等待首次排程執行";
        renderContent();
        return;
      }
      $("dateSelect").innerHTML = dates.map((d) => '<option value="' + esc(d.date) + '">' + esc(d.date) + '（命中 ' + d.matchedNews + ' / 總 ' + d.totalNews + '）</option>').join("");
      await loadDay(dates[0].date);
    }
    init();
  </script>
</body>
</html>`;
}
