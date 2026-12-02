# git module：把 git 指令參數與輸出解析收進 `git.js`

Status: ready-for-agent

用語照 `GLOSSARY.md`（Repo、Candidate repos、Details、Commit info、Uncommitted changes）。架構用語照 codebase-design：module、interface、implementation、seam、adapter、depth、leverage、locality。這裡的 module 指一個 `.js` 檔，mod 指整個 `mods/git-graph/` 資料夾。

## Problem Statement

`mods/git-graph/main.js` 有 1,104 行，其中純函式只有 85 行。讀 git 輸出的解析大多是 `load`、`scan`、`select` 這幾個 async 方法裡的行內程式，夾在 `exec` 之間，要驗證只能開 Herdr App、找一個剛好有那種輸出的 repo。已經是純函式的 `parseRefs`、`arrange`、`diffRows` 也測不到，因為 `main.js` import Herdr runtime，在 Node 下載不進來。

兩輪審查（repo-picker、side-panel）找到的問題有好幾個落在這些解析裡，例如 Candidate repos 在上限時列出 101 個；SCAN 腳本的問題是審查者把腳本抽到 scratch 手動執行才找到的。另外 git 指令的輸出格式（`--format`、`-z`、`--decorate=full`、多要一筆）和解析它的程式分開放，改一邊容易漏改另一邊。

## Solution

新增一個 module `mods/git-graph/git.js`，不 import 任何東西。它收下「跟 git 要什麼、怎麼讀它的輸出」：要解析的指令的參數、輸出解析、RECIPE 寫明的截斷與上限、SCAN 腳本與它的輸出協定、lane 排列。`main.js` 只負責在參數前接上 `READ`、執行、判斷 git 是否失敗、把結果放進狀態。

`git.js` 是這個 repo 的第一個測試 seam：`test/git.test.js` 用 Node 內建的測試執行器直接 import 它。

外部行為與畫面完全不變。

```mermaid
flowchart LR
  subgraph main["main.js（View）"]
    L["load / scan / select / openFile"]
  end
  subgraph git["git.js（不 import 任何東西）"]
    A["指令參數"]
    P["輸出解析、截斷、lane 排列"]
  end
  L -- "要參數" --> A
  L -- "READ + 參數" --> E["exec git / sh"]
  E -- "stdout" --> L
  L -- "stdout 字串" --> P
  P -- "可直接放進狀態的資料" --> L
  T["test/git.test.js（node --test）"] -. "同一個 interface" .-> git
```

## User Stories

1. 身為維護者，我想不開 Herdr App 就能驗證 git 輸出的解析，這樣改解析時幾秒內知道有沒有弄壞。
2. 身為維護者，我想讓 git 指令的參數和解析它輸出的程式放在同一個檔案，這樣改格式時不會漏改解析。
3. 身為維護者，我想讓 RECIPE 寫明的上限（每個 commit 1000 個檔案、diff 3000 行、單行 2000 字元、Candidate repos 100 個、分頁多要一筆）有測試守著。
4. 身為維護者，我想讓 lane 排列的規則（first parent 同 lane 同色、merge 兩條 lane 匯合、最左邊的線不彎）有測試守著。
5. 身為維護者，我想讓「Uncommitted changes 那一列排第一、不算在分頁筆數裡、它的線是暗色」這三條規則寫在一處並有測試，而不是藏在 `load` 的呼叫順序裡。
6. 身為使用者，我在這次改動前後看到的畫面與行為完全相同。
7. 身為安裝這個 mod 的人，我照原本的 `cp -R mods/git-graph` 安裝就能用，不會多拿到測試檔。
8. 身為之後要加深其他部分（Repo 決定規則、goto／交接判斷）的人，我想有一個已經能在 Node 下測試的地方可以沿用。

## Implementation Decisions

### module 的範圍

