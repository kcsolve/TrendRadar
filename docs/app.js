(() => {
  const PAGE_SIZE = 40;

  const state = {
    manifest: null,
    currentDate: null,
    dayData: null,
    prevDayMeta: null,
    activeTab: "topics",
    selectedPlatform: "ALL",
    searchQuery: "",
    sortBy: "weight",
    onlyMatched: false,
    onlyNew: false,
    visibleCount: PAGE_SIZE,
  };

  const els = {
    lastUpdated: document.getElementById("lastUpdated"),
    dateSelect: document.getElementById("dateSelect"),
    themeToggle: document.getElementById("themeToggle"),
    themeIcon: document.getElementById("themeIcon"),
    sampleBanner: document.getElementById("sampleBanner"),
    kpiMatched: document.getElementById("kpiMatched"),
    kpiMatchedSub: document.getElementById("kpiMatchedSub"),
    kpiTotal: document.getElementById("kpiTotal"),
    kpiTotalSub: document.getElementById("kpiTotalSub"),
    kpiPlatforms: document.getElementById("kpiPlatforms"),
    kpiPlatformsSub: document.getElementById("kpiPlatformsSub"),
    kpiBatches: document.getElementById("kpiBatches"),
    kpiBatchesSub: document.getElementById("kpiBatchesSub"),
    tabCountTopics: document.getElementById("tabCountTopics"),
    tabCountAll: document.getElementById("tabCountAll"),
    groupPills: document.getElementById("groupPills"),
    topicsContainer: document.getElementById("topicsContainer"),
    searchInput: document.getElementById("searchInput"),
    sortSelect: document.getElementById("sortSelect"),
    onlyMatchedToggle: document.getElementById("onlyMatchedToggle"),
    onlyNewToggle: document.getElementById("onlyNewToggle"),
    platformPills: document.getElementById("platformPills"),
    explorerMeta: document.getElementById("explorerMeta"),
    allNewsContainer: document.getElementById("allNewsContainer"),
    loadMoreWrap: document.getElementById("loadMoreWrap"),
    loadMoreBtn: document.getElementById("loadMoreBtn"),
    trendChart: document.getElementById("trendChart"),
    platformBars: document.getElementById("platformBars"),
    crossPlatformList: document.getElementById("crossPlatformList"),
    recentKeywordsList: document.getElementById("recentKeywordsList"),
    configSummary: document.getElementById("configSummary"),
    configPlatforms: document.getElementById("configPlatforms"),
    footerVersion: document.getElementById("footerVersion"),
  };

  function escapeHtml(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function safeUrl(url) {
    if (!url) return "";
    try {
      const parsed = new URL(url);
      if (parsed.protocol === "http:" || parsed.protocol === "https:") {
        return parsed.href;
      }
    } catch {
      return "";
    }
    return "";
  }

  function initTheme() {
    const saved = localStorage.getItem("trendradar_theme");
    const prefersDark = window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches;
    const theme = saved || (prefersDark ? "dark" : "light");
    applyTheme(theme);

    els.themeToggle.addEventListener("click", () => {
      const next = document.documentElement.getAttribute("data-theme") === "dark" ? "light" : "dark";
      localStorage.setItem("trendradar_theme", next);
      applyTheme(next);
    });
  }

  function applyTheme(theme) {
    document.documentElement.setAttribute("data-theme", theme);
    els.themeIcon.textContent = theme === "dark" ? "☀️" : "🌙";
  }

  function formatDelta(current, previous) {
    if (previous == null) return "";
    const diff = current - previous;
    if (diff === 0) return "（與前日持平）";
    const cls = diff > 0 ? "delta-up" : "delta-down";
    const sign = diff > 0 ? "+" : "";
    return ` <span class="${cls}">${sign}${diff} 較前日</span>`;
  }

  function bindTabs() {
    document.querySelectorAll(".tab-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        setActiveTab(btn.dataset.tab);
      });
    });
  }

  function setActiveTab(tab) {
    state.activeTab = tab;
    document.querySelectorAll(".tab-btn").forEach((btn) => {
      const active = btn.dataset.tab === tab;
      btn.classList.toggle("active", active);
      btn.setAttribute("aria-selected", String(active));
    });
    document.querySelectorAll(".tab-panel").forEach((panel) => {
      panel.classList.toggle("active", panel.id === `panel-${tab}`);
    });
    updateUrlParams();
  }

  function updateUrlParams() {
    if (!state.currentDate) return;
    const params = new URLSearchParams(window.location.search);
    params.set("date", state.currentDate);
    params.set("tab", state.activeTab);
    const nextUrl = `${window.location.pathname}?${params.toString()}`;
    window.history.replaceState(null, "", nextUrl);
  }

  function renderNewsRow(item, index, standalone = false) {
    const link = safeUrl(item.url || item.mobile_url);
    const titleHtml = link
      ? `<a href="${escapeHtml(link)}" target="_blank" rel="noopener noreferrer">${escapeHtml(item.title)}</a>`
      : escapeHtml(item.title);

    let rankClass = "";
    if (item.best_rank <= 3) rankClass = "top";
    else if (item.is_high_rank) rankClass = "high";

    const newBadge = item.is_new ? `<span class="badge badge-new">NEW</span>` : "";
    const groupBadges = standalone && item.matched_groups && item.matched_groups.length
      ? item.matched_groups.slice(0, 2).map((g) => `<span class="badge badge-group">${escapeHtml(g)}</span>`).join("")
      : "";
    const countText = item.count > 1 ? `<span>上榜 ${item.count} 次</span>` : "";
    const timeText = item.time_display ? `<span>${escapeHtml(item.time_display)}</span>` : "";

    return `
      <div class="news-row ${standalone ? "standalone" : ""}">
        <div class="news-idx">${index + 1}</div>
        <div class="news-body">
          <div class="news-title">${titleHtml}</div>
          <div class="news-meta">
            <span class="badge badge-platform">${escapeHtml(item.platform_name)}</span>
            <span class="badge badge-rank ${rankClass}">#${escapeHtml(item.rank_display)}</span>
            ${newBadge}
            ${groupBadges}
            ${countText}
            ${timeText}
            <span class="badge-weight">權重 ${item.weight}</span>
          </div>
        </div>
      </div>
    `;
  }

  function renderKPIs() {
    const { summary, batches } = state.dayData;
    const prev = state.prevDayMeta;

    els.kpiMatched.textContent = summary.matched_news.toLocaleString();
    els.kpiMatchedSub.innerHTML = `${summary.matched_groups_count} 個詞組命中${formatDelta(summary.matched_news, prev?.matched_news)}`;

    els.kpiTotal.textContent = summary.total_news.toLocaleString();
    els.kpiTotalSub.innerHTML = `跨平台去重統計${formatDelta(summary.total_news, prev?.total_news)}`;

    els.kpiPlatforms.textContent = summary.active_platforms;
    const totalCfg = state.manifest.config.platforms.length;
    els.kpiPlatformsSub.textContent = `已設定 ${totalCfg} 個監控來源`;

    const latestBatch = batches && batches.length ? batches[batches.length - 1] : "-";
    els.kpiBatches.textContent = `${summary.batch_count} 批`;
    els.kpiBatchesSub.textContent = `最新 ${latestBatch} · 新增 ${summary.new_news} 條`;

    els.tabCountTopics.textContent = summary.matched_news;
    els.tabCountAll.textContent = summary.total_news;
  }

  function renderTopicsTab() {
    const groups = state.dayData.word_groups || [];
    if (!groups.length) {
      els.groupPills.innerHTML = "";
      els.topicsContainer.innerHTML = `<div class="empty-state">當日暫無匹配關注詞組的新聞，可切換至「全網熱榜」查看完整榜單。</div>`;
      return;
    }

    els.groupPills.innerHTML = groups
      .map(
        (g, i) => `
        <button class="pill" type="button" data-jump="topic-group-${i}">
          ${escapeHtml(g.group_key)} (${g.count})
        </button>`
      )
      .join("");

    els.groupPills.querySelectorAll(".pill").forEach((btn) => {
      btn.addEventListener("click", () => {
        const target = document.getElementById(btn.dataset.jump);
        if (target) {
          target.scrollIntoView({ behavior: "smooth", block: "start" });
        }
      });
    });

    els.topicsContainer.innerHTML = groups
      .map((g, i) => {
        const hotClass = g.count >= 5 ? "hot" : "";
        const platformsLabel = g.platforms.slice(0, 4).join(" · ") + (g.platforms.length > 4 ? ` 等 ${g.platforms.length} 個平台` : "");
        const rows = g.items.map((item, idx) => renderNewsRow(item, idx, false)).join("");
        return `
          <article class="topic-card" id="topic-group-${i}">
            <div class="topic-card-header">
              <div>
                <h3 class="topic-title">${escapeHtml(g.group_key)}</h3>
                <div class="topic-meta">
                  <span>${escapeHtml(platformsLabel)}</span>
                  <span>· 均權重 ${g.avg_weight}</span>
                </div>
              </div>
              <span class="count-pill ${hotClass}">${g.count} 條</span>
            </div>
            <div class="news-list">${rows}</div>
          </article>
        `;
      })
      .join("");
  }

  function renderPlatformPills() {
    const platforms = state.dayData.platforms || [];
    const total = state.dayData.summary.total_news;
    const pills = [
      { id: "ALL", label: `全部平台 (${total})` },
      ...platforms.map((p) => ({ id: p.id, label: `${p.name} (${p.total_count})` })),
    ];

    els.platformPills.innerHTML = pills
      .map(
        (p) => `
        <button class="pill ${state.selectedPlatform === p.id ? "active" : ""}" type="button" data-pid="${escapeHtml(p.id)}">
          ${escapeHtml(p.label)}
        </button>`
      )
      .join("");

    els.platformPills.querySelectorAll(".pill").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.selectedPlatform = btn.dataset.pid;
        state.visibleCount = PAGE_SIZE;
        renderPlatformPills();
        renderAllNewsList();
      });
    });
  }

  function renderAllNewsList() {
    const q = state.searchQuery.trim().toLowerCase();
    let list = (state.dayData.all_news || []).slice();

    if (state.selectedPlatform !== "ALL") {
      list = list.filter((n) => n.platform_id === state.selectedPlatform);
    }
    if (state.onlyMatched) {
      list = list.filter((n) => n.matched_groups && n.matched_groups.length > 0);
    }
    if (state.onlyNew) {
      list = list.filter((n) => n.is_new);
    }
    if (q) {
      list = list.filter(
        (n) =>
          n.title.toLowerCase().includes(q) ||
          n.platform_name.toLowerCase().includes(q) ||
          (n.matched_groups || []).some((g) => g.toLowerCase().includes(q))
      );
    }

    if (state.sortBy === "rank") {
      list.sort((a, b) => a.best_rank - b.best_rank || b.weight - a.weight);
    } else if (state.sortBy === "count") {
      list.sort((a, b) => b.count - a.count || b.weight - a.weight);
    } else {
      list.sort((a, b) => b.weight - a.weight || a.best_rank - b.best_rank);
    }

    els.explorerMeta.textContent = `共篩選出 ${list.length} 條熱點新聞`;

    if (!list.length) {
      els.allNewsContainer.innerHTML = `<div class="empty-state">沒有符合篩選條件的新聞，請嘗試清空搜尋詞或更換平台。</div>`;
      els.loadMoreWrap.classList.add("hidden");
      return;
    }

    const slice = list.slice(0, state.visibleCount);
    els.allNewsContainer.innerHTML = slice.map((item, idx) => renderNewsRow(item, idx, true)).join("");

    if (list.length > state.visibleCount) {
      els.loadMoreWrap.classList.remove("hidden");
      els.loadMoreBtn.textContent = `顯示更多（尚餘 ${list.length - state.visibleCount} 條）`;
    } else {
      els.loadMoreWrap.classList.add("hidden");
    }
  }

  function renderTrendSvg() {
    const series = state.manifest.trend_series || [];
    if (!series.length) {
      els.trendChart.innerHTML = `<div class="empty-state">尚無足夠日期資料繪製走勢圖。</div>`;
      return;
    }

    const width = 760;
    const height = 220;
    const pad = { top: 20, right: 24, bottom: 34, left: 42 };
    const innerW = width - pad.left - pad.right;
    const innerH = height - pad.top - pad.bottom;

    const maxVal = Math.max(10, ...series.map((d) => d.total_news));
    const stepX = series.length > 1 ? innerW / (series.length - 1) : 0;

    const xAt = (i) => (series.length > 1 ? pad.left + i * stepX : pad.left + innerW / 2);
    const yAt = (v) => pad.top + innerH - (v / maxVal) * innerH;

    const totalPts = series.map((d, i) => `${xAt(i).toFixed(1)},${yAt(d.total_news).toFixed(1)}`).join(" ");
    const matchedPts = series.map((d, i) => `${xAt(i).toFixed(1)},${yAt(d.matched_news).toFixed(1)}`).join(" ");

    const gridLines = [0, 0.25, 0.5, 0.75, 1]
      .map((ratio) => {
        const y = pad.top + innerH * (1 - ratio);
        const val = Math.round(maxVal * ratio);
        return `
          <line x1="${pad.left}" y1="${y}" x2="${width - pad.right}" y2="${y}" stroke="currentColor" opacity="0.12" />
          <text x="${pad.left - 8}" y="${y + 4}" text-anchor="end" font-size="11" fill="currentColor" opacity="0.6">${val}</text>
        `;
      })
      .join("");

    const dotsAndLabels = series
      .map((d, i) => {
        const x = xAt(i);
        const yT = yAt(d.total_news);
        const yM = yAt(d.matched_news);
        return `
          <circle cx="${x}" cy="${yT}" r="4" fill="#818cf8">
            <title>${d.date} 全網收錄: ${d.total_news}</title>
          </circle>
          <circle cx="${x}" cy="${yM}" r="4" fill="#10b981">
            <title>${d.date} 關注詞命中: ${d.matched_news}</title>
          </circle>
          <text x="${x}" y="${height - 10}" text-anchor="middle" font-size="11" fill="currentColor" opacity="0.65">${escapeHtml(d.short_date)}</text>
        `;
      })
      .join("");

    const lineTotal = series.length > 1 ? `<polyline fill="none" stroke="#818cf8" stroke-width="2.5" points="${totalPts}" />` : "";
    const lineMatched = series.length > 1 ? `<polyline fill="none" stroke="#10b981" stroke-width="2.5" points="${matchedPts}" />` : "";

    els.trendChart.innerHTML = `
      <svg viewBox="0 0 ${width} ${height}" style="width:100%;max-height:240px;display:block;">
        ${gridLines}
        ${lineTotal}
        ${lineMatched}
        ${dotsAndLabels}
      </svg>
      <div style="display:flex;gap:16px;font-size:12px;color:var(--text-muted);margin-top:6px;">
        <span><span style="display:inline-block;width:10px;height:10px;border-radius:50%;background:#818cf8;margin-right:5px;"></span>全網收錄數</span>
        <span><span style="display:inline-block;width:10px;height:10px;border-radius:50%;background:#10b981;margin-right:5px;"></span>關注詞命中數</span>
      </div>
    `;
  }

  function renderInsightsTab() {
    renderTrendSvg();

    const platforms = state.dayData.platforms || [];
    const maxTotal = Math.max(1, ...platforms.map((p) => p.total_count));
    els.platformBars.innerHTML = platforms.length
      ? platforms
          .map((p) => {
            const totalPct = Math.round((p.total_count / maxTotal) * 100);
            const matchedPct = p.total_count ? Math.round((p.matched_count / p.total_count) * 100) : 0;
            return `
              <div class="bar-row">
                <div class="bar-label-row">
                  <strong>${escapeHtml(p.name)}</strong>
                  <span style="color:var(--text-muted);font-size:12px;">命中 ${p.matched_count} / 總計 ${p.total_count}</span>
                </div>
                <div class="bar-track">
                  <div class="bar-fill-total" style="width:${totalPct}%">
                    <div class="bar-fill-matched" style="width:${matchedPct}%"></div>
                  </div>
                </div>
              </div>
            `;
          })
          .join("")
      : `<div class="empty-state">暫無平台統計資料。</div>`;

    const cross = state.dayData.cross_platform_topics || [];
    els.crossPlatformList.innerHTML = cross.length
      ? cross
          .map((c) => {
            const link = safeUrl(c.top_url);
            const topTitle = link
              ? `<a href="${escapeHtml(link)}" target="_blank" rel="noopener noreferrer">${escapeHtml(c.top_title)}</a>`
              : escapeHtml(c.top_title);
            return `
              <div class="cross-item">
                <div class="cross-head">
                  <span>${escapeHtml(c.topic)}</span>
                  <span class="count-pill">${c.platform_count} 平台 · ${c.news_count} 條</span>
                </div>
                <div class="cross-platforms">${escapeHtml(c.platforms.join(" / "))}</div>
                <div class="cross-title">${topTitle}</div>
              </div>
            `;
          })
          .join("")
      : `<div class="empty-state">當日暫無同時跨越 2 個以上平台的關注主題。</div>`;

    const recentKw = state.manifest.top_keywords_recent || [];
    els.recentKeywordsList.innerHTML = recentKw.length
      ? recentKw
          .map(
            (kw, idx) => `
            <div class="kw-card">
              <div>
                <div class="kw-name">#${idx + 1} ${escapeHtml(kw.group_key)}</div>
                <div class="kw-meta">近 7 日出現 ${kw.days_appeared} 天</div>
              </div>
              <span class="count-pill">${kw.total_count} 條</span>
            </div>`
          )
          .join("")
      : `<div class="empty-state">尚無近 7 日關注詞統計。</div>`;
  }

  function renderArchitectureTab() {
    const cfg = state.manifest.config;
    els.configSummary.innerHTML = `
      <div class="cfg-row"><span>推播 / 統計模式</span><strong>${escapeHtml(cfg.mode)}</strong></div>
      <div class="cfg-row"><span>高排名門檻 (rank_threshold)</span><strong>Top ${cfg.rank_threshold}</strong></div>
      <div class="cfg-row"><span>排名權重 (rank_weight)</span><strong>${Math.round(cfg.weights.rank * 100)}%</strong></div>
      <div class="cfg-row"><span>頻次權重 (frequency_weight)</span><strong>${Math.round(cfg.weights.frequency * 100)}%</strong></div>
      <div class="cfg-row"><span>熱度權重 (hotness_weight)</span><strong>${Math.round(cfg.weights.hotness * 100)}%</strong></div>
      <div class="cfg-row"><span>關注詞組 / 過濾詞</span><strong>${cfg.word_group_count} 組 / ${cfg.filter_word_count} 詞</strong></div>
    `;

    els.configPlatforms.innerHTML = (cfg.platforms || [])
      .map((p) => `<span class="platform-tag">${escapeHtml(p.name)} <code>${escapeHtml(p.id)}</code></span>`)
      .join("");
  }

  async function loadDay(dateStr) {
    state.currentDate = dateStr;
    state.selectedPlatform = "ALL";
    state.visibleCount = PAGE_SIZE;

    const dates = state.manifest.dates || [];
    const idx = dates.findIndex((d) => d.date === dateStr);
    state.prevDayMeta = idx >= 0 && idx + 1 < dates.length ? dates[idx + 1] : null;

    const resp = await fetch(`./data/days/${encodeURIComponent(dateStr)}.json`, { cache: "no-cache" });
    if (!resp.ok) {
      throw new Error(`無法讀取 ${dateStr} 資料 (${resp.status})`);
    }
    state.dayData = await resp.json();

    els.sampleBanner.classList.toggle("hidden", !state.dayData.is_sample);
    renderKPIs();
    renderTopicsTab();
    renderPlatformPills();
    renderAllNewsList();
    renderInsightsTab();
    updateUrlParams();
  }

  function bindExplorerControls() {
    els.searchInput.addEventListener("input", (e) => {
      state.searchQuery = e.target.value;
      state.visibleCount = PAGE_SIZE;
      renderAllNewsList();
    });

    els.sortSelect.addEventListener("change", (e) => {
      state.sortBy = e.target.value;
      renderAllNewsList();
    });

    els.onlyMatchedToggle.addEventListener("change", (e) => {
      state.onlyMatched = e.target.checked;
      state.visibleCount = PAGE_SIZE;
      renderAllNewsList();
    });

    els.onlyNewToggle.addEventListener("change", (e) => {
      state.onlyNew = e.target.checked;
      state.visibleCount = PAGE_SIZE;
      renderAllNewsList();
    });

    els.loadMoreBtn.addEventListener("click", () => {
      state.visibleCount += PAGE_SIZE;
      renderAllNewsList();
    });

    els.dateSelect.addEventListener("change", async (e) => {
      await loadDay(e.target.value);
    });
  }

  async function bootstrap() {
    initTheme();
    bindTabs();
    bindExplorerControls();

    try {
      const resp = await fetch("./data/manifest.json", { cache: "no-cache" });
      if (!resp.ok) {
        throw new Error(`manifest.json 載入失敗 (${resp.status})`);
      }
      state.manifest = await resp.json();

      els.lastUpdated.textContent = `最後更新：${state.manifest.generated_at_display}`;
      els.footerVersion.textContent = `v${state.manifest.version}`;
      renderArchitectureTab();

      const dates = state.manifest.dates || [];
      if (!dates.length) {
        els.topicsContainer.innerHTML = `<div class="empty-state">尚未產生任何日期資料，請先執行 GitHub Actions 爬取。</div>`;
        return;
      }

      els.dateSelect.innerHTML = dates
        .map((d) => `<option value="${escapeHtml(d.date)}">${escapeHtml(d.date_label)}（${d.matched_news}/${d.total_news}）</option>`)
        .join("");

      const params = new URLSearchParams(window.location.search);
      const requestedDate = params.get("date");
      const requestedTab = params.get("tab");

      const initialDate = dates.some((d) => d.date === requestedDate) ? requestedDate : dates[0].date;
      els.dateSelect.value = initialDate;

      if (requestedTab && ["topics", "all", "insights", "architecture"].includes(requestedTab)) {
        setActiveTab(requestedTab);
      }

      await loadDay(initialDate);
    } catch (err) {
      els.lastUpdated.textContent = "載入失敗";
      els.topicsContainer.innerHTML = `<div class="empty-state">讀取靜態資料失敗：${escapeHtml(err.message)}</div>`;
    }
  }

  bootstrap();
})();
