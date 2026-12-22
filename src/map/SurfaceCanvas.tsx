// Surface view of a planet or moon: orthographic globe (drag turns it, wheel / pinch zoom), the places that turn
// with the body at their latitude / longitude in the body's frame (z = spin axis), labels decluttered. Under them,
// when the body has one, the relief (terrain.ts): altitude tint, hill shading, contour lines, high points.
import { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState, type ReactNode } from "react";
import type { Loc } from "./data.ts";
import { declutter, fmtDist, fmtLatLon, ortho, orthoInverse, type LabelBox } from "./geo.ts";
import { globeStart, PRIO, type Site } from "./scene.ts";
import { LAYER_OF, LAYERS } from "./state.ts";
import { cssColor } from "./colors.ts";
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
  onPick(id: string): void;
  /** hover card for a place (mouse only) */
  tip?(id: string): ReactNode;
  /** the body's relief: undefined = it has none, null = still loading */
  terrain?: Terrain | null;
  /** draw the relief */
  relief?: boolean;
  /** mark the relief's high points */
  peaks?: boolean;
  className?: string;
}

/** how far around a selected place the "highest ground nearby" looks, metres */
const REACH = 25_000;
/** while the globe is being turned the relief is drawn at this share of the screen's pixels */
const FAST = 0.4;

interface View { lat0: number; lon0: number; /** globe radius as a share of the smaller view side */ zoom: number }
/** names the settlement generator gives to every place of a kind */
const GENERIC = /^(Unoccupied Territory|Campsite|Probe|Meteorite|Cave|Survey Site|Sector)$/;

interface Drawn { id: string; x: number; y: number; prio: number }

