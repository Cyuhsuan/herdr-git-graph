# 03 Commit info 裡 Action 的轉圈

Status: resolved

## Parent

`.scratch/loading-ux/spec.md`（行為以 `RECIPE.md` 為準，已在整合分支 `feat/loading-ux` commit d989669）。RECIPE「While an action runs」第一、二點中 Commit info 的部分。

## What to build

Checkout（含遠端分支的 checkout 與 Pull and switch）、New branch、New tag、Delete 執行時，Commit info 裡被按的那顆小圖示鈕換成轉圈的 `loader-circle`，header 訊息位置寫「Checking out…」「Pulling…」「Creating branch…」「Creating tag…」「Deleting…」。Delete 從 Delete dialog 確認、dialog 關掉後，轉圈出現在原本那顆 Delete 鈕上。寬版與窄版（Details 疊在下方）都適用。

## Acceptance criteria

本票不寫自動測試：改動都在 `main.js`，Node 載入不了 Herdr runtime，`git.js` 沒有新的參數或解析（spec「Testing Decisions」）。驗收靠 `node --test`、`herdr-app check` 照樣通過，加上下列 app 內手動項目；手動項目在 Answer 寫明「待使用者在 app 驗證」或實際驗證結果。

- [ ] Checkout 一個本機分支：那顆 Checkout 鈕轉圈，header 寫「Checking out…」（超過 200ms 時）
- [ ] Pull and switch：header 先後寫「Checking out…」或「Pulling…」，對應的鈕轉圈
- [ ] New branch／New tag 的 Create 執行時對應的鈕轉圈，訊息「Creating branch…」「Creating tag…」
- [ ] Delete dialog 確認後，該列的 Delete 鈕轉圈，header 寫「Deleting…」；Delete on remote 的情況直到遠端刪完才結束
- [ ] 窄版 Details 疊放時同樣正確
- [x] `node --test` 與 `herdr-app check mods/git-graph` 通過

## Blocked by

- 01 header Action 的轉圈與結果時機
- 02 Action 執行中寫入鈕變灰，輸入不被吃掉（同一段按鈕程式，依序做避免衝突）

## Answer

做法：`write(cx, key, item, job)` 新增 `item`（被按的 ref，格式 `kind:name`），存進 `running.item`；`act()` 多一個尾端參數 `item`。Commit info 的 actions 區塊新增 `mine/lock/spin` 三個小函式：被按的那顆 `lock` 回 null（不變灰、tooltip 照舊）、`spin` 在 `running.shown` 後為 true，傳給 `iconButton` 第 9 參數；其他寫入鈕仍用 `wait` 變灰。對應：Checkout 與 Pull and switch 轉被按那列的 Checkout 圖示（Pull 時 Pull and switch 按鈕本身按下即消失，所以轉的是那個遠端分支列的 Checkout 鈕）；New branch／New tag 轉 `gg-new-branch`／`gg-new-tag`（按 Create 後輸入框與 Create 鈕即收起，所以轉的是原本的圖示鈕）；Delete 用 `runDelete` 傳 `kind:name`，dialog 關掉後原列 Delete 鈕轉圈。header 文字沿用票 01 的 `ACTIONS.msg`，沒改。`write()` 結束時的 `cx.notify()` 與 `hold()` 邏輯保持原樣。寬窄版共用同一段 actions，不需分開處理。

與票面差異：「Create／Pull and switch 的鈕轉圈」因這兩顆按下後就消失（票 02 的行為），改轉上述對應的圖示鈕。

驗證：`node --test` 79 通過 0 失敗；`herdr-app check mods/git-graph` 通過。無新增自動測試（票已寫明）。5 個 app 內手動項目（Checkout、Pull and switch、Create、Delete、窄版）：待使用者在 app 驗證。突變測試由主 session 在整批 merge 後跑。
