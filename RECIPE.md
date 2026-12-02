# Git Graph

A tab or pane that draws a git repository's history as colored branch lines, one commit per row. Click a commit and the lower half shows who made it, its branches and tags, the files it changed and the diff of one file. Four buttons change the repository: Fetch, Checkout, New branch and New tag; none of them deletes or rewrites history. A fifth, Terminal, splits a terminal pane in the repo under the graph, for typing commands by hand.

![Git Graph](preview.png)

## What you see

Top to bottom, in a block that fills its pane. All colors come from the theme, so it follows light, dark and custom themes. Base text is 13px.

1. **Header**, 42px high, bottom border. Left to right: "Git Graph" in semibold; the repo menu (26px high, bordered, up to 260px wide, the current repo's path and a `▾`; see "Repo menu"); a "Set default" button right after it ("Unset default" when the current repo is this space's Default repo); the current branch in a small bordered pill (11px), or "detached HEAD"; a spacer; the result of the last action (11px, green when it worked, red when it failed), or, when there is none, "Default repo not found: <path>" in red; "N found" while the find box has text; the find box (280px wide, shrinks to 120px, placeholder "Find: message, author, hash, branch", accent border while typing); a "Terminal" button ("Opening…" while its pane is on the way); a "Fetch" button; a "Refresh" button. Buttons are 26px high, bordered, 12px muted text.
2. **Column titles**, 24px high, bottom border, 11px dim text: "Graph", "Commit", "Description", "Author", "Date", each over its column. "Commit" and "Author" are hidden with their columns.
3. **Commit list**, a virtual list of 24px rows. Each row, left to right:
   - the graph cell: lanes 14px apart after 10px of padding, lines 2px thick, a 7px dot on the commit's lane (11px on the selected row). Straight lines stay in their lane; a line that changes lane is a straight slant across its half of the row, so the whole line is bent, never curved. Each dot sits in a 2px ring of the background color drawn over the lines, which leaves a gap between the dot and its lines. The dot is hollow (background fill, 1.5px colored border) for the current HEAD commit and for uncommitted changes, filled for every other commit. The cell is as wide as the loaded history's widest row, at least 48px and at most 10 lanes.
   - the 7-character hash (62px, 11px, muted, monospace).
   - ref badges, 16px high, 10px text, 4px radius, at most 220px wide, an outline with no fill: a local branch takes its lane's color, a remote branch is muted, a tag is yellow (`ansi3`). Only the checked-out branch is filled solid, with background-colored semibold text.
   - the subject, truncated.
   - author (120px, muted), date as `YYYY-MM-DD HH:MM` (116px, 12px, muted). Hash and author are hidden when the block is narrower than 620px.
   - When the working tree has changes, the first row is "Uncommitted changes (N)" in muted text with a dim line down to HEAD.
   - When more history exists, the last row is "Load 300 more commits" in the accent color.
4. **Details**, shown only while a commit is selected. It starts at 48% of the height below the header and the column titles (at least 180px). Its top edge is a 5px boundary with a 1px line, which can be dragged up and down; another 5px boundary between its two columns can be dragged left and right. A boundary shows the hover color under the pointer and an accent line while dragged, with a row-resize or col-resize cursor.
   - Left column, 420px until dragged, scrolls: the full hash in accent monospace with "click to copy" beside it; `Author <email> · date`; "Committed by ..." when the committer differs; "Parents:" with each parent's short hash in accent; the full message, first line semibold. Then one row per branch and tag on the commit: its kind (`branch`, `remote`, `tag`), its name, a copy icon button and a checkout icon button (26px squares). The current branch shows a green check instead of checkout; a tag has no checkout. Below them, two icon buttons: "New branch here" and "New tag here". Then the changed files: a status letter (A green, D and U red, M in the theme's `blocked` color), the folder part dim, the file name, `+N` green and `−N` red.
   - Right column: a 28px bar with the open file's path and a "Close" button, then the diff in the terminal font. Hunk headers sit on a raised band; added lines have a faint green background, removed lines a faint red one; a right-aligned line-number gutter; long lines scroll horizontally.

Lane colors cycle through twelve theme colors in this order: `ansi4, ansi2, ansi3, ansi5, ansi6, ansi1, ansi12, ansi10, ansi11, ansi13, ansi14, ansi9`.

## How it behaves

