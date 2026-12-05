// Page state: slider values + their baselines, selection rules, URL params. Channels: ../shared/channels.ts.
import { useEffect, useReducer } from "react";
import { baseEM, baseIR, fitMissiles, k, launchFor, ownMissiles, shipCM, type Index, type Mode } from "./lib.ts";

// ---------- sliders ----------
export type SliderKey = "n" | "vol" | "vgap" | "range" | "clos" | "obs" | "irA" | "emA" | "csM" | "az" | "el" | "spd" | "fl" | "flB" | "ns" | "nsB" | "acc" | "goal" | "lq";
export interface SliderDef { label: string; min: number; max: number; step: number; init: number; fmt: (v: number) => string; help?: string; resetHint?: string }

export const SLIDERS: Record<SliderKey, SliderDef> = {
  n: { label: "Total", min: 1, max: 40, step: 1, init: 1, fmt: (v) => `${v}`, help: "Missiles fired in total, over one or more salvos (capped at what the attacker carries / its racks hold)", resetHint: "attacker loadout" },
  vol: { label: "Salvo", min: 1, max: 4, step: 1, init: 1, fmt: (v) => `${v}`, help: "Missiles armed and fired at once: 1 up to the ship's missile controller maxArmedMissiles", resetHint: "controller max / carried" },
  vgap: { label: "Salvo gap", min: 0, max: 20, step: 0.5, init: 4, fmt: (v) => `${v} s`, help: "Seconds between salvos. Min = the controller's launchCooldownTime. One flare release covers every missile in flight", resetHint: "controller cooldown" },
  range: { label: "Launch range", min: 500, max: 40000, step: 50, init: 6000, fmt: (v) => `${k(v)} m`, help: "Limited to the missile's lockRangeMin..lockRangeMax" },
  clos: { label: "Closure", min: -300, max: 300, step: 10, init: 0, fmt: (v) => `${v} m/s`, help: "Your speed toward the missile (+) or away (−)" },
  obs: { label: "Off-boresight", min: 0, max: 90, step: 1, init: 0, fmt: (v) => `${v}°`, help: "Angle between the attacker's nose and you at launch. Outside the missile's lockingAngle (read as half-angle) = no lock" },
  irA: { label: "IR", min: 0, max: 100000, step: 100, init: 0, fmt: k, help: "IR (heat). Baseline = default coolers etc. in this master mode × armor multiplier", resetHint: "default loadout" },
  emA: { label: "EM", min: 0, max: 200000, step: 100, init: 0, fmt: k, help: "EM (power use). Baseline = default power plants, shields / QD (per master mode), radar… × armor multiplier. Powered components do not go below 70%", resetHint: "default loadout" },
  csM: { label: "CS ×", min: 0.2, max: 3, step: 0.05, init: 1, fmt: (v) => `×${v.toFixed(2)}`, help: "Multiplies the ship's cross-section (e.g. stealth armor < 1, extra cargo / modules > 1)", resetHint: "default" },
  az: { label: "Azimuth", min: 0, max: 180, step: 1, init: 0, fmt: (v) => `${v}°`, help: "Aspect the missile sees: 0 = nose-on, 90 = beam, 180 = tail" },
  el: { label: "Elevation", min: -90, max: 90, step: 1, init: 0, fmt: (v) => `${v}°`, help: "90 = seen from above" },
  spd: { label: "Your speed", min: 0, max: 1200, step: 10, init: 0, fmt: (v) => `${v} m/s`, help: "Flies you out of a noise cloud (it stays where it bursts) and sets your crossing speed for the lock-break check (× sin azimuth)", resetHint: "SCM speed" },
  fl: { label: "Flares", min: 0, max: 200, step: 1, init: 0, fmt: (v) => `${v}`, help: "Decoys on board (stock)", resetHint: "default loadout" },
  flB: { label: "Burst", min: 0, max: 12, step: 1, init: 0, fmt: (v) => (v ? `${v}/press` : "auto"), help: "Flares fired per press (your in-game burst). 0 = use the recommended burst", resetHint: "auto" },
  ns: { label: "Noise #", min: 0, max: 100, step: 1, init: 0, fmt: (v) => `${v}`, help: "Noise shells on board (stock)", resetHint: "default loadout" },
  nsB: { label: "Burst", min: 0, max: 6, step: 1, init: 0, fmt: (v) => (v ? `${v}/press` : "auto"), help: "Noise shells per press. 0 = use the recommended burst", resetHint: "auto" },
  acc: { label: "Pilot accel", min: 0, max: 80, step: 2, init: 0, fmt: (v) => `${v} m/s²`, help: "Extra separation from boosting / braking away from your own decoys (m/s²)" },
  goal: { label: "Goal", min: 50, max: 99, step: 1, init: 90, fmt: (v) => `${v}%`, help: "Chance you want each release to pull the missile" },
  lq: { label: "Lock quality", min: 0, max: 100, step: 5, init: 100, fmt: (v) => `${v}%`, help: "How far the lock has built when you release. The amplifier ramps 1 → lockSignalAmplifier with it (pull test). 100% = full lock, worst case for you" },
};
const KEYS = Object.keys(SLIDERS) as SliderKey[];
/** sliders with a ↺ baseline */
const BASED: SliderKey[] = ["n", "vol", "vgap", "irA", "emA", "csM", "spd", "fl", "ns", "flB", "nsB"];
/** sliders whose min / max come from the data (attacker controller, missile lock range): values are kept inside */
const CLAMPED: SliderKey[] = ["n", "vol", "vgap", "range"];

