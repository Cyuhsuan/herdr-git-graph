# Tab 與 Side panel 切換

Status: ready-for-agent

用語照 `GLOSSARY.md`（Tab、Side panel、Details、Commit info、Space、Repo）。架構決定見 `docs/adr/0001-side-panel-via-user-layout.md`。

## Problem Statement

Git Graph 現在只能開成 Tab，佔掉主區的一整個分頁。使用者一邊在終端機或編輯區工作、一邊想看線圖時，得來回切分頁。Herdr 的 Files 和 Changes 可以從 app 右側打開、和主區並排，Git Graph 卻沒有這個選擇。

就算手動把 Git Graph 放進右側欄，它也不好用：右側欄預設只有 368px 寬，header 會溢出，Details 的兩欄互相擠壓；而且它會被畫面上任何一個 Git Graph 分頁鎖住 Space，不跟著目前的 Space 走。

## Solution

Git Graph 可以開在兩個位置：**Tab**（現況）或 **Side panel**（app 右側欄，和 Files／Changes 共用，一次顯示一個）。

header 多一顆切換按鈕。在 Tab 按下去，Git Graph 搬到 Side panel；在 Side panel 按下去，搬回 Tab。搬過去時沿用同一個 Repo 和選中的 commit，同一時間只有一份。

版面依寬度自動調整，窄的時候（不論是 Side panel 還是被分割得很窄的 Tab）header 和 Details 都改成放得下的排法。

Side panel 的入口由使用者自己的 layout 提供，照 README 的步驟設定一次。沒設定時，切換按鈕看得到但不能按，並提示去看 README。

```mermaid
flowchart LR
  T["Tab"] -- "切換按鈕：交接 Repo 與 commit → 顯示 Side panel → 關掉自己的 pane" --> S["Side panel"]
  S -- "切換按鈕：交接 Repo 與 commit → 開新 Tab → 收起右側欄" --> T
```

## User Stories

### 切換

1. 身為使用者，我想在 Tab 的 header 按一顆按鈕把 Git Graph 搬到 Side panel，這樣我可以一邊看主區一邊看線圖。
2. 身為使用者，我想在 Side panel 的 header 按同一顆按鈕把 Git Graph 搬回 Tab，這樣需要大畫面看 diff 時可以換回來。
3. 身為使用者，我想讓按鈕的圖示和提示文字說明按下去會搬到哪裡，這樣我不用猜。
4. 身為使用者，我想在搬過去後看到同一個 Repo，這樣不用重新選。
5. 身為使用者，我想在搬過去後同一個 commit 仍被選中並捲到畫面中間，這樣不會失去正在看的位置。
6. 身為使用者，我接受搬過去後搜尋字串、開著的檔案、捲動位置和拖曳過的尺寸重置，因為兩個位置的寬度不同。
7. 身為使用者，我想在搬到 Side panel 後原本的 Git Graph 分頁內容消失，這樣同一時間只有一份。
8. 身為使用者，我想在搬到 Side panel 時，同一個分頁裡的其他 pane（例如 Terminal 按鈕開出來的終端機）留著，這樣不會誤關正在跑的東西。
9. 身為使用者，當 Git Graph 是這個 Space 唯一的分頁內容時，我想讓它留在原地並在 header 顯示一句說明，這樣不會把整個 Space 關掉，也不會跳出關閉確認。
10. 身為使用者，我想在搬回 Tab 後右側欄整個收起來，這樣主區拿回全部寬度。
11. 身為使用者，當 Side panel 原本顯示的是 Files 或 Changes 時，我想在搬過去後右側欄改顯示 Git Graph，這樣不用再點一次。

### 沒設定 Side panel 時

12. 身為剛安裝這個 mod 的人，我想看到切換按鈕但不能按，滑鼠移上去時提示「先照 README 設定 Side panel」，這樣我知道有這個功能、也知道怎麼啟用。
13. 身為只用 Tab 的人，我想在沒設定 Side panel 時其他功能完全不受影響，這樣不設定也沒有損失。
14. 身為使用者，我想照 README 的步驟把 Git Graph 加進自己的 layout，這樣可以自己決定要不要有 Side panel。

### Side panel 的行為