It shows no agent status; it only shows a repository.

- **Candidate repos:** the repos the menu lists. A scan from the space's folder finds every folder that holds a `.git` (a folder, or a file as in a submodule or a worktree), down to 5 levels below the space's folder (the folder itself is level 0). It skips folders whose name starts with `.` and `node_modules`, but goes into a repo it has found, so submodules and sub-repos inside a repo, including ones the outer repo ignores, are listed. The repo found by looking up (see "Which repo"), as of this scan only, is listed too, without duplicates. At most 100 repos (the repo found by looking up included) and 10 seconds: past either, what was found stays and the menu ends with a disabled "Limit reached (100 repos)". The scan runs where the space is (`exec` with `on`), so a space on another machine works, and it writes nothing under `.git`. It runs on open, when the space's folder changes, on Refresh and on `r`; file changes only reload the current repo's history.
- **Repo menu:** the header's menu lists the candidates, sorted, as paths under the space's folder (`.` for the folder itself, the absolute path for a repo outside it), the current one in the accent color. It is shown even with one candidate. Picking one is a manual choice: it lasts until this graph closes, and terminals moving to other repos no longer move the graph. Switching closes the commit details, clears the find box, goes back to 300 commits and clears the last action's message; the watch moves to the new repo and "Terminal" opens in its root. A terminal pane that is already open stays as it is. With nothing chosen yet the menu reads "No repository". If a repo picked this way is no longer a git repository, the header says "Not a git repository: <path>" and the graph falls back to the automatic choice.
- **Default repo:** "Set default" makes the current repo this space's Default repo; on that repo the button reads "Unset default" and removes the entry. It is kept in shared state `git-graph.defaults` as `{ [spaceId]: <the repo's root folder, absolute> }`, so it is per space and survives a restart; writing or removing one space's entry keeps the others. It only takes effect when the graph opens or reloads without a manual choice: setting or unsetting does not move the graph that is showing. If the recorded folder is not among the Candidate repos (renamed, moved, deleted), the graph falls back to the automatic choice and the header says "Default repo not found: <path>"; the entry is not deleted, so it works again once the folder is back (after a reload or Refresh).
- **Which repo:** `props.folder` if given (the Default repo then has no effect); the menu can still switch it, and the choice then counts as a manual one. Otherwise a repo picked from the menu. Otherwise the space's Default repo, if it is a Candidate repo (the load waits for the scan to finish first). Otherwise the working folders of its space's terminals in tab order, then the space's own folder; the first one inside a git repo wins. A folder that the repo around it ignores does not count as inside that repo, so a repo kept in a bigger repo's ignored folder does not show the outer repo's history. `props.space` names the space; without it, the space holding this tab. Without a manual choice it follows its space: when a terminal there moves to another repo, the graph reloads. If none of this finds a repo, the block says "Pick a repo from the menu" when the scan found Candidate repos (the load waits for the scan to finish), and "No git repository in this space" when it found none; the graph never picks one of them by itself.
- **Reload:** the history only, on any file change under the repo (waits 400ms, then at most one reload per 1.5s) and after every action. Refresh and `r` do the same as each other: they also scan for Candidate repos again and start the folder watch afresh. While the window is hidden it only marks itself stale and reloads when shown again. Repos on another machine are not watched; use Refresh.
- **Click a commit:** selects it and opens the details. The selected row has a light orange (`#ffb86c`) background at 25% opacity and a 3px bar of the same orange on its left edge, whatever the theme; clicking the selected commit closes them. The first changed file's diff opens by itself.
- **Drag a boundary:** the one above the details changes how the height is split between the list and the details: the details keep at least 180px and the list at least three rows, and the split is kept as a share of the height, so it follows the block's size. The one between the details' columns sets the left column's width, at least 240px and leaving the diff at least 240px. The drag follows the pointer anywhere in the window and ends on release. Both sizes last until the block is closed; nothing is saved.
- **Click a file:** shows that file's diff. For a merge commit the diff is against the first parent.
- **Click the full hash, or a ref's copy button:** copies it. The button shows a check and "copied".
- **Click a parent hash:** scrolls that parent to the middle of the list and selects it.
- **Keys** (while the block has focus and no text box is being typed in): `down` or `j` next commit, `up` or `k` previous, `/` focus the find box, `r` refresh (the same as the Refresh button), `escape` close the details. In a text box, `escape` leaves the box.
- **Find:** typing dims every row that doesn't match (30% opacity) and shows the count; it matches subject, author, full hash and ref names, ignoring case. `enter` jumps to the next match and wraps around.
- **Terminal:** the header's "Terminal" button splits the graph's pane downward and starts the machine's shell in the repo's root folder there. It is an ordinary terminal pane: anything can be typed and run in it, it stays with the graph's tab, and the app's own controls resize and close it. Pressing the button again closes the pane it opened; if that pane is already gone, it opens a new one. The graph reloads from the folder watch as commands change the repo.
- **Fetch:** runs `git fetch --all`. The button reads "Working…" until it ends.
- **Checkout a local branch:** `git switch <name>`.
- **Checkout a remote branch:** if a local branch of the same name is behind it, a box asks "Local X is N commits behind origin/X. Pull to update it and switch to it?" with "Pull and switch" and "Cancel". Pull and switch runs `git switch`, then `git pull --ff-only`. With no local branch, or one that is not behind, it just switches.
- **New branch here / New tag here:** the two icons become a name box with "Create branch" (or "Create tag") and "Cancel". `enter` or the button creates it on the selected commit. It does not switch to the new branch.
- **Another mod asks for a commit:** when shared state `git-graph.goto` is set to `{ space, sha, at }` for this graph's space within the last 15 seconds, it scrolls that commit to the middle of the list and selects it, loading older history (doubling, up to 4800 commits) until it finds it. If it never does, the header says "Commit abcd1234 is not in the loaded history".

