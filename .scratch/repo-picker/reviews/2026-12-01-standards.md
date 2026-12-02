# Standards 審查：repo-picker（票 01、02）

- 範圍：`main...feature/repo-picker`（merge-base 到 `ece5c24`），5 個 commit、9 個檔案
- 面向：只看 standards
- 規範來源：`CLAUDE.md`、`RECIPE.md`（含 Watch out）、`GLOSSARY.md`、個人層重複程式碼規則、matt `code-review` 的 Fowler smell 基準（每條都當判斷題）
- 問題數：嚴重 0、中 2、輕 4、判斷題 3

### 1. 〔中〕〔規範〕新加的 git 讀取沒有加 `READ` 前綴
- 位置：`mods/git-graph/main.js:281`（`load()` 處理手動選擇的分支）；`mods/git-graph/main.js:194`（`up()`，從原本的 `load()` 搬過來，原本就沒加）
- 觸發情境：`exec("git", ["rev-parse", "--show-toplevel"], …)` 呼叫時沒帶 `--no-optional-locks -c core.fsmonitor=false -c diff.autoRefreshIndex=false`。`rev-parse --show-toplevel` 目前不會碰 index，但規範要求「每一個讀取」都加前綴，而 `load()` 每次重新載入都會跑這行。
- 證據：CLAUDE.md Architecture「Every read is prefixed with `READ` … reads must never write under `.git`」；RECIPE.md Built from「Every read is prefixed with …」，同一節的 State 清單也列了 `git rev-parse --show-toplevel`。同一個函式裡的 `check-ignore`（第 197 行）就有加 `...READ`。
- 建議修法：兩處都改成 `exec("git", [...READ, "rev-parse", "--show-toplevel"], …)`。比較好的做法是讓手動選擇的分支直接呼叫 `this.up([this.manual], on)`，或抽一個共用的 `toplevel(cwd, on)` helper（見判斷題 7）。
- 信心：確定（確定違反規範；目前不會造成實際問題）
- 處理：已修（本批 commit；測試：`herdr-app check` 通過）：新增 `toplevel(cwd, on)`，帶 `READ`，`repoAbove()` 與手動選擇的分支共用

### 2. 〔中〕〔規範〕外觀改了，`preview.png` 沒在同一次改動裡更新
- 位置：`preview.png`（diff 裡沒有這個檔案）；header 改在 `mods/git-graph/main.js:832`、`:833`
- 觸發情境：header 裡原本的 repo 名稱換成了選單，又多了 "Set default" 按鈕，但 README 和 RECIPE 引用的截圖還是舊的 header。照現狀把整合分支 merge 進 `main`，文件就會和 UI 對不上。
- 證據：CLAUDE.md Maintaining「When behavior or look changes, update `RECIPE.md` and `preview.png` in the same change」；spec Further Notes 也把 `preview.png` 列進要同步的檔案。
- 建議修法：票 03（`ready-for-human`）已經在追這件事。整合分支進 `main` 之前要先完成它，不要讓 `main` 停在沒有截圖的狀態。
- 信心：確定
- 處理：未修，交票 03 人工處理（主 session 決定：進 `main` 前由票 03 重截 `preview.png`）

### 3. 〔輕〕〔規範〕RECIPE 還寫著「只執行一個程式 git」，但掃描改用了 `sh`
- 位置：`RECIPE.md:62`
- 觸發情境：掃描 Candidate repos 時呼叫 `exec("sh", ["-c", SCAN, …])`（`main.js:216`），實際上也會跑 `find`、`mktemp`、`head`。RECIPE 同一節底下已經新增了 "The scan" 這一條，可是開頭那句 "It runs one program, `git`, through `exec`" 沒有跟著改，前後矛盾。CLAUDE.md 第 29 行「All repo access goes through `exec("git", ...)`」和第 30 行的 Flow（沒有提到 scan、選單和 Default repo）也一樣過時了。spec 第 95 行允許用 `sh`，所以問題是文件沒同步，程式本身沒有錯。
- 證據：CLAUDE.md「`RECIPE.md` … is the source of truth」，以及 Maintaining 要求行為改變時同步更新 RECIPE。
- 建議修法：把 RECIPE 第 62 行改成類似 "It runs `git`, and `sh` for the Candidate repos scan, through `exec` with `{ cwd, on }` …"。CLAUDE.md 的 Architecture 也順手補上 scan 和選擇順序（manual > Default repo > 自動判斷）。
- 信心：確定
- 處理：已修（本批 commit；測試：文件，無）：RECIPE Built from 開頭改為 `git` 加掃描用的 POSIX `sh`；CLAUDE.md 的 exec 說明補上掃描這個例外

