# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

A single mod, `git-graph`, for Herdr App (the `herdr-app` app, not the old `herdr` TUI). It draws a repo's history as branch lanes, with commit info, changed files and diffs. The repo follows the Herdr community layout so it can be listed at herdr.dev/mods.

- `mods/git-graph/` — the mod itself: `mod.json` (manifest, palette entry), `main.js` (one `View` class: the UI, running git, state), `git.js` (what to ask git and how to read its output; imports nothing), and stroke SVG icons.
- `test/git.test.js` — tests of `git.js`, kept outside the mod folder so `cp -R` does not install them.
- `RECIPE.md` — the full spec: layout in pixels, behavior, every git command used, lane algorithm, pitfalls, and "Done when" acceptance checks. **Read it before changing behavior or look; it is the source of truth.**
- `README.md` / `README.zh-TW.md` — user docs in English and Traditional Chinese; keep both in sync.

## Commands

There is no build, package manager or linter. `git.js` has tests, run from the repo root with Node's built-in runner (no `package.json`, no dependencies; pass no argument or a file path, not a folder):

```sh
node --test
```

The other check is Herdr's own:

```sh
cp -R mods/git-graph ~/.config/herdr-app/mods/git-graph   # back up an existing copy first, never overwrite blindly
herdr-app check ~/.config/herdr-app/mods/git-graph
```

`herdr-app check mods/git-graph` also works on the repo copy. Everything outside `git.js` is verified by hand in the app against RECIPE.md's "Done when" list.

Herdr writes `gpui-kit.d.ts` and `jsconfig.json` into a mod folder when loading it; they are gitignored and must not be committed.

## Architecture (main.js and git.js)

