// What to ask git for and how to read its output. It imports nothing (not `herdr`, `gpui-*` or `node:*`),
// so it runs in Herdr and in Node, where test/git.test.js loads it. It only takes stdout (or, for
// remoteGone and remoteRefMissing, stderr) strings; it also holds the arguments of the Delete dialog's writes.
// Running git and checking whether it failed stay in main.js.

export const WORKTREE = "WORKTREE";
// Field and record separators of the log and Commit info formats.
const US = "\x1f";
const RS = "\x1e";
const FILES_MAX = 1000; // files listed per commit
const DIFF_LINES = 3000; // lines of a diff, from its first hunk
const DIFF_LINE_CHARS = 2000;
// Candidate repos: how deep and how many the scan looks, and how long it waits (it counts 0.1s ticks).
const SCAN_DEPTH = 5, SCAN_TICKS = 100;
export const SCAN_MAX = 100;

// The arguments of `git log` for the history, without the READ options. It asks for one commit more
// than `limit`, so history() can tell whether there are more.
export function logArgs(limit) {
  return ["log", "HEAD", "--branches", "--tags", "--remotes", "--date-order", "--decorate=full",
    "-n", String(limit + 1), `--format=%H%x1f%P%x1f%an%x1f%at%x1f%D%x1f%s%x1e`];
}

export function statusArgs() {
  return ["status", "--porcelain=v1", "-z", "--no-renames", "--untracked-files=all"];
}

