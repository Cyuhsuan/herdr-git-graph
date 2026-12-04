# 02 刪除遠端分支、一併刪除遠端、預設分支變灰

Status: resolved

## Parent

`.scratch/delete-branch/spec.md`（行為以 `RECIPE.md` 的「Delete a branch」與相關段落為準）

## What to build

每次 load 多讀一次 `git for-each-ref --format=%(refname)%1f%(symref) refs/remotes`（加 `READ`，失敗傳 `""`），解析出遠端分支與各 remote 的預設分支。remote 列的第四欄改成紅色刪除鈕，Delete dialog 問「Are you sure you want to delete the remote branch <remote>/<branch>?」，執行 `git push --delete -- <remote> refs/heads/<branch>`，遇到「remote ref does not exist」改跑 `git branch -d -r -- <remote>/<branch>`。remote 名稱用 `git remote` 清單的最長前綴拆。遠端預設分支的鈕變灰。本機分支的 Delete dialog 在有同名遠端分支時加「Delete this branch on the remote too (<remote>[, …])」勾選，勾了就先逐一刪遠端，全部成功才刪本機。

依 01 的 spike 結論沿用同一種 Delete dialog 形式。

## Acceptance criteria

- [x] `git.js` 新增 `remoteRefsArgs()`、`remoteRefs(stdout)`（`{ branches, defaults }`）、`splitRemote(name, remotes)`、同名遠端分支判斷、`deleteRemoteArgs(remote, branch)`、`dropRemoteRefArgs(remote, branch)`、`remoteGone(stderr)`；`test/git.test.js` 覆蓋 spec「Testing Decisions」列出的情況（含空字串、多個 remote、remote 名稱含 `/`、分支名以 `-`／`+` 開頭）；`node --test` 全過
- [x] remote 列有紅色刪除鈕，tooltip「Delete remote branch」；`<remote>/HEAD` 指向的分支變灰，tooltip「Default branch of <remote>」
- [x] 刪除 remote 分支成功訊息「Deleted <remote>/<branch>」；「remote ref does not exist」時跑 `branch -d -r` 並顯示「<remote>/<branch> was already gone; removed it here」；其他失敗紅字顯示 git 的訊息；不碰同名本機分支
- [x] 本機分支有同名遠端分支時 Delete dialog 顯示「Delete this branch on the remote too (<remote>[, <remote>…])」，預設不勾；沒有時不顯示；勾了先逐一刪遠端（遠端已不存在視同成功並清掉 Remote branch），全部成功才刪本機，任一失敗就停下、本機不動
- [x] `for-each-ref` 讀取失敗時：不顯示 Delete on remote 勾選、不擋預設分支，其他功能照常
- [x] `--delete` 只從 Delete dialog 執行；寫入不含 `--force`、`--force-with-lease`、`+refspec`
- [x] `main.js` 開頭註解改成新原則（不改寫歷史，刪除一定先經 Delete dialog）
- [x] `herdr-app check mods/git-graph` 通過

## Blocked by

01

## Answer

做法：`git.js` 新增 `remoteRefsArgs`、`remoteRefs`、`splitRemote`（最長前綴）、`sameName`、`deleteRemoteArgs`、`dropRemoteRefArgs`、`remoteGone`。`main.js` 的 `load()` 每次讀 `git remote` 與 `for-each-ref`（失敗當空字串），存在 `this.remotes`；remote 列第四欄是紅色刪除鈕（預設分支變灰、tooltip「Default branch of <remote>」）；`askDelete` 接受 branch 與 remote，新增 `runDelete` 執行刪除（remote 失敗且為 remote ref does not exist 時改跑 `branch -d -r`；本機勾選 Delete on remote 時先逐一刪遠端，全成功才刪本機）。對話框加「Delete this branch on the remote too (...)」勾選，高度：remote 130、本機 210、本機且有同名遠端 244。`said` 抽成模組層函式供 `act` 與 `runDelete` 共用。`main.js` 開頭註解已更新。

驗證：
- 第一個失敗測試：`node --test` 載入失敗，`does not provide an export named 'deleteRemoteArgs'`；補實作後 76 通過、0 失敗（新增 8 個：remoteRefs 三種、remoteRefsArgs、splitRemote、sameName、delete remote 參數含 `-`／`+` 名稱、remoteGone）。
- `herdr-app check mods/git-graph`：passed。
- 對話框、按鈕、訊息、勾選流程只靠讀程式碼確認，沒在 app 內點過；對話框高度 130／244 是估算，需在 app 內看有無裁切。
- 突變測試由主 session 跑。

與票面不同：remote 名稱在 `git remote` 讀取失敗時退回「第一個 `/` 之前」拆（只在 `runDelete` 內；按鈕本身在拆不出時不顯示）。

### 主 session app 內驗證（2026-12-04，review fix 之後）

在 Herdr App 安裝整合分支的 mod，示範 repo（本機 bare remote）。按鈕點擊無法模擬，暫時在安裝版加測試指令開對話框、模擬 Yes, delete（走同一條 `git-graph.delete` 交接），驗完已裝回乾淨版。
- [x] branch／remote 列的紅色刪除鈕逐列對齊；目前分支 `main` 與 `origin/HEAD` 指向的 `origin/main` 刪除鈕變灰
- [x] 本機分支 Delete dialog：置中、背景變暗，Force Delete 與灰字說明、「Delete this branch on the remote too (origin)」、Cancel 與紅色 Yes, delete，高度沒有裁切
- [x] 一併刪除遠端：本機與遠端都刪除，綠字「Deleted branch feat/checkout (was 976c978)」
- [x] 未合併、不勾 Force：紅字 git 的「not fully merged」，分支保留；勾 Force：「Deleted branch fix/rounding (was 5bd337f)」
- [x] remote 列 Delete dialog（兩行換行沒有裁切），確認後「Deleted origin/feat/coupons」，遠端分支已刪
- [ ] 實際點擊、Enter／Esc、點外面不關：待使用者手動確認
