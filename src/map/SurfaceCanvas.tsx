// Surface view of a planet or moon: a globe to fly over (drag moves the ground, wheel / pinch zooms at the pointer,
// right drag / Shift drag turns and tilts, double click goes there), the places that turn with the body at their
// latitude / longitude in the body's frame (z = spin axis), labels decluttered. The ground, air, clouds and night are
// drawn by WebGL (globeGl.ts) on a canvas behind this one; without WebGL 2 the relief is drawn in 2D, straight down.
import { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState, type ReactNode } from "react";
import type { Loc } from "./data.ts";
import { declutter, fmtDist, fmtLatLon, type LabelBox } from "./geo.ts";
import { dragView, flyView, globeCam, globeInverse, globeProject, HOME_ZOOM, TILT_MAX, unit, zoomView, type GlobeCam, type GlobeView } from "./globeCam.ts";
import { globeGl, type GlobeGl } from "./globeGl.ts";
import type { GlobeMeta, Sun } from "./sky.ts";
import { globeStart, prioOf, type Site } from "./scene.ts";
import { catOf, MINOR_TILES, siteExtent, tileColor, tileLabel, type Tile } from "./sites.ts";
import { LAYER_OF, LAYERS } from "./state.ts";
import { cssColor, cssRgb } from "./colors.ts";
import { GEO_COLORS, geoName, WET_COLOR, zoneAt, type ZoneGrid } from "./zones.ts";
import { altAt, compass, contourStep, fmtAlt, highNear, LAND_CSS, peaks as findPeaks, renderGlobe, SEA_CSS, type Terrain } from "./terrain.ts";
import { tipStyle } from "./HoverCard.tsx";
import type { CanvasHandle } from "./SystemCanvas.tsx";

interface Props {
  body: Loc;
  sites: Site[];
  sel: string;
  heat: Map<string, number> | null;
  /** CSS colour variable of the highlight rings */
  heatColor: string;
  /** the player over this body: a point when the turn is known (lon), else a latitude ring */
  me?: { lat: number; lon?: number; label: string };
  onPick(id: string): void;
  /** set while a waypoint is being placed: the next click on the ground (Enter: the middle of the view) gives its spot */
  onMark?(lat: number, lon: number, alt: number): void;
  /** hover card for a place (mouse only) */
  tip?(id: string): ReactNode;
  /** named regions of the body (surface sites file): faint labels while zoomed out */
  regions?: { n: string; lat: number; lon: number }[];
  /** the tiles of a surface site (guild hall, pads, ...): drawn as footprints once zoomed in far enough */
  tilesOf?(l: Loc): Tile[];
  /** ground map of the body: terrain relief and / or geology zones under the sites; `hot` = the geology ids to pick out */
  ground?: { grid: ZoneGrid; relief: boolean; geo: boolean; hot?: Set<number>; wet: boolean; moist: boolean };
  /** the body's relief from the game's height map: undefined = it has none, null = still loading */
  terrain?: Terrain | null;
  /** draw the relief */
  relief?: boolean;
  /** picture settings of the body (public/globe), and its pictures once they are loaded and wanted */
  meta?: GlobeMeta;
  photo?: ImageBitmap;
  clouds?: ImageBitmap;
  /** where the star is overhead: draws day and night */
  sun?: Sun;
  /** mark the relief's high points */
  peaks?: boolean;
  /** the view is close enough for the small relief copy to look soft: asked once per body, then the full map is fetched */
  onDetail?(): void;
  /** the full relief map is on its way */
  loadingFull?: boolean;
  /** CSS pixels a floating panel covers on the left: the scale bar starts after it */
  padLeft?: number;
  className?: string;
}

/** how far around a selected place the "highest ground nearby" looks, metres */
const REACH = 25_000;
/** zoom from which the full relief map is asked for (HOME_ZOOM = whole globe in view) */
const DETAIL_ZOOM = 1;
/** most relief pixels in a frame drawn without WebGL */
const FLAT_PX = 260_000;
/** most ground pixels the graphics card shades: standing still, and while the view moves (between the two, whatever keeps
 *  up: the game is usually running beside the page and takes most of the card) */
const STILL_PX = 3_000_000, MOVE_MAX_PX = 900_000, MOVE_MIN_PX = 160_000;
/** the view counts as standing still after this long, ms */
const SETTLE_MS = 160;
/** a flight to a place, ms */
const FLY_MS = 1100;

/** CSS pixels a ground map cell covers on screen (drawn coarse, then smoothed up) */
const GROUND_STEP = 3;

/** zoom = globe radius as a share of the smaller view side; ZMAX is about half a metre a pixel */
const ZMIN = 0.2, ZMAX = 3000;
const clampZoom = (z: number) => Math.min(ZMAX, Math.max(ZMIN, z));
/** pixels per metre from which tile footprints are drawn (an 80 m tile is then 5 px) */
const TILE_PPM = 0.06;

interface Drawn { id: string; x: number; y: number; prio: number }

