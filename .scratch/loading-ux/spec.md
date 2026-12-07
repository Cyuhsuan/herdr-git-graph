# Action 與 Refresh 的執行中狀態（loading UX）

## Problem Statement

按下 Fetch、Push/Publish 或 Refresh 之後，看不太出來有沒有在跑、跑的是哪一個：

- 寬版不管跑的是哪個 **Action**，Fetch 和 Push 兩顆都顯示「Working…」。
- 窄版和 **Side panel**（Side panel 幾乎都是窄版）的圖示鈕只換 tooltip，畫面完全不變。
- 執行中按鈕外觀照常，再按會被默默丟掉。建立分支和 Pull 會先清掉輸入再被丟掉，Delete dialog 的答覆也會無聲消失。
- git 跑完就顯示「Fetched」，但這時 **Reload** 還沒跑完，badge 仍是舊的。
- Refresh 的 Candidate repos 掃描沒有任何指示。
- Action 執行中換了 **Space** 或 **Repo**，舊 repo 的結果會寫到新 Space 的 header 上。

用語以 `GLOSSARY.md` 的 **Action**、**Refresh**、**Reload** 為準。

## Solution

被按的那顆按鈕轉圈，header 訊息位置寫正在做什麼。執行中其他會寫入的按鈕一律變灰，等 Reload 跑完、畫面已經是新的，才顯示結果訊息。Tab 和 Side panel、寬版和窄版行為一致。

```mermaid
stateDiagram-v2
  [*] --> 閒置
  閒置 --> 執行中: 按下 Action 或 Refresh
  執行中: 寫入鈕立刻變灰（含切換鈕）
  執行中 --> 顯示指示: 200ms 後
  顯示指示: 被按的鈕轉圈 + 訊息位置「Fetching…」
  顯示指示 --> 等太久: 超過 10 秒
  等太久: 「Still fetching… (waiting for credentials? try the Terminal)」
  顯示指示 --> Reload中: git 結束
  等太久 --> Reload中: git 結束（最多 120 秒）
  Reload中 --> 閒置: Reload 跑完，顯示結果訊息
```

## User Stories

1. 我按 Fetch，Fetch 鈕轉圈、旁邊寫「Fetching…」，訊息位置寫「Fetching from all remotes…」；Push 鈕不會跟著變。
2. Fetch 結束時，綠字「Fetched」出現的同時，badge 和 lane 已經是新的。
3. 在 Side panel（窄版）按 Push，Push 圖示換成轉圈圖示，訊息位置寫「Pushing…」，不用 hover 也知道正在推。
4. 在 Commit info 按 Checkout，那顆 Checkout 鈕轉圈，header 訊息位置寫「Checking out…」。
5. 在 Delete dialog 按確認，dialog 關掉，原本那顆 Delete 鈕轉圈，訊息位置寫「Deleting…」。
6. Action 執行中，其他寫入鈕（Fetch、Push/Publish、Checkout、Delete、New branch/tag、Create、Pull and switch）和切換鈕都變灰，tooltip 寫「Wait for Fetch to finish」，按了沒反應；我打好的分支名稱不會被清掉。
7. 本機很快完成的 Action（例如 New branch）只看到按鈕變灰一下，不會閃出轉圈圖示。
8. Fetch 卡在等帳密超過 10 秒，訊息位置改成「Still fetching… (waiting for credentials? try the Terminal)」；120 秒 timeout 到了顯示紅字錯誤。
9. 我按 Refresh，Refresh 鈕轉圈直到 Candidate repos 掃描和歷史都讀完；這段時間我仍可按 Fetch。
10. 檔案變動觸發的自動 Reload 不顯示任何轉圈。
11. Side panel 正在 Fetch 時我切到另一個 Space：訊息位置寫「Fetching in <repo>…」，這個 Space 的寫入鈕仍然變灰；Fetch 結束時，如果顯示中的已經不是那個 repo，結果訊息就丟掉。
12. Side panel 正在 Fetch 時我把它收起來，Fetch 跑完不會讀 git；再打開時跑一次 Reload，跑完才結束轉圈、顯示結果訊息。

## Implementation Decisions

**範圍**
- 顯示執行中狀態的：Fetch、Push、Publish、Checkout（含遠端分支的 checkout）、Pull and switch、New branch、New tag、Delete（從 Delete dialog 確認後），以及 Refresh（按鈕和 `r`）。
- 不顯示的：自動 Reload（檔案變動）、清單末端「Load 300 more commits」（維持現狀，仍寫「Loading…」）、第一次載入的「Loading history…」（維持現狀）、Terminal 鍵的「Opening…」（維持現狀）。

**執行中狀態**
- 每份 copy 同時最多一個 Action（維持現有互斥）。狀態要記得：哪一個 Action（決定文字和哪顆轉圈）、在哪個 repo、開始時間。
- Action 的執行中狀態一直維持到它觸發的 Reload 跑完；結果訊息（成功綠字、失敗紅字）在那時才寫到訊息位置。Reload 失敗時照樣結束，結果訊息照 git 的結果。
- Refresh 的執行中狀態維持到 Candidate repos 掃描和 load 都結束。
- Action 與 Refresh 彼此獨立：Action 執行中可以 Refresh，Refresh 執行中可以開始 Action，各自顯示各自的狀態。
- 開始時：寫入鈕立刻變灰。轉圈圖示和訊息位置的文字在 200ms 後才出現；200ms 內就結束的不顯示。
- 超過 10 秒還沒結束：訊息位置換成「Still <verb>… (waiting for credentials? try the Terminal)」。寫入的 timeout 維持 120 秒，不提供取消，不改 git 的環境或 SSH 設定。

