# 01 header Action 的轉圈與結果時機

Status: resolved

## Parent

`.scratch/loading-ux/spec.md`（行為以 `RECIPE.md` 為準，已在整合分支 `feat/loading-ux` commit d989669）。RECIPE「How it behaves」的 **While an action runs** 一節（前五點與最後一點）、Built from 的圖示清單、Watch out 的兩條新規則。

## What to build

按 header 的 Fetch 或 Push/Publish 時，只有被按的那顆換成轉圈的 `loader-circle`（寬版：轉圈加「Fetching…」，寬度不小於原本；窄版 26px 圖示鈕：轉圈取代圖示，尺寸不變），header 訊息位置以 muted 11px 寫「Fetching from all remotes…」「Pushing…」「Publishing…」。轉圈與訊息延遲 200ms 才出現；超過 10 秒訊息改成「Still fetching… (waiting for credentials? try the Terminal)」。Action 一直維持到它觸發的 Reload 跑完，結果訊息在那時才出現。

建立執行中狀態（哪個 Action、在哪個 repo、開始時間），供 02–05 使用；所有經 `write()` 的 Action 都走這個狀態，Commit info 的按鈕外觀留給 03。畫面上移除「Working…」，Push 變灰時照樣顯示自己的原因。新增 Lucide `loader-circle.svg`（stroke-width 1.75），用 `.spin(800)`。Tab 與 Side panel、寬版與窄版都適用。

不含：其他按鈕變灰（02）、Commit info 按鈕轉圈（03）、Refresh（04）、換 repo 與 Side panel 暫停（05）。

## Acceptance criteria

本票不寫自動測試：改動都在 `main.js`，Node 載入不了 Herdr runtime，`git.js` 沒有新的參數或解析（spec「Testing Decisions」）。驗收靠 `node --test`、`herdr-app check` 照樣通過，加上下列 app 內手動項目；手動項目在 Answer 寫明「待使用者在 app 驗證」或實際驗證結果。

- [ ] 寬版按 Fetch：只有 Fetch 轉圈並寫「Fetching…」，Push 鈕不變；header 寫「Fetching from all remotes…」
- [ ] 窄版（Side panel 300px）按 Fetch：Fetch 圖示換成轉圈圖示，尺寸不變，repo 選單寬度仍是 `width − 206`
- [ ] Push、Publish 各自轉自己那顆，訊息為「Pushing…」「Publishing…」
- [ ] 200ms 內結束的 Action 不顯示轉圈與進行中訊息
- [ ] 超過 10 秒訊息變成「Still fetching… (waiting for credentials? try the Terminal)」，120 秒 timeout 後紅字顯示錯誤
- [ ] 「Fetched」與更新後的 remote badge 同時出現（結果在 Reload 跑完才寫）
- [ ] 畫面任何地方都不再出現「Working…」；Push 變灰時 tooltip 是自己的原因
- [x] `loader-circle.svg` 已加入，`LICENSE-Lucide.txt` 涵蓋
- [x] `node --test` 與 `herdr-app check mods/git-graph` 通過

## Blocked by

None (can start immediately)

## Answer

做法（`mods/git-graph/main.js`）：
- 新增 `ACTIONS` 表（fetch、push、publish、checkout、pull、branch、tag、delete，各有 `name`、`verb`、`msg`）與 `this.running = { key, name, verb, msg, root, space, at, shown, still }`，取代原本的 `busy`。`write(cx, key, job)` 設定它；`act(key, args, …)` 多一個 key 參數，所有經 `write()` 的 Action（含 Delete dialog）都走這個狀態。
- 200ms 後 `shown = true`（轉圈與訊息出現），10 秒後 `still = true`（訊息換成「Still fetching… (waiting for credentials? try the Terminal)」）。計時用 `cx.spawn` + `cx.sleep`，結束後以 `running !== r` 檢查作廢。
- 結果延後：job 結束後 `await this.reloaded(cx)`（`load()` 結束且無排隊的 rerun 時 resolve `this.waiting`），之後才清 `running` 並寫 `note`；顯示中的 repo 已不同時丟掉結果。
- 畫面：`spinner(t)` = `loader-circle.svg` + `.spin(800)`；`iconButton` 加 `spinning` 參數（窄版 26px 鈕尺寸不變）；`button` 加 `spinning`（寬版 Fetch：轉圈＋「Fetching…」）；Push 寬版轉圈＋「Pushing…／Publishing…」。只有被按的那顆轉圈。header 訊息（muted 11px）由 `status` 優先顯示 running 的文字。「Working…」已移除，Push 變灰 tooltip 維持自己的原因。
- 新增 `mods/git-graph/loader-circle.svg`（stroke-width 1.75）；`LICENSE-Lucide.txt` 的 ISC 條文本來就涵蓋 Lucide 圖示（未逐一列名），不需改。

驗證：`node --test` 79 通過、0 失敗；`herdr-app check mods/git-graph` 通過。本票不寫自動測試（spec Testing Decisions），tdd skill 已載入但無適用 seam，未產生紅燈測試。突變測試由主 session 於整批後執行。

未完成（待使用者在 app 驗證，未在 app 內實測）：寬版 Fetch 轉圈與訊息、窄版 Fetch 圖示轉圈與 `width − 206`、Push/Publish 轉圈與訊息、200ms 內不閃、10 秒提示與 120 秒紅字、「Fetched」與 badge 同時出現、畫面無「Working…」。

給後續票：
- 02 變灰：用 `this.running` 判斷（`running.name` 可組「Wait for <name> to finish」）；`create()`/`pull()`/Delete dialog 答覆仍會在 running 時被 `write()` 靜默丟掉（`create()` 先清輸入再呼叫 act），02 要在入口擋下。`checkout()`、`askDelete` 已改查 `this.running`。
- 03 Commit info 轉圈：用 `this.running.shown` 與 `running.key`（checkout/pull/branch/tag/delete），`iconButton` 的第 9 個參數 `spinning` 可直接用。
- 04 Refresh：Refresh 與 Action 獨立，勿共用 `running`；`spinner(t)` 可重用。
- 05：`running.root`／`running.space` 已記錄；目前結束時只做 `this.root === root` 才寫 note，仍會 Reload；「<Verb> in <repo>…」與暫停規則未做。
