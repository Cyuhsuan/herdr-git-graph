# 01 刪除本機分支與 Delete dialog

Status: resolved

## Parent

`.scratch/delete-branch/spec.md`（行為以 `RECIPE.md` 的「Delete a branch」與相關段落為準，已在整合分支 commit 803bc61）

## What to build

Delete dialog 用 `openOverlay` 開 git-graph 自己的副本（spike 已在主 session 做完：`window.open_dialog` 不能用，`openOverlay` 的 dialog 可以開、重畫、經 shared state 回傳、被 `closeOverlay` 關掉），做法照 spec「Delete dialog」一節：對話框模式、`props.dialog`、`git-graph.delete` 交接。

接著做本機分支的刪除：Commit info 的 branch 列在 Checkout（或綠勾）右邊多一個 26px 欄位，放紅色 `trash-2` 刪除鈕（tag 列與 remote 列本票先放空的 26px 格子，remote 列的刪除由 02 做）。目前分支的刪除鈕變灰，tooltip「Cannot delete the current branch」。Delete dialog 只有 Force Delete 勾選與其下方的灰字說明，沒有 Delete on remote 勾選（02 做）。寫入走 `act()`，參數放 `git.js`。

## Acceptance criteria

- [x] `init` 看到 `props().dialog` 就進對話框模式：不讀 repo、不跑 git、不監看資料夾、不處理 `git-graph.goto`；`herdr-app check` 下照常提早 return
- [x] Yes, delete／Enter 寫 `git-graph.delete = { id, force, remote, at }` 並關掉對話框；Cancel／Esc 只關掉；原本的線圖只處理 `id` 相符且 15 秒內的回覆，在 render 後的 task 執行
- [x] `git.js` 新增 `deleteBranchArgs(name, force)`（`branch -d -- <name>`／`branch -D -- <name>`），`test/git.test.js` 覆蓋：不勾、勾 Force、名稱以 `-` 開頭仍在 `--` 之後；`node --test` 全過
- [x] branch 列（非目前分支）有紅色 `trash-2` 鈕（`t.ansi1`），tooltip「Delete branch」；目前分支的鈕 40% 透明、無 hover、按了沒反應，tooltip「Cannot delete the current branch」；tag 列與 remote 列第四欄是空的 26px 格子，圖示逐列對齊
- [x] Delete dialog：「Are you sure you want to delete the branch <name>?」、Force Delete 勾選（預設不勾，每次開重來）、下方 11px dim 字「Commits only on this branch will be on no branch (restorable from the hash shown after deleting).」、右側「Cancel」與紅色「Yes, delete」；Enter＝Yes, delete，Esc＝Cancel，點外面不關
- [x] 成功訊息「Deleted branch <name> (was abc1234)」（7 碼）；`-d` 失敗時紅字顯示 git 的訊息，不改用 `-D`；結束後重新載入；執行中共用 `busy`
- [x] 選的 commit、repo 或 space 改變時 Delete dialog 關掉不執行；開 Delete dialog 時收起 Pull and switch 框與名稱框
- [x] `trash-2.svg` 為 Lucide 原形，stroke-width 1.75，24×24，`currentColor`
- [x] 讀取全部加 `READ`；寫入不含 `--force`、`--force-with-lease`、`+refspec`
- [x] `herdr-app check mods/git-graph` 通過

## Blocked by

None

## Answer

做法：`git.js` 新增 `deleteBranchArgs`；`main.js` 加對話框模式（`init` 看到 `props().dialog` 就只畫對話框）、`askDelete`／`takeDelete`／`dismiss`、branch 列第四欄刪除鈕（`iconButton` 加 `color` 參數）、`trash-2.svg`。回覆在 render 內由 `takeDelete` 檢查，於 `cx.spawn` 內 `sleep(0)` 後才 `act()`。

驗證：
- 第一個失敗測試：`delete branch: -d without Force, -D with it`，訊息 `does not provide an export named 'deleteBranchArgs'`；補實作後 `node --test` 68 通過、0 失敗（新增 2 個：不勾／勾 Force、`-` 開頭名稱在 `--` 之後）。
- `herdr-app check mods/git-graph`：passed。
- 其餘項目（對話框模式、Enter／Esc、按鈕外觀、成功／失敗訊息、關閉條件、tooltip、對齊）只靠讀程式碼確認，沒有在 app 裡點過。

與票面不同：
- 勾選框沒用 `gpui-base` 的 `Checkbox`（d.ts 只寫 ComponentType、沒有用法），改用 div 自畫並用 on_click 切換，視覺相同（14px、圓角 3、勾選填 `t.ansi1`）。
- `git-graph.delete` 的 `remote` 目前寫 `false`，02 再決定型別。
- 對話框高度先固定 210；02 加 Delete on remote 勾選時要調。
- RECIPE.md 未改。

給 02：remote 列第四欄目前是空的 26px 格子（`details()` 內），`askDelete` 只收 kind=branch，`takeDelete` 只跑本機刪除。

未完成：無。突變測試由主 session 跑。

### 主 session app 內驗證（2026-12-04，review fix 之後）

在 Herdr App 安裝整合分支的 mod，示範 repo（本機 bare remote）。按鈕點擊無法模擬，暫時在安裝版加測試指令開對話框、模擬 Yes, delete（走同一條 `git-graph.delete` 交接），驗完已裝回乾淨版。
- [x] branch／remote 列的紅色刪除鈕逐列對齊；目前分支 `main` 與 `origin/HEAD` 指向的 `origin/main` 刪除鈕變灰
- [x] 本機分支 Delete dialog：置中、背景變暗，Force Delete 與灰字說明、「Delete this branch on the remote too (origin)」、Cancel 與紅色 Yes, delete，高度沒有裁切
- [x] 一併刪除遠端：本機與遠端都刪除，綠字「Deleted branch feat/checkout (was 976c978)」
- [x] 未合併、不勾 Force：紅字 git 的「not fully merged」，分支保留；勾 Force：「Deleted branch fix/rounding (was 5bd337f)」
- [x] remote 列 Delete dialog（兩行換行沒有裁切），確認後「Deleted origin/feat/coupons」，遠端分支已刪
- [ ] 實際點擊、Enter／Esc、點外面不關：待使用者手動確認
