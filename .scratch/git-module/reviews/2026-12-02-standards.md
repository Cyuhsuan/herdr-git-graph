# git-module 審查：規範（standards）

- 審查面向：`standards`（只看規範與程式碼異味，不看正確性與 spec 符合度）
- 範圍：`main...git-module`（head `c26f693`）
- 規範來源：`CLAUDE.md`（Architecture、Maintaining、commit 訊息）、`RECIPE.md`（Built from、Watch out）、`GLOSSARY.md`、`docs/adr/0001-side-panel-via-user-layout.md`、`.scratch/git-module/spec.md`（用來確認哪些命名與 export 是 spec 明文決定的，這些不回報）

先講結論：沒有「嚴重」或「中等」的問題。`git.js` 確實沒有任何 import，`main.js` 沒有留下沒用到的 import 或常數（15 個 import 的名稱逐一 grep 過，每個都有用到；`US`、`RS`、`SCAN_DEPTH`、`SCAN_TICKS` 已經從 `main.js` 移除）。commit 訊息全部合格。以下是輕微問題與判斷題。

---

## 輕微

### 1. 〔輕微〕〔規範〕CLAUDE.md 的 Flow 段落還在描述搬移前的流程
- 位置：CLAUDE.md:40
- 觸發情境：讀者照 Flow 去 `load()` 找 `\x1f`／`\x1e` 和 `arrange()` 呼叫，結果兩個都不在那裡。`load()` 現在只呼叫 `history()`，分隔字元、多要的那一筆和 `arrange()` 都在 `git.js` 裡。
- 證據：Flow 原文是「`load()` runs `git log` with `\x1f`/`\x1e` separators and paging (300 + 1) → `arrange()` assigns lanes ...」，和 main 分支的原文一字不差（main:CLAUDE.md:32）。現在 main.js:301 呼叫 `history(...)`，git.js:95 在 `history()` 裡呼叫 `arrange(rows)`，分隔字元在 git.js:7-8。spec §文件要求更新 CLAUDE.md 的「Architecture」，Flow 就是這一節的一條。
- 建議修法：改成類似「`load()` runs `git log` (paging 300 + 1) and `git status` and hands both outputs to `history()` in `git.js`, which splits them on `\x1f`/`\x1e` and calls `arrange()` ...」。
- 信心：確定
- 處理：已修（本批 commit；CLAUDE.md Flow 改成 `load()` 取參數、執行、交給 `history()`，lane 排列在 `git.js`）。

### 2. 〔輕微〕〔規範〕CLAUDE.md 說 main.js 會在 git 失敗時傳 `""`，但有幾個呼叫不是這樣
- 位置：CLAUDE.md:35
- 觸發情境：讀者會以為傳進 `git.js` 的 stdout 都先檢查過 code。實際上 `commitInfo` 收到的 name-status、numstat（main.js:451-454），`uncommittedInfo` 收到的 numstat（main.js:447-448），還有 `diffRows(r.stdout)`（main.js:472），都是直接傳 stdout，沒有看 code。
- 證據：CLAUDE.md:35 寫「`main.js` prefixes `READ`, runs `exec`, decides whether git failed (and passes `""` when it did)」。git.js:122-123 自己的註解反而寫對了（「The caller checks that the first command succeeded; the other two are read as they are」）。
- 說明：程式不檢查 code 是已知且決定不修的問題，這一條**只針對文件**：文件把它寫成每個呼叫都會檢查。
- 建議修法：改成「decides whether git failed where it matters (log, status, the scan, `show -s`) and passes `""` then」，或者直接刪掉括號。
- 信心：確定
- 處理：已修（本批 commit；log 沒跑／status 失敗／SCAN 失敗傳 `""`，meta 失敗丟錯，name-status、numstat、diff 直接傳 stdout）。

