// Surface view of a planet or moon: orthographic globe (drag turns it, wheel / pinch zoom), the places that turn
// with the body at their latitude / longitude in the body's frame (z = spin axis), labels decluttered.
import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState, type ReactNode } from "react";
import type { Loc } from "./data.ts";
import { declutter, fmtLatLon, ortho, orthoInverse, type LabelBox } from "./geo.ts";
import { globeStart, PRIO, type Site } from "./scene.ts";
import { LAYER_OF, LAYERS } from "./state.ts";
import { cssColor } from "./colors.ts";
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
  className?: string;
}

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

  const invalidate = useCallback(() => {
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() => draw());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const R = () => Math.min(size.current.w, size.current.h) * view.current.zoom;

  const draw = () => {
    const canvas = canvasRef.current, ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const { w, h } = size.current, dpr = window.devicePixelRatio || 1;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const { sites, sel, heat, heatColor, me } = P.current;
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
    for (let lat = -60; lat <= 60; lat += 30) line(Array.from({ length: 121 }, (_, i) => ortho(lat, -180 + i * 3, v.lat0, v.lon0)), lat === 0 ? 0.3 : 0.12);
    for (let lon = -180; lon < 180; lon += 30) line(Array.from({ length: 61 }, (_, i) => ortho(-90 + i * 3, lon, v.lat0, v.lon0)), lon === 0 ? 0.3 : 0.12);

    // sites
    const out: Drawn[] = [];
    const dimmed = !!heat && heat.size > 0;
    for (const s of sites) {
      if (s.orbit) continue;
      const p = ortho(s.ll.lat, s.ll.lon, v.lat0, v.lon0);
      if (!p.front) continue;
      const x = cx + p.x * rad, y = cy - p.y * rad;
      const l = s.l, hot = heat?.get(l.id);
      const r = l.k === "lz" ? 4.5 : 3;
      ctx.save();
      ctx.globalAlpha = dimmed && hot === undefined && l.id !== sel ? 0.3 : 1;
      ctx.beginPath();
      if (l.k === "lz" || l.k === "station") ctx.rect(x - r, y - r, r * 2, r * 2); else ctx.arc(x, y, r, 0, Math.PI * 2);
      const col = layerColor.get(LAYER_OF[l.k]) ?? fg;
      if (l.h) { ctx.strokeStyle = col; ctx.lineWidth = 1.25; ctx.stroke(); } else { ctx.fillStyle = col; ctx.fill(); }
      if (hot !== undefined) { ctx.globalAlpha = 1; ctx.strokeStyle = cssColor(heatColor); ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(x, y, r + 5, 0, Math.PI * 2); ctx.stroke(); }
      ctx.restore();
      out.push({ id: l.id, x, y, prio: PRIO[l.k] });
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
    const keep = declutter(boxes, w, h);
    ctx.textBaseline = "middle";
    for (const b0 of boxes) {
      const kx = keep.get(b0.id);
      if (kx === undefined) continue;
      const b = { ...b0, x: kx };
      const l = byId.get(b.id)!;
      ctx.save();
      ctx.globalAlpha = dimmed && !heat!.has(l.id) && l.id !== sel ? 0.4 : 1;
      ctx.lineWidth = 3; ctx.strokeStyle = cssColor("--color-void"); ctx.lineJoin = "round";
      ctx.strokeText(l.n, b.x, b.y + 8);
      ctx.fillStyle = l.id === sel ? accent : layerColor.get(LAYER_OF[l.k]) ?? fg;
      ctx.fillText(l.n, b.x, b.y + 8);
      ctx.restore();
    }
    drawn.current = out;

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
    view.current = { ...view.current, lat0: Math.max(-89, Math.min(89, s.ll.lat)), lon0: s.ll.lon, zoom: Math.max(view.current.zoom, 0.9) };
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
    zoom: (f: number) => { view.current = { ...view.current, zoom: Math.min(40, Math.max(0.2, view.current.zoom * f)) }; invalidate(); },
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
    return () => { ro.disconnect(); cancelAnimationFrame(frame.current); };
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
    invalidate();
  };

  return (
    <div className={`relative min-h-0 overflow-hidden rounded-lg border border-line bg-void ${props.className ?? ""}`}>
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
          setReadout(ll ? `${name ? `${name} · ` : ""}${fmtLatLon(ll.lat, ll.lon)}` : "");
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
      {readout && <div aria-hidden className="pointer-events-none absolute top-2 left-2 max-w-[70%] truncate rounded bg-void/80 px-2 py-0.5 font-mono text-[11px] text-fg/85">{readout}</div>}
    </div>
  );
});
