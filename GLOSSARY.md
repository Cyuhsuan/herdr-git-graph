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