- 新檔案 `mods/git-graph/git.js`，`main.js` 以 `import { ... } from "./git.js"` 引用（一律寫副檔名，Node ESM 需要）。
- `git.js` 不得 import 任何東西：不能是 `herdr`、`gpui-*`，也不能是 `node:*`（`herdr-app check` 會擋 `node:*`）。它必須同時能在 Herdr 與 Node 下執行。
- 收進 `git.js`：
  - 每個「輸出會被解析」的指令的完整參數（不含 `READ`）：歷史的 `log`、`status`、Commit info 的 `show -s`、`diff-tree --name-status`、`diff-tree --numstat`、Uncommitted changes 的 `diff HEAD --numstat`、單一檔案的 diff（現在 `openFile` 裡的三種情況）。
  - 上述輸出的解析，連同既有的 `parseRefs`、`diffRows`。
  - lane 排列 `arrange`。
  - SCAN 腳本字串、`#BASE`／`#LIMIT` 協定的解析、Candidate repos 的合併（接回絕對路徑、加入往上找到的 Repo、截到上限、去重、排序）。
  - 截斷與上限：分頁多要一筆並截回、每個 commit 最多 1000 個檔案、diff 3000 行與單行 2000 字元、Candidate repos 上限。
  - 常數：`WORKTREE`、`SCAN`、`SCAN_MAX`（三者 export 給 `main.js`）；`US`、`RS`、`SCAN_DEPTH`、`SCAN_TICKS` 與各上限變成 `git.js` 私有。
- 留在 `main.js`：
  - `READ` 與所有 `exec` 呼叫；判斷 `code`、讀 `stderr`、丟錯。
  - 輸出不需解析的指令：`rev-parse --show-toplevel`、`check-ignore`、`rev-parse --verify HEAD`、`symbolic-ref`、`rev-list --count`，以及所有寫入指令。
  - `PAGE`、`GOTO_LIMIT` 與 `this.limit` 的增減（畫面的分頁政策）。
  - 每列的搜尋字串（`c.find`）、`this.index`、`longest`／`gutter`。
  - `label()`、`when()`、remote 名稱切割等清單外的純邏輯。

### interface

`git.js` 的 interface 以使用情境為單位，一個情境一個函式：

| export | 進 | 出 |
|---|---|---|
| `history(logStdout, statusStdout, head, limit)` | log 與 status 的 stdout、HEAD 的 hash 或 null、這次要顯示的筆數 | `{ rows, more, changed, widest }`。`rows` 已排好 lane，可直接畫；有變更時 Uncommitted changes 是第一列且不算在 `limit` 內；`changed` 是 porcelain 條目的原字串陣列 |
| `commitInfo(hash, metaStdout, nameStatusStdout, numstatStdout)` | 一個 commit 的三段 stdout | 現在 `this.detail` 的形狀 |
| `uncommittedInfo(changed, numstatStdout)` | `history()` 回傳的 `changed`、`diff HEAD --numstat` 的 stdout | 現在 `this.detail` 的形狀 |
| `candidateRepos(scanStdout, base, above)` | SCAN 的 stdout、Space 資料夾、往上找到的 Repo 或 null | `{ repos, capped, real }` |
| `diffRows(stdout)` | 沿用 | 沿用 |
| `arrange(commits)` | 沿用（原地改寫、回傳 `widest`） | 沿用。export 是為了讓 lane 規則能用手寫的 `{hash, parents}` 直接測 |
| 指令參數 | `logArgs(limit)`、`statusArgs()`、`metaArgs(hash)`、`filesArgs(hash)`、`numstatArgs(hash)`、`diffArgs(hash, file, head)` | 參數陣列，不含 `READ`。實際的個數與切法以「一個要解析的指令對一個」為準，Uncommitted changes 的 numstat 是共用 `numstatArgs` 還是另開一個由實作決定 |
| 常數 | `WORKTREE`、`SCAN`、`SCAN_MAX` | |