type Vals = Record<SliderKey, number>;
export interface SliderState { v: Vals; base: Partial<Vals>; max: Partial<Vals>; min: Partial<Vals> }
/** vals = new slider values; base = new reset baselines (defaults to vals for BASED keys) */
export type Rebase = { vals: Partial<Vals>; base?: Partial<Vals>; max?: Partial<Vals>; min?: Partial<Vals> };
type Act = { t: "set"; k: SliderKey; v: number } | { t: "reset"; k: SliderKey } | { t: "setMany"; vals: Partial<Vals> } | ({ t: "rebase" } & Rebase) | { t: "init" };

export const sliderMax = (s: Pick<SliderState, "max">, key: SliderKey) => s.max[key] ?? SLIDERS[key].max;
export const sliderMin = (s: Pick<SliderState, "min">, key: SliderKey) => s.min[key] ?? SLIDERS[key].min;
function clampTo(s: SliderState): SliderState {
  let v = s.v;
  for (const key of CLAMPED) {
    const lo = sliderMin(s, key), hi = Math.max(lo, sliderMax(s, key)), x = Math.min(hi, Math.max(lo, v[key]));
    if (x !== v[key]) v = { ...v, [key]: x };
  }
  return v === s.v ? s : { ...s, v };
}

function reducer(s: SliderState, a: Act): SliderState {
  switch (a.t) {
    case "set": return s.v[a.k] === a.v ? s : clampTo({ ...s, v: { ...s.v, [a.k]: a.v } });
    case "setMany": return clampTo({ ...s, v: { ...s.v, ...a.vals } });
    case "reset": return a.k in s.base ? { ...s, v: { ...s.v, [a.k]: s.base[a.k]! } } : s;
    case "init": return init();
    case "rebase": {
      const base = { ...s.base };
      for (const [key, x] of Object.entries(a.base ?? a.vals) as [SliderKey, number][]) if (BASED.includes(key)) base[key] = x;
      return clampTo({ v: { ...s.v, ...a.vals }, base, max: { ...s.max, ...a.max }, min: { ...s.min, ...a.min } });
    }
  }
}
function init(): SliderState {
  const v = Object.fromEntries(KEYS.map((key) => [key, SLIDERS[key].init])) as Vals;
  return { v, base: Object.fromEntries(BASED.map((key) => [key, SLIDERS[key].init])), max: {}, min: {} };
}
export const useSliders = () => useReducer(reducer, undefined, init);

