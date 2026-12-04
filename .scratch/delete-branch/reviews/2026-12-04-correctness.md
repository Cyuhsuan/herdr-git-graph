# 審查報告：delete-branch（正確性）

- 面向：correctness
- 範圍：`main...feat/delete-branch`（base 5fa084b，head 1e092ac），13 個檔案；程式碼是 `mods/git-graph/main.js`、`mods/git-graph/git.js`、`test/git.test.js`
- 驗證方式：讀程式碼，加上在 scratchpad 建本機 bare remote 實際跑 `git push --delete`、`git branch -d/-D/-d -r`、`for-each-ref`（Apple Git 2.50.1）；`node --test` 76 個全過

問題依嚴重度排序。

### 1. 〔中等〕〔正確性〕勾 Delete on remote 時先刪了遠端，`git branch -d` 反而會失敗，最後遠端已刪、本機沒刪
- 位置：mods/git-graph/main.js:449-457（`runDelete` 本機分支這段）
- 觸發情境：本機分支 X 推過、upstream 是 origin/X，但還沒合進目前分支（最常見的是 PR squash 合併之後）。不勾 Delete on remote 時，`git branch -d X` 會成功：git 只檢查 X 有沒有合進 upstream，頂多印一行 warning。勾了之後先跑 `git push --delete -- origin refs/heads/X`，成功後 refs/remotes/origin/X 跟著被刪；接著 `-d` 找不到 upstream，改成檢查 X 有沒有合進 HEAD，結果報「error: the branch 'X' is not fully merged」。header 只顯示這行紅字，遠端分支已經沒了，本機分支還在。spec 的主要情境（PR 合併後本機和遠端一起清掉）在 squash 合併時一定會掉進這個半套狀態。有多個 remote 時，如果第 2 個失敗，訊息也不會說第 1 個已經刪掉。
- 證據：在 scratchpad 重現過（feat/b 推到 origin，切回 main）。
  - 只刪本機：`git branch -d -- feat/b` → `warning: deleting branch 'feat/b' that has been merged to 'refs/remotes/origin/feat/b', but not yet merged to HEAD`、`Deleted branch feat/b`，code 0。
  - 先刪遠端：`git push --delete -- origin refs/heads/feat/b` code 0，接著 `git branch -d -- feat/b` → `error: the branch 'feat/b' is not fully merged`，code 1。
- 建議修法：沒勾 Force Delete 時，先刪遠端之前預檢本機能不能刪，例如 `git merge-base --is-ancestor refs/heads/X HEAD`。或改成先確認本機分支合進了「刪完遠端之後還會存在的」基準。預檢不過就停下，不碰遠端，訊息提示要勾 Force Delete。另外，失敗訊息要列出已經刪掉的 remote。
- 信心：確定
- 處理：已修（本批 commit；使用者決定 Q35：本機先刪，成功才刪各 remote，某個 remote 失敗時紅字點名、本機已刪；因此 `-d` 不再被先刪遠端搞壞，不需預檢；測試：靠順序，無新 seam）

### 2. 〔中等〕〔正確性〕「遠端分支早就不存在」的分支走不到：用完整 refspec 時 git 不會回報 remote ref does not exist
- 位置：mods/git-graph/main.js:437-443（`dropRemote`）、mods/git-graph/git.js 的 `remoteGone`、`deleteRemoteArgs`
- 觸發情境：遠端分支已經被別人刪掉，本機沒 Fetch，從 remote 列刪除。`git push --delete -- origin refs/heads/X` 的目標是 `refs/` 開頭的完整名稱，git 在 `match_explicit` 直接建出目標 ref 並送出刪除。伺服器（標準 git receive-pack）只回一行 `remote: warning: deleting a non-existent ref`，exit 0，同時把 refs/remotes/origin/X 清掉。所以 `remoteGone` 永遠不會被呼叫，header 顯示的是「Deleted origin/X」，不是 spec User Story 6 寫的「origin/X was already gone; removed it here」。RECIPE.md:195 Done when 的手動檢查會失敗。最終狀態是對的（遠端和本機的 Remote branch 都不在了），沒有資料風險，但票 02 勾成已完成的這項實際上沒做到。只有不加 `refs/heads/` 的簡寫（`git push --delete origin X`）才會出現「unable to delete 'X': remote ref does not exist」。
- 證據：在 scratchpad 跑過。
  - `git update-ref refs/remotes/origin/gone HEAD; git push --delete -- origin refs/heads/gone` → `remote: warning: deleting a non-existent ref`、` - [deleted] gone`，code 0，`origin/gone` 被移除。
  - 改用 `file://` URL，結果相同。
  - 簡寫 `git push --delete -- origin gone2` → `error: unable to delete 'gone2': remote ref does not exist`，code 1。
  - GitHub 等託管服務的伺服器回應沒有實測，待確認。
