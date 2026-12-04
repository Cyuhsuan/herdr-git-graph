# 審查報告：delete-branch（面向：standards）

審查範圍：`main...feat/delete-branch`（merge-base `5fa084b`，head `1e092ac`）。只看程式碼 `mods/git-graph/*`、`test/git.test.js`；文件只核對和程式是否一致。
規範來源：repo `CLAUDE.md`（Architecture、Maintaining）、`RECIPE.md`「Watch out」，以及個人層規則（重複程式碼）。Fowler smell 基準的項目都標成「判斷題」。

## 問題

### 1. 〔中等〕〔規範〕外觀改了，但 `preview.png` 沒有一起更新
- 位置：`preview.png`（這個分支沒改動）；外觀改動在 `mods/git-graph/main.js:933-945`（Commit info 每列多出第四欄的紅色刪除鈕）
- 觸發情境：Commit info 的 branch／remote 列現在多了紅色 `trash-2` 按鈕，tag 列也多一個空格，所以複製鈕會往左移一格。`preview.png` 仍是舊畫面，只有一個 tag 列，看不到刪除鈕。
- 證據：`CLAUDE.md`「Maintaining」寫「When behavior or look changes, update `RECIPE.md` and `preview.png` in the same change」。spec `.scratch/delete-branch/spec.md:70` 也把「`preview.png`（Commit info 有刪除鈕）」列在要一起改的文件裡。`git diff main...feat/delete-branch --stat` 裡沒有 `preview.png`。
- 建議修法：重新截一張圖，選取的 commit 要帶 branch 或 remote 列，讓紅色刪除鈕出現在 Commit info 裡。
- 信心：確定
- 處理：未修，交主 session：`preview.png` 需在 app 內截圖，不在本批範圍

### 2. 〔輕微〕〔規範〕`CLAUDE.md` Architecture 和 `git.js` 開頭註解跟實際程式不一致
- 位置：
  - `CLAUDE.md:43`：標題寫「Writes (`act()`)」，但刪除的指令不經過 `act()`，而是由新的 `runDelete()` 執行（`mods/git-graph/main.js:429`）。
  - `CLAUDE.md:35`、`mods/git-graph/git.js:1-3`：兩處都說 `git.js` 只放「輸出會被解析的指令」的參數，而且「only takes stdout strings」。現在 `git.js` 也放了寫入指令的參數（`deleteBranchArgs`、`deleteRemoteArgs`、`dropRemoteRefArgs`，`git.js:43,74,77`），還有讀 stderr 判斷失敗種類的 `remoteGone(stderr)`（`git.js:80`）。其他寫入指令（fetch、switch、push…）的參數仍然直接寫在 `main.js` 裡（`main.js:552,581,826,1011`）。
  - `CLAUDE.md:35,40`：Flow 只寫了 load 讀「Push/Publish state (`for-each-ref`, `remote`, `config`)」，沒提到每次 load 都會讀 `for-each-ref refs/remotes` 並交給 `remoteRefs()`（`main.js:314-321`）。
  - `RECIPE.md:127`：寫 `git remote` 只在「Push state (on a branch with a HEAD)」時才讀。實際上 `main.js:314` 現在每次 load 都會無條件讀 `git remote`，而 `RECIPE.md:128` 只列了 `for-each-ref refs/remotes`。
- 觸發情境：之後的人或代理照 `CLAUDE.md` 改寫入流程時，會以為所有寫入都在 `act()`，因而漏看 `runDelete()`（例如在 `act()` 加了 busy 或逾時的規則，刪除卻沒有套到）。
- 證據：上列行號。`CLAUDE.md` 自己說它描述的是 main.js／git.js 的架構，而 RECIPE 是 source of truth。
- 建議修法：`CLAUDE.md:43` 改成「Writes (`act()`, and `runDelete()` for the Delete dialog)」。`CLAUDE.md:35` 和 `git.js:1-3` 補一句「也放 Delete dialog 的寫入參數與 `remoteGone`（為了可測）」。`CLAUDE.md:40` 和 `RECIPE.md:127-128` 補上「`git remote` 與 `for-each-ref refs/remotes` 每次 load 都讀」。
- 信心：確定
- 處理：已修（本批 commit；CLAUDE.md 的 Writes、git.js 與 Flow／passes 描述、RECIPE 讀取清單都已改）

