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
    .item-title {
      font-size: 14px; font-weight: 600; margin-bottom: 4px; line-height: 1.45;
      display: flex; align-items: flex-start; justify-content: space-between; gap: 8px;
    }
    .item-title-link { flex: 1; min-width: 0; }
    .item-title a:hover { color: var(--accent); text-decoration: underline; }
    .orig-btn {
      flex-shrink: 0; border: 1px solid var(--border); background: var(--surface);
      color: var(--text-2); border-radius: 7px; padding: 2px 8px;
      font-size: 11px; font-weight: 600; cursor: pointer; line-height: 1.4;
      white-space: nowrap; transition: border-color .15s ease, color .15s ease;
    }
    .orig-btn:hover, .orig-btn.open { border-color: var(--accent); color: var(--accent); background: var(--accent-soft); }
    .orig-drawer {
      display: none; margin: 6px 0 7px; padding: 9px 11px; border-radius: 9px;
      background: var(--surface); border: 1px solid var(--border);
      font-size: 12px; color: var(--text-2); line-height: 1.5;
    }
    .orig-drawer.open { display: block; }
    .orig-row { margin-bottom: 4px; }
    .orig-row:last-child { margin-bottom: 0; }
    .orig-lbl {
      display: inline-block; font-size: 10.5px; font-weight: 700;
      color: var(--muted); margin-right: 6px;
    }
    .orig-ext {
      display: inline-block; margin-top: 4px; font-size: 11.5px;
      color: var(--accent); font-weight: 600;
    }
    .orig-ext:hover { text-decoration: underline; }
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

    /* Heat Strip (always-visible mini proportion bar) */
    .heat-strip-card {
      background: var(--surface); border: 1px solid var(--border);
      border-radius: var(--radius); padding: 13px 16px; margin-bottom: 16px;
      box-shadow: var(--shadow);
    }
    .heat-strip-head {
      display: flex; justify-content: space-between; align-items: center;
      gap: 10px; margin-bottom: 9px; flex-wrap: wrap; font-size: 12.5px; font-weight: 700;
    }
    .heat-bar {
      display: flex; height: 14px; border-radius: 999px; overflow: hidden;
      background: var(--subtle); gap: 2px;
    }
    .heat-seg {
      height: 100%; cursor: pointer; transition: opacity .15s ease, filter .15s ease;
      min-width: 6px;
    }
    .heat-seg:hover { filter: brightness(1.12); }
    .heat-legend {
      display: flex; flex-wrap: wrap; gap: 8px 14px; margin-top: 9px;
      font-size: 11.5px; color: var(--text-2);
    }
    .heat-leg-item {
      display: inline-flex; align-items: center; gap: 5px; cursor: pointer;
    }
    .heat-leg-item:hover { color: var(--accent); }
    .heat-swatch { width: 9px; height: 9px; border-radius: 3px; display: inline-block; }

    /* Heat Flow & Tag Share Studio */
    .viz-stack { display: flex; flex-direction: column; gap: 16px; }
    .viz-card {
      background: var(--surface); border: 1px solid var(--border);
      border-radius: var(--radius); padding: 18px 20px; box-shadow: var(--shadow);
    }
    .viz-head {
      display: flex; justify-content: space-between; align-items: baseline;
      gap: 10px; flex-wrap: wrap; margin-bottom: 12px;
    }
    .viz-head h3 { margin: 0; font-size: 15.5px; }
    .viz-sub { font-size: 12px; color: var(--muted); }
    .sankey-wrap { width: 100%; overflow-x: auto; -webkit-overflow-scrolling: touch; }
    .sankey-svg { width: 100%; min-width: 680px; height: auto; display: block; }
    .sk-link { transition: opacity .18s ease; cursor: pointer; }
    .sk-node { transition: opacity .18s ease; cursor: pointer; }
    .sk-dim { opacity: .12 !important; }
    .sk-hi { opacity: .88 !important; }
    .sankey-tip {
      margin-top: 8px; min-height: 20px; font-size: 12px; color: var(--text-2);
      display: flex; justify-content: space-between; flex-wrap: wrap; gap: 8px;
    }

    /* Tag Proportion Heatmap Tiles */
    .tag-heatmap {
      display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
      gap: 10px;
    }
    .tag-tile {
      position: relative; border-radius: 12px; padding: 12px 13px;
      border: 1px solid var(--border); cursor: pointer; text-align: left;
      color: var(--text); transition: transform .15s ease, border-color .15s ease;
      display: flex; flex-direction: column; justify-content: space-between; gap: 8px;
      overflow: hidden;
    }
    .tag-tile:hover { transform: translateY(-2px); border-color: var(--accent); }
    .tag-tile.big { grid-column: span 2; }
    .tag-tile-top { display: flex; justify-content: space-between; align-items: baseline; gap: 6px; }
    .tag-name { font-size: 14px; font-weight: 700; line-height: 1.3; }
    .tag-pct { font-size: 16px; font-weight: 800; font-variant-numeric: tabular-nums; }
    .tag-meta { font-size: 11px; color: var(--text-2); display: flex; justify-content: space-between; gap: 6px; }
    .tag-mini-bar {
      display: flex; height: 5px; border-radius: 999px; overflow: hidden;
      background: color-mix(in srgb, var(--border) 60%, transparent);
    }

    /* Region x Topic Matrix Heatmap */
    .matrix-wrap { width: 100%; overflow-x: auto; }
    table.heat-matrix {
      width: 100%; border-collapse: separate; border-spacing: 6px;
      font-size: 12.5px; min-width: 500px;
    }
    .heat-matrix th {
      text-align: left; font-weight: 700; color: var(--muted); padding: 4px 8px; font-size: 12px;
    }
    .heat-matrix th.num, .heat-matrix td.num { text-align: center; }
    .heat-cell {
      border-radius: 8px; padding: 8px 10px; font-weight: 700;
      font-variant-numeric: tabular-nums; cursor: pointer;
      transition: transform .12s ease;
    }
    .heat-cell:hover { transform: scale(1.03); }

    /* Storyline Timeline View */
    .sl-banner {
      background: var(--surface); border: 1px solid var(--border);
      border-radius: var(--radius); padding: 13px 16px; margin-bottom: 14px;
      display: flex; justify-content: space-between; align-items: center;
      gap: 10px; flex-wrap: wrap; font-size: 13px; color: var(--text-2);
    }
    .sl-card {
      background: var(--surface); border: 1px solid var(--border);
      border-radius: var(--radius); padding: 16px 18px; box-shadow: var(--shadow);
    }
    .sl-head {
      display: flex; justify-content: space-between; align-items: flex-start;
      gap: 10px; padding-bottom: 10px; margin-bottom: 12px; border-bottom: 1px solid var(--border);
    }
    .sl-title {
      margin: 0; font-size: 15.5px; font-weight: 700;
      display: flex; align-items: center; gap: 8px;
    }
    .sl-sub { font-size: 11.5px; color: var(--muted); margin-top: 3px; }
    .sl-status {
      font-size: 11px; font-weight: 700; padding: 3px 9px; border-radius: 999px;
      white-space: nowrap; flex-shrink: 0;
    }
    .sl-status.evolving { background: var(--ok-soft); color: var(--ok); }
    .sl-status.fresh { background: var(--accent-soft); color: var(--accent); }
    .sl-status.stale { background: var(--subtle); color: var(--muted); }
    .sl-status.past { background: var(--subtle); color: var(--muted); }
    .timeline {
      position: relative; padding-left: 18px;
      display: flex; flex-direction: column; gap: 10px;
    }
    .timeline::before {
      content: ""; position: absolute; left: 5px; top: 6px; bottom: 6px;
      width: 2px; background: var(--border); border-radius: 2px;
    }
    .tl-node {
      position: relative; padding: 9px 11px; border-radius: 10px;
      background: var(--subtle); border: 1px solid transparent;
    }
    .tl-node.is-followup {
      background: color-mix(in srgb, var(--ok) 8%, var(--subtle));
      border-color: color-mix(in srgb, var(--ok) 32%, transparent);
    }
    .tl-node.is-carryover { opacity: .72; }
    .tl-dot {
      position: absolute; left: -17px; top: 14px;
      width: 10px; height: 10px; border-radius: 50%;
      background: var(--muted); border: 2px solid var(--surface);
    }
    .tl-node.is-followup .tl-dot { background: var(--ok); }
    .tl-node.is-fresh .tl-dot { background: var(--accent); }
    .tl-node.is-carryover .tl-dot { background: var(--cn); }
    .tl-meta {
      display: flex; gap: 6px; flex-wrap: wrap; align-items: center;
      font-size: 11px; color: var(--muted); margin-bottom: 4px;
    }
    .b-carry { background: var(--subtle); border: 1px solid var(--border); color: var(--muted); }
    .b-follow { background: var(--ok-soft); color: var(--ok); }

    @media (max-width: 820px) {
      .kpi-grid { grid-template-columns: repeat(2, 1fr); }
      .grid, .ai-bullets { grid-template-columns: 1fr; }
      .tag-tile.big { grid-column: span 1; }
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

    <section id="heatStripCard" class="heat-strip-card" style="display:none">
      <div class="heat-strip-head">
        <span>🔥 今日關鍵字 Tag 熱度佔比一覽（點擊任何色塊即篩選新聞）</span>
        <button id="openHeatmapBtn" class="mini-btn" type="button">📊 展開完整熱度流向圖 →</button>
      </div>
      <div id="heatStripBar" class="heat-bar"></div>
      <div id="heatStripLegend" class="heat-legend"></div>
    </section>

    <div class="tabs" role="tablist">
      <button class="tab active" data-tab="groups">🎯 關注主題精選 <span class="tab-cnt" id="tcGroups">0</span></button>
      <button class="tab" data-tab="storylines">🧵 故事線追蹤 <span class="tab-cnt" id="tcStorylines">-</span></button>
      <button class="tab" data-tab="heatmap">📊 熱度流向與佔比 <span class="tab-cnt" id="tcHeatmap">0</span></button>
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
        <button class="pill" data-cat="global">🌍 海外多語</button>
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
      storylinesData: null,
      slFilter: "all",
      slHideCarryover: false,
      expandedStorylines: new Set(),
      tab: "groups",
      cat: "all",
      sourceId: "ALL",
      activeTagId: null,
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

    function langButtonLabel(lang) {
      if (lang === "ja") return "🇯🇵 原文";
      if (lang === "ko") return "🇰🇷 原文";
      if (lang === "de") return "🇩🇪 原文";
      if (lang === "fr") return "🇫🇷 原文";
      return "🇬🇧 原文";
    }
    function langNameLabel(lang) {
      if (lang === "ja") return "🇯🇵 日文原文";
      if (lang === "ko") return "🇰🇷 韓文原文";
      if (lang === "de") return "🇩🇪 德文原文";
      if (lang === "fr") return "🇫🇷 法文原文";
      return "🇬🇧 英文原文";
    }
    function renderItem(item, showGroup = false) {
      const readCls = state.readSet.has(item.fp) ? " is-read" : "";
      const link = item.url
        ? '<a class="item-title-link" href="' + esc(item.url) + '" target="_blank" rel="noopener noreferrer" data-fp="' + esc(item.fp) + '">' + esc(item.title) + '</a>'
        : '<span class="item-title-link">' + esc(item.title) + '</span>';

      const hasOrig = Boolean(item.translated && item.originalTitle && item.originalTitle !== item.title);
      const origBtn = hasOrig
        ? '<button type="button" class="orig-btn" data-toggle-orig="' + esc(item.fp) + '" title="展開查看原文與英文對照">' + langButtonLabel(item.sourceLang) + '</button>'
        : "";
      const origDrawer = hasOrig
        ? '<div class="orig-drawer" data-orig-box="' + esc(item.fp) + '">'
          + '<div class="orig-row"><span class="orig-lbl">' + langNameLabel(item.sourceLang) + '</span>' + esc(item.originalTitle) + '</div>'
          + (item.englishTitle ? '<div class="orig-row"><span class="orig-lbl">🇬🇧 英文橋接</span>' + esc(item.englishTitle) + '</div>' : '')
          + (item.url ? '<a class="orig-ext" href="' + esc(item.url) + '" target="_blank" rel="noopener noreferrer">↗ 打開原站報道</a>' : '')
          + '</div>'
        : "";

      const summaryHtml = item.summary && item.summary.length > 15 && !item.summary.startsWith("Article URL:")
        ? '<div class="item-summary">' + esc(item.summary) + '</div>' : "";
      const grp = showGroup && item.matchedGroups && item.matchedGroups[0]
        ? '<span class="badge b-grp">' + esc(item.matchedGroups[0]) + '</span>' : "";
      const nw = item.isNewInBatch && !item.isCarryover ? '<span class="badge b-new">NEW</span>' : "";
      const carry = item.isCarryover ? '<span class="badge b-carry" title="此條新聞於前一日已出現，屬 RSS 延續掛榜">🔁 延續舊聞</span>' : "";
      const auth = authBadge(item.authenticity);
      const inc = incidentBadges(item);
      const reasons = item.authenticity && item.authenticity.reasons && item.authenticity.reasons.length
        ? '<div class="risk-reasons">觸發信號：' + esc(item.authenticity.reasons.join(" · ")) + '</div>' : "";
      return '<div class="item' + readCls + '" data-item-fp="' + esc(item.fp) + '"><div class="item-title">' + link + origBtn + '</div>'
        + origDrawer
        + summaryHtml
        + '<div class="meta">'
        + catBadge(item.category)
        + inc
        + auth
        + carry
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
      if (state.activeTagId) {
        const rule = TAG_RULES.find((r) => r.id === state.activeTagId);
        if (rule && !rule.re.test((item.title || "") + " " + (item.englishTitle || "") + " " + (item.originalTitle || "") + " " + (item.summary || ""))) {
          return false;
        }
      }
      if (state.q) {
        const q = state.q.toLowerCase();
        const hay = (item.title + " " + (item.originalTitle || "") + " " + (item.englishTitle || "") + " " + (item.summary || "") + " " + item.platformName + " " + (item.matchedGroups || []).join(" ") + " " + (item.incidentSubtypes || []).join(" ")).toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    }

    function switchTab(tab) {
      state.tab = tab;
      document.querySelectorAll(".tab").forEach((x) => x.classList.toggle("active", x.dataset.tab === tab));
      renderContent();
    }

    // Canonical bilingual Tag/Keyword dictionary for accurate Heat Flow & Proportion charts
    const TAG_RULES = [
      { id: "nvidia", label: "NVIDIA / 黃仁勳", query: "nvidia", color: "#10b981", re: /(nvidia|英偉達|英伟达|黃仁勳|黄仁勋|jensen huang)/i },
      { id: "ai", label: "AI / 大模型", query: "ai", color: "#6366f1", re: /(\bai\b|人工智能|大模型|生成式|\bllm\b|openai|chatgpt|deepseek|claude|anthropic|gemini|deepmind|agent|機器人|机器人)/i },
      { id: "fed", label: "央行 / 利率 / 匯率", query: "美聯儲", color: "#f59e0b", re: /(美聯儲|美联储|聯儲局|\bfed\b|日本央行|日銀|韓國央行|減息|降息|加息|利率|日圓|日元|韓元|通脹|通胀|非農|非农|warsh)/i },
      { id: "tesla", label: "Tesla / SpaceX", query: "tesla", color: "#ec4899", re: /(tesla|特斯拉|spacex|馬斯克|马斯克|\bmusk\b)/i },
      { id: "hkstock", label: "港股 / 恒指", query: "港股", color: "#e11d48", re: /(恒指|恆指|港股|港交所|adr|阿里巴巴|騰訊|腾讯)/i },
      { id: "usstock", label: "美股 / 納指", query: "美股", color: "#0284c7", re: /(美股|道指|納指|纳指|nasdaq|s&p|華爾街|华尔街|期指)/i },
      { id: "crypto", label: "比特幣 / 加密貨幣", query: "比特幣", color: "#f97316", re: /(比特幣|比特币|bitcoin|\bbtc\b|加密|幣圈|币圈|crypto)/i },
      { id: "cyber", label: "網絡安全 / 量子", query: "網絡安全", color: "#14b8a6", re: /(網安|网安|網絡安全|网络安全|cyber|量子|quantum|密碼|密码)/i },
      { id: "chip", label: "晶片 / 半導體 / 三星", query: "芯片", color: "#8b5cf6", re: /(芯片|晶片|半導體|半导体|tsmc|台積電|台积电|三星|samsung|海力士|hbm|光刻|光通信|存儲|存储)/i },
      { id: "huawei", label: "華為 / 蘋果 / 科技巨頭", query: "華為", color: "#ef4444", re: /(華為|华为|鴻蒙|apple|蘋果|苹果|iphone|microsoft|微軟|微软|google|谷歌|meta|amazon|字節|字节)/i },
      { id: "trump", label: "特朗普 / 美國政經", query: "特朗普", color: "#0ea5e9", re: /(特朗普|川普|\btrump\b|參議院|参议院|聽證會|听证会|關稅|关税|白宮|白宫)/i },
      { id: "hklocal", label: "香港本地政策 / 民生", query: "香港", color: "#f43f5e", re: /(香港|天文台|警務|國際刑警|金管局|證監會|樓市|財政司|政府擬|港鐵|北上)/i },
    ];

    const CAT_META = {
      hk: { id: "hk", label: "🇭🇰 香港新聞", color: "#e11d48" },
      global: { id: "global", label: "🌍 海外多語", color: "#0284c7" },
      cn: { id: "cn", label: "🔥 內地熱榜", color: "#d97706" },
    };

    const TOPIC_COLORS = ["#6366f1", "#0ea5e9", "#10b981", "#f59e0b", "#ec4899", "#8b5cf6", "#64748b"];

    function computeHeatAnalytics(allNews) {
      const items = (allNews || []).filter((i) => !i.isIncident);
      const totalWeight = items.reduce((acc, i) => acc + Math.max(1, i.weight || 1), 0) || 1;

      const tagMap = new Map();
      const topicMap = new Map();
      const catTopicFlow = new Map();
      const topicTagFlow = new Map();
      const catWeights = { hk: 0, global: 0, cn: 0 };
      const catCounts = { hk: 0, global: 0, cn: 0 };

      for (const item of items) {
        const w = Math.max(1, item.weight || 1);
        const cat = CAT_META[item.category] ? item.category : "cn";
        catWeights[cat] += w;
        catCounts[cat] += 1;

        const topicKey = (item.matchedGroups && item.matchedGroups[0]) || "其他全網熱點";
        if (!topicMap.has(topicKey)) {
          topicMap.set(topicKey, { key: topicKey, weight: 0, count: 0, byCat: { hk: 0, global: 0, cn: 0 }, countsByCat: { hk: 0, global: 0, cn: 0 } });
        }
        const tObj = topicMap.get(topicKey);
        tObj.weight += w;
        tObj.count += 1;
        tObj.byCat[cat] += w;
        tObj.countsByCat[cat] += 1;

        const ctKey = cat + "|||" + topicKey;
        catTopicFlow.set(ctKey, (catTopicFlow.get(ctKey) || 0) + w);

        const hay = (item.title || "") + " " + (item.summary || "");
        const matchedTags = TAG_RULES.filter((r) => r.re.test(hay));
        for (const tag of matchedTags) {
          if (!tagMap.has(tag.id)) {
            tagMap.set(tag.id, { ...tag, weight: 0, count: 0, byCat: { hk: 0, global: 0, cn: 0 }, verified: 0 });
          }
          const g = tagMap.get(tag.id);
          g.weight += w;
          g.count += 1;
          g.byCat[cat] += w;
          if (item.authenticity?.level === "verified") g.verified += 1;

          const ttKey = topicKey + "|||" + tag.id;
          topicTagFlow.set(ttKey, (topicTagFlow.get(ttKey) || 0) + w);
        }
      }

      const tags = Array.from(tagMap.values()).sort((a, b) => b.weight - a.weight);
      const totalTagWeight = tags.reduce((a, b) => a + b.weight, 0) || 1;
      tags.forEach((t) => { t.share = Math.round((t.weight / totalTagWeight) * 1000) / 10; });

      const topics = Array.from(topicMap.values()).sort((a, b) => {
        if (a.key === "其他全網熱點") return 1;
        if (b.key === "其他全網熱點") return -1;
        return b.weight - a.weight;
      });
      topics.forEach((t, idx) => {
        t.share = Math.round((t.weight / totalWeight) * 1000) / 10;
        t.color = TOPIC_COLORS[idx % TOPIC_COLORS.length];
      });

      return { itemsCount: items.length, totalWeight, catWeights, catCounts, topics, tags, catTopicFlow, topicTagFlow };
    }

    function jumpToTagSearch(tagId, tagLabel) {
      state.q = "";
      $("searchInput").value = "";
      state.cat = "all";
      state.sourceId = "ALL";
      state.activeTagId = tagId;
      $("sourceSelect").value = "ALL";
      document.querySelectorAll("#catPills .pill[data-cat]").forEach((x) => x.classList.toggle("active", x.dataset.cat === "all"));
      state.allVisible = PAGE_SIZE;
      switchTab("all");
      showToast("🏷️ 已精準篩選雙語 Tag：" + tagLabel);
    }

    function renderActiveTagChip() {
      if (!state.activeTagId) return "";
      const rule = TAG_RULES.find((r) => r.id === state.activeTagId);
      if (!rule) return "";
      return ' <button type="button" class="pill active" id="clearTagBtn" style="padding:2px 9px;font-size:11px;">🏷️ ' + esc(rule.label) + ' ✕</button>';
    }

    function renderHeatStrip(analytics) {
      const card = $("heatStripCard");
      const topTags = (analytics.tags || []).slice(0, 7);
      if (!topTags.length) { card.style.display = "none"; return; }
      card.style.display = "block";
      const sumW = topTags.reduce((a, t) => a + t.weight, 0) || 1;

      $("heatStripBar").innerHTML = topTags.map((t) => {
        const pct = Math.max(4, (t.weight / sumW) * 100);
        return '<div class="heat-seg" data-tag-id="' + esc(t.id) + '" data-tag-jump="' + esc(t.label) + '" style="width:' + pct.toFixed(1) + '%;background:' + t.color + '" title="' + esc(t.label) + ' · 佔比 ' + t.share + '%（' + t.count + ' 條）"></div>';
      }).join("");

      $("heatStripLegend").innerHTML = topTags.map((t) =>
        '<span class="heat-leg-item" data-tag-id="' + esc(t.id) + '" data-tag-jump="' + esc(t.label) + '"><span class="heat-swatch" style="background:' + t.color + '"></span><b>' + esc(t.label) + '</b> ' + t.share + '% (' + t.count + ')</span>'
      ).join("");

      card.querySelectorAll("[data-tag-id]").forEach((el) => {
        el.onclick = () => jumpToTagSearch(el.dataset.tagId, el.dataset.tagJump);
      });
    }

    function renderSankeySvg(analytics) {
      const W = 980, H = 376;
      const colX = [16, 350, 685];
      const nodeW = 16;
      const topPad = 32, bottomPad = 14, gap = 10;
      const usableH = H - topPad - bottomPad;

      const leftNodes = ["hk", "global", "cn"]
        .filter((c) => analytics.catWeights[c] > 0)
        .map((c) => ({ id: "cat:" + c, rawId: c, label: CAT_META[c].label, weight: analytics.catWeights[c], count: analytics.catCounts[c], color: CAT_META[c].color }));

      const midNodes = analytics.topics.slice(0, 6).map((t) => ({
        id: "top:" + t.key, rawId: t.key, label: t.key, weight: t.weight, count: t.count, share: t.share, color: t.color,
      }));

      const rightNodes = analytics.tags.slice(0, 8).map((t) => ({
        id: "tag:" + t.id, rawId: t.id, label: t.label, weight: t.weight, count: t.count, share: t.share, color: t.color,
      }));

      function layoutColumn(nodes, x) {
        const sum = nodes.reduce((a, n) => a + n.weight, 0) || 1;
        const avail = Math.max(80, usableH - gap * Math.max(0, nodes.length - 1));
        let y = topPad;
        return nodes.map((n) => {
          const h = Math.max(16, (n.weight / sum) * avail);
          const laid = { ...n, x, y, h, outY: y, inY: y };
          y += h + gap;
          return laid;
        });
      }

      const L = layoutColumn(leftNodes, colX[0]);
      const M = layoutColumn(midNodes, colX[1]);
      const R = layoutColumn(rightNodes, colX[2]);
      const byId = new Map([...L, ...M, ...R].map((n) => [n.id, n]));

      const links = [];
      // Left -> Mid links
      for (const l of L) {
        const lTotalOut = M.reduce((s, m) => s + (analytics.catTopicFlow.get(l.rawId + "|||" + m.rawId) || 0), 0) || 1;
        for (const m of M) {
          const val = analytics.catTopicFlow.get(l.rawId + "|||" + m.rawId) || 0;
          if (val <= 0) continue;
          const mTotalIn = L.reduce((s, lx) => s + (analytics.catTopicFlow.get(lx.rawId + "|||" + m.rawId) || 0), 0) || 1;
          const h1 = (val / lTotalOut) * l.h;
          const h2 = (val / mTotalIn) * m.h;
          links.push({
            src: l.id, dst: m.id, srcLabel: l.label, dstLabel: m.label,
            x1: l.x + nodeW, y1a: l.outY, y1b: l.outY + h1,
            x2: m.x, y2a: m.inY, y2b: m.inY + h2,
            color: l.color, val: Math.round(val),
          });
          l.outY += h1;
          m.inY += h2;
        }
      }

      // Reset M.outY for Mid -> Right
      for (const m of M) m.outY = m.y;
      for (const r of R) r.inY = r.y;

      for (const m of M) {
        const mTotalOut = R.reduce((s, r) => s + (analytics.topicTagFlow.get(m.rawId + "|||" + r.rawId) || 0), 0) || 1;
        for (const r of R) {
          const val = analytics.topicTagFlow.get(m.rawId + "|||" + r.rawId) || 0;
          if (val <= 0) continue;
          const rTotalIn = M.reduce((s, mx) => s + (analytics.topicTagFlow.get(mx.rawId + "|||" + r.rawId) || 0), 0) || 1;
          const h1 = (val / mTotalOut) * m.h;
          const h2 = (val / rTotalIn) * r.h;
          links.push({
            src: m.id, dst: r.id, srcLabel: m.label, dstLabel: r.label,
            x1: m.x + nodeW, y1a: m.outY, y1b: m.outY + h1,
            x2: r.x, y2a: r.inY, y2b: r.inY + h2,
            color: r.color, val: Math.round(val),
          });
          m.outY += h1;
          r.inY += h2;
        }
      }

      const linkPaths = links.map((lk, idx) => {
        const cx = (lk.x1 + lk.x2) / 2;
        const d = "M" + lk.x1 + "," + lk.y1a.toFixed(1)
          + " C" + cx + "," + lk.y1a.toFixed(1) + " " + cx + "," + lk.y2a.toFixed(1) + " " + lk.x2 + "," + lk.y2a.toFixed(1)
          + " L" + lk.x2 + "," + lk.y2b.toFixed(1)
          + " C" + cx + "," + lk.y2b.toFixed(1) + " " + cx + "," + lk.y1b.toFixed(1) + " " + lk.x1 + "," + lk.y1b.toFixed(1) + " Z";
        return '<path class="sk-link" data-src="' + esc(lk.src) + '" data-dst="' + esc(lk.dst) + '" data-info="' + esc(lk.srcLabel + " → " + lk.dstLabel + "（熱度權重 " + lk.val + "）") + '" d="' + d + '" fill="' + lk.color + '" opacity="0.28"></path>';
      }).join("");

      function renderColNodes(nodes, align) {
        return nodes.map((n) => {
          const pct = n.share != null ? n.share + "%" : Math.round((n.weight / analytics.totalWeight) * 100) + "%";
          const tx = align === "right" ? n.x + nodeW + 8 : n.x + nodeW + 8;
          const textContent = n.label + " " + pct + " (" + n.count + ")";
          const clickAttr = n.id.startsWith("tag:")
            ? ' data-click-tag-id="' + esc(n.rawId) + '" data-click-tag="' + esc(n.label) + '"'
            : n.id.startsWith("cat:")
              ? ' data-click-cat="' + esc(n.rawId) + '"'
              : ' data-click-topic="' + esc(n.rawId) + '"';
          return '<g class="sk-node" data-node="' + esc(n.id) + '" data-info="' + esc(n.label + " · 佔比 " + pct + " · 共 " + n.count + " 條 · 總權重 " + Math.round(n.weight)) + '"' + clickAttr + '>'
            + '<rect x="' + n.x + '" y="' + n.y.toFixed(1) + '" width="' + nodeW + '" height="' + n.h.toFixed(1) + '" rx="5" fill="' + n.color + '"></rect>'
            + '<text x="' + tx + '" y="' + (n.y + n.h / 2 + 4).toFixed(1) + '" font-size="12" font-weight="600" fill="currentColor">' + esc(textContent) + '</text>'
            + '</g>';
        }).join("");
      }

      return '<svg class="sankey-svg" viewBox="0 0 ' + W + ' ' + H + '">'
        + '<text x="' + colX[0] + '" y="18" font-size="12" font-weight="700" fill="currentColor" opacity="0.65">① 來源地區佔比</text>'
        + '<text x="' + colX[1] + '" y="18" font-size="12" font-weight="700" fill="currentColor" opacity="0.65">② 關注主題流向</text>'
        + '<text x="' + colX[2] + '" y="18" font-size="12" font-weight="700" fill="currentColor" opacity="0.65">③ 熱門關鍵字 Tag</text>'
        + linkPaths
        + renderColNodes(L, "left")
        + renderColNodes(M, "mid")
        + renderColNodes(R, "right")
        + '</svg>';
    }

    function renderHeatmapTab() {
      const area = $("contentArea");
      const bar = $("resultBar");
      const analytics = computeHeatAnalytics(state.day.allNews || []);
      bar.innerHTML = '<span>📊 熱度流向與 Tag 佔比分析（基於當日 ' + analytics.itemsCount + ' 條非事故新聞之複合權重）</span>';

      // 1. Sankey Flow
      const sankeyHtml = '<article class="viz-card">'
        + '<div class="viz-head"><h3>🌊 來源地區 → 主題分類 → 熱門關鍵字 熱度流向圖</h3><span class="viz-sub">滑鼠移上節點或流向帶可追蹤路徑，點擊任何 Tag 即篩選新聞</span></div>'
        + '<div class="sankey-wrap">' + renderSankeySvg(analytics) + '</div>'
        + '<div id="sankeyTip" class="sankey-tip"><span>💡 提示：線條愈粗代表熱度權重愈高；點擊右側關鍵字 Tag 可直接瀏覽相關新聞。</span></div>'
        + '</article>';

      // 2. Tag Proportion Heatmap Tiles
      const maxTagW = analytics.tags[0]?.weight || 1;
      const tilesHtml = '<article class="viz-card">'
        + '<div class="viz-head"><h3>🧩 關鍵字 Tag 熱度佔比熱力塊</h3><span class="viz-sub">面積與底色深淺反映熱度集中度；底部三色條為 🇭🇰 / 🌍 / 🔥 來源比例</span></div>'
        + '<div class="tag-heatmap">'
        + analytics.tags.map((t, idx) => {
            const intensity = 0.08 + (t.weight / maxTagW) * 0.16;
            const bigCls = idx < 2 ? " big" : "";
            const sumC = (t.byCat.hk + t.byCat.global + t.byCat.cn) || 1;
            const pHk = (t.byCat.hk / sumC) * 100;
            const pGl = (t.byCat.global / sumC) * 100;
            const pCn = (t.byCat.cn / sumC) * 100;
            return '<button type="button" class="tag-tile' + bigCls + '" data-tile-tag-id="' + esc(t.id) + '" data-tile-tag="' + esc(t.label) + '" style="background:color-mix(in srgb, ' + t.color + ' ' + Math.round(intensity * 100) + '%, var(--surface))">'
              + '<div class="tag-tile-top"><span class="tag-name">' + esc(t.label) + '</span><span class="tag-pct" style="color:' + t.color + '">' + t.share + '%</span></div>'
              + '<div class="tag-meta"><span>' + t.count + ' 條 · 權重 ' + Math.round(t.weight) + '</span>' + (t.verified ? '<span>🟢 ' + t.verified + ' 多源</span>' : '') + '</div>'
              + '<div class="tag-mini-bar" title="🇭🇰 ' + Math.round(pHk) + '% / 🌍 ' + Math.round(pGl) + '% / 🔥 ' + Math.round(pCn) + '%">'
              + '<div style="width:' + pHk.toFixed(1) + '%;background:#e11d48"></div>'
              + '<div style="width:' + pGl.toFixed(1) + '%;background:#0284c7"></div>'
              + '<div style="width:' + pCn.toFixed(1) + '%;background:#d97706"></div>'
              + '</div></button>';
          }).join("")
        + '</div></article>';

      // 3. Region x Topic Heatmap Matrix
      const maxCell = Math.max(1, ...analytics.topics.flatMap((t) => [t.byCat.hk, t.byCat.global, t.byCat.cn]));
      const matrixRows = analytics.topics.map((t) => {
        const cells = ["hk", "global", "cn"].map((cat) => {
          const val = t.byCat[cat] || 0;
          const cnt = t.countsByCat[cat] || 0;
          const alpha = val > 0 ? (0.12 + (val / maxCell) * 0.45).toFixed(2) : "0.04";
          const base = CAT_META[cat].color;
          return '<td class="num"><div class="heat-cell" data-mx-cat="' + cat + '" data-mx-topic="' + esc(t.key) + '" style="background:color-mix(in srgb, ' + base + ' ' + Math.round(Number(alpha) * 100) + '%, var(--subtle))">'
            + (cnt > 0 ? cnt + ' 條 <span style="opacity:.7;font-weight:500">(' + Math.round(val) + ')</span>' : '<span style="opacity:.35">-</span>')
            + '</div></td>';
        }).join("");
        return '<tr><td><b>' + esc(t.key) + '</b></td>' + cells + '<td class="num"><b>' + t.share + '%</b></td></tr>';
      }).join("");

      const matrixHtml = '<article class="viz-card">'
        + '<div class="viz-head"><h3>🗺️ 地區 × 主題 熱度分佈矩陣</h3><span class="viz-sub">顏色愈深代表該地區對此主題熱度愈集中（括號為累計權重）</span></div>'
        + '<div class="matrix-wrap"><table class="heat-matrix"><thead><tr><th>主題分類</th><th class="num">🇭🇰 香港新聞</th><th class="num">🌍 海外英文</th><th class="num">🔥 內地熱榜</th><th class="num">總熱度佔比</th></tr></thead><tbody>'
        + matrixRows + '</tbody></table></div></article>';

      area.innerHTML = '<div class="viz-stack">' + sankeyHtml + tilesHtml + matrixHtml + '</div>';

      // Bind Sankey hover & click interactions
      const tip = $("sankeyTip");
      const allLinks = area.querySelectorAll(".sk-link");
      const allNodes = area.querySelectorAll(".sk-node");

      function resetHighlight() {
        allLinks.forEach((l) => { l.classList.remove("sk-dim", "sk-hi"); });
        allNodes.forEach((n) => { n.classList.remove("sk-dim"); });
      }

      allNodes.forEach((node) => {
        const nid = node.dataset.node;
        node.addEventListener("mouseenter", () => {
          tip.innerHTML = '<span>🔎 <b>' + esc(node.dataset.info) + '</b>（點擊直接篩選）</span>';
          const connected = new Set([nid]);
          allLinks.forEach((l) => {
            if (l.dataset.src === nid || l.dataset.dst === nid) {
              connected.add(l.dataset.src);
              connected.add(l.dataset.dst);
              l.classList.add("sk-hi");
              l.classList.remove("sk-dim");
            } else {
              l.classList.add("sk-dim");
              l.classList.remove("sk-hi");
            }
          });
          allNodes.forEach((n) => n.classList.toggle("sk-dim", !connected.has(n.dataset.node)));
        });
        node.addEventListener("mouseleave", resetHighlight);
        node.addEventListener("click", () => {
          if (node.dataset.clickTagId) {
            jumpToTagSearch(node.dataset.clickTagId, node.dataset.clickTag);
          } else if (node.dataset.clickCat) {
            state.activeTagId = null;
            state.cat = node.dataset.clickCat;
            document.querySelectorAll("#catPills .pill[data-cat]").forEach((x) => x.classList.toggle("active", x.dataset.cat === state.cat));
            switchTab("all");
          } else if (node.dataset.clickTopic) {
            state.activeTagId = null;
            switchTab("groups");
          }
        });
      });

      allLinks.forEach((lk) => {
        lk.addEventListener("mouseenter", () => {
          tip.innerHTML = '<span>🌊 <b>' + esc(lk.dataset.info) + '</b></span>';
          allLinks.forEach((l) => {
            l.classList.toggle("sk-hi", l === lk);
            l.classList.toggle("sk-dim", l !== lk);
          });
        });
        lk.addEventListener("mouseleave", resetHighlight);
      });

      area.querySelectorAll("[data-tile-tag-id]").forEach((btn) => {
        btn.onclick = () => jumpToTagSearch(btn.dataset.tileTagId, btn.dataset.tileTag);
      });

      area.querySelectorAll("[data-mx-cat]").forEach((cell) => {
        cell.onclick = () => {
          state.cat = cell.dataset.mxCat;
          document.querySelectorAll("#catPills .pill[data-cat]").forEach((x) => x.classList.toggle("active", x.dataset.cat === state.cat));
          switchTab("groups");
        };
      });
    }

    async function loadStorylinesIfNeeded(force = false) {
      if (state.storylinesData && !force) return state.storylinesData;
      const r = await fetch("/api/storylines?days=5");
      if (!r.ok) return null;
      state.storylinesData = await r.json();
      $("tcStorylines").textContent = (state.storylinesData.storylines || []).length;
      return state.storylinesData;
    }

    async function renderStorylinesTab() {
      const area = $("contentArea");
      const bar = $("resultBar");
      bar.innerHTML = '<span>🧵 正在彙整近 5 日跨日故事線與同主角進展…</span>';
      if (!state.storylinesData) {
        area.innerHTML = '<div class="empty">正在分析多日新聞脈絡…</div>';
        await loadStorylinesIfNeeded();
      }
      const data = state.storylinesData;
      if (!data || !(data.storylines || []).length) {
        bar.innerHTML = "";
        area.innerHTML = '<div class="empty">暫未累積足夠多日資料組成故事線。</div>';
        return;
      }

      const st = data.stats || {};
      const spanText = data.daysCovered.length > 1
        ? data.daysCovered[data.daysCovered.length - 1] + " ~ " + data.daysCovered[0]
        : (data.latestDate || "");

      bar.innerHTML = '<span>🧵 橫跨 <b>' + data.daysCovered.length + ' 日</b>（' + esc(spanText) + '）· 原始 ' + st.totalRaw + ' 條已自動去重為 <b>' + st.uniqueStories + ' 條獨立報道</b></span>';

      const banner = '<div class="sl-banner">'
        + '<span>最新一日（<b>' + esc(data.latestDate) + '</b>）：<b style="color:var(--ok)">✨ 全新進展 ' + st.latestNewStories + ' 條</b> · <span style="color:var(--muted)">🔁 跨日掛榜舊聞 ' + st.latestCarryover + ' 條（已摺疊去重）</span></span>'
        + '<div class="pills">'
        + '<button type="button" class="pill ' + (state.slFilter === "all" ? "active" : "") + '" data-sl-filter="all">全部主角</button>'
        + '<button type="button" class="pill ' + (state.slFilter === "evolving" ? "active" : "") + '" data-sl-filter="evolving">🆕 今日有新跟進</button>'
        + '<button type="button" class="pill ' + (state.slHideCarryover ? "active" : "") + '" id="slHideCarryBtn">🙈 隱藏掛榜舊聞</button>'
        + '</div></div>';

      let list = (data.storylines || []).slice();
      if (state.slFilter === "evolving") {
        list = list.filter((s) => s.statusType === "evolving" || s.statusType === "fresh");
      }
      if (state.q) {
        const q = state.q.toLowerCase();
        list = list.filter((s) =>
          s.label.toLowerCase().includes(q) ||
          s.timeline.some((t) => (t.title + " " + (t.originalTitle || "") + " " + t.platformName).toLowerCase().includes(q))
        );
      }

      const cards = list.map((sl) => {
        let nodes = sl.timeline || [];
        if (state.slHideCarryover) {
          nodes = nodes.filter((n) => n.relation !== "carryover");
        }
        if (state.cat !== "all") {
          nodes = nodes.filter((n) => n.category === state.cat);
        }
        if (!nodes.length) return "";

        const expanded = state.expandedStorylines.has(sl.id);
        const visible = expanded ? nodes : nodes.slice(0, 5);
        const moreBtn = nodes.length > 5
          ? '<button type="button" class="expand-btn" data-expand-sl="' + esc(sl.id) + '">'
            + (expanded ? '收合時間軸' : '展開更早期脈絡（尚餘 ' + (nodes.length - 5) + ' 條）') + '</button>'
          : "";

        const nodeHtml = visible.map((n) => {
          const cls = n.relation === "new_followup" ? " is-followup"
            : n.relation === "new_today" ? " is-fresh"
            : n.relation === "carryover" ? " is-carryover" : "";
          const relBadge = n.relation === "new_followup" || n.relation === "new_today"
            ? '<span class="badge b-follow">' + esc(n.relationLabel) + '</span>'
            : '<span class="badge b-carry">' + esc(n.relationLabel) + '</span>';
          const dateTag = n.daysPersisted > 1
            ? esc(n.firstSeenDate.slice(5) + " ~ " + n.lastSeenDate.slice(5))
            : esc(n.firstSeenDate.slice(5));
          const link = n.url
            ? '<a class="item-title-link" href="' + esc(n.url) + '" target="_blank" rel="noopener noreferrer" data-fp="' + esc(n.fp) + '">' + esc(n.title) + '</a>'
            : '<span class="item-title-link">' + esc(n.title) + '</span>';
          const hasOrig = Boolean(n.translated && n.originalTitle && n.originalTitle !== n.title);
          const origBtn = hasOrig
            ? '<button type="button" class="orig-btn" data-toggle-orig="' + esc(n.fp) + '">' + langButtonLabel(n.sourceLang) + '</button>'
            : "";
          const origDrawer = hasOrig
            ? '<div class="orig-drawer" data-orig-box="' + esc(n.fp) + '">'
              + '<div class="orig-row"><span class="orig-lbl">' + langNameLabel(n.sourceLang) + '</span>' + esc(n.originalTitle) + '</div>'
              + (n.englishTitle ? '<div class="orig-row"><span class="orig-lbl">🇬🇧 英文橋接</span>' + esc(n.englishTitle) + '</div>' : '')
              + (n.url ? '<a class="orig-ext" href="' + esc(n.url) + '" target="_blank" rel="noopener noreferrer">↗ 打開原站報道</a>' : '')
              + '</div>'
            : "";

          return '<div class="tl-node item' + cls + '">'
            + '<span class="tl-dot"></span>'
            + '<div class="tl-meta"><b>' + dateTag + '</b>' + relBadge + catBadge(n.category) + '<span>' + esc(n.platformName) + '</span></div>'
            + '<div class="item-title">' + link + origBtn + '</div>'
            + origDrawer
            + '</div>';
        }).join("");

        return '<article class="sl-card">'
          + '<div class="sl-head">'
          + '<div><h3 class="sl-title"><span class="heat-swatch" style="background:' + sl.color + ';width:11px;height:11px"></span>' + esc(sl.label) + '</h3>'
          + '<div class="sl-sub">橫跨 ' + sl.daysSpan + ' 日（' + esc(sl.firstDate.slice(5)) + ' ~ ' + esc(sl.lastDate.slice(5)) + '）· 共 ' + sl.storyCount + ' 條獨立報道</div></div>'
          + '<span class="sl-status ' + sl.statusType + '">' + esc(sl.statusLabel) + '</span>'
          + '</div>'
          + '<div class="timeline">' + nodeHtml + '</div>'
          + moreBtn + '</article>';
      }).filter(Boolean);

      area.innerHTML = banner + (cards.length ? '<div class="grid">' + cards.join("") + '</div>' : '<div class="empty">此篩選條件下未有符合的故事線。</div>');

      area.querySelectorAll("[data-sl-filter]").forEach((b) => {
        b.onclick = () => { state.slFilter = b.dataset.slFilter; renderStorylinesTab(); };
      });
      const hideBtn = $("slHideCarryBtn");
      if (hideBtn) {
        hideBtn.onclick = () => { state.slHideCarryover = !state.slHideCarryover; renderStorylinesTab(); };
      }
      area.querySelectorAll("[data-expand-sl]").forEach((b) => {
        b.onclick = () => {
          const id = b.dataset.expandSl;
          if (state.expandedStorylines.has(id)) state.expandedStorylines.delete(id);
          else state.expandedStorylines.add(id);
          renderStorylinesTab();
        };
      });
    }

    function renderContent() {
      const area = $("contentArea");
      const bar = $("resultBar");
      if (state.tab === "storylines") {
        renderStorylinesTab();
        return;
      }
      if (!state.day) {
        bar.innerHTML = "";
        area.innerHTML = '<div class="empty">尚未有爬取記錄。請按右上角「🔄 更新」或等待每日排程執行。</div>';
        return;
      }

      if (state.tab === "heatmap") {
        renderHeatmapTab();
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

        bar.innerHTML = '<span>🎯 關注主題共命中 ' + totalMatchedShown + ' 條' + renderActiveTagChip() + '</span>';
        const clrGrp = $("clearTagBtn");
        if (clrGrp) clrGrp.onclick = () => { state.activeTagId = null; renderContent(); };
        area.innerHTML = cards.length ? '<div class="grid">' + cards.join("") + '</div>' : '<div class="empty">此篩選條件下未有命中關注詞的新聞。</div>';
        return;
      }

      // Tab: all
      const items = sortItems((state.day.allNews || []).filter(matchesFilter));
      bar.innerHTML = '<span>🌐 共篩選出 ' + items.length + ' 條新聞（已顯示 ' + Math.min(state.allVisible, items.length) + ' 條）' + renderActiveTagChip() + '</span>';
      const clr = $("clearTagBtn");
      if (clr) {
        clr.onclick = () => {
          state.activeTagId = null;
          renderContent();
        };
      }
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
      const heatAnalytics = computeHeatAnalytics(state.day.allNews || []);
      $("tcHeatmap").textContent = heatAnalytics.tags.length;
      $("tcAll").textContent = s.totalNews ?? 0;
      $("tcFlagged").textContent = s.flaggedNews ?? 0;
      $("tcIncidents").textContent = s.incidentNews ?? 0;
      renderHeatStrip(heatAnalytics);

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
      // Preload storylines badge count in background (lightweight KV read)
      loadStorylinesIfNeeded(false).catch(() => {});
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
        state.storylinesData = null;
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
      $("openHeatmapBtn").onclick = () => switchTab("heatmap");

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
        state.activeTagId = null;
        state.q = e.target.value.trim();
        state.allVisible = PAGE_SIZE;
        renderContent();
      };

      $("dateSelect").onchange = (e) => loadDay(e.target.value);

      // Event delegation for expand-group buttons, original-text toggle & read tracking
      $("contentArea").addEventListener("click", (e) => {
        const origBtn = e.target.closest("[data-toggle-orig]");
        if (origBtn) {
          const itemEl = origBtn.closest(".item");
          const drawer = itemEl ? itemEl.querySelector(".orig-drawer") : null;
          if (drawer) {
            const isOpen = drawer.classList.toggle("open");
            origBtn.classList.toggle("open", isOpen);
          }
          return;
        }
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
