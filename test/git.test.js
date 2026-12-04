import test from "node:test";
import assert from "node:assert/strict";
import { candidateRepos, SCAN, SCAN_MAX, history, arrange, logArgs, statusArgs, WORKTREE, commitInfo, uncommittedInfo, diffArgs, diffRows, metaArgs, filesArgs, numstatArgs, uncommittedNumstatArgs, upstreamArgs, headRefArgs, branchOf, remotesArgs, configArgs, pushState, deleteBranchArgs, remoteRefsArgs, remoteRefs, splitRemote, sameName, deleteRemoteArgs, dropRemoteRefArgs, remoteGone, remoteRefMissing, deletedHash } from "../mods/git-graph/git.js";

// ---- History: refs, log, status, lanes ----

const US = "\x1f", RS = "\x1e";
// One `git log` record, in the order logArgs asks for: hash, parents, author, at, refs, subject.
const rec = (hash, parents = "", subject = "s", refs = "", author = "a", at = 100) =>
  [hash, parents, author, String(at), refs, subject].join(US) + RS;
const log = (...records) => records.join("\n");
const historyOf = (logStdout, statusStdout = "", head = "a", limit = 300) => history(logStdout, statusStdout, head, limit);

test("refs: HEAD -> branch is the current branch", () => {
  const { rows } = historyOf(rec("a", "", "s", "HEAD -> refs/heads/main"));
  assert.deepEqual(rows[0].refs, [{ kind: "branch", name: "main", head: true }]);
});

test("refs: bare HEAD (detached)", () => {
  const { rows } = historyOf(rec("a", "", "s", "HEAD"));
  assert.deepEqual(rows[0].refs, [{ kind: "head", name: "HEAD", head: true }]);
});

test("refs: tags, remotes, origin/HEAD skipped, empty has none", () => {
  const { rows } = historyOf(
    log(rec("a", "b", "s", "tag: refs/tags/v1, refs/remotes/origin/HEAD, refs/remotes/origin/main, refs/heads/x"), rec("b")),
  );
  assert.deepEqual(rows[0].refs, [
    { kind: "tag", name: "v1" },
    { kind: "remote", name: "origin/main" },
    { kind: "branch", name: "x", head: false },
  ]);
  assert.deepEqual(rows[1].refs, []);
});

test("log: two records parse, leading newline and trailing empty record dropped", () => {
  const { rows } = historyOf(log(rec("a", "b", "one", "", "Ann", 5), rec("b", "", "two", "", "Bob", 4)));
  assert.equal(rows.length, 2);
  assert.equal(rows[0].hash, "a");
  assert.deepEqual(rows[0].parents, ["b"]);
  assert.equal(rows[0].author, "Ann");
  assert.equal(rows[0].at, 5);
  assert.equal(rows[0].subject, "one");
  assert.equal(rows[1].hash, "b");
  assert.deepEqual(rows[1].parents, []);
});

test("log: merge parents split on spaces", () => {
  const { rows } = historyOf(log(rec("m", "p1 p2"), rec("p1"), rec("p2")), "", "m");
  assert.deepEqual(rows[0].parents, ["p1", "p2"]);
});

test("log: empty subject kept; odd subject characters do not shift fields", () => {
  const { rows } = historyOf(log(rec("a", "b", ""), rec("b", "", "fix, a\tb 中文")));
  assert.equal(rows[0].subject, "");
  assert.equal(rows[1].subject, "fix, a\tb 中文");
  assert.equal(rows[1].author, "a");
});

test("log: limit + 1 records are cut to limit and more is true; exactly limit is not more", () => {
  const three = log(rec("a", "b"), rec("b", "c"), rec("c"));
  const cut = history(three, "", "a", 2);
  assert.equal(cut.rows.length, 2);
  assert.equal(cut.more, true);
  const exact = history(three, "", "a", 3);
  assert.equal(exact.rows.length, 3);
  assert.equal(exact.more, false);
});

test("log: empty stdout gives no rows", () => {
  const r = history("", "", null, 300);
  assert.deepEqual(r.rows, []);
  assert.equal(r.more, false);
  assert.deepEqual(r.changed, []);
  assert.equal(r.widest, 1);
});

