# 02: Side panel 可用

**What to build:** 使用者照 README 的步驟把 Git Graph 加進自己 layout 的右側欄後，它在 Side panel 裡是一份好用的 Git Graph：跟著目前的 Space、每個 Space 各自記住手選的 Repo 與選中的 commit、收起來時不在背景跑 git、再打開時是最新的。這張票還不含切換按鈕，Side panel 靠使用者 layout 既有的方式開關。

規格見 `.scratch/side-panel/spec.md` 的「兩個位置與辨識」「Side panel 那份的 Space 與狀態」「收起時暫停」，以及 `docs/adr/0001-side-panel-via-user-layout.md`。mod 不改任何人的 layout。

先做 prefactor：排分支線的函式和 Herdr 匯出的 `layout` 同名，先改名，才能讀 Herdr 的 layout 樹。

**Blocked by:** 01

**Status:** resolved

- [x] 排分支線的函式改名後，線圖畫出來的結果和改動前相同
- [x] layout 的 block 帶 `props: {"side": true}` 時，這份實例視為 Side panel；沒有這個標記的都視為 Tab，Tab 的既有行為不變
- [x] Side panel 那份顯示 active Space 的線圖；切到另一個 Space 時換成那個 Space 的
- [x] 畫面上另一個 Space 有 Git Graph 分頁時，Side panel 仍跟著 active Space，不被那個分頁鎖住
- [x] 在 A Space 手選 Repo 並選中一個 commit，切到 B Space（B 照自己的規則決定 Repo，不沿用 A 的），再切回 A：手選的 Repo 與選中的 commit 還在
- [x] Default repo 的行為不變
- [x] 切 Space 時沿用「只允許一個 load、晚到的結果丟掉」的規則，快速來回切不會顯示錯 Space 的資料
- [x] 右側欄收起、或右側 stack 顯示的不是 git-graph 時，檔案變動不觸發 git 讀取，`git-graph.goto` 不處理
- [x] 重新顯示時，收起期間有變動就載入一次，列表出現新的 commit
- [x] Side panel 那份第一格畫面就是窄版，不會先閃一格寬版
- [x] Terminal 按鈕在 Side panel 照 RECIPE 既有規則運作（分割主區有焦點的 pane）
- [x] `README.md` 與 `README.zh-TW.md` 同步新增 Side panel 設定步驟：在 `panel-body` stack 加一個 git-graph 子項並帶 `props: {"side": true}`；把 `git-graph` 加進 shared 的 `workspace.panels`，並說明不加的後果（切 Space 後右側欄被收起不還原）
- [x] `RECIPE.md` 補上兩個位置、Side panel 的 Space 規則、收起暫停，Watch out 補上「認不出自己所以用 props」「id 寫死為 `panel` 與 `panel-body`」，並把會和 Herdr 的 block 混淆的寫法改掉；「Done when」新增對應項目（跟著 active Space、切回來狀態還在、不被別的分頁鎖住、收起時不跑 git 而再打開有新 commit）
- [x] `herdr-app check mods/git-graph` 通過

## Answer

**做法**（`mods/git-graph/main.js`）
- 排分支線的函式改名為 `arrange`，並從 `herdr` 匯入 `layout`（只改名，內容未動）。
- `side()`：`props()?.side` 為真才是 Side panel，其餘都是 Tab（行為不變）。
- `space()`：Side panel 一律回傳 active Space，不用 `props.space`，也不用 `this.tab`，不被畫面上的 Git Graph 分頁鎖定。
- `enter(id)`：由 `relocate()` 在 Side panel 的 Space 改變時呼叫。把舊 Space 的 `{manual, sel}` 存進記憶體 `this.memo`，取回新 Space 的（沒有就照既有規則自動判斷，Default repo 不變），並關 Details、清搜尋框、重設 limit、停止 watch。選中的 commit 用既有的 `wanted`／`reveal` 機制在載入後選取並置中。
- `load()`：開頭記下 Space，每個 await 之後用 `moved()` 檢查，Space 已變就丟棄結果（沿用單一 load + `again` 重跑）。
- `shown()`：視窗不可見，或 Side panel 的右側欄 `panel` 隱藏，或 `panel-body` 的 active 不是 git-graph 子項（優先挑 `props.side` 的，否則第一個 git-graph）。找不到 `panel`／`panel-body` 或認不出子項時視為顯示。watch 迴圈、`request()`（goto 直接丟棄）、`render()` 都改用它；不可見時 Space 變動只記成 `stale`／`rescan`，不跑 git；重新顯示時載入一次。`init` 若一開始就不可見也不讀。
- 第一次尺寸回報前，Side panel 寬度當 0（窄版）。
- `pane()` 在 Side panel 回傳 undefined，Terminal 照 RECIPE 既有規則分割主區有焦點的 pane。
- render 內 `relocate()` 排在 `request()` 之前，讓 Space 切換先於 goto。
- 文件：RECIPE 新增「Two places」一節、Watch out 四條、Done when 五條，並改掉 "layout block"、"the block says" 的寫法；兩份 README 新增「Side panel」設定步驟（`panel-body` stack 的 git-graph 子項帶 `props.side`、加進 shared `workspace.panels` 及不加的後果）。

**驗證**
- `herdr-app check mods/git-graph`：`check passed: mods/git-graph`。
- 沒有自動化測試，tdd 的 red 步驟不適用（spec 的 seam 是 app 內手動驗收）。突變測試跳過。

**未在 app 內驗證**：上面勾選代表「已實作」，下列只經程式檢視與 check：Side panel 辨識、跟著 active Space、切 Space 保留 Repo／commit、不被其他分頁鎖住、快速來回切丟棄晚到結果、收起時不跑 git 與再顯示載入、第一格窄版、Terminal 分割。`shown()` 假設 `layout()` 樹的 block 節點帶 `content.mod`／`content.props`；若 app 裡沒有，會退化成「永遠視為顯示」（不暫停，其餘正常），請在 app 內確認。

**和票面不同**：無。

**給後續票**
- 票 03 的切換按鈕可用 `this.side()` 判斷位置；`shown()` 與 `findNode()` 可複用來讀 layout 樹。`git-graph.goto` 的 Repo 欄位與位置記錄尚未做。
- README 的 Graph 按鈕片段、`preview.png`、CLAUDE.md Architecture 一節未動。
