# 04: 預覽圖與收尾文件

**What to build:** 來到這個 repo 的人從預覽圖和文件就看得出 Git Graph 可以開在 Tab 或 Side panel，而且各份文件說法一致。

**Blocked by:** 01、03

**Status:** resolved

- [x] `preview.png` 更新為目前的畫面，看得到 header 的切換按鈕
- [x] `CLAUDE.md` 的 Architecture 一節補上兩個位置（Tab 與 Side panel）、用 props 辨識、交接走 shared state、Side panel 收起時暫停，並改掉「details pane」的說法
- [x] `README.md` 與 `README.zh-TW.md` 逐段對照，內容一致，功能清單提到 Side panel 與切換
- [x] `RECIPE.md` 的「Done when」涵蓋 `.scratch/side-panel/spec.md` 的 Testing Decisions 列出的每一項，沒有遺漏
- [x] 各文件的用語符合 `GLOSSARY.md`（Tab、Side panel、Details、Commit info），沒有單獨使用「panel」指右側欄
- [x] `gpui-kit.d.ts` 與 `jsconfig.json` 沒有被 commit

## Answer

**做法**
- `CLAUDE.md` Architecture：補上兩個位置（Tab／Side panel）、`props.side` 辨識且不改 layout、Side panel 跟 active Space 並以 Space 為鍵記憶、交接走 shared state（`git-graph.goto` 加 `repo`／`from`、`git-graph.place`）、收起暫停、窄寬版面只看寬度；`layout()` 改為 `arrange()`，「details pane」改為 Details（Commit info 與 diff）。
- `README.md`／`README.zh-TW.md`：開頭功能介紹補 Tab 與 Side panel、切換按鈕、窄寬版面；兩份逐段對照一致（結構、程式片段、授權段皆相同）。
- `RECIPE.md`：票 01-03 已寫入大部分內容；本票補 icon 清單（panel-right、panel-right-close，改為十二個）、Props 加 `side`、import 清單加 `layout`、Done when 窄寬一項改成明確的「Side panel 由 900 拖到 300」。

**Testing Decisions 對照（12 項，Done when 行號為目前 RECIPE.md）**
1. 沒設定時按鈕停用有提示：187
2. Tab 選非預設 Repo 與 commit 後切換：188
3. 同分頁 Terminal 還在：189
4. Space 只有一個分頁且只有 Git Graph：190
5. Side panel 按切換回 Tab：191
6. 切 Space 再切回：184（185 為兩個 Space 互不污染）
7. 另一個 Space 有 Tab 時仍跟 active Space：184
8. 收起時 commit 無 git 讀取：186
9. 900 拖到 300：196（本票補成明確寫法）
10. Tab 分割到小於 620：196
11. 舊格式 `goto`：193
12. README Graph 按鈕片段：194
全部有對應，沒有缺漏。

**驗證**
- `herdr-app check mods/git-graph`：check passed。
- 用語：grep 確認各文件沒有單獨用「panel」指右側欄、沒有「details pane」；剩下的 `panel`／`panel-body` 都是 layout id。
- `git status` 無 `gpui-kit.d.ts`、`jsconfig.json`。

**文件與程式的不一致（以程式為準改文件）**
- RECIPE 的 icon 數量與清單漏了兩個切換按鈕 icon；Props 與 import 清單漏了 `side`、`layout`。CLAUDE.md 的 `layout()` 實際函式名是 `arrange()`。

**未完成**
- [x] `preview.png` 更新：主 session 於 2026-12-02 在 app 內用示範 repo 截圖（Tab、寬版、選中一個 commit、Details 展開、header 最右是切換按鈕）。
