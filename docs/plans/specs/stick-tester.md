---
title: "Stick tester: joystick, throttle, pedal and gamepad input in the browser"
tags: [docs, plans, specs]
updated: 2026-12-13
status: draft
---

# Stick tester: joystick, throttle, pedal and gamepad input in the browser

`sticks.html` on https://lab.starorg.tools/: plug in a stick, throttle, pedals or gamepad, see what the browser
hears from it, check axes and buttons for faults, and (with a Star Citizen `actionmaps` file) see what each
control is bound to. Everything runs in the page; nothing is uploaded.

Depends on [unified-lab](unified-lab.md) (registry row `sticks`, file `sticks.html`, nav label "Stick tester",
home group Controls, `lab:` storage prefix, query-string URL state, phase S1) and on
[merge-bindscape](merge-bindscape.md) (the source of the two input files, and BS1 for the binds of phase ST3).
This spec owns the `sticks` registry row and the page design; merge-bindscape only moves code. Its phase BS2
and phase ST1 here are the same work, done once, under this spec.

## Goal

- A stick owner sees every connected controller, every axis, button and hat the browser exposes, live.
- Faults are findable without tools: off-centre axis, noise, drift, short travel, dead or bouncing button.
- A Star Citizen player sees the game's name for each control (`js2 button5`) and what it is bound to.
- A help request can carry a text report instead of a video of a hand on a stick.
- Every number on the page says whether it is measured or our interpretation, and what the browser cannot see.

## Users and jobs

- Stick owner with a suspect axis: "is my twist drifting, or is it my deadzone?"
- New HOSAS / HOTAS owner: walk every control once, see none is dead, learn which stick the game calls js1.
- Player whose binds "stopped working" after a replug or a patch: compare browser order, game slots, file.
- Linux / Wine player: see what the browser sees and read plainly what it cannot say about Wine.
- Helper on Discord / Spectrum: read a pasted report.
- Author of the maneuver trainer: reuse the axis and stick widgets for its input overlay.

## Scope

In: Gamepad API tester (devices, axes, buttons, hats), axis health tests, button walk, deadzone / curve preview
(display only), update-rate readout, Star Citizen bind lookup from a loaded `actionmaps` file, text report.

Out: writing device firmware, calibration or game settings (the editor in `binds.html` edits files; this page
never does); latency or USB poll-rate measurement; force feedback / rumble tests; recording the game's own
input; any backend; device models from other vendors; a database of "known good" values per device model.

Candidate features, each decided:

| Feature | Decision | Reason |
|---|---|---|
| Device list: name, vendor / product id, axis / button counts, connect / disconnect | Keep, ST1 | All from `Gamepad.id`, `axes.length`, `buttons.length`, `gamepadconnected` / `gamepaddisconnected` |
| Hat count | Keep as "inferred", ST1 | The API has no hat concept; we detect hat-like axes (see Browser limits) |
| Twins (left and right stick of one model) told apart and remembered | Keep, limited, ST1 | Told apart in a session by `Gamepad.index` and a "press a button on it" prompt; remembered only as a guess (no serial number is exposed) |
| Live axes: raw value, min / max reached, range coverage | Keep, ST1 | Measured |
| Centre offset | Keep, ST1 | Measured over a hands-off capture; needs the axis kind (centred / end-resting / free) |
| Deadzone and response-curve preview | Keep, ST1 | Pure function over the raw value; display only; formula is ours |
| Jitter at rest, drift over time | Keep, ST2 | Measured over capture windows; verdict thresholds are ours |
| Guided sweep: stuck, jumping or non-monotonic regions | Keep, ST2 | Needs a slow sweep; regions are inferred from time, so low confidence and said so |
| Resolution estimate (distinct values, smallest step) | Keep, ST2, as a lower bound | The browser may quantise before we see the value |
| Press log, simultaneous-press count, never-pressed checklist | Keep, ST1 | Measured; checklist grouped by physical control when a VIRPIL profile is chosen |
| Chatter / bounce detection | Keep, ST2, with a stated floor | Only bounces longer than one poll interval are visible |
| Observed update rate | Keep, ST1 | From `Gamepad.timestamp` changes; labelled "as seen by this page" |
| Pedals and toe brakes | Keep, ST1 | Axis kind "end-resting"; differential brake pair shown side by side |
| Twist axis | Keep, ST1 | A centred axis; drawn as a rotation on the stick pad |
| Throttle detents | Defer, ST4 | Needs a capture-and-repeat flow; physical detents without a switch are invisible to any software |
| Star Citizen binds: action per control, unbound, bound twice, js index versus browser order | Keep, ST3 | Bindscape's adapter and pairing code already do the lookups |
| Report: text | Keep, ST2 | Clipboard and `.txt` / `.json` download; nothing uploaded |
| Report: image | Defer, ST4 | Canvas pattern exists (`src/ttk/exportImage.ts`); text answers the job first |
| 3D device view | Reject on this page; link to the device card in `binds.html` | merge-bindscape guards "`sticks.html` reaches no three chunk"; model rights are open; the page must be whole without it |
| WebHID raw mode | Defer, ST4, behind a measurement | Chromium only, permission prompt, needs a report-descriptor parser (below) |

