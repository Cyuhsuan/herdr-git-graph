# loading-ux 審查：正確性

- 面向：correctness（只看正確性；規範和 spec 符合度不在這份報告裡）
- 範圍：`git diff main...feat/loading-ux`（base `b3fe3c3`，head `14eba11`）
- 重點：`running`／`refreshing` 的生命週期、200ms／10 秒計時器、Delete 答覆延後執行、結果寫到哪個 repo、render 裡有沒有呼叫 notify

## 問題

### 1. 〔中〕〔正確性〕`reloaded()` 碰到 load() 的同步提早 return 時永遠不 resolve，`running` 會卡住
- 位置：mods/git-graph/main.js:591-593（`reloaded`）、mods/git-graph/main.js:301（`load` 的 `!folders.length` 分支）
- 觸發情境：用 repo 選單手動挑了 repo（`keyOf` 不看 folders，所以終端機變動不會觸發 load），Space 的 `folder` 是空字串（`SpaceInfo.folder`：「empty: that machine's home」，`locate()` 不會把空字串加進 folders），Action 執行中把這個 Space 的終端機全部關掉。git 結束時 `here` 為真，`reloaded()` 先 push resolver 再呼叫 `load()`，但 `load()` 在 `if (!folders.length) { this.root = null; ...; return; }` 直接 return：沒設 `loading`、沒進 finally，所以 `waiting` 一直沒有 resolve。結果是 `this.running` 一直不清：所有寫入鈕和切換鈕停在灰色、tooltip 寫「Wait for Fetch to finish」、轉圈不停，要等之後某個 load 跑完才解開（例如有新的終端機出現）。按 Refresh 也沒用，因為會走進同一個分支。
- 證據：
  ```js
  reloaded(cx) { return new Promise((resolve) => { this.waiting.push(resolve); this.load(cx); }); }
  // load():
  if (!folders.length) { this.root = null; this.rows = []; this.error = "No folder"; return; }
  ```
  只有 load 的 finally 會 `this.waiting.splice(0).forEach(...)`。
- 建議修法：在 `load()` 的提早 return 分支也把 `waiting` resolve 掉（例如抽一個 `drain()`，finally 和這個分支都呼叫）；或在 `reloaded()` 呼叫 `load()` 後檢查 `!this.loading` 就直接 resolve。
- 信心：可能（程式路徑確定，觸發要湊到手動挑 repo、Space 沒有 folder、終端機全關這三個條件）
- 處理：已修（本批 commit；無自動測試，spec Testing Decisions 不要求；`load()` 提早 return 分支一併 resolve `waiting`）

### 2. 〔輕〕〔正確性〕執行中 Delete 答覆過期時先記成已處理才 return，答覆被無聲丟掉，「Press Delete again」也不會出現
- 位置：mods/git-graph/main.js:459-464（`takeDelete`）
- 觸發情境：Delete dialog 開著時另一個 Action 開始了，使用者按下「Yes, delete」；Action 跑超過 15 秒（`DELETE_TTL`）。過期之後，只要 Action 還沒結束時有任何一次 render（hover、10 秒的 `still` notify 等），就會跑到 `this.answered = ans.at;`，接著進過期分支，碰到 `if (this.running) return;` 就 return。Action 結束後的 render 看到 `ans.at === this.answered`，第一行就 return 了。結果是 delete 沒執行，「Delete was not run… Press Delete again.」也不會顯示，`this.deleting` 一直留著舊的 d，dialog 早就關了。這違反 spec「不可無聲丟掉答覆」。
- 證據：
  ```js
  if (this.running && Date.now() - ans.at <= DELETE_TTL) return;
  this.answered = ans.at;              // ← 執行中且過期時也記下了
  if (Date.now() - ans.at > DELETE_TTL) {
    if (this.running) return;          // ← 之後不會再進來
  ```
- 建議修法：執行中一律在記 `answered` 之前 return（`if (this.running) return;` 移到 `this.answered = ans.at` 前面，不分新舊），過期分支裡的 `if (this.running) return;` 就可以刪掉。
- 信心：確定（邏輯）。實際能觸發的機率低：dialog 是 modal 而且會讓視窗變暗，askDelete 執行中也會擋，能在 dialog 開著時開始的 Action 目前只看到遠端分支 checkout 的 rev-list 回呼（`checkout()` 的 spawn），而 switch 很少超過 15 秒。
- 處理：已修（本批 commit；Delete 答覆執行中收到就標已處理、不刪除，header 紅字「Delete was not run: wait for <Action> to finish」；移除延後執行與 DELETE_TTL；RECIPE 已改）

### 3. 〔輕〕〔正確性〕換 Space 或換 repo 後，新 repo 裡同名 ref 的按鈕會轉圈而且沒有變灰
- 位置：mods/git-graph/main.js:1015（`mine`），以及 mods/git-graph/main.js:922、1112（header 的 `spinning`／`fetching`、`hold()`）
- 觸發情境：Side panel 在 Space A（repo R1）對 `branch:main` 按 Checkout 或 Delete，執行中切到 Space B（repo R2），R2 的某個 commit 上也有 `main`。`mine()` 只比對 `key` 和 `item`，沒比對 `running.root === this.root`，所以 R2 的 `main` 那顆鈕會轉圈、不變灰、可以按（按了在 `write()` 裡被無聲丟掉）。header 的 Fetch／Push 也一樣，在 R2 上會轉圈而且可按。spec「換 Space、換 Repo」寫的是在新的 Space「寫入鈕照樣變灰」。
- 證據：`const mine = (keys, item = null) => Boolean(this.running && keys.includes(this.running.key) && this.running.item === item);`；`hold(...self)` 也只看 key。
- 建議修法：`mine()` 和 `hold()` 的「自己這顆」判斷加上 `this.running.root === this.root`。不在同一個 repo 時，被按的鈕也照其他鈕變灰。
- 信心：確定
- 處理：已修（本批 commit；`pressed()` 比對 `running.root`）

