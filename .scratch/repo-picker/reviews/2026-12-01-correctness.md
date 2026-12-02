# 審查報告：repo-picker（correctness）

- 範圍：`main...feature/repo-picker`（base `21ea822`，head `ece5c24`）
- 面向：只看正確性（correctness）。規範與 spec 面向的問題就算看到也不列。
- 查證方式：讀 `mods/git-graph/main.js` 全部改動與它呼叫的函式；從 `main.js` 抽出 `SCAN` 腳本（展開常數後與 exec 傳入的內容相同），在 scratch 目錄建測試樹直接跑。Serena 在這個工作階段沒有載入，改用內建讀檔工具。

## 問題

### 1. 〔中〕〔正確性〕掃描逾時被 kill 時，已找到的 repo 幾乎全部遺失
- 位置：mods/git-graph/main.js:43（`find ... -print ... > "$t" &`）、:45（`kill $p`）
- 觸發情境：space 資料夾很大，10 秒內掃不完（spec 使用者故事 11 講的就是這個情境，例如家目錄）。`find` 的 stdout 導到檔案時是 full buffering（約 4KB），收到 SIGTERM 時緩衝區不會寫出。結果選單只剩「往上找到的 repo」和「Limit reached」，前 10 秒已經找到的 repo 沒有列出來，違反 spec「超過時保留已找到的」。
- 證據：測試樹 `t3`：頂層 5 個 repo，另外有約 4 萬個空資料夾拖慢掃描；把 tick 數降到 1（0.1 秒）。
  - 照原樣用 `-print`：輸出只有 `#BASE` 和 `#LIMIT`，0 個 repo（連跑 3 次都一樣）。
  - 改用 `-exec echo {} \;` 在同一時間點 kill：5 個 repo 都在。所以 repo 已經找到了，只是卡在緩衝區沒寫出。
  - 另外測 `find / -name '*.dylib' -print > f` 跑 0.3 秒後 kill：檔案裡只有 652 行（剛好是寫出過的完整區塊），後面的都丟了。
  - GNU find（遠端 Linux）一樣是 stdio full buffering。
- 建議修法：每找到一個就立刻寫出，例如把 `-print` 改成 `-exec printf '%s\n' {} \;`（每個 repo 多 fork 一次，最多一百多次，可以接受）。實測改了之後，同樣在 0.1 秒 kill，5 個 repo 都保留下來，`t1` 的結果也和原本一樣。另外可以順便在等待迴圈加上 `[ "$(wc -l < "$t")" -le ${SCAN_MAX} ]` 的條件：找到 101 個就提早結束，不用等滿 10 秒。
- 信心：確定
- 處理：已修（本批 commit；測試：掃描腳本實測（在 scratch 建測試資料夾，用 main.js 抽出的 SCAN 實際跑）：`-print` 改為 `-exec printf '%s\n' {} \;`。測試樹 t3 把 tick 降到 1：舊腳本輸出 0 個 repo，新腳本輸出已找到的 `./r1/.git`；150 個 repo 的 t4 輸出 base + 101 行；另加了「找到超過 100 個就提早結束」的條件；`herdr-app check` 通過）

### 2. 〔中〕〔正確性〕`upRoot` 一直不清空，舊的「往上找到的 repo」會留在 Candidate repos 裡
- 位置：mods/git-graph/main.js:227-228、:291
- 觸發情境：`upRoot` 只在找到 repo 時更新，`up()` 回傳 null 時不會清掉。
  - (a) 終端機 `cd` 到 space 外的 repo X，自動判斷載入 X，`upRoot = X`。之後終端機離開，space 資料夾本身也不在任何 repo 裡，這時按 Refresh：`up()` 回傳 null，X 仍然被當成 candidate 列在選單裡。
  - (b) space 資料夾從 repo R 裡面換到一個不是 repo 的資料夾：R 照樣留在新的清單裡。
  - (c) 機器（`on`）改變時，舊機器上的路徑會出現在新機器的清單裡。選了它之後，rev-parse 會失敗，然後默默退回自動判斷。
  - 連帶影響：`load()` 用 `this.repos.includes(want)` 判斷 Default repo 是否有效。殘留的 `upRoot` 會讓一個其實已經不是 candidate 的 Default repo 被當成有效，「Default repo not found」也就不會顯示。
