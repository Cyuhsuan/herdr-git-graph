# 02: Commit info 與 diff

**What to build:** 把選取一列之後的那條路搬進 `git.js`：Commit info 的三個指令參數與解析（meta、name-status、numstat）、Uncommitted changes 的檔案列表（XY 狀態碼解讀）、單一檔案 diff 的參數選擇，以及 `diffRows`。兩段相同的 numstat 解析合成一個。做完後 `main.js` 的 `select` 與 `openFile` 只剩：拿參數、執行、判斷失敗、呼叫 `commitInfo()`／`uncommittedInfo()`／`diffRows()`、過期檢查。畫面與行為不變。

規格見 `.scratch/git-module/spec.md` 的「interface」「行為與資料形狀」與「Testing Decisions」。用語照 `GLOSSARY.md`（Commit info、Uncommitted changes；不要用 detail 當新函式的名字）。

**Blocked by:** 01

**Status:** resolved

- [x] `git.js` export `commitInfo(hash, metaStdout, nameStatusStdout, numstatStdout)` 與 `uncommittedInfo(changed, numstatStdout)`；`select` 改用它們，`this.detail` 的形狀與內容與改動前相同
- [x] numstat 的解析在 `git.js` 裡只有一份
- [x] 每個 commit 最多 1000 個檔案的上限在 `git.js` 裡，兩條路都適用
- [x] `git.js` export 單一檔案 diff 的參數選擇（`diffArgs(hash, file, head)`）；`openFile` 改用它，三種情況選到的指令與改動前相同
- [x] `diffRows` 搬進 `git.js` 並 export，3000 行與 2000 字元的上限跟著搬
- [x] Commit info 的三個指令與 Uncommitted changes 的 numstat 指令，參數由 `git.js` 提供（不含 `READ`）
- [x] git 失敗時的行為不變：meta 失敗仍丟出 stderr；沒有 HEAD 時不跑 Uncommitted changes 的 numstat 並傳空字串；選取已換時晚到的結果仍被丟掉
- [x] `test/git.test.js` 新增 spec「要寫的測試情境」的 XY 解讀、1000 檔上限、numstat 與 name-status、meta、diff 參數、diff 列各條
- [x] 在 repo 根目錄執行 `node --test` 全部通過
- [x] `herdr-app check mods/git-graph` 通過
- [x] 搬移時發現的疑似問題沒有順手修（已知：numstat 與 name-status 沒檢查 git 是否失敗），列在 Answer 回報

## Answer

**做法**：`git.js` 新增 `metaArgs`、`filesArgs`、`numstatArgs`、`uncommittedNumstatArgs`（指令參數，不含 `READ`）、`commitInfo`、`uncommittedInfo`、`diffArgs(hash, file, head)`（`file` 是 `{ path, fresh }`）、`diffRows`。numstat 解析只有私有的 `numstat()` 一份，兩條路共用；`filesArgs`／`numstatArgs` 共用私有的 `treeArgs`。1000 檔、3000 行、2000 字元三個上限成為私有常數（`FILES_MAX`、`DIFF_LINES`、`DIFF_LINE_CHARS`）。`untab` 只有 `diffRows` 用，跟著搬成私有。`US` 收成私有。`main.js` 的 `select` 只剩拿參數、`git(...)`、檢查 `meta.code`、呼叫 `commitInfo()`／`uncommittedInfo()`、過期檢查；`openFile` 只剩 `diffArgs`、`exec`、過期檢查、`longest`／`gutter`。

**驗收（概況，不是逐項）**
- 全部項目已勾。驗證：`node --test` 35 通過／0 失敗（原 22 + 新增 13）；`herdr-app check mods/git-graph` 輸出 `check passed`。
- 有測試守住的：`commitInfo`／`uncommittedInfo` 的欄位、numstat 解析（含路徑帶 tab）、1000 檔上限、四組指令參數、`diffArgs` 的各種情況、`diffRows` 的行號與兩個上限。
- 只靠讀程式確認、測試碰不到的（都在 `main.js`）：`this.detail` 的形狀與改動前相同；git 失敗時的行為不變（meta 失敗丟 stderr、沒有 HEAD 時傳空字串、選取已換時晚到的結果被丟掉）。
- `grep` 確認 `main.js` 沒有 `untab`、`diffRows` 定義、`US`、`numstat` 解析殘留。

**紅燈**：新增測試後第一次執行失敗：`SyntaxError: The requested module '../mods/git-graph/git.js' does not provide an export named 'commitInfo'`。

**與票面不同**：無。Uncommitted changes 的 numstat 另開 `uncommittedNumstatArgs()`（spec 允許由實作決定）。沒有 HEAD 時 `main.js` 傳 `""`。

**突變測試**：由主 session 在整批 merge 後跑，本票跳過。

**疑似問題（沒有修）**：`numstat` 與 `name-status` 的 `code` 沒檢查，git 失敗時等於 stdout 為空，檔案列表變成 0 個檔案或 0／0（`meta` 失敗仍會丟錯）。Uncommitted changes 的 numstat 同樣沒檢查失敗。

**只經測試與 check、尚未在 App 內看過**：選取一般 commit、Uncommitted changes（有／無 HEAD）、切換檔案看 diff、binary 與超長行的實際畫面，以及 meta 失敗時的畫面、選取已換時晚到的結果被丟掉。這些需要在 Herdr App 對照 RECIPE「Done when」手動驗收。

**給後續票**：票 03 動 SCAN 與 Candidate repos 時，`git.js` 現有私有常數寫在檔案最上方，可沿用同一區。