15. 身為使用者，我想讓 Side panel 的 Git Graph 跟著目前的 Space，這樣切 Space 時看到的是那個 Space 的線圖，和 Files 一樣。
16. 身為使用者，我想讓每個 Space 各自記住手選的 Repo 和選中的 commit，這樣切走再切回來時還在原本的位置。
17. 身為使用者，我不想讓畫面上其他 Space 的 Git Graph 分頁影響 Side panel 顯示哪個 Space。
18. 身為使用者，我不想讓在 A Space 手選的 Repo 被帶到 B Space。
19. 身為使用者，我想在 Side panel 收起來時 Git Graph 不再重新載入，這樣它不會在背景一直跑 git。
20. 身為使用者，我想在 Side panel 再打開時看到最新的歷史，這樣收起期間的變動不會漏掉。
21. 身為使用者，我想在 Side panel 按 Terminal 按鈕時，和現在放在 layout block 裡的行為一樣（分割主區有焦點的 pane），這樣不用學新規則。
22. 身為使用者，我想在切 Space 再切回來後，Side panel 仍然顯示 Git Graph，而不是被收起來。

### 窄寬版面

23. 身為使用者，我想在寬度窄時 header 的內容不溢出、不被裁掉，這樣 Repo 選單、搜尋框和按鈕都還按得到。
24. 身為使用者，我想在寬度窄時 Details 改成上下排（Commit info 在上、diff 在下），這樣兩邊都有足夠寬度可讀。
25. 身為使用者，我想在寬度窄時 commit 標題仍然佔大部分寬度，次要欄位先縮短再隱藏，這樣看得出每個 commit 是什麼。
26. 身為使用者，我想在拖動右側欄寬度時版面即時跟著換，這樣可以自己決定要多寬。
27. 身為使用者，我想在 Tab 被分割得很窄時得到同樣的窄版面，這樣規則只看寬度、行為一致。
28. 身為使用者，我想在寬度夠時維持現在的版面，這樣既有的使用習慣不變。

### tab bar 的 Graph 按鈕（README 片段）

29. 身為使用者，當 Git Graph 在 Side panel 時，我想按 tab bar 的 Graph 按鈕來顯示或收起 Side panel，這樣不會開出第二份。
30. 身為使用者，當 Git Graph 是 Tab 時，我想讓 Graph 按鈕和現在一樣切到那個分頁或新開一個。

### 維護

31. 身為維護者，我想讓 `RECIPE.md`、兩份 README 和 `preview.png` 跟著這次改動更新，這樣規格和文件仍是事實來源。
32. 身為別的 mod 的作者，我想讓 `git-graph.goto` 照舊運作，這樣既有的跨 mod 跳轉不會壞。

## Implementation Decisions

### 兩個位置與辨識

- Git Graph 仍然是單一個 mod、單一個 `View`，不拆成兩個 mod。兩個位置各是一份獨立的實例。
- Side panel 那份由 layout 的 block 帶 `props: {"side": true}` 標記；沒有這個標記的都當成 Tab。不從 layout 樹或 pane 清單推斷自己在哪（ADR 0001）。
- mod 不呼叫 `layout.set`，不改任何人的 layout（ADR 0001）。
- mod 讀 Herdr 的 layout 樹來判斷 Side panel 是否已設定：要有 id 為 `panel` 的欄、id 為 `panel-body` 的 stack，而且 stack 裡有一個子項的 mod 是 `git-graph`。三者缺一就視為沒設定。id 寫死，和 Herdr 內建 layout、welcome、tab bar 一致。
- 現有排分支線的函式和 Herdr 匯出的 `layout` 同名，要先改名才能匯入 Herdr 的那個。

### 切換按鈕

- 放在 header 的按鈕群，和 Terminal／Fetch／Refresh 同一排；用 stroke SVG 圖示，風格和現有圖示一致（取自 Lucide 的話要保留授權聲明）。
- 三種狀態：
  - 可搬移：正常顯示，提示文字寫目的地（搬到 Side panel／搬回 Tab）。
  - Side panel 沒設定（只會出現在 Tab）：顯示但停用，提示「先照 README 設定 Side panel」。
  - 這個 Space 只剩這個分頁、分頁裡只有 Git Graph（只會出現在 Tab）：按下去不搬移，header 用現有的提示位置顯示一句說明。
- 搬到 Side panel 的順序固定：先寫交接資料 → 選取右側 stack 裡 git-graph 那一項並顯示右側欄 → 最後才關掉自己的 pane。分頁裡還有別的 pane 時只關自己的 pane；分頁裡只有 Git Graph（而 Space 還有別的分頁）時關整個分頁，結果相同，並避開 Herdr 沒寫明的「關掉分頁裡唯一的 pane」。實例被關掉後未完成的指令會被取消，所以關自己一定排最後。
- 搬回 Tab 的順序：先寫交接資料 → 在目前的 Space 開一個新的 Git Graph 分頁，props 和 README 的 Graph 按鈕片段相同（`{space}`）→ 收起整個右側欄。Side panel 那份不關自己，它在收起後仍然存在。

