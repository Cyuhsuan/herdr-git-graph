# 刪除分支按鈕與 Delete dialog

## Problem Statement

Git Graph 能建分支、Checkout、Push，卻不能刪分支。PR 合併後要清掉本機分支或遠端分支，都得開 Terminal 打 `git branch -d`／`git push --delete`。使用者希望在 Commit info 的分支列上直接刪，刪之前一定先跳出確認，刪除邏輯照 VS Code 的 Git Graph。

## Solution

Commit info 每一列 branch 和 remote 的 Checkout（或目前分支的綠色勾）右邊，加一顆紅色的刪除圖示鈕。按下去先打開 **Delete dialog**（視窗正中、背景變暗），寫明要刪什麼，按「Yes, delete」才執行。

| 列 | 按鈕 | Delete dialog | 執行 |
|---|---|---|---|
| branch（不是目前分支） | 紅色 `trash-2` | 「Are you sure you want to delete the branch X?」＋ Force Delete 勾選＋（有同名遠端分支時）Delete on remote 勾選 | `git branch -d -- X`；勾 Force Delete 時 `-D` |
| branch（目前分支） | 變灰，tooltip「Cannot delete the current branch」 | 無 | 無 |
| remote（不是遠端預設分支） | 紅色 `trash-2` | 「Are you sure you want to delete the remote branch origin/X?」 | `git push --delete -- origin refs/heads/X` |
| remote（遠端預設分支） | 變灰，tooltip「Default branch of origin」 | 無 | 無 |
| tag | 空的 26px 欄位，維持對齊 | 無 | 無 |

用語以 `GLOSSARY.md` 的 **Remote branch**、**Delete on remote**、**Force delete**、**Delete dialog** 為準；為什麼按鈕可以刪東西，見 `docs/adr/0002-delete-refs-after-confirmation.md`。

## User Stories

1. PR 合併後，我在本機分支那一列按紅色刪除鈕，Delete dialog 問「Are you sure you want to delete the branch feat/x?」，按「Yes, delete」後分支消失，header 綠字「Deleted branch feat/x (was abc1234)」。
2. 分支是 squash 合併的，git 認為它沒合併，`-d` 失敗，header 紅字顯示 git 的訊息（「error: the branch 'feat/x' is not fully merged」等）；不會自動改用 `-D`。
3. 我勾了 Force Delete 再刪，同一個分支被刪掉；勾選下方的灰字提醒我，只在這個分支上的 commit 會不在任何分支上，可以用刪除後顯示的 hash 救回。
4. 遠端也有同名分支時，Delete dialog 多一個「Delete this branch on the remote too (origin)」勾選，預設不勾；勾了之後先刪本機（`-d`／`-D`），成功才依序刪各 remote 上的同名分支；某個 remote 失敗就顯示它的名字（紅字，本機已經刪了）。列出的 remote 不含「該分支是那個 remote 預設分支（`<remote>/HEAD` 指向）」的；都不剩就不出現勾選。
5. 我在 remote 那一列按刪除，Delete dialog 問「Are you sure you want to delete the remote branch origin/feat/x?」，確認後遠端分支被刪，header 綠字「Deleted origin/feat/x」。
6. 遠端分支其實早就被別人刪了（我沒 Fetch），`push --delete` 回報「remote ref does not exist」，Git Graph 改成只刪本機的 **Remote branch**，header 綠字「origin/feat/x was already gone; removed it here」。
7. 目前分支、`origin/HEAD` 指向的遠端預設分支，刪除鈕都變灰，tooltip 寫原因，按了沒反應。
8. Delete dialog 裡 Enter 等於「Yes, delete」，Esc 等於「Cancel」；點 dialog 外面不會關掉它。
9. 刪除失敗（分支在別的 worktree 被 checkout、遠端拒絕刪除、沒有權限）時，header 紅字顯示 git 的訊息，graph 重新載入。

## Implementation Decisions

**讀取（每次 load 讀一次，只讀本機，不連網）**
- 每次 load 多讀一次 `git for-each-ref --format=%(refname)%1f%(symref) refs/remotes`，加 `READ`。用途有兩個：
  - 找同名的遠端分支：本機分支 X 對每個 remote R，`refs/remotes/R/X` 存在就算（Commit info 只拿得到這個 commit 上的 ref，同名遠端分支可能在別的 commit 上，所以要另外讀）。
  - 找遠端預設分支：`refs/remotes/R/HEAD` 的 symref 指向的那一條。
