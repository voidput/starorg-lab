// Time to kill: page state types and the pure helpers over it (moved from the old src/ttk.ts).
// Builds store ship / gun names, not record ids, so one survives a game-version switch.
// All maths is in ../ttkmodel.ts; these helpers only pick inputs for it.
import {
  attainable, dmgTotal, gensOn, onShip, type GunOpts, type Opts, type TtkData, type TtkGun, type TtkShip, type Volley,
} from "../ttkmodel.ts";
import type { Channel } from "../shared/channels.ts";
import type { BuildV1 } from "../build/schema.ts";

/** lock: this gun also fires next to every gun of the Guns table.
 *  who: the pilot's hull guns, a gunner seat (seat 1 = the hardest-hitting turret), or an AI / point-defence turret that
 *  fires on its own. Absent = a gun you added: always fires. at = the hardpoint. */
export interface Row {
  gun: string; count: number; lock?: boolean; who?: "pilot" | "gunner" | "auto"; seat?: number; at?: string;
  /** gunners on this weapon (default 1): multiplies its guns, each one a person on gunner seats and added guns; 0 = nobody, it does not fire */
  mult?: number;
  /** a gunner group the pilot fires instead (remote turrets slaved to the pilot): no gunner counted, follows the pilot-guns switch */
  by?: "pilot";
}
/** ship / gun by display name; salvo = missiles per salvo (0 = the controller's max armed);
 *  n = how many of this ship, gunners = manned seats (-1 = all), pilot = pilot guns fire */
export interface Build {
  ch: string; stock: string; rows: Row[]; salvo: number; n?: number; gunners?: number; pilot?: boolean;
  /** the shared build this one came from (?b=, src/build/), kept as is; rows stay the page's own */
  ref?: BuildV1;
}

export type Fire = "burst" | "cycle" | "sustained";
export type Absorb = "share" | "max" | "scale";
export type Deflect = "fixed" | "scale" | "gone";
export type Bleed = "off" | "on";
export type PoolBy = "both" | "pool" | "mult";
export type HullBare = "on" | "off";
export type HullOrder = "graded" | "together" | "pool";
export type PartPen = "armor" | "ignore";
export interface TabSort { k: string; dir: 1 | -1 }

/** Everything the page remembers (the saved shape is in persist.ts; field names and string types match it). */
export interface St {
  channel: string; ship: string; hull: Record<string, number>; builds: Build[];
  oneFace: boolean; absorb: Absorb; deflect: Deflect; bleed: Bleed; pool: PoolBy; hullBare: HullBare; hullOrder: HullOrder; aiTarget: boolean; regen2: boolean; regen: boolean; fire: Fire; acc: string;
  /** accuracy of single guns in %, by gun name; the rest follow `acc` */
  gunAcc: Record<string, number>;
  /** shield generators out of action, by ship name (like `hull`) */
  gensOff: Record<string, number>;
  mSize: string; mName: string;
  gSize: string; gName: string; gN: string; gKill: boolean; gGet: boolean; pDepth: string; pPen: PartPen; gBase: string;
  sSize: string; sName: string; sArmed: boolean;
  sort: { guns: TabSort; ships: TabSort };
}

export const ST_DEFAULT: Omit<St, "channel" | "ship" | "builds"> = {
  hull: {}, oneFace: true, absorb: "share", deflect: "scale", bleed: "on", pool: "both", hullBare: "on", hullOrder: "graded", aiTarget: false, regen2: true, regen: true, fire: "cycle", acc: "100", gunAcc: {}, gensOff: {},
  mSize: "", mName: "", gSize: "", gName: "", gN: "1", gKill: false, gGet: true, pDepth: "0", pPen: "armor", gBase: "auto",
  sSize: "", sName: "", sArmed: true,
  sort: { guns: { k: "goal", dir: 1 }, ships: { k: "off", dir: 1 } },
};

/** the model choices behind "Standard rules" that differ from the defaults, for the current target */
export function rulesChanged(st: St): number {
  const keys = ["oneFace", "absorb", "deflect", "bleed", "pool", "hullBare", "hullOrder", "regen2", "regen"] as const;
  return keys.filter((x) => st[x] !== ST_DEFAULT[x]).length + (st.gensOff[st.ship] ? 1 : 0);
}
/** the change that puts them back */
export function standardRules(st: St): Partial<St> {
  const { oneFace, absorb, deflect, bleed, pool, hullBare, hullOrder, regen2, regen } = ST_DEFAULT;
  const gensOff = { ...st.gensOff };
  delete gensOff[st.ship];
  return { oneFace, absorb, deflect, bleed, pool, hullBare, hullOrder, regen2, regen, gensOff };
}