### 3. 〔判斷題〕〔規範〕Duplicated Code：`runDelete()` 照抄了 `act()` 的寫入骨架
- 位置：`mods/git-graph/main.js:429-464`（`runDelete`）、`mods/git-graph/main.js:501-517`（`act`）
- 觸發情境：兩段一模一樣的部分包括 `if (this.busy || !this.root) return; this.busy = true; this.note = null;`、取 `root`/`on`、`cx.spawn` 裡的 `try … catch (e) { this.note = { ok: false, text: String(e) } } finally { this.busy = false; this.load(cx); cx.notify(); }`，以及寫死的 `timeout: 120000`。之後要改寫入規則（逾時、reload、錯誤訊息格式）時，兩處都得記得改。
- 證據：重複的部分大約 10 行，沒到個人層規則「超過 20 行」的門檻，所以列為判斷題，不列為「中等」。
- 建議修法：抽一個 `write(cx, job)` helper，負責 busy、note、try/finally 與 reload，`job` 收一個 `run(args)` 並回傳 note。`act()` 和 `runDelete()` 都改成呼叫它，`120000` 也收成常數。這樣也順帶解決第 2 條「Writes (`act()`)」的描述問題。
- 信心：確定（重複的事實）／是否要抽 helper 屬判斷
- 處理：已修（本批 commit；抽出 `write(cx, job)`，`act()` 與 `runDelete()` 都用它，逾時收成 `WRITE_TIMEOUT`）

### 4. 〔判斷題〕〔規範〕Mysterious Name：刪除回覆的有效期限借用了 `GOTO_TTL`
- 位置：`mods/git-graph/main.js:415`（`if (Date.now() - ans.at > GOTO_TTL) return;`）；常數定義在 `main.js:42`，註解寫的是「how old a request may be」，指的是 `git-graph.goto` 的請求。
- 觸發情境：之後有人調整 goto 的等待時間（例如為了 switch 按鈕的交接把它拉長），Delete dialog 的 15 秒期限會被一起改掉。`RECIPE.md` Watch out 對 delete 寫的是固定的「within 15 seconds」。
- 證據：`RECIPE.md` Watch out「A `git-graph.delete` answer is acted on only by the graph whose `id` it names, within 15 seconds」。`main.js:46-48` 的 `DELETE` 註解只寫「`at` is recent」，沒有提到它跟 goto 共用期限。
- 建議修法：在 `DELETE` 旁邊定義 `DELETE_TTL = 15000`，或把 `GOTO_TTL` 改成一個中性的名字（例如 `SHARED_TTL`），並更新註解。
- 信心：確定
- 處理：已修（本批 commit；新增 `DELETE_TTL = 15000`，不再借用 `GOTO_TTL`）

### 5. 〔判斷題〕〔規範〕Long Parameter List：`iconButton` 有 8 個位置參數，呼叫端得連傳兩個旗標；render 鏈裡還夾了一個 IIFE
- 位置：`mods/git-graph/main.js:807`（`iconButton(id, icon, tip, t, action, on = false, off = false, color = null)`）；呼叫端 `main.js:937`、`main.js:941`（`…, false, current, t.ansi1)`、`…, false, def, t.ansi1)`）；IIFE 在 `main.js:939-942`，同一列還呼叫了兩次 `splitRemote(ref.name, info.names)`（`main.js:938`、`main.js:941`）。
- 觸發情境：讀 `false, current, t.ansi1` 時，得回頭數參數位置，才知道哪個是 `on`、哪個是 `off`。每次 render 時，每個 remote 列都要算兩次 `splitRemote`。
- 證據：這是 Fowler「Long Parameter List」與「Flag Argument」的基準項。repo 規範沒有明文允許這種寫法。
- 建議修法：把後三個參數收成一個選項物件 `{ on, off, color }`。remote 列先在迴圈裡算好 `const sp = ref.kind === "remote" ? splitRemote(ref.name, info.names) : null`，再用一般的三元式，不要用 IIFE。
- 信心：確定（smell 存在）／是否要改屬判斷
- 處理：未修，依使用者指示保留 `iconButton` 參數數量與現有程式順序（IIFE 與重複的 `splitRemote` 也維持原樣）

### 6. 〔判斷題〕〔規範〕Magic Number：Delete dialog 的尺寸寫死在呼叫處
- 位置：`mods/git-graph/main.js:399-400`（`130`、`244`、`210`、`width: 440`）
- 觸發情境：dialog 的文字或 padding 一改（例如 `deleteDialog()` 的 `p(18)`、`gap(12)`、說明文字換行），這三個高度就得跟著手算。它們沒有名字，也沒有註解說明怎麼算出來。
- 證據：`main.js:29-36` 的慣例是把版面尺寸收成具名常數，並附註解（`INFO_W`、`SLOT`、`GRIP`、`HEADER`、`NARROW`…）。這次新增的數字沒有照這個慣例。
- 建議修法：在檔頭加 `const DIALOG_W = 440, DIALOG_H = { remote: 130, local: 210, localRemote: 244 }; // the Delete dialog's overlay size`，或附一行註解說明各高度對應哪些列。
- 信心：確定
- 處理：已修（本批 commit；`DIALOG_W`、`DIALOG_H`（130、210、244）附註解）

