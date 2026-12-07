/**
 * 水軍 / 領風向 / 公關軟文風險分析引擎（Layer 1：規則＋跨來源交叉驗證）
 *
 * 設計原則：
 * - 僅憑標題與榜單特徵無法 100% 斷定「必然係水軍」，因此輸出「風險等級 + 可解釋觸發信號」。
 * - 結合四個維度：
 *   1. 商業導流／贊助廣告特徵
 *   2. 公關吹捧／誇張營銷話術
 *   3. 情緒煽動／引戰／帶風向句式
 *   4. 跨來源交叉驗證（商業熱搜單平台孤島高排位 vs 多獨立媒體共振）
 */

const SOURCE_TIER = {
  // 公營媒體／專業財經／強編輯審核
  "rthk-local": "credible",
  "rthk-finance": "credible",
  "rthk-international": "credible",
  "rthk-greaterchina": "credible",
  "mingpao-ins": "credible",
  "nhk-news": "credible",
  "yonhap-econ": "credible",
  "nikkei-asia": "credible",
  "arstechnica": "credible",
  "bbc-world": "credible",
  "cnbc-markets": "credible",
  "wallstreetcn-hot": "credible",
  "cls-hot": "credible",
  "thepaper": "credible",
  // 科技媒體與社群討論（偶有品牌公關稿或帶風向帖）
  hackernews: "community",
  techcrunch: "community",
  theverge: "community",
  zhihu: "community",
  // 商業化熱搜榜（買榜、公關熱搜、水軍衝榜高發區）
  weibo: "commercial_hotlist",
  baidu: "commercial_hotlist",
  douyin: "commercial_hotlist",
  toutiao: "commercial_hotlist",
};

// 1. 明確商業促銷 / 贊助 / 帶貨導流詞
const AD_PROMO_PATTERNS = [
  { re: /(限時|限时)(特惠|優惠|优惠|折扣|秒殺|秒杀|搶購|抢购|免費|免费)/i, weight: 40, label: "促銷導流話術" },
  { re: /(免費領|免费领|領券|领券|立減|立减|買一送一|买一送一|福利放送|官方旗艦店|官方旗舰店)/i, weight: 45, label: "帶貨/折扣廣告" },
  { re: /\b(sponsored|partner content|advertorial|promo code|black friday deal|cyber monday|best deals?)\b/i, weight: 50, label: "英文贊助/促銷軟文" },
  { re: /(開售即售罄|开售即售罄|爆單|爆单|預約破|预约破|銷量冠軍|销量冠军|賣爆了|卖爆了)/i, weight: 32, label: "銷量造勢話術" },
];

// 2. 品牌公關吹捧 / 軟文句式
const PR_HYPE_PATTERNS = [
  { re: /(遙遙領先|遥遥领先|吊打|碾壓|碾压|天花板|史詩級|史诗级|劃時代|划时代|顛覆行業|颠覆行业|定義新標準|定义新标准)/i, weight: 30, label: "誇大公關吹捧詞" },
  { re: /(重磅來襲|重磅来袭|震撼發布|震撼发布|驚豔亮相|惊艳亮相|神機|神机|閉眼入|闭眼入|必買|必买|真香)/i, weight: 28, label: "營銷種草話術" },
  { re: /(全面超越|完勝|完胜|降維打擊|降维打击|重新定義|重新定义|最強旗艦|最强旗舰)/i, weight: 26, label: "拉踩/捧一踩一話術" },
];

// 3. 情緒煽動 / 帶風向 / 引戰標題黨
const NARRATIVE_BAIT_PATTERNS = [
  { re: /(全網沸騰|全网沸腾|徹底坐不住|彻底坐不住|慌了|急了|破防了|怒了|氣炸|气炸|看哭了|嚇傻|吓傻)/i, weight: 28, label: "情緒煽動/引戰詞" },
  { re: /(震驚|震惊|萬萬沒想到|万万没想到|終於曝光|终于曝光|真相令人|內幕曝光|内幕曝光|99%的人不知道)/i, weight: 26, label: "標題黨懸念誘導" },
  { re: /^(為什麼|为什么|為何|为何).{0,18}(都在|越來越多人|越来越多人|紛紛放棄|纷纷放弃|寧願|宁愿)/i, weight: 32, label: "問句式帶風向" },
  { re: /(你還會買|你还会买|你支持嗎|你支持吗|怎麼看|怎么看|憑什麼|凭什么).{0,6}[？?]$/i, weight: 20, label: "挑動立場對立問句" },
];

// 4. 明顯品牌/商業主體提及（與商業熱搜孤島結合時提高權重）
const COMMERCIAL_ENTITY_RE =
  /(華為|华为|小米|蘋果|苹果|iphone|比亞迪|比亚迪|特斯拉|tesla|理想|蔚來|蔚来|小鵬|小鹏|oppo|vivo|榮耀|荣耀|京東|京东|淘寶|淘宝|拼多多|美團|美团|字節|字节|騰訊|腾讯|阿里|百度|星巴克|瑞幸|泡泡瑪特|蜜雪|胖東來|胖东来|車企|车企|手機|手机|新機|新机)/i;

