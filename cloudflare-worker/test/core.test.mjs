import test from "node:test";
import assert from "node:assert/strict";

import { parseRssOrAtom } from "../src/collectors.js";
import {
  matchKeywordGroups,
  classifyIncident,
  calculateWeight,
  aggregateDayData,
  fingerprintNews,
} from "../src/matcher.js";
import { formatTelegramMessages, buildDashboardKeyboard } from "../src/telegram.js";
import { selectDigestFocusItems } from "../src/ai.js";
import { translateCollectedItems } from "../src/translator.js";
import { buildStorylines } from "../src/storylines.js";
import { analyzeBatchAuthenticity } from "../src/authenticity.js";
import { renderDashboardHtml } from "../src/dashboard.js";
import { KEYWORD_GROUPS, GLOBAL_FILTER_WORDS, INCIDENT_RULES, WEIGHT_CONFIG } from "../src/config.js";

test("parseRssOrAtom parses both RSS 2.0 and Atom feeds cleanly", () => {
  const rssXml = `
    <rss version="2.0"><channel>
      <item>
        <title><![CDATA[港交所公佈新 AI 交易系統]]></title>
        <link>https://rthk.hk/news/1</link>
        <pubDate>Fri, 04 Dec 2026 08:00:00 +0800</pubDate>
      </item>
    </channel></rss>`;
  const rssItems = parseRssOrAtom(rssXml, {
    id: "rthk-finance",
    name: "香港電台・財經",
    category: "hk",
    limit: 10,
  });
  assert.equal(rssItems.length, 1);
  assert.equal(rssItems[0].title, "港交所公佈新 AI 交易系統");
  assert.equal(rssItems[0].url, "https://rthk.hk/news/1");
  assert.equal(rssItems[0].category, "hk");

  const atomXml = `
    <feed xmlns="http://www.w3.org/2005/Atom">
      <entry>
        <title>OpenAI launches next-gen reasoning model</title>
        <link rel="alternate" href="https://theverge.com/post/1" />
        <published>2026-12-04T00:00:00Z</published>
      </entry>
    </feed>`;
  const atomItems = parseRssOrAtom(atomXml, {
    id: "theverge",
    name: "The Verge",
    category: "global",
    limit: 10,
  });
  assert.equal(atomItems.length, 1);
  assert.equal(atomItems[0].url, "https://theverge.com/post/1");
});

test("matchKeywordGroups avoids short-word false positives and honors excludes", () => {
  // "said" should NOT match "ai"
  assert.deepEqual(matchKeywordGroups("Minister said policy stays firm", KEYWORD_GROUPS, GLOBAL_FILTER_WORDS), []);
  // Real AI headline matches
  assert.ok(matchKeywordGroups("OpenAI & NVIDIA announce new AI cluster", KEYWORD_GROUPS, GLOBAL_FILTER_WORDS).includes("AI 模型與算力"));
  // Exclude word "gai" blocks match
  assert.deepEqual(matchKeywordGroups("gai 演唱會 AI 舞台", KEYWORD_GROUPS, GLOBAL_FILTER_WORDS), []);
  // Global filter word blocks match
  assert.deepEqual(matchKeywordGroups("港交所 抽獎 活動", KEYWORD_GROUPS, GLOBAL_FILTER_WORDS), []);
});

test("aggregateDayData deduplicates against sentIndex and formats Telegram messages safely", () => {
  const item1 = {
    title: "港交所與 NVIDIA 合作推進 AI 結算",
    url: "https://rthk.hk/1",
    rank: 1,
    platformId: "rthk-finance",
    platformName: "香港電台・財經",
    category: "hk",
  };
  const item2 = {
    title: "OpenAI announces new Agent SDK",
    url: "https://techcrunch.com/1",
    rank: 2,
    platformId: "techcrunch",
    platformName: "TechCrunch",
    category: "global",
  };

  const sentIndex = {
    [fingerprintNews(item1.platformId, item1.title)]: Date.now(),
  };

  const { dayRecord, newlyMatchedItems } = aggregateDayData({
    dateStr: "2026-12-04",
    timeLabel: "08:00",
    collectedItems: [item1, item2],
    sourceStats: [
      { id: "rthk-finance", name: "香港電台・財經", category: "hk", count: 1, ok: true },
      { id: "techcrunch", name: "TechCrunch", category: "global", count: 1, ok: true },
    ],
    failedSources: [],
    existingDay: null,
    sentIndex,
    keywordGroups: KEYWORD_GROUPS,
    globalFilterWords: GLOBAL_FILTER_WORDS,
    weightConfig: WEIGHT_CONFIG,
  });

  assert.equal(newlyMatchedItems.length, 1);
  assert.equal(newlyMatchedItems[0].platformId, "techcrunch");
  assert.equal(dayRecord.summary.matchedNews, 2);

  dayRecord.aiDigest = {
    provider: "test",
    model: "llama",
    text: "【一句話總覽】港股與全球科技焦點同步升溫。\n【⚠️ 疑似公關軟文／買榜／帶風向排查】今日全網焦點未見明顯買榜異常。",
  };
  const focusItems = selectDigestFocusItems(dayRecord, { pushMode: "daily" });
  assert.equal(focusItems.length, 2);

  const msgs = formatTelegramMessages({
    dayRecord,
    focusItems,
    pushMode: "daily",
  });
  assert.equal(msgs.length, 1);
  assert.ok(msgs[0].includes("每日全網熱點 AI 摘要"));
  assert.ok(msgs[0].includes("港股與全球科技焦點同步升溫"));
  // Should ONLY send AI summary, not raw long headline list
  assert.ok(!msgs[0].includes("【港股・美股・宏觀財經】"));

  const kb = buildDashboardKeyboard("https://trendradar-edge.kcsolve.workers.dev/");
  assert.equal(kb.inline_keyboard[0][0].url, "https://trendradar-edge.kcsolve.workers.dev/");
});

