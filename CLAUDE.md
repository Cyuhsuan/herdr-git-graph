# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

A single mod, `git-graph`, for Herdr App (the `herdr-app` app, not the old `herdr` TUI). It draws a repo's history as branch lanes, with commit details, changed files and diffs. The repo follows the Herdr community layout so it can be listed at herdr.dev/mods.

- `mods/git-graph/` — the mod itself: `mod.json` (manifest, palette entry), `main.js` (one `View` class, all logic), and stroke SVG icons.
- `RECIPE.md` — the full spec: layout in pixels, behavior, every git command used, lane algorithm, pitfalls, and "Done when" acceptance checks. **Read it before changing behavior or look; it is the source of truth.**
- `README.md` / `README.zh-TW.md` — user docs in English and Traditional Chinese; keep both in sync.

## Commands

There is no build, package manager, linter or test suite. The only check is Herdr's own:

```sh
cp -R mods/git-graph ~/.config/herdr-app/mods/git-graph   # back up an existing copy first, never overwrite blindly
herdr-app check ~/.config/herdr-app/mods/git-graph
```

`herdr-app check mods/git-graph` also works on the repo copy. Behavior is verified by hand in the app against RECIPE.md's "Done when" list.

Herdr writes `gpui-kit.d.ts` and `jsconfig.json` into a mod folder when loading it; they are gitignored and must not be committed.

## Architecture (main.js)

- Imports come only from Herdr's runtime modules: `gpui-kit`, `gpui-base`, `herdr`. The UI is built with GPUI-style builder chains (`h_flex().h(26).px(8)...`), colors only from `theme()`.
- All repo access goes through `exec("git", ...)` with `{ cwd, on }` (the one exception is the Candidate repos scan, a POSIX `sh` script run through `exec("sh", ...)`) so it works for spaces on remote machines. Every read is prefixed with `READ` (`--no-optional-locks`, fsmonitor/autoRefreshIndex off) — reads must never write under `.git`, or `watchFolder` triggers itself and reloads forever.
- Flow: `space()`/`locate()` pick the repo (props.folder, else the space's terminals' folders, else the space folder; a folder ignored by an outer repo doesn't count) → `load()` runs `git log` with `\x1f`/`\x1e` separators and paging (300 + 1) → `layout()` assigns lanes and per-row line pieces → `render()` draws a virtual list plus the details pane (`details()`), with draggable `grip()` boundaries.
- Concurrency rules: only one `load` at a time (a request during a load sets a rerun flag); every async step re-checks that the selected commit/file is still current and drops late results.
- `init` must return early when `checking()` is true (no git, no waiting during `herdr-app check`).
- Writes (`act()`): only `fetch --all`, `switch`, `pull --ff-only`, `branch`, `tag`. Nothing that deletes or rewrites history — keep it that way. The Terminal button splits a separate terminal pane via `run("pane.split", ...)`; a mod can't embed a terminal in its own block.
- Cross-mod API: shared state `git-graph.goto = { space, sha, at }` (ignored after 15s) makes the graph center and select a commit, handled in a task after render.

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
