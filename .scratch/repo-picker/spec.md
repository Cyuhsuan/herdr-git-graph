# Repo 選單與 Default repo

Status: ready-for-agent

## Problem Statement

一個 **Space** 的資料夾底下常常不只一個 git repository，例如個人層 repo 的 `personal/` 裡放了好幾個各自獨立的 repo。Git Graph 目前只會往上找：拿終端機的工作目錄與 space 資料夾，取第一個所在的 repo。結果是：

- space 資料夾本身不是 repo、終端機也還沒 `cd` 進子 repo 時，線圖顯示「No git repository in this space」，看不到底下任何一個 repo。
- 想看另一個子 repo，只能先讓某個終端機切過去，線圖才會跟著換。
- 每次開線圖都要重新讓它「找對」repo，沒有辦法讓某個 space 固定先顯示常用的那一個。

## Solution

Git Graph 會找出 space 裡所有的 **Candidate repos**，在 header 用下拉選單列出，讓人直接切換要看的 **Repo**。選單旁有「設為預設」按鈕，可以把目前的 repo 設成這個 space 的 **Default repo**；之後在這個 space 開 Git Graph，就會先顯示它。沒有設定 Default repo 時，維持現在的自動判斷。

## User Stories

1. As a Git Graph 使用者, I want 線圖找出 space 資料夾底下所有的 git repository, so that 子資料夾裡的 repo 不用先開終端機進去也能看到。
2. As a Git Graph 使用者, I want header 上有一個 repo 下拉選單, so that 我能一眼看出現在顯示的是哪個 repo，並直接換成另一個。
3. As a Git Graph 使用者, I want 選單選項顯示相對於 space 資料夾的路徑（如 `personal/herdr-git-graph`）, so that 同名的資料夾也分得清楚。
4. As a Git Graph 使用者, I want space 資料夾本身是 repo 時顯示成 `.`, so that 我知道那是根目錄的 repo。
5. As a Git Graph 使用者, I want 只找到一個 repo 時仍然以選單呈現, so that header 的樣子固定，不會因 repo 數量而改變。
6. As a Git Graph 使用者, I want 往下最多找 5 層, so that 放在幾層資料夾裡的 repo 也找得到。
7. As a Git Graph 使用者, I want 掃描跳過隱藏資料夾與 `node_modules`, so that 不會把 `.claude/worktrees` 之類的工具資料夾或套件依賴列進來，也不會掃很久。
8. As a Git Graph 使用者, I want 往上找到的那個 repo（終端機或 space 資料夾所在的 repo）也在選單裡, so that space 資料夾位於某個 repo 內部時，外層 repo 仍可選。
9. As a Git Graph 使用者, I want 被外層 repo 忽略的子資料夾裡、自己有 repo 的也列進選單, so that 像個人層 repo 裡 ignore 掉的 `personal/<專案>` 也能選。
10. As a Git Graph 使用者, I want `.git` 是檔案的資料夾（submodule、worktree）也算 repo, so that 這些 repo 也能檢視。
11. As a Git Graph 使用者, I want 掃描最多列 100 個 repo、最多等 10 秒, so that space 資料夾很大（例如家目錄）時線圖不會卡住。
12. As a Git Graph 使用者, I want 達到上限時選單底部提示「已達上限」, so that 我知道清單可能不完整。
13. As a Git Graph 使用者, I want 遠端機器上的 space 也能掃描, so that 本機與遠端的用法一致。
14. As a Git Graph 使用者, I want 開啟線圖、space 資料夾改變、按 Refresh（或 `r`）時才重新掃描, so that 一般的檔案變動不會觸發昂貴的往下掃描。
15. As a Git Graph 使用者, I want 檔案變動仍照舊只重新載入目前 repo 的歷史, so that 線圖保持即時。
16. As a Git Graph 使用者, I want 沒有設定 Default repo 時沿用現在的自動判斷（終端機所在的 repo 優先，其次是 space 資料夾所在的 repo）, so that 不設定也和以前一樣好用。
17. As a Git Graph 使用者, I want 自動判斷時仍跟著終端機切換 repo, so that 現有的「跟著終端機走」行為不變。
18. As a Git Graph 使用者, I want 從選單手動選的 repo 固定到這個線圖關閉為止, so that 終端機 `cd` 到別處時，我正在看的線圖不會被換掉。
19. As a Git Graph 使用者, I want 選單旁有「設為預設」按鈕, so that 我能把目前的 repo 設成這個 space 的 Default repo。
20. As a Git Graph 使用者, I want 目前的 repo 已是 Default repo 時，按鈕改成「取消預設」, so that 我能看出狀態並撤銷設定。
21. As a Git Graph 使用者, I want Default repo 依 space 分開記, so that 不同 space 各自有自己的預設。
22. As a Git Graph 使用者, I want Default repo 在重開 app 後仍然有效, so that 不用每次重設。
23. As a Git Graph 使用者, I want 在有 Default repo 的 space 開 Git Graph 時直接顯示它, so that 常用的 repo 一開就看到。
24. As a Git Graph 使用者, I want Default repo 不存在了（被搬走、刪掉、不再是 candidate）時退回自動判斷，並在 header 提示一行, so that 線圖仍能用，而且我知道預設失效了。
25. As a 其他 mod 或版面的作者, I want 開啟時指定的 `props.folder` 仍然優先於一切, so that 指定資料夾開線圖的既有用法不受影響。
26. As a Git Graph 使用者, I want 優先順序是 `props.folder`、手動選擇、Default repo、自動判斷, so that 行為可以預期。
27. As a Git Graph 使用者, I want 切換 repo 時關掉 commit 詳情、清空搜尋框、載入筆數回到 300, so that 不會殘留上一個 repo 的狀態。
28. As a Git Graph 使用者, I want 切換後按 Terminal 會在新 repo 的根目錄開終端機, so that 終端機和線圖看的是同一個 repo。
29. As a Git Graph 使用者, I want 切換 repo 時已經開著的終端機 pane 保持不動, so that 我在裡面的工作不會被中斷。
30. As a Git Graph 使用者, I want 完全找不到 candidate 時仍顯示「No git repository in this space」；有 candidate 但沒有選定任何一個（沒有手動選擇、Default repo，自動判斷也找不到）時，改顯示「Pick a repo from the menu」，不自動選一個, so that 空 space 的提示和以前一樣。