test("logArgs: the exact git log array, asking for limit + 1", () => {
  assert.deepEqual(logArgs(300), ["log", "HEAD", "--branches", "--tags", "--remotes", "--date-order", "--decorate=full",
    "-n", "301", "--format=%H%x1f%P%x1f%an%x1f%at%x1f%D%x1f%s%x1e"]);
});

test("statusArgs: the exact git status array", () => {
  assert.deepEqual(statusArgs(), ["status", "--porcelain=v1", "-z", "--no-renames", "--untracked-files=all"]);
});

test("status: -z entries split, empty strings dropped, spaces in paths kept", () => {
  const { changed } = historyOf("", " M a b.txt\0?? new.txt\0", "a");
  assert.deepEqual(changed, [" M a b.txt", "?? new.txt"]);
});

test("Uncommitted changes row: first, parents [head], subject counts all entries", () => {
  const { rows } = historyOf(rec("a"), " M x\0?? y\0", "a");
  assert.equal(rows.length, 2);
  assert.equal(rows[0].hash, WORKTREE);
  assert.equal(WORKTREE, "WORKTREE");
  assert.deepEqual(rows[0].parents, ["a"]);
  assert.equal(rows[0].subject, "Uncommitted changes (2)");
  assert.equal(rows[0].author, "");
  assert.equal(rows[0].at, 0);
  assert.deepEqual(rows[0].refs, []);
});

test("Uncommitted changes row: no head means no parents; no changes means no row", () => {
  const none = history("", " M x\0", null, 300);
  assert.equal(none.rows.length, 1);
  assert.deepEqual(none.rows[0].parents, []);
  const clean = historyOf(rec("a"), "", "a");
  assert.equal(clean.rows.length, 1);
  assert.equal(clean.rows[0].hash, "a");
});

test("combo: limit + 1 commits plus changes gives Uncommitted changes and limit commits, more", () => {
  const three = log(rec("a", "b"), rec("b", "c"), rec("c"));
  const r = history(three, " M x\0", "a", 2);
  assert.equal(r.rows.length, 3);
  assert.equal(r.rows[0].hash, WORKTREE);
  assert.deepEqual(r.rows.map((c) => c.hash), [WORKTREE, "a", "b"]);
  assert.equal(r.more, true);
});

test("combo: Uncommitted changes row is dark (-1), HEAD lane gets a real color", () => {
  const r = history(log(rec("a", "b"), rec("b")), " M x\0", "a", 300);
  const [w, a] = r.rows;
  assert.equal(w.color, -1);
  assert.deepEqual(w.segs.map((s) => s.color), [-1]);
  assert.ok(a.color >= 0);
});

test("combo: Uncommitted changes on top of a merge history gets col, segs and color per row", () => {
  // The dark row leads into m, which merges p1 (first) and p2; both lead to root.
  const r = history(log(rec("m", "p1 p2"), rec("p1", "root"), rec("p2", "root"), rec("root")), " M x\0", "m", 300);
  const by = Object.fromEntries(r.rows.map((c) => [c.hash, c]));
  assert.deepEqual(r.rows.map((c) => c.hash), [WORKTREE, "m", "p1", "p2", "root"]);
  assert.deepEqual(r.rows.map((c) => c.col), [0, 0, 0, 1, 0]);
  assert.deepEqual(r.rows.map((c) => c.color), [-1, 0, 0, 1, 0]);
  assert.deepEqual(by[WORKTREE].segs, [{ x0: 0, y0: 0.5, x1: 0, y1: 1, color: -1 }]);
  assert.deepEqual(by.m.segs, [
    { x0: 0, y0: 0, x1: 0, y1: 0.5, color: 0 },
    { x0: 0, y0: 0.5, x1: 0, y1: 1, color: 0 },
    { x0: 0, y0: 0.5, x1: 1, y1: 1, color: 1 },
  ]);
  assert.deepEqual(by.p1.segs, [
    { x0: 0, y0: 0, x1: 0, y1: 0.5, color: 0 },
    { x0: 1, y0: 0, x1: 1, y1: 1, color: 1 },
    { x0: 0, y0: 0.5, x1: 0, y1: 1, color: 0 },
  ]);
  assert.deepEqual(by.p2.segs, [
    { x0: 0, y0: 0, x1: 0, y1: 1, color: 0 },
    { x0: 1, y0: 0, x1: 1, y1: 0.5, color: 1 },
    { x0: 1, y0: 0.5, x1: 0, y1: 1, color: 0 },
  ]);
  assert.deepEqual(by.root.segs, [{ x0: 0, y0: 0, x1: 0, y1: 0.5, color: 0 }]);
  assert.equal(r.widest, 2);
});

