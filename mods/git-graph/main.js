// Git Graph: the repo's history as a lane graph, with a commit's details,
// changed files and diffs. It changes the repository only through its buttons:
// Fetch, Checkout (which offers a fast-forward pull when the local branch is behind
// its remote), New branch and New tag. None of those deletes or rewrites history.
// The Terminal button splits a terminal pane in the repo under the graph; what is typed there
// is up to the person.
//
// Open it as a tab or a pane: `tab.new {mod: "git-graph"}` or
// `pane.split {direction, mod: "git-graph", props: {folder}}`. Without a folder it shows the repo
// picked from its menu, else the space's Default repo, else the repo of its own space's terminals
// (`props: {space}` names the space).

import { View, div, svg, PathBuilder } from "gpui-kit";
import { v_flex, h_flex, InputState, Input, Scrollbar, v_virtual_list, VirtualListScrollHandle, Select, Popup } from "gpui-base";
import { spaces, panes, focused, props, exec, run, watchFolder, theme, settings, checking, nextCommand, shared, setShared, window as appWindow } from "herdr";

// Reads write nothing under .git, so the folder watch never wakes itself.
const READ = ["--no-optional-locks", "-c", "core.fsmonitor=false", "-c", "diff.autoRefreshIndex=false"];
const PAGE = 300, ROW = 24, LANE = 14, PAD = 10;
const LINE = 2, DOT = 7, GAP = 2; // the graph's line thickness, commit dot size, and the clear ring that keeps lines off a dot
const COLS = 24, GRAPH_MIN = 48, GRAPH_LANES = 10; // the column titles' height, the graph column's least width, and how many lanes it holds before rows widen it
const W_HASH = 62, W_AUTHOR = 120, W_DATE = 116; // the fixed columns
const WORKTREE = "WORKTREE";
const INFO_W = 420, SLOT = 26; // the commit details column, and one icon button's square
const GRIP = 5, HEADER = 42, SPLIT = 0.48; // a draggable boundary's thickness, the header's height, the details' share of the rest
const INFO_MIN = 240, DIFF_MIN = 240; // how narrow dragging may make the details column, and the diff beside it
const ICONS = "mods/git-graph";
const MARK = "#ffb86c"; // light orange: the selected row's bar and tint, the same in every theme
// Another mod asks a space's graph to show a commit: setShared(GOTO, { space, sha, at: Date.now() }).
const GOTO = "git-graph.goto", GOTO_LIMIT = 4800;
// The Default repo of each space, kept in Herdr's shared state: { [spaceId]: <the repo's root folder> }.
const DEFAULTS = "git-graph.defaults";
const US = "\x1f", RS = "\x1e";
// Candidate repos: how deep and how many the scan looks, and how long it waits (it counts 0.1s ticks).
const SCAN_DEPTH = 5, SCAN_MAX = 100, SCAN_TICKS = 100;
// Runs where the space is. Prints "#BASE<the folder's real path>", every folder under it that holds a
// `.git` (a folder or a file) as `./<repo>/.git`, and "#LIMIT" when it stopped waiting or found more than
// SCAN_MAX. It skips hidden folders and node_modules, goes into repos (submodules, ignored sub-repos) and
// writes nothing under .git.
const SCAN = [
  'cd "$1" 2>/dev/null || exit 1',
  'b=$(pwd -P)',
  'echo "#BASE$b"',
  't=$(mktemp) || exit 1',
  // Runs from inside the folder, so no pattern has to match its name. Each hit is written at once (-exec
  // printf, not -print), so a find that is killed on the way has still left what it found in the file.
  `find . -maxdepth ${SCAN_DEPTH + 1} \\( \\( -name node_modules -o -name '.*' \\) ! -name .git ! -path . -type d -prune \\) -o -name .git -exec printf '%s\\n' {} \\; -prune > "$t" 2>/dev/null &`,
  'p=$!; n=0',
  `while kill -0 $p 2>/dev/null && [ $n -lt ${SCAN_TICKS} ] && [ "$(wc -l < "$t" | tr -d ' ')" -le ${SCAN_MAX} ]; do sleep 0.1; n=$((n+1)); done`,
  'if kill -0 $p 2>/dev/null; then kill $p 2>/dev/null; echo "#LIMIT"; fi',
  `head -n ${SCAN_MAX + 1} "$t"`,
  'rm -f "$t"',
].join("\n");