- 證據：`if (up) this.upRoot = up; if (this.upRoot && !found.includes(this.upRoot)) found.push(this.upRoot);`。spec 對 candidate 的定義是「沿用現有邏輯找到的 repo（終端機工作目錄或 space 資料夾所在的 repo）」，指的是當下找到的那一個。
- 建議修法：scan 裡直接用這次 `up()` 的結果（`if (up && !found.includes(up)) found.push(up)`），不要讀跨次保留的 `this.upRoot`。目前的 root 不在清單裡時，`picker()` 本來就會補上，選單顯示不受影響。
- 信心：確定（讀程式碼推得，沒有在 App 裡重現）
- 處理：已修（本批 commit；測試：讀程式碼；`upRoot` 移除，`scan()` 只用這次 `repoAbove()` 的結果，`load()` 不再保留舊值；`herdr-app check` 通過）

### 3. 〔輕〕〔正確性〕Select 的 `on_open_change(true)` 被忽略，鍵盤打不開選單；滑鼠點觸發器可能被切換兩次
- 位置：mods/git-graph/main.js:768-769、:781
- 觸發情境：
  - 型別說明寫 Select「opens the list on ↑ / ↓ / Enter」，而且是受控元件（`open(...)` 讀進來，`on_open_change(...)` 寫回去）。程式只在 `!open` 時處理，焦點在觸發器上按 Enter 或 ↓ 時，`this.menu` 一直是 false，選單打不開。
  - 依 `Popup` 的說明（「a `Select` already owns those」：press、dismissal、open state），Select 自己會處理觸發器上的按壓。觸發器又另外用 `on_click` 切換 `this.menu`，再加上 `on_mouse_down` 呼叫 `stop_propagation`，在選單開著時點觸發器，可能先收到 `on_open_change(false)` 再被 `on_click` 切回 true，結果關不起來；也可能 `stop_propagation` 讓 Select 根本收不到按壓。實際行為取決於事件順序，無法在 Herdr 外驗證，實作者在票 01 的 Answer 也標了待實測。
- 證據：`~/.config/herdr-app/gpui-kit.d.ts` 的 Select 說明（約 21205-21239 行）與 Popup 說明（約 21172-21190 行）、`on_open_change` 說明（951 行）。
- 建議修法：照 d.ts 的範例寫成 `.on_open_change((open, cx) => { this.menu = open; cx.notify(); })`，觸發器拿掉自己的 `on_click` 切換（以及 `stop_propagation`），交給 Select 處理按壓。在 App 裡確認點觸發器、點外面、Esc、Enter 四種操作。
- 信心：可能
- 處理：已修（本批 commit；測試：`herdr-app check` 通過，App 內操作未驗）：`on_open_change` 改為 `this.menu = open`，觸發器拿掉自己的 `on_click` 切換與 `stop_propagation`。點觸發器、點外面、Esc、Enter 四種操作仍需在 App 內確認