### 3. 〔輕微〕〔規範〕CLAUDE.md 列的上限少了單行 2000 字元
- 位置：CLAUDE.md:35
- 觸發情境：括號裡把上限一條條列出來（1000 files、3000 diff lines、100 Candidate repos、one extra commit per page），看起來像完整清單，但漏了 `DIFF_LINE_CHARS = 2000`（git.js:11）。spec §module 的範圍也把「單行 2000 字元」列為要收進 `git.js` 的上限。
- 建議修法：加上「2000 characters per diff line」。也可以拿掉數字，改成指向 `git.js` 頂端的常數，以後就不用兩邊一起改。
- 信心：確定
- 處理：已修（本批 commit；補上 2000 characters per diff line）。

### 4. 〔輕微〕〔規範〕`arrange` 只是為了測試而 export，但 git.js 裡沒寫這個理由
- 位置：mods/git-graph/git.js:41-44
- 觸發情境：`main.js` 沒有 import `arrange`，只有 `history()`（git.js:95）和測試在用。之後讀程式的人看到一個 main.js 沒用的 export，可能會當成死碼刪掉，也可能會在 main.js 再呼叫一次。
- 證據：spec §interface 的表格寫「export 是為了讓 lane 規則能用手寫的 `{hash, parents}` 直接測」，但這句沒寫進程式。git.js 的其他 export 都有註解說誰在用、吃哪個指令的輸出。
- 建議修法：在 git.js:41 的註解後補一句「Exported so the tests can feed it hand-written `{ hash, parents }`; main.js gets it through `history()`.」
- 信心：確定
- 處理：已修（本批 commit；`arrange` 的註解補上為什麼 export）。

### 5. 〔輕微〕〔規範〕`diffRows` 是唯一沒有註解的「解析用」export
- 位置：mods/git-graph/git.js:156
- 觸發情境：`history`、`commitInfo`、`uncommittedInfo`、`candidateRepos` 的註解都寫了吃哪個指令的 stdout、失敗時傳什麼、回傳什麼形狀。`diffRows` 什麼都沒寫：不知道它吃的是 `diffArgs` 的輸出，也不知道回傳的 `{ kind, number?, text }` 長什麼樣。這段是從 main.js 原樣搬過來的，但現在它是模組的公開介面，和旁邊幾個函式寫法不一致。
- 建議修法：補一行，例如「The rows of one file's diff from the stdout of diffArgs: `{ kind: "@" | "+" | "-" | " " | "", number?, text }`, from the first hunk on.」
- 信心：確定
- 處理：已修（本批 commit；`diffRows` 補上註解）。

### 6. 〔輕微〕〔規範〕測試裡的 `h()` 參數順序和 `history()` 不一樣，名稱也只有一個字母
- 位置：test/git.test.js:10（用到的地方：test/git.test.js:93、98、113）
- 觸發情境：`history(logStdout, statusStdout, head, limit)` 的第二個參數是 status，`h(stdout, head, status, limit)` 的第二個參數卻是 head。讀到 `h(rec("a"), "a", " M x\0?? y\0")` 時，很容易把 `"a"` 當成 status。同一個檔案還有一半的測試直接呼叫 `history(...)`（test/git.test.js:60、69、110、120、128、137），兩種順序混在一起看。`h`、`m`（test/git.test.js:210）只有一個字母，看不出代表什麼。
- 建議修法：讓 `h` 的參數順序和 `history` 一樣，或改成具名參數，例如 `rowsOf(log, { status, head, limit })`；`m` 改名成 `metaOut` 之類的名稱。
- 信心：確定
- 處理：已修（本批 commit；`h` 改成 `historyOf(logStdout, statusStdout, head, limit)`，參數順序和 `history()` 一致，`m` 改成 `metaOut`，`info` 的參數也改成有意義的名字；45 條改完仍全過）。

