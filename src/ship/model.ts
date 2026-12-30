// Ship pages (ship.html), pure part: one record per ship joined over the Lab's data files (same record ids everywhere),
// the figures a page shows with each one's place among other ships, the ships to compare with, and the address.
// No DOM, no React: tests/ship.test.ts runs it in node. No number is worked out here that another page works out too:
// DPS and effective HP come from ../ranking/model.ts, the build's sums from ../loadout/lib.ts, repairs from ../repair/model.ts.
import type { ChannelData } from "../build/resolve.ts";
import type { LoadoutShip } from "../build/schema.ts";
import type { CargoData, Ship as CargoShip } from "../cargo/model.ts";
import { stockStats, type Stats } from "../loadout/lib.ts";
import { buildRows, type RankRow } from "../ranking/model.ts";
import { buildRows as repairRows, DEFAULT as REPAIR, type RepairData, type RepairRow } from "../repair/model.ts";
import type { RrrData, RrrShip } from "../rrr/model.ts";
import { matchFleet } from "../trade/fleet.ts";
import type { TtkShip } from "../ttkmodel.ts";

/** the files of one game build; the ones after `cd` can be missing, and their parts of the page are then left out */
export interface Files { cd: ChannelData; cargo?: CargoData; repair?: RepairData; rrr?: RrrData }
export interface ShipRow {
  id: string; name: string; maker: string; size: number | null; role: string; career: string; crew: number | null;
  /** a paint, reward or event version of another ship */
  special: boolean;
  ship: LoadoutShip; stats: Stats | null;
  /** guns counted by who fires them; undefined without combat data */
  pilot?: RankRow; crewed?: RankRow; all?: RankRow;
  ttk?: TtkShip; cargo?: CargoShip; repair?: RepairRow; rrr?: RrrShip;
  /** metres: width, length, height */
  dim: [number, number, number] | null;
}

