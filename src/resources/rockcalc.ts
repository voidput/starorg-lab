// Rock calculator (the Calculator tab of the Mining and resources page): can a ship's laser setup break a rock, with
// how much power to spare, how the charge window moves, and what the rock yields. The math is the SC-ORG-BOT rock
// calculator's (frontend/src/lib/rockcalc/calculator.ts: calcMulti, calculateFleetOutput, getStationStats,
// evaluateCrackability), ported line for line so both give the same answers (tests/rockcalc.test.ts holds the bot's
// own cases); it reads the heads, modules and gadgets baked from the game files ("gear" in resources(-ptu).json,
// scripts/mining_gear.py) instead of the bot's UEX table. The constants below are not in the game files: each says
// where it comes from, and the page marks every result that uses one an estimate. No DOM: node tests import this.
// Guide: docs/mining-and-resources.md.
import { findMineral, findResource, type Mineral, type Physics, type ResourcesData } from "./data.ts";

// ---------------------------------------------------------------- baked gear

/** a % change: +15 means x1.15 */
interface Mods { res?: number; inst?: number; inert?: number; win?: number; rate?: number; over?: number; shat?: number; clus?: number }
export interface Laser extends Mods {
  k: string; name: string; cls: string; size: number;
  /** beam power range on the stat sheet (min null: the sheet gives one number) */
  min: number | null; max: number;
  ext: number | null; slots: number; optR: number | null; maxR: number | null;
  /** the record's beam power, when it differs from the stat sheet */
  rec?: number;
  /** blueprint parts that scale beam power: [factor at quality 0, at 1000] each */
  craft?: [number, number][];
}
export interface Module extends Mods {
  k: string; name: string; cls: string; active: boolean;
  /** laser power and extraction power changes, % */
  power?: number; ext?: number;
  uses?: number; dur?: number;
}
export interface Gadget extends Mods { k: string; name: string; cls: string }
export interface Ship { k: string; name: string; cls: string; seats: number[]; stock: (string | null)[] }
export interface Gear { lasers: Laser[]; modules: Module[]; gadgets: Gadget[]; ships: Ship[]; notes: string[];
  /** set when the gear was kept from an earlier bake: the build whose stat sheets it was read from */
  sheets?: string }

export function isGear(g: unknown): g is Gear {
  const x = g as Gear | null;
  return !!x && typeof x === "object" && Array.isArray(x.lasers) && Array.isArray(x.modules) && Array.isArray(x.gadgets) && Array.isArray(x.ships);
}
const obj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const str = (v: unknown): v is string => typeof v === "string" && v !== "";
const fin = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
/** the gear as the page reads it: entries missing a field the calculator uses are dropped (a partly broken file
 *  shows what is sound instead of blanking the page); null when nothing usable is left */
export function normalizeGear(g: unknown): Gear | null {
  if (!isGear(g)) return null;
  const lasers = g.lasers.filter((l): l is Laser => obj(l) && str(l.k) && str(l.name) && fin(l.size) && fin(l.max) && (l.min === null || fin(l.min)) && fin(l.slots));
  const modules = g.modules.filter((m): m is Module => obj(m) && str(m.k) && str(m.name));
  const gadgets = g.gadgets.filter((x): x is Gadget => obj(x) && str(x.k) && str(x.name));
  const ships = g.ships.filter((s): s is Ship => obj(s) && str(s.k) && str(s.name) && Array.isArray(s.seats) && s.seats.length > 0 && s.seats.every(fin) && Array.isArray(s.stock));
  const notes = Array.isArray(g.notes) ? g.notes.filter(str) : [];
  return lasers.length && ships.length ? { lasers, modules, gadgets, ships, notes, ...(str(g.sheets) ? { sheets: g.sheets } : {}) } : null;
}
export const gearOf = (d: ResourcesData | null): Gear | null => normalizeGear((d as (ResourcesData & { gear?: unknown }) | null)?.gear);
/** the baker's notes that name a module or head ("Clearcut Module: win record 30, stat sheet none") */
export const notesFor = (g: Gear, name: string): string[] => g.notes.filter((n) => n.startsWith(`${name}:`));