### 4. 〔輕〕〔正確性〕切換 repo 時沒有取消舊的 watchFolder，來回切換會累積重複的監看迴圈
- 位置：mods/git-graph/main.js:269（`choose()` 裡的 `this.watching = null`）、:338-347（`watch()`）
- 觸發情境：A → B → A 切換。回到 A 時會開一條新的 A 迴圈，舊的 A 迴圈還卡在 `await watchFolder(A)`，醒來後 `this.watching === A` 又成立，所以兩條迴圈會一直並存。每切回 A 一次就多一條，之後 A 的每次檔案變動都會觸發多次 load（`again` 會把它們合併成兩次，但還是有多餘的重載）。舊的 B 迴圈在 B 有變動時，會先 `this.load(cx)` 一次才離開 while（醒來後沒有先檢查 `watching`）。
- 證據：`watch()` 沒有保留 `watchFolder()` 回傳的 handle，也沒有呼叫它的 `cancel()`（`herdr.d.ts` 524-530 行）。Refresh 按鈕本來就有同樣的模式（既有問題），這次的 `choose()` 讓它更常被觸發。
- 建議修法：把 `watchFolder(root)` 的 handle 存在 `this.watchHandle`，切換或 Refresh 時先 `cancel()`。迴圈裡 `await` 回來後先檢查 `this.watching === root`，不成立就 break，再決定要不要 load。
- 信心：確定（讀程式碼推得）
- 處理：已修（本批 commit；測試：讀程式碼，`herdr-app check` 通過）：新增 `stopWatch()`，保留 `watchFolder` 的 handle 並 `cancel()`，用 `watchTurn` 世代編號讓舊迴圈醒來後直接結束；切換 repo、Refresh、`r` 都會先 `stopWatch()`

### 5. 〔輕〕〔正確性〕space 資料夾名稱以 `.` 開頭、又含有 glob 字元時，掃描結果是空的
- 位置：mods/git-graph/main.js:43（`! -path "$b"`）
- 觸發情境：`-path` 的參數是 pattern 不是字面字串。`$b` 含有 `[`、`*`、`?` 時，`! -path "$b"` 對不到起點本身，起點又符合 `-name '.*'`，於是整棵樹被 prune 掉。
- 證據：實測 `t2/.cfg[x]/r1` 是 repo，掃描只輸出 `#BASE`；`t2/.plain/r2` 則正常列出。名稱不以 `.` 開頭的 glob 路徑（`g[1]*`）沒有問題，空白、中文、`-dash` 開頭的路徑也都正常。
- 建議修法：改用不經過 pattern 的方式排除起點，例如 `-mindepth 1` 加上另外判斷根目錄的 `.git`（`[ -e "$b/.git" ] && echo "$b/.git"`），或者對起點用 `-path "$b/*"` 只套在子路徑上（`$b` 要先跳脫）。最簡單的是 `find "$b"/. ...`，搭配把輸出路徑裡的 `/./` 換回 `/`，也可以 `cd "$b" && find . ...` 後再把 `$b` 接回前面。
- 信心：確定
- 處理：已修（本批 commit；測試：掃描腳本實測（在 scratch 建測試資料夾，用 main.js 抽出的 SCAN 實際跑）：改成 `cd` 後 `find .`，起點用 `! -path .`。`t2/.cfg[x]/r1` 現在輸出 `./r1/.git`（舊腳本只輸出 `#BASE`）；t1 的空白、中文、`-dash`、`[x]`、深度（第 5 層有、第 6 層無）、`node_modules`、隱藏資料夾結果都正確）

### 6. 〔輕〕〔正確性〕`.git` 無效的資料夾（壞掉的 gitlink、空的 `.git` 資料夾）會被列成 candidate，選了之後默默顯示別的 repo
- 位置：mods/git-graph/main.js:43、:280-282
- 觸發情境：`wt/.git` 是內容為 `gitdir: /nowhere` 的檔案。它會出現在選單上（實測有列出），選了之後 rev-parse 失敗，`manual` 被清成 null，退回自動判斷，畫面看起來就像「選了沒反應」。如果 `.git` 是空資料夾，rev-parse 會往上找到外層 repo，`root` 變成外層 repo，選單標示的卻是外層那一項。
- 證據：manual 分支是 `if (top?.code === 0) root = top.stdout.trim(); else this.manual = null;`，沒有比對 `top` 是否等於 `this.manual`，也沒有任何提示。
- 建議修法：manual 分支在 `top !== this.manual` 或失敗時，設一則 `this.note = { ok: false, text: "Not a git repository: <path>" }`。要不要從清單剔除可以之後再決定。
- 信心：確定（列出這件事已實測；選了之後的行為是讀程式碼推得）
- 處理：已修（本批 commit；測試：讀程式碼，`herdr-app check` 通過）：手動選擇的 repo 經 `toplevel()` 回傳值與選擇的路徑不同（失敗、或 `.git` 是空資料夾而往上找到外層）時，header 顯示 `Not a git repository: <path>` 並退回自動判斷。沒有從清單剔除

