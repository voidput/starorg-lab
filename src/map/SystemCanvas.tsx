// System map: canvas 2D, orthographic camera (pan, zoom, optional tilt), planets / moons as discs, every other
// place as a dot in its layer colour, zones as radii, labels decluttered by priority. Touch: drag pans, pinch zooms.
// Keyboard (canvas focused): arrows pan, + / - zoom, 0 fits, Enter on the hovered place selects, Escape clears.
import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState, type ReactNode } from "react";
import type { Index, Loc, SystemId, Vec3 } from "./data.ts";
import { bodyOf } from "./data.ts";
import { declutter, fit, fmtDist, markers, project, unprojectDelta, zoomAt, type Camera, type LabelBox } from "./geo.ts";
import { PRIO } from "./scene.ts";
import { LAYER_OF, LAYERS, ZONES, type ZoneId } from "./state.ts";
import { cssColor } from "./colors.ts";
import { tipStyle } from "./HoverCard.tsx";

export interface CanvasHandle { fit(): void; zoom(factor: number): void; flyTo(id: string): void; /** camera to the player's position */ showMe(): void }

interface Props {
  ix: Index;
  sys: SystemId;
  scene: { l: Loc; p: Vec3 }[];
  zones: Set<ZoneId>;
  tilt: boolean;
  om: boolean;
  sel: string;
  /** highlighted places, 0..1 strength (ore finder, trade) */
  heat: Map<string, number> | null;
  /** CSS colour variable of the highlight rings */
  heatColor: string;
  /** the player's position in this system (shared position): point, label, half-width of the view to show around it */
  me?: { p: Vec3; label: string; half: number };
  onPick(id: string): void;
  onDrill(id: string): void;
  /** hover card for a place (mouse only) */
  tip?(id: string): ReactNode;
  className?: string;
}

const TILT = 0.95, TILT_YAW = 0.35;
const EASE_MS = 420;

interface Drawn { id: string; x: number; y: number; r: number; prio: number; body: boolean }

/** last camera per system, kept across remounts (surface view and back) */
const camMemory = new Map<SystemId, Camera>();