## Implementation Decisions

- **用語**：程式碼、文件、UI 文字一律用 space，不用 workspace；概念名稱照 `GLOSSARY.md`（Space、Repo、Candidate repos、Default repo）。
- **改動只在 Git Graph 這個 mod 內**：`main.js` 的 `View` 類別擴充，`mod.json` 不變。
- **Candidate repos 的組成**：
  - 往下掃描：從 space 資料夾出發，深度最多 5 層，跳過名稱以 `.` 開頭的資料夾與 `node_modules`；含有 `.git`（資料夾或檔案皆可）的資料夾就是一個 candidate。找到 repo 之後是否繼續往它底下掃，以能列出 submodule 與被忽略的子 repo 為準（使用者故事 9、10）。
  - 往上：沿用現有邏輯找到的 repo（終端機工作目錄或 space 資料夾所在的 repo，套用現有的「被外層 repo 忽略就不算」規則）也加入清單，與往下掃到的去重。
  - 上限：最多 100 個、最多 10 秒；超過時保留已找到的，並標記「已達上限」。
  - 掃描透過現有的 `exec` 在 space 所在的機器上執行（帶 `on`），所以遠端 space 同樣適用。掃描不能寫入任何 `.git`。
  - 掃描與歷史載入分開：掃描只在開啟、space 資料夾改變、按 Refresh 或 `r` 時執行（`r` 與 Refresh 等價）；檔案監看與其他重新載入只重新讀目前 repo 的歷史。
