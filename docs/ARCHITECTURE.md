# 架構

```
index.html          外殼（頂部列、畫面容器、底部導覽）
css/                tokens / base / components / layout / games
js/app.js           hash 路由與邀請連結
js/pages/           home、modes、play（本機對局）、room（連線）、user（好友／戰績／設定）
js/components/      DOM、圖示與封面、按鈕／對話框／Toast、結算面板
js/core/            registry、storage、stats、results、audio、theme、pwa
js/games/           boards/（四款棋類共用）、tetris/、minesweeper/
js/ai/              棋類 AI（Web Worker）
js/multiplayer/     WebSocket 用戶端
shared/             規則與協議（瀏覽器、Node、Workers 共用）
server/room-core.js 房間狀態機（不依賴傳輸層）
server/index.js     Node 轉接層
worker/index.js     Cloudflare 轉接層
```

## 生命週期
每個頁面函式回傳清理函式；遊戲模組 `mount(container, ctx)` 回傳 `{ destroy }`，以 `createScope()` 集中釋放事件與計時器，並停止 rAF 與 Worker。新增遊戲：在 `js/core/registry.js` 登錄並提供模組。

## 房間與 Durable Object
- 沿用 `Lobby` 類別與 `LOBBY` 綁定，以**房號**為實例名稱，一房一實例；無新 migration。
- 不設 Lobby Manager：沒有房間列表或配對需求。
- WebSocket Hibernation；心跳由執行環境自動回覆；狀態有變動才寫入；alarm 處理斷線逾時、走棋逾時與閒置關房（30 分鐘）。

## 協議 v2
客戶端 `{ v, type, payload }`（`create`／`join`／`resume` 需 `v`）。走步帶 `ply` 作為序號，過期或重複的操作不執行並回送目前局面。重連以伺服器發的座位憑證（sessionStorage，寬限 60 秒），玩家本機識別碼不作為憑證。

## 權威模型
- 回合制：伺服器持有狀態、驗證每一步，依座位回傳視圖（暗棋不含未翻開棋子身分）。
- 俄羅斯方塊：客戶端模擬以維持手感，伺服器只驗證格式與範圍後轉送，勝負由堆到頂的一方回報。**無法防止修改過的客戶端作弊**。
- 本機戰績可被使用者修改，不代表伺服器驗證。

## 安全
Origin 檢查、訊息大小 8 KB、每連線限速、加入失敗 5 次斷線、每房最多 6 條連線、暱稱清理、介面文字一律以 textNode 插入、Node 版只公開前端目錄。

## Cloudflare 免費方案估算（額度見 AUDIT §6，估算非實測）
- 回合制：一場約 3–6 個 Durable Object 請求（進站訊息 20:1），等待走棋時休眠，寫入約每手 1–2 列。
- 俄羅斯方塊：雙方盤面最多各 10 次／秒 → 上限約每秒 1 個計費請求；3 分鐘一場最多約 180 個，物件持續喚醒約 23 GB-s。以此上限估算，每日約 550 場。
- 主要瓶頸是方塊對戰；需要時可降低盤面同步頻率。