/** what a time assumes about aim, said beside it. `guns` = the guns that count (one build's, or every build's). */
export function hitsText(st: Pick<St, "acc" | "gunAcc">, guns: readonly string[]): string {
  const at = new Set(guns.map((n) => st.gunAcc[n] ?? +st.acc));
  const only = at.size === 1 ? [...at][0] : at.size ? null : +st.acc;
  return only === null ? "at the accuracy set per gun" : only >= 100 ? "if every shot hits" : `if ${only}% of shots hit`;
}

export const MAXB = 8;
export const NAMES = "ABCDEFGH";
/** build colours A..H (CSS) and the same as hex for the canvas export */
// A fixed order, checked for colour-blind separation on the page's dark surface (worst neighbours still tell apart
// under protanopia); builds are also lettered everywhere, so colour is never the only key.
export const BUILD_HEX = ["#3987e5", "#d95926", "#199e70", "#c98500", "#d55181", "#0ca30c", "#9085e9", "#e66767"];
export const BUILD_COLORS = BUILD_HEX;
/** Guns / Ships / Components tables stop at 5 min of fire */
export const TAB_MAX = 300;

export const FIRE_LABEL: Record<Fire, string> = { burst: "Burst (listed DPS, never stops)", cycle: "Cycle (burst, then recover)", sustained: "Sustained (even average)" };
export const ABSORB_LABEL: Record<Absorb, string> = { share: "Absorb falls with shield health", max: "Max (full strength)", scale: "Absorb + resist fall with health" };
// key order = the order the options are listed in (the default first)
export const DEFLECT_LABEL: Record<Deflect, string> = { scale: "Weakens with armour health (4.7)", gone: "Gone only when armour is empty", fixed: "Always on (even with no armour left)" };
export const BLEED_LABEL: Record<Bleed, string> = { on: "cut by shield resistance too", off: "not cut by shield resistance" };
export const POOL_LABEL: Record<PoolBy, string> = { both: "× resistances × multiplier", pool: "× its own resistances (4.10)", mult: "× the armour damage multiplier" };
export const HULLBARE_LABEL: Record<HullBare, string> = { on: "full damage (4.10)", off: "still × armour multiplier" };
export const HULLORDER_LABEL: Record<HullOrder, string> = { graded: "25 % up to 100 % as armour goes", together: "× armour multiplier (4.10)", pool: "nothing until armour is gone" };
/** 5.0 test builds: +40 % damage against AI-flown ships (Tech Preview 3 notes, as reported) */
export const AI_BONUS = 1.4;
export const PEN_LABEL: Record<PartPen, string> = { armor: "grows as armour is lost (4.5 notes)", ignore: "ignores armour" };

export type DataSets = Record<string, TtkData>;

export const shipIn = (d: TtkData, name: string) => d.ships.find((s) => s.name === name);
export const gunIn = (d: TtkData, name: string) => d.guns.find((g) => g.name === name);
/** A ship's display name in another game version: same name there, else via its id (a ship renamed between versions,
 *  e.g. "Argo MPUV Tractor" on LIVE = "Argo MPUV 1T" on PTU). undefined when that version lacks it. */
export function shipNameIn(DS: DataSets, from: string, name: string, to: string): string | undefined {
  const dt = DS[to];
  if (!dt) return undefined;
  if (shipIn(dt, name)) return name;
  const id = DS[from] ? shipIn(DS[from], name)?.id : undefined;
  const byId = id ? dt.ships.find((x) => x.id === id)?.name : undefined;
  if (byId) return byId;
  // stopgap for saved names a re-bake split into tagged variants ("Corsair PYAM Exec" -> "Corsair PYAM Exec (Stealth Industrial)")
  return dt.ships.find((x) => x.name.startsWith(name + " ("))?.name;
}
/** A gun of one game version as it is named in another (same logic: id when the name misses). */
export function gunIn2(DS: DataSets, from: string, name: string, to: string): TtkGun | undefined {
  const dt = DS[to];
  if (!dt) return undefined;
  const id = DS[from] ? gunIn(DS[from], name)?.id : undefined;
  return (id ? dt.guns.find((g) => g.id === id) : undefined) ?? gunIn(dt, name);
}
export const chLabel = (chans: Channel[], ch: string) => chans.find((c) => c.id === ch)?.label ?? ch.toUpperCase();
export const target = (DS: DataSets, st: St) => shipIn(DS[st.channel], st.ship) ?? DS[st.channel].ships[0];
/** Hull HP of a ship: what you typed for it, else the game data value in that channel, else 0 (stop at armour gone). */
export const hullOf = (st: St, d: TtkData, name: string) => st.hull[name] ?? shipIn(d, name)?.hull ?? 0;
export const hullHp = (DS: DataSets, st: St) => hullOf(st, DS[st.channel], st.ship);