test("arrange: linear history stays in column 0 with one color", () => {
  const cs = [{ hash: "a", parents: ["b"] }, { hash: "b", parents: ["c"] }, { hash: "c", parents: [] }];
  const widest = arrange(cs);
  assert.equal(widest, 1);
  assert.deepEqual(cs.map((c) => c.col), [0, 0, 0]);
  assert.deepEqual(cs.map((c) => c.color), [0, 0, 0]);
});

test("arrange: merge opens a lane with a new color and both lines meet at the merge", () => {
  const cs = [{ hash: "m", parents: ["p1", "p2"] }, { hash: "p1", parents: [] }, { hash: "p2", parents: [] }];
  const widest = arrange(cs);
  assert.equal(widest, 2);
  assert.equal(cs[2].col, 1);
  assert.equal(cs[2].color, 1);
  assert.deepEqual(cs[0].segs.map((s) => [s.x1, s.color]), [[0, 0], [1, 1]]);
});

test("arrange: the leftmost line does not bend when its first parent is awaited further right", () => {
  // a -> [b, c]; b -> [c]. Lane 1 already waits for c, but b's line stays in lane 0 and lane 1 bends in at c.
  const cs = [{ hash: "a", parents: ["b", "c"] }, { hash: "b", parents: ["c"] }, { hash: "c", parents: [] }];
  arrange(cs);
  const [, b, c] = cs;
  assert.deepEqual(b.segs.find((s) => s.y0 === 0.5), { x0: 0, y0: 0.5, x1: 0, y1: 1, color: 0 });
  assert.equal(c.col, 0);
  assert.deepEqual(c.segs.find((s) => s.x0 === 1), { x0: 1, y0: 0, x1: 0, y1: 0.5, color: 1 });
});

test("arrange: a column freed in the middle is reused by the next new tip", () => {
  // m opens lanes 0 (a), 1 (b) and 2 (c); b ends and frees lane 1 while lane 2 is still in use.
  const cs = [
    { hash: "m", parents: ["a", "b", "c"] },
    { hash: "b", parents: [] },
    { hash: "n", parents: [] }, // a new tip: takes the freed lane 1, not a new lane 3
    { hash: "a", parents: [] },
    { hash: "c", parents: [] },
  ];
  const widest = arrange(cs);
  assert.deepEqual(cs.map((c) => c.col), [0, 1, 1, 0, 2]);
  assert.equal(widest, 3);
});

test("arrange: WORKTREE row and its line are -1, HEAD's lane gets a real color", () => {
  const cs = [{ hash: WORKTREE, parents: ["a"] }, { hash: "a", parents: [] }];
  arrange(cs);
  assert.equal(cs[0].color, -1);
  assert.equal(cs[0].segs[0].color, -1);
  assert.equal(cs[1].color, 0);
});

test("arrange: lanes is the rightmost position + 1; missing parents extend to the end", () => {
  const cs = [{ hash: "m", parents: ["p1", "p2"] }, { hash: "p1", parents: ["gone1"] }];
  arrange(cs);
  assert.equal(cs[0].lanes, 2);
  assert.equal(cs[1].lanes, 2); // lane 1 (p2) still draws straight down beside it
  assert.deepEqual(cs[1].segs.filter((s) => s.y0 === 0 && s.x0 === 1), [{ x0: 1, y0: 0, x1: 1, y1: 1, color: 1 }]);
});

test("arrange: a merge's second parent takes a column freed in the middle", () => {
  const rows = [
    { hash: "a", parents: ["m"] }, { hash: "b", parents: ["r"] }, { hash: "c", parents: ["z"] },
    { hash: "r", parents: [] }, { hash: "m", parents: ["q", "s"] },
  ];
  arrange(rows);
  assert.deepEqual(rows[4].segs.filter((seg) => seg.y0 === 0.5).map((seg) => seg.x1), [0, 1]);
});

test("arrange: widest counts a lane whose commit is not loaded", () => {
  assert.equal(arrange([{ hash: "m", parents: ["p", "x"] }, { hash: "p", parents: [] }]), 2);
});

