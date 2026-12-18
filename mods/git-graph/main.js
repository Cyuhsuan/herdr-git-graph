// Git Graph: the repo's history as a lane graph, with a commit's details,
// changed files and diffs. It changes the repository only through its buttons:
// Fetch, Checkout (which offers a fast-forward pull when the local branch is behind
// its remote), New branch and New tag, Push/Publish, and Delete on a local or remote branch (only after the Delete dialog's
// "Yes, delete"; `git branch -d`, `-D` with Force Delete, `git push --delete`, `git branch -d -r`). Nothing rewrites history (Fetch only drops
// remote-tracking refs) and nothing is deleted without the Delete dialog.
// The Terminal button splits a terminal pane in the repo under the graph; what is typed there
// is up to the person.
//
// Open it as a tab or a pane: `tab.new {mod: "git-graph"}` or
// `pane.split {direction, mod: "git-graph", props: {folder}}`. Without a folder it shows the repo
// picked from its menu, else the space's Default repo, else the repo of its own space's terminals
// (`props: {space}` names the space).

import { View, div, svg, PathBuilder } from "gpui-kit";
import { v_flex, h_flex, InputState, Input, Scrollbar, v_virtual_list, VirtualListScrollHandle, Select, Popup } from "gpui-base";
import { spaces, panes, focused, props, exec, run, watchFolder, theme, settings, checking, nextCommand, shared, setShared, layout, openOverlay, closeOverlay, window as appWindow } from "herdr";
import {
  WORKTREE, SCAN, SCAN_MAX, candidateRepos, history, logArgs, statusArgs, metaArgs, filesArgs, numstatArgs,
  uncommittedNumstatArgs, commitInfo, uncommittedInfo, diffArgs, diffRows,
  upstreamArgs, headRefArgs, branchOf, remotesArgs, configArgs, pushState, deleteBranchArgs,
  remoteRefsArgs, remoteRefs, splitRemote, sameName, deleteRemoteArgs, dropRemoteRefArgs, remoteGone, remoteRefMissing, deletedHash,
} from "./git.js";

