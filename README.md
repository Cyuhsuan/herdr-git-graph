# herdr-git-graph

English | [繁體中文](README.zh-TW.md)

A mod for Herdr App: `git-graph`.

It draws a repository's history as branch lines. Click a commit to see its message, the files it changed and their diffs. Its buttons are Fetch, Checkout (which asks whether to fast-forward when the local branch is behind its remote), New branch and New tag; none of them deletes or rewrites history. A menu in the header lists every repo it finds in the space (the space's folder and up to 5 levels below it, skipping hidden folders and `node_modules`; at most 100), so you can switch between them; a repo you pick stays until the graph closes, otherwise it follows the space's terminals (when none of them is in a repo, the block says to pick one from the menu). Refresh and `r` scan the space again. "Set default" next to the menu makes the current repo that space's default, so the graph opens on it from then on (also after a restart); "Unset default" goes back to following the terminals, and a default whose folder is gone is skipped with a note in the header. A Terminal button splits a terminal pane in the repo under the graph, for typing commands by hand; close it when done.

![Git Graph](preview.png)

## Install

Copy the mod folder into Herdr App's config folder, then check it:

```sh
cp -R mods/git-graph ~/.config/herdr-app/mods/git-graph
herdr-app check ~/.config/herdr-app/mods/git-graph
```

If `~/.config/herdr-app/mods/git-graph` already exists, back it up or rename it first. Don't overwrite it.

You can also ask an agent to add it: give it this repo's URL, or `herdr.dev/mods/<owner>/<name>` once the mod is listed.

## Herdr community

This repo follows the Herdr community layout, so it can be listed at herdr.dev/mods:

| File | Purpose |
|---|---|
| `mods/git-graph/` | The mod itself. Installing it means copying this folder into your own `mods/` |
| `RECIPE.md` | The brief an agent uses to build this mod from an empty folder |
| `preview.png` | The preview image |

A public repo with the `herdr-mod` topic shows up at herdr.dev/mods within the hour.

## Wiring it up

Once installed, Git Graph opens from the command palette (`cmd-shift-p`, search for Git Graph). Other ways in are yours to add. The ones below are independent, so pick what you need. Back up each file before you edit it.

### A shortcut (`global` in `keys.json`)

```json
"cmd-shift-g": { "command": "tab.new", "args": { "name": "git graph", "mod": "git-graph" } }
```

### A Graph button in the tab bar

Clone the built-in `tabs` mod first (`herdr-app do mod.clone '{"name":"tabs","as":"my-tabs"}'`) and change `"mod": "tabs"` to `"mod": "my-tabs"` in your layout. Then, in `mods/my-tabs/main.js`, add this next to the other panel buttons:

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

Then add `.child(graphButton())` to that row's chain of buttons. This is not part of the mod, because it changes your own copy of `tabs`.

### Letting another mod jump to a commit

Set the shared state `git-graph.goto` to `{ space, sha, at: Date.now() }`. The Git Graph in that space scrolls that commit to the middle of the list and selects it.

## Maintaining

Edit `mods/git-graph/` directly, copy it into the config folder and run `herdr-app check`. When the behavior or the look changes, update `RECIPE.md` and `preview.png` too.

## License

The code is released under the MIT License; see `LICENSE`. In `mods/git-graph/`, `check.svg`, `copy.svg`, `checkout.svg` (Lucide's `log-in`) and `branch-plus.svg` (`git-branch-plus`) come from Lucide, and `tag-plus.svg` is adapted from Lucide's `tag-plus` with the plus in a different place. Their license notice is in `mods/git-graph/LICENSE-Lucide.txt`. `graph.svg` is original.