## 查過、沒有問題的項目

- 深度：第 5 層的 repo 會出現，第 6 層不會（`-maxdepth 6`，`.git` 位於第 6 層）。`node_modules` 與隱藏資料夾會被跳過；`.git` 檔案算 repo；會進入 repo 底下找 submodule 和被忽略的子 repo（`a b/sub` 有列出）；起點本身是隱藏資料夾時也能正常掃描。
- 特殊字元：空白、中文、`[1]*`、`-` 開頭的資料夾名稱都正確列出。換行字元會破壞以行為單位的解析，但不實際。
- `.git` 不被寫入：`find`、`mktemp`（寫在 `$TMPDIR`）、`rev-parse`、`check-ignore`（帶 `READ`）都不會寫 `.git`，不會讓 watch 自己喚醒自己。
- 遠端：`exec("sh", ["-c", SCAN, "sh", base], { on })` 用位置參數傳路徑，沒有引號注入的問題；exec 的 timeout 是 30 秒，大於腳本的 10 秒加上收尾時間。
- 迴圈重新載入：`keyOf`／`scanKeyOf` 在 render 裡算出來的結果是穩定的。manual 失效後 key 的形式會變，只多觸發一次 load，不會無限循環。
- 掃描與 load 交錯：開啟時先 scan 再 load，load 會等 `scanned`。space 資料夾改變或 Refresh 時，load 如果先拿到舊的掃描結果，可能短暫閃出「Default repo not found」，但 render 會再呼叫一次 load（`again`），重跑時會等新的掃描，結果會自己修正。不列為問題。
- shared state：`toggleDefault` 先複製整個物件，只改這個 space 的項目；`defaults()` 讀到非物件時當成空物件處理。

## 驗收清單核對（只看正確性相關）

票 01
- ✅ `herdr-app check` 通過（依 Answer；本審查沒有重跑）
- ⚠️ 兩個子 repo 都列出、可以選：程式邏輯正確；掃描逾時的情況見 #1
- ✅ 被外層 repo 忽略的子 repo 會列出（掃描會進入 repo 底下，實測有列出）
- ✅ 第 5 層出現、第 6 層不出現；隱藏資料夾與 `node_modules` 不出現（實測）。例外見 #5
- ⚠️ 手動選擇後不跟著終端機換：`keyOf` 的邏輯正確；但 `.git` 無效的 candidate 見 #6
- ✅ 切換後詳情關閉、搜尋框清空、Terminal 用 `this.root`（`choose()`）
- 「已達上限」：⚠️ 有標示，但逾時時已找到的 repo 會遺失（#1）

票 02
- ⚠️ 設為預設與取消預設、重開後生效：寫入與讀取邏輯正確；殘留的 `upRoot` 可能讓失效的預設被當成有效（#2）
- ✅ 改名後退回自動判斷並提示、不刪除設定（`this.lost`）

上面標 ✅ 的項目，App 內的手動驗收仍然沒做（票上也還是 `[ ]`）。

## 審查範圍

- base `21ea822`（main），head `ece5c24`（feature/repo-picker），共改動 9 個檔案。正確性只需要看 `mods/git-graph/main.js`；`RECIPE.md`、README、GLOSSARY 與 `.scratch` 屬於文件，沒看。
- 沒有在 Herdr App 裡實際操作（Select 的事件順序、watch 行為都是依型別說明和程式碼推論）。

## 結論

修完再 merge：#1 會讓「上限／逾時時保留已找到的 repo」在它設計要處理的大資料夾情境下失效，#2 會讓 Candidate repos 與 Default repo 的有效性判斷混進舊資料，兩者都只要改幾行。#3 到 #6 是輕微問題，可以一起修，也可以等手動驗收時再確認。
