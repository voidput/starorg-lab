// Damage over time chart for the Time to kill page: what is left of the target's shield, armour and hull, per build.
// One chart: all three are a share of their own pool (0 to 100 %), so they share one axis. Colour says which pool
// (shield, armour, hull: three colours checked against each other for colour-blind readers); the line pattern and the
// letter at the line's end say which build. Plain SVG, no library. A crosshair reads every build at the pointer's
// time. Series names are set with textContent (they come from saved builds and shared links).
import type { Trace } from "./ttkmodel.ts";

export interface ChartSeries { name: string; label: string; color: string; trace: Trace; max: { shield: number; armor: number; hull: number } }
const POOLS = [["shield", "Shield", "#3987e5"], ["armor", "Armour", "#c98500"], ["hull", "Hull", "#d55181"]] as const;
/** line pattern per build (A solid): the second key next to colour */
const DASH = ["", "7 4", "2 4", "10 4 2 4", "1 3", "14 4", "5 3 1 3", "3 6"];
const NS = "http://www.w3.org/2000/svg";
const el = <K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number> = {}, text?: string) => {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  if (text != null) e.textContent = text;
  return e;
};
const fmtT = (t: number) => (t < 10 ? `${t.toFixed(1)} s` : `${Math.round(t)} s`);
const niceStep = (span: number, ticks: number) => {
  const raw = span / ticks, p = 10 ** Math.floor(Math.log10(raw)), f = raw / p;
  return (f < 1.5 ? 1 : f < 3.5 ? 2 : f < 7.5 ? 5 : 10) * p;
};
/** Value of a trace at time t: the last sample at or before it. */
function at(tr: Trace, key: "shield" | "armor" | "hull", t: number): number {
  let lo = 0, hi = tr.t.length - 1;
  while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (tr.t[mid] <= t) lo = mid; else hi = mid - 1; }
  return tr[key][lo];
}

