# TrendRadar Edge（Cloudflare Worker 免費零伺服器版）

徹底脫離 GitHub Actions，全部跑喺 **Cloudflare Workers 免費額度**（每日 10 萬次請求 + Cron 排程 + KV 儲存 + 內建 Workers AI）：

- **第一階段（即開即用）**：多來源採集（🇭🇰 香港新聞 RSS ＋ 🌍 海外英文科技／財經 RSS ＋ 🔥 NewsNow 熱榜）→ 精準關鍵字規則過濾 → **AI 重點精華摘要** → **Telegram Bot 自動推播**（帶 7 日 KV 去重，唔會重複洗版）。
- **第二階段（已內建同一 Worker）**：直接打開 Worker 網址即可瀏覽 **AI 每日情報看板**，支援日期切換、🇭🇰/🌍/🔥 來源篩選、關注主題與深淺色模式。

---

## 5 分鐘上線步驟

### 1. 準備 Telegram Bot（約 1 分鐘）
1. 喺 Telegram 搵 `@BotFather` → 發送 `/newbot` → 攞到 **`TELEGRAM_BOT_TOKEN`**。
2. 搵 `@userinfobot`（或者向你嘅 Bot 發一條訊息後訪問 `https://api.telegram.org/bot<TOKEN>/getUpdates`）→ 攞到 **`TELEGRAM_CHAT_ID`**。

### 2. 建立 Cloudflare KV 並部署 Worker
```bash
cd cloudflare-worker
npx wrangler login

# 建立免費 KV Namespace
npx wrangler kv namespace create TREND_KV
```
把指令輸出嘅 `id` 貼入 `wrangler.toml` 嘅 `id = "REPLACE_WITH_YOUR_KV_NAMESPACE_ID"`。

### 3. 設定私密憑證（Secrets）
```bash
npx wrangler secret put TELEGRAM_BOT_TOKEN
npx wrangler secret put TELEGRAM_CHAT_ID

# 建議設定手動觸發密碼（防止外人隨便 POST /api/trigger）
npx wrangler secret put TRIGGER_SECRET

# （可選）如果想用自己嘅 OpenAI / Gemini / DeepSeek 代替 Cloudflare 內建免費 Workers AI：
# npx wrangler secret put AI_API_KEY
# 並在 wrangler.toml [vars] 補加 AI_API_BASE 與 AI_MODEL
```

### 4. 部署上線並即刻測試
```bash
npx wrangler deploy
```
部署成功後會得到你專屬網址（例如 `https://trendradar-edge.<your-name>.workers.dev`）：

1. **測試 Telegram 推播 ＋ AI 精華 ＋ 寫入看板數據**：
   ```bash
   curl -X POST "https://trendradar-edge.<your-name>.workers.dev/api/trigger" \
     -H "Authorization: Bearer <你設定的 TRIGGER_SECRET>"
   ```
2. **睇網頁看板（Phase 2）**：直接喺瀏覽器打開 `https://trendradar-edge.<your-name>.workers.dev/`！
3. 把呢條網址填返入 `wrangler.toml` 嘅 `DASHBOARD_URL` 再 `npx wrangler deploy` 一次，之後每條 Telegram 推播底部都會附帶直達看板按鈕。

---

## 自訂資料來源與關注詞
直接編輯 [`src/config.js`](./src/config.js)：
- `SOURCES.hkRss`：加減香港媒體 RSS
- `SOURCES.globalRss`：加減海外英文 RSS（如 Hacker News、TechCrunch、The Verge、CNBC、BBC）
- `SOURCES.newsnow`：加減內地熱榜平台
- `KEYWORD_GROUPS`：自訂你嘅投資／競品／行業詞組（支援 `normal` 普通詞、`required` 必須詞、`exclude` 排除詞）
