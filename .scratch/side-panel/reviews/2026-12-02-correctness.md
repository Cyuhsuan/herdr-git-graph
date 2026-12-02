# 審查報告：feat/side-panel（正確性）

- 面向：`correctness`（只看這一軸；規範與 spec 面向的問題就算看到也不列）
- 範圍：`git diff main...HEAD`，base `084aaed`（= main），head `d47517c`
- 行號以目前 working tree 的 `mods/git-graph/main.js` 為準（1-based）

## 問題

### 1. 〔中〕〔正確性〕切 Space 之後、新的 load 完成之前，畫面與按鈕都還是舊 Space 的 Repo；新 Space 的 load 失敗時舊資料會一直留著
- 位置：mods/git-graph/main.js:202-208（`enter()`），連帶 :322-330（`toggleDefault()`）、:419（load 的 catch）、:1092（render 只在 `count === 0` 時顯示 error）
- 觸發情境：
  - Side panel 停在 Space A，切到 B。`enter()` 只清掉選取、搜尋、limit、note 和 watch，沒有清 `root`、`rows`、`index`、`head`、`branch`、`changed`、`repos`、`realBase`、`missingDefault`、`error`。B 的 load 還在跑時（要等 git 指令；B 有 Default repo 時還會等 scan，最多約 10 秒），列表、Repo 選單、分支標籤顯示的都是 A 的。
  - 這段時間按「Set default」：`toggleDefault()` 用 `this.where.space`（已經是 B）配 `this.root`（還是 A 的 Repo），會把 B 的 Default repo 寫成 A 的 Repo，而且寫進 shared state，重開也還在。按 Fetch 則會對 A 的 Repo 執行（`act()` 用 `this.root`）。
  - B 的 `git log` 失敗時（例如遠端機器連不上），catch 只設 `this.error`；`rows` 還有 A 的資料，所以 render 走 `count > 0` 的分支，錯誤訊息不會顯示，A 的歷史會一直掛在 B 底下。
- 證據：RECIPE「Done when」寫了 "Flicking back and forth quickly never shows one space's rows under the other."；`enter()` 的內容只有 `this.close(); this.input.set_value(""); this.query = ""; this.limit = PAGE; this.note = null; this.stopWatch();`。Herdr 內建的 `mods/changes/main.js:149-150` 換位置時會一併清掉 `root`／`files`。
- 建議修法：在 `enter()` 一併清空 `this.root = null; this.rows = []; this.index = new Map(); this.head = this.branch = null; this.changed = []; this.repos = []; this.realBase = null; this.missingDefault = null; this.error = null; this.more = false;`，讓畫面在新 load 完成前顯示「Loading history…」。
- 信心：確定
- 處理：已修（本批 commit；測試：無自動化測試，herdr-app check 通過；未在 app 內驗證）

### 2. 〔中〕〔正確性〕切 Space 時如果上一個 Space 的 scan 還沒跑完，新 Space 的 load 會拿舊 Space 的 Candidate repos 判斷 Default repo
- 位置：mods/git-graph/main.js:370-372（load 等 `this.scanned`），:283、:311-312（scan 的 `scanAgain`），:1019-1020（render 先 scan 再 load）
- 觸發情境：剛切進 A（A 的 scan 開始跑），還沒跑完就切到 B，而且 B 有設 Default repo。render 先呼叫 `scan(cx)`：因為 `this.scanning` 為 true，只設 `scanAgain`，**沒有建立新的 `this.scanned`**；接著 `load(cx)` 走到 `if (this.scanning) await this.scanned`，等到的是 A 的 promise。A 的 scan 在 `finally` 先 resolve、再啟動 B 的 scan，load 恢復時 `this.repos` 是 A 的清單，`moved()` 也不會擋（space 已經是 B）。結果 B 的 Default repo 不在 A 的清單裡，header 誤報「Default repo not found」，改用 terminal 推斷出來的 Repo。B 的 scan 跑完後只會 `cx.notify()`，不會重新 load，所以錯誤會一直留到下一次 load。`!root` 分支的「Pick a repo from the menu／No git repository in this space」也用同一份舊清單判斷。
- 證據：每次切 Space 的 `scanKey`（`[base, on]`）都不同，所以每次切換都會觸發 scan；Side panel 跟著 active Space 走以後，快速來回切換就會碰到這個時間差。改版前只有 Tab 的 Space 資料夾變了才會碰到，很少見。
- 建議修法：scan 開頭記住 `const key = this.scanKey`，寫入 `this.repos` 之前若 key 已經變了就丟掉結果；或者 load 在 `await this.scanned` 之後用 `while (this.scanning) await this.scanned;` 一路等到最新一輪。也可以在 scan 結束時，如果 `missingDefault` 有值就重新 load 一次。
- 信心：確定
- 處理：已修（本批 commit；load 兩處改 while (this.scanning) await this.scanned；herdr-app check 通過；未在 app 內驗證）