// The Push/Publish button's state is read locally in three commands (arguments without the READ
// options); pushState() turns their stdout into what the button shows.
export function upstreamArgs(branch) {
  return ["for-each-ref", "--format=%(upstream:short)%1f%(upstream:track)%1f%(push:short)", `refs/heads/${branch}`];
}
// The current branch as a full ref ("refs/heads/main"); a tag of the same name cannot be mistaken for it.
export function headRefArgs() {
  return ["symbolic-ref", "-q", "HEAD"];
}
export function branchOf(ref) {
  return ref.trim().replace(/^refs\/heads\//, "");
}
export function remotesArgs() {
  return ["remote"];
}
// Delete dialog: `--` ends the options, so a name starting with `-` is never read as one. -D only with Force Delete.
export function deleteBranchArgs(name, force) {
  return ["branch", force ? "-D" : "-d", "--", name];
}

// Remote branches, for the Delete dialog. Run on every load; "" when it failed (then nothing is greyed out and no
// "Delete on remote" box shows).
export function remoteRefsArgs() {
  return ["for-each-ref", "--format=%(refname)%1f%(symref)", "refs/remotes"];
}
// { branches: Set<"R/X">, defaults: Set<"R/X"> }: every remote branch except R/HEAD, and the branch each R/HEAD points to.
export function remoteRefs(stdout) {
  const P = "refs/remotes/", branches = new Set(), defaults = new Set();
  for (const line of stdout.split("\n")) {
    const [ref, sym = ""] = line.split("\x1f");
    if (!ref.startsWith(P)) continue;
    if (ref.endsWith("/HEAD")) { if (sym.startsWith(P)) defaults.add(sym.slice(P.length)); }
    else branches.add(ref.slice(P.length));
  }
  return { branches, defaults };
}
// "R/X" -> { remote, branch } using the longest name in `remotes` followed by "/"; null when none fits.
export function splitRemote(name, remotes) {
  let best = null;
  for (const r of remotes) if (name.startsWith(`${r}/`) && name.length > r.length + 1 && (!best || r.length > best.length)) best = r;
  return best === null ? null : { remote: best, branch: name.slice(best.length + 1) };
}
// The remotes (in the order given) that have a branch named `branch` that is not that remote's default branch
// (what <remote>/HEAD points to): "Delete on remote" never offers to delete a default branch.
export function sameName(branch, remotes, refs) {
  return remotes.filter((r) => refs.branches.has(`${r}/${branch}`) && !refs.defaults.has(`${r}/${branch}`));
}
// Only from the Delete dialog. The full refspec and `--` keep a name starting with `-` or `+` from being an option or a forced push.
export function deleteRemoteArgs(remote, branch) {
  return ["push", "--delete", "--", remote, `refs/heads/${branch}`];
}
export function dropRemoteRefArgs(remote, branch) {
  return ["branch", "-d", "-r", "--", `${remote}/${branch}`];
}
// After `push --delete`: the branch was already gone on the remote. A standard server answers "deleting a non-existent ref"
// and exits 0 (and drops the tracking ref); some fail with "remote ref does not exist".
export function remoteGone(stderr) {
  return /deleting a non-existent ref|remote ref does not exist/i.test(stderr);
}
// Only the failing message: the push did nothing, so the remote-tracking ref is still there and is dropped by hand.
export function remoteRefMissing(stderr) {
  return /remote ref does not exist/i.test(stderr);
}
// The hash in git's "Deleted branch x (was abc1234)." (stdout of `branch -d`/`-D`), null when it is not there.
export function deletedHash(stdout) {
  return /^Deleted branch .* \(was ([0-9a-f]+)\)\./m.exec(stdout)?.[1] ?? null;
}
export function configArgs() {
  return ["config", "-z", "--get-regexp", "^(remote\\.pushdefault|branch\\..*\\.pushremote)$"];
}

// { kind: "push" | "publish" | "off", remote, upstream, target, reason } for the current branch. `branch` is null
// when detached, `head` null without commits; the three stdout strings are those of the commands above
// ("" when one failed or printed nothing). An "off" state has `publish` true when the button would
// have been Publish (it only shows that icon). For "push", `upstream` is the Upstream and `target` is where a
// plain `git push` goes (%(push:short): pushRemote and pushDefault count), the upstream when git printed none.
export function pushState({ branch, head, upstream, remotes, config }) {
  const off = (reason, publish = false) => ({ kind: "off", remote: null, upstream: null, reason, publish });
  if (!branch) return off("Detached HEAD: nothing to push");
  if (!head) return off("No commits yet");
  const [name = "", track = "", dest = ""] = upstream.replace(/\n$/, "").split(US);
  if (name && track.trim() !== "[gone]") return { kind: "push", remote: null, upstream: name, target: dest || name, reason: null };
  const settings = new Map();
  for (const entry of config.split("\0").filter(Boolean)) {
    const nl = entry.indexOf("\n");
    if (nl > 0) settings.set(entry.slice(0, nl), entry.slice(nl + 1));
  }
  const list = remotes.split("\n").map((s) => s.trim()).filter(Boolean);
  if (!list.length) return off("No remote");
  const prefix = "branch.", suffix = ".pushremote";
  const key = [...settings.keys()].find((k) => k.startsWith(prefix) && k.endsWith(suffix) && k.slice(prefix.length, -suffix.length) === branch);
  const remote = (key && settings.get(key)) || settings.get("remote.pushdefault") || (list.length === 1 ? list[0] : list.includes("origin") ? "origin" : null);
  if (!remote) return off("Several remotes; set remote.pushDefault or push from the Terminal", true);
  return { kind: "publish", remote, upstream: null, reason: null };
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
// Exported so the tests can feed it hand-written `{ hash, parents }`; main.js gets it through history().
export function arrange(commits) {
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

// The history's rows from the stdout of `git log` (logArgs) and `git status` (statusArgs); pass "" for
// a command that did not run or failed. `head` is HEAD's hash or null, `limit` how many commits to
// show. Returns { rows, more, changed, widest }: rows have their lanes arranged. When there are changes,
// the first row is Uncommitted changes, which does not count toward `limit`. `changed` holds the status
// entries as git printed them.
export function history(logStdout, statusStdout, head, limit) {
  const rows = [];
  for (const record of logStdout.split(RS)) {
    const [hash, parents, author, at, refs, subject] = record.replace(/^\n/, "").split(US);
    if (!subject && subject !== "") continue;
    rows.push({ hash, parents: parents ? parents.split(" ") : [], author, at: Number(at), refs: parseRefs(refs), subject });
  }
  const more = rows.length > limit;
  if (more) rows.length = limit;
  const changed = statusStdout.split("\0").filter(Boolean);
  if (changed.length) rows.unshift({ hash: WORKTREE, parents: head ? [head] : [], author: "", at: 0, refs: [], subject: `Uncommitted changes (${changed.length})` });
  const widest = arrange(rows);
  return { rows, more, changed, widest };
}

// Commit info needs three commands; each one's arguments, without the READ options.
export function metaArgs(hash) {
  return ["show", "-s", "--format=%an%x1f%ae%x1f%at%x1f%cn%x1f%ct%x1f%B", hash];
}
function treeArgs(kind, hash) {
  return ["diff-tree", "--root", "-r", "-m", "--first-parent", "--no-commit-id", "--no-renames", "-z", kind, hash];
}
export function filesArgs(hash) {
  return treeArgs("--name-status", hash);
}
export function numstatArgs(hash) {
  return treeArgs("--numstat", hash);
}

// The line counts of Uncommitted changes against HEAD. Only run when there is a HEAD.
export function uncommittedNumstatArgs() {
  return ["diff", "HEAD", "--numstat", "-z", "--no-renames"];
}

// { path: { add, del } } from `numstat -z` output. A binary file's "-" counts as 0.
function numstat(stdout) {
  const stats = {};
  for (const entry of stdout.split("\0")) {
    const [a, d, ...parts] = entry.split("\t");
    if (parts.length) stats[parts.join("\t")] = { add: Number(a) || 0, del: Number(d) || 0 };
  }
  return stats;
}

// Commit info from the stdout of metaArgs, filesArgs and numstatArgs. The caller checks that the first
// command succeeded; the other two are read as they are, "" gives no files and 0/0 counts.
export function commitInfo(hash, metaStdout, nameStatusStdout, numstatStdout) {
  const [author, email, at, committer, committed, body] = metaStdout.split(US);
  const stats = numstat(numstatStdout);
  const files = [], parts = nameStatusStdout.split("\0");
  for (let i = 0; i + 1 < parts.length && files.length < FILES_MAX; i += 2) files.push({ path: parts[i + 1], status: parts[i][0], ...(stats[parts[i + 1]] ?? { add: 0, del: 0 }) });
  return { hash, author, email, at: Number(at), committer, committed: Number(committed), message: (body ?? "").replace(/\s+$/, "").split("\n"), files };
}

// Uncommitted changes from `history()`'s `changed` and the stdout of uncommittedNumstatArgs ("" when it did
// not run). The XY code decides the status: U, then D, then A (and "??"), otherwise M.
export function uncommittedInfo(changed, numstatStdout) {
  const stats = numstat(numstatStdout);
  const files = changed.slice(0, FILES_MAX).map((entry) => {
    const xy = entry.slice(0, 2), path = entry.slice(3), fresh = xy === "??";
    const status = xy.includes("U") ? "U" : xy.includes("D") ? "D" : fresh || xy.includes("A") ? "A" : "M";
    return { path, status, fresh, ...(stats[path] ?? { add: 0, del: 0 }) };
  });
  return { hash: WORKTREE, message: ["Uncommitted changes"], files };
}

// The diff of one file: `file` is { path, fresh }, `head` is HEAD's hash or null. A new file, or any file
// when there is no HEAD, is compared against /dev/null.
export function diffArgs(hash, file, head) {
  const plain = ["--no-color", "--no-ext-diff", "--no-textconv"];
  if (hash !== WORKTREE) return ["show", "-m", "--first-parent", "--format=", ...plain, "--no-renames", hash, "--", file.path];
  if (file.fresh || !head) return ["diff", ...plain, "--no-index", "--", "/dev/null", file.path];
  return ["diff", "HEAD", ...plain, "--", file.path];
}

// Text draws a tab as nothing: pad each to the next 4-column stop.
const untab = (text) => text.replace(/[^\t]*\t/g, (s) => s.slice(0, -1).padEnd((s.length - 1) - (s.length - 1) % 4 + 4));

// The rows of one file's diff from the stdout of diffArgs, from the first hunk on: `{ kind, number?, text }`
// with kind "@" (hunk header), "+", "-", " " (numbered) or "" (anything else, or a message when there is no text diff).
export function diffRows(text) {
  const all = text.replace(/\n$/, "").split("\n"), first = all.findIndex((l) => l.startsWith("@@"));
  if (first < 0) return [{ kind: "", text: text.includes("Binary files") ? "Binary file · no text diff" : "No text diff available" }];
  let old = 0, next = 0;
  return all.slice(first, first + DIFF_LINES).map((raw) => {
    const line = raw.length > DIFF_LINE_CHARS ? raw.slice(0, DIFF_LINE_CHARS) + "… (line truncated)" : raw;
    const match = /^@@ -(\d+)(?:,\d+)? \+(\d+)/.exec(line);
    if (match) { old = +match[1]; next = +match[2]; return { kind: "@", text: line }; }
    const kind = line[0];
    if (kind === "-") return { kind, number: old++, text: untab(line.slice(1)) || " " };
    if (kind === "+") return { kind, number: next++, text: untab(line.slice(1)) || " " };
    if (kind === " ") { old++; return { kind, number: next++, text: untab(line.slice(1)) || " " }; }
    return { kind: "", text: line };
  });
}

// Runs where the space is. Prints "#BASE<the folder's real path>", every folder under it that holds a
// `.git` (a folder or a file) as `./<repo>/.git`, and "#LIMIT" when it stopped waiting or found more than
// SCAN_MAX. It skips hidden folders and node_modules, goes into repos (submodules, ignored sub-repos) and
// writes nothing under .git.
export const SCAN = [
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

// The Candidate repos from SCAN's stdout ("" when it failed or there was no folder to scan): `base` is the
// space's folder, `above` the repo found by looking up from it (or null). `real` is the folder's real path,
// `capped` whether the list was cut at SCAN_MAX. The repo above is added before the list is cut, so it never
// passes SCAN_MAX.
export function candidateRepos(scanStdout, base, above) {
  const found = [];
  let capped = false, real = base;
  for (const line of scanStdout.split("\n")) {
    if (line.startsWith("#BASE")) real = line.slice(5);
    else if (line === "#LIMIT") capped = true;
    else if (line.startsWith("./") && line.endsWith("/.git")) found.push(line.slice(1, -5));
  }
  // The scan's paths start at the folder.
  const top = (real ?? "").replace(/\/$/, "");
  const down = found.map((rel) => top + rel || "/");
  const extra = above && !down.includes(above) ? 1 : 0;
  if (down.length > SCAN_MAX - extra) { down.length = SCAN_MAX - extra; capped = true; }
  if (extra) down.push(above);
  return { repos: [...new Set(down)].sort((a, b) => a.localeCompare(b)), capped, real };
}
