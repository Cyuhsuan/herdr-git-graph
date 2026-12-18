# herdr-git-graph

[English](README.md) | 繁體中文

給 Herdr App 用的 mod：`git-graph`。

把 repo 歷史畫成分支線圖，點 commit 看內容、改動的檔案與 diff。按鈕有 Fetch、Push（分支還沒推過時顯示 Publish，並以 `-u` 推送；detached HEAD、沒有 commit 或沒有 remote 時變灰，tooltip 說明原因）、Checkout（本機分支落後遠端時會問要不要快轉）、New branch、New tag，以及每一列本機分支與遠端分支上的紅色刪除鈕（照 VS Code 的 Git Graph，一定先跳確認框：本機分支可選 Force Delete，也可選一併刪除遠端分支；目前分支與遠端的預設分支不能刪，按鈕變灰），這些都不改寫歷史（Fetch 執行 `git fetch --all --prune --no-prune-tags`，會一併移除遠端已刪除的 remote-tracking 分支）。執行中被按的按鈕會轉圈，header 寫出正在做什麼（超過 10 秒會提示 git 可能在等帳密）；結束前其他會寫入的按鈕都變灰，線圖重新載入後才顯示結果。header 的選單會列出 space 裡找到的所有 repo（space 資料夾與往下最多 5 層，跳過隱藏資料夾與 `node_modules`，最多 100 個），可以直接切換；手動選的 repo 會固定到線圖關閉為止，沒選時則跟著 space 的終端機走（終端機都不在 repo 裡時，區塊會提示從選單選一個）。Refresh 與 `r` 會重新掃描 space，掃完之前 Refresh 按鈕會轉圈。選單旁的 Set default 按鈕可以把目前的 repo 設為這個 space 的預設，之後開線圖就先顯示它（重開 app 也有效）；Unset default 取消後回到跟著終端機走；預設的資料夾不見時會略過，並在 header 提示。另有 Terminal 按鈕，在線圖下方分割出一個位於 repo 的終端機 pane，可以手動輸入指令，用完關掉。Git Graph 可以開成 Tab，或開在 Side panel（app 右側欄，和 Files、Changes 並排），header 的按鈕可在兩者之間搬動；Side panel 需要先照下面「Side panel」一節設定一次。寬度窄時（不論在哪個位置）會改成放得下的排法：header 折成兩行、按鈕改成圖示，Details 改成 commit 資訊在上、diff 在下，hash、作者欄（更窄時連日期欄）隱藏，過長的分支與 tag 名稱會截短，讓 commit 標題保持可讀。在 Side panel 裡，header 的 Terminal、Fetch、Push、Refresh 與 Set default 按鈕不論多寬都是圖示（名稱顯示在 tooltip）；Tab 在 620px 以上仍顯示文字。不論寬度，header 一排放不下時（repo 路徑或分支名稱很長）會折成兩行，按鈕不會被擠出去。

![Git Graph](preview.png)

## 安裝

把 mod 資料夾複製到 Herdr App 的設定目錄，再檢查一次：

```sh
cp -R mods/git-graph ~/.config/herdr-app/mods/git-graph
herdr-app check ~/.config/herdr-app/mods/git-graph
```

`~/.config/herdr-app/mods/git-graph` 已經存在時先備份或改名，不要直接蓋掉。

也可以請 agent 代裝：把這個 repo 的網址，或上架後的 `herdr.dev/mods/<owner>/<name>` 交給它。

## Herdr 社群

這個 repo 照 Herdr 社群的格式擺放，可以上架到 herdr.dev/mods：

| 檔案 | 用途 |
|---|---|
| `mods/git-graph/` | mod 本體，別人安裝時整個資料夾複製到自己的 `mods/` |
| `RECIPE.md` | 讓 agent 從空資料夾重建這個 mod 的說明 |
| `preview.png` | 預覽圖 |

repo 公開並加上 `herdr-mod` topic 後，一小時內會出現在 herdr.dev/mods。

## 接線

裝好之後，Git Graph 已經可以從指令面板（`cmd-shift-p`，搜尋 Git Graph）開啟。其餘入口要自己接，下面兩種各自獨立，挑需要的做。改之前先備份檔案。

### 快捷鍵（`keys.json` 的 `global`）

```json
"cmd-shift-g": { "command": "tab.new", "args": { "name": "git graph", "mod": "git-graph" } }
```

### 分頁列加一顆 Graph 按鈕

同樣先複製內建的 `tabs`（`herdr-app do mod.clone '{"name":"tabs","as":"my-tabs"}'`），並把版面裡的 `"mod": "tabs"` 改成 `"mod": "my-tabs"`。然後在 `mods/my-tabs/main.js` 裡、其他面板按鈕旁邊加上：