test("analyzeBatchAuthenticity flags commercial astroturfing/ads and verifies multi-source news", () => {
  const sample = [
    {
      title: "某品牌新機遙遙領先全面超越！全網沸騰限時開搶！！",
      platformId: "weibo",
      platformName: "微博熱搜",
      bestRank: 2,
      category: "cn",
    },
    {
      title: "為什麼越來越多人放棄舊款手機？",
      platformId: "zhihu",
      platformName: "知乎熱榜",
      bestRank: 5,
      category: "cn",
    },
    {
      title: "美聯儲維持利率不變 關注通脹回落步伐",
      platformId: "rthk-finance",
      platformName: "香港電台・財經",
      bestRank: 1,
      category: "hk",
    },
    {
      title: "美聯儲宣布維持利率不變 市場關注通脹回落步伐",
      platformId: "wallstreetcn-hot",
      platformName: "華爾街見聞",
      bestRank: 2,
      category: "cn",
    },
  ];

  const analyzed = analyzeBatchAuthenticity(sample);
  assert.equal(analyzed[0].authenticity.level, "high_risk");
  assert.ok(analyzed[0].authenticity.score >= 60);
  assert.ok(analyzed[0].authenticity.reasons.length >= 2);

  assert.equal(analyzed[1].authenticity.level, "caution");
  assert.ok(analyzed[1].authenticity.reasons.includes("問句式帶風向"));

  assert.equal(analyzed[2].authenticity.level, "verified");
  assert.equal(analyzed[2].authenticity.crossSourceCount, 2);
});

test("classifyIncident isolates accidents/disasters/casualties and ignores figurative metaphors", () => {
  const hkFire = classifyIncident("香港九龍灣工廠大廈三級火警 兩人送院不治", INCIDENT_RULES);
  assert.equal(hkFire.isIncident, true);
  assert.ok(hkFire.subtypes.includes("意外／火警／交通"));
  assert.ok(hkFire.subtypes.includes("人身事故／傷亡／治安"));

  const quake = classifyIncident("6.8 magnitude earthquake hits coastal region, tsunami warning issued", INCIDENT_RULES);
  assert.equal(quake.isIncident, true);
  assert.ok(quake.subtypes.includes("自然災害"));

  // Figurative / non-incident metaphors should NOT be classified as accidents
  assert.equal(classifyIncident("賀歲電影票房爆炸突破十億", INCIDENT_RULES).isIncident, false);
  assert.equal(classifyIncident("Tech giant CEO fired after board dispute", INCIDENT_RULES).isIncident, false);

  // Verify Telegram separates incident section without duplicating into regular keyword groups
  const { dayRecord } = aggregateDayData({
    dateStr: "2026-12-04",
    timeLabel: "08:00",
    collectedItems: [
      {
        title: "香港吐露港發生嚴重交通意外 兩人重傷",
        url: "https://rthk.hk/99",
        rank: 1,
        platformId: "rthk-local",
        platformName: "香港電台・本地",
        category: "hk",
      },
    ],
    sourceStats: [{ id: "rthk-local", name: "香港電台・本地", category: "hk", count: 1, ok: true }],
    failedSources: [],
    existingDay: null,
    sentIndex: {},
    keywordGroups: KEYWORD_GROUPS,
    globalFilterWords: GLOBAL_FILTER_WORDS,
    incidentRules: INCIDENT_RULES,
    weightConfig: WEIGHT_CONFIG,
  });

  assert.equal(dayRecord.summary.incidentNews, 1);
  // Incident should stay separated from main AI summary digest
  assert.equal(selectDigestFocusItems(dayRecord, { pushMode: "daily" }).length, 0);

  // Dashboard places 意外／災難／事故 tab LAST and includes original-text toggle UI
  const html = renderDashboardHtml();
  assert.ok(html.indexOf('data-tab="flagged"') < html.indexOf('data-tab="incidents"'));
  assert.ok(html.includes("data-toggle-orig"));
  assert.ok(html.includes("英文橋接"));
});