// ---- Commit info, Uncommitted changes, diff ----
const meta = (...f) => f.join(US);
const metaOut = (body = "msg\n") => meta("An", "a@x", "1700000000", "Cn", "1700000100", body);
const names = (...pairs) => pairs.join("\0") + "\0";
const info = (metaStdout, nameStatusStdout = "", numstatStdout = "") => commitInfo("abc", metaStdout, nameStatusStdout, numstatStdout);

test("meta: fields are read and body becomes lines", () => {
  const d = info(metaOut("subject\n\nbody line\n\n"));
  assert.equal(d.hash, "abc");
  assert.equal(d.author, "An");
  assert.equal(d.email, "a@x");
  assert.equal(d.at, 1700000000);
  assert.equal(d.committer, "Cn");
  assert.equal(d.committed, 1700000100);
  assert.deepEqual(d.message, ["subject", "", "body line"]);
  assert.deepEqual(d.files, []);
});

test("meta: empty body gives [\"\"]", () => {
  assert.deepEqual(info(metaOut("")).message, [""]);
});

test("name-status and numstat: paired, first letter, merged, missing numstat is 0/0", () => {
  const d = info(metaOut(), names("M", "a.js", "A", "b.js", "D", "c.js"), "3\t1\ta.js\0-\t-\tb.js\0");
  assert.deepEqual(d.files, [
    { path: "a.js", status: "M", add: 3, del: 1 },
    { path: "b.js", status: "A", add: 0, del: 0 },
    { path: "c.js", status: "D", add: 0, del: 0 },
  ]);
  assert.equal(info(metaOut(), names("R100", "x")).files[0].status, "R");
});

test("numstat: path with a tab is joined back; empty stdout gives 0/0", () => {
  const d = info(metaOut(), names("M", "a\tb"), "2\t5\ta\tb\0");
  assert.deepEqual([d.files[0].add, d.files[0].del], [2, 5]);
  assert.deepEqual(info(metaOut(), names("M", "a"), "").files, [{ path: "a", status: "M", add: 0, del: 0 }]);
});

test("name-status: at most 1000 files, no files from empty stdout", () => {
  const many = names(...Array.from({ length: 1001 }, (_, i) => ["M", `f${i}`]).flat());
  assert.equal(info(metaOut(), many).files.length, 1000);
  assert.equal(info(metaOut(), "").files.length, 0);
});

test("uncommittedInfo: XY codes", () => {
  const files = uncommittedInfo(["?? n", " M a", "M  b", " D c", "A  d", "UU e", "AD f"], "").files;
  assert.deepEqual(files.map((f) => [f.path, f.status, f.fresh]),
    [["n", "A", true], ["a", "M", false], ["b", "M", false], ["c", "D", false], ["d", "A", false], ["e", "U", false], ["f", "D", false]]);
});

test("uncommittedInfo: message, hash and numstat counts", () => {
  const d = uncommittedInfo([" M a b", " M z"], "4\t2\ta b\0");
  assert.deepEqual(d.message, ["Uncommitted changes"]);
  assert.equal(d.hash, WORKTREE);
  assert.deepEqual([d.files[0].path, d.files[0].add, d.files[0].del], ["a b", 4, 2]);
  assert.deepEqual([d.files[1].add, d.files[1].del], [0, 0]);
});

test("1001 status entries: the subject says (1001) and the file list has 1000", () => {
  const status = Array.from({ length: 1001 }, (_, i) => ` M f${i}\0`).join("");
  const { rows, changed } = history("", status, "a", 300);
  assert.equal(rows[0].subject, "Uncommitted changes (1001)");
  assert.equal(uncommittedInfo(changed, "").files.length, 1000);
});

test("Commit info and Uncommitted changes arguments: exact git show / diff-tree / diff arrays", () => {
  assert.deepEqual(metaArgs("h"), ["show", "-s", "--format=%an%x1f%ae%x1f%at%x1f%cn%x1f%ct%x1f%B", "h"]);
  assert.deepEqual(filesArgs("h"), ["diff-tree", "--root", "-r", "-m", "--first-parent", "--no-commit-id", "--no-renames", "-z", "--name-status", "h"]);
  assert.deepEqual(numstatArgs("h"), ["diff-tree", "--root", "-r", "-m", "--first-parent", "--no-commit-id", "--no-renames", "-z", "--numstat", "h"]);
  assert.deepEqual(uncommittedNumstatArgs(), ["diff", "HEAD", "--numstat", "-z", "--no-renames"]);
});