```js
// Graph: 這個 space 的 Git Graph。有分頁就切過去；在 Side panel 就顯示或收起右側欄；否則新開分頁。
const graphButton = () => {
  const ids = (space?.tabs ?? []).map(tab => tab.id);
  const pane = panes().find(p => p.mod === "git-graph" && ids.includes(p.tab));
  const side = (body?.children ?? []).find(c => c.content?.mod === "git-graph" && c.content?.props?.side)?.id; // Side panel 裡的 Git Graph（layout 有加才有）
  const sideOn = Boolean(side) && panel && !panel.hidden && body.active === side;
  const place = (shared("git-graph.place") ?? {})[space?.id]; // 這個 space 的 Git Graph 最後在哪："tab" 或 "side"
  const on = pane ? space.tabs.some(tab => tab.id === pane.tab && tab.active) : sideOn;
  return h_flex().id("panel-graph").h(26).px(8).gap(5).flex_none().items_center().rounded(6)
    .text_size(12).bg(on ? t.selected : t.chrome).text_color(on ? t.foreground : t.muted)
    .hover(s => s.bg(t.hover)).on_mouse_down("left", stop)
    .on_click(() => {
      if (pane) run("tab.select", { id: pane.tab });
      else if (sideOn) run("layout.hide", { id: "panel" });
      else if (side && place === "side") { run("layout.select", { stack: "panel-body", child: side }); run("layout.show", { id: "panel" }); }
      else run("tab.new", { name: "git graph", mod: "git-graph", space: space.id, props: { space: space.id } });
    }).child(svg("mods/git-graph/graph.svg").size(14)).child("Graph");
};
```

這段用到 `panel`、`body`（`layout()` 裡 id 為 `panel`、`panel-body` 的節點）、`shared`、`space` 與 `stop`，內建 `tabs` 的 `render` 裡本來就有；你的複本少了哪個就補上。這顆按鈕不會開出第二份 Git Graph：這個 space 有 Git Graph 分頁就切過去；否則 Side panel 正顯示 Git Graph 就收起右側欄；否則 `git-graph.place` 記錄這個 space 的 Git Graph 在 Side panel 就顯示它；否則新開分頁。沒做下面的 Side panel 設定時，行為和以前一樣。

並在那一列按鈕的鏈式呼叫裡加 `.child(graphButton())`。這段沒有收進 mod，因為它改的是每個人自己的 `tabs` 複本。

### Side panel（選用）

Git Graph 也可以開在 app 右側欄，和 Files、Changes 並排。mod 沒辦法自己加進去：右側欄屬於你自己的 layout，所以要手動設定一次，改之前先備份。

1. 在 layout（`~/.config/herdr-app/layouts/<名稱>.json`）裡，於 id 為 `panel-body` 的 stack 加一個 block，用 `props.side` 標記它是 Side panel 那份：

```json
{
  "id": "git-graph",
  "type": "block",
  "content": { "mod": "git-graph", "props": { "side": true } }
}
```

   `panel`（右側欄）與 `panel-body`（它的 stack）這兩個 id 必須就是這個名字，改過名的 layout 不支援。Herdr 內建的 layout 是唯讀的，先複製一份再改。

2. 把 `git-graph` 加進共享狀態 `workspace.panels`（tab bar mod 依 space 還原右側 stack 時用的清單）。不加的話，切換 space 後右側欄會被收起來而且不會還原。

Side panel 那份跟著目前的 space，每個 space 各自記住手選的 repo 與選中的 commit。右側欄收起、或 stack 顯示的是 Files／Changes 時，它不讀 git，再顯示時才載入一次。沒有 `props.side` 的都是 Tab，照舊從指令面板開啟。

設定好之後，header 最後一顆圖示按鈕可以把 Git Graph 在兩個位置之間搬動，沿用同一個 repo 與選中的 commit（搜尋字串、開著的檔案、捲動位置與拖曳的尺寸會重來）。在 Tab 按下去會搬到 Side panel，原本的 Git Graph pane 關掉；在 Side panel 按下去會開一個新的 Tab 並收起右側欄。沒設定時按鈕是灰的並說明原因。Git Graph 是這個 space 的全部內容時它留在原地，header 會說明。每次搬移後，共享狀態 `git-graph.place` 是 `{ [spaceId]: "tab" | "side" }`，上面的 Graph 按鈕會讀它。

### 讓別的 mod 叫它跳到某個 commit

把共享狀態 `git-graph.goto` 設成 `{ space, sha, at: Date.now() }`，那個 space 的 Git Graph 就會把該 commit 捲到列表中間並選取。

## 維護

直接改 `mods/git-graph/`，複製到設定目錄後跑 `herdr-app check`。行為或外觀有變就一併更新 `RECIPE.md` 與 `preview.png`。

## 授權

程式碼以 MIT 授權釋出，見 `LICENSE`。`mods/git-graph/` 裡的 `check.svg`、`copy.svg`、`checkout.svg`（Lucide 的 `log-in`）、`branch-plus.svg`（`git-branch-plus`）、`terminal.svg`、`download.svg`、`refresh.svg`（`refresh-cw`）、`star.svg`、`panel-right.svg`、`panel-right-close.svg`、`loader-circle.svg` 取自 Lucide，`tag-plus.svg` 改自 Lucide 的 `tag-plus`（加號位置不同），授權聲明在 `mods/git-graph/LICENSE-Lucide.txt`；`graph.svg` 是自己畫的。