const cleanName = (s: string) => s.replace(/\s+/g, " ").trim();
/** satellites, sentries and mission props the files keep in the same list as ships */
export const notShip = (id: string) => /^(probe_|EAObjective|Orbital_Sentry)/i.test(id);
export const isSpecial = (id: string, name = "") => /_(Collector|Exec)(_|$)/i.test(id)
  || /\b(Wikelo|PYAM|Teach's|Dunlevy|CitizenCon)\b|\((GS|TSG|BALLISTIC|S3 Bombs)\)| Alliance$/i.test(name);

const MAKERS: Record<string, string> = {
  aegs: "Aegis Dynamics", anvl: "Anvil Aerospace", argo: "Argo Astronautics", banu: "Banu", brra: "Broad & Rabiee", cnou: "Consolidated Outland",
  crus: "Crusader Industries", drak: "Drake Interplanetary", espr: "Esperia", gama: "Gatac Manufacture", grey: "Grey's Market", krig: "Kruger Intergalactic",
  misc: "MISC", mrai: "Mirai", orig: "Origin Jumpworks", rsi: "Roberts Space Industries", vncl: "Vanduul", xnaa: "Aopoa",
};
/** the maker of a manufacturer code ("rsi_2025" is RSI's newer brand record) */
export const makerOf = (mfr: string | null | undefined) => { const c = (mfr ?? "").split("_")[0].toLowerCase(); return MAKERS[c] ?? c.toUpperCase(); };

const byId = <T extends { id: string }>(list: T[] | undefined) => new Map((Array.isArray(list) ? list : []).map((x) => [x.id, x]));

/** every ship of the build, by name */
export function buildShips(f: Files): ShipRow[] {
  const { L, T } = f.cd;
  const pilot = byId(T && buildRows(T, "pilot")), crewed = byId(T && buildRows(T, "crewed")), all = byId(T && buildRows(T, "all"));
  const ttk = byId(T?.ships), cargo = byId(f.cargo?.ships), rrr = byId(f.rrr?.ships);
  const tool = f.repair?.tools.find((t) => t.id === REPAIR.tool) ?? f.repair?.tools[0];
  const repair = byId(f.repair && tool ? repairRows(f.repair, tool, REPAIR) : undefined);
  return (Array.isArray(L.ships) ? L.ships : []).filter((s) => !notShip(s.id)).map((s): ShipRow => {
    const box = rrr.get(s.id)?.dim ?? cargo.get(s.id)?.bb;
    return {
      id: s.id, name: cleanName(s.name), maker: makerOf(s.mfr), size: s.size ?? null, role: s.role ?? "", career: s.career ?? "", crew: s.crew ?? null,
      special: isSpecial(s.id, s.name), ship: s, stats: stockStats(f.cd, s),
      pilot: pilot.get(s.id), crewed: crewed.get(s.id), all: all.get(s.id), ttk: ttk.get(s.id),
      cargo: cargo.get(s.id), repair: repair.get(s.id), rrr: rrr.get(s.id),
      dim: box && box.every((x) => x > 0) ? [box[0], box[1], box[2]] : null,
    };
  }).sort((a, b) => a.name.localeCompare(b.name));
}

// ---------- figures and their place ----------
export type Group = "offence" | "defence" | "flight" | "travel" | "signature" | "upkeep";
export interface Metric {
  key: string; label: string; group: Group; unit?: string;
  /** 1 = more is better, -1 = less is better */
  better: 1 | -1;
  /** model = the Lab's own sum or estimate, not a number of the files */
  model?: true;
  help: string;
  get: (r: ShipRow) => number | null | undefined;
}
const some = (v: number | null | undefined) => (v ? v : null);
export const METRICS: Metric[] = [
  { key: "pilot", label: "Pilot DPS", group: "offence", better: 1, model: true, help: "Sustained DPS of the guns the pilot fires, stock loadout, on this ship's weapon power.", get: (r) => r.pilot?.sus },
  { key: "crewed", label: "Full crew DPS", group: "offence", better: 1, model: true, help: "Sustained DPS with every crewed turret firing too.", get: (r) => r.crewed?.sus },
  { key: "burst", label: "Burst DPS, full crew", group: "offence", better: 1, model: true, help: "Every crewed gun at its listed rate, before capacitors and heat matter.", get: (r) => r.crewed?.burst },
  { key: "missiles", label: "Missile damage", group: "offence", better: 1, help: "Damage of all stock missiles and torpedoes added up.", get: (r) => some(r.stats?.off.missileDmg) },
  { key: "shield", label: "Shield", group: "defence", better: 1, help: "Stock shield generators added up.", get: (r) => r.crewed?.shield ?? some(r.stats?.def.shield) },
  { key: "regen", label: "Shield regen", unit: "/s", group: "defence", better: 1, help: "Shield regained a second, all generators.", get: (r) => some(r.crewed?.regen) },
  { key: "armor", label: "Armour", group: "defence", better: 1, help: "Armour pool health.", get: (r) => r.ship.armor.health },
  { key: "hull", label: "Hull", group: "defence", better: 1, help: "Health of the hull part whose loss destroys the ship.", get: (r) => r.ship.hull.health },
  { key: "ehpP", label: "Effective HP, ballistic", group: "defence", better: 1, model: true, help: "Raw physical damage it takes to destroy the ship in the Time to kill model at its defaults, shots that bounce left out.", get: (r) => r.crewed?.ehpP },
  { key: "ehpE", label: "Effective HP, energy", group: "defence", better: 1, model: true, help: "The same for energy damage.", get: (r) => r.crewed?.ehpE },
  { key: "scm", label: "SCM speed", unit: " m/s", group: "flight", better: 1, help: "Top speed in combat flight.", get: (r) => r.ship.flight?.scmSpeed },
  { key: "boost", label: "Boost speed", unit: " m/s", group: "flight", better: 1, help: "Top speed forward with boost.", get: (r) => r.ship.flight?.boostSpeedForward },
  { key: "nav", label: "NAV speed", unit: " m/s", group: "flight", better: 1, help: "Top speed in navigation mode.", get: (r) => r.ship.flight?.maxSpeed },
  { key: "pitch", label: "Pitch", unit: " °/s", group: "flight", better: 1, help: "Fastest pitch rate.", get: (r) => r.ship.flight?.pitch },
  { key: "yaw", label: "Yaw", unit: " °/s", group: "flight", better: 1, help: "Fastest yaw rate.", get: (r) => r.ship.flight?.yaw },
  { key: "roll", label: "Roll", unit: " °/s", group: "flight", better: 1, help: "Fastest roll rate.", get: (r) => r.ship.flight?.roll },
  { key: "cargo", label: "Cargo", unit: " SCU", group: "travel", better: 1, help: "Cargo grids as the ship comes, no modules.", get: (r) => some(r.cargo?.scu) },
  { key: "qspeed", label: "Quantum speed", unit: " km/s", group: "travel", better: 1, help: "Top speed of the stock quantum drive.", get: (r) => (r.stats?.qd ? r.stats.qd.speed / 1000 : null) },
  { key: "qrange", label: "Quantum range", group: "travel", better: 1, model: true, help: "Quantum tank divided by the stock drive's fuel use: a figure to compare ships with, not a distance.", get: (r) => r.stats?.qd?.range },
  { key: "em", label: "EM signature", group: "signature", better: -1, model: true, help: "Stock items powered, times the armour's multiplier. Less is harder to find.", get: (r) => some(r.stats?.sig.em) },
  { key: "ir", label: "IR signature", group: "signature", better: -1, model: true, help: "Stock items powered, times the armour's multiplier. Less is harder to find.", get: (r) => some(r.stats?.sig.ir) },
  { key: "cs", label: "Cross section", group: "signature", better: -1, model: true, help: "Largest side. Less is harder to find.", get: (r) => { const c = r.stats?.sig.cs; return c ? some(Math.max(c.x, c.y, c.z)) : null; } },
  { key: "repair", label: "Full hand repair", unit: " aUEC", group: "upkeep", better: -1, model: true, help: "Canisters to repair every hull part and component from nothing with the Repair page's default tool, at the median shop price.", get: (r) => some(r.repair?.cost) },
];
export const metric = (key: string) => METRICS.find((m) => m.key === key)!;
export const valueOf = (m: Metric, r: ShipRow): number | null => { const v = m.get(r); return typeof v === "number" && Number.isFinite(v) ? v : null; };

export type Peers = "size" | "all";
/** the ships a figure is placed among. Special editions would count the same hull twice, so only the ship itself may be one. */
export const peersOf = (rows: ShipRow[], r: ShipRow, p: Peers) => rows.filter((x) => x.id === r.id || (!x.special && (p === "all" || x.size === r.size)));

export interface Place { value: number; /** 1 = best; ties share a place */ place: number; of: number; /** 0..1: share of the other ships this one equals or beats */ share: number }
/** null = the ship has no such figure (no guns, no hold) */
export function placeOf(m: Metric, r: ShipRow, peers: ShipRow[]): Place | null {
  const value = valueOf(m, r);
  if (value === null) return null;
  let ahead = 0, of = 0;
  for (const x of peers) {
    const v = valueOf(m, x);
    if (v === null) continue;
    of++;
    if ((v - value) * m.better > 1e-9) ahead++;
  }
  return { value, place: ahead + 1, of, share: of > 1 ? (of - 1 - ahead) / (of - 1) : 1 };
}

export interface Standout { m: Metric; p: Place }
/** the figures the ship is best and worst placed on: one a kind of figure (pitch and yaw say the same thing), top and
 *  bottom quarter only, and only among enough ships to mean something */
export function standouts(r: ShipRow, peers: ShipRow[], n = 3): { best: Standout[]; worst: Standout[] } {
  const KIND: Record<string, string> = { burst: "crewed", pitch: "turn", yaw: "turn", roll: "turn", ehpP: "ehp", ehpE: "ehp" };
  const all = METRICS.flatMap((m) => { const p = placeOf(m, r, peers); return p && p.of >= 8 ? [{ m, p }] : []; });
  const pick = (list: Standout[]) => {
    const seen = new Set<string>();
    return list.filter(({ m }) => { const k = KIND[m.key] ?? m.key; if (seen.has(k)) return false; seen.add(k); return true; }).slice(0, n);
  };
  return {
    best: pick(all.filter((x) => x.p.share >= 0.75).sort((a, b) => b.p.share - a.p.share)),
    worst: pick(all.filter((x) => x.p.share <= 0.25).sort((a, b) => a.p.share - b.p.share)),
  };
}

// ---------- the shape of a ship ----------
export const AXES: { key: string; label: string; of: string[] }[] = [
  { key: "fire", label: "Firepower", of: ["crewed", "missiles"] }, { key: "def", label: "Defence", of: ["shield", "ehpP", "ehpE"] },
  { key: "speed", label: "Speed", of: ["scm", "nav"] }, { key: "turn", label: "Agility", of: ["pitch", "yaw", "roll"] },
  { key: "qt", label: "Quantum", of: ["qspeed", "qrange"] }, { key: "cargo", label: "Cargo", of: ["cargo"] }, { key: "stealth", label: "Stealth", of: ["em", "ir", "cs"] },
];
/** one 0..1 number an axis: the mean of its figures' shares (placeOf). A gun, hold or drive the ship lacks counts as 0;
 *  null = the build has none of the axis' figures for any of these ships */
export function shapeOf(r: ShipRow, peers: ShipRow[]): (number | null)[] {
  return AXES.map((a) => {
    const ms = a.of.map(metric).filter((m) => peers.some((x) => valueOf(m, x) !== null));
    return ms.length ? ms.reduce((t, m) => t + (placeOf(m, r, peers)?.share ?? 0), 0) / ms.length : null;
  });
}

// ---------- ships to compare with ----------
/** ships of one hull line share the first two parts of their id: DRAK_Cutlass_Black, DRAK_Cutlass_Red */
export const familyOf = (id: string) => id.split("_").slice(0, 2).join("_").toLowerCase();
export function family(rows: ShipRow[], r: ShipRow): ShipRow[] {
  return rows.filter((x) => x.id !== r.id && familyOf(x.id) === familyOf(r.id));
}
/** same size and at least one role in common ("Light Freight / Medium Fighter" has two), closest full-crew DPS and hold first */
export function rivals(rows: ShipRow[], r: ShipRow, n = 8): ShipRow[] {
  const roles = (x: ShipRow) => x.role.split("/").map((t) => t.trim().toLowerCase()).filter(Boolean);
  const mine = new Set(roles(r));
  const far = (x: ShipRow) => ["crewed", "shield", "cargo", "scm"].reduce((a, key) => {
    const p = valueOf(metric(key), r) ?? 0, q = valueOf(metric(key), x) ?? 0, top = Math.max(p, q);
    return a + (top > 0 ? Math.abs(p - q) / top : 0);
  }, 0);
  return rows.filter((x) => x.id !== r.id && !x.special && x.size === r.size && familyOf(x.id) !== familyOf(r.id) && roles(x).some((t) => mine.has(t)))
    .map((x) => [far(x), x] as const).sort((a, b) => a[0] - b[0] || a[1].name.localeCompare(b[1].name)).slice(0, n).map(([, x]) => x);
}

// ---------- the list of every ship ----------
export interface Find { q: string; maker: string; size: number | null; special: boolean }
/** every word in the name, id, maker or role; a search also looks through special editions */
export function findShips(rows: ShipRow[], f: Find): ShipRow[] {
  const words = f.q.toLowerCase().split(/\s+/).filter(Boolean);
  return rows.filter((r) => {
    if (r.special && !f.special && !words.length) return false;
    if (f.maker && r.maker !== f.maker) return false;
    if (f.size !== null && r.size !== f.size) return false;
    const hay = `${r.name} ${r.id} ${r.maker} ${r.role}`.toLowerCase();
    return words.every((w) => hay.includes(w));
  });
}

// ---------- address ----------
export const TABS = ["overview", "combat", "loadout", "cargo", "upkeep", "paints", "compare"] as const;
export type Tab = (typeof TABS)[number];
export interface ShipState { /** as the address has it: record id or the RSI site's name; "" = the list */ ship: string; code: string; channel: string; tab: Tab; peers: Peers; /** ships added to the comparison */ add: string[]; /** name of the paint shown, "" = factory look */ paint: string }
export const MAX_ADD = 6;
const ID = /^[A-Za-z0-9_-]{1,80}$/;
const text = (v: string | null) => (v ?? "").trim().slice(0, 80);
export function parseState(search: string): ShipState {
  const q = new URLSearchParams(search), tab = q.get("tab") as Tab;
  return {
    ship: text(q.get("ship")), code: text(q.get("code")), channel: q.get("channel") || "live",
    tab: TABS.includes(tab) ? tab : "overview", peers: q.get("among") === "all" ? "all" : "size",
    add: [...new Set((q.get("with") ?? "").split(",").filter((x) => ID.test(x)))].slice(0, MAX_ADD),
    paint: text(q.get("paint")),
  };
}
export function toQuery(st: ShipState): string {
  const q = new URLSearchParams();
  if (st.ship) q.set("ship", st.ship);
  if (st.code) q.set("code", st.code);
  if (st.channel !== "live") q.set("channel", st.channel);
  if (st.ship && st.tab !== "overview") q.set("tab", st.tab);
  if (st.ship && st.peers !== "size") q.set("among", st.peers);
  if (st.ship && st.add.length) q.set("with", st.add.join(","));
  if (st.ship && st.paint) q.set("paint", st.paint);
  return q.toString().replace(/%2C/g, ",");
}
/** The address can hold the same keys after # instead of ?: a browser does not send that part to the server (RSI+ links
 *  this way). The page then keeps to it. */
export const stateIn = (loc: { search: string; hash: string }): { st: ShipState; hash: boolean } => {
  const hash = /^#(.*&)?(ship|code)=/.test(loc.hash);
  return { st: parseState(hash ? loc.hash.slice(1) : loc.search), hash };
};
/** the end of the address for a state */
export const addressOf = (st: ShipState, hash: boolean): string => { const q = toQuery(st); return q ? `${hash && st.ship ? "#" : "?"}${q}` : ""; };
/** names of the RSI site the shared matcher (../trade/fleet.ts) does not reach, letters and digits only -> record id */
const RSI_NAMES: Record<string, string> = {
  aresion: "CRUS_Starfighter_Ion", aresinferno: "CRUS_Starfighter_Inferno", f7cmsuperhornetheartseekermki: "ANVL_Hornet_F7CM_Heartseeker", mpuvtractor: "ARGO_MPUV_1T", dragonflyblack: "DRAK_Dragonfly", pirategladius: "AEGS_Gladius_PIR",
  m50: "ORIG_m50", c8rpisces: "ANVL_C8R_Pisces",
};
/** the ship an address means: its record id, else the RSI site's name, else its ship code; undefined = not in this build */
export function resolveShip(rows: ShipRow[], ship: string, code = ""): ShipRow | undefined {
  if (!ship && !code) return undefined;
  const also = RSI_NAMES[ship.toLowerCase().replace(/[^a-z0-9]/g, "")];
  const hit = rows.find((r) => r.id === ship) ?? rows.find((r) => r.id === also);
  if (hit) return hit;
  // plain hulls before special editions, so a name both could mean opens the hull
  const [id] = matchFleet([{ name: ship, code }], [...rows.filter((r) => !r.special), ...rows.filter((r) => r.special)]).ids;
  return rows.find((r) => r.id === id);
}

/** where the ship opens in the other pages; pages with no data for it are left out */
export function toolLinks(r: ShipRow, channel: string): { id: string; label: string; href: string; hint: string }[] {
  const ch = channel !== "live" ? `&channel=${encodeURIComponent(channel)}` : "", id = encodeURIComponent(r.id);
  const out = [
    r.ttk && { id: "ttk", label: "Time to kill", href: `./ttk.html?ship=${id}${ch}`, hint: "What it takes to kill this ship" },
    { id: "loadout", label: "Loadout", href: `./loadout.html?ship=${id}${ch}`, hint: "Its slots and what they add up to" },
    r.ttk && { id: "fire", label: "Fire targets", href: `./fire.html?ship=${id}${ch}`, hint: "Which of its components burn" },
    r.ttk && { id: "ordnance", label: "Missiles & CM", href: `./ordnance.html?ship=${id}${ch}`, hint: "Missiles against this ship" },
    r.cargo && { id: "cargo", label: "Cargo grids", href: `./cargo.html?v=${id}${ch}`, hint: "Its hold in 3D" },
    r.cargo && { id: "trade", label: "Trade routes", href: `./trade.html?ship=${id}&scu=${r.cargo.scu}`, hint: "What to haul with it" },
    r.repair && { id: "repair", label: "Repair", href: `./repair.html?set=all&q=${encodeURIComponent(r.name)}${ch}`, hint: "What a field repair takes" },
    r.rrr && { id: "rrr", label: "RRR", href: `./rrr.html?fleet=${id}:1${ch}`, hint: "What a carrier needs to service it" },
  ];
  return out.filter((x) => !!x);
}

/** what public/ship-names.json holds: [record id, name] of every ship with a page */
export function shipNames(L: { build: string; ships: { id: string; name: string }[] }): { build: string; ships: [string, string][] } {
  return { build: L.build, ships: L.ships.filter((s) => !notShip(s.id)).map((s): [string, string] => [s.id, cleanName(s.name)]).sort((a, b) => a[1].localeCompare(b[1])) };
}