// ---------------------------------------------------------------- constants that are not game data

/** SC-ORG-BOT rock calculator (frontend/src/lib/rockcalc/calculator.ts, snapshot 2026-06-19): community rules */
export const BOT = "SC-ORG-BOT rock calculator, 2026-06";
/** required power = mass / (1 - resistance) / 5 */
export const POWER_DIVISOR = 5;
/** "Difficult" when the setup's top power is under 1.1x or over 2.5x the power needed */
export const TIGHT = 1.1;
export const OVERKILL = 2.5;
/** instability bands: under 101 stable, under 301 unstable, else extreme */
export const STABLE_BELOW = 101;
export const UNSTABLE_BELOW = 301;
/** crafted quality bonus on a seat's power, % (the bot's clamp; the game blueprints scale beam power by 0.8-1.2 per part) */
export const QUALITY_MIN = -40;
export const QUALITY_MAX = 40;
/** a seat holds at most three module picks; the head's slots cap them */
export const MAX_MODULES = 3;

// ---------------------------------------------------------------- the bot's math

/** % changes stacked by multiplying: calcMulti([10, 10]) = 21; rounded to 2 decimals */
export const calcMulti = (mods: number[]): number => {
  let r = 1;
  for (const m of mods) r *= 1 + m / 100;
  return Math.round((r - 1) * 100 * 100) / 100;
};

/** one laser seat as the calculator reads it */
export interface Seat {
  laser: Laser | null;
  modules: Module[];
  /** someone is on this laser */
  on: boolean;
  /** crafted quality bonus, % of power and extraction */
  q: number;
}

export interface FleetOutput {
  maxPower: number;
  minPower: number;
  resistanceMod: number;
  instabilityMod: number;
  optimalWindowMod: number;
  optChargeRateMod: number;
  overchargeRateMod: number;
  shatterMod: number;
  clusterMod: number;
  /** the seats' resistance and instability changes without the gadget (a scan made with the gadget already on) */
  fleetRes: number[];
  fleetInst: number[];
  /** a seat's head gives no minimum power: minPower leaves it out */
  minUnknown: boolean;
}

/** calculateFleetOutput: power summed over the seats on, power modules and quality ADDED to one % per seat, every
 *  head's and module's resistance / instability multiplied fleet-wide, the other changes summed per seat over its
 *  modules, times the head's, then multiplied fleet-wide; each gadget's changes multiplied in. Active modules count
 *  as always on. */
export function fleetOutput(seats: Seat[], gadgets: Gadget[]): FleetOutput {
  let tMax = 0, tMin = 0, minUnknown = false;
  const fleetRes: number[] = [], fleetInst: number[] = [], gadgetRes: number[] = [], gadgetInst: number[] = [];
  const win: number[] = [], chg: number[] = [], over: number[] = [], shat: number[] = [], clust: number[] = [];
  for (const s of seats) {
    const l = s.laser;
    if (!s.on || !l) continue;
    let pMod = s.q || 0;
    let sWin = 0, sChg = 0, sOver = 0, sShat = 0, sClust = 0;
    for (const m of s.modules) {
      pMod += m.power || 0;
      if (m.res) fleetRes.push(m.res);
      if (m.inst) fleetInst.push(m.inst);
      if (m.win) sWin += m.win;
      if (m.rate) sChg += m.rate;
      if (m.over) sOver += m.over;
      if (m.shat) sShat += m.shat;
      if (m.clus) sClust += m.clus;
    }
    tMax += (l.max || 0) * (1 + pMod / 100);
    tMin += (l.min || 0) * (1 + pMod / 100);
    if (l.min === null) minUnknown = true;
    if (l.res) fleetRes.push(l.res);
    if (l.inst) fleetInst.push(l.inst);
    const seat = (a: number | undefined, b: number) => ((1 + (a || 0) / 100) * (1 + b / 100) - 1) * 100;
    for (const [list, v] of [[win, seat(l.win, sWin)], [chg, seat(l.rate, sChg)], [over, seat(l.over, sOver)], [shat, seat(l.shat, sShat)], [clust, seat(l.clus, sClust)]] as const) {
      if (v !== 0) list.push(v);
    }
  }
  for (const g of gadgets) {
    if (g.res) gadgetRes.push(g.res);
    if (g.inst) gadgetInst.push(g.inst);
    if (g.win) win.push(g.win);
    if (g.rate) chg.push(g.rate);
    if (g.over) over.push(g.over);
    if (g.shat) shat.push(g.shat);
    if (g.clus) clust.push(g.clus);
  }
  return {
    maxPower: tMax, minPower: tMin,
    resistanceMod: calcMulti([...fleetRes, ...gadgetRes]), instabilityMod: calcMulti([...fleetInst, ...gadgetInst]),
    optimalWindowMod: calcMulti(win), optChargeRateMod: calcMulti(chg), overchargeRateMod: calcMulti(over),
    shatterMod: calcMulti(shat), clusterMod: calcMulti(clust), fleetRes, fleetInst, minUnknown,
  };
}