### 3. 〔中〕〔正確性〕Side panel 每個 Space 記住的選中 commit，在快速來回切換時會被覆寫成 null
- 位置：mods/git-graph/main.js:203
- 觸發情境：在 A 選中 commit X，切到 B（`memo[A] = {sel: X}`），再切回 A：`enter()` 把 `wanted` 設成 X，同時 `close()` 把 `sel` 設成 null，等 A 的 load 跑完才由 `reveal()` 選中 X。A 的 load 還沒跑完就又切到 B 時，`enter()` 存的是 `{ manual, sel: this.sel }`，也就是 `sel: null`，X 就永遠丟了。之後回到 A 不會再選中 X。
- 證據：`this.memo[this.spaceId] = { manual: this.manual, sel: this.sel };`；`wanted` 只在 load 成功走到 :415 的 `reveal()` 時才會轉成 `sel`。spec 的 User Story 16，以及 Done when 的 "switch to B ... then back to A: both are still there. Flicking back and forth quickly ..."
- 建議修法：存成 `sel: this.sel ?? this.wanted`。
- 信心：確定
- 處理：已修（本批 commit；memo 存 sel ?? wanted；herdr-app check 通過；未在 app 內驗證）

### 4. 〔中〕〔正確性〕Side panel 換 Space 後按 Terminal，會關掉上一個 Space 裡開過的終端機 pane
- 位置：mods/git-graph/main.js:490-493（`terminal()`），:202-208（`enter()` 沒有處理 `this.term`）
- 觸發情境：在 Space A 的 Side panel 按 Terminal，開出 pane P（`this.term = P`）。切到 Space B 再按 Terminal：`panes()` 列的是所有 Space 的 pane，`panes().some(p => p.pane === this.term)` 成立，所以執行 `run("pane.close", { pane: P })`，把 A 裡看不到的終端機關掉（裡面可能有正在跑的程式），B 也沒有開出新的終端機。
- 證據：`if (this.term && panes().some((p) => p.pane === this.term)) { run("pane.close", { pane: this.term }); ... }`。改版前 Tab 不會換 Space，所以不會有這個問題；這是 Side panel 跟著 Space 走以後才出現的。
- 建議修法：`this.term` 也照 Space 存進 `memo`（`enter()` 存起來、換回來時還原），或者關閉前先確認 P 屬於目前 Space 的分頁（`this.space()?.tabs.some(t => t.id === pane.tab)`），不屬於就當作沒開過，改走開新終端機的流程。
- 信心：確定
- 處理：已修（本批 commit；term 比照 manual／sel 存進 memo；herdr-app check 通過；未在 app 內驗證）

