# 02: Default repo：設為預設與取消預設

**What to build:** 選單旁加一顆按鈕，把目前的 **Repo** 設成這個 space 的 **Default repo**；目前的 repo 已是預設時按鈕改成「取消預設」。之後在這個 space 開 Git Graph 會先顯示 Default repo，重開 app 後仍然有效。Default repo 不在 Candidate repos 裡時退回自動判斷，header 提示一行，設定本身不刪除。

規格：`.scratch/repo-picker/spec.md`（使用者故事 19–24、26，以及 Implementation Decisions 中選擇順序第 3 項、Default repo 的儲存、Default repo 失效）。

範圍重點：

- 儲存在 Herdr 的 shared state `git-graph.defaults`，值為 `{ [spaceId]: <repo 根目錄絕對路徑> }`；寫入與刪除時保留其他 space 的項目。
- 優先順序：`props.folder` > 手動選擇 > Default repo > 自動判斷。`props.folder` 開啟時 Default repo 不生效。
- 按鈕沿用 header 按鈕樣式，緊接在選單旁。
- 依 repo 維護規則同步更新 `RECIPE.md` 中這張票改到的段落（含新增下列 Done when 項目）與兩份 README。

**Blocked by:** 01（Repo 選單：找出 Candidate repos 並手動切換）

**Status:** resolved

- [x] `herdr-app check mods/git-graph` 通過
- [ ] 「設為預設」後關閉並重開 Git Graph（以及重開 app），直接顯示該 repo；「取消預設」後回到自動判斷
- [ ] 把 Default repo 的資料夾改名後重開，退回自動判斷並在 header 顯示提示；改回原名後預設恢復
- [x] `RECIPE.md` 與兩份 README 已描述預設行為，Done when 已新增上列項目

## Answer

分支 `feature/repo-picker-ticket-02`。依 spec 的 seam（Herdr App 手動驗收 + `herdr-app check`）不新增測試碼；沒有可先紅後綠的自動測試。tdd skill 本次未載入（代理執行，無此 skill 工具），突變測試跳過。

### 做法

- `main.js`：新增常數 `DEFAULTS = "git-graph.defaults"`，import `setShared`。`locate()` 多回傳 `space`（space id）與 `given`（有 `props.folder`）。新增 `defaults()`（讀 shared，非物件時當空）與 `toggleDefault()`（複製整個物件、只改這個 space 的項目、`setShared` 寫回；已是預設就刪除）。
- `load()` 的選擇順序：manual（已有）> Default repo > `up()` 自動判斷。有 `props.folder` 或有 manual 時不看預設。預設不在 `this.repos` 時設 `this.lost`，退回自動判斷，不刪設定；`scan()` 建立 `this.scanned` promise，`load()` 在掃描進行中時等它，確保開啟時（init 改成先 scan 再 load）拿到完整的 Candidate repos。
- Header：選單旁加 `gg-default` 按鈕（沿用 `button()` 樣式），文字 "Set default" / "Unset default"；`this.note` 為空時結果欄顯示紅字 "Default repo not found: <path>"。
- `keyOf` 在手動選擇時多帶 space id。
- `RECIPE.md`（What you see、How it behaves 新增 Default repo 條目並改 Which repo、Built from、Done when 新增 3 項）與兩份 README 已更新。

### 驗證

- `herdr-app check mods/git-graph`：通過。

### 未完成（需人工在 Herdr App 驗收）

- [ ] 「設為預設」後關閉並重開 Git Graph（以及重開 app），直接顯示該 repo；「取消預設」後回到自動判斷
- [ ] 把 Default repo 的資料夾改名後重開，退回自動判斷並在 header 顯示提示；改回原名後預設恢復

驗收步驟：開一個底下有兩個子 repo 的 space，終端機停在 space 根目錄；選單選 repo B，按 "Set default"（按鈕變 "Unset default"）；關閉線圖重開，應直接顯示 B；重開 app 同樣；按 "Unset default" 後重開，回到自動判斷。再設 B 為預設，關線圖，把 B 資料夾改名，重開：應顯示自動判斷的 repo，header 紅字 "Default repo not found: <B 路徑>"；改回原名後重開或按 Refresh，顯示 B。另可看另一個 space 的預設不受影響，以及用 `props.folder` 開時預設不生效。

### 注意

- 設定或取消預設不會立刻換掉正在顯示的 repo，只影響下次開啟／重新載入（Refresh 會重新掃描並套用）。
- 手動選擇優先於預設；有預設且終端機移動時，仍會觸發多餘的重新載入（同一個 repo，無害）。
- `preview.png` 未更新（無法操作 GUI），header 多了一顆按鈕，票 03 重截時會涵蓋。
