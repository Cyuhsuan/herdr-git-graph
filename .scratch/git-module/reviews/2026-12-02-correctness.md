# 正確性審查：git module（`main..git-module`）

審查面向：`correctness`（只看這一軸）。範圍：`main...git-module`（head c26f693）。

## 結論先講

搬移本身**沒有發現行為差異**。我把舊版 `main.js`（`git show main:...`）裡 `load`／`select`／`openFile`／`scan` 的那幾段程式**照原文抽出**，和新版 `main.js` 的對應段落（同樣照原文抽出，再接上 `git.js`）放進同一個測試架，各自餵入兩萬組隨機輸入（含 git 失敗、exec 丟錯、沒有 HEAD、`this.changed` 為 undefined、SCAN 有 130 行、`#BASE` 後面是空的、各種垃圾字串）做差異比對。下列項目全部逐一相等：

- 寫入的狀態：`this.rows`（含 `find`、`col`、`segs`、`color`、`lanes`）、`this.index`、`this.more`、`this.changed`、`this.widest`、`this.detail`、`this.repos`、`this.capped`、`this.realBase`。
- 丟出的錯誤訊息。
- 每個 git 指令的參數陣列與呼叫順序（log／status；meta、name-status、numstat；`diff HEAD --numstat`；`openFile` 的三種 diff；`exec` 的 `cwd`／`on`／`timeout`）。
- `scan` 裡 SCAN 和 `repoAbove` 的先後順序。
- `SCAN` 字串 `===` 相同；`parseRefs`、`arrange` 的原始碼逐字相同；`diffRows` 只差在把 `3000`／`2000` 換成具名常數。

`main.js` 沒有殘留的重複定義（`US`、`RS`、`parseRefs`、`arrange`、`untab`、`diffRows`、`SCAN_*` 都已移除）。import 的 15 個名稱都有用到，沒有漏掉的。`herdr-app check`（在 scratch 複本上跑）通過，`node --test` 45 項全過。

只找到兩個測試方面的缺口，產品程式沒有問題。

## 問題

### 1. 〔中〕〔正確性〕「空出的欄位被重用」的 lane 測試是空測試，兩個要守的行為都沒守住
- 位置：test/git.test.js:175
- 觸發情境：把 `arrange` 的 `free()` 改成永遠 `lanes.length`（不再重用中間空出的欄位），或刪掉 `while (... === null) lanes.pop()`，45 項測試照樣全過（已在 scratch 做突變驗證）。
- 證據：
  - 測試裡的 `n` 拿到第 1 欄，是因為 `b` 那條 lane 在最右邊，被 pop 掉之後 `n` 接在尾端，並不是重用了中間的空欄位。註解寫「n takes the free column 1」，寫的是重用，但這份輸入分不出「重用」和「接在尾端」。
  - 「最右邊的空 lane 被收掉」這一半，我把 pop 拿掉後拿五萬組隨機歷史比對，`arrange` 的輸出完全相同。結尾的 null 只會被 `free()` 的 `indexOf(null)` 拿去用，效果和接在尾端一樣；`widest` 早就算過那個寬度，`segs` 也會跳過 null。所以 pop 是內部整理，從 interface 測不到，`tail[2].lanes === 1` 也不是在守它。
  - spec「lane 排列」寫的是「分支結束後空出的欄位被重用；最右邊的空 lane 被收掉」。
- 建議修法：重用改用中間空出來的欄位來測，例如 `m -> [a, b, c]`、`b -> []`、`n -> []`，`n.col` 應該是 1（不重用的話會是 3，已驗證）。「收掉」這一半在 interface 上看不到，建議從測試名稱和斷言裡拿掉，或回頭和 spec 確認這一條要不要寫測試。
- 信心：確定
- 處理：已修（本批 commit；測試：`arrange: a column freed in the middle is reused by the next new tip`，用 `m -> [a, b, c]`、`b`、`n`）。突變驗證：把 `free()` 改成永遠回傳 `lanes.length`，該測試轉紅（唯一失敗），還原後通過。「收掉」那半依主 session 決定不測，spec 已註明。

### 2. 〔輕微〕〔正確性〕幾條守門測試只檢查一部分：log／status 參數、`(1001)` subject
- 位置：test/git.test.js:76、test/git.test.js:85、test/git.test.js:97
- 觸發情境：
  - 把 `statusArgs` 的 `--untracked-files=all` 改成 `no`，或從 `logArgs` 拿掉 `--branches`，測試都會過。
  - 把 Uncommitted changes subject 裡的數字改成 `Math.min(changed.length, 1000)`，測試也會過。
  - 以上都做過突變驗證。
