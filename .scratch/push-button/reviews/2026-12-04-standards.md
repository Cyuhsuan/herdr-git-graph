# 審查報告：standards（feat/push-button 對 main）

面向只看「規範」：CLAUDE.md（Architecture、Maintaining、Commands）、RECIPE.md（Built from、Watch out）、GLOSSARY.md，加上 code-review 的 Fowler smell 基準（每條都是判斷題，repo 規範優先）。

## 問題

### 1. 〔中〕〔規範〕畫面改了，preview.png 沒有一起更新
- 位置：preview.png（不在這次 diff 裡）；規範 CLAUDE.md:51
- 觸發情境：header 拿掉「Git Graph」標題，又在 Fetch 和 Refresh 之間加了 Push／Publish 按鈕，外觀已經變了。但 `git diff main...feat/push-button --stat` 沒有 preview.png，這個檔案最後一次修改是 2a52f6b。README 和 RECIPE 開頭的預覽圖仍是舊 header（有標題、沒有 Push）。
- 證據：CLAUDE.md:51「When behavior or look changes, update `RECIPE.md` and `preview.png` in the same change」。spec 的「要一起改的文件」也列了 `preview.png`。票 01 的 Answer 把它寫成「留給主 session／02」，票 02 的 Answer 卻寫「未完成：無」，結果兩張票都沒有更新。
- 建議修法：在 app 裡用寬版截一張新的 preview.png，跟這批改動一起 commit，squash 前補上即可。這要有 GUI，只能由主 session 或使用者來做。
- 信心：確定
- 處理：未修，preview.png 由使用者在 app 內截圖，交主 session／使用者

### 2. 〔輕〕〔規範〕Publish 的 remote 來自 config，直接放進 argv，沒有用 `--` 隔開
- 位置：mods/git-graph/main.js:685
- 觸發情境：`branch.<b>.pushRemote` 或 `remote.pushDefault` 的值是自由字串。值如果以 `-` 開頭（例如有人設成 `--force`），按 Publish 就會執行 `git push -u --force <branch>`，被當成 `<repository>` 的變成 branch 名稱。實際上多半會因為找不到這個 repository 而失敗，造成損害的機會很低。但 CLAUDE.md 寫的「never with `--force`… or a `+` refspec」這時只靠「設定值不會長這樣」來保證，程式碼本身沒有擋。
- 證據：`["push", "-u", p.remote, this.branch]`。RECIPE.md 的 Writes 對使用者提供的名稱已有先例：`git branch -- <name> <hash>`、`git tag -- <name> <hash>`。我在 scratchpad 實測 `git push -u -- origin feat` 可以正常推送並設定 upstream。
- 建議修法：改成 `["push", "-u", "--", p.remote, this.branch]`，RECIPE.md、CLAUDE.md 的 Writes 也同步寫成 `git push -u -- <remote> <branch>`。
- 信心：可能（機制確定，實際被觸發的機會很低）
- 處理：已修（本批 commit；測試：同 correctness 1；remote 前加 `--`，RECIPE、CLAUDE.md 的 Writes 同步）

### 3. 〔輕〕〔規範〕CLAUDE.md 的 Architecture 沒有提到新的 push 狀態讀取
- 位置：CLAUDE.md:35、CLAUDE.md:40
- 觸發情境：第 35 行逐項列出 `main.js` 什麼時候傳 `""` 給 git.js：「when `git log` did not run, or `git status` or the SCAN failed」。現在 `load()` 讀 `for-each-ref`、`remote`、`config` 時，指令失敗也傳 `""`（main.js:297-302 一帶），這份清單不再完整。第 40 行的 Flow 也沒提到 `load()` 會讀 push 狀態並呼叫 `pushState()`。之後的代理照 CLAUDE.md 理解失敗處理時會漏掉這一段。
- 證據：main.js 的 `const out = (r) => (r.code === 0 ? r.stdout : "")`；CLAUDE.md 的 Writes 那條有更新，Architecture 的其他兩處沒有。
- 建議修法：第 35 行補上「or one of the push-state reads (`for-each-ref`, `remote`, `config`) failed」；第 40 行 Flow 在 `git status` 後面加一句，說明它也讀 push state 並交給 `pushState()`。
- 信心：確定
- 處理：已修（本批 commit；CLAUDE.md 的 Architecture 第 35 行與 Flow 補上 push 狀態讀取）