- module 只吃 stdout 字串。git 失敗或沒執行時，`main.js` 傳空字串，結果必須和現在相同：沒有 HEAD 時 log 是 0 筆、status 失敗等於沒有變更、SCAN 失敗時 `real` 等於 `base` 且沒有 Repo、numstat 空的時候每個檔案是 0／0。
- Uncommitted changes 那一列由 `history()` 建立（`hash: WORKTREE`、`parents` 是 `[head]` 或空陣列、subject 是 `Uncommitted changes (N)`，N 是全部條目數）。
- `main.js` 在 `history()` 回傳之後才補每列的搜尋字串。`arrange` 不讀搜尋字串，搜尋字串也不讀 `arrange` 寫入的欄位，所以順序對調在外部看不出來。
- status 的解讀時機不變：`history()` 只切開條目，XY 狀態碼在選取 Uncommitted changes 時由 `uncommittedInfo()` 解讀。
- `scan` 裡把相對路徑接成絕對路徑的兩行，會移到 `await this.repoAbove(...)` 之後，和合併一次做完。`repoAbove` 本來就在 SCAN 跑完之後才執行，執行順序與外部行為不變。
- 函式命名照 GLOSSARY：用 Uncommitted changes、Commit info、Candidate repos，不用 `detail`、`worktree`、repo list。

### 行為與資料形狀

- 外部行為逐字不變。`this.rows`、`this.changed`、`this.detail`、`this.repos` 等的資料形狀不變，`arrange` 仍然原地改寫。
- 兩段相同的 numstat 解析合成一個，算在範圍內。
- 常數 `WORKTREE` 不改名。
- 搬移時發現的疑似問題不修，回報給主 session；由主 session 開 GitHub issue（標 `needs-triage`），開之前先給使用者看內容。目前已知兩個：numstat 與 name-status 沒檢查 git 是否失敗；Candidate repos 接合路徑的 `top + rel || "/"`。

### 文件

- `RECIPE.md`：
  - 「Built from」加上 `git.js`（做什麼、不 import 任何東西）。
  - 「Watch out」加一條：`git.js` 不得 import Herdr runtime 或 `node:*`，import 它要寫 `./git.js`。
  - 不在「Done when」加測試項目（測試不屬於 mod 本身）。
- `CLAUDE.md`：更新「What this is」的檔案說明、「Commands」（加上 `node --test`，並改掉「沒有測試」的說法）、「Architecture」（`git.js` 的角色與「不 import 任何東西」的限制）。
- `GLOSSARY.md`：**Uncommitted changes** 已加。
- 兩份 README 與 `preview.png` 不動。

## Testing Decisions

- **Seam 1（新）：`mods/git-graph/git.js` 的 interface**，由 `test/git.test.js` 透過 `../mods/git-graph/git.js` import，在 repo 根目錄用 `node --test` 執行。
  - 不放 `package.json`，不裝任何依賴。本機 Node v22.23.2 實測可直接跑 ESM 測試檔；更舊的 Node 沒測過。
  - 測試檔放 repo 根目錄的 `test/`，不放 mod 資料夾（`cp -R` 安裝會把它帶到使用者機器）。
  - 測試資料是手寫的最小字串（用 `\x1f`、`\x1e`、`\0` 組成），不擷取真實 repo 的輸出，不在測試裡執行 git。
  - 只透過 export 的 interface 測，不測私有函式。
  - SCAN 腳本本身的行為（深度、略過的資料夾、`.git` 是檔案）不寫自動測試，維持人工驗收。
- **Seam 2（既有）：在 Herdr App 裡手動驗收，對照 `RECIPE.md` 的「Done when」**，加上 `herdr-app check mods/git-graph` 必須通過。prior art 是 `.scratch/side-panel/spec.md` 的同一節。
- 這是純搬移：每張票先替要搬的行為寫測試（此時因為函式還不存在而失敗），再搬程式讓測試通過。

### 要寫的測試情境

標〔組合〕的要經過 `history()` 才測得到。