// Reads write nothing under .git, so the folder watch never wakes itself.
const READ = ["--no-optional-locks", "-c", "core.fsmonitor=false", "-c", "diff.autoRefreshIndex=false"];
const PAGE = 300, ROW = 24, LANE = 14, PAD = 10;
const LINE = 2, DOT = 7, GAP = 2; // the graph's line thickness, commit dot size, and the clear ring that keeps lines off a dot
const COLS = 24, GRAPH_MIN = 48, GRAPH_LANES = 10; // the column titles' height, the graph column's least width, and how many lanes it holds before rows widen it
const W_HASH = 62, W_AUTHOR = 120, W_DATE = 116; // the fixed columns
const INFO_W = 420, SLOT = 26; // the Commit info column, and one icon button's square
const GRIP = 5, HEADER = 42, SPLIT = 0.48; // a draggable boundary's thickness, the header's height, the details' share of the rest
const INFO_MIN = 240, DIFF_MIN = 240; // how narrow dragging may make the Commit info column, and the diff beside it
const BADGES_NARROW = 200, BADGES_TINY = 130; // what a narrow row's ref badges may take together, so a long branch name leaves the subject room
const HEADER_FIND = 120, HEADER_COUNT = 62, HEADER_SLACK = 16; // for the one-row header's needed width: the find box at its least, room for "N found", and a margin for the estimate
const NARROW = 620, TINY = 420, HEADER2 = 36, STACK_MIN = 100; // the width below which the layout is narrow, and the one below which it is tiny; the narrow header's second row; the least height of Commit info or the diff when stacked
const ICONS = "mods/git-graph";
const said = (r) => (r.stderr || r.stdout).trim().split("\n").slice(0, 3).join(" · "); // a failed command's first three lines
const MARK = "#ffb86c"; // light orange: the selected row's bar and tint, the same in every theme
// Another mod asks a space's graph to show a commit: setShared(GOTO, { space, sha, at: Date.now() }).
// The switch button hands the repo over the same way, with two more fields: `repo` (the repo's root folder)
// and `from` ("tab" or "side", where it came from).
const GOTO = "git-graph.goto", GOTO_LIMIT = 4800, GOTO_TTL = 15000; // the request key, the most commits it loads to find one, how old a request may be (ms)
// Where each space's Git Graph is now, kept for the tab bar's Graph button: { [spaceId]: "tab" | "side" }.
const PLACE = "git-graph.place";
// The Delete dialog is another copy of this mod (openOverlay, props.dialog). "Yes, delete" answers with
// setShared(DELETE, { id, force, remote, at }); the graph that opened the dialog runs it if `id` is its own and `at` is recent.
const DELETE = "git-graph.delete"; // the Delete dialog's answer key
const WRITE_TIMEOUT = 120000; // a git write may run this long (ms)
const SPIN_AFTER = 200, STILL_AFTER = 10000; // an action shows its spinner and message after this long (ms), and its "still waiting" hint after this
// The actions that write: `verb` is the running word (on the button and in "Still …"), `msg` the header's message, `name` what other buttons wait for.
const ACTIONS = {
  fetch: { name: "Fetch", verb: "Fetching…", msg: "Fetching from all remotes…" },
  push: { name: "Push", verb: "Pushing…", msg: "Pushing…" },
  publish: { name: "Publish", verb: "Publishing…", msg: "Publishing…" },
  checkout: { name: "Checkout", verb: "Checking out…", msg: "Checking out…" },
  pull: { name: "Pull and switch", verb: "Pulling…", msg: "Pulling…" },
  branch: { name: "New branch", verb: "Creating branch…", msg: "Creating branch…" },
  tag: { name: "New tag", verb: "Creating tag…", msg: "Creating tag…" },
  delete: { name: "Delete", verb: "Deleting…", msg: "Deleting…" },
};
const DIALOG_W = 440, DIALOG_H = { remote: 130, local: 210, localRemote: 244 }; // the Delete dialog's overlay: width, and height by content (title + buttons; + Force Delete and its note; + the remote checkbox)
// The Default repo of each space, kept in Herdr's shared state: { [spaceId]: <the repo's root folder> }.
const DEFAULTS = "git-graph.defaults";
const pad2 = (n) => String(n).padStart(2, "0");
function when(seconds) {
  const d = new Date(seconds * 1000);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

// The node with this id in Herdr's layout tree.
function findNode(node, id) {
  if (node?.id === id) return node;
  for (const child of node?.children ?? []) {
    const found = findNode(child, id);
    if (found) return found;
  }
  return null;
}

export default class GitGraph extends View {
  init(_props, cx) {
    // Dialog mode: this copy only draws the Delete dialog. It reads no repo, runs no git, watches no folder and ignores git-graph.goto.
    if (props()?.dialog) {
      this.force = false; this.also = false;
      this.handle = cx.focus_handle();
      if (!checking()) this.handle.focus();
      return;
    }
    this.rows = []; this.index = new Map(); this.widest = 1; this.limit = PAGE; this.more = false;
    this.sel = null; this.detail = null; this.file = null; this.diff = []; this.query = ""; this.size = null;
    this.handle = cx.focus_handle();
    this.scroll = VirtualListScrollHandle.new();
    this.input = InputState.new({ placeholder: "Find: message, author, hash, branch" });
    this.input.on("change", (_e, cx) => { this.query = this.input.value().trim().toLowerCase(); cx.notify(); });
    this.input.on("submit", (_e, cx) => this.jump(1, cx));
    this.input.on("focus", (_e, cx) => { this.typing = true; cx.notify(); });
    this.input.on("blur", (_e, cx) => { this.typing = false; cx.notify(); });
    this.name = InputState.new({ placeholder: "Name" });
    this.name.on("submit", (_e, cx) => this.create(cx));
    this.name.on("focus", (_e, cx) => { this.typing = true; cx.notify(); });
    this.name.on("blur", (_e, cx) => { this.typing = false; cx.notify(); });
    this.repos = []; this.capped = false; this.manual = null; this.menu = false;
    this.memo = {}; // Side panel: each space's hand-picked repo and selected commit, by space id
    this.refreshing = null; // the Refresh in progress: { shown }, until its scan and load have ended
    this.running = null; // the action that is writing now: { key, verb, msg, root, space, at, shown, still }, until its Reload has ended
    this.waiting = []; // resolvers of the writes waiting for the next load to end
    this.menuTrigger = cx.focus_handle(); this.menuFocus = cx.focus_handle();
    if (checking()) return;
    this.relocate();
    if (this.shown()) { this.scan(cx); this.load(cx); }
    else { this.rescan = true; this.stale = true; } // opened folded away: reads when first shown
    cx.spawn(async (cx) => {
      for (;;) {
        const command = await nextCommand();
        if (command === "focus") this.handle.focus();
        cx.notify();
      }
    });
  }

  // The layout's block for the Side panel carries props {"side": true}; any other copy is a Tab.
  side() { return Boolean(props()?.side); }

  // The person's layout as the Side panel sees it: the right column, its stack, and the stack's git-graph child
  // marked props.side (an unmarked one does not count). Any of the three is undefined when the layout has none.
  sidePanel() {
    const root = layout(), panel = findNode(root, "panel"), body = findNode(root, "panel-body");
    const mine = (body?.children ?? []).filter((c) => c.content?.mod === "git-graph");
    return { panel, body, own: mine.find((c) => c.content?.props?.side) };
  }

  // Whether this copy is on screen. The Side panel copy is not when the right column is
  // folded away or its stack shows something else; a hidden copy must not read git.
  shown() {
    if (appWindow()?.visible === false) return false;
    if (!this.side()) return true;
    const { panel, body, own } = this.sidePanel();
    if (!panel || !body) return true;
    if (panel.hidden) return false;
    return !own || (body.active ?? body.children?.[0]?.id) === own.id;
  }

  // The Side panel copy has just moved to another space: puts this one's hand-picked repo, selected commit and
  // Terminal pane away, takes back the new space's (none: it works the repo out itself). Whatever the old space
  // showed is dropped, so nothing of it is on screen or acted on while the new space's history loads.
  enter(id) {
    // `wanted` is a commit still waiting for its load to select it: a quick flick back must not lose it.
    if (this.spaceId !== undefined) this.memo[this.spaceId] = { manual: this.manual, sel: this.sel ?? this.wanted, term: this.term };
    const kept = this.memo[id];
    this.spaceId = id; this.manual = kept?.manual ?? null; this.wanted = kept?.sel ?? null; this.term = kept?.term ?? null;
    this.close(); this.input.set_value(""); this.query = ""; this.limit = PAGE; this.note = null;
    this.root = null; this.rows = []; this.index = new Map(); this.head = this.branch = null; this.changed = []; this.push = null; this.remotes = null;
    this.repos = []; this.realBase = null; this.missingDefault = null; this.error = null; this.more = false;
    this.stopWatch();
  }

  // The space this copy belongs to: the active one for the Side panel, else the one given, else the one holding its tab.
  space() {
    const list = spaces(), given = this.side() ? null : props()?.space;
    if (this.side()) return list.find((s) => s.active);
    const named = given ? list.find((s) => s.id === given) : null;
    if (named) return named;
    if (!this.tab) {
      const copies = panes().filter((p) => p.mod === "git-graph"), f = focused(), active = list.find((s) => s.active);
      const own = copies.find((p) => p.pane === f?.pane) ?? copies.find((p) => active?.tabs.some((t) => t.id === p.tab)) ?? copies[0];
      this.tab = own?.tab;
    }
    return list.find((s) => s.tabs.some((t) => t.id === this.tab)) ?? list.find((s) => s.active);
  }

  // Where to look for the repo: the folder given, else where this space's terminals
  // are (in tab order), else the space's own folder. The first one inside a repo wins.
  locate() {
    const space = this.space(), on = space?.machine ?? null, given = props()?.folder;
    const base = space?.folder ?? null;
    const id = space?.id ?? null;
    if (given) return { folders: [given], on, base, space: id, given: true };
    const all = panes(), folders = [];
    for (const tab of space?.tabs ?? []) {
      for (const p of all) if (p.tab === tab.id && p.cwd && !folders.includes(p.cwd)) folders.push(p.cwd);
    }
    if (space?.folder && !folders.includes(space.folder)) folders.push(space.folder);
    return { folders, on, base, space: id };
  }

  // What a change in `where` must reload for. With a repo picked by hand the terminals no longer matter.
  keyOf(where) { return JSON.stringify(this.manual ? { on: where.on, space: where.space } : where); }
  scanKeyOf(where) { return JSON.stringify([where.base, where.on]); }

  // Takes the place as it is now as `where` (with the keys to tell later changes by) and says what it changed:
  // `load` when the history must reload, `scan` when the Candidate repos must be looked for again.
  relocate() {
    const where = this.locate();
    if (this.side() && where.space !== this.spaceId) this.enter(where.space);
    const key = this.keyOf(where), scanKey = this.scanKeyOf(where);
    const moved = { load: key !== this.whereKey, scan: scanKey !== this.scanKey };
    this.where = where; this.whereKey = key; this.scanKey = scanKey;
    return moved;
  }

  // The Refresh button and `r`: looks for the repos again, reloads the history and starts the folder watch afresh.
  refresh(cx) {
    this.relocate(); this.stopWatch();
    const r = this.refreshing = { shown: false }; // its spinner shows after SPIN_AFTER ms, until the scan and the load have both ended
    cx.spawn(async (cx) => {
      await cx.sleep(SPIN_AFTER);
      if (this.refreshing !== r) return;
      r.shown = true; cx.notify();
    });
    this.scan(cx); this.load(cx); this.settled();
    cx.notify();
  }

  // Ends the Refresh spinner once no scan and no load is running or queued.
  settled() {
    if (!this.scanning && !this.scanAgain && !this.loading && !this.again) this.refreshing = null;
  }

  // The root folder of the repo around `cwd`, or null when it is in none.
  async toplevel(cwd, on) {
    const top = await exec("git", [...READ, "rev-parse", "--show-toplevel"], { cwd, on }).catch(() => null);
    return top?.code === 0 ? top.stdout.trim() : null;
  }

  // The repo around the first of these folders that is inside one. A folder that the repo around it
  // ignores is not part of that repo: a repo kept in a bigger repo's ignored folder has no history
  // of its own, and must not show the outer one's.
  async repoAbove(folders, on) {
    for (const cwd of folders) {
      const found = await this.toplevel(cwd, on);
      if (!found) continue;
      const ignored = await exec("git", [...READ, "check-ignore", "-q", "--", cwd], { cwd: found, on }).catch(() => null);
      if (ignored?.code === 0) continue;
      return found;
    }
    return null;
  }

  // Finds the Candidate repos: every repo under the space's folder (see SCAN), plus the one found by
  // looking up from the terminals and the folder. Runs on open, when the space's folder changes and on Refresh.
  scan(cx) {
    if (this.scanning) { this.scanAgain = true; return; }
    this.scanning = true;
    this.scanned = new Promise((done) => { this.scanEnd = done; }); // load() waits on it to check the Default repo
    const where = this.locate(), { base, on } = where;
    cx.spawn(async (cx) => {
      try {
        let out = "";
        if (base) {
          const r = await exec("sh", ["-c", SCAN, "sh", base], { on, timeout: 30000 }).catch(() => null);
          if (r?.code === 0) out = r.stdout;
        }
        const above = await this.repoAbove(where.folders, on);
        const { repos, capped, real } = candidateRepos(out, base, above);
        this.repos = repos; this.capped = capped; this.realBase = real;
      } finally {
        this.scanning = false; this.scanEnd();
        if (this.scanAgain) { this.scanAgain = false; this.scan(cx); }
        this.settled();
        cx.notify();
      }
    });
  }

  // Every space's Default repo, from shared state.
  defaults() { const d = shared(DEFAULTS); return d && typeof d === "object" ? d : {}; }

  // The "Set default" / "Unset default" button: writes this space's entry and keeps the other spaces'.
  toggleDefault(cx) {
    const id = this.where?.space;
    if (!id || !this.root) return;
    const all = { ...this.defaults() };
    if (all[id] === this.root) delete all[id]; else all[id] = this.root;
    this.missingDefault = null;
    setShared(DEFAULTS, all);
    cx.notify();
  }

  // How a candidate shows in the menu: the path under the space's folder, "." for the folder itself,
  // the absolute path for a repo outside it.
  label(path) {
    const base = this.realBase ?? this.where?.base ?? "";
    if (!base || !path) return path ?? "";
    if (path === base) return ".";
    const dir = base.endsWith("/") ? base : base + "/";
    return path.startsWith(dir) ? path.slice(dir.length) : path;
  }

  // Chooses a repo by hand: it stays until this graph closes, whatever the terminals do.
  choose(path, cx) {
    this.menu = false;
    if (path === this.root && this.manual === path) { cx.notify(); return; }
    this.manual = path; this.whereKey = this.keyOf(this.where);
    this.close(); this.input.set_value(""); this.query = ""; this.limit = PAGE; this.note = null;
    this.stopWatch(); this.load(cx); cx.notify();
  }

  load(cx) {
    if (this.loading) { this.again = true; return; }
    const { folders, on } = this.where;
    if (!folders.length) { this.root = null; this.rows = []; this.error = "No folder"; this.waiting.splice(0).forEach((resolve) => resolve()); return; }
    this.loading = true;
    const space = this.where.space, moved = () => this.where.space !== space; // the Side panel followed another space: this answer is late
    cx.spawn(async (cx) => {
      try {
        let root = null, refused = null;
        if (this.manual) { // picked by hand; if it is not a repo any more (or never was), fall back to looking
          const top = await this.toplevel(this.manual, on);
          if (moved()) return;
          if (top === this.manual) root = top;
          else { refused = { ok: false, text: `Not a git repository: ${this.manual}` }; this.manual = null; }
        }
        // The space's Default repo comes next, if it is still one of the Candidate repos; if not, the header says so.
        const wantedDefault = this.manual || this.where.given ? null : this.defaults()[this.where.space];
        this.missingDefault = null;
        if (wantedDefault) {
          while (this.scanning) await this.scanned; // a scan for the space left behind may be ahead of this one's
          if (moved()) return;
          if (this.repos.includes(wantedDefault)) root = wantedDefault; else this.missingDefault = wantedDefault;
        }
        if (!root) root = await this.repoAbove(folders, on);
        if (moved()) return;
        if (!root) {
          while (this.scanning) await this.scanned; // whether there is anything to pick from depends on the scan
          if (moved()) return;
          this.root = null; this.rows = []; this.index = new Map(); this.close();
          this.head = this.branch = null; this.push = null;
          this.error = this.repos.length ? "Pick a repo from the menu" : "No git repository in this space";
          if (refused) this.note = refused;
          return;
        }
        const git = (args) => exec("git", [...READ, ...args], { cwd: root, on });
        if (root !== this.root) { this.close(); this.limit = PAGE; this.note = null; }
        if (refused) this.note = refused;
        this.root = root;
        const head = await git(["rev-parse", "--verify", "-q", "HEAD"]);
        const ref = await git(headRefArgs()); // the full ref: a tag named like the branch cannot be mistaken for it
        if (moved()) return;
        const headSha = head.code === 0 ? head.stdout.trim() : null;
        const branchName = ref.code === 0 && ref.stdout.trim() ? branchOf(ref.stdout) : null;
        // Push or Publish: local reads only; a failed command counts as empty output.
        const out = (r) => (r.code === 0 ? r.stdout : "");
        // The remote list and the remote branches are read on every load (Delete dialog); a failed read counts as empty.
        const [remotes, refs] = await Promise.all([git(remotesArgs()), git(remoteRefsArgs())]);
        const [upstream, config] = branchName && headSha
          ? await Promise.all([git(upstreamArgs(branchName)), git(configArgs())])
          : [{ code: 1 }, { code: 1 }];
        if (moved()) return;
        this.remotes = { root, names: out(remotes).split("\n").map((l) => l.trim()).filter(Boolean), refs: remoteRefs(out(refs)) };
        // Head, branch and push state change together, so a button never pairs a new repo with an old state.
        this.head = headSha; this.branch = branchName;
        this.push = { ...pushState({ branch: branchName, head: headSha, upstream: out(upstream), remotes: out(remotes), config: out(config) }), root, branch: branchName };
        let logStdout = "";
        if (this.head) {
          const log = await git(logArgs(this.limit));
          if (moved()) return;
          if (log.code !== 0) throw new Error(log.stderr.trim());
          logStdout = log.stdout;
        }
        const status = await git(statusArgs());
        if (moved()) return;
        const { rows, more, changed, widest } = history(logStdout, status.code === 0 ? status.stdout : "", this.head, this.limit);
        this.more = more;
        this.changed = changed;
        for (const c of rows) c.find = `${c.subject}\n${c.author}\n${c.hash}\n${c.refs.map((r) => r.name).join("\n")}`.toLowerCase();
        this.widest = widest;
        this.rows = rows; this.index = new Map(rows.map((c, i) => [c.hash, i])); this.error = null;
        this.reveal(cx);
        if (this.sel && !this.index.has(this.sel)) this.close();
        else if (this.sel === WORKTREE) this.select(WORKTREE, cx, true);
        this.watch(root, cx);
      } catch (e) { this.error = String(e); }
      finally {
        this.loading = false;
        if (this.again) { this.again = false; this.load(cx); }
        else this.waiting.splice(0).forEach((resolve) => resolve());
        this.settled();
        cx.notify();
      }
    });
  }

  // Reloads when anything under the repo changes: a commit, a checkout, a fetch, an edit.
  watch(root, cx) {
    if (this.where.on || this.watching === root) return;
    this.stopWatch();
    this.watching = root;
    const turn = this.watchTurn;
    cx.spawn(async (cx) => {
      try {
        while (this.watchTurn === turn) {
          const paths = await (this.watchHandle = watchFolder(root));
          if (this.watchTurn !== turn) break; // cancelled: another repo, or Refresh, took over
          if (!paths.length) continue;
          await cx.sleep(400);
          if (this.watchTurn !== turn) break;
          if (!this.shown()) { this.stale = true; continue; }
          this.load(cx);
          await cx.sleep(1500); // a busy build must not reload the log on every write
        }
      } catch { if (this.watchTurn === turn) this.watching = null; }
    });
  }

  // Ends the folder watch in force, so a loop that is still waiting on it stops instead of piling up.
  stopWatch() {
    this.watchTurn = (this.watchTurn ?? 0) + 1;
    this.watchHandle?.cancel();
    this.watchHandle = null; this.watching = null;
  }

  close() { this.sel = null; this.detail = null; this.file = null; this.diff = []; this.naming = null; this.pulling = null; this.dismiss(); }

  // Closes the open Delete dialog without running it (the selected commit, repo or space moved on).
  // The overlay is closed by flushClose() in a task after the next render, as this can be called from render().
  dismiss() {
    const d = this.deleting;
    if (!d) return;
    this.deleting = null;
    (this.toClose ??= []).push(d.overlay);
  }

  flushClose(cx) {
    const ids = this.toClose;
    if (!ids?.length) return;
    this.toClose = [];
    cx.spawn(async (cx) => {
      await cx.sleep(0);
      for (const id of ids) try { closeOverlay(id); } catch { } // already closed by Cancel or Esc
    });
  }

  // The red button on a branch row: folds the other boxes, then opens the Delete dialog (one at a time).
  askDelete(ref) {
    if (this.running || !this.root || (ref.kind !== "branch" && ref.kind !== "remote") || ref.head) return;
    const info = this.remoteInfo();
    const split = ref.kind === "remote" ? splitRemote(ref.name, info.names) : null; // kept: the remote to delete on is never guessed later
    if (ref.kind === "remote" && (!split || info.refs.defaults.has(ref.name))) return;
    const remotes = ref.kind === "branch" ? sameName(ref.name, info.names, info.refs) : [];
    this.dismiss();
    this.naming = null; this.name.set_value(""); this.pulling = null;
    const id = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const height = ref.kind === "remote" ? DIALOG_H.remote : remotes.length ? DIALOG_H.localRemote : DIALOG_H.local;
    const overlay = openOverlay({ mod: "git-graph", kind: "dialog", modal: true, width: DIALOG_W, height, props: { dialog: { id, kind: ref.kind, name: ref.name, remotes } } });
    this.deleting = { id, overlay, kind: ref.kind, name: ref.name, remotes, split, sel: this.sel, root: this.root, space: this.where?.space };
  }

  // The remote names and remote branches read by load(), empty when they belong to another repo or a read failed.
  remoteInfo() {
    return this.remotes && this.remotes.root === this.root ? this.remotes : { names: [], refs: remoteRefs("") };
  }

  // render() calls this. A reply to the dialog this copy opened (same id) runs the delete right after the
  // render, as a render may not change state. Replies for another id belong to another copy and are ignored.
  takeDelete(cx) {
    const d = this.deleting, ans = shared(DELETE);
    if (!d || !ans || ans.id !== d.id || ans.at === this.answered) return;
    this.answered = ans.at;
    // An action is writing: the answer is not run (and not kept), the header says why in red. Nothing else is cleared.
    if (this.running) {
      const name = this.running.name;
      cx.spawn(async (cx) => { await cx.sleep(0); if (this.deleting === d) { this.deleting = null; this.tell(`Delete was not run: wait for ${name} to finish`, cx); } });
      return;
    }
    cx.spawn(async (cx) => {
      await cx.sleep(0);
      if (this.deleting !== d) return;
      this.deleting = null;
      if (this.sel !== d.sel || this.root !== d.root || this.where?.space !== d.space) return; // moved on: not executed
      this.runDelete(d, ans, cx);
      cx.notify();
    });
  }

  // The delete itself, from the Delete dialog only. A remote branch: `push --delete`; if the branch was already gone there, only
  // the local remote-tracking ref is dropped. A local branch: deleted first (`-d`, or `-D` with Force Delete), and only if that
  // worked, "Delete on remote" deletes it on each listed remote in turn; a remote that fails is named in red (the local branch is
  // already gone). The local branch of a remote row is never touched.
  runDelete(d, ans, cx) {
    this.write(cx, "delete", `${d.kind}:${d.name}`, async (run) => {
      // { ok, gone } or { ok: false, text }
      const dropRemote = async (remote, branch) => {
        const r = await run(deleteRemoteArgs(remote, branch));
        if (r.code === 0) return { ok: true, gone: remoteGone(r.stderr) }; // the server also drops the tracking ref
        if (!remoteRefMissing(r.stderr)) return { ok: false, text: said(r) };
        const dropped = await run(dropRemoteRefArgs(remote, branch));
        return dropped.code === 0 ? { ok: true, gone: true } : { ok: false, text: said(dropped) };
      };
      if (d.kind === "remote") {
        const res = await dropRemote(d.split.remote, d.split.branch);
        return { ok: res.ok, text: !res.ok ? res.text : res.gone ? `${d.name} was already gone; removed it here` : `Deleted ${d.name}` };
      }
      const r = await run(deleteBranchArgs(d.name, Boolean(ans.force)));
      if (r.code !== 0) return { ok: false, text: said(r) };
      const hash = deletedHash(r.stdout), local = `Deleted branch ${d.name}${hash ? ` (was ${hash.slice(0, 7)})` : ""}`;
      const gone = [];
      if (ans.remote) for (const remote of d.remotes) {
        const res = await dropRemote(remote, d.name);
        if (!res.ok) return { ok: false, text: `${local}, but not on ${remote}: ${res.text}` };
        if (res.gone) gone.push(`${remote}/${d.name}`);
      }
      return { ok: true, text: gone.length ? `${local}; ${gone.join(", ")} was already gone; removed it here` : local };
    });
  }

  // Dialog mode's whole screen. Enter is "Yes, delete", Esc is "Cancel".
  deleteDialog() {
    const t = theme(), p = props() ?? {}, d = p.dialog ?? {};
    const yes = () => {
      setShared(DELETE, { id: d.id, force: this.force, remote: Boolean(this.also), at: Date.now() });
      closeOverlay(props().overlay);
    };
    const box = (on) => div().size(14).flex_none().rounded(3).border_1().border_color(on ? t.ansi1 : t.input).when(on, (e) => e.bg(t.ansi1));
    const button = (id, label, color, onClick) =>
      h_flex().id(id).h(32).px(14).items_center().rounded(8).border_1().border_color(color ?? t.input).bg(t.raised).text_color(color ?? t.foreground)
        .cursor_pointer().hover((s) => s.opacity(0.88)).on_click(onClick).child(label);
    return v_flex().id("gg-delete").track_focus(this.handle)
      .on_key_down((e, cx) => {
        if (e.key === "enter") yes();
        else if (e.key === "escape") closeOverlay(props().overlay);
        else return;
        cx.stop_propagation();
      })
      .size_full().min_h(0).p(18).gap(12).rounded(8).bg(t.popover).text_size(13).text_color(t.foreground)
      .child(div().text_size(13).child(d.kind === "remote" ? `Are you sure you want to delete the remote branch ${d.name}?` : `Are you sure you want to delete the branch ${d.name}?`))
      .when(d.kind !== "remote", (e) => e.child(v_flex().gap(4)
        .child(h_flex().id("gg-force").gap(8).items_center().cursor_pointer().on_click((_e, cx) => { this.force = !this.force; cx.notify(); })
          .child(box(this.force)).child(div().child("Force Delete")))
        .child(div().pl(22).text_size(11).text_color(t.dim).child("Commits only on this branch will be on no branch (restorable from the hash shown after deleting)."))))
      .when(d.kind !== "remote" && d.remotes?.length > 0, (e) => e.child(h_flex().id("gg-also").gap(8).items_center().cursor_pointer().on_click((_e, cx) => { this.also = !this.also; cx.notify(); })
        .child(box(this.also)).child(div().child(`Delete this branch on the remote too (${d.remotes.join(", ")})`))))
      .child(div().flex_1())
      .child(h_flex().justify_end().gap(8).text_size(12)
        .child(button("gg-delete-no", "Cancel", null, () => closeOverlay(props().overlay)))
        .child(button("gg-delete-yes", "Yes, delete", t.ansi1, yes)));
  }

  // Runs one git command that changes the repo, then reloads. The result shows in the header.
  // `next` ({ args, failed }) is a second command, run only if the first one worked.
  // `done` is the success text, or a function of the finished command's result that returns it.
  act(key, args, cx, done, next, item = null) {
    this.write(cx, key, item, async (run) => {
      let r = await run(args);
      if (r.code !== 0) return { ok: false, text: said(r) };
      if (!next) return { ok: true, text: typeof done === "function" ? done(r) : done };
      r = await run(next.args);
      return r.code === 0 ? { ok: true, text: done } : { ok: false, text: `${next.failed}: ${said(r)}` };
    });
  }

  // The skeleton of every write (act() and the Delete dialog's runDelete()): one at a time (`running`), `job(run)` runs git
  // commands in the repo and returns the result for the header. `key` names it in ACTIONS. It keeps running until the Reload
  // it starts has ended, and only then shows the result, so the result and the new badges appear together. Its spinner and
  // message show after SPIN_AFTER ms (`shown`), the "still waiting" hint after STILL_AFTER (`still`).
  write(cx, key, item, job) {
    if (this.running || !this.root) return;
    const root = this.root, on = this.where.on, space = this.where.space;
    const r = this.running = { key, item, ...ACTIONS[key], root, space, at: Date.now(), shown: false, still: false };
    this.note = null;
    const run = (args) => exec("git", args, { cwd: root, on, timeout: WRITE_TIMEOUT });
    cx.spawn(async (cx) => {
      await cx.sleep(SPIN_AFTER);
      if (this.running !== r) return;
      r.shown = true; cx.notify();
      await cx.sleep(STILL_AFTER - SPIN_AFTER);
      if (this.running !== r) return;
      r.still = true; cx.notify();
    });
    cx.spawn(async (cx) => {
      let note;
      try { note = await job(run); }
      catch (e) { note = { ok: false, text: String(e) }; }
      // Bound to its repo: if another one is showing by now, the result is dropped and nothing reloads.
      // Hidden (Side panel folded away): no git read; it waits to be shown, which reloads once.
      let here = this.root === root, caught = false; // caught: the render that showed it again already started the Reload
      if (here && !this.shown()) {
        this.stale = true;
        while (this.running === r && this.root === root && !this.shown()) await cx.sleep(300);
        here = this.running === r && this.root === root;
        if (here && !this.stale) caught = true;
        else if (here) this.stale = false; // this Reload is the catch-up: render has nothing left to do
      }
      if (here && caught) { if (this.loading) await new Promise((resolve) => this.waiting.push(resolve)); }
      else if (here) await this.reloaded(cx);
      this.running = null;
      if (here && this.root === root) this.note = note;
      cx.notify();
    });
    cx.notify();
  }

  // Runs a load and resolves once a load has ended with none queued behind it.
  reloaded(cx) {
    return new Promise((resolve) => { this.waiting.push(resolve); this.load(cx); });
  }

  // This copy's own pane, or undefined when it is not in one (a layout block).
  pane() {
    if (this.side()) return undefined; // the Side panel is a layout block, in no pane: the main area's focused pane is split
    const copies = panes().filter((p) => p.mod === "git-graph"), f = focused();
    return copies.find((p) => p.pane === f?.pane) ?? copies.find((p) => p.tab === this.tab);
  }

  // The Terminal button: splits a pane under the graph with a shell in the repo's root, or
  // closes the one it opened. The pane is an ordinary one: the app's own controls close and resize it too.
  terminal(cx) {
    if (this.term && panes().some((p) => p.pane === this.term)) {
      run("pane.close", { pane: this.term });
      this.term = null; cx.notify(); return;
    }
    if (this.opening || !this.root) return;
    this.opening = true;
    const own = this.pane(), before = new Set(panes().map((p) => p.pane));
    // A mod pane has no folder for the new terminal to start in, so the shell is told where to go.
    run("pane.split", { direction: "down", ...(own ? { pane: own.pane } : {}), argv: ["sh", "-c", 'cd "$1" && exec "${SHELL:-sh}"', "sh", this.root] });
    cx.spawn(async (cx) => {
      for (let k = 0; k < 25 && !this.term; k++) { // the new pane shows up in panes() a moment later
        await cx.sleep(80);
        this.term = panes().find((p) => !before.has(p.pane) && p.terminal && (!own || p.tab === own.tab))?.pane ?? null;
      }
      this.opening = false; cx.notify();
    });
    cx.notify();
  }

  // Checkout of a remote branch. When a local branch of the same name is behind it, asks
  // first: switching alone would land on the stale local branch.
  checkout(ref, target, cx) {
    if (ref.kind !== "remote") { this.act("checkout", ["switch", target], cx, `Switched to ${target}`, null, `${ref.kind}:${ref.name}`); return; }
    if (this.running || !this.root) return;
    const root = this.root, on = this.where.on, hash = this.sel;
    cx.spawn(async (cx) => {
      let behind = 0;
      try { // fails when there is no local branch of that name: a plain switch then creates it
        const r = await exec("git", [...READ, "rev-list", "--count", `refs/heads/${target}..refs/remotes/${ref.name}`], { cwd: root, on });
        if (r.code === 0) behind = Number(r.stdout.trim()) || 0;
      } catch { }
      if (this.sel !== hash) return;
      if (behind > 0) { this.naming = null; this.pulling = { name: ref.name, target, remote: ref.name.slice(0, ref.name.indexOf("/")), behind }; }
      else this.act("checkout", ["switch", target], cx, `Switched to ${target}`, null, `${ref.kind}:${ref.name}`);
      cx.notify();
    });
  }

  // Switches to the local branch, then fast-forwards it to its remote. Never merges or rebases.
  pull(cx) {
    const p = this.pulling;
    if (!p || this.running) return; // while an action runs the question stays
    this.pulling = null;
    this.act("pull", ["switch", p.target], cx, `Switched to ${p.target} and pulled ${p.name}`,
      { args: ["pull", "--ff-only", p.remote, p.target], failed: `Switched to ${p.target}, but the pull failed` }, `remote:${p.name}`);
  }

  create(cx) {
    const name = this.name.value().trim(), kind = this.naming, hash = this.sel;
    if (!name || !kind || !hash || hash === WORKTREE || this.running) return; // while an action runs the typed name stays
    this.naming = null; this.name.set_value(""); this.typing = false; this.handle.focus();
    this.act(kind, kind === "tag" ? ["tag", "--", name, hash] : ["branch", "--", name, hash], cx, `Created ${kind} ${name}`);
  }

  select(hash, cx, keep = false) {
    if (!keep && this.sel === hash) { this.close(); cx.notify(); return; }
    const same = this.sel === hash, file = same ? this.file : null;
    this.sel = hash;
    if (!same) { this.detail = null; this.file = null; this.diff = []; this.naming = null; this.pulling = null; this.dismiss(); }
    const root = this.root, on = this.where.on, git = (args) => exec("git", [...READ, ...args], { cwd: root, on });
    cx.spawn(async (cx) => {
      try {
        let detail;
        if (hash === WORKTREE) {
          const nums = this.head ? await git(uncommittedNumstatArgs()) : null;
          detail = uncommittedInfo(this.changed ?? [], nums?.stdout ?? "");
        } else {
          const meta = await git(metaArgs(hash));
          const names = await git(filesArgs(hash));
          const nums = await git(numstatArgs(hash));
          if (meta.code !== 0) throw new Error(meta.stderr.trim());
          detail = commitInfo(hash, meta.stdout, names.stdout, nums.stdout);
        }
        if (this.sel !== hash) return;
        this.detail = detail;
        const open = detail.files.find((f) => f.path === file) ?? detail.files[0];
        if (open) await this.openFile(open, hash);
        else { this.file = null; this.diff = []; }
      } catch (e) { if (this.sel === hash) this.detail = { hash, message: [String(e)], files: [] }; }
      cx.notify();
    });
    cx.notify();
  }

  async openFile(file, hash) {
    const root = this.root, on = this.where.on;
    this.file = file.path;
    const r = await exec("git", [...READ, ...diffArgs(hash, file, this.head)], { cwd: root, on });
    if (this.sel !== hash || this.file !== file.path) return;
    this.diff = diffRows(r.stdout);
    this.longest = Math.max(0, ...this.diff.map((row) => row.text.length));
    this.gutter = Math.max(4, String(Math.max(0, ...this.diff.map((row) => row.number ?? 0))).length);
  }

  pick(file, cx) {
    const hash = this.sel;
    this.diff = [];
    cx.spawn(async (cx) => {
      try { await this.openFile(file, hash); }
      catch (e) { this.diff = [{ kind: "", text: `Cannot show this diff: ${e}` }]; }
      cx.notify();
    });
    cx.notify();
  }

  // Takes a request to show a commit, if it is for this copy's space. A request older
  // than this copy (shared state outlives a restart) is ignored unless it just happened.
  request(cx) {
    const ask = shared(GOTO);
    if ((!ask?.sha && !ask?.repo) || ask.at === this.asked) return;
    if (!this.shown()) { // folded away: nothing to show it on
      if (ask.from && Date.now() - ask.at <= GOTO_TTL) return; // a hand-over from the switch button waits for the copy to show
      this.asked = ask.at; return;
    }
    this.asked = ask.at;
    if (ask.space !== this.space()?.id || Date.now() - ask.at > GOTO_TTL) return;
    this.wanted = ask.sha ?? null;
    const repo = ask.repo;
    // render() calls this, and selecting re-renders, which a render may not ask for: do it right after.
    cx.spawn(async (cx) => {
      await cx.sleep(0);
      if (repo && repo !== (ask.from ? this.manual : this.manual ?? this.root)) this.choose(repo, cx); // the repo first (a hand-over always counts as picked by hand); its load reveals the commit
      else if (!this.loading) this.reveal(cx);
      cx.notify();
    });
  }

  // Selects the wanted commit, loading older history until it shows up.
  reveal(cx) {
    const sha = this.wanted;
    if (!sha || (this.loading && this.again)) return; // a reload is queued (another repo, or older history): it asks again
    const i = this.index.get(sha);
    if (i !== undefined) {
      this.wanted = null;
      if (this.note && !this.note.ok) this.note = null; // an earlier "not in the loaded history"
      this.center(sha, cx);
    } else if (this.more && this.limit < GOTO_LIMIT) {
      this.limit *= 2; this.again = true; // load() reruns when the one in flight ends
      if (!this.loading) { this.again = false; this.load(cx); }
    } else if (this.root) {
      this.wanted = null;
      this.note = { ok: false, text: `Commit ${sha.slice(0, 8)} is not in the loaded history` };
    }
  }

  // Selects a loaded commit and puts its row in the middle of the list. Selecting opens the
  // details, which shrinks the list, and the graph may be in a tab that is not showing yet, so
  // this asks again until the list reports the row in the middle (for up to 10 seconds).
  center(hash, cx) {
    const at = () => this.index.get(hash);
    const put = () => { const i = at(); if (i !== undefined) this.scroll.scroll_to_item(i, "center"); };
    const centred = () => {
      const i = at(), view = this.scroll.viewport_size().height, all = this.scroll.content_size().height;
      if (i === undefined || !(view > 0)) return false;
      const want = Math.min(Math.max((i + 0.5) * ROW - view / 2, 0), Math.max(0, all - view));
      return Math.abs(Math.abs(this.scroll.offset().y) - want) <= ROW;
    };
    this.select(hash, cx, true);
    put();
    const turn = this.centering = (this.centering ?? 0) + 1;
    cx.spawn(async (cx) => {
      for (let k = 0, held = 0; k < 125 && held < 3; k++) {
        await cx.sleep(80);
        if (this.centering !== turn || this.sel !== hash) return;
        if (centred()) held++; else { held = 0; put(); cx.notify(); }
      }
    });
  }

  matches(c) { return !this.query || c.find.includes(this.query); }

  // Moves the selection to the next (or previous) commit, or the next one matching the find text.
  jump(step, cx) {
    if (!this.rows.length) return;
    const from = this.sel ? this.index.get(this.sel) ?? -1 : -1, n = this.rows.length;
    for (let k = 1; k <= n; k++) {
      const i = this.query ? ((from + step * k) % n + n) % n : from + step * k;
      if (i < 0 || i >= n) return;
      if (!this.matches(this.rows[i])) continue;
      this.scroll.scroll_to_item(Math.max(0, i - 3));
      this.select(this.rows[i].hash, cx, true);
      return;
    }
  }

  palette(t) { return [t.ansi4, t.ansi2, t.ansi3, t.ansi5, t.ansi6, t.ansi1, t.ansi12, t.ansi10, t.ansi11, t.ansi13, t.ansi14, t.ansi9]; }

  // The graph column's width for that many lanes.
  graphWidth(lanes) { return Math.max(GRAPH_MIN, lanes * LANE + PAD); }

  // As wide as the graph column, or as the widest row on screen (`lanes`) when that has more
  // lanes, so no row's lanes are clipped and every row's text starts at the same place.
  graph(c, t, colors, lanes, selected) {
    const width = this.graphWidth(Math.max(lanes, c.lanes));
    const x = (lane) => PAD + lane * LANE, paint = (color) => color < 0 ? t.dim : colors[color % colors.length];
    const groups = new Map();
    for (const seg of c.segs) {
      const color = paint(seg.color);
      if (!groups.has(color)) groups.set(color, []);
      groups.get(color).push(seg);
    }
    let cell = div().w(width).h(ROW).flex_none().relative();
    for (const [color, segs] of groups) {
      let path = PathBuilder.stroke(LINE);
      for (const s of segs) {
        const x0 = x(s.x0), x1 = x(s.x1), y0 = s.y0 * ROW, y1 = s.y1 * ROW;
        path = path.move_to(x0, y0);
        path = path.line_to(x1, y1); // a lane change slants across its half of the row, then the lane goes straight
      }
      cell = cell.child(window.paint_path(path.build(), color).absolute().top(0).left(0).size_full());
    }
    const hollow = c.hash === WORKTREE || c.hash === this.head, color = paint(c.color);
    const dot = selected ? DOT + 4 : DOT; // the selected commit's dot is larger
    const ring = dot + 2 * GAP; // background-colored, drawn over the lines, so they stop short of the dot
    return cell.child(div().absolute().left(x(c.col) - ring / 2).top(ROW / 2 - ring / 2).w(ring).h(ring).rounded(ring / 2).bg(t.background)
      .flex().items_center().justify_center()
      .child(div().w(dot).h(dot).flex_none().rounded(dot / 2).bg(hollow ? t.background : color).border(hollow ? 1.5 : 0).border_color(color)));
  }

  // `max`: the widest this badge may be. A narrow row shares one budget among its badges, so the subject keeps room.
  badge(ref, t, color, max = 220) {
    const tint = ref.kind === "tag" ? t.ansi3 : ref.kind === "remote" ? t.muted : color;
    // An outline only; the checked-out branch alone is filled.
    return div().flex_shrink(1).min_w(0).max_w(max).truncate().px(5).h(16).flex().items_center().rounded(4).text_size(10)
      .border_1().border_color(tint).when(ref.head, (e) => e.bg(tint)).text_color(ref.head ? t.background : t.foreground)
      .when(ref.head && ref.kind !== "head", (e) => e.font_semibold())
      .child(ref.name);
  }

  row(c, t, colors, narrow, tiny, lanes) {
    const selected = this.sel === c.hash, working = c.hash === WORKTREE;
    const color = c.color < 0 ? t.dim : colors[c.color % colors.length];
    return h_flex().id(`commit-${c.hash}`).w_full().h(ROW).flex_none().items_center().gap(8).pr(12).cursor_pointer()
      .border_l(3).border_color(MARK + (selected ? "" : "00")) // every row keeps the bar's width, so text never shifts
      .when(selected, (e) => e.bg(MARK + "40")).when(!this.matches(c), (e) => e.opacity(0.3)).hover((s) => s.bg(t.hover))
      .child(this.graph(c, t, colors, lanes, selected))
      .when(!narrow, (e) => e.child(div().w(W_HASH).flex_none().text_size(11).text_color(t.muted).font_family(settings().font_family ?? "JetBrains Mono").child(working ? "" : c.hash.slice(0, 7))))
      .child(h_flex().flex_1().min_w(0).gap(6).items_center().overflow_hidden()
        .children(c.refs.map((ref) => this.badge(ref, t, color, narrow ? Math.max(40, Math.floor((tiny ? BADGES_TINY : BADGES_NARROW) / c.refs.length)) : 220)))
        .child(div().flex_1().min_w(0).truncate().when(working, (e) => e.text_color(t.muted)).child(c.subject)))
      .when(!narrow, (e) => e.child(div().w(W_AUTHOR).flex_none().truncate().text_color(t.muted).child(c.author)))
      .when(!tiny, (e) => e.child(div().w(W_DATE).flex_none().text_size(12).text_color(t.muted).child(working ? "" : when(c.at))));
  }

  // The column titles above the list. Each sits over its column: the same widths, gap and edges as a row.
  columns(t, narrow, tiny, lanes) {
    return h_flex().w_full().h(COLS).flex_none().items_center().gap(8).pl(3).pr(12).border_b(1).border_color(t.border).text_size(11).text_color(t.dim)
      .child(div().w(this.graphWidth(lanes)).flex_none().pl(PAD - DOT / 2).child("Graph"))
      .when(!narrow, (e) => e.child(div().w(W_HASH).flex_none().child("Commit")))
      .child(div().flex_1().min_w(0).child("Description"))
      .when(!narrow, (e) => e.child(div().w(W_AUTHOR).flex_none().child("Author")))
      .when(!tiny, (e) => e.child(div().w(W_DATE).flex_none().child("Date")));
  }

  // How a button shows while an action runs: `{ wait, spin }`. `keys` are the actions the button is for, `item` the ref it is on:
  // the one pressed (same key, item and repo) spins instead of greying out and has no `wait`; every other button gets `wait`,
  // its tooltip (no hover, presses ignored). With nothing running both are empty. A button for no action passes no keys.
  pressed(keys = [], item = null) {
    const r = this.running;
    if (!r) return { wait: null, spin: false };
    if (keys.includes(r.key) && r.item === item && r.root === this.root) return { wait: null, spin: r.shown };
    return { wait: `Wait for ${r.name} to finish`, spin: false };
  }

  // `state` is pressed()'s answer: `spin` swaps in the spinner before the label (which is then the running word, always wider
  // than the idle one), `wait` greys the button out.
  button(id, label, t, action, state = null) {
    const spinning = Boolean(state?.spin), wait = state?.wait ?? null;
    return div().id(id).h(26).px(10).flex().flex_none().whitespace_nowrap().items_center().justify_center().rounded(6).border_1().border_color(t.border).text_size(12).text_color(t.muted)
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .when(Boolean(wait), (e) => e.opacity(0.4).tooltip(wait))
      .when(!wait, (e) => e.cursor_pointer().hover((s) => s.bg(t.hover)).on_click(action))
      .child(spinning ? h_flex().gap(6).items_center().child(this.spinner(t)).child(label) : label);
  }

  // A boundary to drag: "row" is the one between the list and Details, "col" the one between Commit info
  // and the diff side by side, "stack" the one between them when stacked (Commit info above the diff).
  // `now` is the size it sets, as drawn. The view's root follows the drag.
  grip(axis, now, t) {
    const row = axis !== "col", active = this.drag?.axis === axis;
    return div().id(`gg-grip-${axis}`).flex_none()
      .when(row, (e) => e.w_full().h(GRIP).border_t(1).cursor_row_resize())
      .when(!row, (e) => e.h_full().w(GRIP).border_l(1).cursor_col_resize())
      .border_color(active ? t.accent : t.border).when(active, (e) => e.bg(t.hover)).hover((s) => s.bg(t.hover))
      .on_mouse_down("left", (e, cx) => {
        this.drag = { axis, at: row ? e.position.y : e.position.x, from: now };
        cx.stop_propagation(); cx.notify();
      });
  }

  // The spinner of a running action: Lucide's loader-circle, turned natively (no re-render).
  spinner(t) {
    return svg(`${ICONS}/loader-circle.svg`).size(14).flex_none().text_color(t.muted).spin(800);
  }

  // A square button showing only an icon; its name shows as a tooltip on hover.
  // `off` greys it out and ignores presses; the tooltip still shows.
  // `color` overrides the icon's colour (the red Delete button, which stays red when greyed out).
  // `o`: `on` (accent colour), `off` (greyed out on its own), `color`, `state` (pressed()'s answer: wait greys it out with its tooltip, spin).
  iconButton(id, icon, tip, t, action, o = {}) {
    const { on = false, color = null, state = null } = o, off = Boolean(o.off || state?.wait), spinning = Boolean(state?.spin);
    tip = state?.wait ?? tip;
    return div().id(id).size(SLOT).flex().flex_none().items_center().justify_center().rounded(6).border_1().border_color(t.border)
      .tooltip(tip).on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .when(off, (e) => e.opacity(0.4)).when(!off, (e) => e.cursor_pointer().hover((s) => s.bg(t.hover)).on_click(action))
      .child(spinning ? this.spinner(t) : svg(`${ICONS}/${icon}.svg`).size(14).flex_none().text_color(color ?? (on ? t.accent : t.muted)));
  }

  // The Push / Publish button for the current branch (state from load(), see pushState in git.js). In a wide Tab it
  // shows an icon and a word, narrow or in the Side panel only the icon. Greyed out with the reason as tooltip when there is nothing to push to.
  pushButton(t, icons) {
    // A state read for another repo (a menu switch is still loading) counts as none.
    const p = this.push && this.push.root === this.root ? this.push : { kind: "off", reason: "", publish: false };
    const publish = p.kind === "publish" || (p.kind === "off" && p.publish);
    const word = publish ? "Publish" : "Push";
    const state = this.pressed(["push", "publish"]);
    const tip = state.wait ?? (p.kind === "push" ? `Push ${p.branch} to ${p.target}` : p.kind === "publish" ? `Publish ${p.branch} to ${p.remote}` : p.reason);
    const off = p.kind === "off" || Boolean(state.wait);
    // Publish names the branch by its full ref and ends the options with `--`, so no name reads as an option or a `+` refspec.
    const ref = `refs/heads/${p.branch}`;
    const sent = (r) => (`${r.stderr}\n${r.stdout}`.includes("Everything up-to-date") ? "Everything up-to-date" : `Pushed ${p.branch} to ${p.target}`);
    const press = (_e, cx) => this.act(p.kind === "push" ? "push" : "publish", p.kind === "push" ? ["push"] : ["push", "-u", "--", p.remote, `${ref}:${ref}`], cx,
      p.kind === "push" ? sent : `Published ${p.branch} to ${p.remote}`);
    const icon = publish ? "cloud-upload" : "upload";
    const spinning = state.spin;
    if (icons) return this.iconButton("gg-push", icon, tip, t, press, { off, state });
    return h_flex().id("gg-push").h(26).px(10).gap(6).flex_none().whitespace_nowrap().items_center().justify_center().rounded(6).border_1().border_color(t.border)
      .text_size(12).text_color(t.muted).tooltip(tip).on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .when(off, (e) => e.opacity(0.4)).when(!off, (e) => e.cursor_pointer().hover((s) => s.bg(t.hover)).on_click(press))
      .child(spinning ? this.spinner(t) : svg(`${ICONS}/${icon}.svg`).size(14).flex_none().text_color(t.muted))
      .child(spinning ? this.running.verb : word);
  }

  // The switch button: a Tab moves to the Side panel, the Side panel copy moves back to a Tab. In a Tab it is
  // greyed out until the person's layout has a git-graph child in `panel-body`.
  switcher(t) {
    const state = this.pressed();
    if (this.side()) return this.iconButton("gg-switch", "panel-right-close", "Move to a Tab", t, (_e, cx) => this.move(cx), { state });
    const { panel, own } = this.sidePanel(), ready = Boolean(panel && own);
    return this.iconButton("gg-switch", "panel-right", ready ? "Move to the Side panel" : "Set up the Side panel first (see README)", t, (_e, cx) => this.move(cx), { off: !ready, state });
  }

  // Shows a sentence in the header's message place for a few seconds.
  tell(text, cx) {
    const note = this.note = { ok: false, text };
    cx.spawn(async (cx) => { await cx.sleep(6000); if (this.note === note) { this.note = null; cx.notify(); } });
    cx.notify();
  }

  // This copy's own pane, for the switch button, which closes it: the focused Git Graph pane, else the only one in
  // the space's shown tab. null when it cannot be told, so the wrong pane is never closed.
  ownPane() {
    const copies = panes().filter((p) => p.mod === "git-graph"), f = focused();
    const hit = copies.find((p) => p.pane === f?.pane);
    if (hit) return hit;
    const shownTab = this.space()?.tabs.find((tab) => tab.active), here = copies.filter((p) => p.tab === shownTab?.id);
    return here.length === 1 ? here[0] : null;
  }

  // The switch button's action. The hand-over (space, repo, selected commit) is written first, the move is made
  // next, and a Tab closes itself last: an instance that closes drops its commands that have not gone out yet.
  move(cx) {
    const space = this.space();
    if (!space) return;
    const side = this.side(), at = Date.now();
    const handOver = (to) => {
      if (this.sel || this.root) setShared(GOTO, { space: space.id, sha: this.sel, repo: this.root, from: side ? "side" : "tab", at });
      this.asked = at; // this copy does not take its own hand-over back
      const all = shared(PLACE);
      setShared(PLACE, { ...(all && typeof all === "object" ? all : {}), [space.id]: to });
    };
    if (side) { // back to a Tab: a new tab in this space, then the right column folds away; this copy stays
      handOver("tab");
      run("tab.new", { name: "git graph", mod: "git-graph", space: space.id, props: { space: space.id } });
      run("layout.hide", { id: "panel" });
      return;
    }
    const { panel, body, own: target } = this.sidePanel();
    if (!panel || !body || !target) return; // the button is greyed out then
    const mine = this.ownPane();
    if (!mine) { this.tell("Cannot tell which pane is this Git Graph; click inside it and try again", cx); return; }
    const alone = panes().filter((p) => p.tab === mine.tab).length === 1; // nothing else in its tab
    if (alone && space.tabs.length === 1) { this.tell("This is all this space has, so it stays here", cx); return; } // closing it would close the space
    handOver("side");
    run("layout.select", { stack: "panel-body", child: target.id });
    run("layout.show", { id: "panel" });
    // Only this pane goes; its tab goes with it only when it is all that tab has (what a lone pane's close does is not documented).
    const close = alone ? ["tab.close", { id: mine.tab }] : ["pane.close", { pane: mine.pane }];
    cx.spawn(async (cx) => { await cx.sleep(200); run(...close); });
  }

  // `lay` is { stacked, infoW, infoH }: side by side with Commit info `infoW` wide, or stacked with it `infoH` high.
  details(t, height, lay) {
    const { stacked, infoW, infoH } = lay;
    const d = this.detail, working = this.sel === WORKTREE, size = settings().font_size ?? 13, mono = settings().font_family ?? "JetBrains Mono";
    const line = Math.ceil(size * 1.8), char = size * 0.64, gutter = Math.ceil((this.gutter ?? 4) * char) + 2;
    const commit = this.rows[this.index.get(this.sel)];
    const info = v_flex().id("gg-info").flex_none().overflow_y_scroll().when(stacked, (e) => e.w_full().h(infoH)).when(!stacked, (e) => e.w(infoW).h_full());
    if (!d) return h_flex().h(height).flex_none().child(div().p(12).text_color(t.dim).child("Loading…"));
    let meta = v_flex().p(12).gap(4).border_b(1).border_color(t.border);
    if (!working) {
      meta = meta.child(h_flex().gap(8).items_center()
        .child(div().id("gg-hash").text_size(11).font_family(mono).text_color(t.accent).cursor_pointer()
          .on_click((_e, cx) => { cx.write_to_clipboard(d.hash); this.copied = d.hash; cx.notify(); }).child(d.hash))
        .child(div().text_size(10).text_color(t.dim).child(this.copied === d.hash ? "copied" : "click to copy")));
      meta = meta.child(div().text_size(12).text_color(t.muted).child(`${d.author} <${d.email}> · ${when(d.at)}`));
      if (d.committer && d.committer !== d.author) meta = meta.child(div().text_size(11).text_color(t.dim).child(`Committed by ${d.committer} · ${when(d.committed)}`));
      if (commit?.parents.length) meta = meta.child(h_flex().gap(6).text_size(11).text_color(t.dim).child("Parents:")
        .children(commit.parents.map((p) => div().id(`gg-parent-${p}`).font_family(mono).text_color(t.accent).cursor_pointer()
          .on_click((_e, cx) => { const i = this.index.get(p); if (i !== undefined) this.center(p, cx); }).child(p.slice(0, 7)))));
    }
    meta = meta.child(v_flex().pt(4).children(d.message.map((text, i) => div().when(i === 0, (e) => e.font_semibold()).min_h(18).child(text || " "))));
    let actions = null;
    if (!working) {
      // The button of the running action spins instead of greying out; `st` finds it by the action's key and the ref it is on.
      const idle = this.pressed(), st = (keys, item) => this.pressed(keys, item);
      actions = v_flex().p(12).gap(6).border_b(1).border_color(t.border);
      const info = this.remoteInfo();
      for (const ref of (commit?.refs ?? []).filter((r) => r.kind !== "head")) {
        const current = ref.kind === "branch" && ref.head;
        const item = `${ref.kind}:${ref.name}`, CO = ["checkout", "pull"], DEL = ["delete"];
        const target = ref.kind === "remote" ? ref.name.slice(ref.name.indexOf("/") + 1) : ref.name;
        actions = actions.child(h_flex().gap(6).items_center()
          .child(div().w(46).flex_none().text_size(11).text_color(t.dim).child(ref.kind))
          .child(div().flex_1().min_w(0).truncate().text_size(12).child(ref.name))
          // Fixed slots, so the icons line up from row to row whatever the name's length.
          .child(this.iconButton(`gg-copy-${ref.kind}-${ref.name}`, this.copied === ref.name ? "check" : "copy", this.copied === ref.name ? "Copied" : "Copy name", t,
            (_e, cx) => { cx.write_to_clipboard(ref.name); this.copied = ref.name; cx.notify(); }))
          .child(ref.kind !== "tag" && !current
            ? this.iconButton(`gg-checkout-${ref.kind}-${ref.name}`, "checkout", "Checkout", t, (_e, cx) => this.checkout(ref, target, cx), { state: st(CO, item) })
            : current
              ? div().id(`gg-current-${ref.name}`).size(SLOT).flex().flex_none().items_center().justify_center().tooltip("Current branch")
                .child(svg(`${ICONS}/check.svg`).size(14).flex_none().text_color(t.ansi2))
              : div().size(SLOT).flex_none())
          // The fourth slot: Delete on a branch row (greyed out on the current branch) and on a remote row (greyed out on its
          // remote's default branch, the one <remote>/HEAD points to); empty on a tag row.
          .child(ref.kind === "branch"
            ? this.iconButton(`gg-delete-${ref.name}`, "trash-2", current ? "Cannot delete the current branch" : "Delete branch", t, () => this.askDelete(ref), { off: current, color: t.ansi1, state: st(DEL, item) })
            : ref.kind === "remote" && splitRemote(ref.name, info.names)
              ? (() => {
                const def = info.refs.defaults.has(ref.name);
                return this.iconButton(`gg-delete-remote-${ref.name}`, "trash-2", def ? `Default branch of ${splitRemote(ref.name, info.names).remote}` : "Delete remote branch", t, () => this.askDelete(ref), { off: def, color: t.ansi1, state: st(DEL, item) });
              })()
              : div().size(SLOT).flex_none()));
      }
      const ask = this.pulling;
      if (ask) actions = actions.child(v_flex().p(8).gap(6).rounded(6).border_1().border_color(t.accent)
        .child(div().text_size(12).child(`Local ${ask.target} is ${ask.behind} commit${ask.behind === 1 ? "" : "s"} behind ${ask.name}. Pull to update it and switch to it?`))
        .child(h_flex().gap(6)
          .child(this.button("gg-pull-ok", "Pull and switch", t, (_e, cx) => this.pull(cx), idle))
          .child(this.button("gg-pull-cancel", "Cancel", t, (_e, cx) => { this.pulling = null; cx.notify(); }))));
      actions = this.naming
        ? actions.child(h_flex().gap(6).items_center()
          .child(div().id("gg-name").flex_1().min_w(0).h(26).px(8).flex().items_center().rounded(6).border_1().border_color(t.accent).cursor_text()
            .on_mouse_down("left", (_e, cx) => cx.stop_propagation()).child(Input.new(this.name).h_full().text_size(12).text_color(t.foreground)))
          .child(this.button("gg-create", `Create ${this.naming}`, t, (_e, cx) => this.create(cx), idle))
          .child(this.button("gg-cancel", "Cancel", t, (_e, cx) => { this.naming = null; this.name.set_value(""); cx.notify(); })))
        : actions.child(h_flex().gap(6)
          .child(this.iconButton("gg-new-branch", "branch-plus", "New branch here", t, (_e, cx) => { this.naming = "branch"; this.name.focus(); cx.notify(); }, { state: st(["branch"]) }))
          .child(this.iconButton("gg-new-tag", "tag-plus", "New tag here", t, (_e, cx) => { this.naming = "tag"; this.name.focus(); cx.notify(); }, { state: st(["tag"]) })));
    }
    let files = v_flex().p(6).children(d.files.map((f) => {
      const parts = f.path.split("/"), name = parts.pop();
      return h_flex().id(`gg-file-${f.path}`).h(26).flex_none().px(8).gap(8).items_center().rounded(6).cursor_pointer()
        .when(this.file === f.path, (e) => e.bg(t.selected)).hover((s) => s.bg(t.hover)).on_click((_e, cx) => this.pick(f, cx))
        .child(div().w(12).flex_none().text_size(11).text_color(f.status === "A" ? t.ansi2 : f.status === "D" || f.status === "U" ? t.ansi1 : t.blocked).child(f.status))
        .child(h_flex().flex_1().min_w(0).child(div().flex_shrink(1).min_w(0).truncate().text_color(t.dim).child(parts.length ? parts.join("/") + "/" : "")).child(div().flex_none().max_w(240).truncate().child(name)))
        .when(f.add > 0, (e) => e.child(div().flex_none().text_size(11).text_color(t.ansi2).child(`+${f.add}`)))
        .when(f.del > 0, (e) => e.child(div().flex_none().text_size(11).text_color(t.ansi1).child(`−${f.del}`)));
    }));
    if (!d.files.length) files = files.child(div().p(8).text_color(t.dim).child("No changed files"));
    const diffRow = ({ kind, number, text }) => kind === "@"
      ? div().w_full().px(12).h(line).flex_none().truncate().bg(t.raised).text_color(t.dim).child(text)
      : h_flex().w_full().h(line).flex_none().gap(10).when(kind === "+", (e) => e.bg(t.ansi2 + "18")).when(kind === "-", (e) => e.bg(t.ansi1 + "18"))
        .child(div().w(gutter).flex_none().text_right().text_color(t.dim).child(number === undefined ? "" : String(number)))
        .child(div().flex_1().min_w(0).truncate().child(text));
    const rows = this.diff;
    return (stacked ? v_flex() : h_flex()).h(height).flex_none()
      .child(info.child(meta).when(Boolean(actions), (e) => e.child(actions)).child(files))
      .child(stacked ? this.grip("stack", infoH, t) : this.grip("col", infoW, t))
      .child(v_flex().flex_1().min_w(0).min_h(0).when(!stacked, (e) => e.h_full()).when(stacked, (e) => e.w_full())
        .child(h_flex().h(28).flex_none().px(12).gap(8).items_center().border_b(1).border_color(t.border).text_size(11).text_color(t.muted)
          .child(div().flex_1().min_w(0).truncate().child(this.file ?? "Select a file to view its changes"))
          .child(this.button("gg-close", "Close", t, (_e, cx) => { this.close(); cx.notify(); })))
        .child(div().flex_1().min_h(0).relative().font_family(mono).text_size(size)
          .child(div().id("gg-diff-x").size_full().overflow_x_scrollbar()
            .child(div().w_full().min_w(Math.max(300, (this.longest ?? 0) * char + gutter + 30)).h_full()
              .child(v_virtual_list("gg-diff", rows.length, line, (i) => String(i), (range) => rows.slice(range.start, range.end).map(diffRow)).size_full())))
          .child(Scrollbar.vertical("gg-diff").viewport_from_layout().absolute().inset_0())));
  }

  // The width the one-row header needs for what it shows now, estimated (text cannot be measured): the padding, every
  // child that does not shrink at its own width, the find box at its least, and the gaps. The message shrinks to nothing
  // and "N found" comes and goes while typing, so one gap and the count's width are always kept for them.
  headerNeed(tiny, isDefault) {
    const text = (s, per) => { let n = 0; for (const ch of String(s)) n += ch.codePointAt(0) > 0x2e7f ? 2 : 1; return Math.ceil(n * per); };
    const word = (s, spin = false) => text(s, 7) + 22 + (spin ? 20 : 0); // a button(): 10px padding each side, the border, the spinner and its gap
    const side = this.side();
    const menu = Math.min(260, text(this.root ? this.label(this.root) : "No repository", 7) + 32);
    const def = !(this.root && this.where?.space) ? 0 : tiny || side ? SLOT : word(isDefault ? "Unset default" : "Set default");
    const pill = this.root ? Math.min(220, text(this.branch ?? "detached HEAD", 6.5) + 14) : 0;
    const p = this.push && this.push.root === this.root ? this.push : { kind: "off", publish: false };
    const pushing = this.pressed(["push", "publish"]).spin, fetching = this.pressed(["fetch"]).spin, refreshing = Boolean(this.refreshing?.shown);
    const buttons = side ? 4 * SLOT
      : word(this.opening ? "Opening…" : "Terminal") + word(fetching ? this.running.verb : "Fetch", fetching)
        + word(pushing ? this.running.verb : p.kind === "publish" || (p.kind === "off" && p.publish) ? "Publish" : "Push", true) // its icon takes the spinner's room
        + word(refreshing ? "Refreshing…" : "Refresh", refreshing);
    // The children and the 10px gaps between them: the menu, Set default and the branch pill when shown, the spacer, the
    // message, the count, the find box, the four buttons and the switch button.
    const shown = [menu, def, pill].filter((w) => w > 0);
    const children = shown.length + 8;
    return 28 + shown.reduce((a, b) => a + b, 0) + HEADER_COUNT + HEADER_FIND + buttons + SLOT + 10 * (children - 1) + HEADER_SLACK;
  }

  // The bar above the column titles. One row when it fits (`two` false). Two rows when narrow or when one row would not
  // fit: the Repo menu and buttons (icons only) on the first, the find box and the other labels on the second.
  // Tiny: the Default repo button is an icon too. In the Side panel Terminal, Fetch, Push/Publish, Refresh and Set default are icons at every width
  // (still one row when that fits).
  header(t, { two, tiny, width, status, found, isDefault }) {
    // Narrow first row: the Select around the repo menu does not shrink, so the menu gets what is left beside the
    // five icon buttons of this row (Terminal, Fetch, Push, Refresh, switch; padding 28,
    // six gaps of 8: the spacer has one on each side), or the buttons are pushed out.
    const menuMax = Math.max(60, Math.min(260, width - 28 - 5 * SLOT - 6 * 8));
    const defaultBtn = !(this.root && this.where?.space) ? null : tiny || this.side()
      ? this.iconButton("gg-default", "star", isDefault ? "Unset default" : "Set default", t, (_e, cx) => this.toggleDefault(cx), { on: isDefault })
      : this.button("gg-default", isDefault ? "Unset default" : "Set default", t, (_e, cx) => this.toggleDefault(cx));
    const branch = () => div().flex_none().max_w(220).truncate().px(6).py(1).rounded(4).border_1().border_color(t.border).text_size(11).text_color(t.muted).child(this.branch ?? "detached HEAD");
    const note = !status ? null : div().flex_shrink(1).min_w(0).max_w(420).truncate().text_size(11).text_color(status.muted ? t.muted : status.ok ? t.ansi2 : t.ansi1).child(status.text);
    const count = found === null ? null : div().flex_none().text_size(11).text_color(t.dim).child(`${found} found`);
    const find = (wide) => div().id("gg-find").flex_shrink(1).h(28).px(10).flex().items_center().rounded(7).border_1().border_color(this.typing ? t.accent : t.border).cursor_text()
      .when(wide, (e) => e.w(280).min_w(HEADER_FIND)).when(!wide, (e) => e.flex_1().min_w(60))
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation()).child(Input.new(this.input).h_full().text_size(12).text_color(t.foreground));
    const terminal = (icons) => icons
      ? this.iconButton("gg-terminal", "terminal", this.opening ? "Opening…" : "Terminal", t, (_e, cx) => this.terminal(cx))
      : this.button("gg-terminal", this.opening ? "Opening…" : "Terminal", t, (_e, cx) => this.terminal(cx));
    const fetchState = this.pressed(["fetch"]);
    const pressFetch = (_e, cx) => this.act("fetch", ["fetch", "--all", "--prune", "--no-prune-tags"], cx, "Fetched");
    const fetch = (icons) => icons
      ? this.iconButton("gg-fetch", "download", "Fetch", t, pressFetch, { state: fetchState })
      : this.button("gg-fetch", fetchState.spin ? this.running.verb : "Fetch", t, pressFetch, fetchState);
    const pushBtn = (icons) => this.pushButton(t, icons);
    const refreshing = Boolean(this.refreshing?.shown);
    const refresh = (icons) => icons
      ? this.iconButton("gg-refresh", "refresh", refreshing ? "Refreshing…" : "Refresh", t, (_e, cx) => this.refresh(cx), { state: { wait: null, spin: refreshing } })
      : this.button("gg-refresh", refreshing ? "Refreshing…" : "Refresh", t, (_e, cx) => this.refresh(cx), { wait: null, spin: refreshing });
    if (!two) {
      return h_flex().h(HEADER).flex_none().px(14).gap(10).items_center().border_b(1).border_color(t.border)
        .child(this.picker(t))
        .when(Boolean(defaultBtn), (e) => e.child(defaultBtn))
        .when(Boolean(this.root), (e) => e.child(branch()))
        .child(div().flex_1())
        .when(Boolean(note), (e) => e.child(note))
        .when(Boolean(count), (e) => e.child(count))
        .child(find(true)).child(terminal(this.side())).child(fetch(this.side())).child(pushBtn(this.side())).child(refresh(this.side())).child(this.switcher(t));
    }
    return v_flex().w_full().flex_none().border_b(1).border_color(t.border)
      .child(h_flex().h(HEADER).w_full().flex_none().px(14).gap(8).items_center().overflow_hidden()
        .child(this.picker(t, menuMax)).child(div().flex_1())
        .child(terminal(true)).child(fetch(true)).child(pushBtn(true)).child(refresh(true)).child(this.switcher(t)))
      .child(h_flex().h(HEADER2).w_full().flex_none().px(14).gap(8).items_center().overflow_hidden().pb(6)
        .child(find(false))
        .when(Boolean(count), (e) => e.child(count))
        .when(Boolean(defaultBtn), (e) => e.child(defaultBtn))
        .when(Boolean(this.root), (e) => e.child(branch().flex_shrink(1).min_w(0).max_w(tiny ? 100 : 140)))
        .when(Boolean(note), (e) => e.child(note.max_w(tiny ? 120 : 200))));
  }

  // The repo menu in the header: the candidates as paths under the space's folder, the current one marked.
  picker(t, max = 260) {
    const list = [...this.repos];
    if (this.root && !list.includes(this.root)) list.push(this.root);
    const trigger = h_flex().id("gg-repo").track_focus(this.menuTrigger).h(26).max_w(max).flex_shrink(1).min_w(0).px(8).gap(6).items_center().rounded(6)
      .border_1().border_color(this.menu ? t.accent : t.border).text_size(12).text_color(t.foreground).cursor_pointer()
      .hover((s) => s.bg(t.hover)).on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      // The Select opens and closes on keys only; a press on the trigger is ours. A press that the Select has
      // just closed the menu for (it counts as one outside the list) must not open it again.
      .on_click((_e, cx) => { if (Date.now() - (this.menuClosed ?? 0) > 250) this.menu = !this.menu; cx.notify(); })
      .child(div().flex_1().min_w(0).truncate().child(this.root ? this.label(this.root) : "No repository"))
      .child(div().flex_none().text_size(10).text_color(t.dim).child("▾"));
    const item = (path) => div().id(`gg-repo-${path}`).w_full().flex_none().h(26).px(10).flex().items_center().truncate().text_size(12).cursor_pointer()
      .text_color(path === this.root ? t.accent : t.foreground).when(path === this.root, (e) => e.font_semibold())
      .hover((s) => s.bg(t.hover)).on_click((_e, cx) => this.choose(path, cx)).child(this.label(path));
    const content = v_flex().id("gg-repo-list").track_focus(this.menuFocus).min_w(220).max_w(520).max_h(320).py(4).rounded(8).border_1().border_color(t.border).bg(t.background).shadow_md()
      .overflow_y_scroll()
      .children(list.map(item))
      .when(this.capped, (e) => e.child(div().w_full().flex_none().h(26).px(10).flex().items_center().text_size(12).text_color(t.dim).child(`Limit reached (${SCAN_MAX} repos)`)));
    return Select.new("gg-repo-select").accessibility_label("Repo").open(this.menu)
      .track_focus(this.menuTrigger).content_focus_handle(this.menuFocus)
      .on_open_change((open, cx) => { if (!open && this.menu) this.menuClosed = Date.now(); this.menu = open; cx.notify(); }) // Enter, the down arrow, Escape
      .child(Popup.new("gg-repo-popup", trigger).anchor("top_left").when(this.menu, (e) => e.content(content)));
  }

  render(cx) {
    if (props()?.dialog) return this.deleteDialog();
    const t = theme(), colors = this.palette(t), zoom = Number(settings()?.zoom) || 1;
    const shown = this.shown();
    // Follows its space: a terminal there moving to another repo moves the graph too.
    if (!checking()) {
      const moved = this.relocate();
      if (!shown) { if (moved.scan) this.rescan = true; if (moved.load || moved.scan) this.stale = true; } // read nothing while hidden
      else {
        if (moved.scan) this.scan(cx);
        if (moved.load || moved.scan) this.load(cx);
      }
      if (shown && this.stale) { // changes (or a move) while hidden: catch up once
        this.stale = false;
        if (this.rescan) { this.rescan = false; this.scan(cx); }
        this.load(cx);
      }
      this.request(cx);
      this.takeDelete(cx);
      this.flushClose(cx);
    }
    const width = (this.size?.width ?? (this.side() ? 0 : 900)) / zoom, height = (this.size?.height ?? 600) / zoom, narrow = width < NARROW, tiny = width < TINY;
    // The two boundaries start where they always were and stay where they are dragged to: the
    // Details keep their share of the height, the Commit info column its width.
    const isDefault = Boolean(this.root) && this.defaults()[this.where?.space] === this.root;
    // Two header rows when narrow, and also when the one row would not fit what it shows, or its buttons are pushed out.
    const two = narrow || width < this.headerNeed(tiny, isDefault);
    const headerH = two ? HEADER + HEADER2 : HEADER;
    const body = height - headerH - COLS;
    // The graph column is as wide as the history's widest row, up to GRAPH_LANES lanes; only rows
    // with more lanes on screen push their text further right than the titles.
    const graphLanes = Math.min(this.widest, GRAPH_LANES);
    const detailHeight = this.sel ? Math.max(180, Math.min(Math.round(body * (this.split ?? SPLIT)), body - 3 * ROW)) : 0;
    const listHeight = Math.max(60, body - detailHeight);
    const infoW = this.infoW === undefined ? INFO_W : Math.max(INFO_MIN, Math.min(this.infoW, width - GRIP - DIFF_MIN));
    // Narrow: Commit info above the diff instead of beside it.
    const innerH = detailHeight - GRIP - 1;
    const infoH = this.infoH === undefined ? Math.round(innerH * 0.45) : Math.max(STACK_MIN, Math.min(this.infoH, innerH - GRIP - STACK_MIN));
    const lay = { stacked: narrow, infoW, infoH };
    const count = this.rows.length + (this.more ? 1 : 0);
    const r = this.running, elsewhere = r && this.root !== r.root, repo = r?.root.split("/").filter(Boolean).pop(), verb = r?.verb.slice(0, -1);
    const going = !r?.shown ? null : { ok: true, muted: true, text: r.still ? `Still ${r.verb[0].toLowerCase()}${r.verb.slice(1, -1)}${elsewhere ? ` in ${repo}` : ""}… (waiting for credentials? try the Terminal)` : elsewhere ? `${verb} in ${repo}…` : r.msg };
    const status = this.note ?? going ?? (this.missingDefault ? { ok: false, text: `Default repo not found: ${this.missingDefault}` } : null); // the last action's result, else the lost Default repo
    const found = this.query ? this.rows.filter((c) => this.matches(c)).length : null;
    return v_flex().id("git-graph").size_full().min_h(0).overflow_hidden().bg(t.background).text_color(t.foreground).text_size(13)
      .track_focus(this.handle)
      .on_size_change((size, cx) => { this.size = size; cx.notify(); })
      // Window-wide, so a drag keeps following the pointer after it leaves the boundary. Positions are window px.
      .on_window_mouse_move((e, cx) => {
        const d = this.drag;
        if (!d) return;
        if (e.pressed_button !== "left") { this.drag = null; cx.notify(); return; } // released outside the window
        if (d.axis === "row") this.split = Math.min(1, Math.max(0, (d.from - (e.position.y - d.at) / zoom) / Math.max(1, body)));
        else if (d.axis === "stack") this.infoH = d.from + (e.position.y - d.at) / zoom;
        else this.infoW = d.from + (e.position.x - d.at) / zoom;
        cx.notify();
      })
      .on_window_mouse_up("left", (_e, cx) => { if (this.drag) { this.drag = null; cx.notify(); } })
      .on_key_down((e, cx) => {
        if (e.key === "escape") { if (this.typing) { this.typing = false; this.handle.focus(); } else this.close(); cx.stop_propagation(); cx.notify(); }
        else if (this.typing) return;
        else if (e.key === "down" || e.key === "j") { this.jump(1, cx); cx.stop_propagation(); }
        else if (e.key === "up" || e.key === "k") { this.jump(-1, cx); cx.stop_propagation(); }
        else if (e.key === "/") { this.input.focus(); cx.stop_propagation(); }
        else if (e.key === "r") { this.refresh(cx); cx.stop_propagation(); }
      })
      .child(this.header(t, { two, tiny, width, status, found, isDefault }))
      .child(this.columns(t, narrow, tiny, graphLanes))
      .child(v_flex().h(listHeight).w_full().flex_none().relative()
        .when(count > 0, (e) => e
          .child(v_virtual_list("gg-rows", count, ROW, (i) => i < this.rows.length ? this.rows[i].hash : "more",
            (range) => {
              const out = [];
              let lanes = graphLanes;
              for (let i = range.start; i < range.end && i < this.rows.length; i++) lanes = Math.max(lanes, this.rows[i].lanes);
              for (let i = range.start; i < range.end; i++) {
                if (i < this.rows.length) out.push(this.row(this.rows[i], t, colors, narrow, tiny, lanes));
                else out.push(h_flex().id("gg-more").w_full().h(ROW).flex_none().justify_center().items_center().text_size(12).text_color(t.accent).cursor_pointer()
                  .hover((s) => s.bg(t.hover)).child(this.loading ? "Loading…" : `Load ${PAGE} more commits`));
              }
              return out;
            }).track_scroll(this.scroll).size_full()
            .on_item_click((key, cx) => {
              if (key === "more") { this.limit += PAGE; this.load(cx); }
              else { this.handle.focus(); this.select(key, cx); }
              cx.notify();
            }))
          .child(Scrollbar.vertical("gg-rows").viewport_from_layout().absolute().inset_0()))
        .when(count === 0, (e) => e.child(div().p(14).text_color(t.dim).child(this.error ?? (this.loading || this.stale ? "Loading history…" : this.root ? "No commits yet" : "No folder")))))
      .when(Boolean(this.sel), (e) => e.child(this.grip("row", detailHeight, t)).child(this.details(t, detailHeight - GRIP, lay)));
  }
}
