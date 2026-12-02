# 03: 切換按鈕與交接

**What to build:** header 多一顆切換按鈕。在 Tab 按下去，Git Graph 搬到 Side panel；在 Side panel 按下去，搬回 Tab。搬過去後是同一個 Repo、同一個 commit 被選中並置中，同一時間只有一份。Side panel 沒設定時按鈕看得到但不能按；搬不了的情況會說明原因。tab bar 的 Graph 按鈕片段也跟著更新，不會開出第二份。

規格見 `.scratch/side-panel/spec.md` 的「切換按鈕」「狀態交接」與 Further Notes 的風險清單（動手前先驗證：按下按鈕時關掉的是不是自己的 pane、「唯一的分頁內容」要在關之前判斷、連續指令的順序）。

**Blocked by:** 02

**Status:** resolved

- [x] header 的按鈕群多一顆切換按鈕，stroke SVG 圖示與現有圖示風格一致；取自 Lucide 的話授權聲明保留；提示文字寫出目的地（搬到 Side panel／搬回 Tab）
- [x] layout 沒有 `panel`、沒有 `panel-body`，或 stack 裡沒有 git-graph 子項時：Tab 上的切換按鈕顯示但停用，提示「先照 README 設定 Side panel」；其他功能照常
- [x] 在 Tab 選一個非預設的 Repo 和一個 commit，按切換：右側欄打開並顯示 Git Graph（原本顯示 Files 或 Changes 也會換過來），同一個 Repo、同一個 commit 被選中且置中；原本的 Git Graph pane 消失
- [x] 同一個分頁裡有 Terminal 按鈕開出的終端機時搬到 Side panel，終端機還在
- [x] 這個 Space 只有一個分頁且分頁裡只有 Git Graph 時按切換：不搬移，header 顯示一句說明，沒有跳出關閉 Space 的確認框
- [x] 在 Side panel 按切換：目前的 Space 出現新的 Git Graph 分頁，顯示同一個 Repo 與 commit；右側欄整個收起
- [x] 搬移後搜尋字串、開著的檔案、捲動位置、拖曳尺寸是重置的
- [x] 交接資料超過 15 秒不生效
- [x] 別的 mod 寫入原本格式的 `git-graph.goto`（`{ space, sha, at }`），可見的那份照舊跳到該 commit
- [x] 每次搬移後，shared state 記下這個 Space 目前的位置（Tab 或 Side panel）
- [x] `README.md` 與 `README.zh-TW.md` 同步更新 tab bar 的 Graph 按鈕片段：這個 Space 有 Git Graph 分頁就切過去；否則 Side panel 正顯示 git-graph 就收起；否則這個 Space 記錄的位置是 Side panel 就顯示；否則新開分頁
- [x] `RECIPE.md` 補上切換按鈕的三種狀態、兩個方向的動作順序、交接內容與位置記錄，Watch out 補上「關自己排最後」「最後一個分頁」；「Done when」新增上述搬移、停用、唯一分頁、終端機保留、舊格式 goto、Graph 按鈕不開第二份等項目
- [x] 沒有新增任何 git 寫入指令
- [x] `herdr-app check mods/git-graph` 通過

## Answer

**做法**（`mods/git-graph/main.js`）
- header 最後一顆圖示鈕 `switcher()`：Tab 用 Lucide `panel-right`（提示 "Move to the Side panel"），Side panel 用 `panel-right-close`（"Move to a Tab"）。`iconButton` 加第七個參數 `off`（40% 透明、無 hover、忽略按下）。Side panel 沒設定時 Tab 上停用，提示 "Set up the Side panel first (see README)"（UI 文字沿用英文，與其他提示一致）。判斷用新的 `sidePanel()`（`panel`、`panel-body` 與其中的 git-graph 子項），`shown()` 改用同一個 helper。
- `move()`：
  - Tab → Side：先找自己的 pane（`ownPane()`：有焦點的 git-graph pane，否則該 Space 目前分頁裡唯一的那個，認不出來就不動並在 header 說明）→ 判斷唯一內容（該分頁只有這一個 pane 且 Space 只有這一個分頁：不搬，header 顯示 "This is all this space has, so it stays here" 6 秒，不呼叫 `tab.close`）→ 寫交接與位置 → `layout.select` + `layout.show` → 200ms 後最後才關自己：分頁還有別的 pane 用 `pane.close {pane}`（終端機留著），分頁只有自己時用 `tab.close {id}`（`pane.close` 對唯一 pane 的行為文件沒寫；此時 Space 必有其他分頁）。
  - Side → Tab：寫交接與位置 → `tab.new {name:"git graph", mod, space, props:{space}}` → `layout.hide {id:"panel"}`；Side 那份不關自己。
