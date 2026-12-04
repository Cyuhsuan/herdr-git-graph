# 審查報告：feat/push-button（面向：correctness）

範圍：`main...feat/push-button`（merge-base 為 main，head `b1debe0`），只看正確性。標示「已實測」的項目，都在 scratchpad 的臨時 git repo 裡跑過（git 本機版本），沒有動到 repo。

## 問題

### 1. 〔中〕〔正確性〕分支名以 `+` 開頭時，Publish 會變成強制推送（而且推的是另一個分支）
- 位置：mods/git-graph/main.js:685
- 觸發情境：目前分支叫 `+plus`（`git check-ref-format --branch +plus` 判定合法），而且沒有 Upstream，按下 Publish 會執行 `git push -u origin +plus`。git 把 `+plus` 當成「強制推送 `plus`」的 refspec：
  - 本機沒有 `plus` 分支時：`error: src refspec plus does not match any`，紅字報錯，還算無害。
  - 本機另外有 `plus` 分支時：已實測輸出 `+ 2bfa23d...1096d2a plus -> plus (forced update)`。遠端 `plus` 的歷史被覆寫，upstream 還被設到 `plus` 身上，`+plus` 本身沒有推出去。
- 證據：spec「寫入」寫明「永不使用 … `+refspec`」，CLAUDE.md 也規定「Nothing that deletes or rewrites history」。按鈕直接把 `this.branch` 當成 refspec 傳給 git。
- 建議修法：Publish 改用完整、不會被解讀成選項或強制旗標的 refspec，例如 `["push", "-u", p.remote, `refs/heads/${b}:refs/heads/${b}`]`。git 遇到這種寫法照樣會設定 upstream。
- 信心：確定（已實測）
- 處理：已修（本批 commit；測試：test/git.test.js「push state: …」；Publish 改為 `push -u -- <remote> refs/heads/<b>:refs/heads/<b>`，已用臨時 repo 實測 -u 仍設好 upstream）

### 2. 〔中〕〔正確性〕Push 狀態沒考慮 pushRemote／pushDefault：tooltip 和成功訊息寫的目的地，和 git 實際推的地方不同
- 位置：mods/git-graph/git.js:48、mods/git-graph/main.js:685-686
- 觸發情境：分支的 Upstream 是 `origin/main`，同時設了 `remote.pushDefault=fork`（或 `branch.main.pushRemote=fork`，三角工作流程常見）。按鈕顯示「Push main to origin/main」，但 `git push` 不帶參數時，git 依 `branch.<b>.pushRemote` → `remote.pushDefault` → `branch.<b>.remote` 的順序挑 remote。已實測：實際輸出是 `To ../fork.git  * [new branch] main -> main`，也就是在 fork 新建了分支，header 卻顯示綠字「Pushed main to origin/main」。
- 證據：`pushState` 只要有 upstream 就回 `{ kind: "push", upstream: name }`，完全不看 `settings`。Publish 分支有照 pushRemote／pushDefault 選 remote，Push 分支卻沒有，兩者不一致。
- 建議修法：`upstreamArgs` 的格式多讀 `%(push:remotename)`（已實測：上述情境回 `fork`，沒設定時回 `origin`）。push remote 和 upstream 的 remote（`%(upstream:remotename)`）不同時，tooltip 和訊息改寫成實際目的地，或者明確執行 `git push <upstreamRemote> HEAD`。spec 原文規定「Push：`git push`」和「Push <b> to <upstream>」，要改哪一邊需要人決定（見回報）。
- 信心：確定（已實測）
- 處理：已修（本批 commit；測試：push state: the target is where git pushes (push:short)…、without a push:short the target falls back…）

