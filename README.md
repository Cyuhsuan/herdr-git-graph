# herdr-git-graph

English | [繁體中文](README.zh-TW.md)

A mod for Herdr App: `git-graph`.

It draws a repository's history as branch lines. Click a commit to see its message, the files it changed and their diffs. Its buttons are Fetch, Push (it reads Publish, and pushes with `-u`, for a branch that was never pushed; greyed out with the reason as tooltip on a detached HEAD, with no commits or no remote), Checkout (which asks whether to fast-forward when the local branch is behind its remote), New branch, New tag and a red Delete on each branch and remote branch row (it always asks first, as VS Code's Git Graph does: a local branch with an optional Force Delete and an optional delete on the remote too; greyed out on the current branch and on a remote's default branch); none of them rewrites history (Fetch runs `git fetch --all --prune --no-prune-tags`, so it also drops remote-tracking branches that were deleted on the remote). While one of them runs, the pressed button spins and the header says what it is doing (after 10 seconds it hints that git may be waiting for credentials); the other write buttons are greyed out until it ends, and the result shows once the graph has reloaded. A menu in the header lists every repo it finds in the space (the space's folder and up to 5 levels below it, skipping hidden folders and `node_modules`; at most 100), so you can switch between them; a repo you pick stays until the graph closes, otherwise it follows the space's terminals (when none of them is in a repo, the block says to pick one from the menu). Refresh and `r` scan the space again; the Refresh button spins until that is done. "Set default" next to the menu makes the current repo that space's default, so the graph opens on it from then on (also after a restart); "Unset default" goes back to following the terminals, and a default whose folder is gone is skipped with a note in the header. A Terminal button splits a terminal pane in the repo under the graph, for typing commands by hand; close it when done. Git Graph opens as a Tab or in the Side panel (the app's right column, next to Files and Changes), and a button in the header moves it from one to the other; the Side panel needs a one-time setup (see "The Side panel" below). When the graph is narrow, in either place, it rearranges to fit: the header takes two rows with icon buttons, Details stacks the commit info above the diff, the hash, author and (narrower still) date columns go away, and long branch and tag names are cut short so the commit's subject stays readable. In the Side panel the header's Terminal, Fetch, Push, Refresh and Set default buttons are always icons (their names show as tooltips), however wide it is; a Tab keeps their words from 620px up. At any width, when the header's one row would not fit (a long repo path or branch name), it takes two rows instead of pushing buttons out.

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
// Graph: this space's Git Graph. A Tab: shows it. In the Side panel: shows or folds the right column. Else opens a Tab.
const graphButton = () => {
  const ids = (space?.tabs ?? []).map(tab => tab.id);
  const pane = panes().find(p => p.mod === "git-graph" && ids.includes(p.tab));
  const side = (body?.children ?? []).find(c => c.content?.mod === "git-graph" && c.content?.props?.side)?.id; // the Side panel's Git Graph, if your layout has one
  const sideOn = Boolean(side) && panel && !panel.hidden && body.active === side;
  const place = (shared("git-graph.place") ?? {})[space?.id]; // where Git Graph last was in this space: "tab" or "side"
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

This snippet uses `panel` and `body` (the nodes with ids `panel` and `panel-body` in `layout()`), `shared`, `space` and `stop`, which the built-in `tabs` mod already has in `render`; if your copy lacks one, add it. The button never opens a second Git Graph: when this space has a Git Graph Tab it switches to it; else when the Side panel shows Git Graph it folds the right column; else when `git-graph.place` says this space's Git Graph is in the Side panel it shows it; else it opens a Tab. Without the Side panel setup below it behaves as before.

Then add `.child(graphButton())` to that row's chain of buttons. This is not part of the mod, because it changes your own copy of `tabs`.

### The Side panel (optional)

Git Graph can also open in the app's right column, next to Files and Changes. The mod cannot add itself there: the right column belongs to your own layout, so you add it once. Back up the files first.

1. In your layout (`~/.config/herdr-app/layouts/<name>.json`), add a block to the stack with id `panel-body` and mark it as the Side panel copy with `props.side`:

```json
{
  "id": "git-graph",
  "type": "block",
  "content": { "mod": "git-graph", "props": { "side": true } }
}
```

   The ids `panel` (the right column) and `panel-body` (its stack) must be those names. A layout that renames them is not supported. Herdr's built-in layouts are read-only; clone one first.

2. Add `git-graph` to the shared state `workspace.panels` (the list of the stack's children that the tab bar mod restores per space). Without it, switching space folds the right column away and does not bring it back.

The Side panel copy follows the active space and remembers, per space, the repo you picked and the commit you selected. While the column is folded away, or the stack shows Files or Changes, it reads nothing from git, and loads once when shown again. Without `props.side` a copy is a Tab. It opens as usual from the palette.

Once this is set up, the last icon button in the header moves Git Graph between the two places, keeping the repo and the selected commit (the find text, open file, scroll and dragged sizes start fresh). In a Tab it moves to the Side panel and the Tab's Git Graph pane closes; in the Side panel it opens a new Tab and folds the column. Without the setup the button is greyed out and says so. When Git Graph is all a space has, it stays put and the header says why. After each move the shared state `git-graph.place` is `{ [spaceId]: "tab" | "side" }`, which the Graph button above reads.

### Letting another mod jump to a commit

Set the shared state `git-graph.goto` to `{ space, sha, at: Date.now() }`. The Git Graph in that space scrolls that commit to the middle of the list and selects it.

## Maintaining

Edit `mods/git-graph/` directly, copy it into the config folder and run `herdr-app check`. When the behavior or the look changes, update `RECIPE.md` and `preview.png` too.

## License

The code is released under the MIT License; see `LICENSE`. In `mods/git-graph/`, `check.svg`, `copy.svg`, `checkout.svg` (Lucide's `log-in`) and `branch-plus.svg` (`git-branch-plus`), `terminal.svg`, `download.svg`, `refresh.svg` (`refresh-cw`), `star.svg`, `panel-right.svg`, `panel-right-close.svg` and `loader-circle.svg` come from Lucide, and `tag-plus.svg` is adapted from Lucide's `tag-plus` with the plus in a different place. Their license notice is in `mods/git-graph/LICENSE-Lucide.txt`. `graph.svg` is original.