export const SurfaceCanvas = forwardRef<CanvasHandle, Props>(function SurfaceCanvas(props, ref) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const view = useRef<View>({ lat0: 20, lon0: 0, zoom: 0.42 });
  const size = useRef({ w: 1, h: 1 });
  const frame = useRef(0);
  const drawn = useRef<Drawn[]>([]);
  const hover = useRef("");
  const [readout, setReadout] = useState("");
  /** contour interval of the frame on screen, metres (the legend) */
  const [lines, setLines] = useState(0);
  const [tipAt, setTipAt] = useState<{ id: string; x: number; y: number } | null>(null);
  /** the globe is about to turn or zoom: the card would point at the wrong spot */
  const dropHover = () => { hover.current = ""; setTipAt(null); };
  const P = useRef(props);
  P.current = props;
  const textW = useRef(new Map<string, number>());
  const raster = useRef<HTMLCanvasElement | null>(null);
  /** a turn / zoom is under way: draw the relief coarse, then once more sharp when it stops */
  const moving = useRef(false);
  const settle = useRef(0);
  const terrain = props.relief === false ? undefined : props.terrain ?? undefined;
  const tops = useMemo(() => (terrain && props.peaks ? findPeaks(terrain) : []), [terrain, props.peaks]);
  const topsRef = useRef(tops);
  topsRef.current = tops;
  const selSite = props.sites.find((x) => x.l.id === props.sel && !x.orbit);
  const selLat = selSite?.ll.lat, selLon = selSite?.ll.lon;
  /** the selected place: the ground under it and the highest ground within REACH */
  const ground = useMemo(() => {
    if (!terrain || selLat === undefined || selLon === undefined) return null;
    return { here: altAt(terrain, selLat, selLon), high: highNear(terrain, selLat, selLon, REACH) };
  }, [terrain, selLat, selLon]);
  const groundRef = useRef(ground);
  groundRef.current = ground;
  const T = useRef(terrain);
  T.current = terrain;

  const invalidate = useCallback(() => {
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() => draw());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const R = () => Math.min(size.current.w, size.current.h) * view.current.zoom;
  const moved = () => {
    if (!T.current) return;
    moving.current = true;
    clearTimeout(settle.current);
    settle.current = window.setTimeout(() => { moving.current = false; invalidate(); }, 160);
  };

  const draw = () => {
    const canvas = canvasRef.current, ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const { w, h } = size.current, dpr = window.devicePixelRatio || 1;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const { sites, sel, heat, heatColor } = P.current;
    const v = view.current, rad = R(), cx = w / 2, cy = h / 2;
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
    if (t) {
      const x0 = Math.max(0, Math.floor(cx - rad)), y0 = Math.max(0, Math.floor(cy - rad));
      const x1 = Math.min(w, Math.ceil(cx + rad)), y1 = Math.min(h, Math.ceil(cy + rad));
      const scale = moving.current ? FAST : Math.min(dpr, 2);
      const pw = Math.round((x1 - x0) * scale), ph = Math.round((y1 - y0) * scale);
      if (pw > 1 && ph > 1) {
        const off = (raster.current ??= document.createElement("canvas"));
        if (off.width !== pw || off.height !== ph) { off.width = pw; off.height = ph; }
        const octx = off.getContext("2d");
        if (octx) {
          const img = octx.createImageData(pw, ph);
          // more lines as the view closes in: the interval halves about every 4× of zoom
          const step = contourStep(t.hi - t.lo, 8 * Math.max(1, Math.sqrt(v.zoom / 0.42)));
          if (!moving.current) setLines((was) => (was === step ? was : step));
          renderGlobe(t, img.data, pw, ph, { x0, y0, scale: pw / (x1 - x0), cx, cy, rad, lat0: v.lat0, lon0: v.lon0, step });
          octx.putImageData(img, 0, 0);
          ctx.save();
          ctx.beginPath(); ctx.arc(cx, cy, rad, 0, Math.PI * 2); ctx.clip();
          ctx.imageSmoothingEnabled = true;
          ctx.drawImage(off, x0, y0, x1 - x0, y1 - y0);
          ctx.restore();
        }
      }
    }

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
    for (let lat = -60; lat <= 60; lat += 30) line(Array.from({ length: 121 }, (_, i) => ortho(lat, -180 + i * 3, v.lat0, v.lon0)), (lat === 0 ? 0.3 : 0.12) * (t ? 0.6 : 1));
    for (let lon = -180; lon < 180; lon += 30) line(Array.from({ length: 61 }, (_, i) => ortho(-90 + i * 3, lon, v.lat0, v.lon0)), (lon === 0 ? 0.3 : 0.12) * (t ? 0.6 : 1));

    // high points: the ones on screen, the most prominent first, as open triangles with their altitude
    const tri = (x: number, y: number, r: number) => { ctx.beginPath(); ctx.moveTo(x, y - r); ctx.lineTo(x + r, y + r * 0.8); ctx.lineTo(x - r, y + r * 0.8); ctx.closePath(); };
    const peakAt: { id: string; x: number; y: number; text: string }[] = [];
    for (const pk of topsRef.current) {
      if (peakAt.length >= 18) break;
      const p = ortho(pk.lat, pk.lon, v.lat0, v.lon0);
      if (!p.front) continue;
      const x = cx + p.x * rad, y = cy - p.y * rad;
      if (x < 8 || y < 8 || x > w - 8 || y > h - 8 || p.x * p.x + p.y * p.y > 0.9) continue;
      peakAt.push({ id: `\u0000pk${peakAt.length}`, x, y, text: fmtAlt(pk.alt) });
    }
    ctx.save(); ctx.strokeStyle = fg; ctx.lineWidth = 1.25; ctx.globalAlpha = 0.85;
    for (const p of peakAt) { tri(p.x, p.y, 4); ctx.stroke(); }
    ctx.restore();
    // the highest ground near the selected place
    const hg = groundRef.current?.high;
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

    // sites
    const out: Drawn[] = [];
    const dimmed = !!heat && heat.size > 0;
    for (const s of sites) {
      if (s.orbit) continue;
      const p = ortho(s.ll.lat, s.ll.lon, v.lat0, v.lon0);
      if (!p.front) continue;
      const x = cx + p.x * rad, y = cy - p.y * rad;
      const l = s.l, hot = heat?.get(l.id);
      const r = l.k === "lz" ? 4.5 : l.pads ? 3.5 : l.gen && l.k === "poi" ? 2 : 3;
      ctx.save();
      ctx.globalAlpha = dimmed && hot === undefined && l.id !== sel ? 0.3 : 1;
      ctx.beginPath();
      if (l.k === "lz" || l.k === "station") ctx.rect(x - r, y - r, r * 2, r * 2); else ctx.arc(x, y, r, 0, Math.PI * 2);
      const col = layerColor.get(LAYER_OF[l.k]) ?? fg;
      if (l.h) { ctx.strokeStyle = col; ctx.lineWidth = 1.25; ctx.stroke(); } else { ctx.fillStyle = col; ctx.fill(); }
      if (hot !== undefined) { ctx.globalAlpha = 1; ctx.strokeStyle = cssColor(heatColor); ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(x, y, r + 5, 0, Math.PI * 2); ctx.stroke(); }
      ctx.restore();
      // a planet's own places: the ones with a landing pad first, anonymous camps and probes after every named place
      out.push({ id: l.id, x, y, prio: PRIO[l.k] + (!l.gen ? 0 : l.pads ? -0.6 : l.what === "Region" ? -0.3 : l.n === l.what || GENERIC.test(l.n) ? 4 : l.k === "poi" ? 1 : 0) });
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
      ctx.fillStyle = l.id === sel ? accent : fg;
      if (l.id !== sel) ctx.globalAlpha *= l.gen && !l.pads && l.k === "poi" ? 0.7 : 0.94;
      ctx.fillText(l.n, b.x, b.y + 8);
      ctx.restore();
    }
    drawn.current = out;
  };

  const centreOn = useCallback((id: string) => {
    const s = P.current.sites.find((x) => x.l.id === id);
    if (!s) return;
    view.current = { ...view.current, lat0: Math.max(-89, Math.min(89, s.ll.lat)), lon0: s.ll.lon, zoom: Math.max(view.current.zoom, 0.9) };
    invalidate();
  }, [invalidate]);

  useImperativeHandle(ref, () => ({
    fit: () => { view.current = { ...view.current, zoom: 0.42 }; invalidate(); },
    zoom: (f: number) => { view.current = { ...view.current, zoom: Math.min(40, Math.max(0.2, view.current.zoom * f)) }; invalidate(); },
    flyTo: centreOn,
  }), [centreOn, invalidate]);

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
  useEffect(() => {
    const g = globeStart(P.current.sites, P.current.sel);
    view.current = { lat0: g.lat, lon0: g.lon, zoom: 0.42 };
    if (P.current.sites.some((s) => s.l.id === P.current.sel && !s.orbit)) centreOn(P.current.sel);
    invalidate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.body.id]);
  useEffect(invalidate);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      dropHover();
      view.current = { ...view.current, zoom: Math.min(40, Math.max(0.2, view.current.zoom * Math.exp(-e.deltaY * 0.0015))) };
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
          else if (e.key === "+" || e.key === "=") { view.current.zoom = Math.min(40, view.current.zoom * 1.5); invalidate(); }
          else if (e.key === "-" || e.key === "_") { view.current.zoom = Math.max(0.2, view.current.zoom / 1.5); invalidate(); }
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
              view.current = { ...view.current, zoom: Math.min(40, Math.max(0.2, view.current.zoom * (dist / Math.max(1, d.pinch)))) };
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
          setReadout(ll ? `${name ? `${name} · ` : ""}${fmtLatLon(ll.lat, ll.lon)}${T.current ? ` · ${fmtAlt(altAt(T.current, ll.lat, ll.lon))}` : ""}` : "");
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
        </div>
      )}
      {ground && selSite && (
        <div className="pointer-events-none absolute left-[calc(var(--map-l,0px)+0.75rem)] bottom-3 max-w-[min(34rem,calc(100%-1.5rem))] rounded-lg border border-line/80 bg-void/80 px-2.5 py-1.5 font-mono text-[11px] leading-snug text-fg/90 backdrop-blur-md sm:max-w-[calc(100%-var(--map-l,0px)-var(--map-r,0px)-13rem)]">
          <span className="text-muted">{selSite.l.n}: ground </span>{fmtAlt(ground.here)}
          {ground.high
            ? <><span className="text-muted"> · highest within {fmtDist(REACH)}: </span><span className="text-accent-300">{fmtAlt(ground.high.alt)}</span>, {fmtDist(ground.high.dist)} {compass(ground.high.brg)}</>
            : <span className="text-muted"> · nothing higher within {fmtDist(REACH)}</span>}
        </div>
      )}
      {readout && <div aria-hidden className="pointer-events-none absolute left-[calc(var(--map-l,0px)+0.75rem)] top-16 max-w-[60%] truncate rounded-md bg-void/80 px-2 py-0.5 font-mono text-[11px] text-fg/85 max-sm:top-14">{readout}</div>}
    </div>
  );
});