- remote 名稱：`git remote` 的清單（已經為 Push 讀了）裡，取能當 remote 分支名前綴（後面接 `/`）的最長一個，讓含 `/` 的 remote 名稱也拆得對；開對話框時拆好、存起來，拆不出來（例如 `git remote` 讀取失敗）就不顯示刪除鈕，不退回「第一個 `/`」去猜。Checkout 現在用的「第一個 `/` 之前」不在這次範圍內改。
- `git remote` 和 `for-each-ref refs/remotes` 每次 load 都讀（detached HEAD 或沒有 commit 也一樣）。
- 參數和解析放在 `git.js`（例如 `remoteRefsArgs()`、`remoteRefs(stdout)` 回傳 `{ branches: Set<"R/X">, defaults: Set<"R/X"> }`、`splitRemote(name, remotes)` 回傳 `{ remote, branch }` 或 null）；讀取失敗時 `main.js` 傳 `""`，此時沒有同名遠端分支、也沒有預設分支（不擋、不顯示勾選）。

**寫入（都經過 `write()` 這個共用骨架，`act()` 和刪除都用它；逾時 120 秒，結束後重新載入）**
- 刪除本機分支：刪之前先記下分支的 hash（Commit info 選的 commit 就是它）。`git branch -d -- X`，勾 Force Delete 時 `git branch -D -- X`。成功訊息「Deleted branch X (was abc1234)」，hash 取自 git `branch -d` 自己的輸出（「Deleted branch x (was abc1234).」），取 7 碼，不用開對話框時選的 commit。
- 一併 Delete on remote：本機先刪（`-d`／`-D`），失敗就停（不碰遠端）；成功後對每個有同名分支（且不是該 remote 預設分支）的 remote R，依序 `git push --delete -- R refs/heads/X`。任何一個失敗就停下，紅字「Deleted branch X (was abc1234), but not on R: <錯誤>」。stderr 含「deleting a non-existent ref」（exit 0）或失敗訊息「remote ref does not exist」視為遠端早就沒了。
- 刪除 remote 分支：`git push --delete -- R refs/heads/X`。stderr 含「deleting a non-existent ref」（標準 git server：exit 0，push 自己會清掉 tracking ref）或 push 失敗且含「remote ref does not exist」時，成功訊息「R/X was already gone; removed it here」，只有後者才再跑 `git branch -d -r -- R/X`；否則成功訊息「Deleted R/X」。
- 失敗時 header 紅字顯示 stderr 前三行，和其他動作一樣。
- 永不使用 `--force`、`--force-with-lease`、`+` refspec；`--delete` 只出現在上面兩處，而且只從 Delete dialog 執行。tag 不刪。

**Delete dialog**
- `window.open_dialog` 在 Herdr App 不能用（2026-12-04 spike：報「needs a ShellRoot as the window's first view」）。改用 `openOverlay({ mod: "git-graph", kind: "dialog", modal: true, width: 440, height: <依內容>, props: { dialog: {...} } })`：視窗正中、背景變暗、點外面不關（spike 已確認能開、重畫、經 shared state 回傳、`closeOverlay` 能關；點擊與 Enter／Esc 未測）。
- 對話框是 git-graph 自己的另一個副本。`init` 一開始看到 `props().dialog` 就進「對話框模式」：不讀 repo、不跑 git、不監看資料夾、不處理 `git-graph.goto`，只畫對話框並取得鍵盤焦點。`props.dialog` 帶 `{ id, kind: "branch" | "remote", name, remotes }`（`remotes` 是 Delete on remote 勾選要列的 remote，沒有就空陣列）。
- 按「Yes, delete」（或 Enter）：寫 shared state `git-graph.delete = { id, force, remote, at }`，然後 `closeOverlay(props().overlay)`。按「Cancel」（或 Esc）：只關掉，不寫。
- 原本的線圖開對話框時記下 `this.deleting = { id, overlay, ...要刪的 ref }`（`id` 每次新產生）。它在 render 時看到 `git-graph.delete` 的 `id` 等於自己的 `deleting.id`、且 `at` 在 15 秒內，就在 render 之後的 task 裡執行刪除（和 `git-graph.goto` 一樣：render 中不能改狀態），然後清掉 `deleting`。不符合的 `id` 一律忽略，所以另一個 Git Graph 副本不會誤執行。
- 內容由上到下：標題文字（13px）；本機分支才有的 Force Delete 勾選，下方一行 11px dim 字「Commits only on this branch will be on no branch (restorable from the hash shown after deleting).」；有同名遠端分支時的 Delete on remote 勾選「Delete this branch on the remote too (origin)」，多個 remote 時括號內用逗號列出全部；最後一行右對齊「Cancel」與紅色的「Yes, delete」。
- 勾選預設都不勾，每次開都重來，狀態存在對話框副本裡。勾選框用 div 自己畫（14px、圓角 3、勾選時填 `t.ansi1`），不用 `gpui-base` 的 `Checkbox`。
- 「Yes, delete」：文字和框線 `t.ansi1`，其餘同現有按鈕。執行中所有按鈕照常共用 `busy`，header 顯示「Working…」。
- 選的 commit、repo 或 space 改變時，原本的線圖清掉 `deleting`，並在 render 之後的 task 裡 `closeOverlay(deleting.overlay)` 關掉對話框（不執行；Side panel 換 space 發生在 render 中，不能直接關）。
- 同時間只有一個 Delete dialog；開 Delete dialog 時，打開中的 Pull and switch 框、New branch／New tag 名稱框收起。