const pad2 = (n) => String(n).padStart(2, "0");
function when(seconds) {
  const d = new Date(seconds * 1000);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

// "HEAD -> refs/heads/main, tag: refs/tags/v1, refs/remotes/origin/main"
function parseRefs(text) {
  const refs = [];
  for (let part of text.split(", ").filter(Boolean)) {
    let head = false;
    if (part.startsWith("HEAD -> ")) { head = true; part = part.slice(8); }
    if (part === "HEAD") refs.push({ kind: "head", name: "HEAD", head: true });
    else if (part.startsWith("tag: refs/tags/")) refs.push({ kind: "tag", name: part.slice(15) });
    else if (part.startsWith("refs/heads/")) refs.push({ kind: "branch", name: part.slice(11), head });
    else if (part.startsWith("refs/remotes/")) { if (!part.endsWith("/HEAD")) refs.push({ kind: "remote", name: part.slice(13) }); }
  }
  return refs;
}

// Gives every commit a lane and the line pieces its row draws. Lanes keep their
// slot from row to row, so a line only bends where a branch starts or ends.
// The newest commit takes the leftmost lane and its first-parent line stays there.
function layout(commits) {
  const lanes = []; // slot -> { hash: the commit this lane leads to, color }
  let colors = 0, widest = 1;
  const free = () => { const i = lanes.indexOf(null); return i < 0 ? lanes.length : i; };
  for (const c of commits) {
    const segs = [], incoming = [];
    lanes.forEach((lane, j) => { if (lane?.hash === c.hash) incoming.push(j); });
    const col = incoming.length ? incoming[0] : free();
    const working = c.hash === WORKTREE;
    const color = incoming.length ? lanes[col].color : working ? -1 : colors++;
    lanes.forEach((lane, j) => {
      if (!lane) return;
      if (lane.hash === c.hash) segs.push({ x0: j, y0: 0, x1: col, y1: 0.5, color: lane.color });
      else segs.push({ x0: j, y0: 0, x1: j, y1: 1, color: lane.color });
    });
    for (const j of incoming) lanes[j] = null;
    if (col >= lanes.length) lanes.push(null);
    c.parents.forEach((parent, n) => {
      const known = lanes.findIndex((lane) => lane?.hash === parent);
      // A first parent already waited for further right: this lane keeps going straight to it and
      // the other one bends in there, so the leftmost line (the newest commit's) never bends.
      if (known >= 0 && !(n === 0 && col < known)) { segs.push({ x0: col, y0: 0.5, x1: known, y1: 1, color: lanes[known].color }); return; }
      const slot = n === 0 ? col : free();
      const laneColor = n === 0 && !working ? color : colors++;
      lanes[slot] = { hash: parent, color: laneColor };
      segs.push({ x0: col, y0: 0.5, x1: slot, y1: 1, color: working ? -1 : laneColor });
    });
    while (lanes.length && lanes[lanes.length - 1] === null) lanes.pop();
    widest = Math.max(widest, lanes.length, col + 1);
    c.col = col; c.color = color; c.segs = segs;
    c.lanes = Math.max(col, ...segs.map((seg) => Math.max(seg.x0, seg.x1))) + 1; // how far right this row draws
  }
  return widest;
}

// Text draws a tab as nothing: pad each to the next 4-column stop.
const untab = (text) => text.replace(/[^\t]*\t/g, (s) => s.slice(0, -1).padEnd((s.length - 1) - (s.length - 1) % 4 + 4));

function diffRows(text) {
  const all = text.replace(/\n$/, "").split("\n"), first = all.findIndex((l) => l.startsWith("@@"));
  if (first < 0) return [{ kind: "", text: text.includes("Binary files") ? "Binary file · no text diff" : "No text diff available" }];
  let old = 0, next = 0;
  return all.slice(first, first + 3000).map((raw) => {
    const line = raw.length > 2000 ? raw.slice(0, 2000) + "… (line truncated)" : raw;
    const match = /^@@ -(\d+)(?:,\d+)? \+(\d+)/.exec(line);
    if (match) { old = +match[1]; next = +match[2]; return { kind: "@", text: line }; }
    const kind = line[0];
    if (kind === "-") return { kind, number: old++, text: untab(line.slice(1)) || " " };
    if (kind === "+") return { kind, number: next++, text: untab(line.slice(1)) || " " };
    if (kind === " ") { old++; return { kind, number: next++, text: untab(line.slice(1)) || " " }; }
    return { kind: "", text: line };
  });
}

export default class GitGraph extends View {
  init(_props, cx) {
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
    this.menuTrigger = cx.focus_handle(); this.menuFocus = cx.focus_handle();
    if (checking()) return;
    this.relocate();
    this.scan(cx); this.load(cx);
    cx.spawn(async (cx) => {
      for (;;) {
        const command = await nextCommand();
        if (command === "focus") this.handle.focus();
        cx.notify();
      }
    });
  }

  // The space this copy belongs to: the one given, else the one holding its tab.
  space() {
    const list = spaces(), given = props()?.space;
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
    const where = this.locate(), key = this.keyOf(where), scanKey = this.scanKeyOf(where);
    const moved = { load: key !== this.whereKey, scan: scanKey !== this.scanKey };
    this.where = where; this.whereKey = key; this.scanKey = scanKey;
    return moved;
  }

  // The Refresh button and `r`: looks for the repos again, reloads the history and starts the folder watch afresh.
  refresh(cx) {
    this.relocate(); this.stopWatch();
    this.scan(cx); this.load(cx); cx.notify();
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
        const found = [];
        let capped = false, real = base;
        if (base) {
          const r = await exec("sh", ["-c", SCAN, "sh", base], { on, timeout: 30000 }).catch(() => null);
          if (r?.code === 0) {
            for (const line of r.stdout.split("\n")) {
              if (line.startsWith("#BASE")) real = line.slice(5);
              else if (line === "#LIMIT") capped = true;
              else if (line.startsWith("./") && line.endsWith("/.git")) found.push(line.slice(1, -5));
            }
          }
        }
        // The scan's paths start at the folder. The repo above is added before the list is cut, so the menu never passes SCAN_MAX.
        const top = (real ?? "").replace(/\/$/, "");
        const down = found.map((rel) => top + rel || "/");
        const above = await this.repoAbove(where.folders, on);
        const extra = above && !down.includes(above) ? 1 : 0;
        if (down.length > SCAN_MAX - extra) { down.length = SCAN_MAX - extra; capped = true; }
        if (extra) down.push(above);
        this.repos = [...new Set(down)].sort((a, b) => a.localeCompare(b));
        this.capped = capped; this.realBase = real;
      } finally {
        this.scanning = false; this.scanEnd();
        if (this.scanAgain) { this.scanAgain = false; this.scan(cx); }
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
    if (!folders.length) { this.root = null; this.rows = []; this.error = "No folder"; return; }
    this.loading = true;
    cx.spawn(async (cx) => {
      try {
        let root = null, refused = null;
        if (this.manual) { // picked by hand; if it is not a repo any more (or never was), fall back to looking
          const top = await this.toplevel(this.manual, on);
          if (top === this.manual) root = top;
          else { refused = { ok: false, text: `Not a git repository: ${this.manual}` }; this.manual = null; }
        }
        // The space's Default repo comes next, if it is still one of the Candidate repos; if not, the header says so.
        const wantedDefault = this.manual || this.where.given ? null : this.defaults()[this.where.space];
        this.missingDefault = null;
        if (wantedDefault) {
          if (this.scanning) await this.scanned;
          if (this.repos.includes(wantedDefault)) root = wantedDefault; else this.missingDefault = wantedDefault;
        }
        if (!root) root = await this.repoAbove(folders, on);
        if (!root) {
          if (this.scanning) await this.scanned; // whether there is anything to pick from depends on the scan
          this.root = null; this.rows = []; this.index = new Map(); this.close();
          this.error = this.repos.length ? "Pick a repo from the menu" : "No git repository in this space";
          if (refused) this.note = refused;
          return;
        }
        const git = (args) => exec("git", [...READ, ...args], { cwd: root, on });
        if (root !== this.root) { this.close(); this.limit = PAGE; this.note = null; }
        if (refused) this.note = refused;
        this.root = root;
        const head = await git(["rev-parse", "--verify", "-q", "HEAD"]);
        const branch = await git(["symbolic-ref", "--short", "-q", "HEAD"]);
        this.head = head.code === 0 ? head.stdout.trim() : null;
        this.branch = branch.code === 0 ? branch.stdout.trim() : null;
        const commits = [];
        if (this.head) {
          const log = await git(["log", "HEAD", "--branches", "--tags", "--remotes", "--date-order", "--decorate=full",
            "-n", String(this.limit + 1), `--format=%H%x1f%P%x1f%an%x1f%at%x1f%D%x1f%s%x1e`]);
          if (log.code !== 0) throw new Error(log.stderr.trim());
          for (const record of log.stdout.split(RS)) {
            const [hash, parents, author, at, refs, subject] = record.replace(/^\n/, "").split(US);
            if (!subject && subject !== "") continue;
            commits.push({ hash, parents: parents ? parents.split(" ") : [], author, at: Number(at), refs: parseRefs(refs), subject });
          }
        }
        this.more = commits.length > this.limit;
        if (this.more) commits.length = this.limit;
        const status = await git(["status", "--porcelain=v1", "-z", "--no-renames", "--untracked-files=all"]);
        const changed = status.code === 0 ? status.stdout.split("\0").filter(Boolean) : [];
        this.changed = changed;
        if (changed.length) commits.unshift({ hash: WORKTREE, parents: this.head ? [this.head] : [], author: "", at: 0, refs: [], subject: `Uncommitted changes (${changed.length})` });
        for (const c of commits) c.find = `${c.subject}\n${c.author}\n${c.hash}\n${c.refs.map((r) => r.name).join("\n")}`.toLowerCase();
        this.widest = layout(commits);
        this.rows = commits; this.index = new Map(commits.map((c, i) => [c.hash, i])); this.error = null;
        this.reveal(cx);
        if (this.sel && !this.index.has(this.sel)) this.close();
        else if (this.sel === WORKTREE) this.select(WORKTREE, cx, true);
        this.watch(root, cx);
      } catch (e) { this.error = String(e); }
      finally {
        this.loading = false;
        if (this.again) { this.again = false; this.load(cx); }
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
          if (appWindow()?.visible === false) { this.stale = true; continue; }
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

  close() { this.sel = null; this.detail = null; this.file = null; this.diff = []; this.naming = null; this.pulling = null; }

  // Runs one git command that changes the repo, then reloads. The result shows in the header.
  // `next` ({ args, failed }) is a second command, run only if the first one worked.
  act(args, cx, done, next) {
    if (this.busy || !this.root) return;
    this.busy = true; this.note = null;
    const root = this.root, on = this.where.on;
    cx.spawn(async (cx) => {
      try {
        const said = (r) => (r.stderr || r.stdout).trim().split("\n").slice(0, 3).join(" · ");
        let r = await exec("git", args, { cwd: root, on, timeout: 120000 });
        if (r.code !== 0) this.note = { ok: false, text: said(r) };
        else if (!next) this.note = { ok: true, text: done };
        else {
          r = await exec("git", next.args, { cwd: root, on, timeout: 120000 });
          this.note = r.code === 0 ? { ok: true, text: done } : { ok: false, text: `${next.failed}: ${said(r)}` };
        }
      } catch (e) { this.note = { ok: false, text: String(e) }; }
      finally { this.busy = false; this.load(cx); cx.notify(); }
    });
    cx.notify();
  }

  // This copy's own pane, or undefined when it is not in one (a layout block).
  pane() {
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
    if (ref.kind !== "remote") { this.act(["switch", target], cx, `Switched to ${target}`); return; }
    if (this.busy || !this.root) return;
    const root = this.root, on = this.where.on, hash = this.sel;
    cx.spawn(async (cx) => {
      let behind = 0;
      try { // fails when there is no local branch of that name: a plain switch then creates it
        const r = await exec("git", [...READ, "rev-list", "--count", `refs/heads/${target}..refs/remotes/${ref.name}`], { cwd: root, on });
        if (r.code === 0) behind = Number(r.stdout.trim()) || 0;
      } catch { }
      if (this.sel !== hash) return;
      if (behind > 0) { this.naming = null; this.pulling = { name: ref.name, target, remote: ref.name.slice(0, ref.name.indexOf("/")), behind }; }
      else this.act(["switch", target], cx, `Switched to ${target}`);
      cx.notify();
    });
  }

  // Switches to the local branch, then fast-forwards it to its remote. Never merges or rebases.
  pull(cx) {
    const p = this.pulling;
    if (!p) return;
    this.pulling = null;
    this.act(["switch", p.target], cx, `Switched to ${p.target} and pulled ${p.name}`,
      { args: ["pull", "--ff-only", p.remote, p.target], failed: `Switched to ${p.target}, but the pull failed` });
  }

  create(cx) {
    const name = this.name.value().trim(), kind = this.naming, hash = this.sel;
    if (!name || !kind || !hash || hash === WORKTREE) return;
    this.naming = null; this.name.set_value(""); this.typing = false; this.handle.focus();
    this.act(kind === "tag" ? ["tag", "--", name, hash] : ["branch", "--", name, hash], cx, `Created ${kind} ${name}`);
  }

  select(hash, cx, keep = false) {
    if (!keep && this.sel === hash) { this.close(); cx.notify(); return; }
    const same = this.sel === hash, file = same ? this.file : null;
    this.sel = hash;
    if (!same) { this.detail = null; this.file = null; this.diff = []; this.naming = null; this.pulling = null; }
    const root = this.root, on = this.where.on, git = (args) => exec("git", [...READ, ...args], { cwd: root, on });
    cx.spawn(async (cx) => {
      try {
        let detail;
        if (hash === WORKTREE) {
          const stats = {};
          if (this.head) {
            const r = await git(["diff", "HEAD", "--numstat", "-z", "--no-renames"]);
            for (const entry of r.stdout.split("\0")) {
              const [a, d, ...parts] = entry.split("\t");
              if (parts.length) stats[parts.join("\t")] = { add: Number(a) || 0, del: Number(d) || 0 };
            }
          }
          const files = (this.changed ?? []).slice(0, 1000).map((entry) => {
            const xy = entry.slice(0, 2), path = entry.slice(3), fresh = xy === "??";
            const status = xy.includes("U") ? "U" : xy.includes("D") ? "D" : fresh || xy.includes("A") ? "A" : "M";
            return { path, status, fresh, ...(stats[path] ?? { add: 0, del: 0 }) };
          });
          detail = { hash, message: ["Uncommitted changes"], files };
        } else {
          const base = ["--root", "-r", "-m", "--first-parent", "--no-commit-id", "--no-renames", "-z"];
          const meta = await git(["show", "-s", `--format=%an%x1f%ae%x1f%at%x1f%cn%x1f%ct%x1f%B`, hash]);
          const names = await git(["diff-tree", ...base, "--name-status", hash]);
          const nums = await git(["diff-tree", ...base, "--numstat", hash]);
          if (meta.code !== 0) throw new Error(meta.stderr.trim());
          const [author, email, at, committer, committed, body] = meta.stdout.split(US);
          const stats = {};
          for (const entry of nums.stdout.split("\0")) {
            const [a, d, ...parts] = entry.split("\t");
            if (parts.length) stats[parts.join("\t")] = { add: Number(a) || 0, del: Number(d) || 0 };
          }
          const files = [], parts = names.stdout.split("\0");
          for (let i = 0; i + 1 < parts.length && files.length < 1000; i += 2) files.push({ path: parts[i + 1], status: parts[i][0], ...(stats[parts[i + 1]] ?? { add: 0, del: 0 }) });
          detail = { hash, author, email, at: Number(at), committer, committed: Number(committed), message: (body ?? "").replace(/\s+$/, "").split("\n"), files };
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
    const root = this.root, on = this.where.on, plain = ["--no-color", "--no-ext-diff", "--no-textconv"];
    let args;
    if (hash !== WORKTREE) args = ["show", "-m", "--first-parent", "--format=", ...plain, "--no-renames", hash, "--", file.path];
    else if (file.fresh || !this.head) args = ["diff", ...plain, "--no-index", "--", "/dev/null", file.path];
    else args = ["diff", "HEAD", ...plain, "--", file.path];
    this.file = file.path;
    const r = await exec("git", [...READ, ...args], { cwd: root, on });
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
    if (!ask?.sha || ask.at === this.asked) return;
    this.asked = ask.at;
    if (ask.space !== this.space()?.id || Date.now() - ask.at > 15000) return;
    this.wanted = ask.sha;
    // render() calls this, and selecting re-renders, which a render may not ask for: do it right after.
    if (!this.loading) cx.spawn(async (cx) => { await cx.sleep(0); if (!this.loading) this.reveal(cx); cx.notify(); });
  }

  // Selects the wanted commit, loading older history until it shows up.
  reveal(cx) {
    const sha = this.wanted;
    if (!sha) return;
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

  badge(ref, t, color) {
    const tint = ref.kind === "tag" ? t.ansi3 : ref.kind === "remote" ? t.muted : color;
    // An outline only; the checked-out branch alone is filled.
    return div().flex_none().max_w(220).truncate().px(5).h(16).flex().items_center().rounded(4).text_size(10)
      .border_1().border_color(tint).when(ref.head, (e) => e.bg(tint)).text_color(ref.head ? t.background : t.foreground)
      .when(ref.head && ref.kind !== "head", (e) => e.font_semibold())
      .child(ref.name);
  }

  row(c, t, colors, narrow, lanes) {
    const selected = this.sel === c.hash, working = c.hash === WORKTREE;
    const color = c.color < 0 ? t.dim : colors[c.color % colors.length];
    return h_flex().id(`commit-${c.hash}`).w_full().h(ROW).flex_none().items_center().gap(8).pr(12).cursor_pointer()
      .border_l(3).border_color(MARK + (selected ? "" : "00")) // every row keeps the bar's width, so text never shifts
      .when(selected, (e) => e.bg(MARK + "40")).when(!this.matches(c), (e) => e.opacity(0.3)).hover((s) => s.bg(t.hover))
      .child(this.graph(c, t, colors, lanes, selected))
      .when(!narrow, (e) => e.child(div().w(W_HASH).flex_none().text_size(11).text_color(t.muted).font_family(settings().font_family ?? "JetBrains Mono").child(working ? "" : c.hash.slice(0, 7))))
      .child(h_flex().flex_1().min_w(0).gap(6).items_center()
        .children(c.refs.map((ref) => this.badge(ref, t, color)))
        .child(div().flex_1().min_w(0).truncate().when(working, (e) => e.text_color(t.muted)).child(c.subject)))
      .when(!narrow, (e) => e.child(div().w(W_AUTHOR).flex_none().truncate().text_color(t.muted).child(c.author)))
      .child(div().w(W_DATE).flex_none().text_size(12).text_color(t.muted).child(working ? "" : when(c.at)));
  }

  // The column titles above the list. Each sits over its column: the same widths, gap and edges as a row.
  columns(t, narrow, lanes) {
    return h_flex().w_full().h(COLS).flex_none().items_center().gap(8).pl(3).pr(12).border_b(1).border_color(t.border).text_size(11).text_color(t.dim)
      .child(div().w(this.graphWidth(lanes)).flex_none().pl(PAD - DOT / 2).child("Graph"))
      .when(!narrow, (e) => e.child(div().w(W_HASH).flex_none().child("Commit")))
      .child(div().flex_1().min_w(0).child("Description"))
      .when(!narrow, (e) => e.child(div().w(W_AUTHOR).flex_none().child("Author")))
      .child(div().w(W_DATE).flex_none().child("Date"));
  }

  button(id, label, t, action) {
    return div().id(id).h(26).px(10).flex().flex_none().whitespace_nowrap().items_center().justify_center().rounded(6).border_1().border_color(t.border).text_size(12).text_color(t.muted).cursor_pointer()
      .hover((s) => s.bg(t.hover)).on_mouse_down("left", (_e, cx) => cx.stop_propagation()).on_click(action).child(label);
  }

  // A boundary to drag: "row" is the one between the list and the details, "col" the one between
  // the commit details and the diff. `now` is the size it sets, as drawn. The view's root follows the drag.
  grip(axis, now, t) {
    const row = axis === "row", active = this.drag?.axis === axis;
    return div().id(`gg-grip-${axis}`).flex_none()
      .when(row, (e) => e.w_full().h(GRIP).border_t(1).cursor_row_resize())
      .when(!row, (e) => e.h_full().w(GRIP).border_l(1).cursor_col_resize())
      .border_color(active ? t.accent : t.border).when(active, (e) => e.bg(t.hover)).hover((s) => s.bg(t.hover))
      .on_mouse_down("left", (e, cx) => {
        this.drag = { axis, at: row ? e.position.y : e.position.x, from: now };
        cx.stop_propagation(); cx.notify();
      });
  }

  // A square button showing only an icon; its name shows as a tooltip on hover.
  iconButton(id, icon, tip, t, action) {
    return div().id(id).size(SLOT).flex().flex_none().items_center().justify_center().rounded(6).border_1().border_color(t.border).cursor_pointer()
      .hover((s) => s.bg(t.hover)).tooltip(tip).on_mouse_down("left", (_e, cx) => cx.stop_propagation()).on_click(action)
      .child(svg(`${ICONS}/${icon}.svg`).size(14).flex_none().text_color(t.muted));
  }

  details(t, height, infoW) {
    const d = this.detail, working = this.sel === WORKTREE, size = settings().font_size ?? 13, mono = settings().font_family ?? "JetBrains Mono";
    const line = Math.ceil(size * 1.8), char = size * 0.64, gutter = Math.ceil((this.gutter ?? 4) * char) + 2;
    const commit = this.rows[this.index.get(this.sel)];
    const info = v_flex().id("gg-info").w(infoW).flex_none().h_full().overflow_y_scroll();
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
      actions = v_flex().p(12).gap(6).border_b(1).border_color(t.border);
      for (const ref of (commit?.refs ?? []).filter((r) => r.kind !== "head")) {
        const current = ref.kind === "branch" && ref.head;
        const target = ref.kind === "remote" ? ref.name.slice(ref.name.indexOf("/") + 1) : ref.name;
        actions = actions.child(h_flex().gap(6).items_center()
          .child(div().w(46).flex_none().text_size(11).text_color(t.dim).child(ref.kind))
          .child(div().flex_1().min_w(0).truncate().text_size(12).child(ref.name))
          // Fixed slots, so the icons line up from row to row whatever the name's length.
          .child(this.iconButton(`gg-copy-${ref.kind}-${ref.name}`, this.copied === ref.name ? "check" : "copy", this.copied === ref.name ? "Copied" : "Copy name", t,
            (_e, cx) => { cx.write_to_clipboard(ref.name); this.copied = ref.name; cx.notify(); }))
          .child(ref.kind !== "tag" && !current
            ? this.iconButton(`gg-checkout-${ref.kind}-${ref.name}`, "checkout", "Checkout", t, (_e, cx) => this.checkout(ref, target, cx))
            : current
              ? div().id(`gg-current-${ref.name}`).size(SLOT).flex().flex_none().items_center().justify_center().tooltip("Current branch")
                .child(svg(`${ICONS}/check.svg`).size(14).flex_none().text_color(t.ansi2))
              : div().size(SLOT).flex_none()));
      }
      const ask = this.pulling;
      if (ask) actions = actions.child(v_flex().p(8).gap(6).rounded(6).border_1().border_color(t.accent)
        .child(div().text_size(12).child(`Local ${ask.target} is ${ask.behind} commit${ask.behind === 1 ? "" : "s"} behind ${ask.name}. Pull to update it and switch to it?`))
        .child(h_flex().gap(6)
          .child(this.button("gg-pull-ok", "Pull and switch", t, (_e, cx) => this.pull(cx)))
          .child(this.button("gg-pull-cancel", "Cancel", t, (_e, cx) => { this.pulling = null; cx.notify(); }))));
      actions = this.naming
        ? actions.child(h_flex().gap(6).items_center()
          .child(div().id("gg-name").flex_1().min_w(0).h(26).px(8).flex().items_center().rounded(6).border_1().border_color(t.accent).cursor_text()
            .on_mouse_down("left", (_e, cx) => cx.stop_propagation()).child(Input.new(this.name).h_full().text_size(12).text_color(t.foreground)))
          .child(this.button("gg-create", `Create ${this.naming}`, t, (_e, cx) => this.create(cx)))
          .child(this.button("gg-cancel", "Cancel", t, (_e, cx) => { this.naming = null; this.name.set_value(""); cx.notify(); })))
        : actions.child(h_flex().gap(6)
          .child(this.iconButton("gg-new-branch", "branch-plus", "New branch here", t, (_e, cx) => { this.naming = "branch"; this.name.focus(); cx.notify(); }))
          .child(this.iconButton("gg-new-tag", "tag-plus", "New tag here", t, (_e, cx) => { this.naming = "tag"; this.name.focus(); cx.notify(); })));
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
    return h_flex().h(height).flex_none()
      .child(info.child(meta).when(Boolean(actions), (e) => e.child(actions)).child(files))
      .child(this.grip("col", infoW, t))
      .child(v_flex().flex_1().min_w(0).h_full()
        .child(h_flex().h(28).flex_none().px(12).gap(8).items_center().border_b(1).border_color(t.border).text_size(11).text_color(t.muted)
          .child(div().flex_1().min_w(0).truncate().child(this.file ?? "Select a file to view its changes"))
          .child(this.button("gg-close", "Close", t, (_e, cx) => { this.close(); cx.notify(); })))
        .child(div().flex_1().min_h(0).relative().font_family(mono).text_size(size)
          .child(div().id("gg-diff-x").size_full().overflow_x_scrollbar()
            .child(div().w_full().min_w(Math.max(300, (this.longest ?? 0) * char + gutter + 30)).h_full()
              .child(v_virtual_list("gg-diff", rows.length, line, (i) => String(i), (range) => rows.slice(range.start, range.end).map(diffRow)).size_full())))
          .child(Scrollbar.vertical("gg-diff").viewport_from_layout().absolute().inset_0())));
  }

  // The repo menu in the header: the candidates as paths under the space's folder, the current one marked.
  picker(t) {
    const list = [...this.repos];
    if (this.root && !list.includes(this.root)) list.push(this.root);
    const trigger = h_flex().id("gg-repo").track_focus(this.menuTrigger).h(26).max_w(260).flex_shrink(1).min_w(0).px(8).gap(6).items_center().rounded(6)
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
    const t = theme(), colors = this.palette(t), zoom = Number(settings()?.zoom) || 1;
    if (this.stale && appWindow()?.visible !== false) { this.stale = false; this.load(cx); }
    if (!checking()) this.request(cx);
    // Follows its space: a terminal there moving to another repo moves the graph too.
    if (!checking()) {
      const moved = this.relocate();
      if (moved.scan) this.scan(cx);
      if (moved.load || moved.scan) this.load(cx);
    }
    const width = (this.size?.width ?? 900) / zoom, height = (this.size?.height ?? 600) / zoom, narrow = width < 620;
    // The two boundaries start where they always were and stay where they are dragged to: the
    // details keep their share of the height, the commit details column its width.
    const body = height - HEADER - COLS;
    // The graph column is as wide as the history's widest row, up to GRAPH_LANES lanes; only rows
    // with more lanes on screen push their text further right than the titles.
    const graphLanes = Math.min(this.widest, GRAPH_LANES);
    const detailHeight = this.sel ? Math.max(180, Math.min(Math.round(body * (this.split ?? SPLIT)), body - 3 * ROW)) : 0;
    const listHeight = Math.max(60, body - detailHeight);
    const infoW = this.infoW === undefined ? INFO_W : Math.max(INFO_MIN, Math.min(this.infoW, width - GRIP - DIFF_MIN));
    const count = this.rows.length + (this.more ? 1 : 0);
    const isDefault = Boolean(this.root) && this.defaults()[this.where?.space] === this.root;
    const status = this.note ?? (this.missingDefault ? { ok: false, text: `Default repo not found: ${this.missingDefault}` } : null); // the last action's result, else the lost Default repo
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
      .child(h_flex().h(HEADER).flex_none().px(14).gap(10).items_center().border_b(1).border_color(t.border)
        .child(div().flex_none().font_semibold().child("Git Graph"))
        .child(this.picker(t))
        .when(Boolean(this.root && this.where?.space), (e) => e.child(this.button("gg-default", isDefault ? "Unset default" : "Set default", t, (_e, cx) => this.toggleDefault(cx))))
        .when(Boolean(this.root), (e) => e.child(div().flex_none().max_w(220).truncate().px(6).py(1).rounded(4).border_1().border_color(t.border).text_size(11).text_color(t.muted).child(this.branch ?? "detached HEAD")))
        .child(div().flex_1())
        .when(Boolean(status), (e) => e.child(div().flex_shrink(1).min_w(0).max_w(420).truncate().text_size(11).text_color(status.ok ? t.ansi2 : t.ansi1).child(status.text)))
        .when(found !== null, (e) => e.child(div().flex_none().text_size(11).text_color(t.dim).child(`${found} found`)))
        .child(div().id("gg-find").w(280).flex_shrink(1).min_w(120).h(28).px(10).flex().items_center().rounded(7).border_1().border_color(this.typing ? t.accent : t.border).cursor_text()
          .on_mouse_down("left", (_e, cx) => cx.stop_propagation()).child(Input.new(this.input).h_full().text_size(12).text_color(t.foreground)))
        .child(this.button("gg-terminal", this.opening ? "Opening…" : "Terminal", t, (_e, cx) => this.terminal(cx)))
        .child(this.button("gg-fetch", this.busy ? "Working…" : "Fetch", t, (_e, cx) => this.act(["fetch", "--all"], cx, "Fetched")))
        .child(this.button("gg-refresh", this.loading ? "Loading…" : "Refresh", t, (_e, cx) => this.refresh(cx))))
      .child(this.columns(t, narrow, graphLanes))
      .child(v_flex().h(listHeight).w_full().flex_none().relative()
        .when(count > 0, (e) => e
          .child(v_virtual_list("gg-rows", count, ROW, (i) => i < this.rows.length ? this.rows[i].hash : "more",
            (range) => {
              const out = [];
              let lanes = graphLanes;
              for (let i = range.start; i < range.end && i < this.rows.length; i++) lanes = Math.max(lanes, this.rows[i].lanes);
              for (let i = range.start; i < range.end; i++) {
                if (i < this.rows.length) out.push(this.row(this.rows[i], t, colors, narrow, lanes));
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
        .when(count === 0, (e) => e.child(div().p(14).text_color(t.dim).child(this.error ?? (this.loading ? "Loading history…" : this.root ? "No commits yet" : "No folder")))))
      .when(Boolean(this.sel), (e) => e.child(this.grip("row", detailHeight, t)).child(this.details(t, detailHeight - GRIP, infoW)));
  }
}