/** the AI damage bonus applies to builds on the 5.0 test channel only */
export const aiMult = (st: Pick<St, "aiTarget">, ch: string) => (st.aiTarget && ch === "ptu" ? AI_BONUS : 1);
export function opts(DS: DataSets, st: St): Opts {
  return {
    hull: hullHp(DS, st), oneFace: st.oneFace, absorb: st.absorb, regen: st.regen, deflect: st.deflect,
    bleedResist: st.bleed === "on", poolBy: st.pool, hullBare: st.hullBare === "on", regen2: st.regen2, hullOrder: st.hullOrder,
    dmgMult: aiMult(st, st.channel), gensOff: st.gensOff[st.ship] ?? 0,
  };
}
export function gunOpts(DS: DataSets, st: St): GunOpts {
  return { ...opts(DS, st), fire: st.fire, accuracy: +st.acc / 100, gunAcc: Object.fromEntries(Object.entries(st.gunAcc).map(([n, v]) => [n, v / 100])) };
}
/** Saved per-gun accuracy, cleaned: whole percents from 1 to 100. */
export function cleanGunAcc(v: unknown): Record<string, number> {
  if (!v || typeof v !== "object") return {};
  return Object.fromEntries(Object.entries(v).filter(([, x]) => typeof x === "number" && x >= 1 && x <= 100).map(([n, x]) => [n, Math.round(x as number)]));
}
/** Saved generators out of action, cleaned: whole numbers above 0. */
export function cleanGensOff(v: unknown): Record<string, number> {
  if (!v || typeof v !== "object") return {};
  return Object.fromEntries(Object.entries(v).filter(([, x]) => Number.isInteger(x) && x > 0 && x < 100));
}
/** " (1 of 2 generators disabled)", or nothing when all of them work. */
export function gensText(s: TtkShip, o: Opts): string {
  const off = s.shield.gens - gensOn(s, o);
  return off ? ` (${off} of ${s.shield.gens} generator${s.shield.gens > 1 ? "s" : ""} disabled)` : "";
}
/** "85% accuracy", plus how many guns of the list have their own. */
export function accText(st: Pick<St, "acc" | "gunAcc">): string {
  const n = Object.keys(st.gunAcc).length;
  return `${st.acc}% accuracy${n ? ` (${n} gun${n > 1 ? "s" : ""} set apart)` : ""}`;
}

type Stn = NonNullable<TtkShip["stations"]>[number];
/** A station nobody sits at: AI or point-defence turret. */
export const stationAuto = (x: Stn) => x.control === "ai" || x.control === "pdc";
/** Who fires a station: the seat the ship's own definition ties it to when there is one (pilot seat = pilot guns,
 *  any other seat = that gunner), else the turret type (manned / remote = a gunner, the rest the pilot's). */
export const stationPilot = (x: Stn) => !stationAuto(x) && (x.seat ? !!x.pilot : x.control === "pilot");

/** Which stock guns fire: the pilot's, every crewed station (pilot + gunners, a full crew), or those plus AI turrets. */
export type GunSet = "pilot" | "crewed" | "all";
/** A ship's stock guns of one set as volleys on that ship (onShip: its weapon power, shared by every gun fitted).
 *  "all" is the TTK Ships table's list as is (ship.guns); a ship with no station data fires every gun from the pilot seat. */
