---
title: Daylight and contested zone timers
tags: [daylight, contested-zone, timers]
updated: 2026-12-25
---

# Daylight and contested zone timers

## Daylight (`daylight.html`)

Pick a planet or moon, or search a place anywhere. Places are listed lit first (most light left at the top), then dark
(first to get light at the top), each with its local time, the next change and one full day of light as a bar.
`?body=<id>&tab=<regions|halls|towns|outposts|caves|all>` links a view. A name opens the place on the map.

- The sun's place is worked out as on the map: [Map globe: camera, daylight and weather](map-globe-daylight-weather.md).
  A turn the player set with their position replaces the clock for that body.
- A region's times are for its middle point. Probes, campsites and other unnamed markers are left out.
- Bodies without a turn or an offset are named as having no day and night.
- Compared with a player's own tool in a screenshot of 2026-12-25 07:56: read as US Pacific time, all 8 Nyx I regions
  agree to within 5 minutes of local time. That compares two calculations; no sunset has been timed in game.

## Contested zone timers (`cz.html`)

Nothing here is in the game files: the timings are found by players.

- **Executive hangars**: 65 min open, 120 min closed. Open: five green lights, one goes dark every 12 min, the last 5 min
  dark. Closed: five red, one turns green every 24 min.
- The page asks `https://cztimer.com/timer-config.json` for the cycle when it opens and every 15 min (so the visitor's
  address is seen by that site). Values more than 5% off the known lengths are refused. When it cannot be reached the
  cycle in `src/cz/model.ts` (`BUILTIN`) is used, and the page says so. A server restart shifts the cycle.
- "Just opened" and "Just closed" move the cycle to what the player sees; kept in the browser.
- **Printers** (30 min) and the **mine hole** (2 h) are started by hand; the **vault door** (1 min open, 20 min closed)
  from the moment the player saw it open. All are kept in this browser only and are not shared.

Rules by way of [cztimer-opendeck](https://github.com/NyleGarcia/cztimer-opendeck); cycle data and light table from
[cztimer.com](https://cztimer.com/) and [exec.xyxyll.com](https://exec.xyxyll.com/) (MIT, © Xyxyll).

## Tests

`tests/daylight.test.ts`, `tests/cz.test.ts`.
