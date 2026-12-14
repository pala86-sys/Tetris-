# 測試與驗收

| 層級 | 指令 | 內容 |
|---|---|---|
| 單元 | `npm test` | 規則、AI 合法步、引擎、計分、儲存、成就、訊息驗證、房間狀態機 |
| 整合 | `npm test`（含） | 實際啟動 Node 伺服器走 WebSocket；`WS_URL=ws://localhost:8787` 可改測 wrangler dev |
| E2E | `npm run test:e2e` | Playwright + 系統 Edge，雙 Context 連線、PWA 離線與更新、無障礙 |
| 版面 | `node tests/e2e/smoke.mjs` | 各頁在多種寬度的水平捲動、超出與觸控尺寸（需先 `npm start`） |
| 負載 | `npm run test:load` | 僅本機 |
| 效能 | `node tests/load/perf.mjs` | 模擬手機量測（需先 `npm start`） |
| AI 強度 | `node tests/load/ai-strength.mjs` | 困難對簡單抽樣（數分鐘） |

## 結果（2026-12-14，Windows 10、Node 24.15.0、Microsoft Edge）
- 單元＋整合 69 項通過；整合 9 項另在 wrangler dev 通過（含版本檢查）。
- 正式站（部署後）：E2E 抽測 8 項通過（大廳、五款雙人連線情境、PWA 離線）；`/health`、靜態檔可取得，伺服器程式與設定檔回 404，跨網域 WebSocket 回 403。未對正式站做負載測試。
- E2E 29 項通過。
- 版面巡檢：320／360／412／768／1440 共 80 個組合通過。480、390、1024、1920 未逐一巡檢。
- 四個主題主要文字配色對比 ≥ 4.5:1。

### 本機負載（Node，五子棋每房 8 手）
| 房間 | 成功 | 走步延遲 p50／p95 (ms) |
|---|---|---|
| 5 | 5 | 1.3／1.8 |
| 10 | 10 | 2.6／3.4 |
| 25 | 25 | 6.1／7.8 |
| 50 | 50 | 10.5／14.2 |

未量測 CPU／記憶體；本機迴路不代表正式環境延遲。

### 效能（Edge，360×780，CPU 降速 4 倍，下載 1.6 Mbps、延遲 150 ms，停用 SW）
首頁 LCP 2.0 秒、CLS 0.006、最長互動 88 ms、傳輸 125 KB（未壓縮）；俄羅斯方塊對 AI 平均 59.6 FPS；象棋專家 AI 思考 4.3 秒期間主執行緒最長任務 82 ms。

### AI 困難對簡單
象棋 4:0、暗棋 15:2（和 3）、黑白棋 10:0、五子棋 20:0。

## 需人工實機驗證
Galaxy S24+、iPhone Safari（加入主畫面、安全區、長按插旗、手勢）、平板、實際安裝 PWA、震動與音效、兩台實體裝置跨網路雙人對戰。

## Phase 0 基準（改版前）
單元 18 項 13 通過、5 失敗；協議 4 項 2 通過、2 失敗；console 有 `player.hold is not a function`。