- `git.js` holds the arguments of every git command whose output is parsed (without `READ`) and of the Delete dialog's writes, the parsing of that output (also the hash in `branch -d`'s output), `remoteGone` and `remoteRefMissing` (they read stderr to tell why `push --delete` ended), the limits (1000 files per commit, 3000 diff lines, 2000 characters per diff line, 100 Candidate repos, one extra commit per page), the SCAN script and `arrange()` (lane arrangement). It only takes stdout strings and returns data for the state, and it imports nothing — not Herdr's runtime and not `node:*` (`herdr-app check` rejects those) — so Node can load it for the tests; `main.js` imports it as `./git.js` (Node needs the extension). `main.js` prefixes `READ`, runs `exec`, decides whether git failed and keeps the state. It passes `""` when `git log` did not run, or `git status` or the SCAN failed, or one of the push-state reads (`for-each-ref`, `remote`, `config`) failed, or the `remote` or `for-each-ref refs/remotes` read that every load makes for the Delete dialog failed; a failed `show -s` (Commit info) throws instead. The name-status, numstat and diff outputs are passed as they are, without a check.
- Imports of `main.js` come only from Herdr's runtime modules: `gpui-kit`, `gpui-base`, `herdr`, plus `./git.js`. The UI is built with GPUI-style builder chains (`h_flex().h(26).px(8)...`), colors only from `theme()`.
- All repo access goes through `exec("git", ...)` with `{ cwd, on }` (the one exception is the Candidate repos scan, a POSIX `sh` script run through `exec("sh", ...)`) so it works for spaces on remote machines. Every read is prefixed with `READ` (`--no-optional-locks`, fsmonitor/autoRefreshIndex off) — reads must never write under `.git`, or `watchFolder` triggers itself and reloads forever.
- Two places, one `View`: a Tab (`tab.new` / `pane.split`) or the Side panel (the app's right column). The Side panel copy is told apart only by `props.side` from the user's own layout block; the mod never edits a layout (`layout.set`, ADR 0001) and cannot infer its place from the layout tree or `panes()`. The Side panel copy follows the active space and keeps the hand-picked repo and selected commit per space in memory; the Tab copy uses `props.space`. The switch button moves between the two with a hand-over through shared state (below) and always closes its own pane last; a Tab that is all its space has stays put.
- Side panel pause: when the right column is folded away or `panel-body` shows another child, the copy is hidden. File changes only set a pending flag (no git runs), `git-graph.goto` is dropped, and one reload runs when it is shown again.
- Flow: `space()`/`locate()` pick the repo (props.folder, else the space's terminals' folders, else the space folder; a folder ignored by an outer repo doesn't count) → `load()` takes the arguments of `git log` (paging, 300 + 1) and `git status` from `git.js`, runs them and hands both outputs to `history()`, it also reads `git remote` and `for-each-ref refs/remotes` on every load (`remoteRefs()`, for the Delete dialog) and the Push/Publish state (`for-each-ref`, `config`) and hands it to `pushState()`; `history()` splits the log on `\x1f`/`\x1e` and calls `arrange()` to assign lanes (named so because `layout` is Herdr's export, the layout tree) and per-row line pieces → `render()` draws a virtual list plus Details (`details()`: Commit info and the diff, side by side or stacked under 620px wide), with draggable `grip()` boundaries.
- Concurrency rules: only one `load` at a time (a request during a load sets a rerun flag); every async step re-checks that the selected commit/file is still current and drops late results. One action at a time per copy; it belongs to the repo it started in, keeps its spinner until the Reload it starts has ended (deferred while the Side panel is hidden) and only then shows its result, which is dropped if the repo changed meanwhile.
- `init` must return early when `checking()` is true (no git, no waiting during `herdr-app check`).
- Writes (all through `write()`, the one skeleton behind `act()` and the Delete dialog's `runDelete()`): only `fetch --all --prune --no-prune-tags`, `switch`, `pull --ff-only`, `branch`, `tag`, `push` and `push -u -- <remote> refs/heads/<branch>:refs/heads/<branch>` (the Push/Publish button, never with `--force`, `--force-with-lease` or a `+` refspec), and from the Delete dialog only `branch -d`/`-D -- <name>` (first, when "Delete on remote" is checked), `push --delete -- <remote> refs/heads/<branch>` and `branch -d -r -- <remote>/<branch>`. Nothing rewrites history, and nothing is deleted without the Delete dialog naming it (ADR 0002) — keep it that way; Fetch's `--prune` only drops remote-tracking refs the remote no longer has; `--no-prune-tags` is spelled out so a user's `fetch.pruneTags` or `remote.<name>.pruneTags` setting cannot delete local tags. The Terminal button splits a separate terminal pane via `run("pane.split", ...)`; a mod can't embed a terminal in its own block.
- Cross-mod API: shared state `git-graph.goto = { space, sha, at }` (ignored after 15s) makes the graph center and select a commit, handled in a task after render. The switch button writes the same key with `repo` and `from` added as the hand-over between the two places; `git-graph.delete = { id, force, remote, at }` is the Delete dialog's answer: the dialog is an overlay copy of this mod (`openOverlay`, `props.dialog`; `window.open_dialog` does not work in Herdr App) and only the graph holding that `id` acts on it. `git-graph.place = { [spaceId]: "tab" | "side" }` records where each space's Git Graph went, for the tab bar's Graph button (README).
- Narrow layout depends only on width (under 620px stacked Details and a two-row header, under 420px no date column), never on the place, with one exception: the Side panel copy's header buttons (Terminal, Fetch, Push/Publish, Refresh, Set default) are icon buttons at every width (`this.side()` picks them), and the header is still one row from 620px up when that row fits. At 620px and up the header also takes the narrow two rows whenever one row would not fit what it shows (`headerNeed()` estimates the needed width from the repo label, branch name and button words; text cannot be measured), so buttons are never pushed out; the Side panel copy counts as narrow until its first size report.

RECIPE.md's "Watch out" section lists further non-obvious constraints (tab rendering, centring retries, drag handling via window mouse events, finding the new pane after `pane.split`).

## Maintaining

When behavior or look changes, update `RECIPE.md` and `preview.png` in the same change, and both READMEs if user-facing. If the mod folder is renamed, the `ICONS` path in `main.js` must change too. Icons from Lucide must keep their notice in `LICENSE-Lucide.txt`.

Commit messages are fully in English with a conventional prefix (e.g. `feat: add terminal pane button`). Older commits have Chinese subjects; don't follow them.

## Agent skills

### Issue tracker

Issues live in GitHub Issues (`Cyuhsuan/herdr-git-graph`), managed with the `gh` CLI. See `docs/agents/issue-tracker.md`.

### Triage labels

The five default triage labels, each named after its role. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: `GLOSSARY.md` and `docs/adr/` at the repo root, created when first needed. See `docs/agents/domain.md`.