test("diffArgs: a commit uses show; a new file or no HEAD uses --no-index; a tracked file uses diff HEAD", () => {
  const plain = ["--no-color", "--no-ext-diff", "--no-textconv"];
  assert.deepEqual(diffArgs("h", { path: "p" }, "h0"), ["show", "-m", "--first-parent", "--format=", ...plain, "--no-renames", "h", "--", "p"]);
  assert.deepEqual(diffArgs(WORKTREE, { path: "p", fresh: true }, "h0"), ["diff", ...plain, "--no-index", "--", "/dev/null", "p"]);
  assert.deepEqual(diffArgs(WORKTREE, { path: "p", fresh: false }, null), ["diff", ...plain, "--no-index", "--", "/dev/null", "p"]);
  assert.deepEqual(diffArgs(WORKTREE, { path: "p", fresh: false }, "h0"), ["diff", "HEAD", ...plain, "--", "p"]);
});

test("diffRows: no hunk, binary", () => {
  assert.deepEqual(diffRows("diff --git a b\n"), [{ kind: "", text: "No text diff available" }]);
  assert.deepEqual(diffRows("Binary files a and b differ\n"), [{ kind: "", text: "Binary file · no text diff" }]);
});

test("diffRows: numbering, header skipped, empty lines, no-newline marker", () => {
  const rows = diffRows("diff --git\n--- a\n+++ b\n@@ -5,2 +7,2 @@ x\n ctx\n-old\n+new\n+\n\\ No newline at end of file\n");
  assert.deepEqual(rows, [
    { kind: "@", text: "@@ -5,2 +7,2 @@ x" },
    { kind: " ", number: 7, text: "ctx" },
    { kind: "-", number: 6, text: "old" },
    { kind: "+", number: 8, text: "new" },
    { kind: "+", number: 9, text: " " },
    { kind: "", text: "\\ No newline at end of file" },
  ]);
});

test("diffRows: an empty - or + line shows as one space", () => {
  assert.deepEqual(diffRows("@@ -1,2 +1,2 @@\n-\n+\n"), [
    { kind: "@", text: "@@ -1,2 +1,2 @@" },
    { kind: "-", number: 1, text: " " },
    { kind: "+", number: 1, text: " " },
  ]);
});

test("diffRows: tabs pad to 4-column stops", () => {
  assert.equal(diffRows("@@ -1 +1 @@\n+a\tb\n")[1].text, "a   b");
});

test("diffRows: 3000 lines and 2000 characters caps", () => {
  const body = Array.from({ length: 3100 }, () => "+x").join("\n");
  assert.equal(diffRows("@@ -0,0 +1,3100 @@\n" + body).length, 3000);
  const long = diffRows("@@ -0,0 +1 @@\n+" + "y".repeat(2500))[1].text;
  assert.equal(long, "y".repeat(1999) + "… (line truncated)");
});

test("diffRows: each - line takes the next old line number", () => {
  assert.deepEqual(diffRows("@@ -5,2 +5,0 @@\n-a\n-b\n").slice(1).map((row) => row.number), [5, 6]);
});

// ---- Candidate repos ----

const scanOut = (...lines) => lines.join("\n") + "\n";
const manyRepos = (n) => Array.from({ length: n }, (_, i) => `./r${String(i).padStart(3, "0")}/.git`);

test("candidateRepos: #BASE sets real, a found .git joins onto it", () => {
  const r = candidateRepos(scanOut("#BASE/work/space", "./a/.git", "./b/c/.git"), "/space", null);
  assert.equal(r.real, "/work/space");
  assert.deepEqual(r.repos, ["/work/space/a", "/work/space/b/c"]);
  assert.equal(r.capped, false);
});

test("candidateRepos: ./.git is the folder itself, and a trailing slash of real is dropped", () => {
  assert.deepEqual(candidateRepos(scanOut("#BASE/work/", "./.git"), "/work", null).repos, ["/work"]);
});

test("candidateRepos: #LIMIT sets capped", () => {
  assert.equal(candidateRepos(scanOut("#BASE/w", "#LIMIT", "./a/.git"), "/w", null).capped, true);
});

