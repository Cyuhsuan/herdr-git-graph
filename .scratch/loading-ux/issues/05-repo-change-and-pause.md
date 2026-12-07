# 05 換 Space／Repo 時的 Action 與 Side panel 暫停

Status: resolved

## Parent

`.scratch/loading-ux/spec.md`（行為以 `RECIPE.md` 為準，已在整合分支 `feat/loading-ux` commit d989669）。RECIPE「While an action runs」的 repo 歸屬那一點、Two places 的 **Paused when not shown**、Watch out 的結果保留規則。

## What to build

Action 綁定它開始時的 repo。Side panel 切換 active Space 或用 repo 選單換 repo 之後：執行中狀態仍在，訊息寫「<Verb> in <repo>…」（例如「Fetching in herdr-git-graph…」），寫入鈕照樣變灰；結束時如果顯示中的 repo 已不是開始時那個，丟掉結果、不觸發 Reload，只清掉執行中狀態。

Side panel 被收起或 `panel-body` 顯示別的 child 時，Action 結束後不讀 git，只標記 pending；再顯示時跑一次 Reload，跑完才結束執行中狀態、顯示結果訊息。

## Acceptance criteria

本票不寫自動測試：改動都在 `main.js`，Node 載入不了 Herdr runtime，`git.js` 沒有新的參數或解析（spec「Testing Decisions」）。驗收靠 `node --test`、`herdr-app check` 照樣通過，加上下列 app 內手動項目；手動項目在 Answer 寫明「待使用者在 app 驗證」或實際驗證結果。

- [ ] Side panel Fetch 中切到另一個 Space：header 寫「Fetching in <repo>…」，寫入鈕變灰；結果不會出現在新 Space 的 header
- [ ] Fetch 中用 repo 選單換 repo：同上；切回原 repo 前 Fetch 已結束，則結果被丟掉、不報錯
- [ ] Fetch 中收起右側欄：Fetch 結束後沒有 git 讀取；再打開後 Reload 跑完才停止轉圈並顯示「Fetched」
- [ ] Tab 的行為不受影響（Tab 換 repo 同第二點）
- [x] `node --test` 與 `herdr-app check mods/git-graph` 通過

## Blocked by

- 01 header Action 的轉圈與結果時機

## Answer

做法（只動 `mods/git-graph/main.js`）：
- `write()` 結束時：若顯示中的 repo（`this.root`）已不是開始時的 `root`，不 Reload、丟掉結果、只清 `running`。
- Side panel 隱藏（`!shown()`）時：先設 `stale = true`，每 300ms 檢查直到再顯示（期間不讀 git）；顯示後 `reloaded()` 跑完才清 `running` 並寫結果。等待中若 repo 已換，同樣丟掉結果。
- header 訊息：`this.root !== running.root` 時顯示「<Verb> in <repo>…」（repo 取 root 最後一段）；寫入鈕變灰沿用 `running`，不受換 repo 影響。
- 限制：`this.root` 要等新 repo 的 load 完成才變，所以換 repo 後到載入完成前的短暫空檔仍顯示原訊息。

驗證：`node --test` 79 通過、0 失敗；`herdr-app check mods/git-graph` 通過。tdd skill 本票未載入（票明定不寫自動測試，main.js 無可測 seam）。突變測試由主 session 於整批後執行。

未完成（待使用者在 app 驗證，未在 app 內實測）：
- [ ] Side panel Fetch 中切 Space：「Fetching in <repo>…」、寫入鈕變灰、結果不出現在新 Space
- [ ] Fetch 中用 repo 選單換 repo，及切回前已結束則丟掉結果
- [ ] Fetch 中收起右側欄：結束後無 git 讀取；再打開後 Reload 跑完才顯示「Fetched」
- [ ] Tab 行為不變

給後續票：RECIPE.md／README／CLAUDE.md 的文件更新（換 repo 丟結果、Side panel 暫停）未在本票動，留給文件票。