export function stockVolleys(d: TtkData, s: TtkShip, set: GunSet = "all"): Volley[] {
  const toVs = (gs: { id: string; count: number }[]) => gs.map((g) => ({ gun: d.guns.find((x) => x.id === g.id)!, count: g.count })).filter((v) => v.gun && v.count > 0);
  const all = toVs(s.guns);
  if (set === "all" || !s.stations?.length) return onShip(s, d.guns, all);
  const keep = set === "pilot" ? stationPilot : (x: Stn) => !stationAuto(x);
  const by = new Map<string, number>();
  for (const g of s.stations.filter(keep).flatMap((x) => x.guns)) by.set(g.id, (by.get(g.id) ?? 0) + g.count);
  return onShip(s, d.guns, toVs([...by].map(([id, count]) => ({ id, count }))), all);
}

/** Stock guns as rows, per station: pilot guns first, then gunner seats by raw DPS (seat 1 = the biggest turret), then AI turrets. */
export function stockRows(d: TtkData, s?: TtkShip): Row[] {
  const gun = (id: string) => d.guns.find((x) => x.id === id);
  if (!s?.stations?.length) return (s?.guns ?? []).map((g) => ({ gun: gun(g.id)?.name ?? "", count: g.count })).filter((r) => r.gun);
  const dps = (x: NonNullable<TtkShip["stations"]>[number]) => x.guns.reduce((a, g) => { const w = gun(g.id); return a + (w ? (dmgTotal(w.dmg) * w.rate * g.count) / 60 : 0); }, 0);
  const rows: Row[] = [];
  const add = (who: Row["who"], seat: number | undefined, at: string, gs: { id: string; count: number }[]) => {
    for (const g of gs) {
      const name = gun(g.id)?.name;
      if (!name) continue;
      const have = rows.find((r) => r.who === who && r.seat === seat && r.gun === name);
      if (have) have.count += g.count; else rows.push({ gun: name, count: g.count, who, seat, at });
    }
  };
  const auto = stationAuto, pilots = stationPilot;
  const seatName = (x: Stn) => (x.seat ?? "").replace(/^hardpoint_/, "").replace(/_/g, " ").replace(/\bseat\b/g, "").replace(/\s+/g, " ").trim();
  for (const x of s.stations.filter(pilots)) add("pilot", undefined, "pilot guns", x.guns);
  // turrets with the same guns share one group: one gunner each, so the group's gunners = how many turrets it stands for
  // one gunner per seat: ports that share a seat (or a control tag) are fired by the same person
  const crew = new Map<string, { xs: Stn[]; guns: { id: string; count: number }[] }>();
  for (const x of s.stations.filter((x) => !auto(x) && !pilots(x))) {
    const key = (x.seat ?? x.tag ?? x.port).toLowerCase();
    const c = crew.get(key) ?? { xs: [], guns: [] };
    c.xs.push(x);
    for (const g of x.guns) { const have = c.guns.find((y) => y.id === g.id); if (have) have.count += g.count; else c.guns.push({ ...g }); }
    crew.set(key, c);
  }
  const gdps = (gs: { id: string; count: number }[]) => dps({ guns: gs } as Stn);
  const sig = (gs: { id: string; count: number }[]) => gs.map((g) => `${g.id}×${g.count}`).sort().join("+");
  const groups: { cs: { xs: Stn[]; guns: { id: string; count: number }[] }[] }[] = [];
  for (const c of [...crew.values()].sort((a, b) => gdps(b.guns) - gdps(a.guns))) {
    const g = groups.find((y) => sig(y.cs[0].guns) === sig(c.guns));
    if (g) g.cs.push(c); else groups.push({ cs: [c] });
  }
  groups.forEach((g, i) => {
    const kinds = [...new Set(g.cs.flatMap((c) => c.xs.map((x) => x.control)))].join(" + ");
    const one = g.cs[0], where = one.xs[0].seat ? `${seatName(one.xs[0])} seat` : one.xs[0].port;
    const from = rows.length;
    add("gunner", i + 1, g.cs.length > 1 ? `${g.cs.length === 1 ? "" : ""}${kinds} turrets with the same guns` : `${where} · ${one.xs.length > 1 ? `${one.xs.length} ${kinds} turrets` : `${kinds} turret`}`, one.guns);
    for (const r of rows.slice(from)) r.mult = g.cs.length;
  });
  for (const x of s.stations.filter(auto)) add("auto", undefined, `${x.control === "ai" ? "AI" : "point defence"} turret`, x.guns);
  return rows;
}