test("candidateRepos: the repo above is added when missing and not repeated when present", () => {
  assert.deepEqual(candidateRepos(scanOut("#BASE/w", "./a/.git"), "/w", "/up").repos, ["/up", "/w/a"]);
  assert.deepEqual(candidateRepos(scanOut("#BASE/w", "./a/.git"), "/w", "/w/a").repos, ["/w/a"]);
});

test("candidateRepos: duplicates are dropped and the result is sorted with localeCompare", () => {
  const r = candidateRepos(scanOut("#BASE/w", "./b/.git", "./a/.git", "./b/.git"), "/w", null);
  assert.deepEqual(r.repos, ["/w/a", "/w/b"]);
});

test("candidateRepos: SCAN_MAX found plus an outside above keeps SCAN_MAX in total and is capped", () => {
  const r = candidateRepos(scanOut("#BASE/w", ...manyRepos(SCAN_MAX)), "/w", "/up");
  assert.equal(r.repos.length, SCAN_MAX);
  assert.ok(r.repos.includes("/up"));
  assert.equal(r.capped, true);
});

test("candidateRepos: SCAN_MAX + 1 lines are cut to SCAN_MAX and capped", () => {
  const r = candidateRepos(scanOut("#BASE/w", ...manyRepos(SCAN_MAX + 1)), "/w", null);
  assert.equal(r.repos.length, SCAN_MAX);
  assert.equal(r.capped, true);
});

test("candidateRepos: exactly SCAN_MAX found and no above is not capped", () => {
  const r = candidateRepos(scanOut("#BASE/w", ...manyRepos(SCAN_MAX)), "/w", null);
  assert.equal(r.repos.length, SCAN_MAX);
  assert.equal(r.capped, false);
});

test("candidateRepos: empty stdout keeps base as real and finds nothing", () => {
  assert.deepEqual(candidateRepos("", "/space", null), { repos: [], capped: false, real: "/space" });
  assert.deepEqual(candidateRepos("", "/space", "/up"), { repos: ["/up"], capped: false, real: "/space" });
  assert.equal(candidateRepos("", null, null).real, null);
});