## What exists today (Bindscape, read-only at `~/git/scsticks` `bb08250`)

The "Live input" panel of the editor; 325 lines in `src/features/live/`.

- `gamepads.ts` (55 lines): `buttonName(i)` = `button{i+1}`; `AXIS_NAMES` = x, y, z, rotx, roty, rotz, slider1,
  slider2 by axis index, `null` past index 7; `usbIds()` reads vendor / product from `Gamepad.id` in the Chrome
  form `(Vendor: 3344 Product: 43f4)` and the Firefox form `3344-43f4-...`; `productIds()` reads them from the
  DirectInput GUID in the game's Product string (`{PPPPVVVV-...}`); `slotForGamepad()` returns the one `jsN`
  whose Product has the same vendor and product id, ignoring the high PID bit (VIRPIL sets it by configuration),
  and `null` when none or several match; `gamepadName()` strips the id noise.
- `usePadInput.ts` (96 lines): one `requestAnimationFrame` loop over `navigator.getGamepads()`; calls back on a
  button's rising edge and when an axis first passes |0.5| (`AXIS_THRESHOLD`); keeps the pad list as
  `{ index, id }`. Pairing by hand is stored in localStorage `bindscape_gamepad_slots` as
  `{ [Gamepad.id]: "jsN" }`; `slotFor()` = hand pairing, else USB-id match. No connect / disconnect events.
- `LiveInput.tsx` (174 lines): a fixed bottom-right panel opened from `src/features/hardware/HardwareView.tsx`.
  Needs an open file (`Session`) and the hardware context. Shows the last input only: slot, label, game input
  name, the bindings on it from the file and the game defaults still in force (`liveDefaults`), or "not paired"
  with a slot picker per pad; optional jump to the row (`jumpTo`). Its own text: "Button numbers follow the
  browser's order, which can differ from the game's on some setups. Hats are not read."
- `src/features/essentials/BindDialog.tsx` uses the same hook to capture "press the button to bind".
- Labels: `src/devices/buttons.js` `buttonsForDevice(deviceKey, productName)` resolves, in order, a name the
  user typed (`bindscape_custom_names`), the VIRPIL profile the user picked for that slot
  (`bindscape_device_profiles`, keyed by `jsN`), then `src/devices/labels.js` (two product names, both WarBRD-D).
  `src/devices/virpil-profiles.js` (generated, 6395 lines): 61 profiles, `buttons` only, each
  `{ label, controlIdx }`, highest button 59. No axis or hat entries, and no USB id to profile table: the
  profile is always chosen by hand.
- 3D: `src/devices/models.js` maps a profile key to one of 22 `.glb` by ordered substring tests;
  `src/features/hardware/ModelViewer.tsx` lazy-loads `<model-viewer>`; `model-highlight.ts` lights materials
  named `MCtrl_<controlIdx>` on row hover and maps a click on the model back to a row; `useModelAvailable.ts`
  HEAD-checks the file so a missing model reserves no space. None of it is driven by live input.
- Tuning: `src/features/tuning/` edits what the file holds, through `src/games/star-citizen/adapter.js`:
  invert and `exponent` per option group, `deadzone` (0 to 0.9) and `saturation` (0.05 to 1) per axis, only for
  devices whose Product carries a hardware id. It shows numbers, no curve and no live value.
- Game side: devices are `<options type="joystick" instance="N" Product="...">`, `jsN` = instance N
  (`docs/architecture.md`, "Star Citizen specifics"). Hat binds exist in the game data (`hat1_up` and the other
  three in `public/data/games/star-citizen/actions.json`) and pass through the adapter as plain input names.