### 4. 〔判斷題〕〔規範〕可能有 Duplicated Code：寬版 Push 鈕整段抄了 `button()`／`iconButton()` 的樣式鏈
- 位置：mods/git-graph/main.js:689-693（`pushButton` 的寬版分支）
- 觸發情境：寬版的 Push 鈕重寫了 `button()`（main.js:648）的 `h(26).px(10)…border_1().border_color(t.border).text_size(12).text_color(t.muted)` 和 `on_mouse_down` 阻擋，也重寫了 `iconButton()`（main.js:670）的 `when(off, opacity(0.4)).when(!off, cursor_pointer().hover().on_click())`。以後要調整按鈕外觀或變灰規則，得改三個地方。重複的部分不到 20 行，不算個人層規則的「中」，只列為 smell。
- 證據：見上面兩段；RECIPE.md 第 1 點寫明所有按鈕都是「26px high, bordered, 12px muted text」，三處應該一起改。
- 建議修法：讓 `button()` 接受選填的 `icon` 和 `off`（例如 `button(id, label, t, action, { icon, off })`），`pushButton` 的寬版改呼叫它。
- 信心：可能
- 處理：未修，判斷題，交主 session 決定

### 5. 〔判斷題〕〔規範〕可能有 Repeated Switches／Data Clumps：`pushButton` 對 `p.kind` 分支三次，每次都拼 `this.branch` 加 upstream 或 remote
- 位置：mods/git-graph/main.js:683、685-686
- 觸發情境：tooltip、寫入參數、成功訊息各自寫一次 `p.kind === "push" ? … : …`，而且每次都把 `this.branch` 和 `p.upstream`／`p.remote` 組在一起。只要改一種狀態的文案或參數，就要同時改這三個三元運算。
- 證據：`const tip = … p.kind === "push" ? \`Push ${this.branch} to ${p.upstream}\` : p.kind === "publish" ? …`，`const press = … p.kind === "push" ? ["push"] : ["push", "-u", p.remote, this.branch] … p.kind === "push" ? \`Pushed … \` : \`Published …\``。
- 建議修法：在 `pushButton` 開頭依 `p.kind` 算一次 `{ verb, target, args }`（例如 push 是 `{ verb: "Push", target: p.upstream, args: ["push"] }`），tooltip 和訊息都從這個物件組出來。repo 的寫法偏好短小，所以這條只是建議。
- 信心：可能
- 處理：未修，判斷題，交主 session 決定

## 查過、沒有問題的規範

- `git.js` 仍然什麼都不 import；新增的 `upstreamArgs`、`remotesArgs`、`configArgs`、`pushState` 只吃字串、回傳資料，符合「參數與解析放 git.js、執行與狀態放 main.js」。
- 三個新讀取都經過 `load()` 裡的 `git = (args) => exec("git", [...READ, ...args], …)`，都有加 `READ`。`for-each-ref`、`remote`、`config --get-regexp` 都不會寫進 `.git`。
- 寫入只多了 `push`、`push -u <remote> <branch>`，都經過 `act()`、逾時 120 秒，沒有 force、delete 或 `+` refspec。CLAUDE.md 和 RECIPE.md 的 Writes 都已更新（另見第 2 點）。
- 新按鈕的顏色只用了 `t.border`、`t.muted`、`t.hover`，都來自 `theme()`；SVG 用 `currentColor`。
- `upload.svg`、`cloud-upload.svg` 和 Lucide GitHub 目前的版本路徑一致（`gh api` 比對過），只把 stroke-width 改成 1.75，和 download.svg 一樣。`LICENSE-Lucide.txt` 已涵蓋，RECIPE 的圖示清單（Fourteen）也已更新。
- README.md 和 README.zh-TW.md 的按鈕清單同步改了，內容對得上；兩份原本就沒提到 header 標題。
- 用語：GLOSSARY 新增了 Upstream、Push、Publish；改動中沒有用到 _Avoid_ 列的詞（tracking branch、first push、sync 等）。
- 測試放在 `test/`，沒有進 mod 資料夾；`node --test` 63 個全過。`gpui-kit.d.ts`、`jsconfig.json` 沒有被追蹤。
- Commit 訊息都是英文加 conventional prefix。`Merge ticket NN` 的 merge commit 是 implement-spec 流程留下的，squash 後不會留下，不列為問題。

## 審查範圍

- base：main（merge-base），head：feat/push-button（b1debe0），改動 13 個檔案（含 3 個 .scratch 文件）。
- 只審 standards 面向。spec 對照與正確性（例如 `[gone]` 判斷、併發）不在本報告範圍。UI 沒有在 app 裡實際操作。

## 結論

修完再 merge：程式碼本身符合 repo 的規範，但 CLAUDE.md 要求的 preview.png 沒有更新（第 1 點）。第 2、3 點是很小的補強，第 4、5 點是判斷題，由主 session 決定要不要處理。
