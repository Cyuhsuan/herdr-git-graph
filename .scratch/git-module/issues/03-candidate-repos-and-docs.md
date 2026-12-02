# 03: Candidate repos 與文件

**What to build:** 把 Candidate repos 這條路搬進 `git.js`：SCAN 腳本字串、`SCAN_*` 常數、`#BASE`／`#LIMIT` 的解析、接回絕對路徑、加入往上找到的 Repo、截到上限、去重排序。做完後 `main.js` 的 `scan` 只剩：執行 SCAN、判斷失敗、找往上的 Repo、呼叫 `candidateRepos()`、把結果放進狀態。最後把 `RECIPE.md` 與 `CLAUDE.md` 更新成有 `git.js` 與測試的現況。畫面與行為不變。

規格見 `.scratch/git-module/spec.md` 的「interface」「文件」與「Testing Decisions」。用語照 `GLOSSARY.md`（Candidate repos；不要用 repo list）。

**Blocked by:** 02

**Status:** resolved

- [x] `git.js` export `candidateRepos(scanStdout, base, above)`，回傳 `{ repos, capped, real }`；`scan` 改用它，`this.repos`、`this.capped`、`this.realBase` 的內容與改動前相同
- [x] `SCAN`、`SCAN_MAX`、`SCAN_DEPTH`、`SCAN_TICKS` 搬進 `git.js`；`SCAN` 與 `SCAN_MAX` 有 export，腳本內容一個字都沒改
- [x] SCAN 失敗或沒有 Space 資料夾時傳空字串，結果與改動前相同；往上找到的 Repo 仍然在 SCAN 跑完後才找
- [x] Repo 選單在上限時仍顯示「Limit reached (100 repos)」，數字來自 import 的 `SCAN_MAX`
- [x] `test/git.test.js` 新增 spec「要寫的測試情境」的 Candidate repos 各條
- [x] `main.js` 裡不再有任何「輸出會被解析的 git 指令」的參數或行內解析；留下的只有 spec「留在 `main.js`」列的項目
- [x] `RECIPE.md`：「Built from」加上 `git.js`；「Watch out」加上「`git.js` 不得 import Herdr runtime 或 `node:*`，import 它要寫 `./git.js`」；「Done when」不加測試項目
- [x] `CLAUDE.md`：更新檔案說明、Commands（加 `node --test`，改掉「沒有測試」的說法）、Architecture（`git.js` 的角色與限制）
- [x] 兩份 README 與 `preview.png` 沒有改動
- [x] 在 repo 根目錄執行 `node --test` 全部通過
- [x] `herdr-app check mods/git-graph` 通過
- [x] 搬移時發現的疑似問題沒有順手修（已知：接合路徑的 `top + rel || "/"`），列在 Answer 回報

## Answer

**做法**
- `git.js` 新增 `candidateRepos(scanStdout, base, above)`（回傳 `{ repos, capped, real }`）、export `SCAN`、`SCAN_MAX`；`SCAN_DEPTH`、`SCAN_TICKS` 私有，常數寫在檔案最上方。`#BASE`／`#LIMIT`／`./x/.git` 解析、接絕對路徑、加入 `above`、截到上限、去重排序整段原樣搬入。
- `main.js` 的 `scan` 只剩：有 base 才執行 SCAN、`code === 0` 才取 stdout（否則 `""`）、SCAN 之後才 `await this.repoAbove(...)`、呼叫 `candidateRepos()`、寫入 `this.repos`／`this.capped`／`this.realBase`。`SCAN_MAX` 改 import，Repo 選單的「Limit reached」照舊。
- `SCAN` 字串驗證：用 scratch 腳本從改動前的 `main.js`（e71aa23）取出原 `SCAN` 求值，與 `git.js` export 的 `SCAN` 比較，`===` 為 true（481 字元）。
- 文件：`RECIPE.md`「Built from」加 `git.js`、「Watch out」加 import 限制，「Done when」未動；`CLAUDE.md` 更新檔案說明、Commands、Architecture。兩份 README 與 `preview.png` 未動。

**TDD**：已載入 `mattpocock-skills:tdd`。先加 10 個 Candidate repos 測試；第一次失敗：`SyntaxError: The requested module '../mods/git-graph/git.js' does not provide an export named 'SCAN'`（紅，0 通過）。搬完後 `node --test`：45 通過、0 失敗（原 35 + 新 10）。突變測試由主 session 在整批合併後跑，本票跳過。

**驗證**
- `node --test`：45 pass / 0 fail。
- `herdr-app check mods/git-graph`：`check passed: mods/git-graph`。
- grep `main.js`：已無 SCAN 腳本、`SCAN_DEPTH`／`SCAN_TICKS`、`#BASE`／`#LIMIT`；`exec("git", ...)` 只剩 spec「留在 `main.js`」的 `rev-parse --show-toplevel`、`check-ignore`、`rev-parse --verify`、`symbolic-ref`、`rev-list --count` 與寫入指令，沒有不符的。

**疑似問題（未修）**
- `top + rel || "/"`：優先序是 `(top + rel) || "/"`，只在 `top` 為空且 `rel` 為空（real 是 `/`、找到 `./.git`）時才得到 `/`；`real` 為 `/` 時其他 `rel` 會變成 `/a` 這是對的，所以實際影響很小，但寫法看起來像要保護別的情況。
- 附帶：`real` 若是 `#BASE` 後的空字串（`#BASE` 這行後面沒東西），`real` 會變成 `""` 而不是 `base`；原行為相同，未動。

**只經測試與 check、尚未在 App 內看過**：Candidate repos 的實際掃描與 Repo 選單（含上限提示「Limit reached (100 repos)」）、SCAN 失敗或沒有 Space 資料夾時的行為、往上找到的 Repo 合併。SCAN 腳本本身沒有自動測試（照 spec 維持人工驗收）。

**給後續**：無後續票。整批合併後由主 session 跑突變測試、開疑似問題的 GitHub issue。