// ---------- baselines from the data ----------
export interface Sel { ship: string; atk: string; mis: string; dec: string; noi: string }

/** target baselines: default-loadout IR/EM in this master mode, CS ×1, SCM speed, its flares + noise */
export function targetBase(ix: Index, shipId: string, mode: Mode = "scm"): Rebase & { dec: string; noi: string } {
  const s = ix.ship.get(shipId)!;
  const d = shipCM(ix, s, "decoy"), n = shipCM(ix, s, "noise");
  const ir = baseIR(s, mode), em = baseEM(s, mode);
  return {
    vals: { irA: Math.round(ir), emA: Math.round(em), csM: 1, spd: Math.round(s.scm || 0), fl: d?.count ?? 0, ns: n?.count ?? 0 },
    max: {
      irA: Math.max(60000, Math.ceil((ir * 2.5) / 1000) * 1000),
      emA: Math.max(150000, Math.ceil((em * 2.5) / 1000) * 1000),
      fl: Math.max(200, (d?.count ?? 0) * 2), ns: Math.max(100, (n?.count ?? 0) * 2),
    },
    dec: d?.c.id ?? "", noi: n?.c.id ?? "",
  };
}
/** EM / IR baselines in another master mode (the sliders keep their level relative to the baseline) */
export function modeRebase(ix: Index, shipId: string, from: Mode, to: Mode, v: Pick<Vals, "irA" | "emA">): Rebase {
  const s = ix.ship.get(shipId);
  if (!s) return { vals: {} };
  const tb = targetBase(ix, shipId, to);
  // untouched (= the old baseline) lands exactly on the new one; a changed value keeps its level relative to it
  const rel = (x: number, a: number, b: number) => (x === Math.round(a) ? Math.round(b) : a > 0 ? Math.round((x * b) / a) : Math.round(b));
  return {
    vals: { irA: rel(v.irA, baseIR(s, from), baseIR(s, to)), emA: rel(v.emA, baseEM(s, from), baseEM(s, to)) },
    // the reset baseline stays the default loadout in the new mode, not the user's scaled value
    base: { irA: tb.vals.irA!, emA: tb.vals.emA! },
    max: { irA: tb.max!.irA, emA: tb.max!.emA },
  };
}
/** salvo baselines from the attacker: total = carried, volley = min(controller maxArmed, carried), gap = cooldown;
 * launch range limited to the missile's lock window */
export function salvoBase(ix: Index, atkId: string, misId: string): Rebase {
  const m = ix.mis.get(misId);
  const own = ix.ship.get(atkId)?.missiles.find((x) => x.id === misId)?.count
    ?? fitMissiles(ix, atkId).find((x) => x.m.id === misId)?.slots;
  const c = own ?? 1;
  const { ctl } = launchFor(ix, atkId, m ?? { kind: "missile", size: 1 });
  const maxArmed = Math.max(1, ctl.maxArmed);
  const lo = m ? Math.max(0, m.lockRangeMin) : SLIDERS.range.min, hi = m && m.lockRangeMax > lo ? m.lockRangeMax : SLIDERS.range.max;
  return {
    vals: { n: c, vol: Math.min(maxArmed, Math.max(1, c)), vgap: ctl.cooldown },
    max: { n: own !== undefined ? Math.max(1, own) : 40, vol: maxArmed, vgap: Math.max(20, ctl.cooldown * 4), range: hi },
    min: { vgap: ctl.cooldown, range: lo },
  };
}
/** keep the missile if the attacker carries it (or there's no attacker), else its first one */
export function missileFor(ix: Index, atkId: string, mis: string): string {
  const own = ownMissiles(ix, atkId);
  if (own.length && !own.some((x) => x.m.id === mis) && !fitMissiles(ix, atkId).some((x) => x.m.id === mis)) return own[0].m.id;
  return ix.mis.has(mis) ? mis : (own[0]?.m.id ?? ix.D.missiles[0].id);
}

