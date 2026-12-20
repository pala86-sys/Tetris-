# 進度

## 狀態（2026-12-14）
- [x] Phase 0 稽核、基準測試、文件
- [x] Phase 1 設計系統、品牌、大廳、模式選擇、共用元件、響應式、結算
- [x] Phase 2 Registry、Router、Storage、Settings、Audio、Theme、生命週期、共用協議
- [x] Phase 3 房間、邀請、等待室、重連、再戰、伺服器驗證
- [x] Phase 4 六款遊戲
- [x] 追加：打磚塊關卡改版（爆炸磚、禮物磚、滑動磚、BOSS 關、每輪規則、簡化前幾關；分支 `arena-2.0`，2.8.0，2026-12-21 部署，版本 `6826ced7-7c2a-4fe8-8551-65474ee8af2e`；回滾：`npx wrangler rollback 94ebaf57-7266-4888-a48e-dc76053abb4f`）
- [x] 追加：第十一款打磚塊（分支 `arena-2.0`，2026-12-20 部署，版本 `94ebaf57-7266-4888-a48e-dc76053abb4f`；回滾到上一版（無打磚塊）：`npx wrangler rollback 46a5177f-9549-46c0-916b-4c24c1ed81a6`）
- [x] 追加：保齡球 AI 對戰（分支 `arena-2.0`，2026-12-20 部署，版本 `46a5177f-9549-46c0-916b-4c24c1ed81a6`；回滾到上一版：`npx wrangler rollback e7060a6a-b2f0-4b58-8177-91318eca77ca`）
- [x] 追加：第十款保齡球（分支 `arena-2.0`，2026-12-20 部署，版本 `e7060a6a-b2f0-4b58-8177-91318eca77ca`；回滾到上一版（無保齡球）：`npx wrangler rollback a49e3f64-7d6d-4c58-ad4f-a20399a10e4f`）
- [x] 追加：第九款夾娃娃機（分支 `arena-2.0`，2026-12-20 部署，版本 `a49e3f64-7d6d-4c58-ad4f-a20399a10e4f`；回滾到上一版（無夾娃娃機）：`npx wrangler rollback 8098bec1-27bf-4306-971b-8f523ede04cd`）
- [x] 追加：踩地雷的搶地雷模式（分支 `arena-2.0`，2026-12-14 部署）
- [x] 追加：第八款貪食蛇（分支 `arena-2.0`，2026-12-14 部署，版本 `29cfdb80-48c3-42ea-b4b9-a2410dcc9a4b`；回滾到上一版（無貪食蛇）：`npx wrangler rollback daa802ac-ed52-455e-a7a7-2c9f44406739`）
- [x] 追加：第七款圍棋（分支 `arena-2.0`，2026-12-14 部署，版本 `daa802ac-ed52-455e-a7a7-2c9f44406739`；回滾到上一版（無圍棋）：`npx wrangler rollback 0f68a4aa-eb43-42ca-b967-024ac77ad665`）
- [x] Phase 5 玩家資料、收藏、最近、戰績、本機排行、成就、每日挑戰、音效、主題
- [x] Phase 6 PWA、離線、AI Worker、無障礙（自動化範圍）
- [ ] Phase 7：回歸、安全、本機負載、文件、正式部署已完成；**實機驗證、Lighthouse 未做**

2026-12-14 依使用者指示部署到正式站（版本 `0f68a4aa-eb43-42ca-b967-024ac77ad665`）。改版內容提交於本機分支 `arena-2.0`，尚未 push、未合併 `main`。`.claude/`、`Tetris.rar` 未納入版控。

回滾到改版前（commit 843d1cd）：`npx wrangler rollback d9694af3-08b6-40b6-8d59-356dc4105404`

## 尚未完成
| 項目 | 原因 | 現況／替代 |
|---|---|---|
| 實機測試（S24+、iPhone、平板、實際安裝） | 沒有裝置 | Edge 模擬寬度與觸控 |
| Lighthouse 分數 | 未安裝 Lighthouse | 以 Performance API 量測（見 TEST_PLAN） |
| 好友排行、公開排行榜 | 沒有可驗證的成績來源，且需 D1／KV | 本機排行、個人最佳 |
| 觀戰 | 依需求列為後續 | — |
| 建房頻率限制（依 IP） | 需 Cloudflare Rate Limiting 綁定或 WAF 規則 | 每連線限速、失敗 5 次斷線、每房最多 6 條連線 |
| 骨架屏 | 資源小、載入快 | 轉圈載入狀態 |
| 預留遊戲（跳棋等） | 依需求不做 | Registry 可擴充 |
