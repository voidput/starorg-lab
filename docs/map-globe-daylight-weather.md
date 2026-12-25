---
title: "Map globe: camera, daylight and weather"
tags: [map, data]
updated: 2026-12-25
---

# Map globe: camera, daylight and weather

The surface view of a planet or moon (`map.html`, open a surface).

## Controls

Drag moves the ground and lets it glide; wheel, pinch and the buttons zoom at the pointer; right drag or Shift drag
turns and tilts; double click flies in. The compass (shown once the view is turned or tilted) goes back to north up.
Keys: arrows move, Shift + arrows turn and tilt, `+` `-` zoom, `0` resets. With reduced motion set, there are no flights.

Three switches on the right: colour picture (on by default; off = altitude colours and contour lines), daylight,
weather. They are in the link as `photo`, `day` and `wx`.

## Drawing

- `globeCam.ts`: the perspective camera. `globeProject` and `globeInverse` place everything drawn over the globe.
- `globeGl.ts`: one WebGL 2 fragment shader draws ground, air, clouds, night and stars. It must use the same camera
  maths. The ground is shaded, not raised. Without WebGL 2 the relief is drawn in 2D, straight down, with no picture,
  clouds or night.
- `SurfaceCanvas.tsx`: places, labels and input on a 2D canvas over it.
- Cost: the ground is shaded at up to 3 million pixels standing still and at most about 1 million while the view moves,
  fewer when frames come late, because the game usually runs beside the page. Panels over the globe have no backdrop blur.

## Data

`scripts/build_globe.py` reads the game archive and writes `public/globe/` (its header lists every source). Pictures are
the in-game star map's own (1024 pixels round the equator, so soft close up). Pyro bodies have none and Nyx I's is black:
those keep the altitude colours.

## Daylight: calculated

A body does not move along an orbit; it only turns about its z axis, once per `rot` real hours, and the star stands at the
system's centre. So the longitude under the sun is `atan2(star - body) - turn`, and the latitude is close to 0: no
seasons. The turn now is `clockTurn` in `src/snares/lib/spin.ts` (game turn rate, fitted offset per body, counted from
2020-01-01 UTC), or the player's own reading when they set one.

- The method and the offsets of Hurston, microTech, Daymar, Crusader and ArcCorp agree with VerseTime's published ones.
- The clock was checked against logged jumps at Hurston, Crusader, Arial and Aberdeen. No sunrise was timed in game.
- Fuego and other bodies with no turn or no offset show no day and night.
- Times are for a level horizon: height and mountains shift them.

## Weather: settings only

Known per body: mean temperature and range, humidity, top wind speed, the wind map, the cloud map, and whether rain or
snow can fall (clouds with a rain map, and the effect listed in the atmosphere record).

Not known: where the clouds and the wind map are now. The game moves them on its own timer and the files do not hold its
state, so the page gives no forecast. The clouds drawn are the stored pattern (red channel, read as cover from how it
looks). Wind is given per latitude, mean and top, which holds however far the map has turned, on the assumption that it
turns about the axis. How temperature follows day and night was not worked out.

## Tests

`tests/map_globe.test.ts`: camera there and back, zoom and drag, sun position, sunrise, baked files, link state.