- `src/lib/saved-file.ts`: the open files per game in localStorage `bindscape_saved_file_<game>`.

Known limits (verified in the code above): no raw axis value, range, centre or noise is shown or kept; axes past
the eighth are dropped; hats are not read; no update rate; no press history; two pads with the same `Gamepad.id`
share one pairing key, and two slots with the same USB id get no automatic pairing; nothing works without an
open file; no labels for non-VIRPIL devices.

Test coverage: `tests/gamepads.test.ts` (5 tests: id parsing for both browsers, GUID parsing, pairing with the
PID bit, the twin refusal, names). `usePadInput` and `LiveInput` have no unit test; the manual puppeteer script
`tests/e2e/features.mjs` replaces `navigator.getGamepads` with one fake 32-button pad and presses a button (not
in CI). Tuning: `tests/tuning.test.tsx` and `tests/star-citizen-tuning.test.mjs`.

## Browser capabilities and limits

Nothing here was run in a browser for this spec. "Code" = verified in the Bindscape source; "test" = stated from
general knowledge of the platforms and to be confirmed on the owner's hardware before the UI text is written
(list under To measure).

- Polled, not event-driven: the page asks `navigator.getGamepads()`; only connect / disconnect are events.
  Bindscape polls once per animation frame (code), so what it sees is capped at the display refresh rate.
- Not visible until used: a controller appears only after a button press (in some browsers an axis move) while
  the page is focused. Bindscape's panel says so (code); which inputs count per browser: test.
- Secure context: the API is specified for secure contexts; Pages is HTTPS and `localhost` counts. Test: plain
  `http://` LAN preview.
- Caps: Chromium is understood to cap a pad at 32 buttons and 16 axes; VIRPIL devices can be configured with
  more (the profile data goes to button 59, code). Buttons past the cap would be invisible and unreported, so
  the page shows "32 buttons (browser limit reached?)" whenever a count sits exactly on a cap. Firefox caps and
  the Linux kernel's own joystick button limit: test.
- Hats: no API concept. Non-standard pads report them as one axis with discrete steps and an out-of-range rest
  value (Chromium on Windows), as an X / Y axis pair with values -1, 0, 1 (Linux), or as four buttons. We
  classify an axis as hat-like from its values (rule under Model) and let the user correct it. All of this: test.
- `mapping: "standard"` pads (Xbox, DualSense) get the standard button names; flight gear reports `""` and gets
  index names. Triggers are analogue `buttons[i].value`.
- Identity: `Gamepad.id` carries name and, usually, vendor / product id in two browser-specific formats (code);
  no serial number. Twins have equal ids. `index` is stable while connected, not across replug or restart.
- `Gamepad.timestamp` changes when the browser took new data; the count of changes per second is the update
  rate "as seen by this page". It is bounded by our poll rate and by the browser's own internal polling
  interval. It is not the USB poll rate and no latency can be derived: there is no input-side clock.
- Background: `requestAnimationFrame` stops in a hidden tab and timers are throttled; browsers may also withhold
  pad data from an unfocused window. So the page cannot watch the stick while the game has focus. The page
  pauses its captures on `visibilitychange` / `blur` and says why. Exact behaviour per browser: test.
- Value path: values arrive as floats in -1..1 after the OS and browser have scaled them. On Linux a browser
  that reads the legacy joystick interface gets values the kernel has already passed through its per-axis
  correction (a centre "flat" zone is a common default), while the game under Wine reads the device another way.
  A dead centre seen here may therefore not exist in game, and the reverse. Which interface each browser uses
  on the owner's system: test; until then the resolution and centre readings carry this caveat on Linux.
- Linux ordering: browser order follows the OS device enumeration, the game's `jsN` follows Wine's DirectInput
  enumeration; they are independent and both can change on replug. The page never derives `jsN` from the
  browser index (Bindscape already refuses to, code).
- Wine: a device can show up twice inside Wine (once per Wine input backend), and Wine can rename or re-id it.
  None of that is visible from a browser. The only game-side evidence the page can show is the Product strings
  and instances in the loaded `actionmaps` file, labelled "from your file, as the game last exported it".
- Firefox against Chromium: different `id` format (handled, code), different hat and axis reporting and caps
  (test). The report names browser and OS so two readings are never compared blind.