export const SystemCanvas = forwardRef<CanvasHandle, Props>(function SystemCanvas(props, ref) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const cam = useRef<Camera>({ c: [0, 0, 0], ppm: 1e-9, yaw: 0, pitch: 0 });
  const camBySys = useRef(camMemory);
  const pendingFly = useRef("");
  const size = useRef({ w: 1, h: 1 });
  const frame = useRef(0);
  const anim = useRef(0);
  const drawn = useRef<Drawn[]>([]);
  const hover = useRef("");
  const [readout, setReadout] = useState("");
  const [tipAt, setTipAt] = useState<{ id: string; x: number; y: number } | null>(null);
  /** the camera is about to move: the card would point at the wrong spot */
  const dropHover = () => { hover.current = ""; setTipAt(null); };
  const [scaleBar, setScaleBar] = useState({ px: 0, label: "" });
  const P = useRef(props);
  P.current = props;
  const textW = useRef(new Map<string, number>());

  const invalidate = useCallback(() => {
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() => draw());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const draw = () => {
    const canvas = canvasRef.current, ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const { w, h } = size.current, dpr = window.devicePixelRatio || 1;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const { ix, scene, zones, sel, heat, heatColor, om, me } = P.current;
    const c = cam.current;
    const pr = (p: Vec3) => project(c, w, h, p);
    const fg = cssColor("--color-fg"), muted = cssColor("--color-muted"), accent = cssColor("--color-accent-300");
    const layerColor = new Map(LAYERS.map((l) => [l.id, cssColor(l.color)]));
    const colorOf = (l: Loc) => layerColor.get(LAYER_OF[l.k]) ?? fg;
    const on = (x: number, y: number, pad = 30) => x > -pad && y > -pad && x < w + pad && y < h + pad;

    const ring = (center: Vec3, r: number, style: string, alpha: number, width = 1, dash: number[] = []) => {
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = style;
      ctx.lineWidth = width;
      ctx.setLineDash(dash);
      ctx.beginPath();
      for (let i = 0; i <= 120; i++) {
        const a = (i / 120) * Math.PI * 2;
        const [x, y] = pr([center[0] + Math.cos(a) * r, center[1] + Math.sin(a) * r, center[2]]);
        if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y);
      }
      ctx.stroke();
      ctx.restore();
    };
    const byId = ix.byId;
    const star = scene.find((s) => s.l.k === "star");
    const origin: Vec3 = star?.p ?? [0, 0, 0];

    // belts (ring read off a mission marker) and orbits
    for (const { l } of scene) if (l.k === "belt" && l.ring) {
      const wpx = Math.max(2, Math.min(40, l.ring * 0.03 * c.ppm));
      ring(origin, l.ring, colorOf(l), 0.13, wpx);
      ring(origin, l.ring, colorOf(l), 0.35, 1, [4, 6]);
    }
    for (const { l, p } of scene) {
      if (l.k === "planet") ring(origin, Math.hypot(p[0] - origin[0], p[1] - origin[1]), fg, 0.1);
      else if (l.k === "moon" && l.p) {
        const pp = ix.world.get(l.p);
        if (!pp) continue;
        const d = Math.hypot(p[0] - pp[0], p[1] - pp[1]);
        if (d * c.ppm > 10) ring(pp, d, fg, 0.09);
      }
    }

    // zones: radii drawn as circles (a sphere seen from any side)
    for (const z of ZONES) {
      if (!zones.has(z.id)) continue;
      const col = cssColor(z.color);
      for (const { l, p } of scene) {
        const r = l[z.id];
        if (!r) continue;
        const rp = r * c.ppm;
        if (rp < 2) continue;
        const [x, y] = pr(p);
        if (!on(x, y, rp)) continue;
        ctx.save();
        ctx.beginPath();
        ctx.arc(x, y, Math.min(rp, 1e5), 0, Math.PI * 2);
        // adoption is a line to cross, not an area: no wash (a planet's ring would tint the whole view from inside)
        if (z.id !== "ad") {
          ctx.globalAlpha = z.id === "mon" ? 0.04 : 0.1;
          ctx.fillStyle = col;
          ctx.fill();
        }
        ctx.globalAlpha = 0.55;
        ctx.strokeStyle = col;
        ctx.setLineDash(z.id === "mon" ? [5, 5] : z.id === "ad" ? [10, 4, 2, 4] : []);
        ctx.stroke();
        ctx.restore();
      }
    }

    // bodies (discs) first, so dots can be tested against them
    const discs: { id: string; x: number; y: number; r: number; depth: number }[] = [];
    const out: Drawn[] = [];
    for (const { l, p } of scene) {
      if (l.k !== "star" && l.k !== "planet" && l.k !== "moon") continue;
      const [x, y, depth] = pr(p);
      const R = l.body?.radius ?? l.r;
      const rp = Math.max(l.k === "star" ? 7 : l.k === "planet" ? 4.5 : 3, Math.min(R * c.ppm, 1e5));
      if (!on(x, y, rp + 30)) continue;
      discs.push({ id: l.id, x, y, r: rp, depth });
      ctx.save();
      if (l.k === "star") {
        const g = ctx.createRadialGradient(x, y, 0, x, y, rp * 3);
        g.addColorStop(0, cssColor("--color-chart-2"));
        g.addColorStop(0.35, cssColor("--color-chart-6"));
        g.addColorStop(1, "transparent");
        ctx.fillStyle = g;
        ctx.globalAlpha = 0.9;
        ctx.beginPath(); ctx.arc(x, y, rp * 3, 0, Math.PI * 2); ctx.fill();
      } else {
        const g = ctx.createRadialGradient(x - rp * 0.35, y - rp * 0.35, rp * 0.1, x, y, rp);
        g.addColorStop(0, cssColor("--color-muted"));
        g.addColorStop(1, cssColor("--color-elevated"));
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(x, y, rp, 0, Math.PI * 2); ctx.fill();
        ctx.globalAlpha = 0.5; ctx.strokeStyle = fg; ctx.lineWidth = 1; ctx.stroke();
      }
      ctx.restore();
      out.push({ id: l.id, x, y, r: rp, prio: PRIO[l.k], body: true });
    }
    const discOf = new Map(discs.map((d) => [d.id, d]));

    // everything else: dots
    const dimmed = !!heat && heat.size > 0;
    for (const { l, p } of scene) {
      if (l.k === "star" || l.k === "planet" || l.k === "moon" || l.k === "belt") continue;
      const [x, y, depth] = pr(p);
      if (!on(x, y)) continue;
      const hot = heat?.get(l.id);
      const keep = l.id === sel || hot !== undefined;
      const b = bodyOf(ix, l.id), d = b ? discOf.get(b.id) : undefined;
      if (d && !keep) {
        const dist = Math.hypot(x - d.x, y - d.y);
        if (dist < d.r + 4 && d.r < 8) continue; // collapsed into a small body at this zoom
        if (dist < d.r && depth < d.depth) continue; // behind the body
      }
      const r = l.k === "lz" || l.k === "gateway" ? 3.5 : l.k === "station" ? 3 : 2.25;
      ctx.save();
      ctx.globalAlpha = dimmed && hot === undefined && l.id !== sel ? 0.3 : 1;
      ctx.beginPath();
      if (l.k === "station" || l.k === "gateway" || l.k === "lz") ctx.rect(x - r, y - r, r * 2, r * 2);
      else ctx.arc(x, y, r, 0, Math.PI * 2);
      if (l.h) { ctx.strokeStyle = colorOf(l); ctx.lineWidth = 1.25; ctx.stroke(); }
      else { ctx.fillStyle = colorOf(l); ctx.fill(); }
      ctx.restore();
      out.push({ id: l.id, x, y, r: Math.max(r, 3), prio: PRIO[l.k], body: false });
    }
    // belts without a ring: label at nothing; with a ring: label + pick point on the ring's top
    for (const { l } of scene) if (l.k === "belt" && l.ring) {
      const [x, y] = pr([origin[0], origin[1] + l.ring, origin[2]]);
      if (on(x, y)) out.push({ id: l.id, x, y, r: 3, prio: PRIO.belt, body: false });
    }

    // orbital markers (derived)
    const omLabels: LabelBox[] = [];
    if (om) {
      for (const d of discs) {
        const l = byId.get(d.id);
        if (!l || l.k === "star" || !l.ob) continue;
        const p = ix.world.get(l.id)!;
        for (const m of markers(p, l.ob, l.k === "moon")) {
          const [x, y] = pr(m.p);
          if (Math.hypot(x - d.x, y - d.y) < 26 || !on(x, y)) continue;
          ctx.save();
          ctx.globalAlpha = 0.85;
          ctx.strokeStyle = muted;
          ctx.beginPath(); ctx.moveTo(x, y - 4); ctx.lineTo(x + 4, y); ctx.lineTo(x, y + 4); ctx.lineTo(x - 4, y); ctx.closePath(); ctx.stroke();
          ctx.restore();
          omLabels.push({ id: `${l.id}#${m.name}`, x: x + 6, y: y - 7, w: 34, h: 14, prio: 12 });
        }
      }
    }

    // highlight rings
    if (heat) for (const o of out) {
      const v = heat.get(o.id);
      if (v === undefined) continue;
      ctx.save();
      ctx.strokeStyle = cssColor(heatColor);
      ctx.globalAlpha = 0.35 + 0.65 * v;
      ctx.lineWidth = 1.5 + 1.5 * v;
      ctx.beginPath(); ctx.arc(o.x, o.y, o.r + 4 + 5 * v, 0, Math.PI * 2); ctx.stroke();
      ctx.restore();
    }
    // selection reticle
    const so = out.find((o) => o.id === sel);
    if (so) {
      const s = so.r + 7;
      ctx.save();
      ctx.strokeStyle = accent; ctx.lineWidth = 2;
      for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        ctx.beginPath();
        ctx.moveTo(so.x + sx * s, so.y + sy * (s - 5)); ctx.lineTo(so.x + sx * s, so.y + sy * s); ctx.lineTo(so.x + sx * (s - 5), so.y + sy * s);
        ctx.stroke();
      }
      ctx.restore();
    }

    // labels
    ctx.font = "12px Inter, system-ui, sans-serif";
    const tw = (s: string) => { let v = textW.current.get(s); if (v === undefined) { v = ctx.measureText(s).width; textW.current.set(s, v); } return v; };
    const boxes: LabelBox[] = [];
    for (const o of out) {
      const l = byId.get(o.id)!;
      const name = l.n;
      const prio = o.id === sel ? -2 : heat?.has(o.id) ? o.prio - 0.5 : o.prio;
      const bw = tw(name) + 2;
      // a moon sitting on its planet at this zoom: the planet's name speaks for the group
      if (l.k === "moon" && l.p && o.id !== sel && !heat?.has(o.id)) {
        const pd = discOf.get(l.p);
        if (pd && Math.hypot(pd.x - o.x, pd.y - o.y) < 14) continue;
      }
      boxes.push({ id: o.id, x: o.x + o.r + 4, alt: [o.x - o.r - 4 - bw], y: o.y - 8, w: bw, h: 16, prio });
    }
    const keep = declutter([...boxes, ...omLabels], w, h);
    ctx.textBaseline = "middle";
    for (const b0 of [...boxes, ...omLabels]) {
      const kx = keep.get(b0.id);
      if (kx === undefined) continue;
      const b = { ...b0, x: kx };
      const om = b.id.includes("#");
      const l = om ? undefined : byId.get(b.id);
      const text = om ? b.id.split("#")[1] : l!.n;
      ctx.save();
      ctx.globalAlpha = dimmed && l && !heat!.has(l.id) && l.id !== sel ? 0.4 : 1;
      ctx.lineWidth = 3; ctx.strokeStyle = cssColor("--color-void"); ctx.lineJoin = "round";
      ctx.strokeText(text, b.x, b.y + 8);
      ctx.fillStyle = om ? muted : l!.id === sel ? accent : fg;
      // the marker carries the layer colour; names stay light, bodies brightest
      if (!om && l!.id !== sel && !(l!.k === "star" || l!.k === "planet" || l!.k === "moon")) ctx.globalAlpha *= 0.78;
      ctx.fillText(text, b.x, b.y + 8);
      ctx.restore();
    }
    drawn.current = out;

    // the player: own shape (a pin in a ring) and colour, not a layer kind; drawn over everything, never picked
    if (me) {
      const [x, y] = pr(me.p);
      if (on(x, y, 20)) {
        const col = cssColor("--color-chart-5");
        ctx.save();
        ctx.lineWidth = 2; ctx.strokeStyle = fg; ctx.globalAlpha = 0.9;
        ctx.beginPath(); ctx.arc(x, y, 9, 0, Math.PI * 2); ctx.stroke();
        ctx.globalAlpha = 1; ctx.fillStyle = col;
        ctx.beginPath(); ctx.moveTo(x, y - 6); ctx.lineTo(x + 5, y + 4); ctx.lineTo(x - 5, y + 4); ctx.closePath(); ctx.fill();
        ctx.font = "600 12px Inter, system-ui, sans-serif"; ctx.textBaseline = "middle";
        ctx.lineWidth = 3; ctx.strokeStyle = cssColor("--color-void"); ctx.lineJoin = "round";
        ctx.strokeText(me.label, x + 13, y - 10); ctx.fillStyle = fg; ctx.fillText(me.label, x + 13, y - 10);
        ctx.restore();
      }
    }

    // scale bar: a round distance near 110 px
    const m = 110 / c.ppm, pow = 10 ** Math.floor(Math.log10(m)), step = [1, 2, 5, 10].find((s) => s * pow >= m * 0.6) ?? 1;
    const dist = step * pow;
    const px = dist * c.ppm;
    setScaleBar((sb) => (Math.abs(sb.px - px) < 0.5 ? sb : { px, label: fmtDist(dist) }));
  };

  // ---- camera moves ----
  const setCam = (next: Camera) => { cam.current = next; camBySys.current.set(P.current.sys, next); invalidate(); };
  const fitSystem = useCallback(() => {
    const { scene } = P.current;
    const pts = scene.filter(({ l }) => l.k !== "outpost" && l.k !== "poi" && l.k !== "pocket").map(({ l, p }) => ({ p, r: l.k === "star" ? l.r : 0 }));
    for (const { l } of scene) if (l.k === "belt" && l.ring) pts.push({ p: [l.ring, 0, 0], r: 0 }, { p: [-l.ring, 0, 0], r: 0 }, { p: [0, l.ring, 0], r: 0 }, { p: [0, -l.ring, 0], r: 0 });
    const { w, h } = size.current;
    ease(fit(pts, w, h, cam.current, 28));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const ease = (to: Camera) => {
    cancelAnimationFrame(anim.current);
    const from = cam.current;
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reduce || size.current.w <= 1) { setCam(to); return; }
    const t0 = performance.now();
    const step = (t: number) => {
      const k = Math.min(1, (t - t0) / EASE_MS), e = k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2;
      const lp = Math.log(from.ppm) + (Math.log(to.ppm) - Math.log(from.ppm)) * e;
      // centre follows the zoom so the target stays in view: lerp weighted toward the end when zooming in
      const ce = to.ppm > from.ppm ? Math.min(1, e * 1.6) : e;
      setCam({
        c: [from.c[0] + (to.c[0] - from.c[0]) * ce, from.c[1] + (to.c[1] - from.c[1]) * ce, from.c[2] + (to.c[2] - from.c[2]) * ce],
        ppm: Math.exp(lp), yaw: from.yaw + (to.yaw - from.yaw) * e, pitch: from.pitch + (to.pitch - from.pitch) * e,
      });
      if (k < 1) anim.current = requestAnimationFrame(step);
    };
    anim.current = requestAnimationFrame(step);
  };

  const flyTo = useCallback((id: string) => {
    const { ix } = P.current;
    if (size.current.w <= 1) { pendingFly.current = id; return; }
    const l = ix.byId.get(id);
    const p = ix.world.get(id) ?? (l?.k === "belt" && l.ring ? ([0, l.ring, 0] as Vec3) : undefined);
    if (!l || !p) return;
    let half: number;
    if (l.k === "star") { fitSystem(); return; }
    if (l.k === "belt") half = (l.ring ?? 1e10) * 0.15;
    else if (l.k === "planet" || l.k === "moon") {
      const R = l.body?.radius ?? l.r;
      const moons = (ix.kids.get(l.id) ?? []).filter((k) => k.k === "moon").map((k) => { const q = ix.world.get(k.id); return q ? Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]) : 0; });
      half = Math.max(R * 3, (l.ob ?? 0) * 2.2, ...moons.map((d) => d * 1.15));
    } else half = Math.max((l.q ?? 0) * 1.5, l.r * 12, 4e4);
    const { w, h } = size.current;
    ease({ ...cam.current, c: p, ppm: Math.max(1e-12, (Math.min(w, h) / 2 - 30) / half) });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fitSystem]);

  const showMe = useCallback(() => {
    const me = P.current.me;
    if (!me || size.current.w <= 1) return;
    const { w, h } = size.current;
    ease({ ...cam.current, c: me.p, ppm: Math.max(1e-12, (Math.min(w, h) / 2 - 30) / Math.max(2e4, me.half)) });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useImperativeHandle(ref, () => ({
    fit: fitSystem,
    zoom: (f: number) => setCam(zoomAt(cam.current, f, 0, 0)),
    flyTo,
    showMe,
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [fitSystem, flyTo, showMe]);

  // size to the element at device resolution
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ro = new ResizeObserver(() => {
      const r = canvas.getBoundingClientRect();
      const first = size.current.w <= 1;
      size.current = { w: Math.max(1, r.width), h: Math.max(1, r.height) };
      const dpr = window.devicePixelRatio || 1;
      canvas.width = Math.round(r.width * dpr);
      canvas.height = Math.round(r.height * dpr);
      if (first) {
        const want = pendingFly.current || P.current.sel;
        pendingFly.current = "";
        const remembered = camBySys.current.get(P.current.sys);
        if (remembered) { cam.current = remembered; if (want) flyTo(want); else invalidate(); }
        else { fitSystemNow(); if (want) flyTo(want); }
      } else invalidate();
    });
    ro.observe(canvas);
    return () => { ro.disconnect(); cancelAnimationFrame(frame.current); cancelAnimationFrame(anim.current); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const fitSystemNow = () => {
    const { scene } = P.current;
    const pts = scene.filter(({ l }) => l.k !== "outpost" && l.k !== "poi" && l.k !== "pocket").map(({ p }) => ({ p }));
    for (const { l } of scene) if (l.k === "belt" && l.ring) pts.push({ p: [l.ring, 0, 0] }, { p: [-l.ring, 0, 0] }, { p: [0, l.ring, 0] }, { p: [0, -l.ring, 0] });
    setCam(fit(pts, size.current.w, size.current.h, cam.current, 28));
  };

  // system switch: the system's remembered camera, else fit it
  const lastSys = useRef(props.sys);
  useEffect(() => {
    if (lastSys.current === props.sys) return;
    lastSys.current = props.sys;
    const remembered = camBySys.current.get(props.sys);
    if (remembered) setCam(remembered); else if (size.current.w > 1) fitSystemNow();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.sys]);

  // tilt switch
  useEffect(() => {
    const c = cam.current;
    const want = props.tilt ? TILT : 0;
    if (Math.abs(c.pitch - want) < 1e-6 && (props.tilt || c.yaw === 0)) return;
    ease({ ...c, pitch: want, yaw: props.tilt ? (c.yaw || TILT_YAW) : 0 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.tilt]);

  useEffect(invalidate);

  // wheel zoom about the cursor (native listener: React's is passive)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = canvas.getBoundingClientRect();
      cancelAnimationFrame(anim.current);
      dropHover();
      setCam(zoomAt(cam.current, Math.exp(-e.deltaY * 0.0015), e.clientX - r.left - size.current.w / 2, e.clientY - r.top - size.current.h / 2));
    };
    canvas.addEventListener("wheel", onWheel, { passive: false });
    return () => canvas.removeEventListener("wheel", onWheel);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ---- picking ----
  const pick = (x: number, y: number, coarse: boolean): string => {
    const tol = coarse ? 22 : 14;
    let best: Drawn | undefined, bestScore = Infinity;
    for (const o of drawn.current) {
      const d = Math.hypot(o.x - x, o.y - y);
      const score = o.body ? Math.max(0, d - o.r) : d;
      if (score > tol) continue;
      const s = score + o.prio * 0.01 + (o.body && d < o.r ? 4 : 0); // a dot on a disc beats the disc
      if (s < bestScore) { bestScore = s; best = o; }
    }
    return best?.id ?? "";
  };

  const ptrs = useRef(new Map<number, { x: number; y: number }>());
  const drag = useRef<{ moved: boolean; rotate: boolean; pinch?: number; button: number } | null>(null);
  const lastTap = useRef({ t: 0, id: "" });

  const describe = (id: string) => {
    const l = P.current.ix.byId.get(id);
    if (!l) return "";
    const p = P.current.ix.world.get(id);
    return p ? `${l.n} · ${fmtDist(Math.hypot(p[0], p[1], p[2]))} from the star` : l.n;
  };

  return (
    <div className={`relative min-h-0 overflow-hidden bg-void ${props.className ?? ""}`}>
      <canvas
        ref={canvasRef}
        tabIndex={0}
        role="application"
        aria-roledescription="map"
        aria-label={`${props.sys} system map. Arrow keys pan, plus and minus zoom, 0 fits the system, Escape clears the selection. Use the search box to pick a place.`}
        className="block h-full w-full touch-none outline-none focus-visible:ring-2 focus-visible:ring-accent-400"
        style={{ cursor: hover.current ? "pointer" : "grab" }}
        onContextMenu={(e) => e.preventDefault()}
        onKeyDown={(e) => {
          const c = cam.current, step = 60;
          const pan = (dx: number, dy: number) => { const d = unprojectDelta(c, dx, dy); setCam({ ...c, c: [c.c[0] + d[0], c.c[1] + d[1], c.c[2] + d[2]] }); };
          if (e.key === "ArrowLeft") pan(-step, 0);
          else if (e.key === "ArrowRight") pan(step, 0);
          else if (e.key === "ArrowUp") pan(0, -step);
          else if (e.key === "ArrowDown") pan(0, step);
          else if (e.key === "+" || e.key === "=") setCam(zoomAt(c, 1.5, 0, 0));
          else if (e.key === "-" || e.key === "_") setCam(zoomAt(c, 1 / 1.5, 0, 0));
          else if (e.key === "0") fitSystem();
          else if (e.key === "Escape") P.current.onPick("");
          else if (e.key === "Enter" && hover.current) P.current.onPick(hover.current);
          else return;
          e.preventDefault();
        }}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          ptrs.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
          cancelAnimationFrame(anim.current);
          dropHover();
          if (ptrs.current.size === 2) {
            const [a, b] = [...ptrs.current.values()];
            drag.current = { moved: true, rotate: false, pinch: Math.hypot(a.x - b.x, a.y - b.y), button: 0 };
          } else drag.current = { moved: false, rotate: e.button === 2 || e.shiftKey, button: e.button };
        }}
        onPointerMove={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          const prev = ptrs.current.get(e.pointerId);
          const d = drag.current;
          if (prev && d) {
            const dx = e.clientX - prev.x, dy = e.clientY - prev.y;
            ptrs.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
            if (d.pinch !== undefined && ptrs.current.size >= 2) {
              const [a, b] = [...ptrs.current.values()];
              const dist = Math.hypot(a.x - b.x, a.y - b.y);
              const mx = (a.x + b.x) / 2 - rect.left - size.current.w / 2, my = (a.y + b.y) / 2 - rect.top - size.current.h / 2;
              let c = zoomAt(cam.current, dist / Math.max(1, d.pinch), mx, my);
              const pan = unprojectDelta(c, dx / 2, dy / 2);
              c = { ...c, c: [c.c[0] - pan[0], c.c[1] - pan[1], c.c[2] - pan[2]] };
              d.pinch = dist;
              setCam(c);
              return;
            }
            if (Math.abs(dx) + Math.abs(dy) > 0 && (d.moved || Math.hypot(dx, dy) > 3)) d.moved = true;
            if (!d.moved) return;
            const c = cam.current;
            if (d.rotate) setCam({ ...c, yaw: c.yaw + dx * 0.006, pitch: Math.min(Math.PI / 2, Math.max(0, c.pitch - dy * 0.006)) });
            else { const w = unprojectDelta(c, dx, dy); setCam({ ...c, c: [c.c[0] - w[0], c.c[1] - w[1], c.c[2] - w[2]] }); }
            return;
          }
          const id = pick(e.clientX - rect.left, e.clientY - rect.top, e.pointerType !== "mouse");
          if (id !== hover.current) {
            hover.current = id; setReadout(describe(id)); e.currentTarget.style.cursor = id ? "pointer" : "grab";
            const o = id && e.pointerType === "mouse" ? drawn.current.find((d) => d.id === id) : undefined;
            setTipAt(o ? { id, x: o.x + (o.body ? Math.min(o.r, 40) * 0.7 : 0), y: o.y + (o.body ? Math.min(o.r, 40) * 0.7 : 0) } : null);
          }
        }}
        onPointerUp={(e) => {
          const d = drag.current;
          ptrs.current.delete(e.pointerId);
          if (ptrs.current.size === 0) drag.current = null;
          else if (d?.pinch !== undefined) { drag.current = { moved: true, rotate: false, button: 0 }; return; }
          if (!d || d.moved || d.button !== 0) return;
          const rect = e.currentTarget.getBoundingClientRect();
          const id = pick(e.clientX - rect.left, e.clientY - rect.top, e.pointerType !== "mouse");
          if (!id) return;
          const now = performance.now();
          const l = P.current.ix.byId.get(id);
          if (lastTap.current.id === id && now - lastTap.current.t < 350 && (l?.k === "planet" || l?.k === "moon")) P.current.onDrill(id);
          else P.current.onPick(id);
          lastTap.current = { t: now, id };
        }}
        onPointerCancel={(e) => { ptrs.current.delete(e.pointerId); if (!ptrs.current.size) drag.current = null; }}
        onPointerLeave={(e) => { if (e.pointerType === "mouse" && hover.current) { dropHover(); setReadout(""); } }}
      />
      <div aria-hidden className="pointer-events-none absolute left-[calc(var(--map-l,0px)+0.75rem)] bottom-3 flex flex-col gap-1 font-mono text-[11px] text-muted">
        {scaleBar.px > 0 && (
          <div className="flex items-center gap-1.5">
            <span className="inline-block h-1.5 border-x border-b border-muted" style={{ width: scaleBar.px }} />
            <span>{scaleBar.label}</span>
          </div>
        )}
      </div>
      {tipAt && props.tip && <div aria-hidden className="pointer-events-none absolute z-10" style={tipStyle(tipAt.x, tipAt.y, size.current.w, size.current.h)}>{props.tip(tipAt.id)}</div>}
      {readout && <div aria-hidden className="pointer-events-none absolute left-[calc(var(--map-l,0px)+0.75rem)] top-16 max-w-[60%] truncate rounded-md bg-void/80 px-2 py-0.5 font-mono text-[11px] text-fg/85 max-sm:top-14">{readout}</div>}
    </div>
  );
});