/** getStationStats: a seat's extraction power (quality and module extraction changes ADDED), its inert change
 *  (multiplied) and the head's ranges; null without a head */
export function seatStats(s: Seat): { ext: number | null; inert: number; optR: number | null; maxR: number | null } | null {
  const l = s.laser;
  if (!l) return null;
  let eMod = s.q || 0;
  const inert: number[] = [l.inert || 0];
  for (const m of s.modules) {
    eMod += m.ext || 0;
    if (m.inert) inert.push(m.inert);
  }
  return { ext: l.ext === null ? null : Math.round(l.ext * (1 + eMod / 100) * 10) / 10, inert: calcMulti(inert), optR: l.optR, maxR: l.maxR };
}

export type PowerStatus = "none" | "impossible" | "too-much" | "difficult" | "crackable";
export type InstStatus = "none" | "stable" | "unstable" | "extreme";
export interface Crack {
  power: PowerStatus;
  /** power needed (Infinity when the resistance reaches 100 %) */
  req: number;
  /** the rock's resistance after the changes, % */
  effRes: number;
  inst: InstStatus;
  finalInst: number;
  /** the resistance and instability changes applied, % */
  resMod: number;
  instMod: number;
}

/** evaluateCrackability: mass in kg, resistance in % as the scanner shows it, instability as shown (null: not entered,
 *  the band stays "none"). `scannedWithGadgets`: the scan was made with the gadget on, so its changes are already in
 *  the numbers and only the seats' apply. */
export function crackability(mass: number, resistance: number, instability: number | null, scannedWithGadgets: boolean, out: FleetOutput): Crack {
  const res: Crack = { power: "none", req: 0, effRes: 0, inst: "none", finalInst: 0, resMod: 0, instMod: 0 };
  if (!(mass > 0)) return res;
  res.resMod = scannedWithGadgets ? calcMulti(out.fleetRes) : out.resistanceMod;
  let eff = resistance * (1 + res.resMod / 100);
  res.effRes = eff;
  if (eff >= 100) {
    res.power = "impossible";
    res.req = Infinity;
  } else {
    eff = Math.max(0, eff);
    res.req = mass / (1 - eff * 0.01) / POWER_DIVISOR;
    if (out.maxPower < res.req) res.power = "impossible";
    else if (out.minPower > res.req) res.power = "too-much";
    else if (out.maxPower < res.req * TIGHT || out.maxPower > res.req * OVERKILL) res.power = "difficult";
    else res.power = "crackable";
  }
  res.instMod = scannedWithGadgets ? calcMulti(out.fleetInst) : out.instabilityMod;
  if (instability === null) return res;
  res.finalInst = Math.max(0, instability * (1 + res.instMod / 100));
  res.inst = res.finalInst < STABLE_BELOW ? "stable" : res.finalInst < UNSTABLE_BELOW ? "unstable" : "extreme";
  return res;
}