### 5. 〔輕〕〔正確性〕從 palette 開的 Tab（沒有 `props.space`）在 `move()` 裡用推測的 Space 判斷「唯一分頁」，推測錯時會關掉 Space 的最後一個分頁
- 位置：mods/git-graph/main.js:826、:845-846、:851（`move()`），:216-221（`space()` 的 `this.tab` 推測）
- 觸發情境：palette 項目（`mod.json`）用 `tab.new` 開 Tab 時沒帶 `props.space`，所以 `space()` 要靠 init 當下的焦點和 active 分頁推測 `this.tab`，而且推測一次就鎖住。推測錯時，`space.tabs.length === 1` 檢查的是別的 Space 的分頁數：自己的 Space 其實只剩這一個分頁，卻還是會走 `tab.close`，跳出關閉 Space 的確認框。交接的 `space` 欄位也會寫錯，Side panel 收到後會因為 Space 不符而丟掉。
- 證據：`const space = this.space();` 之後 `if (alone && space.tabs.length === 1)`；`mine.tab` 已經是確定的分頁 id，卻沒有拿來反查 Space。
- 建議修法：Tab 分支改用 `const home = spaces().find((s) => s.tabs.some((t) => t.id === mine.tab))` 來判斷唯一分頁，也用它寫交接的 `space`。
- 信心：可能（要 `this.tab` 推測錯才會發生，這是改版前就有的弱點，但後果從「顯示錯 Space」變成「關掉分頁」）
- 處理：未修，交主 session 決定，嚴重度為輕

### 6. 〔輕〕〔正確性〕layout 裡的 git-graph 子項沒有標 `props.side` 時，切換按鈕仍然可以按，搬過去的那份會被當成 Tab
- 位置：mods/git-graph/main.js:186（`own` 沒有 side 標記時退回第一個 git-graph 子項），:802（`ready = Boolean(panel && own)`）
- 觸發情境：使用者照 README 設定時漏了 `"props": {"side": true}`。按鈕變成可以按，搬過去以後，那份因為 `side()` 是 false 而被當成 Tab：
  - `shown()` 永遠回 true，右側欄收起時還是會讀 git；
  - `space()` 走 Tab 的推測邏輯，不會跟著 active Space；
  - 在那份按切換時，`ownPane()` 會拿主區有焦點的 git-graph pane（如果有的話），可能關掉另一個 Tab 的 Git Graph。
- 證據：spec「Side panel 那份由 layout 的 block 帶 `props: {"side": true}` 標記；沒有這個標記的都當成 Tab」；而 `switcher()` 判斷 ready 時沒有要求 side 標記。
- 建議修法：`switcher()` 的 ready 改成要求 `own?.content?.props?.side`；沒標記時沿用停用狀態和提示。`shown()` 的退回邏輯可以保留。
- 信心：可能（要設定錯才會發生）
- 處理：已修（本批 commit；sidePanel() 只認帶 props.side 的子項，按鈕與 shown() 一致，README 兩份與 RECIPE 同步；herdr-app check 通過；未在 app 內驗證）

### 7. 〔輕〕〔正確性〕隱藏期間有待重載又換了 Space，重新顯示時可能連續 load 兩次
- 位置：mods/git-graph/main.js:1016-1026
- 觸發情境：右側欄收起時 watch 設了 `stale = true`，期間切了 Space，而隱藏的 block 在這段時間沒有 render（RECIPE 寫 "a hidden copy may not render at all"）。重新顯示的那次 render 裡，`relocate()` 回 `moved.load`，先呼叫一次 `load()`；接著 `shown && this.stale` 又呼叫一次，第二次會設 `again`，等第一次結束後整個重跑。結果不會錯，只是多跑一輪 `git log`／`status`，和 spec「有待重載就載入一次」不完全一致。
- 建議修法：在 `else` 分支裡呼叫 load 時一併清掉 `stale`，或把兩段合成 `const need = moved.load || moved.scan || this.stale; this.stale = false; if (need) this.load(cx);`。
- 信心：可能（要看 Herdr 會不會 render 隱藏的 block）
- 處理：未修，交主 session 決定，嚴重度為輕

## 查過、沒有問題的項目