WebHID as a richer path: Chromium desktop only, secure context, a chooser prompt per device, no Firefox or
Safari. It would give raw input reports as events (all buttons past the cap, real hat usages, logical minimum /
maximum and so true resolution, report arrival times), still no serial number and still no latency. Costs: a HID
report-descriptor interpreter, per-vendor quirks, and on Linux read access to the hidraw node, which users
often lack without a udev rule. Verdict: not in the first three phases; decide after measuring whether the
owner's devices are actually truncated by the Gamepad API caps. The page must never require it.

## Model (measured versus interpreted)

One sample per poll per pad: `{ t, ts, axes[], pressed[], value[] }` (`t` = `performance.now()`, `ts` =
`Gamepad.timestamp`). Pure functions over sample arrays; no React, no browser objects.

Measured (shown plain): raw value now; minimum and maximum seen since reset; distinct values seen; button
state, press count, press and release times at poll resolution; most buttons held at once; `ts` changes per
second (median of the last 2 s while something moves).

Derived from a capture the user starts (shown with the window it came from):
- Axis kind: `centred` (stick, twist, rudder), `end-resting` (toe brake, trigger), `free` (throttle, slider),
  `hat`. Guessed from the hands-off capture (rest within 0.2 of zero; rest beyond 0.9; neither; at most 9
  distinct values with an out-of-range or zero rest) and always overridable. A guess is marked as a guess.
- Centre offset: median of a 3 s hands-off capture (`centred` only). Rest noise: peak-to-peak and standard
  deviation over the same capture. Drift: difference between the medians of two hands-off captures, with the
  elapsed time; a rolling 60 s figure while the page idles.
- Coverage: how far towards -1 and +1 the axis reached, per side.
- Resolution: smallest non-zero step between distinct values, as "at least N steps". A lower bound.
- Sweep (one slow end-to-end move, at least 4 s): reversals larger than three times the rest noise, jumps larger
  than 5 % of range between consecutive changes, and plateaus (no change for more than 8 % of the sweep time
  away from the ends). Position is inferred from time, so a pause of the hand reads as a plateau; the result
  says "possible" and asks for a repeat; a region is reported only when two sweeps agree.
- Chatter: a press shorter than 2 polls, or release and re-press within 3 polls, on one button. Bounces shorter
  than one poll interval (about 16 ms at 60 Hz) cannot be seen; most firmware debounces below that.
- Curve preview: `out = sign(x) * clamp((|x| - dz) / (sat - dz), 0, 1) ^ exp`, optional invert. Parameters are
  the ones the game file has (deadzone, saturation, exponent; Bindscape ranges). The formula is our reading of
  those names, not taken from game code; labelled "preview, our model". Custom point curves in a file are shown
  as "custom curve in file, not previewed".

Verdicts (our thresholds, shown beside every verdict with the number that produced it, editable in one table in
code, never called a defect on their own):

| Reading | OK | Check | Poor |
|---|---|---|---|
| Centre offset, share of half range | up to 1 % | up to 3 % | above |
| Rest noise, peak to peak | up to 0.2 % | up to 1 % | above |
| Drift between two captures | up to 0.5 % | up to 2 % | above |
| Coverage per side | 98 % or more | 95 % or more | below |
| Distinct steps | 1024 or more | 256 or more | below |

The thresholds are starting values chosen by us, not vendor tolerances; they are tuned against recordings of
the owner's devices before ST2 ships. A small centre offset or noise is what a game deadzone is for, and the
curve preview shows the deadzone that would hide the measured figure ("a deadzone of 0.02 covers this").

## UI

Lab shell (AppBar, footer). No file and no device needed to load the page.

- States: no API ("This browser has no Gamepad API"); nothing seen yet ("Press a button on each device";
  the reason in one line); devices; a device unplugged (its card stays, greyed, with its readings, until
  dismissed); page not focused (captures paused).
- Device rail (left; top on narrow screens): one card per pad: name, vendor / product id, browser index, counts
  (axes, buttons, hat-like), update rate, a user label ("Left stick"), a role (stick, throttle, pedals, pad,
  other; guessed from counts and name, overridable), and the paired `jsN` when a file is loaded. Twins get a
  "which one is this?" prompt: press a button on the device and its card lights up.