/** the setup's top power over the power needed, as a % margin (+25 = a quarter to spare); null when not known */
export const powerMargin = (out: FleetOutput, c: Crack): number | null =>
  (c.power === "none" || !Number.isFinite(c.req) || c.req <= 0 ? null : Math.round((out.maxPower / c.req - 1) * 1000) / 10);

// ---------------------------------------------------------------- yield (an estimate)

export interface CompIn { name: string; pct: number; density: number | null }
export interface YieldRow { name: string; pct: number; kg: number; m3: number | null }
export interface RockYield { rows: YieldRow[]; inertPct: number; inertKg: number; inertCollectedKg: number; over: boolean }

/** a link's composition against this build: the rows whose mineral is here (with its density), and the ids that are
 *  not (named on the page, left out of the yield instead of shown as a raw id) */
export function compRows(d: ResourcesData, comp: [string, number][]): { known: { id: string; m: Mineral; pct: number; density: number | null; name: string }[]; unknown: string[] } {
  const known: { id: string; m: Mineral; pct: number; density: number | null; name: string }[] = [], unknown: string[] = [];
  for (const [id, pct] of comp) {
    const m = id ? findMineral(d, id) : undefined;
    if (!m) { if (id) unknown.push(id); continue; }
    const r = m.res ? findResource(d, m.res) : undefined;
    known.push({ id, m, pct, density: typeof r?.density === "number" ? r.density : null, name: m.name });
  }
  return { known, unknown };
}

/** what a rock of `mass` kg holds: each ore's kg (mass x share) and its volume from the game density (g/cm3); the
 *  inert rest, and how much of it the extracting seat's inert change lets in. No SCU: how the game turns a rock's
 *  kg into cargo SCU is not in the files. */
export function rockYield(mass: number, comp: CompIn[], inertMod: number): RockYield {
  const rows = comp.filter((c) => c.pct > 0).map((c) => {
    const kg = (mass * c.pct) / 100;
    return { name: c.name, pct: c.pct, kg, m3: c.density && c.density > 0 ? kg / (c.density * 1000) : null };
  });
  const sum = rows.reduce((a, r) => a + r.pct, 0);
  const inertPct = Math.max(0, 100 - sum);
  const inertKg = (mass * inertPct) / 100;
  return { rows, inertPct, inertKg, inertCollectedKg: Math.max(0, inertKg * (1 + inertMod / 100)), over: sum > 100 + 1e-9 };
}

// ---------------------------------------------------------------- the setup in a link

/** one seat in the URL: "laser[.module...][_q<quality>][_off]" ("helix-i.rieger-c3_q10_off"); laser "" = the ship's
 *  stock head, "none" = no head. Only URL-safe characters, so a link copies as it is. */
export interface SeatSpec { laser: string; mods: string[]; on: boolean; q: number }
const KEY = /^[a-z0-9-]{1,48}$/;
export const STOCK: SeatSpec = { laser: "", mods: [], on: true, q: 0 };
export const clampQ = (q: number): number => (Number.isFinite(q) ? Math.max(QUALITY_MIN, Math.min(QUALITY_MAX, Math.round(q))) : 0);

export function parseSeat(s: string): SeatSpec {
  const [head = "", ...flags] = s.trim().toLowerCase().split("_");
  let on = true, q = 0;
  for (const f of flags) {
    if (f === "off") on = false;
    else if (/^q-?\d{1,3}$/.test(f)) q = clampQ(Number(f.slice(1)));
  }
  const [laser = "", ...mods] = head.split(".");
  return { laser: KEY.test(laser) ? laser : "", mods: mods.filter((m) => KEY.test(m)).slice(0, MAX_MODULES), on, q };
}
export function formatSeat(s: SeatSpec): string {
  return `${s.laser}${s.mods.map((m) => `.${m}`).join("")}${s.q ? `_q${s.q}` : ""}${s.on ? "" : "_off"}`;
}
export const isStock = (s: SeatSpec): boolean => !s.laser && !s.mods.length && s.on && !s.q;

/** a resolved seat: its ship, seat number, size, what it holds; `dropped` names what the link held but this build lacks */
export interface FleetSeat extends Seat { ship: Ship; shipIndex: number; seat: number; size: number; spec: SeatSpec; dropped: string[] }