/** Gunner groups that need a gunner (not handed to the pilot), by seat number. */
export const mannedSeats = (b: Build) => [...new Set(b.rows.filter((r) => r.who === "gunner" && r.by !== "pilot").map((r) => r.seat ?? 1))].sort((x, y) => x - y);
/** Gunner positions on one ship: the gunners every manned group asks for, added up. */
export const seatsOf = (b: Build) => mannedSeats(b).reduce((a, seat) => a + groupMult(b, seat), 0);
const groupMult = (b: Build, seat: number) => multOf(b.rows.find((r) => r.who === "gunner" && (r.seat ?? 1) === seat)!);
/** Gunners actually sitting in each manned group: the filled gunners are handed out group by group from the top, so
 *  with too few people the last (weakest) groups run short or stay empty. */
export function manning(b: Build): Map<number, number> {
  let left = gunnersOf(b);
  const out = new Map<number, number>();
  for (const seat of mannedSeats(b)) { const n = Math.min(left, groupMult(b, seat)); out.set(seat, n); left -= n; }
  return out;
}
/** How many times a row's guns fire: a manned gunner group counts its gunners present, every other group its multiplier. */
export const firing = (b: Build, r: Row) => (r.who === "gunner" && r.by !== "pilot" ? manning(b).get(r.seat ?? 1) ?? 0 : multOf(r));
export const groupsOf = (b: Build) => b.rows.reduce((a, r) => Math.max(a, r.who === "gunner" ? r.seat ?? 0 : 0), 0);
export const gunnersOf = (b: Build) => { const max = seatsOf(b); return b.gunners == null || b.gunners < 0 ? max : Math.min(b.gunners, max); };
export const shipsOf = (b: Build) => Math.max(1, Math.min(99, Math.round(b.n || 1)));
export const multOf = (r: Row) => Math.max(0, Math.min(99, Math.round(r.mult ?? 1)));
/** A row fires unless it is a pilot gun with pilot guns off, a gunner seat nobody sits in, or a weapon set to 0 gunners. */
export const rowOn = (b: Build, r: Row) => multOf(r) > 0 && !((r.who === "pilot" || r.by === "pilot") && b.pilot === false)
  && firing(b, r) > 0;
/** Gunners on one ship: the gunners set on each manned gunner group. Pilot, AI and no-crew groups take a multiplier
 *  but nobody extra. */