- Main, for the selected device, three tabs:
  - Axes: a row per axis with a bar (raw, min / max ticks, rest marker), number, kind, verdict chips. Roles add
    a composite view above the rows: stick pad (X / Y dot with trail, twist arc), throttle bars, pedal view
    (rudder bar, two toe-brake bars). Selecting an axis opens the curve preview (raw against output, live dot,
    three sliders) and the tests: Hands off 3 s, Sweep, Reset.
  - Buttons: a grid by index with labels (profile, custom, or index), lit while held; hat-like controls as a
    compass; press log (newest first, time, held duration, chatter flag); "held now" count; walk mode: the
    never-pressed list shrinks as controls are pressed, grouped by physical control when a profile is chosen.
  - Binds (ST3): per control the game input name, the bound actions and the defaults in force; filters
    Unbound, Bound twice (several actions in one action map on one input, as a warning, since layered binds
    are legitimate); a slot table: `jsN` and Product from the file beside the browser's devices and the pairing.
- Report: a button producing text (browser, OS string, per device: ids, counts, roles, per axis the measured
  and derived figures with their windows and verdicts with thresholds, per button press counts and chatter,
  limits that applied). Copy or download. A raw recording (JSON) can be downloaded separately.
- Honesty line under each tab: what was measured, what is our model, what the browser cannot see.

State:
- URL (query string, defaults left out, URL beats localStorage): `tab=axes|buttons|binds`, `dz`, `sat`, `exp`,
  `inv` for a shareable curve preview; from ST3 `channel` (`?channel=ptu`, the key every Lab page uses; LIVE
  left out) picks which game defaults the Binds tab compares against. Device selection is not in the URL (a link means nothing on another
  machine). `#import=` stays reserved for the handoff codec.
- localStorage `lab:sticks:v1` through `src/shared/persist.ts`: per device key (vendor, product, name, ordinal
  among equal ids) the user label, role, axis kinds, chosen profile and hand pairing; last tab; curve preview
  values. No samples, no reports, no file contents. Read-only use of the editor's keys once it is on the same
  origin: `bindscape_saved_file_star-citizen`, `bindscape_device_profiles`, `bindscape_custom_names`,
  `bindscape_gamepad_slots` (the tester writes pairings back to the last one so both pages agree).
- Privacy text on the page: all processing is local; the page makes no request other than loading itself and
  its data files; a loaded `actionmaps` file stays in the browser; the report holds device names and figures,
  and bound action names only if the Binds section is ticked.

## Files and modules

- `sticks.html`, `src/sticks/main.tsx`, `App.tsx`, `state.ts` (URL + storage), `About.tsx`; panels
  `DeviceRail.tsx`, `AxesTab.tsx`, `ButtonsTab.tsx`, `BindsTab.tsx`, `Report.tsx`.
- `src/input/` (shared, no page imports inside it):
  - `gamepads.ts` (moved from Bindscape; gains axis names past index 7 as `axisN`).
  - `source.ts`: `PadSource` interface (`read(): PadSnapshot[]`, `now()`), the browser implementation, the
    connect / disconnect handling, the poll loop. `usePadInput.ts` becomes a thin edge-detecting hook on it,
    same signature, so the editor's Live input panel and `BindDialog` change one import path.
  - `model/`: `capture.ts`, `axis.ts` (kind guess, centre, noise, drift, coverage, resolution, sweep),
    `buttons.ts` (press log, chatter, held count), `hat.ts`, `curve.ts`, `thresholds.ts`, `report.ts`.
  - `view/`: `AxisBar.tsx`, `StickPad.tsx`, `ThrottleBar.tsx`, `PedalBars.tsx`, `HatCompass.tsx`: presentational,
    fed by numbers in -1..1.
- Shared with the Bindscape editor: `src/input/gamepads.ts`, `usePadInput.ts`, the pairing store; from the
  editor the tester imports `src/binds/devices/{buttons,virpil-profiles,labels}.js` for labels and
  `src/binds/games/star-citizen/adapter.js` plus `catalogue-index` for binds (ST3 only, behind `import()`).
- Shared with [maneuver-trainer](maneuver-trainer.md): its `view/InputOverlay.tsx` draws a scripted input state
  with device skins (stick pads with twist, throttle bar, pedal bar, hat); those skins are `src/input/view/`,
  plus `buttonName` / `axisName` from `gamepads.ts`. The trainer does not read live input (out of its scope),
  so it takes the views and not the source, and keeps no copy of either; a view prop change is checked against
  both pages' tests.
