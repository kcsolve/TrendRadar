/**
 * Phase 2 內建網頁看板（直接由 Cloudflare Worker 輸出，零額外靜態託管步驟）
 * V2.1 全面升級：
 * - 結構化 AI 摘要卡片（分區視覺排版、⚠️ 專屬警示框、一鍵複製、展開／收合）
 * - 手機版順滑橫向滑動 Tabs ＋ 各分頁實時條數徽章（🚨 意外事故預設排最尾）
 * - 4 張可點擊 KPI 快捷入口
 * - 全量分頁展開、排序選單、單一媒體篩選、RSS 2行內文預覽、已讀記憶
 * - 頂部「🔄 立即更新」手動刷新按鈕 ＋ 頁尾 15 個來源健康監控列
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
      --warn-bg: rgba(217,119,6,.08);
      --warn-border: rgba(217,119,6,.3);
      --shadow: 0 1px 3px rgba(15,23,42,.05), 0 4px 14px rgba(15,23,42,.04);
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
      --warn-bg: rgba(251,191,36,.09);
      --warn-border: rgba(251,191,36,.28);
      --shadow: 0 2px 12px rgba(0,0,0,.35);
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      background: var(--bg);
      color: var(--text);
      font-family: -apple-system, BlinkMacSystemFont, "PingFang HK", "Noto Sans TC", system-ui, sans-serif;
      line-height: 1.6;
      -webkit-font-smoothing: antialiased;
    }
    a { color: inherit; text-decoration: none; }
    .topbar {
      position: sticky; top: 0; z-index: 30;
      background: color-mix(in srgb, var(--surface) 88%, transparent);
      backdrop-filter: blur(12px);
      border-bottom: 1px solid var(--border);
    }
    .wrap { max-width: 1100px; margin: 0 auto; padding: 0 18px; }
    .topbar-inner {
      display: flex; align-items: center; justify-content: space-between;
      gap: 12px; padding: 13px 18px; flex-wrap: wrap;
    }
    .brand { display: flex; align-items: center; gap: 10px; }
    .logo {
      width: 38px; height: 38px; border-radius: 11px;
      background: linear-gradient(135deg, #4f46e5, #0284c7);
      color: #fff; display: grid; place-items: center; font-weight: 800; flex-shrink: 0;
    }
    .brand h1 { margin: 0; font-size: 17px; }
    .brand small { color: var(--muted); font-size: 12px; display: block; }
    .controls { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
    select, button.ctrl-btn {
      background: var(--subtle); color: var(--text);
      border: 1px solid var(--border); border-radius: 10px;
      padding: 7px 12px; font-size: 13px; cursor: pointer; font-weight: 500;
      transition: border-color .15s ease, transform .15s ease;
    }
    select:hover, button.ctrl-btn:hover { border-color: var(--accent); }
    button.ctrl-btn:disabled { opacity: .6; cursor: wait; }
    main { padding: 20px 0 36px; }

    /* Structured AI Hero Card */
    .ai-card {
      background: linear-gradient(135deg, color-mix(in srgb, var(--accent) 10%, var(--surface)), var(--surface));
      border: 1px solid color-mix(in srgb, var(--accent) 32%, var(--border));
      border-radius: var(--radius);
      padding: 18px 20px;
      margin-bottom: 18px;
      box-shadow: var(--shadow);
    }
    .ai-header {
      display: flex; align-items: center; justify-content: space-between;
      gap: 10px; flex-wrap: wrap;
    }
    .ai-title-wrap { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
    .ai-title { font-size: 16px; font-weight: 700; margin: 0; }
    .ai-model {
      font-size: 11px; padding: 2px 8px; border-radius: 999px;
      background: var(--accent-soft); color: var(--accent); font-weight: 600;
    }
    .ai-actions { display: flex; gap: 6px; align-items: center; }
    .mini-btn {
      border: 1px solid var(--border); background: var(--surface); color: var(--text-2);
      border-radius: 8px; padding: 5px 10px; font-size: 12px; font-weight: 600; cursor: pointer;
    }
    .mini-btn:hover { border-color: var(--accent); color: var(--accent); }
    .ai-body { margin-top: 14px; display: flex; flex-direction: column; gap: 14px; }
    .ai-body.collapsed { display: none; }
    .ai-sec-title {
      font-size: 13px; font-weight: 700; color: var(--accent);
      margin: 0 0 8px; letter-spacing: .01em;
    }
    .ai-bullets {
      list-style: none; margin: 0; padding: 0;
      display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px 14px;
    }
    .ai-bullets li {
      font-size: 13.5px; color: var(--text); padding: 8px 11px;
      border-radius: 10px; background: color-mix(in srgb, var(--surface) 78%, transparent);
      border: 1px solid var(--border); line-height: 1.5;
    }
    .ai-callout-warn {
      background: var(--warn-bg); border: 1px solid var(--warn-border);
      border-radius: 10px; padding: 11px 14px; font-size: 13px; color: var(--text);
    }
    .ai-callout-warn .ai-sec-title { color: var(--cn); margin-bottom: 6px; }
    .ai-callout-watch {
      background: var(--subtle); border-radius: 10px; padding: 10px 14px;
      font-size: 13px; color: var(--text-2);
    }
    .ai-callout-watch .ai-sec-title { color: var(--text); margin-bottom: 4px; }

    /* Clickable KPI Cards */
    .kpi-grid {
      display: grid; grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: 12px; margin-bottom: 18px;
    }
    .kpi {
      background: var(--surface); border: 1px solid var(--border);
      border-radius: var(--radius); padding: 14px 16px;
      cursor: pointer; text-align: left; width: 100%; color: inherit;
      box-shadow: var(--shadow);
      transition: transform .15s ease, border-color .15s ease;
    }
    .kpi:hover { border-color: var(--accent); transform: translateY(-2px); }
    .kpi-label { font-size: 12px; color: var(--muted); font-weight: 600; }
    .kpi-val { font-size: 24px; font-weight: 800; margin-top: 4px; }
    .kpi-hint { font-size: 11px; color: var(--muted); margin-top: 2px; }

    /* Mobile-safe Tabs */
    .tabs {
      display: flex; gap: 6px; border-bottom: 1px solid var(--border);
      margin-bottom: 14px; overflow-x: auto; -webkit-overflow-scrolling: touch;
      scrollbar-width: none;
    }
    .tabs::-webkit-scrollbar { display: none; }
    .tab {
      border: none; background: transparent; color: var(--muted);
      padding: 10px 13px; font-size: 14px; font-weight: 600;
      border-bottom: 2px solid transparent; cursor: pointer;
      white-space: nowrap; flex-shrink: 0;
      display: inline-flex; align-items: center; gap: 6px;
    }
    .tab:hover { color: var(--text); }
    .tab.active { color: var(--accent); border-bottom-color: var(--accent); }
    .tab-cnt {
      font-size: 11px; padding: 1px 7px; border-radius: 999px;
      background: var(--subtle); color: var(--muted);
    }
    .tab.active .tab-cnt { background: var(--accent-soft); color: var(--accent); }

    /* Toolbar */
    .toolbar {
      display: flex; flex-direction: column; gap: 10px;
      margin-bottom: 16px;
    }
    .toolbar-row {
      display: flex; gap: 8px; flex-wrap: wrap; align-items: center;
    }
    .search {
      flex: 1; min-width: 200px;
      background: var(--surface); border: 1px solid var(--border);
      border-radius: 10px; padding: 8px 12px; color: var(--text); font-size: 14px;
    }
    .pills { display: flex; gap: 7px; flex-wrap: wrap; align-items: center; }
    .pill {
      border: 1px solid var(--border); background: var(--surface); color: var(--text-2);
      border-radius: 999px; padding: 5px 12px; font-size: 12px; font-weight: 600; cursor: pointer;
      white-space: nowrap;
    }
    .pill:hover { border-color: var(--accent); color: var(--accent); }
    .pill.active { background: var(--accent); color: #fff; border-color: var(--accent); }
    .result-bar { font-size: 12px; color: var(--muted); margin-bottom: 10px; display: flex; justify-content: space-between; align-items: center; }

    /* Cards & Items */
    .grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 14px; }
    .card {
      background: var(--surface); border: 1px solid var(--border);
      border-radius: var(--radius); padding: 16px 18px;
      box-shadow: var(--shadow);
    }
    .card-head {
      display: flex; justify-content: space-between; align-items: center;
      padding-bottom: 10px; margin-bottom: 10px; border-bottom: 1px solid var(--border);
    }
    .card-head h3 { margin: 0; font-size: 15px; }
    .list { display: flex; flex-direction: column; gap: 9px; }
    .item {
      padding: 10px 12px; border-radius: 10px; background: var(--subtle);
      border: 1px solid transparent; transition: border-color .15s ease, opacity .15s ease;
    }
    .item:hover { border-color: color-mix(in srgb, var(--accent) 45%, transparent); }
    .item.is-read { opacity: .66; }
    .item-title { font-size: 14px; font-weight: 600; margin-bottom: 4px; line-height: 1.45; }
    .item-title a:hover { color: var(--accent); text-decoration: underline; }
    .item-summary {
      font-size: 12px; color: var(--text-2); margin: 3px 0 6px;
      display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden;
    }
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
    .expand-btn {
      margin-top: 10px; width: 100%; padding: 8px 12px; border-radius: 9px;
      border: 1px dashed var(--border); background: transparent; color: var(--accent);
      font-size: 12px; font-weight: 600; cursor: pointer;
    }
    .expand-btn:hover { background: var(--accent-soft); border-style: solid; }
    .load-more-wrap { text-align: center; margin-top: 16px; }
    .empty {
      text-align: center; padding: 40px 18px; color: var(--muted);
      background: var(--surface); border: 1px dashed var(--border); border-radius: var(--radius);
    }

    /* Footer Source Health */
    footer.health-footer {
      border-top: 1px solid var(--border);
      padding: 18px 0 36px;
      margin-top: 16px;
    }
    .health-title {
      font-size: 12px; font-weight: 700; color: var(--muted);
      margin-bottom: 10px; display: flex; justify-content: space-between; flex-wrap: wrap; gap: 8px;
    }
    .source-chips { display: flex; flex-wrap: wrap; gap: 6px; }
    .src-chip {
      font-size: 11px; padding: 3px 9px; border-radius: 999px;
      background: var(--surface); border: 1px solid var(--border); color: var(--text-2);
      display: inline-flex; align-items: center; gap: 5px; cursor: pointer;
    }
    .src-chip:hover { border-color: var(--accent); color: var(--accent); }
    .dot { width: 7px; height: 7px; border-radius: 50%; display: inline-block; }
    .dot-ok { background: var(--ok); }
    .dot-fail { background: #dc2626; }

    /* Toast */
    .toast {
      position: fixed; bottom: 20px; right: 20px; z-index: 50;
      background: var(--text); color: var(--bg);
      padding: 10px 16px; border-radius: 10px; font-size: 13px; font-weight: 600;
      box-shadow: 0 8px 24px rgba(0,0,0,.22); opacity: 0; pointer-events: none;
      transition: opacity .2s ease;
    }
    .toast.show { opacity: 1; }

    @media (max-width: 820px) {
      .kpi-grid { grid-template-columns: repeat(2, 1fr); }
      .grid, .ai-bullets { grid-template-columns: 1fr; }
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
        <button id="refreshBtn" class="ctrl-btn" type="button" title="手動觸發一次即時抓取與 AI 摘要">🔄 更新</button>
        <button id="themeBtn" class="ctrl-btn" type="button" title="切換主題">🌙</button>
      </div>
    </div>
  </header>

  <main class="wrap">
    <section id="aiCard" class="ai-card" style="display:none">
      <div class="ai-header">
        <div class="ai-title-wrap">
          <h2 class="ai-title">🤖 AI 每日全網熱點精華與風向審計</h2>
          <span id="aiModel" class="ai-model"></span>
        </div>
        <div class="ai-actions">
          <button id="copyAiBtn" class="mini-btn" type="button">📋 複製摘要</button>
          <button id="toggleAiBtn" class="mini-btn" type="button">收合</button>
        </div>
      </div>
      <div id="aiBody" class="ai-body"></div>
    </section>

    <section class="kpi-grid">
      <button class="kpi" type="button" id="kpiMatchedBtn">
        <div class="kpi-label">關注命中</div>
        <div class="kpi-val" id="kMatched">-</div>
        <div class="kpi-hint">點擊查看關注主題</div>
      </button>
      <button class="kpi" type="button" id="kpiVerifiedBtn">
        <div class="kpi-label">🟢 多源交叉驗證</div>
        <div class="kpi-val" id="kVerified">-</div>
        <div class="kpi-hint">點擊篩選高可信新聞</div>
      </button>
      <button class="kpi" type="button" id="kpiFlaggedBtn">
        <div class="kpi-label">⚠️ 疑似廣告／帶風向</div>
        <div class="kpi-val" id="kFlagged">-</div>
        <div class="kpi-hint">點擊查看風險審計</div>
      </button>
      <button class="kpi" type="button" id="kpiIncidentBtn">
        <div class="kpi-label">🚨 意外／災難／事故</div>
        <div class="kpi-val" id="kIncident">-</div>
        <div class="kpi-hint">點擊查看獨立分類</div>
      </button>
    </section>

    <div class="tabs" role="tablist">
      <button class="tab active" data-tab="groups">🎯 關注主題精選 <span class="tab-cnt" id="tcGroups">0</span></button>
      <button class="tab" data-tab="all">🌐 全部來源瀏覽 <span class="tab-cnt" id="tcAll">0</span></button>
      <button class="tab" data-tab="flagged">⚠️ 疑似廣告／風向審計 <span class="tab-cnt" id="tcFlagged">0</span></button>
      <button class="tab" data-tab="incidents">🚨 意外／災難／事故 <span class="tab-cnt" id="tcIncidents">0</span></button>
    </div>

    <div class="toolbar">
      <div class="toolbar-row">
        <input id="searchInput" class="search" type="search" placeholder="搜尋新聞標題、摘要、來源或主題…" />
        <select id="sourceSelect" aria-label="篩選單一媒體">
          <option value="ALL">全部媒體來源</option>
        </select>
        <select id="sortSelect" aria-label="排序方式">
          <option value="weight">按綜合熱度權重</option>
          <option value="rank">按最高排名</option>
          <option value="verified">多源交叉驗證優先</option>
        </select>
      </div>
      <div class="toolbar-row pills" id="catPills">
        <button class="pill active" data-cat="all">全部地區</button>
        <button class="pill" data-cat="hk">🇭🇰 香港新聞</button>
        <button class="pill" data-cat="global">🌍 海外英文</button>
        <button class="pill" data-cat="cn">🔥 內地熱榜</button>
        <button class="pill" id="onlyVerifiedBtn" type="button">🟢 僅看多源驗證</button>
        <button class="pill" id="cleanModeBtn" type="button" title="過濾疑似買榜、軟文廣告與帶風向內容">🧹 過濾疑似廣告/水軍</button>
        <button class="pill" id="hideIncidentsBtn" type="button" title="主看板隱藏意外與傷亡新聞（仍可於🚨分頁檢視）">🙈 隔離意外/事故</button>
      </div>
    </div>

    <div id="resultBar" class="result-bar"></div>
    <section id="contentArea"></section>
  </main>

  <footer class="health-footer">
    <div class="wrap">
      <div class="health-title">
        <span>📡 來源健康監控（點擊可篩選單一媒體）</span>
        <span id="healthSummary"></span>
      </div>
      <div id="sourceChips" class="source-chips"></div>
    </div>
  </footer>

  <div id="toast" class="toast" role="status"></div>

  <script>
    const PAGE_SIZE = 40;
    const GROUP_PREVIEW_SIZE = 8;

    const state = {
      manifest: null,
      day: null,
      tab: "groups",
      cat: "all",
      sourceId: "ALL",
      sortBy: "weight",
      q: "",
      onlyVerified: false,
      hideFlagged: false,
      hideIncidents: false,
      allVisible: PAGE_SIZE,
      expandedGroups: new Set(),
      readSet: new Set(JSON.parse(localStorage.getItem("tr_edge_read") || "[]")),
      aiCollapsed: localStorage.getItem("tr_edge_ai_collapsed") === "true",
    };
    const $ = (id) => document.getElementById(id);

    function showToast(msg) {
      const t = $("toast");
      t.textContent = msg;
      t.classList.add("show");
      clearTimeout(t._timer);
      t._timer = setTimeout(() => t.classList.remove("show"), 2600);
    }

    function esc(s) {
      return String(s ?? "").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");
    }
    function markRead(fp) {
      if (!fp) return;
      state.readSet.add(fp);
      const arr = Array.from(state.readSet).slice(-500);
      localStorage.setItem("tr_edge_read", JSON.stringify(arr));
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

    function renderStructuredAiDigest(rawText) {
      const text = String(rawText || "").trim();
      if (!text) return "";
      const sections = [];
      let current = { title: "", lines: [] };
      for (const rawLine of text.split("\\n")) {
        const line = rawLine.trim();
        if (!line) continue;
        if (/^【[^】]+】$/.test(line)) {
          if (current.title || current.lines.length) sections.push(current);
          current = { title: line, lines: [] };
        } else {
          current.lines.push(line);
        }
      }
      if (current.title || current.lines.length) sections.push(current);

      return sections.map((sec) => {
        const isWarn = sec.title.includes("⚠️") || sec.title.includes("排查");
        const isWatch = sec.title.includes("值得留意");
        const bullets = sec.lines.filter((l) => l.startsWith("•") || l.startsWith("- "));
        const plains = sec.lines.filter((l) => !l.startsWith("•") && !l.startsWith("- "));

        if (isWarn) {
          const inner = sec.lines.map((l) => '<div>' + esc(l) + '</div>').join("");
          return '<div class="ai-callout-warn"><div class="ai-sec-title">' + esc(sec.title) + '</div>' + inner + '</div>';
        }
        if (isWatch) {
          const inner = sec.lines.map((l) => '<div>' + esc(l) + '</div>').join("");
          return '<div class="ai-callout-watch"><div class="ai-sec-title">' + esc(sec.title) + '</div>' + inner + '</div>';
        }
        let html = '<div>';
        if (sec.title) html += '<div class="ai-sec-title">' + esc(sec.title) + '</div>';
        if (plains.length) {
          html += plains.map((p) => '<p style="margin:0 0 8px;font-size:13.5px;color:var(--text-2)">' + esc(p) + '</p>').join("");
        }
        if (bullets.length) {
          html += '<ul class="ai-bullets">' + bullets.map((b) => '<li>' + esc(b.replace(/^[•-]\\s*/, "")) + '</li>').join("") + '</ul>';
        }
        html += '</div>';
        return html;
      }).join("");
    }

    function renderItem(item, showGroup = false) {
      const readCls = state.readSet.has(item.fp) ? " is-read" : "";
      const link = item.url
        ? '<a href="' + esc(item.url) + '" target="_blank" rel="noopener noreferrer" data-fp="' + esc(item.fp) + '">' + esc(item.title) + '</a>'
        : esc(item.title);
      const summaryHtml = item.summary && item.summary.length > 15 && !item.summary.startsWith("Article URL:")
        ? '<div class="item-summary">' + esc(item.summary) + '</div>' : "";
      const grp = showGroup && item.matchedGroups && item.matchedGroups[0]
        ? '<span class="badge b-grp">' + esc(item.matchedGroups[0]) + '</span>' : "";
      const nw = item.isNewInBatch ? '<span class="badge b-new">NEW</span>' : "";
      const auth = authBadge(item.authenticity);
      const inc = incidentBadges(item);
      const reasons = item.authenticity && item.authenticity.reasons && item.authenticity.reasons.length
        ? '<div class="risk-reasons">觸發信號：' + esc(item.authenticity.reasons.join(" · ")) + '</div>' : "";
      return '<div class="item' + readCls + '" data-item-fp="' + esc(item.fp) + '"><div class="item-title">' + link + '</div>'
        + summaryHtml
        + '<div class="meta">'
        + catBadge(item.category)
        + inc
        + auth
        + '<span>' + esc(item.platformName) + '</span>'
        + '<span>#' + item.bestRank + '</span>'
        + nw + grp
        + '<span>權重 ' + item.weight + '</span>'
        + '</div>' + reasons + '</div>';
    }

    function sortItems(items) {
      const arr = items.slice();
      arr.sort((a, b) => {
        // Keep incidents at bottom on non-incident tabs
        if (state.tab !== "incidents") {
          const incDiff = (a.isIncident ? 1 : 0) - (b.isIncident ? 1 : 0);
          if (incDiff !== 0) return incDiff;
        }
        if (state.sortBy === "rank") {
          return (a.bestRank || 99) - (b.bestRank || 99) || (b.weight || 0) - (a.weight || 0);
        }
        if (state.sortBy === "verified") {
          const av = a.authenticity?.crossSourceCount || 1;
          const bv = b.authenticity?.crossSourceCount || 1;
          if (bv !== av) return bv - av;
        }
        return (b.weight || 0) - (a.weight || 0) || (a.bestRank || 99) - (b.bestRank || 99);
      });
      return arr;
    }

    function matchesFilter(item) {
      if (state.cat !== "all" && item.category !== state.cat) return false;
      if (state.sourceId !== "ALL" && item.platformId !== state.sourceId) return false;
      if (state.onlyVerified && item.authenticity?.level !== "verified") return false;
      if (state.hideFlagged && state.tab !== "flagged") {
        const lvl = item.authenticity && item.authenticity.level;
        if (lvl === "high_risk" || lvl === "caution") return false;
      }
      if (state.hideIncidents && state.tab !== "incidents" && item.isIncident) {
        return false;
      }
      if (state.q) {
        const q = state.q.toLowerCase();
        const hay = (item.title + " " + (item.summary || "") + " " + item.platformName + " " + (item.matchedGroups || []).join(" ") + " " + (item.incidentSubtypes || []).join(" ")).toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    }

    function switchTab(tab) {
      state.tab = tab;
      document.querySelectorAll(".tab").forEach((x) => x.classList.toggle("active", x.dataset.tab === tab));
      renderContent();
    }

    function renderContent() {
      const area = $("contentArea");
      const bar = $("resultBar");
      if (!state.day) {
        bar.innerHTML = "";
        area.innerHTML = '<div class="empty">尚未有爬取記錄。請按右上角「🔄 更新」或等待每日排程執行。</div>';
        return;
      }

      if (state.tab === "incidents") {
        const list = sortItems((state.day.incidentNews || (state.day.allNews || []).filter((i) => i.isIncident)).filter(matchesFilter));
        bar.innerHTML = '<span>🚨 意外／災難／人身事故：共 ' + list.length + ' 條</span>';
        if (!list.length) {
          area.innerHTML = '<div class="empty">當日未偵測到符合條件的意外、災難或人身事故快訊。</div>';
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
        bar.innerHTML = '<span>⚠️ 疑似軟文／買榜／帶風向審計：共 ' + items.length + ' 條</span>';
        area.innerHTML = items.length
          ? '<div class="list">' + items.map((i) => renderItem(i, true)).join("") + '</div>'
          : '<div class="empty">🎉 當日未偵測到明顯疑似買榜、軟文廣告或情緒帶風向內容。</div>';
        return;
      }

      if (state.tab === "groups") {
        let totalMatchedShown = 0;
        const cards = (state.day.wordGroups || []).map((g) => {
          const items = sortItems(g.items.filter(matchesFilter));
          if (!items.length) return "";
          totalMatchedShown += items.length;
          const expanded = state.expandedGroups.has(g.key);
          const visible = expanded ? items : items.slice(0, GROUP_PREVIEW_SIZE);
          const expandBtn = items.length > GROUP_PREVIEW_SIZE
            ? '<button class="expand-btn" type="button" data-expand-group="' + esc(g.key) + '">'
              + (expanded ? '收合清單' : '展開全部 ' + items.length + ' 條（尚餘 ' + (items.length - GROUP_PREVIEW_SIZE) + ' 條）')
              + '</button>'
            : "";
          return '<article class="card"><div class="card-head"><h3>' + esc(g.key) + '</h3><span class="badge b-grp">' + items.length + ' 條</span></div>'
            + '<div class="list">' + visible.map((i) => renderItem(i, false)).join("") + '</div>'
            + expandBtn + '</article>';
        }).filter(Boolean);

        // 意外／災難／事故預設排到最尾顯示
        const incidents = sortItems((state.day.incidentNews || (state.day.allNews || []).filter((i) => i.isIncident)).filter(matchesFilter));
        if (!state.hideIncidents && incidents.length) {
          const expanded = state.expandedGroups.has("__incidents__");
          const visible = expanded ? incidents : incidents.slice(0, GROUP_PREVIEW_SIZE);
          const expandBtn = incidents.length > GROUP_PREVIEW_SIZE
            ? '<button class="expand-btn" type="button" data-expand-group="__incidents__">'
              + (expanded ? '收合清單' : '展開全部 ' + incidents.length + ' 條') + '</button>'
            : "";
          cards.push(
            '<article class="card" style="grid-column:1 / -1"><div class="card-head"><h3>🚨 意外・災難・人身事故</h3><span class="badge b-incident">' + incidents.length + ' 條</span></div>'
            + '<div class="list">' + visible.map((i) => renderItem(i, false)).join("") + '</div>' + expandBtn + '</article>'
          );
        }

        bar.innerHTML = '<span>🎯 關注主題共命中 ' + totalMatchedShown + ' 條</span>';
        area.innerHTML = cards.length ? '<div class="grid">' + cards.join("") + '</div>' : '<div class="empty">此篩選條件下未有命中關注詞的新聞。</div>';
        return;
      }

      // Tab: all
      const items = sortItems((state.day.allNews || []).filter(matchesFilter));
      bar.innerHTML = '<span>🌐 共篩選出 ' + items.length + ' 條新聞（已顯示 ' + Math.min(state.allVisible, items.length) + ' 條）</span>';
      if (!items.length) {
        area.innerHTML = '<div class="empty">沒有符合篩選條件的新聞。</div>';
        return;
      }
      const slice = items.slice(0, state.allVisible);
      const moreBtn = items.length > state.allVisible
        ? '<div class="load-more-wrap"><button class="ctrl-btn" id="loadMoreBtn" type="button">顯示更多（尚餘 ' + (items.length - state.allVisible) + ' 條）</button></div>'
        : "";
      area.innerHTML = '<div class="list">' + slice.map((i) => renderItem(i, true)).join("") + '</div>' + moreBtn;
      const btn = $("loadMoreBtn");
      if (btn) {
        btn.onclick = () => {
          state.allVisible += PAGE_SIZE;
          renderContent();
        };
      }
    }

    function renderSourceHealth(sourceStats) {
      const stats = sourceStats || [];
      const okCount = stats.filter((s) => s.ok).length;
      $("healthSummary").textContent = okCount + " / " + stats.length + " 個來源正常";

      $("sourceSelect").innerHTML = '<option value="ALL">全部媒體來源（' + stats.length + '）</option>'
        + stats.map((s) => '<option value="' + esc(s.id) + '">' + esc(s.name) + '（' + s.count + '）</option>').join("");
      $("sourceSelect").value = state.sourceId;

      $("sourceChips").innerHTML = stats.map((s) =>
        '<button type="button" class="src-chip" data-src="' + esc(s.id) + '">'
        + '<span class="dot ' + (s.ok ? 'dot-ok' : 'dot-fail') + '"></span>'
        + esc(s.name) + ' <b>' + s.count + '</b></button>'
      ).join("");

      $("sourceChips").querySelectorAll(".src-chip").forEach((chip) => {
        chip.onclick = () => {
          state.sourceId = chip.dataset.src;
          $("sourceSelect").value = state.sourceId;
          state.allVisible = PAGE_SIZE;
          switchTab("all");
          window.scrollTo({ top: 0, behavior: "smooth" });
        };
      });
    }

    async function loadDay(dateStr) {
      const r = await fetch("/api/day?date=" + encodeURIComponent(dateStr));
      if (!r.ok) { state.day = null; renderContent(); return; }
      state.day = await r.json();
      state.allVisible = PAGE_SIZE;
      state.sourceId = "ALL";

      const s = state.day.summary || {};
      const c = s.categoryCounts || {};
      $("kMatched").textContent = s.matchedNews ?? 0;
      $("kVerified").textContent = s.verifiedNews ?? 0;
      $("kFlagged").textContent = s.flaggedNews ?? 0;
      $("kIncident").textContent = s.incidentNews ?? 0;

      $("tcGroups").textContent = s.matchedNews ?? 0;
      $("tcAll").textContent = s.totalNews ?? 0;
      $("tcFlagged").textContent = s.flaggedNews ?? 0;
      $("tcIncidents").textContent = s.incidentNews ?? 0;

      $("statusLine").textContent = "最後更新：" + state.day.date + " " + (state.day.latestTimeLabel || "") + " (HKT) · 🇭🇰 " + (c.hk ?? 0) + " / 🌍 " + (c.global ?? 0) + " / 🔥 " + (c.cn ?? 0);

      if (state.day.aiDigest && state.day.aiDigest.text) {
        $("aiCard").style.display = "block";
        $("aiModel").textContent = (state.day.aiDigest.model || state.day.aiDigest.provider).replace("@cf/meta/", "");
        $("aiBody").innerHTML = renderStructuredAiDigest(state.day.aiDigest.text);
        $("aiBody").classList.toggle("collapsed", state.aiCollapsed);
        $("toggleAiBtn").textContent = state.aiCollapsed ? "展開" : "收合";
      } else {
        $("aiCard").style.display = "none";
      }

      renderSourceHealth(state.day.sourceStats);
      renderContent();
    }

    async function triggerManualRefresh() {
      let secret = localStorage.getItem("tr_edge_trigger_secret") || "";
      if (!secret) {
        secret = window.prompt("請輸入 TRIGGER_SECRET（只保存於本機瀏覽器，日後一鍵更新免重輸）：");
        if (!secret) return;
        localStorage.setItem("tr_edge_trigger_secret", secret.trim());
      }
      const pushTg = window.confirm("更新看板數據時，要唔要順便發一封最新摘要去 Telegram？\\n按「確定」= 更新＋推 Telegram；按「取消」= 只更新網頁看板");
      const btn = $("refreshBtn");
      const oldText = btn.textContent;
      btn.disabled = true;
      btn.textContent = "⏳ 更新中…";
      try {
        const res = await fetch("/api/trigger?push=" + (pushTg ? "true" : "false"), {
          method: "POST",
          headers: { Authorization: "Bearer " + secret },
        });
        if (res.status === 401) {
          localStorage.removeItem("tr_edge_trigger_secret");
          showToast("❌ TRIGGER_SECRET 錯誤，請再試一次");
          return;
        }
        const data = await res.json();
        if (!res.ok || !data.ok) {
          showToast("❌ 更新失敗：" + (data.error || res.status));
          return;
        }
        showToast("✅ 已更新 " + data.summary.totalNews + " 條新聞" + (data.telegram?.sent ? "並推送 Telegram" : ""));
        await loadManifestAndLatest();
      } catch (err) {
        showToast("❌ 網絡錯誤：" + err.message);
      } finally {
        btn.disabled = false;
        btn.textContent = oldText;
      }
    }

    async function loadManifestAndLatest() {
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

      $("refreshBtn").onclick = triggerManualRefresh;

      $("toggleAiBtn").onclick = () => {
        state.aiCollapsed = !state.aiCollapsed;
        localStorage.setItem("tr_edge_ai_collapsed", String(state.aiCollapsed));
        $("aiBody").classList.toggle("collapsed", state.aiCollapsed);
        $("toggleAiBtn").textContent = state.aiCollapsed ? "展開" : "收合";
      };

      $("copyAiBtn").onclick = async () => {
        const txt = state.day?.aiDigest?.text;
        if (!txt) return;
        try {
          await navigator.clipboard.writeText(txt);
          showToast("📋 已複製今日 AI 摘要");
        } catch {
          showToast("複製失敗，請手動選取文字");
        }
      };

      // Clickable KPI shortcuts
      $("kpiMatchedBtn").onclick = () => {
        state.onlyVerified = false;
        $("onlyVerifiedBtn").classList.remove("active");
        switchTab("groups");
      };
      $("kpiVerifiedBtn").onclick = () => {
        state.onlyVerified = true;
        $("onlyVerifiedBtn").classList.add("active");
        state.allVisible = PAGE_SIZE;
        switchTab("all");
      };
      $("kpiFlaggedBtn").onclick = () => {
        state.onlyVerified = false;
        $("onlyVerifiedBtn").classList.remove("active");
        switchTab("flagged");
      };
      $("kpiIncidentBtn").onclick = () => {
        state.onlyVerified = false;
        $("onlyVerifiedBtn").classList.remove("active");
        switchTab("incidents");
      };

      document.querySelectorAll(".tab").forEach((b) => b.onclick = () => switchTab(b.dataset.tab));

      document.querySelectorAll("#catPills .pill[data-cat]").forEach((b) => b.onclick = () => {
        state.cat = b.dataset.cat;
        state.allVisible = PAGE_SIZE;
        document.querySelectorAll("#catPills .pill[data-cat]").forEach((x) => x.classList.toggle("active", x === b));
        renderContent();
      });

      $("onlyVerifiedBtn").onclick = () => {
        state.onlyVerified = !state.onlyVerified;
        state.allVisible = PAGE_SIZE;
        $("onlyVerifiedBtn").classList.toggle("active", state.onlyVerified);
        renderContent();
      };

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

      $("sourceSelect").onchange = (e) => {
        state.sourceId = e.target.value;
        state.allVisible = PAGE_SIZE;
        renderContent();
      };

      $("sortSelect").onchange = (e) => {
        state.sortBy = e.target.value;
        renderContent();
      };

      $("searchInput").oninput = (e) => {
        state.q = e.target.value.trim();
        state.allVisible = PAGE_SIZE;
        renderContent();
      };

      $("dateSelect").onchange = (e) => loadDay(e.target.value);

      // Event delegation for expand-group buttons & read tracking
      $("contentArea").addEventListener("click", (e) => {
        const expBtn = e.target.closest("[data-expand-group]");
        if (expBtn) {
          const key = expBtn.dataset.expandGroup;
          if (state.expandedGroups.has(key)) state.expandedGroups.delete(key);
          else state.expandedGroups.add(key);
          renderContent();
          return;
        }
        const link = e.target.closest("a[data-fp]");
        if (link) {
          const fp = link.dataset.fp;
          markRead(fp);
          const row = link.closest(".item");
          if (row) row.classList.add("is-read");
        }
      });

      await loadManifestAndLatest();
    }
    init();
  </script>
</body>
</html>`;
}