### 4. 〔輕〕〔規範〕`main.js` 開頭的檔案說明沒更新
- 位置：`mods/git-graph/main.js:9-10`
- 觸發情境：註解還寫著 "Without a folder it shows the repo of its own space's terminals"，但現在的選擇順序是 `props.folder` > 手動選擇 > Default repo > 終端機或 space 資料夾。
- 證據：RECIPE How it behaves 的 "Which repo" 一條（diff 已更新）和註解內容不一致。CLAUDE.md 把 RECIPE 定為唯一依據。
- 建議修法：改成 "Without a folder it shows the repo picked from its menu, else the space's Default repo, else the repo of its own space's terminals."
- 信心：確定
- 處理：已修（本批 commit；測試：`herdr-app check` 通過）：`main.js` 開頭註解改為選單、Default repo、終端機的順序

### 5. 〔輕〕〔規範〕merge commit 的標題沒有 conventional 前綴
- 位置：`17106c0 Merge ticket 01: repo picker`、`ece5c24 Merge ticket 02: default repo`
- 觸發情境：整合分支進 `main` 時如果保留這兩個 merge commit，歷史裡就會有不符合格式的標題。
- 證據：CLAUDE.md「Commit messages are fully in English with a conventional prefix」。
- 建議修法：進 `main` 時 squash 或 rebase 成線性歷史，就不會留下 merge commit；如果要保留，標題改成 `chore: merge ticket 01 repo picker` 這類格式。
- 信心：可能（規範沒有明講 merge commit 是否也要遵守）
- 處理：未修（主 session 決定：進 `main` 時本機 squash，merge commit 不會留下）

### 6. 〔輕〕〔規範〕用了詞彙表要避開的 "project"
- 位置：`mods/git-graph/main.js:201`（`up()` 的註解）、`RECIPE.md`「Which repo」一條（diff 改寫了這一行，但保留了原本的用詞）
- 觸發情境："a project kept in a bigger repo's ignored folder"。GLOSSARY 把 "project" 列在 **Space** 和 **Repo** 兩個詞的 _Avoid_ 底下。這段文字原本就有，這次只是搬過來或改寫時沿用。
- 證據：`GLOSSARY.md`：Space「_Avoid_: Workspace, project」，Repo「_Avoid_: Project, folder」。
- 建議修法：改成 "a folder kept in a bigger repo's ignored folder" 或 "a repo kept in …"。
- 信心：可能
- 處理：已修（本批 commit；測試：文件與註解，無）：`main.js` 註解與 RECIPE 的 "project" 都改成 "repo"

### 7. 〔判斷題〕〔規範〕Duplicated Code：「找 repo 根目錄」寫了兩份
- 位置：`mods/git-graph/main.js:281` 與 `:194`
- 觸發情境：手動選擇的分支自己跑一次 `rev-parse --show-toplevel`，`up()` 開頭做的也是同一件事，只差在 `up()` 多做一次 check-ignore。兩份都漏了 `READ`（見問題 1），就是重複程式碼一起出錯的例子。
- 證據：smell 基準 "Duplicated Code"。不到 20 行，所以不算個人層規則的「中」。
- 建議修法：抽成 `toplevel(cwd, on)`，回傳根目錄或 `null`，讓 `up()` 和手動選擇的分支共用。
- 信心：可能
- 處理：已修（本批 commit；測試：`herdr-app check` 通過）：抽成 `toplevel()`，`repoAbove()` 與手動選擇共用