### 3. 〔中〕〔正確性〕窄版 `menuMax` 少算一個 8px 間距，repo 路徑長時第一行會溢出約 8px，切換鈕被裁掉
- 位置：mods/git-graph/main.js:845（第一行的組成在 :876-878）
- 觸發情境：寬度小於 620px，而且 repo 路徑夠長，選單撐到 `menuMax`。第一行的子元素有 picker、`div().flex_1()` spacer、Terminal、Fetch、Push、Refresh、切換鈕，共 7 個，所以有 6 個 gap（48px）。公式只扣 `5 * 8`，寬度在 258–465px 之間時，總寬會比可用寬度多 8px。row 設了 `overflow_hidden()`，最右邊的切換鈕會被裁掉 8px（26px 裡少了約三分之一）。
- 證據：spacer 是正常的 flex 子元素，即使寬度是 0，flex gap 也照樣算在它兩側。舊公式（有標題時，7 個子元素、只扣 5 個 gap）其實就少算了，只是原本靠標題寬度估成「about 66」吸收掉；拿掉標題後，這點餘裕沒了。
- 建議修法：改成 `width - 28 - 5 * SLOT - 6 * 8`（= `width − 206`），RECIPE 的 Narrow widths 一節同步改成「six 8px gaps」。
- 信心：可能（沒有 GUI 可以目視，推論依據是 flex gap 的規則）
- 處理：已修（本批 commit；公式改 `width − 206`，視覺驗證仍待 app 目視；RECIPE、spec、票 02 同步）

### 4. 〔輕〕〔正確性〕有和分支同名的 tag 時，`symbolic-ref --short` 回 `heads/<b>`，有 Upstream 卻顯示成 Publish
- 位置：mods/git-graph/main.js:292、mods/git-graph/git.js:29
- 觸發情境：分支 `main` 和 tag `main` 同時存在。已實測：`git symbolic-ref --short -q HEAD` 輸出 `heads/main`，於是 `for-each-ref … refs/heads/heads/main` 什麼都沒印，按鈕變成 Publish，tooltip 寫「Publish heads/main to origin」。`branch.main.pushRemote` 也比對不到（key 裡是 `main`）。實際按下去，git 仍會把 `main` 推上去並設好 upstream，所以不會造成損害，只是狀態判斷錯了。
- 證據：`this.branch` 原本只拿來顯示分支 pill，這次改成拿來組 ref 路徑和比對設定 key，名稱歧義就變成判斷錯誤。
- 建議修法：push 狀態改用 `git symbolic-ref -q HEAD` 的完整 ref（`refs/heads/...`）去查 for-each-ref，比對設定 key 和組 Publish refspec 時，用去掉 `refs/heads/` 前綴的名稱。
- 信心：確定（已實測）
- 處理：已修（本批 commit；測試：push state: the branch comes from the full ref…（headRefArgs／branchOf））

### 5. 〔輕〕〔正確性〕load 裡 root／branch 和 push 不是同時更新，有一小段時間按鈕會拿新 repo／新分支配舊的 push 狀態
- 位置：mods/git-graph/main.js:290-302
- 觸發情境：
  - 從 repo 選單換 repo：`this.root = root` 先寫入，接著要等兩次 git 才更新 `this.branch`，再等 `Promise.all` 才更新 `this.push`。
  - 在 Terminal 切換分支後由 watch 觸發 reload：`this.branch` 先變成新分支，`this.push` 還是舊的。
  這段時間只要畫面因為 hover 等原因重繪，或者按鈕的閉包還留著上一份 `p`，按下去時 `act()` 讀的是新的 `this.root`、`this.branch`，配上舊的 `p.kind`／`p.remote`，可能在新 repo 執行 `git push -u <舊 remote> <舊分支名>`，或是 tooltip 寫錯目的地。在遠端機器上 exec 比較慢，這段時間會更長。
- 證據：`press` 閉包在 render 時抓住 `p`，`this.branch` 則是按下時才讀；`act()` 用的是當下的 `this.root`。
- 建議修法：head、branch、push 先存在區域變數，等 `Promise.all` 和 `moved()` 檢查都通過後再一起寫入。另外把要推的分支名一併存進 `this.push`（例如 `p.branch`），`press` 只用 `p` 裡的值。
- 信心：可能（時間窗口很短，沒有在 app 裡重現）
- 處理：已修（本批 commit；head、branch、push 在 Promise.all 後一起寫入，push 狀態帶 root 與 branch，root 不符時按鈕視為無狀態；此為 main.js 內部時序，無 seam 可測）