**refs（經 `history()`）**
- `HEAD -> refs/heads/main` 是 branch 且為目前分支；只有 `HEAD`（detached）；`tag: refs/tags/v1` 是 tag；`refs/remotes/origin/HEAD` 被略過，`refs/remotes/origin/main` 是 remote；空字串沒有 ref。

**log**
- 兩筆記錄：開頭的換行去掉、結尾的空記錄丟掉、各欄位正確。
- root commit 的 parents 是空陣列；merge 的 parents 用空白切開。
- subject 是空字串時保留；subject 含 `, `、tab、中文時欄位不亂。
- `limit + 1` 筆時截成 `limit` 筆且 `more` 為 true；剛好 `limit` 筆時 `more` 為 false。
- 空 stdout 得到 0 筆。
- `logArgs(limit)` 要的筆數是 `limit + 1`，並帶 `--decorate=full` 與 `--date-order`。

**status 與 Uncommitted changes**
- `-z` 的 porcelain 切開並去掉空字串；路徑含空白正確。
- 有變更時第一列是 `hash: WORKTREE`、`parents: [head]`、subject `Uncommitted changes (N)`；`head` 是 null 時 `parents` 是空陣列；沒有變更時沒有這一列。
- 〔組合〕`limit + 1` 筆 commit 加上有變更：結果是 Uncommitted changes 一列加 `limit` 筆，`more` 為 true。
- 〔組合〕Uncommitted changes 那一列的 `color` 是 -1、往下的線段是 -1，HEAD 所在的 lane 拿到真正的顏色。
- XY 解讀（經 `uncommittedInfo()`）：`??` 是 A 且 `fresh`；` M` 與 `M ` 是 M；` D` 是 D；`A ` 是 A；`UU` 是 U；`AD` 是 D。
- 1001 個條目：subject 寫 `(1001)`，檔案列表只有 1000 個。
- `uncommittedInfo()` 的 message 是 `["Uncommitted changes"]`。

**numstat 與 name-status（經 `commitInfo()`、`uncommittedInfo()`）**
- 新增與刪除行數正確；binary 的 `-\t-` 是 0／0；路徑含 tab 正確接回；空字串時每個檔案 0／0。
- name-status 兩兩配對、狀態只取第一個字母、和 numstat 合併；numstat 沒有的檔案是 0／0；最多 1000 個；結尾的 `\0` 不影響。

**meta（經 `commitInfo()`）**
- 各欄位正確；body 結尾的空白去掉後切成多行；body 是空的時 message 是 `[""]`。

**diff 參數**
- 一般 commit 用 `show -m --first-parent ...`；Uncommitted changes 的新檔案用 `--no-index /dev/null`；Uncommitted changes 而沒有 HEAD 也用 `--no-index`；Uncommitted changes 的已追蹤檔案用 `diff HEAD`。

**diff 列**
- 沒有 `@@` 時是「No text diff available」；含 `Binary files` 時是 binary 的提示。
- hunk header 設定新舊行號起點；`-` 只加舊行號、`+` 只加新行號、context 兩者都加。
- 第一個 `@@` 之後最多 3000 行；超過 2000 字元的行截斷並加上「… (line truncated)」。
- tab 補到下一個 4 欄位停駐點；空的 `+`／`-` 行顯示成一個空白；第一個 `@@` 之前的標頭不顯示；`\ No newline` 的 kind 是空字串。

**Candidate repos**
- `#BASE` 設定 `real`、`#LIMIT` 設定 `capped`；`./a/.git` 得到 `real + "/a"`；`./.git` 得到 `real` 本身；`real` 結尾的 `/` 去掉。
- `above` 不在清單裡時加進去；已在清單裡時不重複；結果去重並用 `localeCompare` 排序。
- 找到 `SCAN_MAX` 個再加上不在其中的 `above`：結果是 `SCAN_MAX - 1` 個加 `above`，`capped` 為 true；找到 101 行時截成 100 個，`capped` 為 true。
- 空 stdout：`real` 等於 `base`、沒有 Repo（有 `above` 時只有它）、`capped` 為 false。