- No three.js, no `<model-viewer>` import reachable from `sticks.html`.

## Tests

No hardware in CI; the input code is built so it never needs one.
- `PadSource` fake: a scripted source that plays a list of snapshots with a fake clock; the poll loop and
  `usePadInput` take a source, so edge detection, connect / disconnect, twins and index reuse are unit-tested.
- Recorded fixtures under `tests/fixtures/sticks/*.json` (the page's own "Download recording" output, so the
  owner records real devices once: centred stick at rest, slow sweeps, a throttle, pedals with toe brakes, a
  hat in each browser, a twin pair, a chattering button if one exists). Synthetic fixtures generated in the
  test cover what no healthy device shows: offset, noise, drift ramp, plateau, jump, reversal, 8-bit steps.
- Model tests as node scripts in the Lab's `npm test` chain (`tests/sticks_model.test.ts`): every derived
  figure against the synthetic fixtures; each verdict boundary; hat classification for the three shapes; curve
  endpoints, monotonicity and `dz = 0, sat = 1, exp = 1` identity; report text snapshot; state round trip
  (URL beats storage, unknown values dropped).
- Moved with the code: Bindscape's `tests/gamepads.test.ts`.
- Page checks: registry agreement and Fankit guard (unified-lab), bundle guard "no three chunk" (merge-bindscape),
  nothing off-origin; one `playwright-core` script with an injected fake `navigator.getGamepads` (the
  `tests/e2e/features.mjs` approach) for the empty, connected and unplugged states, manual like the other e2e.
- Manual matrix before each phase ships: Chromium and Firefox on Linux, one Windows run, with the owner's sticks.

## Phases

Is a tester before the full merge feasible? Yes. `gamepads.ts` and `usePadInput.ts` import nothing from the
editor but one type, so ST1 needs S1 (registry, nav) and the two files, not BS1. If ST1 ships first, the two
files are copied in ahead of the history merge and BS1 re-points the editor to `src/input/`.

- ST1 (= BS2; needs S1 only). `src/input/` with source, fake and the measured readings; device rail with labels,
  roles and the twin prompt; Axes tab (bars, composite views, min / max, coverage, hands-off centre, curve
  preview); Buttons tab (grid, hat-like compass, log, held count, walk mode with index labels); update rate;
  limits text. No file, no profiles, no 3D.
- ST2 (needs ST1). Health: noise, drift, sweep, resolution, chatter, verdict table tuned on recordings; text
  report and recording download.
- ST3 (needs BS1). Binds tab from the saved or a dropped `actionmaps` file; pairing shared with the editor;
  VIRPIL profile and custom labels; unbound and bound-twice filters; slot table; link to the device card in
  `binds.html`. BS3 (handoff) is not needed, but until it runs a returning user's saved file is on the old origin.
- ST4 (optional, each on its own decision). Throttle detent capture; image report; WebHID raw mode; a 3D view.

## To measure before building

- Per browser and OS, with the owner's devices: button and axis caps actually hit; how each hat arrives; which
  inputs reveal a pad; whether data flows while the window is unfocused; `timestamp` behaviour and the highest
  update rate seen when polling faster than the frame rate; plain-HTTP behaviour.
- Linux: whether Chromium and Firefox show a kernel-applied centre zone on a VIRPIL axis, and the resolution
  seen against the device's configured one. This decides how strong the Linux caveat is.
- Whether any owned device exceeds the caps (decides WebHID).

## Open questions for the owner

- Ship ST1 before BS1 (the two input files copied in ahead of the history merge), or with it?
- Thresholds: accept the starting table, and record your devices for tuning before ST2?
- Bound twice: warn on any input with two actions in one action map, or only on a curated list of conflicts?
- Nav: is the stick tester a nav entry (registry row 17) or only a home card (asked in unified-lab)?
- 3D on this page: rejected here because of the bundle guard and the open VIRPIL rights question. Agreed, or
  wanted once the rights question in merge-bindscape is settled?
- WebHID: worth a Chromium-only mode if your devices pass 32 buttons?
- Which storage does the tester write pairings to after the merge: the editor's `bindscape_gamepad_slots`
  (proposed, so both pages agree) or its own key only?
- Non-VIRPIL labels: index names only (proposed), or accept user-contributed label sets later?
- Is the "press a button, see what the browser and the game call it" home blurb still right once the page also
  tests axis health?