### 狀態交接

- 兩份實例不共用狀態，交接走 shared state。交接內容只有：Space、Repo、選中的 commit、來源位置（`from`：Tab 或 Side panel）、時間戳。帶 `from` 的就是搬移的交接，用來和別的 mod 寫的跳轉區分。
- 沿用現有 `git-graph.goto` 的機制與 15 秒時效；需要帶 Repo 時擴充它的欄位，原有的 `{ space, sha, at }` 寫法必須照舊可用。
- 接收端先切到交接的 Repo（等同手選），再選中並置中那個 commit。
- 搜尋字串、開著的檔案、捲動位置、拖曳過的尺寸不交接。
- mod 另外在 shared state 記下每個 Space 目前的位置（Tab 或 Side panel），在搬移時更新。這是給 tab bar 的 Graph 按鈕片段讀的，mod 自己不靠它判斷位置。

### Side panel 那份的 Space 與狀態

- Side panel 那份一律跟著 active Space，不再被畫面上的 Git Graph 分頁鎖住。Tab 那份維持用 props 的 Space。
- 手選的 Repo 和選中的 commit 以 Space 為鍵各存一份，只存在這份實例的記憶體裡，不寫進持久儲存（和現在手選 Repo 的生命週期一致）。切 Space 時換成那個 Space 的那一份，沒有就照既有規則自動判斷。Default repo 的行為不變。
- 切 Space 視同換 Repo：重新定位、重新載入，並沿用「只允許一個 load、晚到的結果丟掉」的規則。

### 收起時暫停

- Side panel 那份在右側欄收起、或右側 stack 顯示的不是 git-graph 時，視為不可見。
- 不可見時：檔案變動只記成待重載，不執行 git；別的 mod 寫的 `git-graph.goto` 不處理。例外是搬移的交接（帶 `from`）：它保留到 15 秒時效為止，等這份變成可見再處理，否則右側欄還沒顯示就先重畫一次，交接會被丟掉。
- 重新可見時：有待重載就載入一次。
- 做法沿用現有「視窗沒顯示就不重載」的機制，把「不可見」的判斷擴充到上述情況。

### 窄寬版面

- 只看寬度，不看位置。寬度來源沿用現有的尺寸回報。
- 預設門檻（實作時可依畫面微調，改了要同步寫進 RECIPE）：
  - 小於 620：沿用現有的窄版規則（隱藏 hash 與作者欄），另外 Details 改上下排（Commit info 在上、diff 在下，中間的分隔線改成可上下拖），header 折成兩行（第一行標題、Repo 選單與按鈕；第二行搜尋框與其餘標籤），按鈕只顯示圖示。
  - 小於 420：日期欄也隱藏，Set default 之類的文字按鈕改成圖示或收進 Repo 選單。
- 620 以上維持現在的版面。
- 第一次尺寸回報前，Side panel 那份先當成窄的來畫，避免先閃一格寬版。

### Terminal 按鈕

- 不改。Side panel 那份沒有自己的 pane，照 RECIPE 既有規則分割主區有焦點的 pane。

### 文件

- `RECIPE.md`：補上兩個位置、切換按鈕、交接、Side panel 的 Space 規則、收起暫停、窄寬版面的像素，以及 Watch out（關自己排最後、最後一個分頁、id 寫死、認不出自己所以用 props）和 Done when。把「a block that fills its pane」之類會和 Herdr 的 block 混淆的寫法改掉；整塊叫 Details、左欄叫 Commit info。
- `README.md` 與 `README.zh-TW.md` 同步新增：
  - Side panel 的設定步驟：在 layout 的 `panel-body` stack 加一個 git-graph 子項並帶 `props: {"side": true}`；把 `git-graph` 加進 shared 的 `workspace.panels`（否則切 Space 後右側欄會被收起來不還原）。
  - 更新 tab bar 的 Graph 按鈕片段：這個 Space 有 Git Graph 分頁就切過去；否則 Side panel 正顯示 git-graph 就收起；否則這個 Space 記錄的位置是 Side panel 就顯示；否則新開分頁。
- `preview.png` 更新，要看得到切換按鈕。
- `CLAUDE.md` 的 Architecture 一節補上兩個位置與交接。

### 個人設定（repo 外，不進這個 repo 的 commit）

- 使用者自己的 layout、tab bar mod 和 shared 的 `workspace.panels` 照 README 的步驟一起改，改之前先備份。這部分由主 session 處理，不派給單票代理。