## Built from

One mod, `mods/git-graph/`, with no layout of its own:

- `mod.json`: `"place": "none"`, `"focusable": true`, and one palette entry, "Git Graph", that runs `tab.new { name: "git graph", mod: "git-graph" }`.
- `main.js`: one `View` class.
- Six stroke icons, 24×24 view box, `currentColor`: `graph.svg` (for a button that opens the graph), `copy.svg`, `check.svg`, `checkout.svg`, `branch-plus.svg`, `tag-plus.svg`. The code loads them from `mods/git-graph/`. `check`, `copy`, `checkout` (Lucide's `log-in`) and `branch-plus` (`git-branch-plus`) are Lucide's shapes, `tag-plus` is adapted from Lucide's `tag-plus` with the plus moved to the top right, and `graph.svg` is original; `LICENSE-Lucide.txt` beside them carries its notice.

Open it with `tab.new { mod: "git-graph" }` or `pane.split { direction, mod: "git-graph", props: { folder } }`. Props: `folder` (a path) and `space` (a space id), both optional.

From `gpui-kit`: `View`, `div`, `svg`, `PathBuilder`. From `gpui-base`: `v_flex`, `h_flex`, `InputState`, `Input`, `Scrollbar`, `v_virtual_list`, `VirtualListScrollHandle`, `Select`, `Popup`. From `herdr`: `spaces`, `panes`, `focused`, `props`, `exec`, `run`, `watchFolder`, `theme`, `settings`, `checking`, `nextCommand`, `shared`, `setShared`, `window`.

It runs `git`, and for the Candidate repos scan a POSIX `sh` script (`find`, `mktemp`, `wc`, `head`), through `exec` with `{ cwd, on }` so it also works for a space on another machine. It never reaches the network itself; `git fetch` and `git pull` do.

- Every read is prefixed with `--no-optional-locks -c core.fsmonitor=false -c diff.autoRefreshIndex=false`.
- History: `git log HEAD --branches --tags --remotes --date-order --decorate=full -n <limit+1>` with the format `%H%x1f%P%x1f%an%x1f%at%x1f%D%x1f%s%x1e`. One extra commit is asked for to know whether more exist. The page size is 300.
- State: `git rev-parse --show-toplevel`, `git check-ignore -q -- <folder>` (exit 0 means the folder is ignored), `git rev-parse --verify -q HEAD`, `git symbolic-ref --short -q HEAD`, `git status --porcelain=v1 -z --no-renames --untracked-files=all`.
- A commit's details: `git show -s --format=%an%x1f%ae%x1f%at%x1f%cn%x1f%ct%x1f%B`, then `git diff-tree --root -r -m --first-parent --no-commit-id --no-renames -z` once with `--name-status` and once with `--numstat`.
- A file's diff: `git show -m --first-parent --format= --no-color --no-ext-diff --no-textconv --no-renames <hash> -- <path>`. For uncommitted changes: `git diff HEAD -- <path>`, or `git diff --no-index -- /dev/null <path>` for an untracked file.
- The terminal: `run("pane.split", { direction: "down", pane: <its own pane>, argv: ["sh", "-c", 'cd "$1" && exec "${SHELL:-sh}"', "sh", <root>] })`, and `run("pane.close", { pane })` to close it. Its own pane is the `git-graph` pane in `panes()` that has the focus, else the one in its tab; with none (the mod in a layout block) `pane` is left out and the focused pane is split.
- The scan: `exec("sh", ["-c", SCAN, "sh", <space folder>], { on })`. The script `cd`s to the folder, prints `#BASE<its real path>`, then runs `find . -maxdepth 6 ( ( -name node_modules -o -name '.*' ) ! -name .git ! -path . -type d -prune ) -o -name .git -exec printf '%s\n' {} \; -prune` in the background (from inside the folder, so its name is never read as a pattern; `-exec printf` writes each hit at once, where a buffered `-print` would lose them when `find` is killed), waits up to 10 seconds in 0.1s ticks, or until more than 100 hits are in, then kills `find` and prints `#LIMIT` if it is still running, and prints at most 101 repo lines (`./<repo>/.git`) after `#BASE`. A repo at level 5 has its `.git` at depth 6, hence 6. Paths are real paths (`pwd -P`), as `git rev-parse --show-toplevel` returns them, so candidates and the repo found by looking up compare equal.
- Writes: `git fetch --all`, `git switch <name>`, `git pull --ff-only <remote> <branch>`, `git branch -- <name> <hash>`, `git tag -- <name> <hash>`, each with a 120s timeout.

Lane layout: walk the commits newest first, keeping a list of lanes where each lane waits for one commit hash. A commit takes the leftmost lane waiting for it, or the first free slot. Its first parent continues in the same lane and color; every other parent takes a free slot and a new color. When a first parent is already awaited by a lane further right, the commit's lane keeps going straight and the other lane bends into it, so the leftmost line never bends. Each row stores its line pieces as `{ x0, y0, x1, y1, color }` in lane and row-fraction units, grouped by color into one stroked path per color.

## Watch out

- Reads must not write under `.git`, or the folder watch wakes itself and reloads forever. That is what the three read flags are for.
- Under `herdr-app check` (`checking()` is true) it must not run git or wait for commands: `init` returns early.
- Git's output is split on `\x1f` (fields) and `\x1e` (records), because subjects and messages can contain any printable text.
- Text draws a tab character as nothing. Diff lines pad each tab to the next 4-column stop first.
- Only one load runs at a time. A request that arrives during a load sets a flag and the load runs once more when it ends.
- A row's graph cell is as wide as the graph column (the loaded history's widest row, capped at 10 lanes), so the text lines up under the column titles. Where rows with more lanes than that are on screen, the cell is as wide as the widest of them instead, recomputed per visible range, so no lane is clipped; there the text sits further right than the titles.
- Results that arrive late are dropped: every async step checks that the selected commit (and file) is still the one it was started for.
- A `git-graph.goto` request older than 15 seconds is ignored, because shared state outlives a restart.
- A `git-graph.goto` request is noticed during render, and selecting asks for a re-render, which a render may not do. The request is handled in a task right after the render.
- Centring a row is asked again every 80ms (for up to 10 seconds) until the list reports the row in the middle: selecting opens the details and shrinks the list, and the graph may be in a tab that is not showing yet, where a scroll request is lost. A found commit also clears an earlier "not in the loaded history" message.
- A boundary drag starts on the boundary's `on_mouse_down` and is followed by `on_window_mouse_move` and `on_window_mouse_up` on the root, so it keeps going when the pointer leaves the 5px strip. Pointer positions are window pixels: divide the distance by `settings().zoom`. A move that reports no left button ends the drag, for a release outside the window.
- A mod cannot draw a terminal inside its own block, which is why the terminal is a pane of its own. Its border is the layout's pane look, the same as every other pane's.
- A mod pane has no folder, so a pane split from it would not start in the repo: the shell is started through `sh`, which changes to the repo's root first.
- `pane.split` returns nothing. The new pane is found by comparing `panes()` before and after (asked every 80ms for up to 2 seconds): the one in the same tab that was not there before and has a terminal.
- The terminal can do anything a shell can, including deleting and rewriting history. It is the one part of the mod with no guard.
- Limits: a diff shows its first 3000 lines, and lines longer than 2000 characters are cut; a commit lists at most 1000 files; renames show as a delete and an add (`--no-renames`).
- The find box searches only the loaded commits, not the whole history.
- It assumes `git` is on the PATH of the machine the space is on. Checkout fails with git's own message when uncommitted changes are in the way; the message shows in the header.
- The repo menu is a `Select` root with a `Popup` for the list, anchored `top_left` so it opens below the trigger (the anchor names the corner of the list pinned to the trigger; `bottom_left` opens it upward, over the tab bar). The `Select` handles keys only (Enter or the down arrow on the trigger opens, Escape closes) and reports them through `on_open_change(open)`; a press on the trigger does nothing unless the trigger toggles `menu` in its own `on_click` (with `on_mouse_down` stopping propagation). So that a press which the `Select` has just closed the menu for does not open it again, the click is ignored for 250ms after `on_open_change(false)`. Arrow keys do not move through the list; the pointer picks.
- Once a repo is picked, `whereKey` ignores the terminals (only the machine counts), so a terminal moving to another repo neither reloads nor moves the graph.
- File changes must not scan: a scan walks up to 5 levels of the space's folder, which for a big folder (a home directory) is the expensive part. Only open, a changed space folder, Refresh and `r` scan.
- If the folder is renamed, the `mods/git-graph` icon path in `main.js` must change with it.

