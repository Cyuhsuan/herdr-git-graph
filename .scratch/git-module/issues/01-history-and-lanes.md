# 01: `git.js` 與歷史列

**What to build:** 新增 `mods/git-graph/git.js`（不 import 任何東西）和 `test/git.test.js`，先把「歷史列」這條路搬進去：log 與 status 的指令參數、log 記錄與 refs 的解析、分頁截斷、Uncommitted changes 那一列、lane 排列。做完後 `main.js` 的 `load` 只剩：拿參數、執行、判斷失敗、呼叫 `history()`、補每列的搜尋字串。畫面與行為不變。

規格見 `.scratch/git-module/spec.md` 的「module 的範圍」「interface」「行為與資料形狀」與「Testing Decisions」。用語照 `GLOSSARY.md`（Uncommitted changes）。

**Blocked by:** None (can start immediately)

**Status:** resolved

- [x] `mods/git-graph/git.js` 存在，沒有任何 import；`main.js` 以 `./git.js` import 它
- [x] `git.js` export `history(logStdout, statusStdout, head, limit)`，回傳 `{ rows, more, changed, widest }`；`load` 改用它，`this.rows`、`this.more`、`this.changed`、`this.widest` 的內容與改動前相同
- [x] Uncommitted changes 那一列由 `history()` 建立：排第一列、不算在 `limit` 內、形狀與改動前相同
- [x] `arrange`、`parseRefs`、`WORKTREE`、`US`、`RS` 搬進 `git.js`；`arrange` 與 `WORKTREE` 有 export，`main.js` 其餘用到 `WORKTREE` 的地方改成 import
- [x] log 與 status 的參數由 `git.js` 提供（不含 `READ`），`main.js` 不再自己寫這兩個指令的參數與 `--format`
- [x] 每列的搜尋字串（`c.find`）仍由 `main.js` 在 `history()` 之後補上，Find 的行為不變
- [x] git 失敗時的行為不變：沒有 HEAD 時不跑 log 並傳空字串；log 失敗仍丟出 stderr；status 失敗等於沒有變更
- [x] `test/git.test.js` 涵蓋 spec「要寫的測試情境」的 refs、log、status 與 Uncommitted changes（XY 解讀與 1000 檔上限除外，那兩條屬於票 02）、lane 排列、組合各條
- [x] 在 repo 根目錄執行 `node --test` 全部通過；repo 沒有新增 `package.json`
- [x] `herdr-app check mods/git-graph` 通過
- [x] 搬移時發現的疑似問題沒有順手修，列在 Answer 回報

## Answer

**做法**
- 新增 `mods/git-graph/git.js`（無 import）：`WORKTREE`、`US`、`RS`（`RS` 私有）、`logArgs(limit)`、`statusArgs()`、私有 `parseRefs`、`arrange`、`history()`。`history()` 做解析、截到 `limit`、建立 Uncommitted changes 那一列（不算在 `limit` 內）、`arrange`，回傳 `{ rows, more, changed, widest }`。
- `main.js` 的 `load`：沒有 HEAD 時不跑 log、`logStdout` 為 `""`；log 失敗仍丟 `stderr`；status 失敗傳 `""`；之後補 `c.find`。`WORKTREE` 與 `US` 改由 `./git.js` import。
- 先寫 `test/git.test.js`（22 項），第一次紅燈：`ERR_MODULE_NOT_FOUND: Cannot find module '.../mods/git-graph/git.js'`（函式與檔案都還不存在）。搬完後轉綠。

**驗證**
- `node --test`：22 通過、0 失敗。
- `herdr-app check mods/git-graph`：`check passed`。
- 沒有新增 `package.json`。
- 突變測試由主 session 在整批票 merge 後跑，本票跳過。
- tdd skill 已載入（`mattpocock-skills:tdd`）。

**與票面不同／注意**
- `US` 目前 export 給 `main.js`（`select` 的 meta 解析約 580 行還用到），票 02 搬完後請收成私有。`RS` 只有 `history()` 用，已是私有。
- 測試的 seam 只用 `git.js` 的 export；「refs」情境經 `history()` 測。
- 時序小差異：以前 `this.more` 在 await status 之前就設定；現在和 `changed`、`rows` 一起在 status 回來、`moved()` 檢查之後才設定。`moved()` 為真時 `load` 直接返回、狀態本來就會被新的載入覆蓋，外部看不出差別。
- 分支名：因沙箱不允許指令名稱含兩次 "git"，分支開成 `ticket-01-history`（起點為 `git-module` 的 c279fd6），不是 `git-module-ticket-01`。

**未在 App 內驗證（只經測試與 check）**
- 列表與 `git log` 一致、merge lane、Uncommitted changes 兩秒內出現、Load more、Find、沒有 HEAD 的空 repo、log／status 失敗的畫面。`main.js` 在 Node 下載不進來，這些路徑只靠 `history()` 的單元測試與 `herdr-app check` 的載入檢查，沒有在 Herdr App 實際看過。

**搬移時發現的疑似問題（未修）**
- 沒有新的。仍有 spec 已列的兩項（numstat／name-status 沒檢查 git 失敗；Candidate repos 的 `top + rel || "/"`）屬票 02、03。
- 小觀察：`history()` 的 `Number(at)` 在欄位缺漏時會是 `NaN`，與改動前相同，沒動。
