# 經典遊戲競技場 Game Arena 2.0

經典遊戲，好友開戰！俄羅斯方塊、一般象棋、暗棋、五子棋、黑白棋、圍棋、貪食蛇、夾娃娃機、保齡球、打磚塊、踩地雷，支援單人、AI、同機雙人與好友連線，可安裝成 PWA 離線遊玩。

原生 HTML／CSS／JavaScript（ES Modules），不需打包工具；伺服器可跑在 Cloudflare Workers 或本機 Node。

| 遊戲 | 單人 | AI | 同機 | 好友連線 |
|---|---|---|---|---|
| 俄羅斯方塊 | 馬拉松／40 行／限時 | 簡單・普通・困難 | ✓ | ✓ |
| 一般象棋 | | 簡單・普通・困難・專家 | ✓ | ✓ |
| 暗棋 | | 簡單・普通・困難 | ✓ | ✓ |
| 五子棋（自由／標準／禁手） | | 簡單・普通・困難 | ✓ | ✓ |
| 黑白棋 | | 簡單・普通・困難・專家 | ✓ | ✓ |
| 圍棋 | 中國數子法、貼 7.5 目、9／13／19 路 | 簡單・普通・困難（限 9／13 路） | ✓ | ✓ |
| 貪食蛇 | 經典・穿牆・障礙（三段速度） | 簡單・普通・困難 | ✓ 同盤面 | ✓ 各自盤面 |
| 夾娃娃機 | 10 次機會，三種夾力 | | ✓ 輪流，各 5 次 | ✓ 相同佈置、各自操作 |
| 保齡球 | 十格標準計分，三種球道 | 簡單・普通・困難 | ✓ 每人一格輪流 | ✓ 各自打完十格比總分 |
| 打磚塊 | 十種關卡加 BOSS 關、六種道具、三種新磚塊，三種難度 | | ✓ 各玩一份，掉球換人 | ✓ 相同關卡、各自闖關比分數 |
| 踩地雷 | 初級・中級・高級・自訂・每日 | 搶地雷：簡單・普通・困難 | ✓ 搶地雷 | ✓ 搶地雷 |

## 本機啟動

需要 Node 20 以上。

```powershell
npm install
```

```powershell
npm start
```

開啟 http://localhost:3001（Windows 也可執行 `start.bat`）。同一區網的裝置可用 `http://電腦IP:3001` 連線，但非 HTTPS 環境沒有安裝與離線功能。

以 Cloudflare 本機模擬器執行：`npm run cf:dev`（http://localhost:8787）。

## 測試

| 指令 | 內容 |
|---|---|
| `npm test` | 單元與 WebSocket 整合測試（`WS_URL=ws://localhost:8787` 可改測 wrangler dev） |
| `npm run test:e2e` | 端到端測試（使用系統的 Microsoft Edge） |
| `npm run test:load` | 本機 5／10／25／50 房負載（禁止對正式站執行） |

## 部署到 Cloudflare

部署是**手動**的，推送到 GitHub 不會自動部署。

```powershell
npm test
```

```powershell
npm run cf:deploy
```

`wrangler` 會先執行 `scripts/build.js`，只把前端檔案輸出到 `dist/`。第一次使用需先 `npx wrangler login`。

部署後檢查：`/health` 回 `{"ok":true}`、首頁可開、兩台裝置能建房對戰。舊版頁面連到新伺服器時會提示重新整理。

## 回滾

```powershell
npx wrangler deployments list
```

```powershell
npx wrangler rollback
```

本版沒有新增 Durable Object migration（沿用 `Lobby` 類別與 `v1`），可直接回滾到前一版。回滾會中斷進行中的連線。已安裝 Service Worker 的使用者，下次開啟時會看到「有新版本可用」。

## 專案結構

```
index.html  manifest.webmanifest  sw.js   單一外殼與 PWA
css/        設計代幣、版面、元件、遊戲樣式
js/         app（路由）、pages、components、core、games、ai、multiplayer
shared/     規則與協議（瀏覽器、Node、Workers 共用）
server/     room-core.js（房間邏輯）、index.js（Node）
worker/     index.js（Cloudflare：一房一個 Durable Object）
scripts/    build、Service Worker 清單、圖示產生
tests/      unit、integration、e2e、load
docs/       稽核、架構、測試、進度、變更紀錄
```

## 操作（俄羅斯方塊）

玩家 1：← → 移動、↑／X 順時針、Z 逆時針、↓ 軟降、空白硬降、C 保留、P／Esc 暫停。
同機玩家 2：A D 移動、W 順時針、Q 逆時針、S 軟降、F 硬降、E 保留。
手機可選虛擬按鍵或手勢（設定頁）。