export interface Want { ship?: string | null; atk?: string | null; mis?: string | null; shipName?: string; atkName?: string }
/** resolve a wanted selection in (possibly new-channel) data: by id, else exact display name, else defaults */
export function resolveSel(ix: Index, w: Want, mode: Mode = "scm"): { sel: Sel; rebase: Rebase } {
  const byName = (n?: string) => (n ? ix.D.ships.find((s) => s.name === n)?.id : undefined);
  const ship = (w.ship && ix.ship.has(w.ship) ? w.ship : undefined) ?? byName(w.shipName) ?? byName("RSI Perseus") ?? ix.D.ships[0].id;
  // an attacker that carries no missiles (URL / saved id) = "any attacker"
  const armed = (id?: string) => (id && ix.ship.get(id)?.missiles.length ? id : "");
  const named = byName(w.atkName);
  const atk = w.atk === "" ? "" : w.atk && ix.ship.has(w.atk) ? armed(w.atk) : named ? armed(named) : armed(byName("RSI Polaris"));
  let mis = w.mis && ix.mis.has(w.mis) ? w.mis : "";
  if (!mis) mis = ownMissiles(ix, atk).find((x) => x.m.kind === "torpedo")?.m.id ?? (ix.mis.has("misl_s09_cs_taln_argos") ? "misl_s09_cs_taln_argos" : "");
  mis = missileFor(ix, atk, mis);
  const tb = targetBase(ix, ship, mode), sb = salvoBase(ix, atk, mis);
  return { sel: { ship, atk, mis, dec: tb.dec, noi: tb.noi }, rebase: { vals: { ...tb.vals, ...sb.vals }, max: { ...tb.max, ...sb.max }, min: { ...sb.min } } };
}

// ---------- saving ----------
/** keys whose value differs from its baseline (no baseline = always kept): saved so a re-bake that moves a baseline is not
 * mistaken for a user edit on reload */
export function changedFrom<K extends string>(v: Partial<Record<K, number>>, base: Partial<Record<K, number>>, keys: readonly K[]): Partial<Record<K, number>> {
  const out: Partial<Record<K, number>> = {};
  for (const key of keys) if (v[key] !== undefined && (base[key] === undefined || v[key] !== base[key])) out[key] = v[key];
  return out;
}
/** saved display name usable as a fallback: the URL id is absent or is the saved id (else it names a different ship) */
export const nameFor = (urlId: string | null | undefined, savedId: string | undefined, savedName: string | undefined) =>
  urlId == null || urlId === "" || urlId === savedId ? savedName : undefined;

// ---------- URL ----------
export function readUrl() {
  const q = new URLSearchParams(location.search);
  const ship = q.get("ship"), atk = q.get("attacker"), mis = q.get("missile");
  // a shared selection link without ?channel= predates always-written channels: it meant LIVE
  const channel = q.get("channel") ?? (ship !== null || atk !== null || mis !== null ? "live" : null);
  return { ship, atk, mis, channel };
}
/** mirror the selection into ?ship=&attacker=&missile=&channel= (replaceState, no history spam) */
export function useUrlSync(ship: string, atk: string, mis: string, channel: string) {
  useEffect(() => {
    if (!ship) return;
    const q = new URLSearchParams(location.search);
    q.set("ship", ship);
    q.set("attacker", atk); // "" = "any attacker", kept so a reload doesn't fall back to the default
    if (mis) q.set("missile", mis); else q.delete("missile");
    if (channel) q.set("channel", channel); else q.delete("channel"); // always written, so a LIVE link beats a saved PTU channel
    const next = `${location.pathname}?${q}${location.hash}`;
    if (next !== `${location.pathname}${location.search}${location.hash}`) history.replaceState(null, "", next);
  }, [ship, atk, mis, channel]);
}