## Done when

- `herdr-app check mods/git-graph` passes.
- The command palette lists "Git Graph" and it opens a tab named "git graph".
- In a space whose terminal is inside a repo, the header shows the repo's name and current branch, and the rows match `git log --all --date-order`.
- A repo with a merge shows two lanes joining at the merge commit; the leftmost line has no bend.
- Editing a file in the repo adds "Uncommitted changes (1)" as the first row within about two seconds, without pressing Refresh.
- Clicking a commit opens the details with its files and the first file's diff; clicking it again closes them.
- Dragging the line above the details makes the list taller and the details shorter (or the reverse); dragging the line between the commit details and the diff changes the left column's width. Both stay put after release.
- "Terminal" adds a terminal pane under the graph with a shell prompt in the repo's root folder; `git status` there prints the repo's status. Pressing "Terminal" again closes that pane, and the graph takes the space back.
- Typing in the find box dims the rows that don't match and shows "N found"; `enter` moves to the next match.
- "New branch here" with a name adds that branch's badge to the selected commit, and the header says "Created branch <name>".
- Checkout on a remote branch whose local branch is behind shows the pull question; "Pull and switch" ends with the local branch on the remote's commit.
- In a space whose folder is not a repo and holds two repos, the menu lists both as paths under the folder; picking one shows its history.
- A repo inside a folder that the repo around it ignores appears in the menu.
- A repo 5 levels below the space's folder appears; one 6 levels below does not; neither does one inside a hidden folder or `node_modules`.
- A folder whose `.git` is a file (submodule, worktree) appears.
- With a repo picked from the menu, `cd` in a terminal of the space to another repo leaves the graph where it is; with nothing picked, the graph follows.
- Picking another repo closes the commit details and empties the find box; "Terminal" then opens in the new repo's root, and an already open terminal pane is left alone.
- "Set default", then close and reopen Git Graph (and restart the app): it shows that repo straight away, with "Unset default" on the button. "Unset default", then reopen: back to the automatic choice.
- Rename the Default repo's folder and reopen: the graph falls back to the automatic choice and the header says "Default repo not found: <path>". Rename it back and reopen (or press Refresh): the Default repo works again.
- With `props.folder` given, the Default repo is ignored. Another space's Default repo is not touched by setting or unsetting this one's.
- In a space whose folder is not a repo and holds none below it, the block says "No git repository in this space". If it holds repos below it but no terminal is in one and no Default repo is set, the block says "Pick a repo from the menu" and the menu lists them.
- Create a repo under the space's folder, then press `r` (or Refresh): it appears in the menu.
- In a space whose folder has no repo of its own but sits in an ignored folder of another repo, the block says the same, not the other repo's history.
