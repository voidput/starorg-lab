---
title: "List kit: shared UI for long filtered lists"
tags: [docs, ui, missions, blueprints]
updated: 2026-12-30
---

# List kit: shared UI for long filtered lists

Page-agnostic parts for the Missions and Blueprints pages (after the StarOrg Codex Blueprints screen): facet chips,
grouping with folds, a windowed grouped table and list, sorting, view picker, search keys and highlight, More
filters, progress and owned marks, and a detail panel. Everything is exported from `src/ui/index.ts`. Pure helpers
have plain-node tests in `tests/listing.test.ts`. A dev-only demo of every part on 5 000 rows:
`npm run dev`, then `/dev/ui-kit.html` (`src/dev/KitDemo.tsx`; not a build input, not in the nav).

## Typical page flow

```ts
const base = rows.filter((r) => matchesQuery(r.hay, st.q));                    // search
const counts = countBy(base.filter(otherFacets), (r) => r.kind);               // facet counts
const sorted = sortByKeys(base.filter(allFacets), sortKeysFor(FIELDS, sort, ["name"]));
const groups = st.group ? groupBy(sorted, { key, label, order, stat: ofStat(isOwned) }) : null;
const fold = useFolded(st.group ? `lab:<page>:fold:${st.group}` : null);
const items = flattenGroups(groups, sorted, fold.folded, (r) => r.id);
const hidden = st.q ? rowsInFolded(groups, fold.folded) : 0;                 // FoldedNotice
```

Render `items` with `GroupedTable` (table view) or `WindowedList` (cards / plan lists). The sort state
`{ key, dir }` is one object shared by `SortControl` and the table's column heads.

## Pure helpers

- `src/ui/listing.ts`: `togglePick`, `pickOne`, `toggleIn`, `countBy`; `groupBy` + `ListGroup<T,S>`
  (`id`, `label`, `rows`, `count`, `stat`), `byIdOrder`, `byLabelOrder`, `byCountOrder`, `ofStat`;
  `flattenGroups` + `ListItem<T,S>`, `rowsInFolded`, `groupOf`, `indexOfKey`; `stepIndex`, `navIndex`;
  window math `prefixOffsets`, `indexAt`, `windowRange`, `revealOffset`.
- `src/ui/sort.ts` (new part): `SortKey<R>`, `compareValues` (empty last both ways, numeric-aware strings),
  `sortByKeys` (stable multi-key), `sortKeysFor` (active field + tie fields). `nextSort` (header click) was there.
- `src/ui/highlight.ts`: `queryWords`, `matchRanges` (folded: case, accents, punctuation off), `matchesQuery`,
  `highlightParts`.
- `src/ui/progress.ts`: `pctOf`, `ofText`.
- `src/contracts/extras.ts`: `contractExtras(missionsData, only?)` gives per contract id the faction names,
  the standing needed and the type label (to join the missions file onto blueprint sources); `standingNeeded`,
  `factionLabel`.

## Top bar menus

`AppBar` shows the pages as five menus (Combat, Ships, Missions, Navigation, More) from 640 px, and as one menu button with
a side sheet on a phone (`src/ui/PageNav.tsx`). A page lands in the menu of its `group` (`NAV_SECTIONS` in
`src/ui/pages.ts`), so a new page needs no change here; a new group must be added to a section (`tests/pages.test.ts`
fails otherwise).

## Components and hooks

- `FacetChips` (multi or single pick, counts, zero = dim / disable / hide, labelled group; `stack` puts the label above the chips, for a Sheet). The pages keep zero
  chips dimmed in place (no bare label, no sideways shift while typing).
- `useFolded`, `GroupHeader`, `GroupSection`, `FoldAllButton`, `FoldedNotice` (`src/ui/Groups.tsx`).
- `GroupedTable` (windowed table with group heads on the DataTable look), `WindowedList` (windowed self-scrolling
  list), both with one tab stop and arrow / Page / Home / End keys (`useRowNav`) and a `ListHandle` for
  focus / scroll from outside (`scrollToKey` returns false when no item has the key yet, so a page can retry after
  its next render). A key move also scrolls the page when the focused item would leave the window. `useWindowed`
  is the windowing hook under both. Both scrollers set `overflow-anchor: none` (the browser's scroll anchoring
  otherwise shifts a reveal when the spacer rows resize), and a reveal stays pinned for ~0.9 s: if the frame or
  the items move under it (the fill height re-measured, a late re-render) it is applied again, until the user
  scrolls, touches, clicks or types.
