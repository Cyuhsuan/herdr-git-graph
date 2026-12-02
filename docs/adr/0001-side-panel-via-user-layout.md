# Side panel entry comes from the person's layout, not from the mod

A Git Graph can be open as a **Tab** or in the **Side panel**, but Herdr gives a mod no way to declare a side-panel entry: the right column, its stack and the tab bar buttons all belong to the person's own layout and tab bar mod. We decided the mod only has to work in both places and move itself between them; adding the Git Graph block to the layout stays a manual README step, and that block carries `props: {"side": true}` so the instance knows it is the **Side panel** one. The mod never calls `layout.set`.

## Considered Options

- **Mod inserts itself with `layout.set`**: works out of the box, but rewrites a layout the person owns, cannot touch Herdr's built-in read-only layouts, and breaks the "no layout of its own" rule this mod follows for the tab bar button too.
- **Infer the place from the layout tree and the pane list instead of a prop**: no extra field for the person to write, but an instance cannot tell which pane or block is itself, so it guesses wrong when both a tab and a side block exist.

## Consequences

- Installing the mod alone gives only the **Tab**. Until the layout step is done, the switch button is shown disabled with a hint pointing at the README.
- The mod reads the layout tree by the fixed ids `panel` and `panel-body`, the same ones Herdr's main layout and tab bar use. A layout that renames them is treated as having no **Side panel**.