/**
 * 抽取標題內核心關鍵詞（中文字雙字詞與英文單詞），用於跨來源共振比對
 */
function extractSignatureTokens(title) {
  const clean = String(title || "")
    .toLowerCase()
    .replace(/[^\u4e00-\u9fff0-9a-z]+/g, " ")
    .trim();

  const tokens = new Set();
  // English / numeric words length >= 3
  for (const w of clean.split(/\s+/)) {
    if (/^[a-z0-9]{3,}$/.test(w)) {
      tokens.add(w);
    }
  }
  // Chinese bigrams
  const zhChunks = clean.match(/[\u4e00-\u9fff]{2,}/g) || [];
  for (const chunk of zhChunks) {
    for (let i = 0; i < chunk.length - 1; i++) {
      tokens.add(chunk.slice(i, i + 2));
    }
  }
  return tokens;
}

function tokenOverlapRatio(setA, setB) {
  if (!setA.size || !setB.size) return 0;
  let shared = 0;
  for (const t of setA) {
    if (setB.has(t)) shared += 1;
  }
  return shared / Math.min(setA.size, setB.size);
}

/**
 * 為整批當日新聞計算真實性與帶風向風險評級
 */
export function analyzeBatchAuthenticity(allNews) {
  if (!Array.isArray(allNews) || allNews.length === 0) return allNews;

  // Precompute tokens for cross-source corroboration
  const tokenCache = allNews.map((item) => extractSignatureTokens(item.title));

  return allNews.map((item, idx) => {
    const title = item.title || "";
    const tier = SOURCE_TIER[item.platformId] || "community";
    let score = 0;
    const reasons = [];

    // 1. Pattern checks
    for (const rule of AD_PROMO_PATTERNS) {
      if (rule.re.test(title)) {
        score += rule.weight;
        reasons.push(rule.label);
      }
    }
    for (const rule of PR_HYPE_PATTERNS) {
      if (rule.re.test(title)) {
        score += rule.weight;
        reasons.push(rule.label);
      }
    }
    for (const rule of NARRATIVE_BAIT_PATTERNS) {
      if (rule.re.test(title)) {
        score += rule.weight;
        reasons.push(rule.label);
      }
    }

    // Excessive punctuation (e.g. multiple exclamation/question marks)
    if (/[！!]{2,}|[？?]{2,}|[！!].*[？?]/.test(title)) {
      score += 12;
      reasons.push("過度誇張標點");
    }

    // 2. Cross-source corroboration check
    const myTokens = tokenCache[idx];
    const corroboratedPlatforms = new Set([item.platformId]);
    let hasCredibleCorroboration = tier === "credible";

    for (let j = 0; j < allNews.length; j++) {
      if (j === idx) continue;
      const other = allNews[j];
      if (other.platformId === item.platformId) continue;
      const overlap = tokenOverlapRatio(myTokens, tokenCache[j]);
      if (overlap >= 0.42) {
        corroboratedPlatforms.add(other.platformId);
        if (SOURCE_TIER[other.platformId] === "credible") {
          hasCredibleCorroboration = true;
        }
      }
    }

    const crossSourceCount = corroboratedPlatforms.size;

    // 3. Single-platform commercial hotlist anomaly (common for paid trending spots / astroturfing)
    const isCommercialHotlist = tier === "commercial_hotlist";
    const mentionsBrand = COMMERCIAL_ENTITY_RE.test(title);
    const isHighRank = (item.bestRank || 99) <= 8;

    if (isCommercialHotlist && crossSourceCount === 1 && mentionsBrand && isHighRank) {
      score += 24;
      reasons.push("商業熱搜單平台孤島高排位（無獨立媒體同步報導）");
    } else if (isCommercialHotlist && crossSourceCount === 1 && score >= 20) {
      score += 15;
      reasons.push("僅見於單一商業熱搜榜");
    }

    // 4. Credibility dampening if corroborated by multiple sources / credible outlets
    if (crossSourceCount >= 2 && hasCredibleCorroboration) {
      score = Math.max(0, score - 25);
    } else if (tier === "credible" && score < 35) {
      score = Math.max(0, score - 15);
    }

    score = Math.min(100, Math.round(score));

    // Deduplicate reasons
    const uniqueReasons = Array.from(new Set(reasons));

    let level = "normal";
    let label = "正常";
    if (score >= 60) {
      level = "high_risk";
      label = "高風險：疑似廣告／買榜造勢";
    } else if (score >= 30) {
      level = "caution";
      label = "留意：疑似公關軟文／帶風向";
    } else if (crossSourceCount >= 2 && hasCredibleCorroboration) {
      level = "verified";
      label = `多源交叉驗證（${crossSourceCount} 來源）`;
    }

    return {
      ...item,
      authenticity: {
        score,
        level,
        label,
        sourceTier: tier,
        crossSourceCount,
        reasons: uniqueReasons,
      },
    };
  });
}