**lane 排列（直接測 `arrange`）**
- 線性歷史：全部在第 0 欄、同一個顏色、`widest` 是 1。
- merge：第二個 parent 開新 lane 拿新顏色，兩條線在 merge 匯合，`widest` 是 2。
- 最左邊的線不彎：first parent 已被右邊的 lane 等著時，本 lane 直走，右邊那條彎進來。
- 分支結束後空出的欄位被重用。最右邊的空 lane 被收掉從 interface 觀察不到，不測。
- `WORKTREE` 那一列與往下的線段 `color` 是 -1，HEAD 的 lane 拿到真正的顏色。
- 每列的 `lanes` 等於該列畫到最右邊的位置加 1；parent 不在已載入範圍內時 lane 一路延伸到底。

**組合**
- 〔組合〕一段含 merge 的 log stdout 加上 status stdout：得到的 rows 每列的 `col`、`segs`、`color` 都正確。

### 人工驗收（整批做完後，由使用者在 App 裡做）

`RECIPE.md`「Done when」中碰到搬移程式的項目：列表與 `git log` 一致、merge 的 lane、Uncommitted changes 在兩秒內出現、Details 的檔案與 diff、Find、Candidate repos 的各條。另外加三項 RECIPE 沒寫的：Load more、binary 檔的 diff、超長行截斷。Side panel、切換、Terminal、寫入類按鈕這次沒動，不重跑。

## Out of Scope

- 任何外部行為或畫面的改變；`preview.png`。
- 資料形狀的改變（`arrange` 改成回傳新資料、`this.changed` 改存解析後的物件、`detail` 欄位改名）。
- 常數 `WORKTREE` 改名。
- 修正搬移時發現的疑似問題。
- `label()`、`when()`、搜尋字串、remote 名稱切割、`longest`／`gutter` 等清單外的純邏輯。
- 把 `READ` 與 `exec` 包成另一個 adapter module。
- 架構檢視的其他候選：Repo 決定規則、goto／交接判斷、併發與過期檢查、Side panel 暫停、Space 的畫面狀態、寬度算式。
- SCAN 腳本的整合測試、改寫 SCAN 腳本。
- `package.json`、第三方測試框架、CI、lint、型別、覆蓋率目標。
- RECIPE.md 第 122 行「Lane layout」的用語（和 GLOSSARY 的 _Avoid_ 相衝，是既有問題）。

## Further Notes

- 已在暫存複本上實測（Herdr App `herdr-app check` v0.1.18、Node v22.23.2）：`main.js` import `./parse.js` 時 check 通過；mod 資料夾裡沒被 import 的 `.js` 不會被載入；module import `node:assert` 時 check 失敗；沒有 `package.json` 時 `node --test` 可直接跑 ESM 測試檔且沒有警告；在 Node 下 import `main.js` 會因為找不到 `gpui-kit` 而失敗。
- `node --test <資料夾>/` 在 Node 22 不接受資料夾參數；在 repo 根目錄不帶參數執行，或給檔案路徑。
- 三張票都改 `main.js` 的 `load`、`select`、`scan`，必須依序做，不能平行。
- 拷問紀錄的決定對照：範圍 Q1、`arrange` Q2、只吃 stdout Q3、截斷與上限 Q4、行為不變 Q5、測試位置 Q6、執行方式 Q7、測試資料 Q8、Uncommitted changes 用語 Q9、文件 Q10、清單外不搬 Q11、檔名 Q12、interface 形狀 Q15（含 Uncommitted changes 由 module 建立與 `arrange` 另外 export）、指令參數 Q17、SCAN 腳本不測 Q19、測試清單 Q20、切票 Q21、驗收 Q22、疑似問題記在 GitHub issue Q23、命名 Q24、資料夾 Q25。