### 6. 〔輕〕〔正確性〕load 走到「沒有 repo」分支時沒有清掉 `this.push`，按鈕仍顯示可按的舊狀態
- 位置：mods/git-graph/main.js:283 附近（`if (!root) { … }` 那段）
- 觸發情境：手選的 repo 已經不是 git repo，空間裡也找不到其他 repo，或者 Default repo 消失了，load 會設 `this.root = null`，但 `this.head`、`this.branch`、`this.push` 都保留舊 repo 的值。header 一律會畫出 Push 鈕，於是看起來可以按，tooltip 寫著「Push main to origin/main」，按下去卻因為 `act()` 檢查到 `!this.root` 而沒有任何反應。
- 證據：`enter()` 有重設 `this.push = null`，但這條路徑和 `choose()` 都沒有。
- 建議修法：在 `!root` 分支裡一併設 `this.head = this.branch = null; this.push = null;`。
- 信心：確定（讀程式碼確認；畫面本身沒有實際看過）
- 處理：已修（本批 commit；`!root` 分支清掉 head、branch、push；main.js 內部，無 seam 可測）

## 已查證、沒有問題的部分

- `upstream:short` 含 remote 名稱（`origin/main`），只拿來顯示，沒有再拆解。實測 track 欄位的格式：同步時是空字串，另有 `[ahead 1]`、`[gone]`。設定了 `branch.x.merge` 但遠端追蹤 ref 從沒 fetch 過，也會顯示 `[gone]`，這時判成 Publish，符合預期。
- 各種空輸出或失敗：`for-each-ref` 沒印東西時判成 Publish；`git config --get-regexp` 沒有符合項時 exit 1，`out()` 會把它當空字串；`git remote` 失敗時判成「No remote」。這些都合理。
- `config -z` 的格式是 `key\nvalue\0`（已實測）。section 名稱和變數名稱會轉成小寫、子節保留原本大小寫，比對 `branch.<b>.pushremote` 的方式正確。多個同名值時取最後一個，和 git 的行為一致。
- remote 的選擇順序符合 spec：pushRemote → pushDefault → 只有一個 remote 時用它 → origin。
- 三個讀取指令都透過 `git()` 加上 `READ`；寫入走 `act()`，不加 `READ`，這是正確的。
- 換 space 時，`enter()` 會重設 `push`；`Promise.all` 之後有 `moved()` 檢查。load 一次只跑一個（用 again 旗標排隊）。`act()` 結束時會重新 load，Publish 設好 `-u` 之後，下一次 load 就顯示 Push。
- 執行中（busy）按鈕 tooltip 顯示「Working…」，`act()` 會擋掉重複按下。狀態為 off 時不掛 `on_click`。
- 分支名不能含 `*`、`?`、`[`、`:`，所以 for-each-ref 的 pattern 不會被當成 glob 誤判。
- `node --test`：63 個測試全部通過。

## 審查範圍

- base：`main`；head：`feat/push-button`（`b1debe0`）；改動 13 個檔案。
- 實際看過：`mods/git-graph/git.js`、`mods/git-graph/main.js` 的改動，以及它們牽涉到的 `load`、`act`、`enter`、`choose`、`picker`、`switcher`、`iconButton`、`render` 裡的 header 部分。spec 和票只用來對照預期行為。
- 刻意沒看：規範面向、spec 面向（文件同步、驗收勾選）、測試覆蓋度、SVG 內容、preview.png。

## 結論

修完再 merge。第 1 項會違反「不改寫歷史」的硬性規定，第 2 項的成功訊息會誤導使用者推到了哪裡。這兩項觸發條件都不常見，但都已經實測確認；第 3 項是窄版溢出，屬於驗收項目之一。