- **選擇哪個 Repo（由高到低）**：
  1. `props.folder`（有給時不顯示 Default repo 的效果，但選單仍可切換——切換後即為手動選擇）
  2. 這個線圖實例內的手動選擇（只存在記憶體，線圖關閉即消失）
  3. space 的 Default repo（且它仍在 Candidate repos 內）
  4. 自動判斷：現有 `locate` + 往上找的邏輯，並照舊跟著終端機切換
- **Default repo 的儲存**：用 Herdr 的 `shared()` / `setShared()`，key 為 `git-graph.defaults`，值是 `{ [spaceId]: <repo 根目錄的絕對路徑> }`。「設為預設」寫入、「取消預設」刪除該 space 的項目；改寫時保留其他 space 的項目。
- **Default repo 失效**：記錄的路徑不在這次掃描的 Candidate repos 裡時，退回自動判斷，header 的結果欄顯示一行提示（例如 "Default repo not found: <路徑>"）。不自動刪除設定。
- **Header 版面**：下拉選單取代現有的 repo 資料夾名稱位置，使用 `gpui-kit` 的 `Select`；選項文字是相對於 space 資料夾的路徑，space 資料夾本身顯示 `.`；位於 space 資料夾外的 candidate（往上找到的外層 repo）顯示其絕對路徑。「設為預設／取消預設」按鈕緊接在選單旁，沿用 header 按鈕樣式（26px 高、邊框、12px muted 文字）。達到上限時選單最後一項是不可選的「已達上限」提示。
- **切換 Repo 的連帶動作**：關閉 commit 詳情、清空搜尋框、`limit` 回到 300、清掉上一個 repo 的結果訊息，然後重新載入；檔案監看改到新 repo。Terminal 按鈕之後以新 repo 根目錄開 pane；已開的終端機 pane 不動。
- **既有行為不變**：`git-graph.goto` 只在目前的 Repo 裡找；所有寫入按鈕作用在目前的 Repo。

## Testing Decisions

- 這個 repo 沒有自動化測試，也沒有可在 Herdr 外執行 mod 的環境（`main.js` 直接 import Herdr 的執行期模組）。
- **Seam：在 Herdr App 裡手動驗收，對照 `RECIPE.md` 的「Done when」清單**，這是現有唯一的驗證方式（prior art）。加上 `herdr-app check mods/git-graph` 必須通過。
- 驗收時只看外部行為（選單內容、選擇結果、重開後的預設、header 提示），不檢查內部狀態。
- 需在 `RECIPE.md` 的「Done when」新增對應項目，至少涵蓋：
  - space 資料夾不是 repo、底下有兩個子 repo 時，選單列出兩者，選其一顯示其歷史。
  - 被外層 repo 忽略的子資料夾內的 repo 出現在選單。
  - 第 6 層的 repo 不出現，第 5 層的出現；隱藏資料夾與 `node_modules` 內的不出現。
  - 「設為預設」後關閉並重開 Git Graph（以及重開 app），直接顯示該 repo；「取消預設」後回到自動判斷。
  - 手動選擇後，終端機 `cd` 到另一個 repo，線圖不換；沒手動選時會換。
  - 把 Default repo 的資料夾改名後重開，退回自動判斷並顯示提示。
  - 切換 repo 後 commit 詳情關閉、搜尋框清空；Terminal 在新 repo 根目錄開啟。

## Out of Scope

- `git-graph.goto` 跨 repo 尋找 commit。
- 另做設定頁面或設定檔；設定只有「設為預設／取消預設」一顆按鈕。
- 檔案變動時重新掃描 Candidate repos。
- 可調整的掃描深度、上限或排除清單。
- 切換 repo 時關閉或移動已開的終端機 pane。

## Further Notes

- 掃描指令需能在 space 所在的機器上執行；現有 Terminal 功能已假設該機器有 POSIX `sh`，掃描沿用同樣假設（Windows 的 space 不在這次範圍）。
- 完成時依 repo 的維護規則更新 `RECIPE.md`（含 What you see、How it behaves、Built from、Watch out、Done when）、`README.md` 與 `README.zh-TW.md`、`preview.png`。