### 7. 〔輕微〕〔規範〕有一條測試的名稱宣稱它驗了某件事，實際上沒驗到
- 位置：test/git.test.js:175-189
- 觸發情境：測試名稱是「freed columns are reused and the empty right lane is dropped」，後半段用 `tail[2].lanes === 1` 來驗「最右邊的空 lane 被收掉」。我在 scratchpad 裡複製了一份 `git.js`，刪掉 git.js:71 的 `while (...) lanes.pop();`，再跑整份測試，45 條全部通過。所以這條斷言不論有沒有 pop 都成立：`c.lanes` 是從 segs 算出來的，而 `lanes.forEach` 本來就會跳過 `null`，空 lane 不會產生線段。第 179 行的註解「unrelated head would take free slots; use a tip」也看不出想說什麼。
- 說明：pop 看起來只影響 `lanes` 陣列的長度，從輸出觀察不到，所以這可能根本測不出來。這一條要處理的是「名稱和斷言對不上」。
- 建議修法：把測試名稱的後半段和 `tail` 那三行拿掉，或改寫成真的觀察得到的效果；第 179 行的註解改成說明 `n` 為什麼會落在第 1 欄（「n has no incoming lane, so it takes the slot b freed」）。
- 信心：確定（突變結果是實際跑出來的）
- 處理：已修（本批 commit；測試改名為 `arrange: a column freed in the middle is reused by the next new tip`，「收掉」那半與 `tail` 斷言拿掉，註解改寫；突變驗證見正確性報告問題 1）。

### 8. 〔輕微〕〔規範〕有兩條測試的名稱看不出在驗什麼
- 位置：test/git.test.js:268（「command arguments」）、test/git.test.js:275（「diffArgs: three cases」）
- 觸發情境：這兩條失敗時，從名稱看不出壞的是哪個行為。「three cases」只講了數量，實際上有四個斷言（沒有 HEAD 的情況另外算一條）。其他測試的名稱大多會寫出行為，例如「logArgs asks for limit + 1 with --decorate=full and --date-order」。
- 建議修法：例如改成「Commit info and Uncommitted changes args: show -s format, diff-tree with --name-status / --numstat」，以及「diffArgs: a commit uses show; a new file or no HEAD uses --no-index; a tracked file uses diff HEAD」。
- 信心：確定
- 處理：已修（本批 commit；改名為「Commit info and Uncommitted changes arguments: exact git show / diff-tree / diff arrays」與「diffArgs: a commit uses show; a new file or no HEAD uses --no-index; a tracked file uses diff HEAD」）。

---

## 判斷題（偏好，修不修都可以）

### 9. 〔判斷題〕git.js 的指令參數 export 有兩種寫法
- 位置：mods/git-graph/git.js:100-110
- `metaArgs`、`uncommittedNumstatArgs`、`logArgs`、`statusArgs` 用 `export function`，`filesArgs`、`numstatArgs` 用 `export const ... =>`。`main.js` 本來就兩種都有（`pad2` 是箭頭函式，`when` 是 function），所以不算違反規範，只是同一組參數函式寫法不一致。
- 處理：已修（本批 commit；統一用 `function`，`treeArgs`、`filesArgs`、`numstatArgs` 改成 `function` 宣告）。

### 10. 〔判斷題〕main.js 的 git.js import 那一行很長
- 位置：mods/git-graph/main.js:16（205 字元）
- 既有的 herdr import（main.js:15）也有 166 字元，repo 沒有規定行長，所以算一致。想好讀一點的話，可以改用 `import * as git from "./git.js"`，但這會碰到每個呼叫點；也可以把 import 拆成多行。
- 處理：已修（本批 commit；import 折成多行）。

### 11. 〔判斷題〕`history()` 回傳的 `rows` 在 main.js 被改叫 `commits`
- 位置：mods/git-graph/main.js:301
- `const { rows: commits, ... } = history(...)` 之後又寫回 `this.rows = commits`。這份清單裡有 Uncommitted changes 那一列，而 GLOSSARY 說它「is listed like a commit but is not one」。直接用 `rows` 比較貼近 GLOSSARY，還能少一次改名。`commits` 這個變數名稱本來就有，不是這次才新增的。
- 處理：已修（本批 commit；`load` 裡改回 `rows`）。

