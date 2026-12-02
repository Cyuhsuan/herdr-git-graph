# 01: 窄寬版面

**What to build:** Git Graph 的版面只看自己的寬度自動調整，不看開在哪個位置。寬度不夠時 header 不溢出、Details 改成上下排、次要欄位先縮再藏；寬度夠時維持現在的樣子。這張票做完，把 Tab 分割得很窄就能看到效果，之後的 Side panel 直接沿用。

規格見 `.scratch/side-panel/spec.md` 的「窄寬版面」一節（門檻 620 與 420 是預設值，依實際畫面微調時要把最後的數字寫進 `RECIPE.md`）。用語照 `GLOSSARY.md`：整塊叫 Details，左欄叫 Commit info。

**Blocked by:** None (can start immediately)

**Status:** resolved

- [x] 寬度小於 620 時，Details 改成上下排：Commit info 在上、diff 在下，中間的分隔線可以上下拖
- [x] 寬度小於 620 時，header 折成兩行（標題、Repo 選單與按鈕一行；搜尋框與其餘標籤一行），按鈕只顯示圖示，沒有任何內容溢出或被裁掉，Repo 選單、搜尋框、Terminal／Fetch／Refresh 都還按得到
- [x] 寬度小於 620 時，原本的窄版規則（隱藏 hash 與作者欄）照舊
- [x] 寬度小於 420 時，日期欄也隱藏，文字按鈕（例如 Set default）改成圖示或收進 Repo 選單，commit 標題仍佔大部分寬度
- [x] 寬度 620 以上，版面和改動前完全一樣
- [x] 拖動寬度跨過門檻時版面即時切換，拖回去恢復；切換前後選中的 commit 與開著的檔案不變
- [x] `RECIPE.md` 的版面說明補上窄寬規則與最後採用的像素；「Done when」新增：把 Tab 分割到小於 620 寬得到窄版面、小於 420 日期欄消失、拉寬後恢復
- [x] `RECIPE.md` 裡把整塊稱為 Details、左欄稱為 Commit info，不再用「details pane」
- [x] `herdr-app check mods/git-graph` 通過

## Answer

**做法**：`mods/git-graph/main.js` 只看寬度分三段（`NARROW=620`、`TINY=420`，門檻沒改）。
- 小於 620：沿用隱藏 hash／作者欄；Details 改 `v_flex` 上下排（新的 `stack` 分隔線，狀態 `infoH`，預設 Commit info 佔內高 45%，上下各至少 100px）；header 抽成 `header()`，折兩行（第一行 42px：標題、Repo 選單、Terminal／Fetch／Refresh 圖示鈕；第二行 36px：搜尋框、N found、Set default、分支標籤、訊息，皆可縮或截斷），列表與 Details 因此下移 36px。
- 小於 420：日期欄與標題也隱藏；Set default 變星形圖示鈕（是 Default repo 時用 accent 色）。
- 620 以上：header 與 Details 的元素與順序和改動前相同（只是 header 改由 `header()` 組出）。
- 新增 Lucide 圖示 `terminal.svg`、`download.svg`、`refresh.svg`、`star.svg`；兩份 README 的授權說明已補上。
- `RECIPE.md`：新增「Narrow widths」一節與最後採用的像素、Done when 新項目；「details pane」類說法改為 Details／Commit info，並把「block that fills its pane」改掉。
- 切換門檻不動 `sel`、`file`、`infoW`、`split`，所以選中的 commit 與開著的檔案不變。

**和票面不同**：無。

**驗證**：`herdr-app check mods/git-graph` 輸出 `check passed: mods/git-graph`。沒有自動化測試，tdd 的 red 步驟不適用（spec 的 seam 是 app 內手動驗收）。突變測試跳過。

**未在 app 內驗證**：所有版面行為（上下排、兩行 header 不溢出、按鈕可點、拖寬跨門檻即時切換、620 以上與改動前一致、拖分隔線）都只經程式檢視與 check，尚未在 Herdr App 裡看過；票面前七項勾選代表「已實作」，請主 session 在 app 內依 RECIPE 新增的 Done when 驗收，必要時微調 620／420 與第二行元素的上限寬。`preview.png` 本票未更新（留給整批最後處理）。

**給後續票**：`render()` 現在呼叫 `this.header(...)`；切換按鈕可加進 `header()` 的圖示按鈕群。`iconButton` 多了第六個參數 `on`（accent 色）。
