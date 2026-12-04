# Push／Publish 按鈕與 header 去標題

## Problem Statement

Git Graph 能 Fetch、Checkout、建分支和 tag，卻不能把分支推上遠端，每次都得開 Terminal 打 `git push`。新分支第一次推時還要記得 `-u <remote> <branch>`。使用者希望看一眼按鈕就知道這次是一般 push，還是會在遠端新建分支的 Publish。

## Solution

header 的 Fetch 後面加一顆按鈕，針對目前分支。按鈕依目前分支的狀態有兩種樣子：

| 狀態 | 按鈕 | 執行 |
|---|---|---|
| 有 **Upstream**，且不是 `[gone]` | `upload` 圖示＋「Push」 | `git push` |
| 沒有 Upstream，或 Upstream 是 `[gone]` | `cloud-upload` 圖示＋「Publish」 | `git push -u -- <remote> refs/heads/<b>:refs/heads/<b>` |
| detached HEAD、沒有 commit、沒有 remote、選不出 remote | 變灰，tooltip 寫原因 | 無 |

用語以 `GLOSSARY.md` 的 **Upstream**、**Push**、**Publish** 為準。

## User Stories

1. 在已經推過的分支上 commit 後，我按 Push（`upload` 圖示），新 commit 就推到 upstream，header 綠字顯示結果。
2. 在剛建立、沒推過的分支上，我看到的是 Publish（`cloud-upload` 圖示），一眼就知道這次會在遠端建立分支。
3. 按下 Publish 後，遠端出現同名分支並設為 upstream，重新載入後按鈕自動變回 Push。
4. PR 合併後遠端分支被刪、fetch 時也清掉了追蹤 ref（upstream 顯示 `[gone]`），按鈕顯示 Publish。
5. tooltip 寫明會推到哪裡：「Push main to origin/main」或「Publish feat to origin」。
6. 遠端領先時按 Push，header 紅字顯示 git 拒絕的訊息；沒東西可推時顯示 git 的「Everything up-to-date」（綠字）。
7. detached HEAD、還沒有 commit、repo 沒有 remote 時，按鈕變灰，tooltip 寫原因，按了沒有反應。
8. 窄版 header 第一行顯示同一顆圖示鈕（只有圖示），名稱放在 tooltip。
9. header 不再顯示「Git Graph」標題，窄版的 repo 選單因此能顯示更長的路徑。

## Implementation Decisions

**判斷 Push 或 Publish（每次 load 讀一次，只讀本機，不連網）**
- 目前分支 `<b>` 不是 null（不是 detached）且有 HEAD 時才讀。
- upstream 和 `[gone]`：`git for-each-ref --format=%(upstream:short)%1f%(upstream:track)%1f%(push:short) refs/heads/<b>`；目前分支用 `git symbolic-ref -q HEAD` 的完整 ref，Push 的 tooltip 與成功訊息寫 `%(push:short)`（pushRemote／pushDefault 生效後 git 實際推的地方，空的話用 upstream）。upstream 為空，或 track 是 `[gone]`，就是 Publish。
- Publish 的 remote，依序：`branch.<b>.pushRemote` → `remote.pushDefault` → 只有一個 remote 時用它 → 有 `origin` 時用 `origin`；都沒有就變灰。remote 清單用 `git remote`，設定值用 `git config --get`（或一次 `git config -z --get-regexp`）。所有讀取一律加 `READ`。
- 參數和解析放在 `git.js`（例如 `upstreamArgs(branch)`、`pushState(...)`，回傳 `{ kind: "push" | "publish" | "off", remote, upstream, reason }`）；`main.js` 負責執行、保存狀態和畫面。

**寫入**
- Push：`git push`；Publish：`git push -u -- <remote> refs/heads/<b>:refs/heads/<b>`。經過現有的 `act()`，逾時 120 秒，成功訊息為「Pushed <b> to <push 目的地>」／「Published <b> to <remote>」；Push 時若 git 輸出（stderr 或 stdout）含「Everything up-to-date」，改綠字顯示這句，失敗時顯示 stderr 前三行（紅字），結束後重新載入。
- 執行中共用 `busy`，和 Fetch 一樣顯示「Working…」。
- 永不使用 `--force`、`--force-with-lease`、`--delete`、`+refspec`。

**畫面**
- 寬版：Terminal、Fetch、**Push／Publish**、Refresh、切換鈕。Push 鈕是新樣式「圖示＋文字」：26px 高、有邊框、14px 圖示、12px muted 文字。
- 窄版：第一行同樣的順序，Push 鈕只顯示 26px 圖示；repo 選單上限見下方「移除 header 標題」。
- 變灰比照切換鈕的 Not set up：40% 透明、沒有 hover、按了沒反應、tooltip 照常。原因文字：「Detached HEAD: nothing to push」、「No commits yet」、「No remote」、「Several remotes; set remote.pushDefault or push from the Terminal」。
- 不跳確認框，不顯示 ahead／behind 數字。

**移除 header 標題**
- 寬版和窄版的 header 都拿掉「Git Graph」標題（Tab 名稱本來就是「git graph」），repo 選單成為第一個元素。
- 窄版 repo 選單上限：`width − 206`（28px padding、五顆 26px 圖示鈕、六個 8px 間距），下限 60、上限 260 不變。寬版多出的空間交給現有 spacer，不改任何元件的寬度上限。

**圖示**
- 新增 `upload.svg`、`cloud-upload.svg`（Lucide 原形，stroke-width 改 1.75，和其他圖示一致）。`LICENSE-Lucide.txt` 已涵蓋。

**要一起改的文件**
- `RECIPE.md`：開頭段落、header 順序（含去標題）、Narrow widths 公式與第一行內容、How it behaves 加 Push／Publish、Built from 的圖示清單與網路那句、Writes 清單、Done when。
- `CLAUDE.md` 的 Writes 那條、`README.md`／`README.zh-TW.md` 的按鈕清單、`preview.png`。

## Testing Decisions

- seam：`git.js` 的 upstream 讀取參數與 `pushState` 解析，寫在 `test/git.test.js`，用 `node --test` 執行。
  - 有 upstream → push，帶出 upstream 名稱。
  - upstream 為空 → publish；`[gone]` → publish。
  - remote 選擇的四層順序，以及多個 remote 都沒有設定、也沒有 origin → off。
  - 沒有 remote → off；detached（branch 為 null）、沒有 HEAD → off，各自的 reason。
  - 有 `[ahead 2]`、`[behind 1]` 這類 track 時仍是 push。
- 其餘（按鈕畫面、寬窄版、實際 push）依 RECIPE.md 的 Done when 在 app 裡手動驗證。

## Out of Scope

- Fetch 加 `--prune`（`[gone]` 要 prune 過才會出現；另開票）。
- Commit info 各分支列的 push 鈕、推非目前分支、push tag。
- 確認框、ahead／behind 計數、遠端領先時提示先 pull。
- 用 `ls-remote` 問遠端、帳密或 SSH 密語的處理（和 Fetch 一樣交給 git）。
- 多個 remote 時的選單。