- 證據：
  - Commit info 的四組參數用 `deepEqual` 驗了整個陣列（test/git.test.js:268），log／status 卻只抽查幾個旗標。
  - spec「status 與 Uncommitted changes」要求「1001 個條目：subject 寫 `(1001)`，檔案列表只有 1000 個」，現有測試只驗了檔案上限（test/git.test.js:264），subject 只驗了 `(2)`。
  - 目前的實作是對的（差異比對已確認參數逐字相同），缺的只是之後改壞時會不會有測試擋下來。
- 建議修法：`logArgs(300)`、`statusArgs()` 改成對整個陣列做 `deepEqual`；再加一條 `history("", 1001 個條目, "a", 300).rows[0].subject === "Uncommitted changes (1001)"`。
- 信心：確定
- 處理：`(1001)` 那半已修（本批 commit；測試：`1001 status entries: the subject says (1001) and the file list has 1000`；突變驗證：subject 改成 `Math.min(changed.length, 1000)` 轉紅，還原後通過）。`logArgs`／`statusArgs` 已由主 session 改成整個陣列 `deepEqual`（突變測試時 `--untracked-files=all` 被拿掉仍全過，因此補上）。

## 時序差異的判斷（不列為缺陷）

實作者自述：`this.more` 現在改到 status 回來、`moved()` 檢查之後才寫入。我把舊、新兩版各跑一次，實際差別如下：

| 情境 | 舊版 | 新版 |
|---|---|---|
| status 的 `exec` 丟錯（例如遠端斷線） | `this.more` 已換成這次的結果，`this.rows` 還是上一次的，兩者對不上 | `this.more`、`this.rows` 都維持上一次的值，兩者一致 |
| status 等待期間 `moved()` 變成真 | `this.more` 已被寫入 | 沒有寫入 |
| 一般成功路徑 | 相同 | 相同 |

- 第一列：新版比較一致。舊版那樣會讓列表在錯誤狀態下多出或少掉「Load more」那一列（`count = rows.length + (more ? 1 : 0)`，main.js:915）。
- 第二列：切換 Space 時，`enter()`（main.js:118）本來就會把 `more` 重設，所以看不出差別。

另外還有一個副作用：截斷時讀 `this.limit` 的時間點，從「log 回來後」延後到「status 回來後」，可能被插進來的窗口變長了。載入途中按「Load more」（main.js:958）或 `reveal` 加倍 `limit`（main.js:520）時，這次結果會用新的 `limit` 截，可能短暫多一列、少了「Load more」那一列。不過：

- 這些改 `limit` 的路徑都會設 `this.again`，`load` 結束後馬上用新的 `limit` 重跑。
- `reveal` 在 `this.loading && this.again` 時直接返回（main.js:513），不會誤判成「Commit … is not in the loaded history」。
- 舊版在 log 等待期間就有同樣的窗口。

所以這只會造成一瞬間的畫面差異，不會留下錯誤狀態，也不會讓決策出錯。我判斷不需要修。

已知且決定不修的三項（numstat／name-status 沒檢查 code、`top + rel || "/"`、`#BASE` 後為空字串時 `real` 變成 `""`），差異比對確認行為和舊版一模一樣，搬移沒有讓它們變嚴重。

## 驗收清單核對（只看和正確性有關的項目）

- ✅ 票 01：`this.rows`／`more`／`changed`／`widest` 與改動前相同（差異比對）；沒有 HEAD、log 失敗、status 失敗三個分支都相同；`c.find` 在 `history()` 之後補（mods/git-graph/main.js:304），內容相同。
- ✅ 票 02：`this.detail` 相同；numstat 解析只剩一份（mods/git-graph/git.js:113）；1000 檔上限兩條路都有；`diffArgs` 三種情況相同；過期檢查的位置沒變（main.js:456、main.js:471）。
- ✅ 票 03：`this.repos`／`capped`／`realBase` 相同；SCAN 失敗、exec 丟錯、沒有 base 時都相同；`repoAbove` 仍在 SCAN 之後；`SCAN` 逐字相同。
- ⚠️ 測試對應 spec「要寫的測試情境」：「空出的欄位被重用」（問題 1）和「1001 個條目的 subject」（問題 2）沒有真的守住，其餘情境都有對應而且有效。

## 審查範圍

- base：`main`；head：`git-module`（c26f693）；改動 10 個檔案。程式部分看了 `mods/git-graph/main.js`、`mods/git-graph/git.js`、`test/git.test.js`。
- 刻意沒看：`.scratch/`、`CLAUDE.md`、`RECIPE.md`、`GLOSSARY.md` 的文件內容（屬於 spec／standards 面向）。也沒看 SCAN 腳本在 shell 裡的實際行為：字串和舊版逐字相同，spec 也寫明維持人工驗收。
- 差異比對與突變驗證都在 `/private/tmp/claude-501/s/875116280064/scratchpad/diff/` 進行，repo 沒有留下任何檔案。

## 結論

可以 merge。產品程式的搬移逐情況等價，沒有正確性缺陷。問題 1、2 只是測試守門不足，建議補上，但不影響這次改動的正確性。
