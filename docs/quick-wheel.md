---
title: "Quick wheel: what it does, where its state lives, how the pick is made"
tags: [docs, wheel, events, privacy]
updated: 2026-12-20
---

# Quick wheel

`wheel.html` (src/wheel: App.tsx, Wheel.tsx, wheel.ts, main.tsx). A prize wheel for org events, ported from the
SC-ORG-BOT Quick Wheel page (`QuickWheelPage.tsx`, `Wheel.tsx`, `EntryForm.tsx`) without anything that needs the
bot's API or an account. Home card group: Org events.

## What it does

- **Names**: type one, several separated by commas or semicolons, or paste a list (one per line or tab separated).
  A comma or semicolon list pasted on one line goes in whole too; the box has no length cap, so a long list is never
  cut. Up to 60 names of up to 40 characters: a longer name is cut and the page says how many were; names that do not
  fit on the wheel are counted in the same note. Control, zero-width-space and text-direction characters are
  removed; the zero-width joiner and non-joiner (U+200D, U+200C) stay, so emoji sequences and Persian / Indic names
  are kept whole. A name may be in the list twice: it gets two slices, two chances.
- **Prize**: an optional label (up to 60 characters) shown with each win and in the winners log.
- **Modes**:
  - *Spin to win*: every spin picks a winner; everyone stays on the wheel.
  - *Elimination*: the name the wheel stops on is out, off the wheel and off the list.
  - *Round robin*: each entry can win once per round; the winner leaves the wheel but stays on the list (marked
    "won"). *Next round* puts everyone back.
  - In elimination and round robin the winner stays on the wheel for 1.5 s, then leaves. Spin, Add, Remove, the
    mode switch and Reset wait for that. Only one entry leaves (`removeOne`), so a name entered twice keeps its
    other entry.
  - Removing a list entry marked "won" (round robin) takes one off the won count, not off the wheel: a name entered
    twice keeps its unspent entry on the wheel.
  - Once the wheel is down to one name (or none), the reason shows under the result and is announced with it
    ("B is the last one standing.", "B is the last one left this round. Next round puts everyone back.").
  - Switching mode starts over from the whole list (a round robin half done is not carried into another mode).
- **Winners log**: newest first, with the prize, or "out" for an elimination. Kept in memory only: it clears when
  the page is closed. *Clear log* empties it; the top bar *Reset* refills the wheel from the list and clears the log
  and the result, keeping the names and the prize. *Clear list* (with a confirm) removes every name.

## Where the state lives

Nothing is sent anywhere: the page makes no network calls and has no server, and the address carries the state
only in its fragment (after `#`), which browsers never send to the web host: not on reload, not in the `Referer`
of a link click or an asset request.

- **localStorage** `lab:wheel:v1` = `{ names: string[], prize: string }`, on this device only. Read through
  `src/shared/persist.ts` (every access in try/catch: private mode or blocked storage only means nothing is saved)
  and cleaned by `fromSaved` (not an array: no list; names cleaned and capped). Writing starts with the player's
  first change, names and prize apart: opening someone's link and editing only the prize saves the prize and leaves
  the saved list as it was; the list is written once it is edited (add, remove, clear, an elimination).
- **The address fragment** (`#n=Ann&n=Bo&p=Prize&mode=elimination`): `n` once per name in list order, `p` the
  prize, `mode` when not spin to win. Links made before the state moved there (`?n=…`) still open (`linkFrom`
  prefers the fragment, else the query) and are rewritten to the fragment at once; other query keys stay. A wheel
  link pasted into an open tab's address bar (only the fragment changes) reloads the page to load it. Defaults are left out (the sample names, no prize, spin to win). `parseLink` drops bad values
  (unknown mode, blank names) and caps the list (60), each name (40) and the prize (60). A list that would make the
  query longer than 6 000 characters is left out of the link whole (a cut list would lose names on reload); the
  prize and mode stay in it. The Names card then says so, and Copy link confirms "Copied without names" (announced
  "link copied without the names (list too long)").
- **Which list shows first** (`startNames`): the link's, else the saved one (even an empty list), else the sample
  (Alpha … Echo). A link with names brings its own prize (none if it has none); a link without names uses its
  prize, else the saved one. When the link's list differs from a non-empty saved one, a notice offers *Use my saved
  list*.
- The page says it in the Names card: the names and the prize stay in this browser; the address carries them after
  a `#`, never sent to the web host; they leave the browser only in a link the player copies and shares.

## How the pick is made

All in `src/wheel/wheel.ts` (no DOM; tests in `tests/wheel.test.ts`).

1. `randomBelow(n)` draws 32-bit integers from `crypto.getRandomValues` and rejects any draw at or above the
   largest multiple of `n` below 2^32, then takes the remainder. Every slice is equally likely: no modulo bias.
2. `planSpin` picks the slice **before** the wheel moves, then the number of whole turns (5 to 8) and a stop point
   inside the slice (at most 35 % of the slice width from its centre, so never on an edge), with the same
   generator.
3. `stopRotation` turns that into the final rotation (`slicePath` / `slicePoint` draw the slices; a test checks the
   drawn geometry against `sliceAt` and `stopRotation`). Slices start at the top and run clockwise; the pointer is
   fixed at the top; `sliceAt(rotation, n)` is the slice under it. The tests check, for 2 to 60 slices, every
   slice, several start angles and offsets, that `sliceAt(stopRotation(...))` is the picked slice.
4. `Wheel.tsx` only animates to that rotation (requestAnimationFrame, ease-out, 4.6 s) and reports back; the page
   then records the pick it already made. With `prefers-reduced-motion: reduce` there is no animation: the wheel
   is set at the stop at once.

## Accessibility

- The wheel is an SVG `role="img"` ("Wheel with N entries"); the names are in the list beside it. Labels shrink with
  the slice count and are cut with an ellipsis to fit; on the left half they are turned to read left to right.
- Spin is a real button in the hub (Enter / Space). While it can do nothing (spinning, the 1.5 s hold, fewer than
  2 entries) it is `aria-disabled`, not `disabled`, so keyboard focus stays on it: Enter / Space again spins again.
  Its name while spinning is "Spinning" (the visible "…" is hidden from assistive tech).
- Focus is kept when a control goes away: Remove moves it to the next Remove button (the one above for the last
  row, the add box when the list empties); Clear list, *Use my saved list* and *Keep these* to the add box;
  *Refill wheel* to Spin. The result is announced in a polite `role="status"` live region
  ("Winner: Ann, wins Cutlass", "Eliminated: Bo").
- Mode is a segmented control (arrow keys); every remove button has its own label ("Remove Ann").
- Timers (the 1.5 s removal, the copy confirmation) and animation frames are cleared on unmount; a clipboard write
  that settles after unmount sets nothing.
- Long names and prizes without spaces wrap (`overflow-wrap: anywhere`) under the wheel: no sideways scroll on a
  phone.

## Checks

```bash
node --no-warnings tests/wheel.test.ts   # part of npm test
npm run build && npm run check:wheel     # Chromium on the built page: privacy, focus, hold, overflow, link vs saved
npm run previews wheel                   # public/previews/wheel.webp (dev server on :5199)
```