export const SurfaceCanvas = forwardRef<CanvasHandle, Props>(function SurfaceCanvas(props, ref) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const view = useRef<GlobeView>({ lat0: 20, lon0: 0, zoom: HOME_ZOOM, head: 0, tilt: 0 });
  const size = useRef({ w: 1, h: 1 });
  const frame = useRef(0);
  const drawn = useRef<Drawn[]>([]);
  const hover = useRef("");
  const [readout, setReadout] = useState("");
  const [tipAt, setTipAt] = useState<{ id: string; x: number; y: number } | null>(null);
  /** the globe is about to turn or zoom: the card would point at the wrong spot */
  const dropHover = () => { hover.current = ""; setTipAt(null); };
  const P = useRef(props);
  P.current = props;
  const textW = useRef(new Map<string, number>());
  const groundCanvas = useRef<HTMLCanvasElement | null>(null);
  /** contour interval of the frame on screen, metres (the legend) */
  const [lines, setLines] = useState(0);
  const raster = useRef<HTMLCanvasElement | null>(null);
  /** what the 2D relief buffer holds (map and view): an unchanged frame is blitted, not shaded again */
  const rasterKey = useRef("");
  const glCanvas = useRef<HTMLCanvasElement>(null);
  /** null = not tried yet, undefined = no WebGL 2 here */
  const gl = useRef<GlobeGl | undefined | null>(null);
  const flat = () => gl.current === undefined;
  /** the view last drawn, when, the pixels a moving frame may cost, and the timer of the sharp picture after it */
  const pace = useRef({ key: "", at: 0, px: MOVE_MAX_PX / 2, timer: 0 });
  /** the running flight or glide */
  const motion = useRef(0);
  /** heading and tilt of the view on screen, for the compass button */
  const [pose, setPose] = useState({ head: 0, tilt: 0 });
  /** the body whose full map has been asked for */
  const asked = useRef("");
  const terrain = props.relief === false ? undefined : props.terrain ?? undefined;
  const tops = useMemo(() => (terrain && props.peaks ? findPeaks(terrain) : []), [terrain, props.peaks]);
  const topsRef = useRef(tops);
  topsRef.current = tops;
  const selSite = props.sites.find((x) => x.l.id === props.sel && !x.orbit);
  const selLat = selSite?.ll.lat, selLon = selSite?.ll.lon;
  /** the selected place: the ground under it and the highest ground within REACH */
  const nearby = useMemo(() => {
    if (!terrain || selLat === undefined || selLon === undefined) return null;
    return { here: altAt(terrain, selLat, selLon), high: highNear(terrain, selLat, selLon, REACH) };
  }, [terrain, selLat, selLon]);
  const nearbyRef = useRef(nearby);
  nearbyRef.current = nearby;
  const T = useRef(terrain);
  T.current = terrain;

  /** the ground map on the visible half of the globe: one colour per GROUND_STEP cell */
  const drawGround = (ctx: CanvasRenderingContext2D, w: number, h: number, cx: number, cy: number, rad: number, cam: GlobeCam) => {
    const gr = P.current.ground;
    if (!gr) return;
    // the height-map relief is already under it: the zone map's own coarse relief is left out
    const relief = gr.relief && !T.current;
    if (!relief && !gr.geo && !gr.wet && !gr.moist) return;
    const { grid, geo, hot, wet, moist } = gr, wetCol = cssRgb(WET_COLOR), dry = cssRgb("--color-chart-6"), damp = cssRgb("--color-chart-1"), { w: gw, h: gh } = grid.body;
    const cw = Math.ceil(w / GROUND_STEP), ch = Math.ceil(h / GROUND_STEP);
    const off = (groundCanvas.current ??= document.createElement("canvas"));
    if (off.width !== cw || off.height !== ch) { off.width = cw; off.height = ch; }
    const octx = off.getContext("2d");
    if (!octx) return;
    const img = octx.createImageData(cw, ch), px = img.data;
    const lo = cssRgb("--color-void"), hi = cssRgb("--color-fg");
    const cols = GEO_COLORS.map(cssRgb);
    for (let j = 0; j < ch; j++) {
      const y = -((j + 0.5) * GROUND_STEP - cy) / rad;
      for (let i = 0; i < cw; i++) {
        const ll = globeInverse(cam, ((i + 0.5) * GROUND_STEP - cx) / rad, y);
        if (!ll) continue;
        const col = Math.min(gw - 1, Math.floor((((ll.lon + 360) % 360) / 360) * gw)), row = Math.min(gh - 1, Math.max(0, Math.floor((0.5 - ll.lat / 180) * gh)));
        const gi = row * gw + col, o = (j * cw + i) * 4;
        let r = 0, g = 0, b = 0, a = 0;
        if (relief) {
          // height as brightness, plus light from the west so slopes read
          const e = grid.elev[gi], slope = grid.elev[row * gw + (col + gw - 1) % gw] - grid.elev[row * gw + (col + 1) % gw];
          const t = Math.min(1, Math.max(0, 0.06 + (e / 255) * 0.3 + slope * 0.012));
          r = lo[0] + (hi[0] - lo[0]) * t; g = lo[1] + (hi[1] - lo[1]) * t; b = lo[2] + (hi[2] - lo[2]) * t; a = 255;
        }
        const z = grid.geo[gi] - 1;
        if (geo && z >= 0) {
          const c = cols[z % cols.length], m = hot ? (hot.has(z) ? 0.62 : 0.06) : 0.34;
          if (a) { r += (c[0] - r) * m; g += (c[1] - g) * m; b += (c[2] - b) * m; }
          else { r = c[0]; g = c[1]; b = c[2]; a = 255 * m; }
        }
        const mv = grid.moist[gi];
        if (moist && mv > 0) {
          // dry (orange) to wet (blue); 0 is left bare: the files do not say what it stands for
          const t = mv / 255, c0 = dry[0] + (damp[0] - dry[0]) * t, c1 = dry[1] + (damp[1] - dry[1]) * t, c2 = dry[2] + (damp[2] - dry[2]) * t;
          if (a) { r += (c0 - r) * 0.5; g += (c1 - g) * 0.5; b += (c2 - b) * 0.5; }
          else { r = c0; g = c1; b = c2; a = 150; }
        }
        if (wet && grid.wet[gi]) {
          if (a) { r += (wetCol[0] - r) * 0.8; g += (wetCol[1] - g) * 0.8; b += (wetCol[2] - b) * 0.8; }
          else { r = wetCol[0]; g = wetCol[1]; b = wetCol[2]; a = 220; }
        }
        px[o] = r; px[o + 1] = g; px[o + 2] = b; px[o + 3] = a;
      }
    }
    octx.putImageData(img, 0, 0);
    ctx.save();
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(off, 0, 0, cw * GROUND_STEP, ch * GROUND_STEP);
    ctx.restore();
  };

  const invalidate = useCallback(() => {
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() => draw());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const stop = () => cancelAnimationFrame(motion.current);
  /** run `step` every frame with the milliseconds since the start and since the last frame, until it returns false */
  const animate = (step: (t: number, dt: number) => boolean) => {
    stop();
    let t0 = 0, last = 0;
    const tick = (now: number) => {
      if (!t0) t0 = last = now;
      const more = step(now - t0, now - last);
      last = now;
      draw();
      if (more) motion.current = requestAnimationFrame(tick);
    };
    motion.current = requestAnimationFrame(tick);
  };
  const flyTo = (to: Partial<GlobeView>) => {
    const from = view.current, end = { ...from, ...to };
    dropHover();
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) { stop(); view.current = end; invalidate(); return; }
    animate((t) => { view.current = flyView(from, end, t / FLY_MS); return t < FLY_MS; });
  };
  const zoomBy = (f: number, px = 0, py = 0) => { view.current = zoomView(view.current, clampZoom(view.current.zoom * f), px, py, Math.min(size.current.w, size.current.h), flat()); };
  const R = () => Math.min(size.current.w, size.current.h) * view.current.zoom;
  const bodyR = () => P.current.body.body?.radius ?? P.current.body.r;

  const draw = () => {
    const canvas = canvasRef.current, ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const { w, h } = size.current, dpr = window.devicePixelRatio || 1;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const { sites, sel, heat, heatColor, me, regions, tilesOf } = P.current;
    const v = view.current, rad = R(), cx = w / 2, cy = h / 2;
    /** pixels per metre at the centre of the view */
    const ppm = rad / bodyR();
    const muted = cssColor("--color-muted");
    const fg = cssColor("--color-fg"), accent = cssColor("--color-accent-300");
    const layerColor = new Map(LAYERS.map((l) => [l.id, cssColor(l.color)]));

    const cam = globeCam(v, flat()), t = T.current, { meta, photo, clouds, sun, body } = P.current;
    if (t?.m.hi && v.zoom >= DETAIL_ZOOM && asked.current !== body.id) { asked.current = body.id; P.current.onDetail?.(); }
    // contour lines belong to the altitude colours; closer in there are more: the interval halves about every 4x of zoom
    const step = t && !photo ? contourStep(t.hi - t.lo, 8 * Math.max(1, Math.sqrt(v.zoom / HOME_ZOOM))) : 0;
    setLines((was) => (was === step ? was : step));
    setPose((was) => (was.head === v.head && was.tilt === v.tilt ? was : { head: v.head, tilt: v.tilt }));
    const gc = glCanvas.current;
    if (gc && gl.current) {
      const pc = pace.current, key = `${v.lat0},${v.lon0},${v.zoom},${v.head},${v.tilt}`, at = performance.now(), gap = at - pc.at;
      const moving = pc.key !== "" && pc.key !== key;
      if (moving) {
        // frames that come late cost too much: fewer pixels, more again when they are on time
        if (gap > 26 && gap < 250) pc.px = Math.max(MOVE_MIN_PX, pc.px * 0.85);
        else if (gap < 18) pc.px = Math.min(MOVE_MAX_PX, pc.px * 1.03);
        clearTimeout(pc.timer);
        pc.timer = window.setTimeout(invalidate, SETTLE_MS);
      }
      pc.key = key; pc.at = at;
      // steps of an eighth, so that the buffer is not made anew every frame
      const top = Math.min(dpr, 2), fit = Math.min(top, Math.sqrt((moving ? pc.px : STILL_PX) / Math.max(1, w * h)));
      const pr = fit < top ? Math.min(top, Math.ceil(fit * 8) / 8) : top, gw = Math.round(w * pr), gh = Math.round(h * pr);
      if (gc.width !== gw || gc.height !== gh) { gc.width = gw; gc.height = gh; }
      const c = cssRgb("--color-elevated");
      gl.current.draw({ cam, w: gw, h: gh, rad: rad * pr, terrain: t, img: photo, clouds, yaw: meta?.yaw ?? t?.m.yaw ?? 0, step, sun: sun && unit(sun.lat, sun.lon),
        air: meta?.air ?? [0.4, 0.6, 1], airH: (0.25 * (body.body?.atmo?.h ?? 0)) / bodyR(), plain: [c[0] / 255, c[1] / 255, c[2] / 255] });
    } else {
      ctx.save();
      const g = ctx.createRadialGradient(cx - rad * 0.3, cy - rad * 0.3, rad * 0.1, cx, cy, rad);
      g.addColorStop(0, cssColor("--color-elevated"));
      g.addColorStop(1, cssColor("--color-card"));
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(cx, cy, rad, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = fg; ctx.globalAlpha = 0.35; ctx.stroke();
      ctx.restore();
      const x0 = Math.max(0, Math.floor(cx - rad)), y0 = Math.max(0, Math.floor(cy - rad));
      const bw = Math.min(w, Math.ceil(cx + rad)) - x0, bh = Math.min(h, Math.ceil(cy + rad)) - y0;
      const k = Math.min(1, Math.sqrt(FLAT_PX / Math.max(1, bw * bh))), pw = Math.round(bw * k), ph = Math.round(bh * k);
      if (t && pw > 1 && ph > 1) {
        const off = (raster.current ??= document.createElement("canvas"));
        const key = [body.id, t.w, x0, y0, bw, bh, rad, v.lat0, v.lon0, step].join(",");
        if (rasterKey.current !== key) {
          const img = new ImageData(pw, ph);
          renderGlobe(t, img.data, pw, ph, { x0, y0, scale: pw / bw, cx, cy, rad, lat0: v.lat0, lon0: v.lon0, step });
          off.width = pw; off.height = ph;
          off.getContext("2d")?.putImageData(img, 0, 0);
          rasterKey.current = key;
        }
        ctx.drawImage(off, x0, y0, bw, bh);
      }
    }
    drawGround(ctx, w, h, cx, cy, rad, cam);

    // graticule every 30°, equator and prime meridian stronger
    const line = (pts: { x: number; y: number; front: boolean }[], alpha: number) => {
      ctx.save(); ctx.strokeStyle = fg; ctx.globalAlpha = alpha; ctx.lineWidth = 1;
      ctx.beginPath();
      let pen = false;
      for (const p of pts) {
        if (!p.front) { pen = false; continue; }
        const x = cx + p.x * rad, y = cy - p.y * rad;
        if (pen) ctx.lineTo(x, y); else ctx.moveTo(x, y);
        pen = true;
      }
      ctx.stroke(); ctx.restore();
    };
    // far in, 3° steps are chords tens of kilometres long: the lines would no longer sit where they belong
    if (v.zoom <= 40) for (let lat = -60; lat <= 60; lat += 30) line(Array.from({ length: 121 }, (_, i) => globeProject(cam, lat, -180 + i * 3)), (lat === 0 ? 0.3 : 0.12) * (t ? 0.6 : 1));
    if (v.zoom <= 40) for (let lon = -180; lon < 180; lon += 30) line(Array.from({ length: 61 }, (_, i) => globeProject(cam, -90 + i * 3, lon)), (lon === 0 ? 0.3 : 0.12) * (t ? 0.6 : 1));

    // high points: the ones on screen, the most prominent first, as open triangles with their altitude
    const tri = (x: number, y: number, r: number) => { ctx.beginPath(); ctx.moveTo(x, y - r); ctx.lineTo(x + r, y + r * 0.8); ctx.lineTo(x - r, y + r * 0.8); ctx.closePath(); };
    const peakAt: { id: string; x: number; y: number; text: string }[] = [];
    for (const pk of topsRef.current) {
      if (peakAt.length >= 18) break;
      const p = globeProject(cam, pk.lat, pk.lon);
      if (!p.front) continue;
      const x = cx + p.x * rad, y = cy - p.y * rad;
      if (x < 8 || y < 8 || x > w - 8 || y > h - 8 || (v.zoom < 1.2 && p.x * p.x + p.y * p.y > 0.5)) continue;
      peakAt.push({ id: `\u0000pk${peakAt.length}`, x, y, text: fmtAlt(pk.alt) });
    }
    ctx.save(); ctx.strokeStyle = fg; ctx.lineWidth = 1.25; ctx.globalAlpha = 0.85;
    for (const p of peakAt) { tri(p.x, p.y, 4); ctx.stroke(); }
    ctx.restore();
    // the highest ground near the selected place
    const hg = nearbyRef.current?.high;
    if (hg) {
      const p = globeProject(cam, hg.lat, hg.lon);
      if (p.front) {
        const x = cx + p.x * rad, y = cy - p.y * rad;
        ctx.save(); ctx.fillStyle = accent; ctx.strokeStyle = cssColor("--color-void"); ctx.lineWidth = 1;
        tri(x, y, 5.5); ctx.fill(); ctx.stroke();
        ctx.restore();
        peakAt.unshift({ id: "\u0000high", x, y, text: fmtAlt(hg.alt) });
      }
    }

    // named regions: a faint name over each while the whole body is in view
    if (regions?.length && v.zoom < 3) {
      ctx.save();
      ctx.font = "600 11px Orbitron, Inter, system-ui, sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.fillStyle = fg; ctx.globalAlpha = 0.32;
      for (const rg of regions) {
        const p = globeProject(cam, rg.lat, rg.lon);
        if (p.front) ctx.fillText(rg.n.toUpperCase(), cx + p.x * rad, cy - p.y * rad);
      }
      ctx.restore();
    }

    // sites
    // where the star is overhead, and the edge of night
    if (sun) {
      line(Array.from({ length: 121 }, (_, i) => {
        // the great circle 90 degrees from the point under the star
        const a = (i * Math.PI) / 60, [ux, uy, uz] = unit(sun.lat, sun.lon), q = Math.hypot(ux, uy);
        const e = [-uy / q, ux / q, 0], n = [(-uz * ux) / q, (-uz * uy) / q, q], c = Math.cos(a), z = Math.sin(a);
        const px = c * e[0] + z * n[0], py = c * e[1] + z * n[1], pz = z * n[2];
        return globeProject(cam, (Math.asin(pz) * 180) / Math.PI, (Math.atan2(py, px) * 180) / Math.PI);
      }), 0.35);
      const p = globeProject(cam, sun.lat, sun.lon);
      if (p.front) {
        const x = cx + p.x * rad, y = cy - p.y * rad;
        ctx.save(); ctx.strokeStyle = cssColor("--color-warning"); ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.arc(x, y, 4, 0, Math.PI * 2);
        for (let i = 0; i < 8; i++) { const a = (i * Math.PI) / 4, c = Math.cos(a), z = Math.sin(a); ctx.moveTo(x + c * 7, y + z * 7); ctx.lineTo(x + c * 10, y + z * 10); }
        ctx.stroke(); ctx.restore();
      }
    }

    const out: Drawn[] = [];
    const dimmed = !!heat && heat.size > 0;
    const colorOf = (l: Loc) => (l.pt ? cssColor("--color-critical") : l.site ? cssColor(catOf(l.site.c).color) : layerColor.get(LAYER_OF[l.k]) ?? fg);
    const zoomedIn = ppm >= TILE_PPM;
    // where a metre east and a metre south of the point looked at go on screen (turned and foreshortened with the view)
    const hd = flat() ? 0 : (v.head * Math.PI) / 180, ch = Math.cos(hd), sh = Math.sin(hd);
    const ax = { ex: ch, ey: -sh * cam.ct, nx: sh, ny: ch * cam.ct };
    for (const s of sites) {
      if (s.orbit) continue;
      const p = globeProject(cam, s.ll.lat, s.ll.lon);
      if (!p.front) continue;
      const x = cx + p.x * rad, y = cy - p.y * rad;
      const l = s.l, hot = heat?.get(l.id);
      // far in, most of the body is off screen: skip it (tiles reach at most ~500 m from their site)
      if (zoomedIn && (x < -600 * ppm - 20 || x > w + 600 * ppm + 20 || y < -600 * ppm - 20 || y > h + 600 * ppm + 20)) continue;
      const faded = dimmed && hot === undefined && l.id !== sel;
      if (zoomedIn && tilesOf && l.site?.t) {
        // footprints: a square of the tile's nominal size about its anchor (the files give no outline), north up
        for (const t of tilesOf(l)) {
          const half = (t.size * ppm) / 2;
          if (half < 0.7) continue;
          const tx = x + (t.e * ax.ex - t.n * ax.nx) * ppm, ty = y + (t.e * ax.ey - t.n * ax.ny) * ppm;
          const minor = MINOR_TILES.has(t.kind), tc = minor ? muted : cssColor(tileColor(t.kind));
          ctx.save();
          ctx.transform(ax.ex, ax.ey, ax.nx, ax.ny, tx, ty);
          ctx.rotate((-t.yaw * Math.PI) / 180);
          ctx.globalAlpha = (faded ? 0.35 : 1) * (minor ? 0.45 : 0.9);
          ctx.strokeStyle = tc; ctx.lineWidth = t.kind === "guildhall" ? 2 : 1;
          if (!minor) { ctx.fillStyle = tc; ctx.globalAlpha *= 0.25; ctx.fillRect(-half, -half, half * 2, half * 2); ctx.globalAlpha /= 0.25; }
          ctx.strokeRect(-half, -half, half * 2, half * 2);
          ctx.restore();
          if (!minor && t.size * ppm >= 54) {
            const text = t.kind === "landing_pad" ? `Pad ${t.size} m` : tileLabel(t.kind);
            ctx.save();
            ctx.font = "11px Inter, system-ui, sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
            ctx.globalAlpha = faded ? 0.4 : 0.95;
            ctx.lineWidth = 3; ctx.strokeStyle = cssColor("--color-void"); ctx.lineJoin = "round";
            ctx.strokeText(text, tx, ty);
            ctx.fillStyle = tc; ctx.fillText(text, tx, ty);
            ctx.restore();
          }
        }
      }
      const square = l.k === "lz" || l.k === "station" || !!l.site?.hub;
      const r = l.k === "lz" || l.site?.gh ? 4.5 : l.site?.hub ? 4 : l.site?.g ? 2 : 3;
      ctx.save();
      ctx.globalAlpha = faded ? 0.3 : 1;
      ctx.beginPath();
      if (l.pt) { ctx.moveTo(x, y - 6); ctx.lineTo(x + 5, y); ctx.lineTo(x, y + 6); ctx.lineTo(x - 5, y); ctx.closePath(); }
      else if (square) ctx.rect(x - r, y - r, r * 2, r * 2); else ctx.arc(x, y, r, 0, Math.PI * 2);
      const col = colorOf(l);
      if (l.h) { ctx.strokeStyle = col; ctx.lineWidth = 1.25; ctx.stroke(); } else { ctx.fillStyle = col; ctx.fill(); }
      if (hot !== undefined) { ctx.globalAlpha = 1; ctx.strokeStyle = cssColor(heatColor); ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(x, y, r + 5, 0, Math.PI * 2); ctx.stroke(); }
      ctx.restore();
      out.push({ id: l.id, x, y, prio: prioOf(l) });
    }
    const so = out.find((o) => o.id === sel);
    if (so) {
      ctx.save(); ctx.strokeStyle = accent; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(so.x, so.y, 10, 0, Math.PI * 2); ctx.stroke();
      ctx.restore();
    }
    ctx.font = "12px Inter, system-ui, sans-serif";
    const tw = (s: string) => { let x = textW.current.get(s); if (x === undefined) { x = ctx.measureText(s).width; textW.current.set(s, x); } return x; };
    const byId = new Map(sites.map((s) => [s.l.id, s.l]));
    const boxes: LabelBox[] = out.map((o) => {
      const bw = tw(byId.get(o.id)!.n) + 2;
      return { id: o.id, x: o.x + 7, alt: [o.x - 7 - bw], y: o.y - 8, w: bw, h: 16, prio: o.id === sel ? -2 : heat?.has(o.id) ? o.prio - 0.5 : o.prio };
    });
    // altitude labels go last: a place name always wins the spot
    const peakText = new Map(peakAt.map((p) => [p.id, p.text]));
    for (const [i, p] of peakAt.entries()) {
      const bw = tw(p.text) + 2;
      boxes.push({ id: p.id, x: p.x + 8, alt: [p.x - 8 - bw], y: p.y - 8, w: bw, h: 16, prio: p.id === "\u0000high" ? -1 : 20 + i * 0.01 });
    }
    const keep = declutter(boxes, w, h);
    ctx.textBaseline = "middle";
    for (const b0 of boxes) {
      const kx = keep.get(b0.id);
      if (kx === undefined) continue;
      const b = { ...b0, x: kx };
      const pt = peakText.get(b.id);
      if (pt !== undefined) {
        ctx.save();
        ctx.font = "11px JetBrains Mono, ui-monospace, monospace";
        ctx.lineWidth = 3; ctx.strokeStyle = cssColor("--color-void"); ctx.lineJoin = "round";
        ctx.strokeText(pt, b.x, b.y + 8);
        ctx.fillStyle = b.id === "\u0000high" ? accent : fg; ctx.globalAlpha = b.id === "\u0000high" ? 1 : 0.85;
        ctx.fillText(pt, b.x, b.y + 8);
        ctx.restore();
        continue;
      }
      const l = byId.get(b.id)!;
      ctx.save();
      ctx.globalAlpha = dimmed && !heat!.has(l.id) && l.id !== sel ? 0.4 : 1;
      ctx.lineWidth = 3; ctx.strokeStyle = cssColor("--color-void"); ctx.lineJoin = "round";
      ctx.strokeText(l.n, b.x, b.y + 8);
      // names in the light ink (the dot carries the category colour): they stay readable over the relief
      ctx.fillStyle = l.id === sel ? accent : fg;
      if (l.id !== sel) ctx.globalAlpha *= l.site?.g ? 0.72 : 0.94;
      ctx.fillText(l.n, b.x, b.y + 8);
      ctx.restore();
    }
    drawn.current = out;

    // scale bar (true at the centre of the view), once the view is closer than the whole globe
    if (v.zoom > 1.2) {
      const want = 110 / ppm, pow = 10 ** Math.floor(Math.log10(want)), nice = [5, 2, 1].map((k) => k * pow).find((m) => m <= want) ?? pow;
      const bx = 12 + (P.current.padLeft ?? 0), by = h - 14, bw = nice * ppm;
      ctx.save();
      ctx.strokeStyle = fg; ctx.fillStyle = fg; ctx.globalAlpha = 0.8; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(bx, by - 4); ctx.lineTo(bx, by); ctx.lineTo(bx + bw, by); ctx.lineTo(bx + bw, by - 4); ctx.stroke();
      ctx.font = "11px Inter, system-ui, sans-serif"; ctx.textBaseline = "bottom"; ctx.textAlign = "left";
      ctx.fillText(fmtDist(nice), bx + 4, by - 3);
      ctx.restore();
    }

    // the player: point with the turn known, else the whole circle of latitude it is somewhere on
    if (me) {
      const col = cssColor("--color-chart-5");
      ctx.save();
      if (me.lon === undefined) {
        ctx.strokeStyle = col; ctx.globalAlpha = 1; ctx.lineWidth = 2; ctx.setLineDash([6, 5]);
        ctx.beginPath();
        let pen = false;
        for (let i = 0; i <= 180; i++) {
          const q = globeProject(cam, me.lat, -180 + i * 2);
          if (!q.front) { pen = false; continue; }
          const x = cx + q.x * rad, y = cy - q.y * rad;
          if (pen) ctx.lineTo(x, y); else ctx.moveTo(x, y);
          pen = true;
        }
        ctx.stroke();
      } else {
        const q = globeProject(cam, me.lat, me.lon);
        if (q.front) {
          const x = cx + q.x * rad, y = cy - q.y * rad;
          ctx.lineWidth = 2; ctx.strokeStyle = fg;
          ctx.beginPath(); ctx.arc(x, y, 9, 0, Math.PI * 2); ctx.stroke();
          ctx.fillStyle = col;
          ctx.beginPath(); ctx.moveTo(x, y - 6); ctx.lineTo(x + 5, y + 4); ctx.lineTo(x - 5, y + 4); ctx.closePath(); ctx.fill();
          ctx.font = "600 12px Inter, system-ui, sans-serif"; ctx.textBaseline = "middle";
          ctx.lineWidth = 3; ctx.strokeStyle = cssColor("--color-void"); ctx.lineJoin = "round";
          ctx.strokeText(me.label, x + 13, y - 10); ctx.fillStyle = fg; ctx.fillText(me.label, x + 13, y - 10);
        }
      }
      ctx.restore();
    }
  };

  const centreOn = useCallback((id: string) => {
    const s = P.current.sites.find((x) => x.l.id === id);
    if (!s) return;
    // a surface site: close enough to see its tiles (the whole site across ~3/4 of the view); other places as before
    const tiles = s.l.site ? P.current.tilesOf?.(s.l) ?? [] : [];
    const ext = s.l.site ? Math.max(60, siteExtent(tiles)) : 0;
    // a bare spot: the ground some 60 km around it, to see what it lies in
    const zoom = ext ? clampZoom((0.38 * bodyR()) / ext) : s.l.pt ? clampZoom((0.38 * bodyR()) / 60_000) : Math.max(view.current.zoom, 0.9);
    flyTo({ lat0: Math.max(-89, Math.min(89, s.ll.lat)), lon0: s.ll.lon, zoom });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [invalidate]);

  const showMe = useCallback(() => {
    const me = P.current.me;
    if (!me) return;
    flyTo({ lat0: Math.max(-89, Math.min(89, me.lat)), lon0: me.lon ?? view.current.lon0, zoom: me.lon === undefined ? view.current.zoom : Math.max(view.current.zoom, 0.9) });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [invalidate]);

  useImperativeHandle(ref, () => ({
    showMe,
    fit: () => flyTo({ zoom: HOME_ZOOM, head: 0, tilt: 0 }),
    zoom: (f: number) => { stop(); zoomBy(f); invalidate(); },
    flyTo: centreOn,
  }), [centreOn, invalidate, showMe]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    if (gl.current === null && glCanvas.current) gl.current = globeGl(glCanvas.current);
    const gc = glCanvas.current;
    // the browser may drop the graphics context (sleep, driver reset): build it again when it comes back
    const lost = (e: Event) => e.preventDefault(), back = () => { if (gc) gl.current = globeGl(gc); invalidate(); };
    gc?.addEventListener("webglcontextlost", lost); gc?.addEventListener("webglcontextrestored", back);
    const ro = new ResizeObserver(() => {
      const r = canvas.getBoundingClientRect();
      size.current = { w: Math.max(1, r.width), h: Math.max(1, r.height) };
      const dpr = window.devicePixelRatio || 1;
      canvas.width = Math.round(r.width * dpr);
      canvas.height = Math.round(r.height * dpr);
      invalidate();
    });
    ro.observe(canvas);
    return () => {
      ro.disconnect(); cancelAnimationFrame(frame.current); cancelAnimationFrame(motion.current);
      gc?.removeEventListener("webglcontextlost", lost); gc?.removeEventListener("webglcontextrestored", back);
      clearTimeout(pace.current.timer);
      gl.current?.dispose(); gl.current = null;
    };
  }, [invalidate]);

  // a new body: open over the selected site, else its landing zone, else where its sites are
  /** the selection this body opened with, not drawn yet (surface sites load after the map): centred when it arrives */
  const awaited = useRef("");
  useEffect(() => {
    const g = globeStart(P.current.sites, P.current.sel);
    stop();
    view.current = { lat0: g.lat, lon0: g.lon, zoom: HOME_ZOOM, head: 0, tilt: 0 };
    const here = P.current.sites.some((s) => s.l.id === P.current.sel && !s.orbit);
    awaited.current = here || P.current.sel === P.current.body.id ? "" : P.current.sel;
    if (here) centreOn(P.current.sel);
    invalidate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.body.id]);
  useEffect(() => {
    const id = awaited.current;
    if (id && id === P.current.sel && P.current.sites.some((s) => s.l.id === id && !s.orbit)) { awaited.current = ""; centreOn(id); }
    else if (id && id !== P.current.sel) awaited.current = "";
    invalidate();
  });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      dropHover();
      awaited.current = "";
      stop();
      const r = canvas.getBoundingClientRect();
      zoomBy(Math.exp(-e.deltaY * 0.0015), e.clientX - r.left - r.width / 2, r.height / 2 - (e.clientY - r.top));
      invalidate();
    };
    canvas.addEventListener("wheel", onWheel, { passive: false });
    return () => canvas.removeEventListener("wheel", onWheel);
  }, [invalidate]);

  const pick = (x: number, y: number, coarse: boolean) => {
    const tol = coarse ? 22 : 14;
    let best = "", bd = Infinity;
    for (const o of drawn.current) { const d = Math.hypot(o.x - x, o.y - y) + o.prio * 0.01; if (d < tol && d < bd) { bd = d; best = o.id; } }
    return best;
  };
  const ptrs = useRef(new Map<number, { x: number; y: number }>());
  const drag = useRef<{ moved: boolean; pinch?: number; angle?: number; turn?: boolean; vx: number; vy: number; at: number } | null>(null);
  const rotate = (dx: number, dy: number) => { view.current = dragView(view.current, dx, dy, R()); invalidate(); };
  const turn = (dHead: number, dTilt: number) => {
    if (flat()) return;
    const v = view.current;
    view.current = { ...v, head: ((v.head + dHead + 540) % 360) - 180, tilt: Math.max(0, Math.min(TILT_MAX, v.tilt + dTilt)) };
    invalidate();
  };

  /** the spot under a point of the view (pixels from its top left), with the height of the ground there */
  const markAt = (x: number, y: number) => {
    const ll = globeInverse(globeCam(view.current, flat()), (x - size.current.w / 2) / R(), -(y - size.current.h / 2) / R());
    if (!ll) return;
    const a = T.current ? altAt(T.current, ll.lat, ll.lon) : 0;
    P.current.onMark?.(ll.lat, ll.lon, T.current?.m.sea ? Math.max(0, a) : a);
  };

  return (
    <div className={`relative min-h-0 overflow-hidden bg-void ${props.className ?? ""}`}>
      <canvas ref={glCanvas} aria-hidden className="absolute inset-0 h-full w-full" />
      <canvas
        ref={canvasRef}
        tabIndex={0}
        role="application"
        aria-roledescription="globe"
        aria-label={`${props.body.n} surface. Arrow keys move, Shift and arrow keys turn and tilt, plus and minus zoom, 0 resets, Escape clears the selection.`}
        className="relative block h-full w-full touch-none outline-none focus-visible:ring-2 focus-visible:ring-accent-400"
        onKeyDown={(e) => {
          stop();
          if (e.shiftKey && e.key === "ArrowLeft") turn(-10, 0);
          else if (e.shiftKey && e.key === "ArrowRight") turn(10, 0);
          else if (e.shiftKey && e.key === "ArrowUp") turn(0, 10);
          else if (e.shiftKey && e.key === "ArrowDown") turn(0, -10);
          else if (e.key === "ArrowLeft") rotate(40, 0);
          else if (e.key === "ArrowRight") rotate(-40, 0);
          else if (e.key === "ArrowUp") rotate(0, 40);
          else if (e.key === "ArrowDown") rotate(0, -40);
          else if (e.key === "+" || e.key === "=") { zoomBy(1.5); invalidate(); }
          else if (e.key === "-" || e.key === "_") { zoomBy(1 / 1.5); invalidate(); }
          else if (e.key === "0") flyTo({ zoom: HOME_ZOOM, head: 0, tilt: 0 });
          else if (P.current.onMark && e.key === "Enter") markAt(size.current.w / 2, size.current.h / 2);
          else if (e.key === "Escape" && !P.current.onMark) P.current.onPick("");
          else if (e.key === "Enter" && hover.current) P.current.onPick(hover.current);
          else return;
          e.preventDefault();
        }}
        onContextMenu={(e) => e.preventDefault()}
        onDoubleClick={(e) => {
          if (P.current.onMark) return;
          const r = e.currentTarget.getBoundingClientRect();
          const ll = globeInverse(globeCam(view.current, flat()), (e.clientX - r.left - r.width / 2) / R(), (r.height / 2 - (e.clientY - r.top)) / R());
          if (ll) flyTo({ lat0: Math.max(-89, Math.min(89, ll.lat)), lon0: ll.lon, zoom: clampZoom(view.current.zoom * 2.5) });
        }}
        onPointerDown={(e) => {
          stop();
          e.currentTarget.setPointerCapture(e.pointerId);
          ptrs.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
          dropHover();
          awaited.current = "";
          if (ptrs.current.size === 2) { const [a, b] = [...ptrs.current.values()]; drag.current = { moved: true, pinch: Math.hypot(a.x - b.x, a.y - b.y), angle: Math.atan2(b.y - a.y, b.x - a.x), vx: 0, vy: 0, at: 0 }; }
          else drag.current = { moved: false, turn: e.button === 2 || e.ctrlKey || e.shiftKey, vx: 0, vy: 0, at: e.timeStamp };
        }}
        onPointerMove={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          const prev = ptrs.current.get(e.pointerId), d = drag.current;
          if (prev && d) {
            const dx = e.clientX - prev.x, dy = e.clientY - prev.y;
            ptrs.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
            if (d.pinch !== undefined && ptrs.current.size >= 2) {
              const [a, b] = [...ptrs.current.values()];
              const dist = Math.hypot(a.x - b.x, a.y - b.y);
              const angle = Math.atan2(b.y - a.y, b.x - a.x);
              zoomBy(dist / Math.max(1, d.pinch), (a.x + b.x) / 2 - rect.left - rect.width / 2, rect.height / 2 - ((a.y + b.y) / 2 - rect.top));
              turn((-(angle - (d.angle ?? angle)) * 180) / Math.PI, 0);
              d.pinch = dist; d.angle = angle;
              invalidate();
              return;
            }
            if (!d.moved && Math.hypot(dx, dy) > 3) d.moved = true;
            if (d.moved && d.turn) turn(dx * 0.4, -dy * 0.3);
            else if (d.moved) {
              const dt = Math.max(1, e.timeStamp - d.at), k = Math.min(1, dt / 60);
              d.vx += (dx / dt - d.vx) * k; d.vy += (dy / dt - d.vy) * k; d.at = e.timeStamp;
              rotate(dx, dy);
            }
            return;
          }
          const x = e.clientX - rect.left, y = e.clientY - rect.top;
          const id = P.current.onMark ? "" : pick(x, y, e.pointerType !== "mouse");
          if (id !== hover.current) {
            const o = id && e.pointerType === "mouse" ? drawn.current.find((d) => d.id === id) : undefined;
            setTipAt(o ? { id, x: o.x, y: o.y } : null);
          }
          hover.current = id;
          e.currentTarget.style.cursor = P.current.onMark ? "crosshair" : id ? "pointer" : "grab";
          const rad = R();
          const ll = globeInverse(globeCam(view.current, flat()), (x - size.current.w / 2) / rad, -(y - size.current.h / 2) / rad);
          const name = id ? P.current.sites.find((s) => s.l.id === id)?.l.n : "";
          const gr = P.current.ground, z = ll && gr ? zoneAt(gr.grid, ll.lat, ll.lon) : undefined;
          const under = z ? `${z.geo >= 0 ? ` · ${geoName(gr!.grid.body.geo[z.geo].k)}` : ""}${z.wet ? " · wetland" : ""}${gr!.moist ? ` · wetness ${z.moist}` : ""}${z.alt !== undefined && !T.current ? ` · ${z.alt >= 0 ? "+" : "−"}${fmtDist(Math.abs(Math.round(z.alt / 100) * 100))}` : ""}` : "";
          const altNow = ll && T.current ? ` · ${fmtAlt(altAt(T.current, ll.lat, ll.lon))}` : "";
          setReadout(ll ? `${name ? `${name} · ` : ""}${fmtLatLon(ll.lat, ll.lon, view.current.zoom > 40 ? 3 : 1)}${altNow}${under}` : "");
        }}
        onPointerUp={(e) => {
          const d = drag.current;
          ptrs.current.delete(e.pointerId);
          if (ptrs.current.size === 0) drag.current = null;
          else if (d?.pinch !== undefined) { drag.current = { moved: true, vx: 0, vy: 0, at: e.timeStamp }; return; }
          // let go while moving: the globe glides on and slows down
          if (d?.moved && !d.turn && d.pinch === undefined && e.timeStamp - d.at < 60 && Math.hypot(d.vx, d.vy) > 0.15 && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
            animate((t, dt) => {
              const f = Math.exp(-t / 280);
              view.current = dragView(view.current, d.vx * f * dt, d.vy * f * dt, R());
              return f > 0.02;
            });
          }
          if (!d || d.moved || e.button !== 0) return;
          const rect = e.currentTarget.getBoundingClientRect();
          if (P.current.onMark) { markAt(e.clientX - rect.left, e.clientY - rect.top); return; }
          const id = pick(e.clientX - rect.left, e.clientY - rect.top, e.pointerType !== "mouse");
          if (id) P.current.onPick(id);
        }}
        onPointerCancel={(e) => { ptrs.current.delete(e.pointerId); if (!ptrs.current.size) drag.current = null; }}
        onPointerLeave={(e) => { if (e.pointerType === "mouse") { dropHover(); setReadout(""); } }}
      />
      {tipAt && props.tip && <div aria-hidden className="pointer-events-none absolute z-10" style={tipStyle(tipAt.x, tipAt.y, size.current.w, size.current.h)}>{props.tip(tipAt.id)}</div>}
      {props.terrain === null && props.relief !== false && <div className="pointer-events-none absolute right-[calc(var(--map-r,0px)+0.75rem)] bottom-3 rounded bg-void/80 px-2 py-0.5 font-mono text-[11px] text-muted">loading relief…</div>}
      {(pose.head !== 0 || pose.tilt !== 0) && (
        <button type="button" onClick={() => flyTo({ head: 0, tilt: 0 })} aria-label="North up, straight down" title="North up, straight down"
          className="absolute right-[calc(var(--map-r,0px)+0.75rem)] bottom-24 grid h-10 w-10 place-items-center rounded-full border border-line/80 bg-void/90 hover:border-accent-400 focus-visible:outline-2 focus-visible:outline-accent-400 max-sm:right-3 max-sm:bottom-36">
          <svg aria-hidden viewBox="0 0 24 24" className="h-7 w-7" style={{ transform: `rotateX(${pose.tilt * 0.8}deg) rotate(${-pose.head}deg)` }}>
            <path d="M12 2l4 10H8z" className="fill-critical" /><path d="M12 22l4-10H8z" className="fill-fg/70" />
          </svg>
        </button>
      )}
      {props.terrain && props.relief !== false && !props.photo && (
        <div className="pointer-events-none absolute right-[calc(var(--map-r,0px)+0.75rem)] bottom-3 rounded-lg border border-line/80 bg-void/90 px-2 py-1.5 font-mono text-[11px] leading-none text-fg/90  max-sm:right-3 max-sm:bottom-[4.5rem]" role="img"
          aria-label={`Altitude colours from ${fmtAlt(props.terrain.lo)} to ${fmtAlt(props.terrain.hi)}${lines ? `, a contour line every ${fmtAlt(lines)}` : ""}`}>
          <div className="flex items-center gap-1.5">
            {props.terrain.m.sea && <i aria-hidden className="h-2 w-3 rounded-[2px]" style={{ background: SEA_CSS }} />}
            <i aria-hidden className="h-2 w-24 rounded-[2px] max-sm:w-16" style={{ background: LAND_CSS }} />
          </div>
          <div className="mt-1 flex justify-between gap-3 tabular-nums"><span>{props.terrain.m.sea ? "sea · " : ""}{fmtAlt(Math.max(props.terrain.lo, props.terrain.m.sea ? 0 : -Infinity))}</span><span>{fmtAlt(props.terrain.hi)}</span></div>
          {lines > 0 && <div className="mt-1 text-muted">line every {fmtAlt(lines)}</div>}
          {props.loadingFull && <div className="mt-1 text-muted">loading detail…</div>}
        </div>
      )}
      {nearby && selSite && (
        <div className="pointer-events-none absolute left-[calc(var(--map-l,0px)+0.75rem)] bottom-9 max-w-[min(34rem,calc(100%-1.5rem))] rounded-lg border border-line/80 bg-void/90 px-2.5 py-1.5 font-mono text-[11px] leading-snug text-fg/90  sm:max-w-[calc(100%-var(--map-l,0px)-var(--map-r,0px)-13rem)]">
          <span className="text-muted">{selSite.l.n}: ground </span>{fmtAlt(nearby.here)}
          {nearby.high
            ? <><span className="text-muted"> · highest within {fmtDist(REACH)}: </span><span className="text-accent-300">{fmtAlt(nearby.high.alt)}</span>, {fmtDist(nearby.high.dist)} {compass(nearby.high.brg)}</>
            : <span className="text-muted"> · nothing higher within {fmtDist(REACH)}</span>}
        </div>
      )}
      {readout && <div aria-hidden className="pointer-events-none absolute bottom-10 left-[calc(var(--map-l,0px)+0.75rem)] max-w-[60%] truncate rounded-md bg-void/80 px-2 py-0.5 font-mono text-[11px] text-fg/85">{readout}</div>}
    </div>
  );
});
