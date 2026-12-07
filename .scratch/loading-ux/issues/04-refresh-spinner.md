# 04 Refresh 轉圈到掃描結束

Status: resolved

## Parent

`.scratch/loading-ux/spec.md`（行為以 `RECIPE.md` 為準，已在整合分支 `feat/loading-ux` commit d989669）。RECIPE「How it behaves」的 **Refresh** 一點。

## What to build

按 Refresh 或 `r` 時，Refresh 鈕換成轉圈（寬版轉圈加「Refreshing…」，窄版轉圈取代圖示），直到 Candidate repos 掃描和 load 都結束。延遲 200ms 的規則同 Action。自動 Reload（檔案變動、Action 之後）不轉圈；「Load 300 more commits」與第一次載入的「Loading history…」維持現狀。Refresh 與 Action 互不阻擋，各自顯示自己的轉圈。

## Acceptance criteria

本票不寫自動測試：改動都在 `main.js`，Node 載入不了 Herdr runtime，`git.js` 沒有新的參數或解析（spec「Testing Decisions」）。驗收靠 `node --test`、`herdr-app check` 照樣通過，加上下列 app 內手動項目；手動項目在 Answer 寫明「待使用者在 app 驗證」或實際驗證結果。

- [ ] 按 Refresh：轉圈持續到 repo 選單重新掃描完（在 space 下新建 repo 後按，轉圈結束時選單已有它）
- [ ] 按 `r` 行為相同
- [ ] 編輯檔案觸發的 Reload 不轉圈，Refresh 鈕不再顯示「Loading…」
- [ ] Fetch 執行中仍可按 Refresh，兩顆各自轉圈
- [ ] 窄版 Refresh 圖示換成轉圈，尺寸不變
- [x] `node --test` 與 `herdr-app check mods/git-graph` 通過

## Blocked by

- 01 header Action 的轉圈與結果時機（共用轉圈圖示與 200ms 規則）

## Answer

做法（只動 `mods/git-graph/main.js`）：新增 `this.refreshing`（`{ shown }`，不共用 `running`）。`refresh()` 設它並起一個 `SPIN_AFTER`（200ms）計時，到時 `shown = true`；新增 `settled()`，在 `scan()` 與 `load()` 的 finally（含重跑排隊之後）以及 `refresh()` 尾端呼叫，當 `scanning`、`scanAgain`、`loading`、`again` 全為假就清掉 `refreshing`。Refresh 鈕用票 01 的 `spinner` / `iconButton` 第 9 參數 / `button` 第 5 參數；寬版文字「Refreshing…」，窄版圖示換轉圈、tooltip「Refreshing…」。自動 Reload 不碰 `refreshing`，所以不轉圈，鈕也不再顯示「Loading…」。Refresh 與 Action 各用各的旗標，互不阻擋。「Load 300 more」與「Loading history…」未動。RECIPE / README 已有對應描述，不需改。

驗證：
- `node --test`：79 通過、0 失敗。
- `herdr-app check mods/git-graph`：check passed。
- 無自動測試（票已寫明）。本票突變測試由主 session 於整批 merge 後執行。

驗收：
- [ ] 按 Refresh 轉圈到選單重掃完：待使用者在 app 驗證
- [ ] 按 `r` 相同（同走 `refresh()`）：待使用者在 app 驗證
- [ ] 檔案變動 Reload 不轉圈、不顯示「Loading…」：待使用者在 app 驗證
- [ ] Fetch 中可按 Refresh，各自轉圈：待使用者在 app 驗證
- [ ] 窄版 Refresh 圖示換轉圈、尺寸不變：待使用者在 app 驗證
- [x] `node --test` 與 `herdr-app check` 通過

給後續票：200ms 內就結束的 Refresh 不會出現轉圈（符合規則）。
