# 審查報告：feat/loading-ux（面向：standards）

- 審查範圍：`git diff main...feat/loading-ux`（merge-base `b3fe3c3`，head `14eba11`），13 個檔案
- 規範來源：`CLAUDE.md`（Architecture、Maintaining）、`RECIPE.md`「Watch out」、`GLOSSARY.md`、`docs/adr/0001`、`docs/adr/0002`，加上 matt `code-review` 的 Fowler smell 基準（每條都是判斷題；repo 規範明文允許的寫法不回報）
- 結果：沒有違反 repo 硬性規範的程式碼。文件同步有 2 條輕微問題，smell 判斷題 5 條

## 已核對、沒有問題的規範

- `init` 在 `checking()` 之前只做欄位指定（`refreshing`、`running`、`waiting`），沒有跑 git，也沒有等待（CLAUDE.md、Watch out）。
- 所有寫入仍然只經過 `write()`；沒有新增 git 指令，也沒有任何會改寫歷史或不經 Delete dialog 的刪除（CLAUDE.md Writes、ADR 0002）。
- `reloaded()` 走 `load()`，所以讀取仍然帶 `READ`；一次只跑一個 load、執行中的請求設 rerun 旗標的規則沒有被繞過（Watch out）。
- spinner 用原生的 `.spin(800)`，沒有用重繪來推動動畫（Watch out：「The spinner turns natively」）。
- 顏色只來自 `theme()`（`t.muted`），imports 沒有變動。
- `takeDelete()` 新增的逾時分支同樣在 render 之後的 task 裡改狀態（`cx.sleep(0)`），符合「a task after render」的規則。
- 新圖示 `loader-circle.svg` 取自 Lucide，兩份 README 的授權段與 RECIPE 的圖示清單都已補上，`LICENSE-Lucide.txt` 是通用的 ISC 聲明，不需要逐一列名（Maintaining）。
- 兩份 README 同步更新（Maintaining）。`preview.png` 沒換：spec.md 寫明「只有在預覽畫面會出現執行中狀態時才需要換；預設不換」，閒置畫面的外觀也沒變，所以不算問題。
- GLOSSARY 新增 Action、Refresh、Reload 三個詞；RECIPE 和 CLAUDE.md 新增的文字照這三個詞的定義使用。
- 分支上的合併 commit（`Merge ticket 05 into …`）沒有 conventional prefix，但個人層流程規定保留 merge commit、最後在本機 squash，所以不列為問題。

---

### 1. 〔輕〕〔規範〕RECIPE「Watch out」還寫著已經移除的 `busy`
- 位置：RECIPE.md:179
- 觸發情境：照 RECIPE 讀寫入流程的人會去找 `busy` 旗標，但這個旗標已經被 `running` 取代（main.js:556 `write()`），main.js 裡也搜不到 `this.busy`。
- 證據：RECIPE.md:179 原文是「Every write goes through one helper (`write()`, used by `act()` and by the delete): busy, header note, reload.」；CLAUDE.md「Maintaining」規定「When behavior or look changes, update `RECIPE.md` … in the same change」，而且 RECIPE 是「the source of truth」。
- 建議修法：改成「…: one at a time (`running`, until its Reload ends), header note, reload.」。
- 信心：確定
- 處理：已修（本批 commit；RECIPE 的 busy 改寫）

### 2. 〔輕〕〔規範〕RECIPE 說 Delete dialog 的答覆「never lost」，但程式在 15 秒後會放棄執行，這個行為和提示文字都沒寫進 RECIPE
- 位置：RECIPE.md:90；main.js:458-466（`takeDelete()`）
- 觸發情境：Fetch 跑了超過 15 秒（例如在等帳密，最長可到 120 秒），這段期間在 Delete dialog 按了「Yes, delete」。Fetch 結束時答覆已經超過 `DELETE_TTL`，所以刪除不會執行，header 改顯示「Delete was not run: it waited too long for the other action. Press Delete again.」。RECIPE 對這個情況只寫了「a Delete dialog answer are never lost to a running action」。
- 證據：票 02 的 Answer 把「超過 15 秒就不執行並提示」記成刻意的做法，但 RECIPE 沒有同步。Maintaining 規定行為改變時要在同一個 change 裡更新 RECIPE。（行為本身是否符合 spec 屬於 spec 面向，這裡只看文件有沒有同步。）
- 建議修法：在 RECIPE.md:90 的句尾補上「a Delete dialog answer waits for the action to end; if that takes longer than 15 seconds (`DELETE_TTL`) it is not run and the header says "Delete was not run: …"」，並把 "never lost" 改成 "never silently lost"。
- 信心：確定
- 處理：已修（本批 commit；Delete 答覆執行中收到就標已處理、不刪除，header 紅字「Delete was not run: wait for <Action> to finish」；移除延後執行與 DELETE_TTL；RECIPE 已改）

