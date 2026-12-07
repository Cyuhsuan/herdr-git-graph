# 02 Action 執行中寫入鈕變灰，輸入不被吃掉

Status: resolved

## Parent

`.scratch/loading-ux/spec.md`（行為以 `RECIPE.md` 為準，已在整合分支 `feat/loading-ux` commit d989669）。RECIPE「While an action runs」的變灰那一點。

## What to build

Action 開始時（不等 200ms）其他會寫入的按鈕立刻變灰：header 的 Fetch、Push/Publish、切換鈕；Commit info 的 Checkout、Delete、New branch、New tag、Create branch、Create tag、Pull and switch。比照現有變灰（40% 透明、沒有 hover、按了沒反應），tooltip「Wait for <Action> to finish」。Refresh 不變灰。

修掉輸入被吃掉：建立分支／tag 的名稱框、Pull and switch 的詢問框在 Action 執行中不會被清掉或關閉；Delete dialog 的答覆在 Action 執行中不會無聲消失（擋下確認並保留 dialog 內容，具體做法自定）。

## Acceptance criteria

本票不寫自動測試：改動都在 `main.js`，Node 載入不了 Herdr runtime，`git.js` 沒有新的參數或解析（spec「Testing Decisions」）。驗收靠 `node --test`、`herdr-app check` 照樣通過，加上下列 app 內手動項目；手動項目在 Answer 寫明「待使用者在 app 驗證」或實際驗證結果。

- [ ] Fetch 執行中：Push、切換鈕、Commit info 的寫入鈕都變灰，tooltip「Wait for Fetch to finish」，按了沒反應；Refresh 可按
- [ ] 變灰在按下的當下就生效（即使 Action 在 200ms 內結束，也看得到一瞬間變灰）
- [ ] Fetch 執行中在名稱框打好名稱：名稱留著、框不關；Fetch 結束後按 Create branch 能建立
- [ ] Pull and switch 詢問框在 Action 執行中不會被吃掉
- [ ] Action 執行中，Delete dialog 的「Yes, delete」不會讓答覆無聲消失
- [ ] 切換鈕在 Action 執行中按了沒反應（不搬移）
- [x] `node --test` 與 `herdr-app check mods/git-graph` 通過

## Blocked by

- 01 header Action 的轉圈與結果時機

## Answer

做法（`mods/git-graph/main.js`）：
- 新增 `hold(...self)`：有 Action 在跑且不是 `self` 這些 key 時回傳「Wait for <name> to finish」，否則 null。`running` 在 `write()` 開頭同步設定，所以按下當下（不等 200ms）就變灰。
- `button` 加第 6 參數 `wait`（40% 透明、無 hover、不掛 click、有 tooltip）；`iconButton` 沿用 `off`，呼叫端用 `wait ?? 原 tooltip`。套用：Fetch（自己的 key 不變灰，改轉圈）、Push/Publish（同上）、切換鈕、Checkout、兩種 Delete 圖示、New branch/tag、Create branch/tag、Pull and switch。Refresh 不動。
- 輸入入口：`create()` 與 `pull()` 在 `running` 時直接 return，在清輸入／清詢問框之前，所以名稱與詢問框留著。
- Delete dialog 答覆：`takeDelete()` 在 `running` 時不標記已回答，答覆留在 shared state；Action 結束後的下一次 render 會接手執行（15 秒內）。超過 15 秒仍在跑則不執行，header 顯示「Delete was not run…」提示。（dialog 本身是另一個 overlay，確認鍵一按就關，沒法保留 dialog，故改為延後執行。）

驗證：`node --test` 79 通過、0 失敗；`herdr-app check mods/git-graph` 通過。tdd skill 本票不寫自動測試（票已寫明）。突變測試由主 session 於整批後執行。

驗收清單：
- [x] `node --test` 與 `herdr-app check` 通過
- [ ] Fetch 執行中其他寫入鈕變灰與 tooltip、Refresh 可按（待使用者在 app 驗證）
- [ ] 變灰在按下當下生效（待使用者在 app 驗證；程式上 `running` 同步設定）
- [ ] 名稱框／Pull and switch 詢問框不被吃掉（待使用者在 app 驗證）
- [ ] Delete dialog 答覆不無聲消失（待使用者在 app 驗證；做法為延後執行）
- [ ] 切換鈕執行中不搬移（待使用者在 app 驗證）

給後續票：Delete 答覆延後執行是 takeDelete 的行為，05 若改 write 結束流程要保留「結束後 notify 觸發 render」。
