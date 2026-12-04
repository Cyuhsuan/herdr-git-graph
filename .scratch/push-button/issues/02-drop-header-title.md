# 02 header 去掉「Git Graph」標題

Status: resolved

## Parent

`.scratch/push-button/spec.md`（「移除 header 標題」一節；RECIPE.md 的 Header 與 Narrow widths 已描述完成後的樣子）

## What to build

寬版與窄版 header 都拿掉「Git Graph」標題，repo 選單成為第一個元素。窄版 repo 選單上限從 01 的 `width − 272` 改為 `width − 206`（`width − 28 − 5*SLOT − 6*8`），下限 60、上限 260 不變；寬版多出的空間交給現有 spacer。程式註解與 README（若有提到標題）一併更新。

## Acceptance criteria

- [x] 任何寬度的 header 都沒有「Git Graph」文字，repo 選單在最前面
- [x] 窄版 repo 選單上限為 `width − 206`，300px 寬時為 94px；60／260 的界線不變
- [x] `header()` 上方的註解不再提到標題
- [x] `node --test` 與 `herdr-app check mods/git-graph` 通過

## Blocked by

- 01-push-publish

## Answer

- 做法：刪掉 `header()` 的 `title` 常數與兩處 `.child(title)`，repo 選單成為第一個元素；窄版 `menuMax` 改為 `Math.max(60, Math.min(260, width - 28 - 5 * SLOT - 6 * 8))`，300px 時 = 94；註解同步更新。README 與 README.zh-TW 沒提到標題，不用改。
- 驗證：`node --test` 63 通過、0 失敗；`herdr-app check mods/git-graph` 通過。UI 未在 app 內目視。
- 無 spec 列出的 seam（git.js 不變），沒有新增自動測試；tdd skill 未載入（純版面改動）。突變測試由主 session 執行。
- 未完成：無。