**畫面**
- 分支列從「kind、名稱、複製、Checkout（或綠勾、或 tag 的空格）」變成多一個 26px 欄位：刪除鈕，用現有 `iconButton`，圖示顏色 `t.ansi1`。tooltip：「Delete branch」／「Delete remote branch」。
- 變灰比照 Push 鈕的 off：40% 透明、沒有 hover、按了沒反應、tooltip 照常；變灰時圖示仍是紅色。
- tag 列的第四欄是空的 26px 格子。

**圖示**
- 新增 `trash-2.svg`（Lucide 原形，stroke-width 改 1.75，和其他圖示一致）。`LICENSE-Lucide.txt` 已涵蓋。

**要一起改的文件**
- `RECIPE.md`：開頭段落（按鈕數與「不刪除」那句）、What you see 的 Commit info 列、How it behaves 加刪除與 Delete dialog、Built from 的圖示清單與 import、讀取清單、Writes 清單、Watch out、Done when。
- `CLAUDE.md` 的 Writes 那條、`main.js` 開頭註解、`README.md`／`README.zh-TW.md` 的按鈕清單、`preview.png`（Commit info 有刪除鈕）。
- `docs/adr/0002` 的 Consequences 補一句：遠端預設分支和目前分支不能刪。

## Testing Decisions

- seam：`git.js` 的遠端分支讀取參數與解析，寫在 `test/git.test.js`，用 `node --test` 執行。
  - `remoteRefs`：一般遠端分支進 `branches`；`R/HEAD` 不進 `branches`，它的 symref 目標進 `defaults`；空字串 → 兩個都空；多個 remote 各自的 HEAD。
  - `splitRemote`：一般情況；remote 名稱含 `/` 時取最長前綴；沒有符合的 remote → null。
  - 同名遠端分支的判斷（例如 `sameName(branch, remotes, refs)` 回傳 remote 清單）：沒有、一個、多個。
  - 寫入參數（例如 `deleteBranchArgs(name, force)`、`deleteRemoteArgs(remote, branch)`、`dropRemoteRefArgs(remote, branch)`）：含 `--` 與完整 refspec，分支名以 `-` 或 `+` 開頭時不會被當成選項或強制推送。
  - 「remote ref does not exist」的判斷（例如 `remoteGone(stderr)`）。
- 其餘（Delete dialog、按鈕畫面、實際刪除）依 RECIPE.md 的 Done when 在 app 裡手動驗證。

## Out of Scope

- 刪 tag、刪 remote 分支時順便刪本機分支（VS Code 也不做）。
- 改 Checkout 拆 remote 名稱的方式。
- reset、rebase、force push 等改寫歷史的動作。
- 刪除後的 undo 按鈕（只在訊息裡留 hash）。
- 多選、批次刪除、清掉所有 `[gone]` 分支。
- 用 `ls-remote` 問遠端是否真的有這個分支。
