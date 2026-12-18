# Git Graph

A Herdr App mod that shows one git repository's history as branch lanes, inside a Herdr space.

## Language

**Space**:
A Herdr working area with its own folder, tabs and terminals; each Git Graph belongs to one.
_Avoid_: Workspace, project

**Repo**:
The git repository a Git Graph is currently showing, chosen from the **Candidate repos** of its **Space**.
_Avoid_: Project, folder

**Candidate repos**:
Every git repository found in or around a **Space**'s folder that the graph can switch to.
_Avoid_: Repo list, nested repos

**Default repo**:
The **Candidate repo** a **Space** opens its Git Graph on, set by the person.
_Avoid_: Pinned repo, preferred repo, main repo

**Tab**:
One of the two places a Git Graph can be open: as a tab in the main area of its **Space**.
_Avoid_: Layout, pane, block

**Side panel**:
The other place a Git Graph can be open: the column at the right edge of the app, shared with other mods and showing one of them at a time.
_Avoid_: Panel, right panel, drawer, layout

**Header**:
The strip at the top of a Git Graph that names the **Repo** and current branch and holds the buttons that work on the whole **Repo**; not every button in it is an **Action**.
_Avoid_: Toolbar, top bar, action bar

**Details**:
The whole area that appears below the commit list when a commit is selected.
_Avoid_: Details pane, details panel

**Commit info**:
The part of **Details** that describes the selected commit and lists its changed files, next to the diff.
_Avoid_: Details, commit details

**Uncommitted changes**:
The row above the newest commit that stands for what the working tree has changed since HEAD; it is listed like a commit but is not one.
_Avoid_: Worktree commit, working tree row, fake commit

**Upstream**:
The remote branch the current branch is set to track; a branch without one has never been **Published** (or its remote branch was deleted).
_Avoid_: Remote branch (that means any local copy of a branch on a remote), tracking branch

**Push**:
Sending the current branch's new commits to its **Upstream**.
_Avoid_: Sync, upload

**Publish**:
Sending a current branch that has no **Upstream** to a remote, which creates the branch there and makes it the **Upstream**.
_Avoid_: First push, initial push, create remote branch

**Remote branch**:
The local copy of a branch on a remote, as of the last fetch; it says nothing certain about what the remote holds now.
_Avoid_: Tracking branch, origin branch

**Delete on remote**:
Removing a branch from the remote itself, which also drops its **Remote branch**; unlike every other button it changes what other people see.
_Avoid_: Delete remote branch, remote delete

**Force delete**:
Deleting a local branch that is not merged, so its own commits may end up on no branch at all.
_Avoid_: Hard delete

**Delete dialog**:
The box that asks for confirmation before any delete, naming what will be deleted.
_Avoid_: Popup, delete prompt, confirm box

**Action**:
Something the person starts from a button that changes the **Repo** or a remote, such as Fetch, **Push**, Checkout or a delete.
_Avoid_: Write, operation, command

**Refresh**:
Re-reading everything the graph shows, started by the person: the **Candidate repos** and the history.
_Avoid_: Reload, reload all

**Reload**:
Re-reading the history on its own, after files change or an **Action** ends; the person does not start it.
_Avoid_: Refresh, auto-refresh, load