test("SCAN_MAX is 100 and SCAN reports #BASE and #LIMIT", () => {
  assert.equal(SCAN_MAX, 100);
  assert.match(SCAN, /#BASE/);
  assert.match(SCAN, /#LIMIT/);
});

test("candidateRepos: a line that is not a .git hit is ignored", () => {
  assert.deepEqual(candidateRepos(scanOut("#BASE/w", "./notes", "./a/.git"), "/w", null).repos, ["/w/a"]);
});

test("candidateRepos: SCAN_MAX found with the repo above among them keeps them all and is not capped", () => {
  const r = candidateRepos(scanOut("#BASE/w", ...manyRepos(SCAN_MAX)), "/w", "/w/r000");
  assert.equal(r.repos.length, SCAN_MAX);
  assert.equal(r.capped, false);
});

// ---- Push and Publish: push state ----

const sep = "\x1f";
const stateOf = (o) => pushState({ branch: "feat", head: "abc", upstream: "", remotes: "origin\n", config: "", ...o });

test("push state: args ask only the local repo", () => {
  assert.deepEqual(upstreamArgs("feat"), ["for-each-ref", "--format=%(upstream:short)%1f%(upstream:track)%1f%(push:short)", "refs/heads/feat"]);
  assert.deepEqual(remotesArgs(), ["remote"]);
  assert.equal(configArgs()[0], "config");
  // git lowercases the section and key names, so the pattern matches both settings the remote rules read.
  const pattern = new RegExp(configArgs().at(-1));
  assert.ok(pattern.test("remote.pushdefault"));
  assert.ok(pattern.test("branch.feat/x.pushremote"));
  assert.ok(!pattern.test("remote.origin.url"));
});

test("push state: the branch comes from the full ref, so a same-named tag does not matter", () => {
  assert.deepEqual(headRefArgs(), ["symbolic-ref", "-q", "HEAD"]);
  assert.equal(branchOf("refs/heads/main\n"), "main");
  assert.equal(branchOf("refs/heads/feat/x\n"), "feat/x");
  assert.equal(branchOf("refs/heads/heads/main\n"), "heads/main");
});

test("push state: an upstream means push, naming the upstream", () => {
  assert.deepEqual(stateOf({ upstream: `origin/feat${sep}${sep}origin/feat\n` }), { kind: "push", remote: null, upstream: "origin/feat", target: "origin/feat", reason: null });
});

test("push state: the target is where git pushes (push:short), not the upstream", () => {
  const s = stateOf({ upstream: `origin/feat${sep}${sep}fork/feat\n` });
  assert.equal(s.kind, "push");
  assert.equal(s.upstream, "origin/feat");
  assert.equal(s.target, "fork/feat");
});

test("push state: without a push:short the target falls back to the upstream", () => {
  assert.equal(stateOf({ upstream: `origin/feat${sep}\n` }).target, "origin/feat");
});

test("push state: ahead or behind still pushes", () => {
  assert.equal(stateOf({ upstream: `origin/feat${sep}[ahead 2]\n` }).kind, "push");
  assert.equal(stateOf({ upstream: `origin/feat${sep}[behind 1]\n` }).kind, "push");
  assert.equal(stateOf({ upstream: `origin/feat${sep}[ahead 2, behind 1]\n` }).kind, "push");
});

test("push state: no upstream publishes to the only remote", () => {
  const s = stateOf({ upstream: `${sep}\n` });
  assert.equal(s.kind, "publish");
  assert.equal(s.remote, "origin");
  assert.equal(s.upstream, null);
});

test("push state: empty for-each-ref output publishes too", () => {
  assert.equal(stateOf({ upstream: "" }).kind, "publish");
});

test("push state: [gone] publishes", () => {
  const s = stateOf({ upstream: `origin/feat${sep}[gone]\n` });
  assert.equal(s.kind, "publish");
  assert.equal(s.remote, "origin");
});

test("push state: remote order is pushRemote, pushDefault, only remote, origin", () => {
  const remotes = "origin\nfork\nother\n";
  const cfg = (...pairs) => pairs.map(([k, v]) => `${k}\n${v}\0`).join("");
  assert.equal(stateOf({ remotes, config: cfg(["branch.feat.pushremote", "fork"], ["remote.pushdefault", "other"]) }).remote, "fork");
  assert.equal(stateOf({ remotes, config: cfg(["remote.pushdefault", "other"]) }).remote, "other");
  assert.equal(stateOf({ remotes: "up\n" }).remote, "up");
  assert.equal(stateOf({ remotes }).remote, "origin");
});

test("push state: another branch's pushRemote is ignored", () => {
  assert.equal(stateOf({ remotes: "origin\nfork\n", config: "branch.main.pushremote\nfork\0" }).remote, "origin");
});

test("push state: several remotes, no origin, nothing configured is off", () => {
  const s = stateOf({ remotes: "a\nb\n" });
  assert.equal(s.kind, "off");
  assert.equal(s.reason, "Several remotes; set remote.pushDefault or push from the Terminal");
  assert.equal(s.publish, true);
});

test("push state: no remote is off", () => {
  const s = stateOf({ remotes: "" });
  assert.equal(s.kind, "off");
  assert.equal(s.reason, "No remote");
});

// ---- Delete branch ----

test("delete branch: -d without Force, -D with it", () => {
  assert.deepEqual(deleteBranchArgs("feat/x", false), ["branch", "-d", "--", "feat/x"]);
  assert.deepEqual(deleteBranchArgs("feat/x", true), ["branch", "-D", "--", "feat/x"]);
});

test("delete branch: a name starting with - stays after --", () => {
  assert.deepEqual(deleteBranchArgs("-f", false), ["branch", "-d", "--", "-f"]);
});

test("remoteRefs: branches, HEAD symref goes to defaults, several remotes", () => {
  const out = [
    "refs/remotes/origin/HEAD" + US + "refs/remotes/origin/main",
    "refs/remotes/origin/main" + US,
    "refs/remotes/origin/feat/x" + US,
    "refs/remotes/up/HEAD" + US + "refs/remotes/up/dev",
    "refs/remotes/up/dev" + US,
  ].join("\n") + "\n";
  const { branches, defaults } = remoteRefs(out);
  assert.deepEqual([...branches].sort(), ["origin/feat/x", "origin/main", "up/dev"]);
  assert.deepEqual([...defaults].sort(), ["origin/main", "up/dev"]);
});

test("remoteRefs: empty output has nothing", () => {
  const { branches, defaults } = remoteRefs("");
  assert.equal(branches.size, 0);
  assert.equal(defaults.size, 0);
});

test("remoteRefs: a HEAD without a symref adds no default", () => {
  const { branches, defaults } = remoteRefs("refs/remotes/origin/HEAD" + US + "\n");
  assert.equal(branches.size, 0);
  assert.equal(defaults.size, 0);
});

test("remoteRefsArgs reads refs/remotes with the symref", () => {
  assert.deepEqual(remoteRefsArgs(), ["for-each-ref", "--format=%(refname)%1f%(symref)", "refs/remotes"]);
});

test("splitRemote: plain, longest prefix for a remote with a slash, no match", () => {
  assert.deepEqual(splitRemote("origin/feat/x", ["origin"]), { remote: "origin", branch: "feat/x" });
  assert.deepEqual(splitRemote("team/fork/main", ["team", "team/fork"]), { remote: "team/fork", branch: "main" });
  assert.equal(splitRemote("other/main", ["origin"]), null);
  assert.equal(splitRemote("origin", ["origin"]), null);
  assert.equal(splitRemote("origin/", ["origin"]), null);
});

test("sameName: none, one, several remotes", () => {
  const refs = remoteRefs(["refs/remotes/origin/x" + US, "refs/remotes/up/x" + US, "refs/remotes/up/y" + US].join("\n"));
  assert.deepEqual(sameName("z", ["origin", "up"], refs), []);
  assert.deepEqual(sameName("y", ["origin", "up"], refs), ["up"]);
  assert.deepEqual(sameName("x", ["origin", "up"], refs), ["origin", "up"]);
});

test("sameName: leaves out a remote where the branch is the default branch", () => {
  const refs = remoteRefs(["refs/remotes/origin/main" + US, "refs/remotes/origin/HEAD" + US + "refs/remotes/origin/main", "refs/remotes/up/main" + US].join("\n"));
  assert.deepEqual(sameName("main", ["origin", "up"], refs), ["up"]);
  assert.deepEqual(sameName("main", ["origin"], refs), []);
});

test("delete remote: -- and a full refspec keep - and + names from being options or force", () => {
  assert.deepEqual(deleteRemoteArgs("origin", "feat/x"), ["push", "--delete", "--", "origin", "refs/heads/feat/x"]);
  assert.deepEqual(deleteRemoteArgs("origin", "-x"), ["push", "--delete", "--", "origin", "refs/heads/-x"]);
  assert.deepEqual(deleteRemoteArgs("origin", "+x"), ["push", "--delete", "--", "origin", "refs/heads/+x"]);
  assert.deepEqual(dropRemoteRefArgs("origin", "-x"), ["branch", "-d", "-r", "--", "origin/-x"]);
});

test("remoteGone: both of git's messages for a branch that was already gone", () => {
  assert.equal(remoteGone("error: unable to delete 'x': remote ref does not exist\nerror: failed to push"), true);
  assert.equal(remoteGone("remote: warning: deleting a non-existent ref\nTo /srv/r.git\n - [deleted]         x"), true);
  assert.equal(remoteGone("remote: Permission denied"), false);
  assert.equal(remoteGone(""), false);
});

test("remoteRefMissing: only the failing message, where the tracking ref is left to drop", () => {
  assert.equal(remoteRefMissing("error: unable to delete 'x': remote ref does not exist"), true);
  assert.equal(remoteRefMissing("remote: warning: deleting a non-existent ref"), false);
  assert.equal(remoteRefMissing(""), false);
});

test("deletedHash: the hash git prints when it deletes a branch", () => {
  assert.equal(deletedHash("Deleted branch feat/x (was abc1234).\n"), "abc1234");
  assert.equal(deletedHash("Deleted branch +y (was 4213317)."), "4213317");
  assert.equal(deletedHash("warning: deleting branch 'x' that has been merged\nDeleted branch x (was 0123abc)."), "0123abc");
  assert.equal(deletedHash(""), null);
});

test("push state: detached HEAD and no commits are off", () => {
  assert.deepEqual([stateOf({ branch: null }).kind, stateOf({ branch: null }).reason], ["off", "Detached HEAD: nothing to push"]);
  assert.deepEqual([stateOf({ head: null }).kind, stateOf({ head: null }).reason], ["off", "No commits yet"]);
});