### 3. 〔判斷題〕〔規範〕Repeated Switches／Duplicated Code：「這顆是不是被按下的那顆」用四種寫法各算一次
- 位置：main.js:861（`hold(...self)`）、main.js:913 與 922（`pushButton`）、main.js:1015-1017（`details` 裡的 `mine`／`lock`／`spin`）、main.js:1112-1114（header 的 `fetching`／`waitFetch`）
- 觸發情境：同一件事（這顆按鈕要變灰、轉圈，還是照常）有四份判斷：`hold` 只比 key；`pushButton` 先用 `hold("push","publish")` 判斷要不要變灰，再寫一次 `this.running.key === "push" || … "publish"` 判斷要不要轉圈；Fetch 也是同樣兩段；`details` 另外比 key 和 item。之後新增 Action 或改判斷條件時，要改好幾個地方。
- 證據：
  ```js
  const wait = this.hold("push", "publish");
  const spinning = Boolean(this.running?.shown && (this.running.key === "push" || this.running.key === "publish"));
  ```
- 建議修法：抽成一個 helper，例如 `pressed(keys, item = null) → { wait, spin }`，`details`、`pushButton` 和 header 的 Fetch 都改呼叫它，`hold` 就可以收掉。
- 信心：可能
- 處理：已修（本批 commit；`pressed(keys, item)` 收斂成一份並比對 repo；`hold` 移除）

### 4. 〔判斷題〕〔規範〕Data Clumps：「等待提示、變灰、轉圈」三個值總是一起傳，`iconButton` 的位置參數已經有 9 個
- 位置：main.js:899（`iconButton(id, icon, tip, t, action, on, off, color, spinning)`）、main.js:868（`button(..., spinning, wait)`）、main.js:542（`act(key, args, cx, done, next, item)`）；呼叫端在 main.js:1031、1039、1043、1060，以及 New tag 那一行
- 觸發情境：每顆 Commit info 按鈕都寫成 `lock(X) ?? 原 tooltip, …, false, Boolean(lock(X)), null, spin(X)`，同一個 `lock()` 算兩次，中間還要塞 `false`／`null` 佔位。`button()` 收的是 `wait` 再自己推出 tooltip 和 off，`iconButton()` 卻要呼叫端把 tip 和 off 分開傳，兩個介面不一致。`act()` 為了最後一個 `item` 也得傳 `null` 給 `next`（main.js:627、638）。
- 證據：
  ```js
  this.iconButton(`gg-checkout-${ref.kind}-${ref.name}`, "checkout", lock(CO, item) ?? "Checkout", t, …, false, Boolean(lock(CO, item)), null, spin(CO, item))
  ```
- 建議修法：讓 `iconButton`、`button` 的尾端改收一個選項物件，例如 `{ on, off, color, spin, wait }`，在 builder 裡用 `wait` 推出 tooltip 和 off；搭配第 3 條的 `pressed()`，呼叫端可以直接傳 `...this.pressed(CO, item)`。`act` 的 `next` 和 `item` 也一起改成選項物件。
- 信心：可能
- 處理：已修（本批 commit；`iconButton`／`button` 的 wait、off、spin 合成 `state` 參數）

