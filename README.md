# 俄羅斯方塊 Tetris

支援單人、本地雙人、AI 對戰與**線上對戰**的瀏覽器俄羅斯方塊。

## 本機遊玩

```bash
# 安裝依賴並啟動（網頁 + WebSocket 同一埠）
npm install
npm start
```

瀏覽器開啟：**http://localhost:3001**

或使用 `start.bat`（Windows）。

---

## 部署到 Cloudflare

使用 **Cloudflare Workers**：靜態網頁由 Workers 提供，線上對戰由 Durable Object 處理，免費方案即可使用。請建立 **Workers** 專案，不要用 Pages（Pages 無法單獨執行線上對戰伺服器）。

### 方式 A：從電腦直接部署

```bash
npm install
npx wrangler login     # 開啟瀏覽器登入 Cloudflare
npm run cf:deploy
```

完成後會顯示網址，例如 `https://tetris.你的子網域.workers.dev`。

### 方式 B：連接 GitHub 自動部署

1. 先把程式推送到 GitHub
2. Cloudflare 後台 → **Workers & Pages** → **Create** → 匯入 GitHub repo
3. Worker 名稱填 `tetris`（需與 `wrangler.jsonc` 的 `name` 相同）
4. **Build command** 留空，**Deploy command** 使用 `npx wrangler deploy`

之後每次推送到 `main` 就會自動部署。

遊玩線上對戰時，兩位玩家開同一個網址，**伺服器位址留空**即可。

本機模擬 Cloudflare 環境：`npm run cf:dev`，開啟 http://localhost:8787

---

## 專案結構

```
Tetris/
├── index.html          # 遊戲頁面
├── css/ js/            # 前端
├── server/index.js     # HTTP + WebSocket 伺服器（本機遊玩用）
├── worker/index.js     # Cloudflare 版伺服器（訊息格式需與 server/ 同步）
├── scripts/build.js    # 產生 dist/ 供 Cloudflare 發佈
├── wrangler.jsonc      # Cloudflare 部署設定
├── package.json        # 指令與依賴
└── start.bat           # Windows 本機啟動
```

## 操作

**玩家 1：** ← → 移動 · ↑ 旋轉 · ↓ 軟降 · 空白 硬降 · C 保留  

線上對戰僅需玩家 1 按鍵（對手在遠端操作）。
