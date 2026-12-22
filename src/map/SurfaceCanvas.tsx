// Surface view of a planet or moon: orthographic globe (drag turns it, wheel / pinch zoom), the places that turn
// with the body at their latitude / longitude in the body's frame (z = spin axis), labels decluttered. Under them,
// when the body has one, the relief (terrain.ts): altitude tint, hill shading, contour lines, high points.
import { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState, type ReactNode } from "react";
import type { Loc } from "./data.ts";
import { declutter, fmtDist, fmtLatLon, ortho, orthoInverse, type LabelBox } from "./geo.ts";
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
/** zoom from which the full relief map is asked for (0.42 = whole globe in view) */
const DETAIL_ZOOM = 0.75;
/** while the globe is being turned the relief is drawn at this share of the screen's pixels */
const FAST = 0.4;
/** most relief pixels in the sharp picture, and in the coarse one drawn while the globe turns */
const SHARP_PX = 2_400_000, FAST_PX = 260_000;
/** time a frame gives to the sharp relief, ms */
const SLICE_MS = 7;

/** CSS pixels a ground map cell covers on screen (drawn coarse, then smoothed up) */
const GROUND_STEP = 3;

/** zoom = globe radius as a share of the smaller view side: 0.42 is the whole globe, ZMAX about half a metre a pixel */
const ZMIN = 0.2, ZMAX = 3000;
const clampZoom = (z: number) => Math.min(ZMAX, Math.max(ZMIN, z));
/** pixels per metre from which tile footprints are drawn (an 80 m tile is then 5 px) */
const TILE_PPM = 0.06;

interface View { lat0: number; lon0: number; /** globe radius as a share of the smaller view side */ zoom: number }
interface Drawn { id: string; x: number; y: number; prio: number }