### 5. 〔判斷題〕〔規範〕Primitive Obsession：`"<kind>:<name>"` 字串當作按鈕身分，在 5 個地方各自組出來
- 位置：main.js:481（`` `${d.kind}:${d.name}` ``）、main.js:627、main.js:638（`` `${ref.kind}:${ref.name}` ``）、main.js:649（`` `remote:${p.name}` ``，寫死成 `remote`）、main.js:1022（`details` 裡比對用的 `item`）
- 觸發情境：轉圈要靠這幾處組出完全相同的字串才對得上。其中 `pull()` 寫死 `remote:`，是因為 `pulling` 只會從遠端分支產生；之後只要任何一處格式不一樣，被按的那顆就會改成變灰而不是轉圈，而且不會有任何錯誤訊息。
- 證據：見上列五處。
- 建議修法：加一個 `itemOf(ref)`（或 `refKey(kind, name)`），五處都改用它；`pulling` 存 `kind`，不要寫死。
- 信心：可能
- 處理：未修：使用者決定不做

### 6. 〔判斷題〕〔規範〕Duplicated Code：轉圈的延遲計時器和換上 spinner 的寫法各重複了一次
- 位置：main.js:202-210（`refresh()`）和 main.js:562-569（`write()`）是同一段 `spawn → sleep(SPIN_AFTER) → 身分沒變就設 shown = true → notify`；main.js:868-873（`button`）、main.js:899-904（`iconButton`）、main.js:924-930（`pushButton` 寬版）三處各寫一次 `spinning ? this.spinner(t) : …`
- 觸發情境：`pushButton` 的寬版本來就是手刻的 `button()` 加圖示，這次又把轉圈和換字的邏輯在裡面多寫了一份。延遲規則或 spinner 的外觀之後要改時，得改兩到三個地方。兩處重複都不到 20 行，所以不套用個人層「重複程式碼」那條規則。
- 證據：
  ```js
  cx.spawn(async (cx) => { await cx.sleep(SPIN_AFTER); if (this.refreshing !== r) return; r.shown = true; cx.notify(); });
  ```
  `write()` 裡是同樣的形狀，只是把 `refreshing` 換成 `running`。
- 建議修法：抽出 `showAfter(get, r, cx)`（或讓 `refreshing` 和 `running` 共用同一個 `{ shown }` 計時 helper）；`button()` 加一個 `icon` 參數，`pushButton` 的寬版就改呼叫 `button()`。
- 信心：可能
- 處理：未修：使用者決定不做

### 7. 〔判斷題〕〔規範〕Mysterious Name：`hold()` 和 `settled()` 從名字看不出它們實際做什麼
- 位置：main.js:861（`hold`）、main.js:215（`settled`）
- 觸發情境：`hold(...self)` 其實是回傳 tooltip 字串或 null，但名字讀起來像一個「暫停」的動作；`settled()` 會清掉 `this.refreshing`，是有副作用的指令，名字卻像一個回傳布林的判斷。同一批改動裡 render 的 `going`（main.js 約 1206 行）、`details` 的 `CO`／`DEL`（全大寫，看起來像模組常數，其實是區域陣列）也有類似情況。
- 證據：見位置。
- 建議修法：改成 `waitTip(...self)`、`endRefreshIfIdle()`；`going` 改成 `runningNote`。
- 信心：可能
- 處理：未修：使用者決定不做

---

## 驗收清單核對

這份報告只看 standards 面向，驗收清單由 spec 面向的報告核對，這裡略過。

## 審查範圍

- base：`main`（merge-base `b3fe3c3`），head：`feat/loading-ux`（`14eba11`），13 個檔案（+526／−59）
- 看過的：`mods/git-graph/main.js` 的完整 diff 和相關的未改動部分（`watch`、`dismiss`）、`loader-circle.svg`、`CLAUDE.md`、`GLOSSARY.md`、`RECIPE.md`、兩份 README、`LICENSE-Lucide.txt`、`.scratch/loading-ux/spec.md`，以及票 02、04（用來確認刻意的做法）
- 刻意沒看的：正確性（例如 `load()` 提早 return 時 `waiting` 會不會永遠不 resolve、併發）和 spec 符合度，分別屬於 correctness 和 spec 面向；`.scratch/` 票檔的勾選與 Answer 是否對得上屬於 spec 面向。沒有在 app 裡實際驗證。

## 結論

可以 merge。沒有違反 repo 硬性規範的程式碼，只有兩處 RECIPE 沒同步的輕微問題，建議順手補上；5 條 smell 都是判斷題，要不要重構由人決定。