export const DEFAULT_SHIP = "misc-prospector";
export const MAX_SHIPS = 4;
export const shipList = (g: Gear, keys: string[]): Ship[] => {
  const out = keys.map((k) => g.ships.find((s) => s.k === k)).filter((s): s is Ship => !!s).slice(0, MAX_SHIPS);
  return out.length ? out : [g.ships.find((s) => s.k === DEFAULT_SHIP) ?? g.ships[0]];
};

/** the ships and seats a link names, against this build's gear: a head must fit the seat's size, modules are capped by
 *  the head's slots; anything else is dropped and named */
export function resolveFleet(g: Gear, shipKeys: string[], seatSpecs: string[]): FleetSeat[] {
  const out: FleetSeat[] = [];
  let n = 0;
  shipList(g, shipKeys).forEach((ship, shipIndex) => {
    ship.seats.forEach((size, seat) => {
      const spec = parseSeat(seatSpecs[n++] ?? "");
      const dropped: string[] = [];
      let laser: Laser | null = null;
      if (spec.laser === "none") laser = null;
      else if (spec.laser) {
        laser = g.lasers.find((l) => l.k === spec.laser && l.size === size) ?? null;
        if (!laser) { dropped.push(spec.laser); laser = g.lasers.find((l) => l.k === ship.stock[seat]) ?? null; }
      } else laser = g.lasers.find((l) => l.k === ship.stock[seat]) ?? null;
      const modules: Module[] = [];
      for (const k of spec.mods) {
        const m = g.modules.find((x) => x.k === k);
        if (!m || !laser || modules.length >= laser.slots) dropped.push(k);
        else modules.push(m);
      }
      out.push({ laser, modules, on: spec.on, q: spec.q, ship, shipIndex, seat, size, spec, dropped });
    });
  });
  return out;
}

/** the seat specs as the link writes them: trailing stock seats left out */
export function seatsToState(specs: SeatSpec[]): string[] {
  const out = specs.map((s) => (isStock(s) ? "" : formatSeat(s)));
  while (out.length && !out[out.length - 1]) out.pop();
  return out;
}

// ---------------------------------------------------------------- the rock

/** the physics record a ship miner meets: the ship ore, else the first one */
export function shipElement(m: Mineral): Physics | null {
  const els = Array.isArray(m.elements) ? m.elements : [];
  return els.find((e) => !/fps|groundvehicle|_1h_/i.test(e.ore)) ?? els[0] ?? null;
}
/** the ship ore's OWN resistance (as %) and instability in its MineableElement record. Not a rock's scanner reading: a
 *  ship rock holds two or more ores (20-70 % each) and how the game combines their values is not in the files, so the
 *  page shows these beside the fields and never fills the fields with them. */
export function oreValues(m: Mineral): { res: number | null; inst: number | null } {
  const e = shipElement(m);
  return { res: e?.res != null ? Math.round(e.res * 1000) / 10 : null, inst: e?.inst ?? null };
}
/** picking a mineral in the calculator: only the mineral (charge window, links); the scanner values the player typed
 *  and the composition are left as they are */
export const pickMineralPatch = (id: string): { rm: string } => ({ rm: id });
/** "Check a … rock in the Calculator" from a mineral's details: the Calculator on that mineral, the Mining detail
 *  closed (so the link shows what is on screen); the rock's numbers stay for the player to enter from a scan */
export const calcOnMineralPatch = (id: string): { tab: "calc"; rm: string; m: string } => ({ tab: "calc", rm: id, m: "" });

/** "+15 %", "−10 %", "0 %" */
export const signedPct = (v: number): string => `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(Math.round(v * 100) / 100).toLocaleString("en-US")} %`;
export const POWER_LABEL: Record<PowerStatus, string> = { none: "Enter the rock", impossible: "Cannot break it", "too-much": "Too much power", difficult: "Difficult", crackable: "Can break it" };
export const INST_LABEL: Record<InstStatus, string> = { none: "–", stable: "Stable", unstable: "Unstable", extreme: "Extreme" };