### 8. 〔判斷題〕〔規範〕Data Clumps 加 Duplicated Code：`where`／`whereKey`／`scanKey` 總是一起設定
- 位置：`mods/git-graph/main.js:146`（init）、`:842`（Refresh），`:791-793`（render）也有部分重複
- 觸發情境：`this.where = this.locate(); this.whereKey = this.keyOf(this.where); this.scanKey = this.scanKeyOf(this.where);` 這串在 init 和 Refresh 各寫一次，render 裡又分開比較兩個 key。以後要加第三種 key，就得同時改三個地方。
- 證據：smell 基準 "Data Clumps"、"Duplicated Code"。
- 建議修法：抽成 `relocate()`，一次設好三個欄位，init 和 Refresh 都呼叫它。render 可以先算出新的 where，再交給同一個 helper 比較。
- 信心：可能
- 處理：已修（本批 commit；測試：`herdr-app check` 通過）：新增 `relocate()` 一次設好 `where`／`whereKey`／`scanKey` 並回傳 `{ load, scan }`；init、render 都用它，Refresh 與 `r` 共用 `refresh()`

### 9. 〔判斷題〕〔規範〕Mysterious Name：幾個新名稱看不出用途，命名風格也不一致
- 位置：
  - `main.js:192` `up()`：其實是「往上找到第一個沒被忽略的 repo 根目錄」，建議改成 `repoAbove()` 或 `lookUp()`
  - `main.js:807` `said`：header 上要顯示的訊息，建議改成 `status` 或 `headerNote`
  - `main.js:248/286/289` `this.lost`、`main.js:287` `want`：失效的 Default repo 路徑和想用的 Default repo，建議改成 `missingDefault`、`wantedDefault`
  - `main.js:144` `this.list`：repo 選單彈出層的 focus handle，但這個檔案裡 "list" 通常指 commit 清單（`listHeight`、`gg-repo-list`），建議改成 `menuFocus`；`this.trigger` 改成 `menuTrigger`
  - `main.js:230` `this.base`（掃描回傳的真實路徑）和 `where.base`（space 資料夾的原始路徑）同名，意思卻不同，`label()`（`:256`）裡兩個混著用。建議把前者改成 `realBase`
  - `main.js:207/233` `again_scan` 是 snake_case，但同一個類別裡的其他名稱都是 camelCase（`scanEnd`、`upRoot`、`whereKey`），既有的是 `again`。建議改成 `rescan` 或 `againScan`
- 證據：smell 基準 "Mysterious Name"。repo 沒有明文規定命名方式，所以列為判斷題。
- 建議修法：照上面的建議改名，不影響行為。
- 信心：可能
- 處理：已修（本批 commit；測試：`herdr-app check` 通過）：`up`→`repoAbove`、`lost`→`missingDefault`、`want`→`wantedDefault`、render 裡的 `said`→`status`、`list`→`menuFocus`、`trigger`→`menuTrigger`、`this.base`→`realBase`、`again_scan`→`scanAgain`

## 刻意略過的 smell

- Divergent Change／Shotgun Surgery（全部邏輯都改在 `main.js`）：CLAUDE.md 明文規定「`main.js` (one `View` class, all logic)」，repo 規範允許這種寫法，所以不回報。
- 用 `sh` 而不是 `exec("git")` 掃描：spec 第 95 行明文允許，所以不算違反架構，只回報文件沒同步（問題 3）。
- Feature Envy、Primitive Obsession、Repeated Switches、Speculative Generality（`found.length > SCAN_MAX` 是判斷「已達上限」需要的，不算多餘）、Message Chains、Middle Man、Refused Bequest：沒有發現。
- 個人層規則「超過 20 行的重複程式碼」：沒有發現。
- 有逐項確認、沒有違反的規範：import 只來自 Herdr 的 runtime 模組；顏色都從 `theme()` 取；`init` 在 `checking()` 之前只建立 focus handle，沒有跑 git；寫入動作沒有增加；`r` 和檔案監看不會觸發掃描（Watch out）；README 兩種語言已同步；`gpui-kit.d.ts`／`jsconfig.json` 沒有被 commit。

## 審查範圍

- base：`main` 與 `feature/repo-picker` 的 merge-base；head：`ece5c24`；改動 9 個檔案（`main.js` +179/−26，其餘是文件與 `.scratch`）
- 刻意沒看的部分：正確性和 spec 符合度（另有其他報告負責）；`.scratch` 裡票檔與 spec 本身的寫法

## 結論

修完再 merge：兩個「中」裡，`READ` 前綴改起來很小；`preview.png` 由票 03 追蹤，要在進 `main` 前完成。「輕」和判斷題可以在同一輪一起處理，或者略過。
