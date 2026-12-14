# 改版前稽核（Phase 0）

> 本文描述改版前（commit 843d1cd）的狀態；修正情形見 CHANGELOG.md 與 PROGRESS.md。

基準版本：`843d1cd`（main）。稽核方式：逐檔閱讀全部原始碼、`node scripts/build.js`、Node 單元／協議測試、Microsoft Edge（Playwright）於 320／360／768／1440px 實測。行號均指基準版本。

## 1. 功能現況

| 遊戲 | 單人 | 同機 | AI | 線上 | 主要問題 |
|---|---|---|---|---|---|
| 俄羅斯方塊 | ✔ | ✔ | ✔（3 級） | ✔ | Hold 完全失效；再戰流程壞掉 |
| 一般象棋 | — | ✔ | ✔（3 級） | ✔ | 炮可不隔子吃子 |
| 暗棋 | — | ✔ | ✔（3 級） | ✔ | 顏色可由位置推知、資訊外洩、吃王後不同步 |
| 五子棋 | — | ✔ | ✔（3 級） | ✔ | 線上對手看不到致勝手 |
| 黑白棋 | — | ✔ | ✔（3 級） | ✔ | 線上跳過回合時不同步 |
| 踩地雷 | ✔（初／中／高） | — | — | — | 高級盤面在手機上擠成約 10px，無法操作 |

## 2. 缺陷（已實證）

### 嚴重
| # | 問題 | 證據 |
|---|---|---|
| A1 | **Hold 無法使用**：`Player.reset()` 的 `this.hold = null` 覆蓋了同名方法 `hold()` | `js/player.js:30` 與 `:131`；測試與瀏覽器皆得 `player.hold is not a function` |
| A2 | **象棋炮走法錯誤**：炮先以「車」的規則產生走步（含直接吃子） | `js/chess/xiangqi.js:109-111`；開局紅方合法步測試失敗、炮直接吃子測試失敗 |
| A3 | **五子棋線上終局不同步**：僅在換手時送出狀態，致勝手不換手 | `js/gomoku/gomoku-app.js` `afterPly`；瀏覽器實測：房主「黑方連五獲勝」，對手仍「等待對手」且少一子 |
| A4 | 黑白棋對手無棋可下時（回合不變）同樣不送出狀態 | `js/othello/othello-app.js` `afterPly` |
| A5 | 暗棋吃掉將／帥時直接結束、不換手，因此線上對手收不到 | `js/chess/dark-chess.js:280-285` + `chess-app.js:157` |
| A6 | **暗棋開局可由位置得知顏色**：雙方只在自己半場內洗牌 | `dark-chess.js:42-61`；測試失敗 |
| A7 | 暗棋移到「己方暗棋」上，該棋憑空消失 | `dark-chess.js:216-228`；測試失敗 |
| A8 | **暗棋資訊外洩**：種子與完整盤面送到雙方；DOM 上的暗子帶 `red`/`black` class；AI 依真實身分模擬 | `chess-online.js:126-142`、`chess-ui.js`、`chess-ai.js` `pickDarkMove` |
| A9 | **XSS**：對手送來的 `score`/`lines` 未檢查即進 `innerHTML` | `player.js:219-229` → `game.js:364-369` |
| A10 | **Node 版可讀取任意專案檔案**（含 `.git/config`），且綁定 `0.0.0.0` | `server/index.js:69-92`；實測 `/.git/config` 回 200（Cloudflare 版回 404，正式站不受影響） |
| A11 | Node 版收到文字 `null` 即整個程序當掉 | `server/index.js:106` `msg.type`；協議測試 ECONNREFUSED |

### 中等
- B1 線上房間**沒有遊戲類型**：方塊玩家可加入象棋房（協議測試失敗）。
- B2 回合制遊戲完全信任客戶端：任一端可送任意盤面；任一方可單方面「重開」。
- B3 斷線即解散房間，無重連；重新整理等於放棄。
- B4 無訊息大小／頻率限制、無 Origin 檢查、房號可無限嘗試。
- B5 方塊線上「再玩一次」只回選單且不離開房間，選單與大廳同時顯示（`online.js:99-105`）。
- B6 硬降直接呼叫 `processLock`，倒數期間也能落下（`main.js` `handleKeyDown`、觸控 press）。
- B7 倒數中離開再開單人模式，`countdown` 未歸零（`game.js:start`）。
- B8 視窗失焦後 keyup 遺失，連移／軟降卡住。
- B9 全域攔截方向鍵與空白鍵（`main.js:947-951`），輸入框與按鈕的鍵盤操作受影響。
- B10 大廳按鈕事件綁兩次（`bindClick` 與 `setupHubDelegation`）。
- B11 規則視窗開啟時遊戲不暫停；Modal 無焦點管理。
- B12 所有 AI 在主執行緒；象棋 AI 只看一步，難度差異僅在失誤率。
- B13 俄羅斯方塊無 SRS、無 Lock Delay、DAS/ARR 固定。
- B14 對手離開後棋盤仍可操作，大廳面板疊在遊戲畫面上。
- B15 `canCapture` 實際為「攻方 ≥ 守方即吃」，規則說明卻寫同級互毀。

## 3. 版面與無障礙（瀏覽器實測）
- 320px：象棋、暗棋出現水平捲動；雙人方塊 320／360px 寬達 384／385px，右側被裁切，雙人觸控面板幾乎蓋住整個棋盤。
- 觸控目標遠低於 44px：五子棋 18–19px、踩地雷高級約 10–22px、象棋 32px、暗棋 35px。
- 無偏好設定、無 reduced-motion、狀態幾乎只靠顏色、棋格缺可讀的 aria-label。
- favicon 缺檔（console 404）。外部 Google Fonts 阻塞首屏且離線不可用。

## 4. 架構
- `main.js`（951 行）集中畫面切換、事件與輸入；各控制器以 `document.getElementById(...).classList` 手動隱藏彼此畫面。
- 三個回合制線上控制器幾乎相同但行為分歧（即 A3–A5 的成因）。
- 四份幾乎一樣的選單 CSS；`.cn-menu-title` 定義在 `chess.css` 卻被全站使用。
- Node 版與 Workers 版各自實作房間邏輯，已出現差異（Node 不離開舊房、可加入自己的房間）。
- 無任何測試。
- Cloudflare：單一 `lobby` Durable Object 承載所有房間，每則訊息以 `getWebSockets()` 線性掃描。

## 5. 資源釋放
AI `setTimeout`、踩地雷計時器、rAF 有停止；但方塊倒數的 `setTimeout` 未清、DAS 計時器僅在部分離開路徑清除、`net` 訂閱僅建立一次（未洩漏）。

## 6. Cloudflare Workers 免費方案（官方文件，頁面更新日 2026-11～12）
| 項目 | 額度 |
|---|---|
| Worker 請求 | 100,000／日（UTC 換日） |
| Durable Object 請求 | 100,000／日；WebSocket 進站訊息 20:1 計費，出站不計 |
| Duration | 13,000 GB-s／日；Hibernation 閒置不計 |
| SQLite 讀／寫列 | 500 萬／10 萬 每日；總容量 5 GB；刪除與 setAlarm 也計寫入 |
| 單一 DO 吞吐軟上限 | 約 1,000 請求／秒 |

來源：developers.cloudflare.com 的 durable-objects/platform/pricing、durable-objects/platform/limits、workers/platform/limits。靜態資源請求是否計入每日 Worker 請求，上述三頁未說明。
