# 01: Repo 選單：找出 Candidate repos 並手動切換

**What to build:** Git Graph 找出 space 裡所有的 **Candidate repos**，header 原本的 repo 名稱換成下拉選單，人可以從選單切換要看的 **Repo**。手動選擇固定到這個線圖關閉為止；沒手動選時維持現在的自動判斷，照舊跟著終端機切換。Default repo 不在這張票（見 02）。

規格：`.scratch/repo-picker/spec.md`（使用者故事 1–18、25–30，以及 Implementation Decisions 中 Candidate repos、選擇順序第 1、2、4 項、Header 版面、切換連帶動作）。

範圍重點：

- 往下掃描最多 5 層，跳過隱藏資料夾與 `node_modules`；`.git` 為資料夾或檔案都算；被外層 repo 忽略的子 repo 也列入；往上找到的 repo 一併列入並去重。
- 上限 100 個、10 秒，超過時選單底部顯示不可選的「已達上限」。
- 只在開啟、space 資料夾改變、按 Refresh 時重新掃描；檔案監看只重新載入目前 repo 的歷史。
- 掃描在 space 所在的機器上執行（遠端 space 適用），不寫入任何 `.git`。
- 選項顯示相對於 space 資料夾的路徑，根目錄為 `.`，space 資料夾外的 repo 顯示絕對路徑。
- 用 `props.folder` 開啟時選單照常顯示，可切換，切換後即為手動選擇。
- 切換 repo：關閉 commit 詳情、清空搜尋框、載入筆數回到 300、清掉上一個 repo 的結果訊息；Terminal 之後在新 repo 根目錄開；已開的終端機 pane 不動。
- 依 repo 維護規則同步更新 `RECIPE.md` 中這張票改到的段落（含新增下列 Done when 項目）與兩份 README。

**Blocked by:** None (can start immediately)

**Status:** resolved

- [x] `herdr-app check mods/git-graph` 通過
- [ ] space 資料夾不是 repo、底下有兩個子 repo 時，選單列出兩者，選其一顯示其歷史
- [ ] 被外層 repo 忽略的子資料夾內的 repo 出現在選單
- [ ] 第 6 層的 repo 不出現、第 5 層的出現；隱藏資料夾與 `node_modules` 內的不出現
- [ ] 手動選擇後，終端機 `cd` 到另一個 repo，線圖不換；沒手動選時會換
- [ ] 切換 repo 後 commit 詳情關閉、搜尋框清空；Terminal 在新 repo 根目錄開啟
- [x] `RECIPE.md` 與兩份 README 已描述選單行為，Done when 已新增上列項目

## Answer

分支 `feature/repo-picker-ticket-01`。tdd 已載入；依 spec 的 seam（Herdr App 手動驗收 + `herdr-app check`）不新增測試碼，也沒有可先紅後綠的自動測試。

### 做法

- `main.js`：新增 `scan()`（在 space 所在機器上以 `exec("sh", ["-c", SCAN, "sh", <space 資料夾>], { on })` 掃描）、`up()`（把原本 `load` 內往上找 repo 的迴圈抽出，scan 與 load 共用）、`label()`、`choose()`、`picker()`（`Select` + `Popup`，兩者來自 `gpui-base`，不是 `gpui-kit`）。`locate()` 多回傳 `base`（space 資料夾）。
- 掃描只在 init、space 資料夾（或機器）改變、按 Refresh 時執行；檔案監看與 `r` 只 `load()`。
- 手動選擇存在 `this.manual`（記憶體）；`load()` 先用它，失效就退回自動判斷。手動選擇後 `whereKey` 只看機器，終端機移動不會重新載入。
- 選 repo：`close()`、清搜尋框與 `query`、`limit = PAGE`、`note = null`、`watching = null` 後重載；Terminal 本來就用 `this.root`，已開 pane 不動。
- `RECIPE.md`（What you see、How it behaves、Built from、Watch out、Done when）與兩份 README 已更新。

### herdr-app check

審查修正批次在整合分支上重跑：`herdr-app check mods/git-graph` 輸出 `check passed: mods/git-graph`。

### 掃描指令驗證（主機 shell，與 main.js 傳給 exec 的 SCAN 腳本相同，由 main.js 抽出）

測試資料夾 `/tmp/ggscan`：根目錄、`a`、`b/c`、`d1/d2/d3/d4/d5`（第 5 層）、`d1/d2/d3/d4/d5/d6`（第 6 層）、`d1/.../d6/d7`、`.hid/x`、`node_modules/y`、`ign/proj`、`w/s`，另有 `file/sub/.git` 是檔案。
`sh /tmp/ggscan.sh /tmp/ggscan` 輸出：根目錄、`a`、`b/c`、`d1/d2/d3/d4/d5`、`file/sub`、`ign/proj`、`w/s`。第 5 層出現；第 6 層、`.hid`、`node_modules` 不出現；`.git` 檔案算；根目錄為 repo 時也列入。
上限：150 個 repo 的資料夾輸出 base + 101 行，JS 截成 100 並標記已達上限。逾時：把 tick 數降到 5 掃 `~/Library`，輸出 `#LIMIT`，約 0.5 秒結束。

### 未完成（需人工在 Herdr App 驗收）

票面驗收項目除 `check` 與文件外都保持 `- [ ]` 的精神，這裡逐項列在下面（票檔已勾的只有 `check` 與文件）：

- [ ] space 資料夾不是 repo、底下有兩個子 repo：選單列兩者，選其一顯示歷史
- [ ] 被外層 repo 忽略的子資料夾內的 repo 出現在選單
- [ ] 第 5 層出現、第 6 層不出現；隱藏資料夾與 `node_modules` 不出現（掃描腳本已用 shell 驗證，App 內未驗）
- [ ] 手動選擇後終端機 `cd` 到別的 repo，線圖不換；沒選時會換
- [ ] 切換後詳情關閉、搜尋框清空；Terminal 在新 repo 根目錄開

建議步驟：在 scratch 建資料夾，裡面兩個 `git init` 的子資料夾與一個放在外層 repo `.gitignore` 內的子 repo，用 space 開在該資料夾，開 Git Graph；依序操作選單，開終端機 `cd`，搜尋框輸入文字再切換，按 Terminal。

### 需要人決定／注意

- 「已達上限」的 UI 文字我用英文 `Limit reached (100 repos)`（mod 其他 UI 都是英文）；要中文請改 `picker()`。
- `Select` 的指標開啟行為文件沒寫清楚：觸發器自己 toggle `this.menu`，`on_open_change(false)` 只負責關閉；若實測發現點觸發器會雙重切換或點外面不關，要調整。方向鍵不能在清單內移動。
- `preview.png` 沒更新（無法操作 GUI），header 外觀已變，需人工重截。
- `r` 沒有重新掃描（票面只列開啟、資料夾改變、Refresh）。