export const SurfaceCanvas = forwardRef<CanvasHandle, Props>(function SurfaceCanvas(props, ref) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const view = useRef<View>({ lat0: 20, lon0: 0, zoom: 0.42 });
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
  /** what the relief buffer holds (map, view, size, contour step): an unchanged frame is blitted, not shaded again */
  const rasterKey = useRef("");
  /** the sharp picture of the view on screen, part done */
  const sharp = useRef<{ key: string; img: ImageData; row: number; band: Int32Array } | null>(null);
  /** a turn / zoom is under way: draw the relief coarse, then once more sharp when it stops */
  const moving = useRef(false);
  /** the body whose full map has been asked for */
  const asked = useRef("");
  const settle = useRef(0);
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

  /** the ground map on the visible half of the globe: one colour per GROUND_STEP cell, inverse orthographic per cell */
  const drawGround = (ctx: CanvasRenderingContext2D, w: number, h: number, cx: number, cy: number, rad: number) => {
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
    const k = Math.PI / 180, s0 = Math.sin(view.current.lat0 * k), c0 = Math.cos(view.current.lat0 * k), l0 = view.current.lon0 * k;
    const twoPi = Math.PI * 2;
    for (let j = 0; j < ch; j++) {
      const y = -((j + 0.5) * GROUND_STEP - cy) / rad;
      for (let i = 0; i < cw; i++) {
        const x = ((i + 0.5) * GROUND_STEP - cx) / rad, r2 = x * x + y * y;
        if (r2 > 1) continue;
        const cz = Math.sqrt(1 - r2);
        const lat = Math.asin(cz * s0 + y * c0);
        let lon = l0 + Math.atan2(x, cz * c0 - y * s0);
        lon -= Math.floor(lon / twoPi) * twoPi;
        const col = Math.min(gw - 1, Math.floor((lon / twoPi) * gw)), row = Math.min(gh - 1, Math.max(0, Math.floor((0.5 - lat / Math.PI) * gh)));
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
    ctx.beginPath(); ctx.arc(cx, cy, rad, 0, twoPi); ctx.clip();
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(off, 0, 0, cw * GROUND_STEP, ch * GROUND_STEP);
    ctx.restore();
  };

  const invalidate = useCallback(() => {
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() => draw());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const moved = () => {
    if (!T.current) return;
    moving.current = true;
    clearTimeout(settle.current);
    settle.current = window.setTimeout(() => { moving.current = false; invalidate(); }, 160);
  };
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

    // disc
    ctx.save();
    const g = ctx.createRadialGradient(cx - rad * 0.3, cy - rad * 0.3, rad * 0.1, cx, cy, rad);
    g.addColorStop(0, cssColor("--color-elevated"));
    g.addColorStop(1, cssColor("--color-card"));
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(cx, cy, rad, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = fg; ctx.globalAlpha = 0.35; ctx.stroke();
    ctx.restore();
    // relief: only the part of the globe that is on screen, at screen resolution (coarser while it turns)
    const t = T.current;
    if (t?.m.hi && v.zoom >= DETAIL_ZOOM && asked.current !== P.current.body.id) { asked.current = P.current.body.id; P.current.onDetail?.(); }
    if (t) {
      const x0 = Math.max(0, Math.floor(cx - rad)), y0 = Math.max(0, Math.floor(cy - rad));
      const x1 = Math.min(w, Math.ceil(cx + rad)), y1 = Math.min(h, Math.ceil(cy + rad));
      const area = Math.max(1, (x1 - x0) * (y1 - y0)), bw = x1 - x0, bh = y1 - y0;
      const sizeAt = (most: number, cap: number) => { const k = Math.min(most, Math.sqrt(cap / area)); return [Math.round(bw * k), Math.round(bh * k)] as const; };
      const [cw, ch] = sizeAt(FAST, FAST_PX), [sw, sh] = sizeAt(Math.min(dpr, 2), SHARP_PX);
      if (cw > 1 && ch > 1) {
        const off = (raster.current ??= document.createElement("canvas"));
        // more lines as the view closes in: the interval halves about every 4× of zoom
        const step = contourStep(t.hi - t.lo, 8 * Math.max(1, Math.sqrt(v.zoom / 0.42)));
        if (!moving.current) setLines((was) => (was === step ? was : step));
        // a redraw for a hover, a selection or a layer switch leaves the ground as it is: the buffer is reused
        const key = [P.current.body.id, t.w, t.h, x0, y0, x1, y1, cx, cy, rad, v.lat0, v.lon0, step].join(",");
        const gv = (pw: number) => ({ x0, y0, scale: pw / bw, cx, cy, rad, lat0: v.lat0, lon0: v.lon0, step });
        const put = (img: ImageData, mark: string) => {
          if (off.width !== img.width || off.height !== img.height) { off.width = img.width; off.height = img.height; }
          off.getContext("2d")?.putImageData(img, 0, 0);
          rasterKey.current = key + mark;
        };
        // the coarse picture at once (while it turns, and as the first look at a new view) ...
        if (moving.current ? rasterKey.current !== key + "c" : rasterKey.current !== key + "c" && rasterKey.current !== key + "s") {
          const img = new ImageData(cw, ch);
          renderGlobe(t, img.data, cw, ch, gv(cw));
          put(img, "c");
        }
        // ... then the sharp one a few rows a frame, so no frame is held up; a new view drops the unfinished one
        if (moving.current || rasterKey.current === key + "s") sharp.current = null;
        else {
          let job = sharp.current;
          if (!job || job.key !== key || job.img.width !== sw || job.img.height !== sh) job = sharp.current = { key, img: new ImageData(sw, sh), row: 0, band: new Int32Array(sw).fill(-2147483648) };
          const until = performance.now() + SLICE_MS;
          do {
            const to = Math.min(sh, job.row + 24);
            renderGlobe(t, job.img.data, sw, sh, gv(sw), { from: job.row, to, band: job.band });
            job.row = to;
          } while (job.row < sh && performance.now() < until);
          if (job.row >= sh) { put(job.img, "s"); sharp.current = null; }
          else invalidate();
        }
        ctx.save();
        ctx.beginPath(); ctx.arc(cx, cy, rad, 0, Math.PI * 2); ctx.clip();
        ctx.imageSmoothingEnabled = true;
        ctx.drawImage(off, x0, y0, bw, bh);
        ctx.restore();
      }
    }
    drawGround(ctx, w, h, cx, cy, rad);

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
    if (v.zoom <= 40) for (let lat = -60; lat <= 60; lat += 30) line(Array.from({ length: 121 }, (_, i) => ortho(lat, -180 + i * 3, v.lat0, v.lon0)), (lat === 0 ? 0.3 : 0.12) * (t ? 0.6 : 1));
    if (v.zoom <= 40) for (let lon = -180; lon < 180; lon += 30) line(Array.from({ length: 61 }, (_, i) => ortho(-90 + i * 3, lon, v.lat0, v.lon0)), (lon === 0 ? 0.3 : 0.12) * (t ? 0.6 : 1));

    // high points: the ones on screen, the most prominent first, as open triangles with their altitude
    const tri = (x: number, y: number, r: number) => { ctx.beginPath(); ctx.moveTo(x, y - r); ctx.lineTo(x + r, y + r * 0.8); ctx.lineTo(x - r, y + r * 0.8); ctx.closePath(); };
    const peakAt: { id: string; x: number; y: number; text: string }[] = [];
    for (const pk of topsRef.current) {
      if (peakAt.length >= 18) break;
      const p = ortho(pk.lat, pk.lon, v.lat0, v.lon0);
      if (!p.front) continue;
      const x = cx + p.x * rad, y = cy - p.y * rad;
      if (x < 8 || y < 8 || x > w - 8 || y > h - 8 || (rad < Math.max(w, h) && p.x * p.x + p.y * p.y > 0.9)) continue;
      peakAt.push({ id: `\u0000pk${peakAt.length}`, x, y, text: fmtAlt(pk.alt) });
    }
    ctx.save(); ctx.strokeStyle = fg; ctx.lineWidth = 1.25; ctx.globalAlpha = 0.85;
    for (const p of peakAt) { tri(p.x, p.y, 4); ctx.stroke(); }
    ctx.restore();
    // the highest ground near the selected place
    const hg = nearbyRef.current?.high;
    if (hg) {
      const p = ortho(hg.lat, hg.lon, v.lat0, v.lon0);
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
        const p = ortho(rg.lat, rg.lon, v.lat0, v.lon0);
        if (p.front) ctx.fillText(rg.n.toUpperCase(), cx + p.x * rad, cy - p.y * rad);
      }
      ctx.restore();
    }

    // sites
    const out: Drawn[] = [];
    const dimmed = !!heat && heat.size > 0;
    const colorOf = (l: Loc) => (l.site ? cssColor(catOf(l.site.c).color) : layerColor.get(LAYER_OF[l.k]) ?? fg);
    const zoomedIn = ppm >= TILE_PPM;
    for (const s of sites) {
      if (s.orbit) continue;
      const p = ortho(s.ll.lat, s.ll.lon, v.lat0, v.lon0);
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
          const minor = MINOR_TILES.has(t.kind), tc = minor ? muted : cssColor(tileColor(t.kind));
          ctx.save();
          ctx.translate(x + t.e * ppm, y - t.n * ppm);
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
            ctx.strokeText(text, x + t.e * ppm, y - t.n * ppm);
            ctx.fillStyle = tc; ctx.fillText(text, x + t.e * ppm, y - t.n * ppm);
            ctx.restore();
          }
        }
      }
      const square = l.k === "lz" || l.k === "station" || !!l.site?.hub;
      const r = l.k === "lz" || l.site?.gh ? 4.5 : l.site?.hub ? 4 : l.site?.g ? 2 : 3;
      ctx.save();
      ctx.globalAlpha = faded ? 0.3 : 1;
      ctx.beginPath();
      if (square) ctx.rect(x - r, y - r, r * 2, r * 2); else ctx.arc(x, y, r, 0, Math.PI * 2);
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
          const q = ortho(me.lat, -180 + i * 2, v.lat0, v.lon0);
          if (!q.front) { pen = false; continue; }
          const x = cx + q.x * rad, y = cy - q.y * rad;
          if (pen) ctx.lineTo(x, y); else ctx.moveTo(x, y);
          pen = true;
        }
        ctx.stroke();
      } else {
        const q = ortho(me.lat, me.lon, v.lat0, v.lon0);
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
    const zoom = ext ? clampZoom((0.38 * bodyR()) / ext) : Math.max(view.current.zoom, 0.9);
    view.current = { ...view.current, lat0: Math.max(-89, Math.min(89, s.ll.lat)), lon0: s.ll.lon, zoom };
    invalidate();
  }, [invalidate]);

  const showMe = useCallback(() => {
    const me = P.current.me;
    if (!me) return;
    view.current = { ...view.current, lat0: Math.max(-89, Math.min(89, me.lat)), lon0: me.lon ?? view.current.lon0, zoom: me.lon === undefined ? view.current.zoom : Math.max(view.current.zoom, 0.9) };
    invalidate();
  }, [invalidate]);

  useImperativeHandle(ref, () => ({
    showMe,
    fit: () => { view.current = { ...view.current, zoom: 0.42 }; invalidate(); },
    zoom: (f: number) => { view.current = { ...view.current, zoom: clampZoom(view.current.zoom * f) }; invalidate(); },
    flyTo: centreOn,
  }), [centreOn, invalidate, showMe]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ro = new ResizeObserver(() => {
      const r = canvas.getBoundingClientRect();
      size.current = { w: Math.max(1, r.width), h: Math.max(1, r.height) };
      const dpr = window.devicePixelRatio || 1;
      canvas.width = Math.round(r.width * dpr);
      canvas.height = Math.round(r.height * dpr);
      invalidate();
    });
    ro.observe(canvas);
    return () => { ro.disconnect(); cancelAnimationFrame(frame.current); clearTimeout(settle.current); };
  }, [invalidate]);

  // a new body: open over the selected site, else its landing zone, else where its sites are
  /** the selection this body opened with, not drawn yet (surface sites load after the map): centred when it arrives */
  const awaited = useRef("");
  useEffect(() => {
    const g = globeStart(P.current.sites, P.current.sel);
    view.current = { lat0: g.lat, lon0: g.lon, zoom: 0.42 };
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
      view.current = { ...view.current, zoom: clampZoom(view.current.zoom * Math.exp(-e.deltaY * 0.0015)) };
      moved();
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
  const drag = useRef<{ moved: boolean; pinch?: number } | null>(null);
  const rotate = (dx: number, dy: number) => {
    const k = 180 / (Math.PI * R());
    const v = view.current;
    view.current = { ...v, lon0: ((v.lon0 - dx * k + 540) % 360) - 180, lat0: Math.max(-89, Math.min(89, v.lat0 + dy * k)) };
    moved();
    invalidate();
  };

  return (
    <div className={`relative min-h-0 overflow-hidden bg-void ${props.className ?? ""}`}>
      <canvas
        ref={canvasRef}
        tabIndex={0}
        role="application"
        aria-roledescription="globe"
        aria-label={`${props.body.n} surface. Arrow keys turn the globe, plus and minus zoom, 0 resets, Escape clears the selection.`}
        className="block h-full w-full touch-none outline-none focus-visible:ring-2 focus-visible:ring-accent-400"
        onKeyDown={(e) => {
          if (e.key === "ArrowLeft") rotate(-40, 0);
          else if (e.key === "ArrowRight") rotate(40, 0);
          else if (e.key === "ArrowUp") rotate(0, 40);
          else if (e.key === "ArrowDown") rotate(0, -40);
          else if (e.key === "+" || e.key === "=") { view.current.zoom = clampZoom(view.current.zoom * 1.5); invalidate(); }
          else if (e.key === "-" || e.key === "_") { view.current.zoom = clampZoom(view.current.zoom / 1.5); invalidate(); }
          else if (e.key === "0") { view.current = { ...view.current, zoom: 0.42 }; invalidate(); }
          else if (e.key === "Escape") P.current.onPick("");
          else if (e.key === "Enter" && hover.current) P.current.onPick(hover.current);
          else return;
          e.preventDefault();
        }}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          ptrs.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
          dropHover();
          awaited.current = "";
          if (ptrs.current.size === 2) { const [a, b] = [...ptrs.current.values()]; drag.current = { moved: true, pinch: Math.hypot(a.x - b.x, a.y - b.y) }; }
          else drag.current = { moved: false };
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
              view.current = { ...view.current, zoom: clampZoom(view.current.zoom * (dist / Math.max(1, d.pinch))) };
              d.pinch = dist;
              moved();
              invalidate();
              return;
            }
            if (!d.moved && Math.hypot(dx, dy) > 3) d.moved = true;
            if (d.moved) rotate(dx, dy);
            return;
          }
          const x = e.clientX - rect.left, y = e.clientY - rect.top;
          const id = pick(x, y, e.pointerType !== "mouse");
          if (id !== hover.current) {
            const o = id && e.pointerType === "mouse" ? drawn.current.find((d) => d.id === id) : undefined;
            setTipAt(o ? { id, x: o.x, y: o.y } : null);
          }
          hover.current = id;
          e.currentTarget.style.cursor = id ? "pointer" : "grab";
          const rad = R();
          const ll = orthoInverse((x - size.current.w / 2) / rad, -(y - size.current.h / 2) / rad, view.current.lat0, view.current.lon0);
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
          else if (d?.pinch !== undefined) { drag.current = { moved: true }; return; }
          if (!d || d.moved) return;
          const rect = e.currentTarget.getBoundingClientRect();
          const id = pick(e.clientX - rect.left, e.clientY - rect.top, e.pointerType !== "mouse");
          if (id) P.current.onPick(id);
        }}
        onPointerCancel={(e) => { ptrs.current.delete(e.pointerId); if (!ptrs.current.size) drag.current = null; }}
        onPointerLeave={(e) => { if (e.pointerType === "mouse") { dropHover(); setReadout(""); } }}
      />
      {tipAt && props.tip && <div aria-hidden className="pointer-events-none absolute z-10" style={tipStyle(tipAt.x, tipAt.y, size.current.w, size.current.h)}>{props.tip(tipAt.id)}</div>}
      {props.terrain === null && props.relief !== false && <div className="pointer-events-none absolute right-[calc(var(--map-r,0px)+0.75rem)] bottom-3 rounded bg-void/80 px-2 py-0.5 font-mono text-[11px] text-muted">loading relief…</div>}
      {props.terrain && props.relief !== false && (
        <div className="pointer-events-none absolute right-[calc(var(--map-r,0px)+0.75rem)] bottom-3 rounded-lg border border-line/80 bg-void/80 px-2 py-1.5 font-mono text-[11px] leading-none text-fg/90 backdrop-blur-md max-sm:right-3 max-sm:bottom-[4.5rem]" role="img"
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
        <div className="pointer-events-none absolute left-[calc(var(--map-l,0px)+0.75rem)] bottom-9 max-w-[min(34rem,calc(100%-1.5rem))] rounded-lg border border-line/80 bg-void/80 px-2.5 py-1.5 font-mono text-[11px] leading-snug text-fg/90 backdrop-blur-md sm:max-w-[calc(100%-var(--map-l,0px)-var(--map-r,0px)-13rem)]">
          <span className="text-muted">{selSite.l.n}: ground </span>{fmtAlt(nearby.here)}
          {nearby.high
            ? <><span className="text-muted"> · highest within {fmtDist(REACH)}: </span><span className="text-accent-300">{fmtAlt(nearby.high.alt)}</span>, {fmtDist(nearby.high.dist)} {compass(nearby.high.brg)}</>
            : <span className="text-muted"> · nothing higher within {fmtDist(REACH)}</span>}
        </div>
      )}
      {readout && <div aria-hidden className="pointer-events-none absolute left-[calc(var(--map-l,0px)+0.75rem)] top-16 max-w-[60%] truncate rounded-md bg-void/80 px-2 py-0.5 font-mono text-[11px] text-fg/85 max-sm:top-14">{readout}</div>}
    </div>
  );
});