## Testing Decisions

- 這個 repo 沒有自動化測試，也沒有可在 Herdr 外執行 mod 的環境。
- **Seam：在 Herdr App 裡手動驗收，對照 `RECIPE.md` 的「Done when」清單**，加上 `herdr-app check mods/git-graph` 必須通過。這是現有唯一的驗證方式，prior art 是 `.scratch/repo-picker/spec.md` 的同一節。
- 驗收只看外部行為（按鈕狀態、搬移後看到什麼、版面怎麼排），不檢查內部狀態。
- `RECIPE.md` 的「Done when」至少新增：
  - layout 沒有 git-graph 的 Side panel 項目時，切換按鈕停用並有提示；其他功能照常。
  - 在 Tab 選一個非預設的 Repo 和一個 commit，按切換：右側欄打開並顯示同一個 Repo、同一個 commit 被選中且置中；原本的 Git Graph pane 消失。
  - 同分頁有 Terminal 按鈕開出的終端機時搬到 Side panel，終端機還在。
  - Space 只有一個分頁且只有 Git Graph 時按切換：不搬移，header 顯示說明，沒有關閉 Space 的確認框。
  - 在 Side panel 按切換：新的 Git Graph 分頁出現並顯示同一個 Repo 與 commit，右側欄收起。
  - Side panel 開著時切到另一個 Space：顯示那個 Space 的線圖；切回來，原本手選的 Repo 與選中的 commit 還在，右側欄沒被收起。
  - 畫面上另一個 Space 有 Git Graph 分頁時，Side panel 仍跟著 active Space。
  - Side panel 收起時在終端機 commit 一次，期間沒有 git 讀取；再打開時列表出現新的 commit。
  - 把右側欄從 900 拖到 300：620 以下 Details 變上下排、header 兩行且不溢出；420 以下日期欄消失；拖回去恢復。
  - 把 Tab 分割到小於 620 寬，得到同樣的窄版面。
  - 別的 mod 寫入原本格式的 `git-graph.goto`，可見的那份照舊跳到該 commit。
  - 照 README 新片段設定後，Git Graph 在 Side panel 時按 tab bar 的 Graph 按鈕只會顯示／收起右側欄，不會出現第二份。

## Out of Scope

- mod 自動修改 layout（`layout.set`）或提供安裝指令。
- 獨立的第二個右側欄、浮動抽屜，或在分頁內往右分割 pane 的版本。
- 兩份 Git Graph 同時存在時的同步。使用者手動開出第二份時不阻擋，也不保證行為。
- 交接或保存搜尋字串、開著的檔案、捲動位置、拖曳尺寸。
- 把每個 Space 的手選 Repo 與選中 commit 寫進持久儲存。
- 搬回 Tab 時還原成先前顯示的 Files 或 Changes。
- Side panel 專用的 Terminal 行為。
- 切換的快捷鍵（使用者可自行在按鍵設定綁定）。
- 支援 id 不是 `panel`／`panel-body` 的 layout，以及 Herdr 內建的唯讀 layout。
- 任何新的 git 寫入指令。

## Further Notes

- 需要實作時先驗證的風險：
  - 實例認不出哪個 pane 是自己，現在是用「有焦點的那個」。按下切換按鈕時自己應該有焦點，但要實際確認關掉的是對的 pane。
  - 關掉分頁裡唯一的 pane 會發生什麼，Herdr 文件沒寫；「唯一的分頁內容」這個判斷要在動手關之前做。
  - 連續多個 `run` 指令是否保證照順序執行，文件沒寫；tab bar 和 welcome 都這樣用，目前看起來沒問題。
  - Herdr 文件對尺寸回報的單位前後不一致；現有程式是除以 zoom，照舊。
- 「每個 Space 目前的位置」這筆 shared state，是寫 spec 時為了讓 Graph 按鈕片段分得出「在 Side panel 但收起來」和「根本沒開」而補上的，拷問時沒有單獨問過；有異議的話改這一條即可。
- 窄寬的兩個門檻（620、420）與折行方式是寫 spec 時給的預設值，拷問時的決定是「留到 spec 給預設」。
- 拷問紀錄的決定對照：右側機制 Q2、誰負責 layout Q3、觸發方式 Q4、窄寬 Q5、用語 Q6、交接 Q7、Space Q8、個人設定 Q9、Terminal Q10、關舊的 Q11、props 標記 Q12、id 寫死 Q13、沒設定時的按鈕 Q14、搬回時收起 Q15、收起暫停 Q16、Graph 按鈕 Q17、ADR Q18。