- **單一 load 與晚到結果**：`load()` 每個 `await` 之後都有 `moved()` 檢查（:362、:371、:375、:378、:390、:397、:408）。`select()`、`openFile()`、`checkout()`、`center()` 都會比對 `sel`，`enter()` 清掉 `sel` 以後，舊 Space 晚到的結果都會被丟掉。A→B→A 快速切換時，進行中的 A load 會繼續跑完，寫進的仍然是 A 的資料。
- **`relocate()` 的順序**：`enter()` 在算 `keyOf()` 之前執行，還原的 `manual` 會反映在 key 裡（:247-248）。
- **收起暫停與 watch**：`shown()` 讀 `panel.hidden` 和 `panel-body.active`，和 `my-tabs/main.js:131-135` 的讀法、`layouts/my-main.json` 的形狀一致；`layout()` 型別是 `unknown`，全程都用 `?.`，`herdr-app check` 時也安全。隱藏時 watch 迴圈只設 `stale` 然後 `continue`，迴圈卡在 `await watchFolder` 上，不會空轉，也不讀 git，不會自我觸發。
- **READ 前綴**：所有讀取的 `exec("git", ...)`（:262、:273、:384、:519、:550、:603）都帶 `READ`；寫入仍然只有 `act()` 的 fetch／switch／pull --ff-only／branch／tag，沒有新增 git 寫入。
- **指令參數**：`layout.select {stack, child}`、`layout.show/hide {id}`、`tab.new {name, mod, space, props}`、`tab.close {id}`、`pane.close {pane}` 都和 `~/.config/herdr-app/AGENTS.md:607-624, 700-701` 一致。搬到 Side panel 的順序是「先寫交接 → select／show → 200ms 後關自己」，符合 spec；`alone` 而且是唯一分頁時，在關任何東西之前就擋下來。
- **交接**：舊格式 `{space, sha, at}` 沒有 `repo`，會直接走 `reveal()`。帶 `from` 的請求在隱藏時不會標成已處理，但 15 秒後會標掉。寫入方在 `handOver` 裡設了 `this.asked = at`，不會吃回自己的交接。每份實例各自記 `asked`，其他 Space 的 Tab 不會吃掉別人的請求。
- **`reveal()` 的早退**：只在 `loading && again` 時早退，而設了 `again` 的那次重跑一定會在 :415 再呼叫 `reveal()`，limit 加倍到 `GOTO_LIMIT` 就停，不會出現永遠不置中或無限重載。
- **窄寬版面**：`row`／`stack`／`col` 三種拖曳值互相獨立，跨過門檻時保留，只在 render 時才夾住範圍；選取不受影響。Side panel 在第一次尺寸回報前寬度當 0，先畫窄版。事件位置與尺寸都除以 zoom，和舊程式一致。
- **render 中呼叫 `input.set_value("")`**（經由 `enter()`）：Herdr 內建的 `mods/changes/main.js:297 → :150` 也在 render 裡這樣做，不列為問題。

## 審查範圍

- base `084aaed`（main），head `d47517c`（feat/side-panel）。18 個檔案有改動，其中程式只有 `mods/git-graph/main.js`；其餘是 svg、文件和票。
- 依指定只看正確性。文件、README、RECIPE 只拿來對照行為，沒有審查文字內容；svg 圖示和 `preview.png` 沒看。
- 沒有在 Herdr App 裡實際執行。「隱藏的 block 會不會 render」和「點擊 mod 內的按鈕會不會讓 pane 取得焦點」兩點，Herdr 文件都沒有寫清楚，相關結論已經標成「可能」。

## 結論

修完再 merge。第 1 到 4 項都是 Side panel 跟著 Space 走以後才出現的跨 Space 狀態錯亂：會顯示錯的 Repo、可能寫錯 Default repo、會丟掉記住的 commit、會關掉看不到的終端機。改法都只要幾行，修完之後在 app 裡依 Done when 驗一次快速切 Space 的情境即可。