- 建議修法：二選一，交給人決定。(a) 保留完整 refspec（防 `-`／`+` 名稱），另外把 stderr 裡的 `deleting a non-existent ref` 也當成「already gone」，`remoteGone` 留著給會直接報錯的伺服器用。(b) 承認這個情況和一般刪除分不出來，改 spec、RECIPE 和 Done when，拿掉這個訊息。
- 信心：標準 git 伺服器上確定；託管服務待確認
- 處理：已修（本批 commit；使用者決定 Q37：stderr 含 `deleting a non-existent ref`（exit 0）或失敗的 `remote ref does not exist` 都顯示 already gone，只有後者才跑 `branch -d -r`；測試：`remoteGone: both of git's messages…`、`remoteRefMissing…`）

### 3. 〔中等〕〔正確性〕Delete dialog 開著時分支被移動，確認後刪的是新位置，訊息卻給舊 hash（Force Delete 時救回用的 hash 是錯的）
- 位置：mods/git-graph/main.js:401（`deleting.hash = this.sel`）、mods/git-graph/main.js:457（成功訊息用 `d.hash`）、mods/git-graph/main.js:339（load 只在選的 commit 消失時才 `close()`）
- 觸發情境：在 commit C 上對分支 X 打開 Delete dialog。對話框還開著時，terminal 或 agent 在 X 上 commit（或 reset、rebase）。folder watch 重新 load 後，C 還在歷史裡，所以 `sel` 沒變、`deleting` 也還在，takeDelete 的檢查（`sel`／`root`／`space`）全部通過。按 Yes 會刪掉 X 的新 tip，訊息卻寫「(was <C 的 7 碼>)」。勾 Force Delete 時，新 commit 變成沒有分支指向，訊息提供的救回 hash 又是錯的；ADR 0002 拿「訊息裡的 hash」當救回手段，這個保證就破了。
- 證據：`git branch -D` 的 stdout 自己就有正確的 hash（實測 `Deleted branch +y (was 4213317).`）。目前程式沒有用這個輸出，也沒有在刪除前確認 `refs/heads/X` 還指著 `d.hash`。
- 建議修法：刪除前跑 `git rev-parse --verify -q refs/heads/X`，不等於 `d.hash` 就停下並提示「X moved; nothing deleted」。至少要讓成功訊息的 hash 改從 git 輸出的 `(was <hash>)` 取。也可以在 load 後檢查：選的 commit 的 refs 已經不含 `deleting.name` 時就 `dismiss()`。
- 信心：確定（觸發要靠外部同時改分支；這個使用情境常有 agent 在 terminal 跑，發生機率不算低）
- 處理：已修（本批 commit；使用者決定 Q38：hash 取自 git `branch -d` 輸出 `(was abc1234).`；測試：`deletedHash: the hash git prints…`）

### 4. 〔輕微〕〔正確性〕remote 列刪除時才重新拆 remote 名稱，讀不到時退回「第一個 `/` 之前」，可能對錯的 remote 送出刪除
- 位置：mods/git-graph/main.js:446（`splitRemote(d.name, this.remoteInfo().names) ?? splitRemote(d.name, [d.name.split("/")[0]])`）
- 觸發情境：`askDelete` 開對話框時已經用 `git remote` 清單拆對了（例如 remote `team/a` 加 branch `x`），但沒有存下來。對話框開著時如果有一次 load 讀 `git remote` 失敗（`this.remotes.names` 變成空），或 remote 清單變了，`runDelete` 就退回第一個 `/`，拆成 remote `team`、branch `a/x`，執行 `git push --delete -- team refs/heads/a/x`。剛好同時有 `team` 這個 remote、上面也有 `a/x` 分支時會刪錯；沒有的話只會失敗。機率很低，但這是「刪錯東西」這一類的問題。
- 證據：`deleting`（main.js:401）只存了 `name`；`remoteInfo()` 每次讀的是當下的 `this.remotes`。
- 建議修法：在 `askDelete` 把 `splitRemote` 的結果（`{ remote, branch }`）存進 `deleting`，`runDelete` 直接用，拿掉第一個 `/` 的退路（拆不出來時本來就不顯示按鈕）。
- 信心：確定（觸發機率很低）
- 處理：已修（本批 commit；askDelete 存下 `splitRemote` 結果，runDelete 直接用，拿掉第一個 `/` 的退路，拆不出來本來就不顯示按鈕；無新測試，屬 main.js 流程）