**按鈕呈現**
- 被按的那顆換成轉圈圖示：寬版的「圖示＋文字」鈕是轉圈圖示加進行中文字（例如「Fetching…」），寬度不小於原本的寬度，避免擠動 find box；文字鈕（寬版 Fetch、Refresh）換成轉圈圖示加進行中文字；窄版 26px 圖示鈕的圖示換成轉圈圖示，尺寸不變，窄版 repo 選單的 `width − 206` 不受影響。Commit info 裡被按的小圖示鈕同樣換成轉圈圖示。
- 轉圈圖示：新增 Lucide `loader-circle.svg`（stroke-width 改 1.75，和其他圖示一致），用 gpui-kit 的 `.spin(800)` 旋轉；不靠 render 重繪。
- 進行中文字（按鈕與訊息位置共用動詞）：Fetching…（訊息位置寫「Fetching from all remotes…」）、Pushing…、Publishing…、Checking out…、Pulling…、Creating branch…、Creating tag…、Deleting…、Refreshing…。訊息位置的文字用 muted 色，結束後換成結果訊息。寬窄版都顯示。

**變灰**
- Action 執行中變灰的：header 的 Fetch、Push/Publish、切換鈕；Commit info 的 Checkout、Delete、New branch、New tag、Create、Pull and switch。比照現有的變灰：40% 透明、沒有 hover、按了沒反應。tooltip 寫「Wait for <Action> to finish」（例如「Wait for Fetch to finish」）。Refresh 不變灰。
- 執行中按鈕本身不再把 tooltip 或 Push 的變灰原因蓋成「Working…」；「Working…」這個字從 UI 移除。
- 變灰之後，`create()`、`pull()`、Delete dialog 答覆不會再在 busy 時被清掉或丟掉。Delete dialog 開著時另一個 Action 開始了，dialog 的確認鈕也要擋下並維持 dialog 內容（具體做法交給實作，但不可無聲丟掉答覆）。

**換 Space、換 Repo、切換位置**
- Action 綁定它開始時的 repo。Side panel 切換 active Space 或用 repo 選單換 repo 之後，執行中狀態仍在：訊息位置寫「<Verb> in <repo>…」（例如「Fetching in herdr-git-graph…」），寫入鈕照樣變灰。
- 結束時只在顯示中的 repo 仍是開始時那個時，才寫結果訊息、觸發 Reload；否則丟掉結果，只清掉執行中狀態。
- 執行中切換鈕變灰（見「變灰」），Tab 和 Side panel 之間不交接執行中狀態。

**Side panel 暫停**
- Side panel 被收起或 `panel-body` 顯示別的 child 時，Action 結束後不讀 git，只標記 pending（和現有的暫停規則一致）；再顯示時跑一次 Reload，跑完才結束執行中狀態、顯示結果訊息。

**多份 copy**
- 同一個 repo 同時開著多份 copy 時各自獨立，不用 shared state 同步執行中狀態。

**要一起改的文件**
- `RECIPE.md`：How it behaves（header 按鈕、執行中狀態、互斥、Side panel 暫停）、Narrow widths（窄版圖示鈕的轉圈）、Built from 的圖示清單、Watch out（Action 結果在 Reload 後才顯示、換 repo 時丟掉結果）、Done when。
- `README.md`／`README.zh-TW.md`：按鈕說明裡「Working…」的描述。
- `CLAUDE.md` 的 Concurrency rules（Action 綁定 repo、結果在 Reload 之後）。
- `preview.png`：只有在預覽畫面會出現執行中狀態時才需要換；預設不換。

## Testing Decisions

- 這次的改動都在 `main.js`（狀態、畫面、時序），`git.js` 沒有新的參數或解析，不新增 `test/git.test.js` 的 seam；`node --test` 仍須通過。
- 其餘依 RECIPE.md 的 Done when 在 app 裡手動驗證，Tab 和 Side panel、寬版（≥620）和窄版（<620、<420）都要看：
  - 每個 Action 的轉圈落在被按的那顆，訊息位置文字正確；200ms 內結束的不閃。
  - 結果訊息和新的 badge 同時出現。
  - 執行中寫入鈕與切換鈕變灰、tooltip 正確；建立分支名稱、Pull 詢問、Delete dialog 答覆不會被丟掉。
  - 用沒有 credential helper 的 remote 讓 Fetch 卡住，10 秒後出現提示，120 秒後紅字。
  - Refresh 轉圈到 repo 選單更新為止；自動 Reload 不轉圈。
  - Side panel Fetch 中切換 Space：文字帶 repo、寫入鈕變灰、結果不寫到別的 repo。
  - Side panel Fetch 中收起再打開：收起期間不跑 git，打開後 Reload 跑完才結束。

## Out of Scope

- 取消執行中的 git、「Stop waiting」。
- 縮短 timeout、設定 `GIT_TERMINAL_PROMPT` 或 SSH BatchMode。
- 自動 Reload 的指示。
- 多份 copy 之間用 shared state 同步執行中狀態或互斥。
- 依 Space 分開記錄執行中狀態（同時在不同 Space 各跑一個 Action）。
- Tab 和 Side panel 互換時交接執行中狀態。
- 成功訊息自動淡出。
- Action 排隊。