- `useFillHeight(ref, watch, ready, min?, gap?)` (+ pure `fillHeight`): the CSS height that makes a list frame
  fill the window from its top down (give it to `GroupedTable maxHeight` or a `WindowedList` style), measured again
  when the toolbar above (`watch`) or the window resizes.
- `SortControl` (field select + direction button; `disabled` when the list shown has its own order).
- `ViewPicker` (radio group, roving tabindex: arrows move focus, Enter / Space pick; never shrinks below its
  buttons).
- `SearchBox` + `useSearchKeys` (`/` focuses, Escape clears, ArrowDown hands over to the list), `Highlight`.
- `TabList` / `TabPanel` (tab strip or rail with badges; one tab stop, arrow keys, Home and End). Used by snares and trade.
- `MoreFilters` (popover from 48rem up, Sheet below; count badge; Clear filters; `label="Filters"` is the phone finder: every filter in one Sheet).
- `ProgressBar`, `OwnMark` (`src/ui/Progress.tsx`).
- `DetailPanel` (side panel from 80rem up, Sheet below; Close, Escape, focus back to the opener), `useDetailWide`.
  The list pages pass `focusOnOpen={false}` (focus stays in the list, arrows keep moving, Tab reaches the panel;
  the phone Sheet still takes focus) and `wrapTitle` (long names wrap instead of being cut).
- `DataTable.tsx` now also exports `SortHeaderCell`, `columnClass`, `ROW_STATE` (DataTable itself unchanged).

## Back closes a detail, and a page that loads without jumping

- `useBackCloses({ query, depth, onWalk, ready })` (`src/ui/useBackCloses.ts`) keeps the address on the page's state and
  makes the browser's Back close what is open before it leaves the page. `depth` is how many things are open: 1 for a
  detail, 2 for a place on an open planet surface (Map) or a blueprint over a contract (Blueprints, Plan). Opening adds
  one history entry; going from one row to the next does not. `onWalk` sets only what is open from the address, so
  filters changed meanwhile stay. A page that uses it must not call `history.replaceState` for its state itself. The
  steps are worked out in `src/ui/backSteps.ts` (`tests/back_steps.test.ts`). Used by Missions, Blueprints, Resources
  and Map; Ships and Trade routes have their own.
- `PageLoading` (`src/ui/PageShell.tsx`) is the page while its data loads: as tall as the window, and with `rail` in the
  loaded page's columns, so the footer and the content do not move when the data arrives. `LOADING_MIN` is the same
  height for a page with its own `<main>`.
- Slow sums over every ship go in slices before the data is shown (`warmRows` in `src/ranking/model.ts`): all at once
  they hold a phone up for about a second.

## Rules the parts assume

- Windowed rows have fixed heights: `GroupedTable` rows do not wrap (cells truncate; `wrap` columns are ignored).
  A cell may clamp to two lines only when the table's `rowHeight` leaves room for them (Missions on a phone: 44).
- The first table column is the name: with `onRowClick` it becomes the row's button (so no buttons inside it).
  Buttons in other cells are extra tab stops; use `OwnMark` with `onToggle` there sparingly.
- Fold state is per grouping: give `useFolded` a key per group-by mode (`lab:blueprints:fold:kind`).
- View state stays in each page's `state.ts` (URL + localStorage); the kit holds no page state except folds.

## Undo, and the rail in the page

- `src/ui/Undo.tsx`: `useUndo()` + `UndoBar` offer 20 seconds to put back what was just cleared. Trade, Time to kill and
  FPS kit use it for their Reset. Reset there changes the page's state in place (`freshState` in each `persist.ts`), so
  the old state is still at hand; kits saved after a reset survive its undo.
- `PageShell railInPage`: below the rail breakpoint the rail stands in the page instead of in the sheet. FPS kit uses it
  while a visit starts with nothing worn. A new `shutKey` closes the sheet (a whole kit was loaded from it).
- Time to kill: below the rail breakpoint `Answer.tsx` puts the target and every build's total above the builds. Every
  time says what it assumes about aim (`hitsText`: "if every shot hits"). The shield and armour choices sit behind one
  line, "Standard rules", which counts the ones changed.
- Map: a place on the ground picked in the search or a list opens its planet's surface.