### 4. 〔輕〕〔正確性〕Side panel 收起時結束的 Action，打開後跑兩次 Reload
- 位置：mods/git-graph/main.js:576-581（`write` 的隱藏分支）、mods/git-graph/main.js:1182-1186（render 的 stale catch-up）
- 觸發情境：Action 結束時 copy 被收起，`write()` 設 `this.stale = true`，然後每 300ms 輪詢一次。打開後 render 先因為 `stale` 跑一次 `load()`；輪詢醒來後再呼叫 `reloaded()`，前一個 load 還在跑就設 `again`，已經跑完就再開一個新的。不管哪種，都會多一次完整的 load（log、status、for-each-ref…），結果訊息也要等第二次跑完才出現。spec 和 RECIPE 寫的是「再顯示時跑一次 Reload」。另外，fetch 寫入 `.git` 也會讓 watch 在隱藏時設 `stale`，所以單純拿掉 `write()` 裡的 `this.stale = true` 不夠。
- 建議修法：輪詢結束後，如果已經有 load 在跑或排著（render 的 catch-up 一定是在 git 結束之後才開始的），就只把 resolver 放進 `waiting`，不再呼叫 `load()`；沒有的話才呼叫 `reloaded()`。
- 信心：確定
- 處理：已修（本批 commit；隱藏期間結束的 Action，再顯示時只跑一次 Reload）

### 5. 〔輕〕〔正確性〕執行中換到別的 Space 後，header 有時不帶 repo 名稱，看起來像在這個 Space 跑
- 位置：mods/git-graph/main.js:1208（`going`）
- 觸發情境：
  1. 換到沒有 repo 的 Space，或 `enter()` 剛把 `root` 設成 null、新 Space 的 load 還沒跑完時，`this.root && this.root !== r.root` 不成立，畫面顯示「Fetching from all remotes…」，沒有「in <repo>」。
  2. 超過 10 秒以後 `r.still` 優先，在別的 Space 也只顯示「Still fetching… (waiting for credentials?…)」，不帶 repo 名稱。
  這兩種情況下，使用者都會以為正在 fetch 的是眼前這個 Space。
- 建議修法：改用 `this.root !== r.root`（null 也算不同）來判斷要不要帶 repo 名稱，而且 `still` 文字也要帶，例如「Still fetching in <repo>… (…)」。
- 信心：確定
- 處理：已修（本批 commit；與 spec 3 同一處）

## 查過、沒有問題的部分

- 例外：`job` 丟例外會被 catch 成紅字結果；load 失敗（catch）或 `moved()` 提早 return 都會走 finally，`waiting` 會照常 resolve，`running` 會清掉。
- rerun：`reloaded()` 遇到進行中的 load 時設 `again`，`waiting` 只在之後一次沒有排隊的 load 結束時才 resolve，所以不會拿到 git 結束前就開始的那次 load 的結果。
- 200ms／10 秒計時器：每個 task 都會檢查 `this.running !== r`／`this.refreshing !== r`。task 本身要等 sleep 結束才離開，但這時已經不改狀態，不會留下殘餘效果。Refresh 連按兩次時，前一個計時器也會失效。
- `refreshing`：`settled()` 要等 scan、scanAgain、loading、again 全部空了才清，Refresh 自己的 load／scan 不是正在跑就是排著，不會被別人提早清掉；load 同步提早 return 時也會立刻清。
- 結果寫到錯的 repo：`here`／`this.root === root` 檢查兩次，`enter()` 和 `choose()` 換 repo 後結果會丟掉，不會 Reload。
- render 中呼叫 notify：新加的程式碼在 render 路徑上（`takeDelete`、`hold`、`going`）不會同步呼叫 `cx.notify()`，改狀態的地方都放在 `cx.spawn` + `sleep(0)` 裡。
- copy 關閉：依 `TaskOptions.owner` 預設，關掉 view 時 task 一起取消，不會有殘留的輪詢。
- 切換鈕：執行中變灰，Tab 和 Side panel 之間不會把 `running` 交接過去。
- `node --test`：79 項全數通過（`git.js` 沒有改）。

## 審查範圍

- base `b3fe3c3`（main），head `14eba11`（feat/loading-ux），共 13 個改動檔。
- 實際讀了 `mods/git-graph/main.js` 的完整 diff 和相關函式（load、scan、refresh、write、reloaded、takeDelete、render、enter、relocate、watch），以及 spec、RECIPE 的新增段落、`gpui-kit.d.ts` 裡的 `spawn`／`SpaceInfo`／`OverlaySpec`。
- 刻意沒看：README、GLOSSARY、CLAUDE.md 等文件的文字（屬 spec／standards 面向），以及 SVG 圖示。沒有在 app 裡實際執行。

## 結論

修完再 merge：第 1 項可能讓寫入鈕一直停在灰色、轉圈不停，要修；第 2 到 5 項是小問題，可以在同一輪一起修。
