# 01 Push／Publish 按鈕

Status: resolved

## Parent

`.scratch/push-button/spec.md`（規格的行為以 `RECIPE.md` 的「Push and Publish」與相關段落為準，已在整合分支 commit 9c332ba）

## What to build

header 的 Fetch 後面加一顆按鈕，針對目前分支，依狀態顯示 Push（`upload`）、Publish（`cloud-upload`）或變灰。判斷每次 load 讀本機（`for-each-ref` 的 upstream／track、`git remote`、pushRemote／pushDefault 設定），參數與解析放在 `git.js`，`main.js` 執行並顯示。寫入走 `act()`。新增兩個 Lucide 圖示，更新 CLAUDE.md 的 Writes 與兩份 README 的按鈕清單。

本票不動「Git Graph」標題（02 處理）。窄版公式本票先改成「有標題、五顆圖示鈕」的版本：`width − 28 − 66 − 5*SLOT − 6*8`（= `width − 272`）。

## Acceptance criteria

- [x] `git.js` 新增讀 push 狀態的參數與解析函式，`test/git.test.js` 覆蓋 spec「Testing Decisions」列出的情況，`node --test` 全過
- [x] 有 upstream → Push（`upload` 圖示＋「Push」），執行 `git push`，tooltip「Push <b> to <upstream>」，成功訊息「Pushed <b> to <upstream>」
- [x] 沒有 upstream 或 `[gone]` → Publish（`cloud-upload`＋「Publish」），執行 `git push -u <remote> <b>`，remote 依 pushRemote → pushDefault → 唯一 remote → origin
- [x] detached HEAD、沒有 commit、沒有 remote、選不出 remote 時變灰（40% 透明、不可按），tooltip 為 RECIPE 列的原因文字
- [ ] 寬版圖示＋文字，窄版 26px 圖示鈕，位置在 Fetch 與 Refresh 之間；窄版不溢出（程式碼已對照 RECIPE；待使用者在 app 內目視）
- [x] 讀取全部加 `READ`；寫入不含 `--force`、`--force-with-lease`、`--delete`、`+refspec`
- [x] `upload.svg`、`cloud-upload.svg` 為 Lucide 原形，stroke-width 1.75，24×24，`currentColor`
- [x] CLAUDE.md 的 Writes、README.md 與 README.zh-TW.md 的按鈕清單已更新且兩份同步
- [x] `herdr-app check mods/git-graph` 通過

## Blocked by

None

## Answer

做法：`git.js` 新增 `upstreamArgs(branch)`、`remotesArgs()`、`configArgs()`（`config -z --get-regexp` 一次取 pushRemote／pushDefault）與 `pushState({branch, head, upstream, remotes, config})`，回傳 `{ kind, remote, upstream, reason }`（`off` 另帶 `publish`，供 several-remotes 時顯示 Publish 圖示）。`main.js` 在 `load()` 讀三個指令（皆加 `READ`，失敗當空輸出），`pushButton(t, icons)` 畫按鈕，寫入走 `act()`。新增 `upload.svg`、`cloud-upload.svg`（取自 Lucide GitHub，stroke-width 改 1.75，比照 download.svg）。窄版 `menuMax` 改為 `width − 28 − 66 − 5*SLOT − 6*8`。CLAUDE.md Writes、兩份 README 已更新。RECIPE.md 在整合分支已更新，未再動。

TDD：已載入 `mattpocock-skills:tdd`。第一次紅燈：`node --test` 於 import 即失敗，`SyntaxError: The requested module '../mods/git-graph/git.js' does not provide an export named 'configArgs'`（先寫 push state 的 11 個測試，再實作）。

驗證：
- [x] `node --test`：63 通過、0 失敗（含 11 個 `push state:` 測試：upstream、ahead/behind、空 upstream、`[gone]`、remote 四層順序、他分支 pushRemote 被忽略、多 remote 無 origin → off、無 remote、detached、無 HEAD）。
- [x] `herdr-app check mods/git-graph`：check passed。
- [x] 按鈕文案、tooltip、成功訊息、寫入參數（`push`／`push -u <remote> <b>`，無 force／delete／+refspec）、灰階、寬窄版位置、SVG 格式：依 RECIPE 對照程式碼確認，未在 app 內實際點擊（無 GUI）。

未完成：app 內手動 Done when（實際 push、窄版溢出目視）、`preview.png` 更新（需 GUI，留給主 session／02）。突變測試由主 session 於整批 merge 後執行。

給後續票：標題仍在（02 處理）；`menuMax` 公式已含標題與五顆鈕，02 去標題時要改成 `width − 198`。