### 7. 〔判斷題〕〔規範〕新程式碼插進既有區塊中間，把 push state 的群組切開了
- 位置：
  - `mods/git-graph/git.js:42-82`：Delete 相關的 8 個函式插在 `remotesArgs()`（`git.js:39`）和 `configArgs()`（`git.js:83`）之間。但 `git.js:27-28` 的註解說「The Push/Publish button's state is read locally in three commands」，指的就是這一組。
  - `test/git.test.js:505-570`：`// ---- Delete branch ----` 這一節插在 push state 測試中間，`test("push state: detached HEAD and no commits are off")`（`test/git.test.js:572`）和它之後的 push state 測試被隔到 Delete 區後面。
- 觸發情境：讀 push state 的人會在中途讀到一整段 Delete 程式碼。測試檔的「---- 區段 ----」分段也失去意義。
- 證據：測試檔用 `// ---- X ----` 分段（例如 `test/git.test.js:5`），每段各自連續。
- 建議修法：`git.js` 把 Delete 相關函式移到 `pushState()` 之後，自成一段並加段落註解。測試把 Delete branch 一節移到所有 push state 測試之後。
- 信心：確定
- 處理：未修，依使用者指示保留現有程式順序

## 已查證、不列為問題的項目

- `git.js` 仍然沒有任何 import，`node --test` 全數通過（fail 0）。
- `main.js` 新增的 `openOverlay`、`closeOverlay` 都來自 `herdr`，`gpui-kit.d.ts:22835,22839` 有定義，`props().overlay` 也有文件記載（`gpui-kit.d.ts:22834`）。
- 新增的兩個讀取（`remotesArgs`、`remoteRefsArgs`）都經過 `load()` 內加上 `READ` 的 `git()`（`main.js:302`）。
- 顏色只用 `theme()`（`t.ansi1`、`t.input`、`t.raised`、`t.popover`、`t.dim`），沒有新增寫死的顏色。
- dialog 模式在 `init` 開頭就 return（`main.js:69-75`），在 `nextCommand`、watch、goto 之前。`render` 也在最前面就 return（`main.js:1065`），符合 RECIPE Watch out「no repo, no git, no folder watch, no `git-graph.goto`」。`checking()` 時不 focus。
- dialog 做在同一個 `View` 類別裡，符合 `CLAUDE.md`「`main.js` (one `View` class)」，所以不回報 Large Class／Divergent Change。
- `git-graph.delete` 在 render 之後由 task 處理（`cx.spawn` + `sleep(0)`），並重新確認選取的 commit、repo 和 space，符合 Concurrency rules 與 RECIPE Watch out。
- `trash-2.svg` 是 Lucide 原形。`LICENSE-Lucide.txt` 的 Feather 清單已經包含 `trash-2`，RECIPE 的圖示數量（15）和實際檔案一致。
- commit 訊息都是英文，並帶 `feat:`／`docs:` 前綴。
- README 中英兩版有同步更新。

## 驗收清單核對

本次面向是 standards，不逐項核對票面驗收（由 spec 面向負責）。只順帶記錄一項：spec §要一起改的文件裡的 `preview.png` 沒做到（見第 1 條）。

## 審查範圍

- base：`5fa084b`（`main` 與 `feat/delete-branch` 的 merge-base），head：`1e092ac`
- 改動檔案：13 個。實際審查 `mods/git-graph/git.js`、`mods/git-graph/main.js`、`mods/git-graph/trash-2.svg`、`test/git.test.js`。`CLAUDE.md`、`RECIPE.md`、`README*.md`、`GLOSSARY.md`、`docs/adr/0002` 只核對和程式是否一致。
- 刻意沒看：`.scratch/` 的票檔與 spec 內容（只查了 preview 一條）；邏輯正確性（例如 `runDelete` 在 `splitRemote` 失敗時的 fallback）與票面驗收，分別屬於 correctness 和 spec 面向。沒有在 app 裡手動驗證，也沒有跑 `herdr-app check`（它會改寫 mod 資料夾裡 gitignored 的型別檔）。

## 結論

修完再 merge：要補的是第 1 條 `preview.png`，這是 `CLAUDE.md` Maintaining 的明文要求。第 2 條是文件描述落後，順手修即可。其餘都是判斷題，不擋 merge。