/** Draw into `host` (emptied first). `wantHull` false leaves the hull chart out (no hull HP for the target). */
export function drawDamageChart(host: HTMLElement, series: ChartSeries[], wantHull: boolean, opts: { height?: number; minWidth?: number } = {}): void {
  host.textContent = "";
  const live = series.filter((s) => s.trace.t.length > 1);
  if (!live.length) { const p = document.createElement("p"); p.className = "note"; p.textContent = "Add a gun to a build to see its damage over time."; host.append(p); return; }
  const pools = POOLS.filter(([k]) => k !== "hull" || wantHull).filter(([k]) => live.some((s) => s.max[k] > 0));
  const tMax = Math.max(...live.map((s) => s.trace.t[s.trace.t.length - 1]), 0.5);
  const many = live.length > 1;
  const W = Math.max(opts.minWidth ?? 520, host.clientWidth || 900), padL = 46, padR = many ? 44 : 64, padT = 14, ph = opts.height ?? 280, padB = 30;
  const H = padT + ph + padB, pw = W - padL - padR;
  const x = (t: number) => padL + (t / tMax) * pw;
  const y = (frac: number) => padT + ph - Math.max(0, Math.min(1, frac)) * ph;
  const svg = el("svg", { viewBox: `0 0 ${W} ${H}`, width: "100%", height: H, role: "img", "aria-label": "Shield, armour and hull left over time, one line each per build" });
  const step = niceStep(tMax, Math.max(3, Math.floor(pw / 110)));
  for (const f of [0, 0.25, 0.5, 0.75, 1]) {
    svg.append(el("line", { x1: padL, x2: padL + pw, y1: y(f), y2: y(f), stroke: "currentColor", "stroke-opacity": 0.09, "stroke-width": 1 }));
    svg.append(el("text", { x: padL - 6, y: y(f) + 4, "text-anchor": "end" }, `${f * 100}%`));
  }
  for (let t = 0; t <= tMax + 1e-9; t += step) {
    svg.append(el("line", { x1: x(t), x2: x(t), y1: padT, y2: padT + ph, stroke: "currentColor", "stroke-opacity": 0.05, "stroke-width": 1 }));
    svg.append(el("text", { x: x(t), y: padT + ph + 16, "text-anchor": "middle" }, fmtT(t)));
  }
  const ends: { yy: number; text: string; color: string }[] = [];
  live.forEach((s, si) => {
    for (const [key, title, color] of pools) {
      const max = s.max[key];
      if (!(max > 0)) continue;
      let d = "";
      for (let i = 0; i < s.trace.t.length; i++) d += `${i ? "L" : "M"}${x(s.trace.t[i]).toFixed(1)} ${y(s.trace[key][i] / max).toFixed(1)}`;
      // a build that finished early holds its last value to the end of the axis
      const lastT = s.trace.t[s.trace.t.length - 1], lastY = y(s.trace[key][s.trace.t.length - 1] / max);
      if (lastT < tMax) d += `L${x(tMax).toFixed(1)} ${lastY.toFixed(1)}`;
      svg.append(el("path", { d, fill: "none", stroke: color, "stroke-width": 2, "stroke-linejoin": "round", "stroke-linecap": DASH[si % DASH.length] ? "butt" : "round", ...(DASH[si % DASH.length] ? { "stroke-dasharray": DASH[si % DASH.length] } : {}) }));
      ends.push({ yy: lastY, text: many ? s.label : title.toLowerCase(), color });
    }
  });
  // end labels (pool name for one build, build letter for several), nudged apart so they do not sit on each other
  ends.sort((a, b) => a.yy - b.yy);
  const ys: number[] = [];
  for (const e of ends) ys.push(Math.max(e.yy, (ys[ys.length - 1] ?? -Infinity) + 12));
  for (let i = ys.length - 1, floor = padT + ph; i >= 0; i--) { ys[i] = Math.min(ys[i], floor); floor = ys[i] - 12; }
  // more labels than fit in the height (many builds all ending at 0 %): the legend and the readout carry them
  if (ys.length && ys[0] >= padT - 2) ends.forEach((e, i) => svg.append(el("text", { x: padL + pw + 6, y: ys[i] + 4, style: `fill:${e.color};font-weight:600` }, e.text)));
  // crosshair + readout
  const hair = el("line", { y1: padT, y2: padT + ph, stroke: "currentColor", "stroke-opacity": 0.45, "stroke-width": 1, visibility: "hidden" });
  svg.append(hair);
  const hit = el("rect", { x: padL, y: padT, width: pw, height: ph, fill: "transparent", tabindex: 0, "aria-label": "Move across the chart to read each build at a time" });
  svg.append(hit);
  const wrap = document.createElement("div"); wrap.className = "dmgchart";
  const tip = document.createElement("div"); tip.className = "dmgtip"; tip.hidden = true;
  const legend = document.createElement("div"); legend.className = "key";
  for (const [, title, color] of pools) {
    const item = document.createElement("span"), sw = document.createElement("i");
    sw.style.background = color;
    item.append(sw, document.createTextNode(`${title} left`));
    legend.append(item);
  }
  live.forEach((s, si) => {
    const item = document.createElement("span");
    if (many) {
      const sw = el("svg", { width: 26, height: 8, viewBox: "0 0 26 8", "aria-hidden": "true", style: "vertical-align:middle;margin-right:6px" });
      sw.append(el("line", { x1: 0, x2: 26, y1: 4, y2: 4, stroke: "currentColor", "stroke-width": 2, ...(DASH[si % DASH.length] ? { "stroke-dasharray": DASH[si % DASH.length] } : {}) }));
      item.append(sw);
    }
    item.append(document.createTextNode(`${s.label} · ${s.name}`));
    legend.append(item);
  });
  const show = (t: number, px: number) => {
    hair.setAttribute("x1", String(x(t))); hair.setAttribute("x2", String(x(t))); hair.setAttribute("visibility", "visible");
    tip.textContent = "";
    const head = document.createElement("div"); head.className = "th"; head.textContent = `at ${fmtT(t)}`; tip.append(head);
    for (const s of live) {
      const row = document.createElement("div"), name = document.createElement("span");
      name.textContent = `${s.label}  `;
      row.append(name);
      pools.forEach(([k, title, color], i) => {
        const key = document.createElement("i"), val = document.createElement("b");
        key.style.background = color;
        val.textContent = `${title.toLowerCase()} ${s.max[k] > 0 ? Math.round((at(s.trace, k, t) / s.max[k]) * 100) : 0}%`;
        if (i) row.append(document.createTextNode("  "));
        row.append(key, val);
      });
      tip.append(row);
    }
    tip.hidden = false;
    const w = wrap.clientWidth, tw = tip.offsetWidth;
    tip.style.left = `${Math.max(0, Math.min(w - tw, px + 14 > w - tw ? px - tw - 14 : px + 14))}px`;
  };
  const fromEvent = (e: PointerEvent) => {
    const r = svg.getBoundingClientRect(), sx = ((e.clientX - r.left) / r.width) * W;
    show(Math.max(0, Math.min(tMax, ((sx - padL) / pw) * tMax)), e.clientX - r.left);
  };
  hit.addEventListener("pointermove", fromEvent);
  hit.addEventListener("pointerdown", fromEvent);
  hit.addEventListener("pointerleave", () => { hair.setAttribute("visibility", "hidden"); tip.hidden = true; });
  let kt = 0;
  hit.addEventListener("keydown", (e) => {
    const k = (e as KeyboardEvent).key;
    if (k !== "ArrowLeft" && k !== "ArrowRight") return;
    e.preventDefault();
    kt = Math.max(0, Math.min(tMax, kt + (k === "ArrowRight" ? 1 : -1) * (tMax / 40)));
    show(kt, (x(kt) / W) * svg.getBoundingClientRect().width);
  });
  hit.addEventListener("blur", () => { hair.setAttribute("visibility", "hidden"); tip.hidden = true; });
  wrap.append(svg, tip);
  host.append(legend, wrap);
}
