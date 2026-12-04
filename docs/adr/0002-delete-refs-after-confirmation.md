# Buttons may delete branches, always after a Delete dialog

Git Graph's buttons used to promise that none of them deletes anything. We now let them delete a local branch (also a **Force delete**) and **Delete on remote** a branch, following VS Code's Git Graph, so cleaning up branches no longer needs the Terminal. The promise becomes: nothing rewrites history, and nothing is deleted without a **Delete dialog** naming it.

## Considered Options

- **Keep the promise and name deleting a branch as one more exception** (as Fetch's `--prune` was): smaller change, but each new delete would add another exception to a rule that then no longer says anything.
- **Only `git branch -d`**: nothing unmerged can be lost, but most branches worth deleting after a squash merge count as unmerged, so the button would mostly fail.

## Consequences

- A **Force delete** can leave commits on no branch; the success message shows the old hash (`was abc1234`) so it can be restored.
- **Delete on remote** changes what other people see; it never uses `--force` and runs only from the dialog. The local branch is deleted first and the remotes after it, like VS Code's Git Graph; a remote that fails is named and the local branch stays deleted.
- The current branch and a remote's default branch (the one `<remote>/HEAD` points to) cannot be deleted from the graph: not from the remote row, and "Delete on remote" never lists a remote where the branch is its default branch.
- Tags are not deleted; rewriting history (reset, rebase, force push) stays out.