### 12. 〔判斷題〕測試的分段標題寫法不一致
- 位置：test/git.test.js:207（`// ---- Commit info, Uncommitted changes, diff ----`）、test/git.test.js:311（`// Candidate repos`）；history／arrange 那一段（第 12-205 行）沒有標題。
- 建議統一成同一種寫法，或改用 `describe()` 分組（`node:test` 內建就有）。
- 處理：已修（本批 commit；三段都用 `// ---- 標題 ----`）。

### 13. 〔判斷題〕「command arguments」用整個陣列逐字比對
- 位置：test/git.test.js:268-273
- 這幾個斷言等於把 git.js:100-110 的陣列再抄一次，只要改任何一個旗標都要兩邊一起改，測的是實作本身，不是行為。不過 spec §指令參數本來就要求「完整參數」，`logArgs`／`statusArgs` 的測試則是只挑關鍵旗標驗。兩種寫法並存，選哪一種是偏好。
- 處理：未修，主 session 決定維持逐字比對（刻意把格式釘住）。

---

## 檢查過、沒有問題的項目

- `git.js` 沒有任何 `import`。檔頭註解說明了為什麼不能 import（要能在 Node 下載入），符合 CLAUDE.md:35 與 RECIPE.md:160。
- 私有與 export 的劃分和 spec §module 的範圍一致：export 的是 `WORKTREE`、`SCAN`、`SCAN_MAX` 與介面函式；`US`、`RS`、`SCAN_DEPTH`、`SCAN_TICKS`、`FILES_MAX`、`DIFF_LINES`、`DIFF_LINE_CHARS`、`parseRefs`、`numstat`、`treeArgs`、`untab` 都是私有。
- 搬移時把魔術數字 1000／3000／2000 換成了具名常數。
- 命名符合 GLOSSARY：`commitInfo`、`uncommittedInfo`、`candidateRepos`，沒有用 `detail`、`worktree`、repo list。`WORKTREE` 常數依 spec 保留原名。
- `main.js` 沒有因為搬移而多出註解，原本 scan 那句註解的後半段也正確搬進了 `candidateRepos` 的說明（git.js:193-194）。
- RECIPE.md:105 與 RECIPE.md:160 新增的句子，語氣和前後的條目一致，內容也和程式相符。GLOSSARY 新增的 **Uncommitted changes** 條目，格式和其他條目一致。
- 這次沒有改到 layout，ADR 0001 不受影響。
- commit 訊息：`c279fd6`、`2b5716e`、`969b849`、`3623554`、`2ed263a` 都是全英文，有 `docs:`／`refactor:` 前綴，標題不帶票號。三個 merge commit 標題裡的 `ticket-0N-...` 是分支名稱，依指示不算。
- `node --test` 在 repo 根目錄 45／45 通過。

## 審查範圍

- base：`main`；head：`git-module`（`c26f693`）；共 10 個檔案改動。
- 看過的檔案：`mods/git-graph/git.js`（全檔）、`mods/git-graph/main.js`（diff，以及 `scan`、`load`、`select`、`openFile` 附近）、`test/git.test.js`（全檔）、`CLAUDE.md`、`RECIPE.md`、`GLOSSARY.md` 的 diff，還有 commit 訊息。
- 刻意沒看的部分：`.scratch/git-module/` 的 spec 與票只拿來確認命名和 export 的決定，沒有檢查驗收（那是 `spec` 面向）。邏輯是否正確不在這次範圍內（那是 `correctness` 面向）。依指示略過的已知問題有四個：numstat／name-status 沒有檢查 code、`top + rel || "/"`、RECIPE 的「Lane layout」用語、`this.detail` 這個欄位名。

## 結論

可以 merge。沒有違反 repo 明文規範的地方。上面 8 條輕微問題都是文件與測試可讀性的修整，可以一次順手修掉；判斷題由使用者決定要不要處理。