### 5. 〔輕微〕〔正確性〕Side panel 換 space 時，在 render 中呼叫 `closeOverlay`
- 位置：mods/git-graph/main.js:1070 → 177（`relocate` → `enter`）→ 134（`close()`）→ 380／383-388（`dismiss()` → `closeOverlay`）
- 觸發情境：Side panel 的副本開著 Delete dialog 時，active space 被切換（例如 app 層的快捷鍵，或從其他地方切換；對話框是 modal，滑鼠點不到背景）。`render()` 裡的 `relocate()` 會呼叫 `enter()`，一路走到 `closeOverlay`，等於在 render 中改了視窗狀態。spec 和現有的 `request()`／`takeDelete()` 都刻意把這類操作延到 render 之後的 task。Herdr 是否允許在 render 中 `closeOverlay` 沒有實測。
- 證據：`request()` 的註解寫「render() calls this, and selecting re-renders, which a render may not ask for: do it right after」；`dismiss()` 沒有延後執行。
- 建議修法：`dismiss()` 先清掉 `deleting`，`closeOverlay` 放進 `cx.spawn(async (cx) => { await cx.sleep(0); closeOverlay(id); })`。或在 `enter()` 只記下要關的 overlay id，render 之後再關。
- 信心：可能（待在 app 確認）
- 處理：已修（本批 commit；`dismiss()` 只清 `deleting` 並把 overlay id 放進佇列，`flushClose()` 在 render 之後的 task 才 `closeOverlay`；在 app 內是否仍需確認交主 session）

## 查過、沒有問題的項目

- 對話框副本：`init`／`render` 一看到 `props().dialog` 就提早 return，不跑 `relocate`、`scan`、`load`、`watch`、`nextCommand`，也不處理 `request()`／`takeDelete()`。Herdr 在拆掉 View 時呼叫的 `close()` 只會碰到不存在的 `deleting`，沒有副作用。
- `git-graph.delete` 的回覆：有 `id` 比對（每次隨機產生）、15 秒 TTL、`answered` 去重，task 內再檢查 `this.deleting !== d`。連按 Enter 或按鍵重複送出的多次回覆只會執行一次；其他副本的回覆、或重啟前留在 shared state 的舊回覆，都不會被執行。
- 分支名以 `-`／`+` 開頭：git 本來就不允許建立 `-x` 這種分支；`+y` 實測過 `git branch -d -- +y`、`git push --delete -- origin refs/heads/+y`、`git branch -d -r -- origin/+z` 都正確。`git push` 也接受 `--` 放在 repository 前面。
- remote 名稱含 `/`：`for-each-ref` 的輸出（`refs/remotes/team/a/HEAD^_refs/remotes/team/a/main`）、`splitRemote` 取最長前綴、`sameName` 都正確（例外是第 4 條的退路）。
- 讀取失敗的退路：`git remote`／`for-each-ref` 失敗時當成空字串，不顯示勾選、不把按鈕變灰；`remoteInfo()` 會擋掉屬於其他 repo 的舊資料。
- `busy` 與並行的 load：`runDelete` 和 `act()` 一樣共用 `busy`，結束時 `load()`，load 進行中時改設 `again`。選的 commit 消失、換 repo、換 space 時，`close()`／`select()` 都會 `dismiss()`。
- 目前分支、或在其他 worktree checkout 的分支：git 自己會拒絕刪除（實測 `cannot delete branch 'main' used by worktree`），header 紅字顯示。

## 審查範圍

- base 5fa084b（`main` 的 merge-base），head 1e092ac（`feat/delete-branch`），13 個檔案。
- 刻意沒看：文件（RECIPE、README、GLOSSARY、ADR）的文字是否和程式一致，屬於 spec／standards 面向；對話框的高度與排版；在 Herdr App 裡實際點按。

## 結論

修完再 merge。沒有會在使用者不知情時刪錯東西的嚴重問題，但第 1 條會讓主要情境（squash 合併後一起刪遠端）落到「遠端已刪、本機沒刪」的半套狀態；第 3 條會讓 Force Delete 給出錯誤的救回 hash。第 2 條需要人決定要修程式還是改 spec。