- 交接沿用 `git-graph.goto`，格式 `{ space, sha, repo, from, at }`（`sha` 可為 null；`repo` 是 repo 根資料夾；`from` 為 `"tab"` 或 `"side"`；舊格式 `{space, sha, at}` 照舊）。`request()`：接收端的 `repo` 與目前不同就走 `choose(repo)`（等同手選），載入完由既有 `reveal` 選中並置中；寫入方設 `this.asked`，不收回自己的交接。帶 `from` 的請求在該份隱藏時不標記已讀、保留到滿 15 秒（否則 Side panel 還沒顯示就先 render 會把交接吃掉）；不帶 `from` 的（別的 mod）隱藏時照舊丟棄。`reveal()` 開頭加「有重載排隊就先不動」，避免換 Repo 時對舊 Repo 的列表誤判找不到 commit。
- 位置記錄：shared state **`git-graph.place` = `{ [spaceId]: "tab" | "side" }`**，每次搬移後更新該 Space 的值（值是 Git Graph 搬去的位置）。
- 新增 Lucide `panel-right.svg`、`panel-right-close.svg`；兩份 README 的授權說明已補。
- 兩份 README：Graph 按鈕片段改為「有分頁就切過去；否則 Side panel 正顯示 git-graph 就 `layout.hide`；否則 `git-graph.place[space]==="side"` 就 select + show；否則 `tab.new`」，並補片段用到的變數說明與切換按鈕說明（含 `git-graph.place`）。
- `RECIPE.md`：header 加切換按鈕、新增「Switch button」一節（三種狀態、兩個方向的順序、交接內容、位置記錄）、Watch out 四條、Done when 八條、goto 條目補 `repo`/`from`。

**和票面不同**：停用提示用英文（UI 都是英文）。唯一分頁判斷多一個分支（分頁只有自己但 Space 還有別的分頁時改用 `tab.close`），為了不依賴 `pane.close` 對唯一 pane 的未文件化行為。

**驗證**
- `herdr-app check mods/git-graph`：`check passed: mods/git-graph`。
- 沒有自動化測試（spec 的 seam 是 app 內手動驗收），tdd 的 red 步驟不適用。突變測試由主 session 之後跑，本票跳過。
- 沒有新增任何 git 寫入指令（只加 layout／tab／pane 的 `run` 與 shared state）。

**未在 app 內驗證**（上面勾選代表「已實作」）：切換按鈕三種狀態、Tab→Side 與 Side→Tab 的實際搬移、同一 Repo 與 commit 置中、Side 那份隱藏時收到交接並在顯示時處理、Terminal pane 保留、唯一分頁說明、`tab.close` 路徑、舊格式 goto、15 秒時效、`git-graph.place` 寫入、README 新 Graph 片段不開第二份。要在 app 內確認的風險：(1) 按下按鈕時 `focused()` 是不是自己的 pane（否則退路是「目前分頁只有一個 git-graph pane」，再不行就不動）；(2) `run` 指令順序與 200ms 延遲關自己是否足夠；(3) `layout()` 節點欄位（`hidden`、`active`、`content.mod`）與 `space.tabs[].active` 符合假設。

**給主 session**：使用者的 tab bar（`~/.config/herdr-app/mods/my-tabs/main.js` 的 `graphButton`）照 README 新片段改；位置記錄的鍵是 `git-graph.place`，值 `{ [spaceId]: "tab" | "side" }`。`preview.png` 與 `CLAUDE.md` 留給票 04。