export function gunnerHeads(b: Build): number {
  let n = 0;
  for (const v of manning(b).values()) n += v;
  return n;
}
/** People needed: every ship has a pilot, plus one per manned gunner seat. */
export const headsOf = (b: Build) => shipsOf(b) * (1 + gunnerHeads(b));
export const headsText = (b: Build) => {
  const g = gunnerHeads(b), e = seatsOf(b) - gunnersOf(b), n = shipsOf(b);
  return `${n > 1 ? `${n} × (` : ""}1 pilot${g ? ` + ${g} gunner${g > 1 ? "s" : ""}` : ""}${e > 0 ? `, ${e} gunner seat${e > 1 ? "s" : ""} empty` : ""}${n > 1 ? ")" : ""}`;
};
/** every gun on one ship of the build, fired or not: an empty seat's guns still take their share of the weapon power */
export const fittedGuns = (DS: DataSets, b: Build): Volley[] => b.rows
  .map((r) => ({ gun: gunIn(DS[b.ch], r.gun)!, count: r.count * Math.max(1, multOf(r)) })).filter((v) => v.gun && v.count > 0);
/** the guns that fire, with their capacitors as this ship runs them */
export const volleys = (DS: DataSets, b: Build): Volley[] => onShip(shipIn(DS[b.ch], b.stock), DS[b.ch].guns, b.rows.filter((r) => rowOn(b, r))
  .map((r) => ({ gun: gunIn(DS[b.ch], r.gun)!, count: r.count * firing(b, r) * shipsOf(b) })).filter((v) => v.gun && v.count > 0), fittedGuns(DS, b));
export const missingGuns = (DS: DataSets, b: Build) => b.rows.filter((r) => !gunIn(DS[b.ch], r.gun)).map((r) => r.gun);

/** Group of a row: p = pilot guns, g<seat> = a gunner seat, a = AI turrets, x = no crew (always fires). */
export const gkey = (r: Row) => (r.who === "pilot" ? "p" : r.who === "gunner" ? `g${r.seat ?? 1}` : r.who === "auto" ? "a" : "x");
const grank = (r: Row) => (r.who === "pilot" ? 0 : r.who === "gunner" ? (r.seat ?? 1) : r.who === "auto" ? 1000 : 2000);
/** Keep a build's rows tidy after an edit (mutates): gunner seats numbered 1..n without gaps, rows in group order. */
export function normalize(b: Build) {
  const seats = [...new Set(b.rows.filter((r) => r.who === "gunner").map((r) => r.seat ?? 1))].sort((x, y) => x - y);
  for (const r of b.rows) if (r.who === "gunner") r.seat = seats.indexOf(r.seat ?? 1) + 1;
  b.rows = b.rows.map((r, i) => ({ r, i })).sort((x, y) => grank(x.r) - grank(y.r) || x.i - y.i).map((x) => x.r);
  if (b.gunners != null && b.gunners > seatsOf(b)) b.gunners = -1;
}

/** Put a build on a game version (mutates); its ship falls back to the target (or the first ship) when that version lacks it. */
export function setBuildChannel(DS: DataSets, st: St, b: Build, ch: string) {
  if (b.ch === ch || !DS[ch]) return;
  const was = b.ch;
  b.ch = ch;
  // same ship by id when only its name differs (rows stay: they are the build's own guns); else the target, else the first ship
  const renamed = shipNameIn(DS, was, b.stock, ch);
  if (renamed) b.stock = renamed;
  else { b.stock = shipNameIn(DS, st.channel, st.ship, ch) ?? shipIn(DS[ch], st.ship)?.name ?? DS[ch].ships[0].name; b.rows = stockRows(DS[ch], shipIn(DS[ch], b.stock)); b.gunners = -1; }
}

export function validBuild(DS: DataSets, x: unknown): x is Build {
  const b = x as Build;
  return !!b && typeof b.ch === "string" && !!DS[b.ch] && typeof b.stock === "string" && Array.isArray(b.rows)
    && b.rows.every((r) => r && typeof r.gun === "string" && typeof r.count === "number");
}

// ---- picker options per game version (memoised per data set) ----
export interface PickOpt { value: string; label: string; group: string }
const OPTS = new WeakMap<TtkData, { guns: PickOpt[]; ships: PickOpt[] }>();
export function optionsFor(d: TtkData) {
  const have = OPTS.get(d);
  if (have) return have;
  const gby = new Map<number, TtkGun[]>();
  for (const g of d.guns) { if (!gby.has(g.size)) gby.set(g.size, []); gby.get(g.size)!.push(g); }
  const guns = [...gby.keys()].sort((a, b) => a - b).flatMap((z) => gby.get(z)!.map((g) => ({
    value: g.name, group: `Size ${z}`, label: `${g.name} (S${g.size}${g.mfr ? ` ${g.mfr}` : ""})${attainable(g) ? "" : " · no source"}`,
  })));
  const sby = new Map<number, TtkShip[]>();
  for (const s of d.ships) { const z = s.size ?? 0; if (!sby.has(z)) sby.set(z, []); sby.get(z)!.push(s); }
  const ships = [...sby.keys()].sort((a, b) => b - a).flatMap((z) => sby.get(z)!.map((s) => ({ value: s.name, label: s.name, group: `Size ${z || "?"}` })));
  const o = { guns, ships };
  OPTS.set(d, o);
  return o;
}
/** size filter values from the data; a saved size that is not there falls back to all */
export const sizesOf = (sizes: (number | undefined)[]) => [...new Set(sizes.filter((z): z is number => z != null))].sort((a, b) => a - b);
export const sizeOrAll = (cur: string, zs: number[]) => (zs.some((z) => String(z) === cur) ? cur : "");

/** Guns table base: rows a build locked (padlock) that still exist in its game version */
export const lockedRows = (DS: DataSets, b: Build) => b.rows.filter((r) => r.lock && r.count > 0 && gunIn(DS[b.ch], r.gun));

/** Guns table base index after a build is inserted at `at` (a copy) or removed from `at`: keeps pointing at the same build. */
export function gBaseAfter(gBase: string, kind: "insert" | "remove", at: number): string {
  const n = /^\d+$/.test(gBase) ? +gBase : -1;
  if (n < 0) return gBase;
  if (kind === "insert") return n >= at ? String(n + 1) : gBase;
  return n === at ? "auto" : n > at ? String(n - 1) : gBase;
}
