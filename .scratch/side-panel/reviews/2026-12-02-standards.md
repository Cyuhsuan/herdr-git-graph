# 審查報告：feat/side-panel（面向：standards）

範圍：`git diff main...HEAD`（base `main`，head `d47517c`），18 個檔案。只看規範面向。

硬性違規：1 項（另有 1 項輕度）。其餘都是判斷題（Fowler smell，repo 文件優先）。

### 1. 〔中〕〔規範〕行為與外觀改了，`preview.png` 沒有一起更新
- 位置：preview.png（不在 diff 裡；最後一次修改是 a02b468）
- 觸發情境：header 多了切換按鈕和窄寬版面，預覽圖還是舊畫面，README 兩份都引用它
- 證據：CLAUDE.md「Maintaining」寫「When behavior or look changes, update `RECIPE.md` and `preview.png` in the same change」。票 04 是 `Status: partly-done`，未完成清單寫明這項留給主 session
- 建議修法：merge 進 main 前在 app 裡截一張看得到切換按鈕的畫面，換掉 `preview.png`
- 信心：確定（已知待辦，不是遺漏）
- 處理：未修：留給主 session（需要 app 內實際畫面）

### 2. 〔輕〕〔規範〕分支上有 4 個 merge commit，不符合 commit 標題規則和線性歷史
- 位置：`git log main..HEAD --merges`（例如 d47517c `Merge branch 'feat/side-panel-ticket-04' into feat/side-panel`）
- 觸發情境：直接把 feat/side-panel 併進 main 時，沒有前綴的 merge 標題和非線性歷史會一起留下來
- 證據：CLAUDE.md「Commit messages are fully in English with a conventional prefix」；個人層 memory/git-branch-squash-rebase.md「用 rebase，不用 merge commit」、「squash 在本機做」
- 建議修法：收尾時在本機 squash 或 rebase 成線性的 conventional commits，再 rebase 進 main
- 信心：確定
- 處理：未修：流程保留（整合分支最後由使用者在本機 squash）

### 3. 〔輕〕〔規範〕程式註解還留著 GLOSSARY 要避開的「commit details」
- 位置：mods/git-graph/main.js:24、main.js:1031；CLAUDE.md:7
- 觸發情境：同一個 diff 已經把 INFO_MIN 的註解改成「Commit info」，旁邊這兩行還是舊說法，用語不一致
- 證據：GLOSSARY.md **Commit info**「_Avoid_: Details, commit details」。這三行都是 diff 沒改到的舊內容
- 建議修法：改成「the Commit info column」和「Details keep their share…, the Commit info column its width」
- 信心：確定
- 處理：已修（本批 commit；main.js 兩處註解與 CLAUDE.md:7 改為 commit info 用語）

### 4. 〔判斷題〕〔規範〕Duplicated Code：header 裡的三個按鈕各寫一次「圖示或文字」的分支
- 位置：main.js:955–963
- 證據：`const terminal = (icons) => icons ? this.iconButton("gg-terminal", "terminal", this.opening ? "Opening…" : "Terminal", …) : this.button("gg-terminal", this.opening ? "Opening…" : "Terminal", …)`，fetch 和 refresh 也是同一個寫法，標籤和動作都寫了兩次
- 建議修法：抽一個 `tool(id, icon, label, action, icons)` helper，三個按鈕都呼叫它
- 信心：可能
- 處理：未修，交主 session 決定，判斷題

### 5. 〔判斷題〕〔規範〕Duplicated Code：`ownPane()` 和 `pane()` 開頭兩行一樣
- 位置：main.js:482、main.js:815
- 證據：兩個方法都寫了 `const copies = panes().filter((p) => p.mod === "git-graph"), f = focused();` 加上 `copies.find((p) => p.pane === f?.pane)`
- 建議修法：抽一個 `focusedCopy()`，兩邊各自只保留後備規則（`pane()` 用 tab，`ownPane()` 要求唯一）
- 信心：可能
- 處理：未修，交主 session 決定，判斷題

### 6. 〔判斷題〕〔規範〕Data Clumps：`narrow, tiny` 總是一起傳
- 位置：main.js:744、760、944、1029、1070–1071
- 證據：`row(c, t, colors, narrow, tiny, lanes)`、`columns(t, narrow, tiny, lanes)`、`header(t, { narrow, tiny, … })`。`details` 已經改成收一個 `lay` 物件
- 建議修法：render 算一次 `fit = { narrow, tiny }`，三處都傳這個物件
- 信心：可能
- 處理：未修，交主 session 決定，判斷題

### 7. 〔判斷題〕〔規範〕Mysterious Name：`row`、`mine` 的意思變了或一詞多義
- 位置：main.js:778、185、843
- 證據：`grip()` 裡的 `const row = axis !== "col"` 現在 `"stack"` 也算 row，名字已經不代表 axis 是不是 "row"。`mine` 在 `sidePanel()` 裡指 stack 中所有 git-graph 子節點，在 `move()` 裡卻指自己的 pane
- 建議修法：前者改成 `horizontal`；`sidePanel()` 裡的那個改成 `graphs`
- 信心：可能
- 處理：未修，交主 session 決定，判斷題

### 8. 〔判斷題〕〔規範〕Duplicated Code：15 秒期限寫死了兩次
- 位置：main.js:627、631
- 證據：`Date.now() - ask.at <= 15000` 和 `> 15000`。CLAUDE.md 和 RECIPE 都把它當成一個規則（ignored after 15s），旁邊已經有 `GOTO_LIMIT` 常數
- 建議修法：在 `GOTO_LIMIT` 旁邊加 `GOTO_TTL = 15000`。`0.45`（main.js:1042）也可以比照 `SPLIT` 定成常數
- 信心：可能
- 處理：已修（本批 commit；抽成常數 GOTO_TTL；herdr-app check 通過）

不回報：`this.side()` 分散在 7 處（Repeated Switches）。ADR 0001 和 CLAUDE.md「Two places, one View」明訂用 `props.side` 區分、只有一個 View，屬於 repo 規定的形狀。

## 審查範圍
- base `main`，head `d47517c`，改動 18 個檔案
- 有查：CLAUDE.md 的 Architecture／Maintaining、RECIPE 的 Watch out 與 Built from、GLOSSARY、ADR 0001、Lucide 授權（ISC 全文涵蓋新圖示）、gitignore 的檔案沒被 commit、icon 數量 12 個與 RECIPE 相符、兩份 README 同步、新增的程式沒有寫入 `.git`、沒用到 `layout.set`、沒有寫死的顏色
- 刻意沒看：正確性與 spec 面向；`.scratch` 票檔內容

## 結論
修完再 merge：唯一的硬性項目是 `preview.png`（已知待辦），加上 merge commit 要在收尾 squash 掉。其餘判斷題可以不改。
