# herdr-git-graph

[English](README.md) | 繁體中文

給 Herdr App 用的 mod：`git-graph`。

把 repo 歷史畫成分支線圖，點 commit 看內容、改動的檔案與 diff。按鈕有 Fetch、Checkout（本機分支落後遠端時會問要不要快轉）、New branch、New tag，這些都不刪除也不改寫歷史。header 的選單會列出 space 裡找到的所有 repo（space 資料夾與往下最多 5 層，跳過隱藏資料夾與 `node_modules`，最多 100 個），可以直接切換；手動選的 repo 會固定到線圖關閉為止，沒選時則跟著 space 的終端機走（終端機都不在 repo 裡時，區塊會提示從選單選一個）。Refresh 與 `r` 會重新掃描 space。選單旁的 Set default 按鈕可以把目前的 repo 設為這個 space 的預設，之後開線圖就先顯示它（重開 app 也有效）；Unset default 取消後回到跟著終端機走；預設的資料夾不見時會略過，並在 header 提示。另有 Terminal 按鈕，在線圖下方分割出一個位於 repo 的終端機 pane，可以手動輸入指令，用完關掉。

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
// Graph: this space's Git Graph tab. Shows it, or opens one.
const graphButton = () => {
  const ids = (space?.tabs ?? []).map(tab => tab.id);
  const pane = panes().find(p => p.mod === "git-graph" && ids.includes(p.tab));
  const on = Boolean(pane) && space.tabs.some(tab => tab.id === pane.tab && tab.active);
  return h_flex().id("panel-graph").h(26).px(8).gap(5).flex_none().items_center().rounded(6)
    .text_size(12).bg(on ? t.selected : t.chrome).text_color(on ? t.foreground : t.muted)
    .hover(s => s.bg(t.hover)).on_mouse_down("left", stop)
    .on_click(() => {
      if (pane) run("tab.select", { id: pane.tab });
      else run("tab.new", { name: "git graph", mod: "git-graph", space: space.id, props: { space: space.id } });
    }).child(svg("mods/git-graph/graph.svg").size(14)).child("Graph");
};
```

並在那一列按鈕的鏈式呼叫裡加 `.child(graphButton())`。這段沒有收進 mod，因為它改的是每個人自己的 `tabs` 複本。

### 讓別的 mod 叫它跳到某個 commit

把共享狀態 `git-graph.goto` 設成 `{ space, sha, at: Date.now() }`，那個 space 的 Git Graph 就會把該 commit 捲到列表中間並選取。

## 維護

直接改 `mods/git-graph/`，複製到設定目錄後跑 `herdr-app check`。行為或外觀有變就一併更新 `RECIPE.md` 與 `preview.png`。

## 授權

程式碼以 MIT 授權釋出，見 `LICENSE`。`mods/git-graph/` 裡的 `check.svg`、`copy.svg`、`checkout.svg`（Lucide 的 `log-in`）、`branch-plus.svg`（`git-branch-plus`）取自 Lucide，`tag-plus.svg` 改自 Lucide 的 `tag-plus`（加號位置不同），授權聲明在 `mods/git-graph/LICENSE-Lucide.txt`；`graph.svg` 是自己畫的。