test("translateCollectedItems bridges non-English via English to Traditional Chinese and reuses cache", async () => {
  let aiCalls = 0;
  const mockEnv = {
    ENABLE_TRANSLATION: "true",
    AI: {
      async run(model, payload) {
        aiCalls += 1;
        const input = JSON.parse(payload.messages[1].content);
        if (input[0].lang === "ja") {
          return {
            response: JSON.stringify([
              { i: 0, en: "Bank of Japan considers rate hike amid weak yen", zh: "日圓疲弱之際日本央行考慮加息" },
            ]),
          };
        }
        return {
          response: JSON.stringify([
            { i: 0, zh: "輝達公布新一代 AI 晶片架構" },
          ]),
        };
      },
    },
  };

  const sample = [
    { title: "日銀 利上げ検討 円安受け", platformId: "nhk-news", platformName: "NHK 日本放送", category: "global", lang: "ja", rank: 1 },
    { title: "NVIDIA unveils next-gen AI chip", platformId: "arstechnica", platformName: "Ars Technica", category: "global", lang: "en", rank: 2 },
    { title: "恒指低開75點", platformId: "rthk-finance", platformName: "香港電台・財經", category: "hk", lang: "zh", rank: 1 },
  ];

  const first = await translateCollectedItems(mockEnv, sample, {});
  assert.equal(aiCalls, 2);
  assert.equal(first.items[0].title, "日圓疲弱之際日本央行考慮加息");
  assert.equal(first.items[0].englishTitle, "Bank of Japan considers rate hike amid weak yen");
  assert.equal(first.items[0].originalTitle, "日銀 利上げ検討 円安受け");
  assert.equal(first.items[0].translated, true);
  assert.equal(first.items[1].title, "輝達公布新一代 AI 晶片架構");
  assert.equal(first.items[2].translated, false);

  // Translated Japanese news now matches Traditional Chinese finance keyword group!
  const { dayRecord } = aggregateDayData({
    dateStr: "2026-12-05",
    timeLabel: "09:50",
    collectedItems: first.items,
    sourceStats: [],
    failedSources: [],
    existingDay: null,
    sentIndex: {},
    keywordGroups: KEYWORD_GROUPS,
    globalFilterWords: GLOBAL_FILTER_WORDS,
    incidentRules: INCIDENT_RULES,
    weightConfig: WEIGHT_CONFIG,
  });
  const nhkItem = dayRecord.allNews.find((i) => i.platformId === "nhk-news");
  assert.ok(nhkItem.matchedGroups.includes("港股・美股・宏觀財經"));

  // Second run reuses trans_cache with 0 AI calls!
  aiCalls = 0;
  const second = await translateCollectedItems(mockEnv, sample, first.updatedCache);
  assert.equal(aiCalls, 0);
  assert.equal(second.stats.cachedHits, 2);
  assert.equal(second.items[0].title, "日圓疲弱之際日本央行考慮加息");
});

test("buildStorylines groups same-protagonist follow-ups and collapses multi-day carryovers", () => {
  const day1 = {
    date: "2026-12-05",
    allNews: [
      { fp: "nv1", title: "黃仁勳出席美國參議院聽證會回應晶片出口", platformName: "華爾街見聞", category: "cn", weight: 20 },
      { fp: "carry1", title: "NSA建議立即轉換為量子安全加密", platformName: "Ars Technica", category: "global", weight: 12 },
    ],
  };
  const day2 = {
    date: "2026-12-07",
    allNews: [
      { fp: "nv2", title: "美司法部長：沒證據表明Nvidia或黃仁勳涉嫌犯罪", platformName: "香港電台・國際", category: "hk", weight: 18 },
      { fp: "carry1", title: "NSA建議立即轉換為量子安全加密", platformName: "Ars Technica", category: "global", weight: 12 },
      { fp: "cyb2", title: "量子加密成為全球網絡安全焦點", platformName: "BBC World", category: "global", weight: 14 },
    ],
  };

  const result = buildStorylines([day2, day1]);
  assert.equal(result.latestDate, "2026-12-07");
  assert.equal(result.stats.latestNewStories, 2);
  assert.equal(result.stats.latestCarryover, 1);

  const nv = result.storylines.find((s) => s.id === "nvidia");
  assert.ok(nv);
  assert.equal(nv.statusType, "evolving");
  assert.equal(nv.newTodayCount, 1);
  assert.equal(nv.timeline[0].relation, "new_followup");
  assert.equal(nv.timeline[1].relation, "past");

  const cyb = result.storylines.find((s) => s.id === "cyber-quantum");
  assert.ok(cyb);
  const carryNode = cyb.timeline.find((n) => n.fp === "carry1");
  assert.equal(carryNode.relation, "carryover");
  assert.equal(carryNode.daysPersisted, 2);
});




