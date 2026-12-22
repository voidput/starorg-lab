// Hauling route (hauling.html): the order to fly a set of contracts in. Ported from the StarOrg portal's cargo
// optimizer (a greedy nearest-next walk under the hold's capacity), with distances from the game map (public/map.json)
// instead of a distance table, and the shortest order outright when the list is small. Pure: tests/hauling.test.ts.
import { anchorOf, type Index, type Loc } from "../map/data.ts";
import type { Contract } from "./model.ts";

export interface Place { name: string; id: string; sys: string; dock: boolean; /** "Hurston", "Stanton" ... */ where: string; /** other systems with a place of this name */ also: string[] }
export interface Atlas {
  /** one per name (the one shown in the pickers) */
  places: Place[];
  /** a name's place, by its exact (any case) or squashed spelling ("Area 18" is Area18); the shown one of a shared name */
  find: (name: string) => Place | undefined;
  /** of the places sharing `name`, the one nearest to `from` ("Pyro Gateway" from Everus Harbor is Stanton's) */
  near: (name: string, from?: string) => Place | undefined;
  /** metres between two names: of places sharing a name, the nearest pair */
  dist: (a: string, b: string) => number | undefined;
}

const HAUL_KINDS = new Set(["station", "outpost", "lz", "poi", "gateway", "lagrange"]);
/** of places sharing a name in different systems, the one shown: where most hauling is */
const SYS_ORDER = ["Stanton", "Pyro", "Nyx"];
const key = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();
const squash = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
const gap = (a: readonly number[], b: readonly number[]) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const rank = (p: Place) => (p.dock ? 0 : 10) + (SYS_ORDER.includes(p.sys) ? SYS_ORDER.indexOf(p.sys) : SYS_ORDER.length);

/** a pair of names is one place: the same spelling, or both found as the same place */
export function samePlace(atlas: Atlas, a: string, b: string): boolean {
  if (key(a) === key(b)) return true;
  const x = atlas.find(a), y = atlas.find(b);
  return !!x && x === y;
}

/**
 * The places a contract can name and the distance between any two, from the map index. Same system: the straight
 * line between their positions (a place without one of its own stands at its body). Across systems: to the gateway
 * of the other system, plus from that system's gateway back; the jump itself counts as nothing. undefined when a
 * place is unknown or no gateway links the systems. Every place of a shared name is kept ("Pyro Gateway" is in
 * Stanton and in Nyx): a distance takes the nearest pair.
 */
export function atlasOf(ix: Index): Atlas {
  const dockAm = new Set(ix.D.amenities.flatMap((a, i) => (/Loading Dock/i.test(a) ? [i] : [])));
  const posOf = (l: Loc) => { const a = anchorOf(ix, l.id); return a ? ix.world.get(a.id) : undefined; };
  const all = new Map<string, Place[]>(), sq = new Map<string, string>();
  for (const l of ix.D.locations) {
    if (!HAUL_KINDS.has(l.k) || !posOf(l)) continue;
    const parent = l.p ? ix.byId.get(l.p) : undefined;
    const k = key(l.n);
    const list = all.get(k) ?? [];
    list.push({ name: l.n, id: l.id, sys: l.s, dock: !!l.am?.some((a) => dockAm.has(a)), where: parent && parent.k !== "star" ? parent.n : l.s, also: [] });
    all.set(k, list);
    if (!sq.has(squash(l.n))) sq.set(squash(l.n), k);
  }
  const places: Place[] = [];
  for (const list of all.values()) {
    // the shown one first: with a loading dock (the one a contract means), then by system
    list.sort((a, b) => rank(a) - rank(b));
    list[0].also = [...new Set(list.map((p) => p.sys))].filter((s) => s !== list[0].sys);
    places.push(list[0]);
  }
  places.sort((a, b) => a.name.localeCompare(b.name, "en", { numeric: true }));
  const named = (n: string) => all.get(key(n)) ?? all.get(sq.get(squash(n)) ?? "\0") ?? [];
  /** the gateway in system `from` that leads to system `to` ("Pyro Gateway" in Stanton) */
  const gates = new Map<string, readonly number[] | null>();
  const gate = (from: string, to: string) => {
    const k = `${from}>${to}`;
    if (!gates.has(k)) {
      const g = ix.D.locations.find((l) => l.s === from && l.k === "gateway" && l.n.toLowerCase().startsWith(to.toLowerCase()));
      gates.set(k, (g && posOf(g)) ?? null);
    }
    return gates.get(k) ?? undefined;
  };
  const one = (A: Place, B: Place) => {
    if (A.id === B.id) return 0;
    const pa = posOf(ix.byId.get(A.id)!)!, pb = posOf(ix.byId.get(B.id)!)!;
    if (A.sys === B.sys) return gap(pa, pb);
    const ga = gate(A.sys, B.sys), gb = gate(B.sys, A.sys);
    return ga && gb ? gap(pa, ga) + gap(gb, pb) : undefined;
  };
  /** the nearest pair of the two names' places, kept: a route asks for the same pairs over and over */
  const pairs = new Map<string, { d: number; a: Place; b: Place } | null>();
  const pair = (a: string, b: string) => {
    const k = `${key(a)}\n${key(b)}`;
    if (!pairs.has(k)) {
      let best: { d: number; a: Place; b: Place } | null = null;
      for (const A of named(a)) for (const B of named(b)) { const d = one(A, B); if (d !== undefined && (!best || d < best.d)) best = { d, a: A, b: B }; }
      pairs.set(k, best);
    }
    return pairs.get(k);
  };
  return {
    places,
    find: (n) => named(n)[0],
    near: (n, from) => (from && pair(from, n)?.b) || named(n)[0],
    dist: (a, b) => pair(a, b)?.d,
  };
}

export interface Stop {
  /** "contract/delivery/action": what a tick in the checklist is kept under */
  key: string;
  location: string;
  action: "pickup" | "dropoff";
  contract: string; delivery: string;
  scu: number; resource: string;
  /** where a pickup is bound for */
  to?: string;
  /** metres flown to get here from the stop before (0 at the same place; undefined = a place the map does not know) */
  leg?: number;
  /** SCU in the hold after this step */
  load: number;
}
export interface LeftOut { contract: string; delivery: string; scu: number; resource: string; pickup: string; dropoff: string; why: "too big" | "no dock" | "no place" }
export interface Route {
  stops: Stop[];
  /** places visited in order (a run of steps at one place is one visit) */
  visits: number;
  /** metres, over the legs the map knows */
  dist: number;
  /** legs to or from a place the map does not know */
  unknownLegs: number;
  peak: number;
  /** deliveries the route could not take, and why */
  left: LeftOut[];
}

/** score of a leg the map cannot measure: beyond any real one, so known places come first */
const FAR = 1e15;
/** deliveries up to which the shortest order is searched outright (3^n states: 6,561 at 8, a few ms) */
export const EXACT_MAX = 8;

/**
 * The order to fly the deliveries in, under the hold rule (a drop-off only of cargo on board, a pickup only if it
 * fits). Up to EXACT_MAX deliveries: the shortest order, searched outright. More: a greedy walk, from where the ship is
 * the nearest allowed step, at equal distance a drop-off first (it frees the hold), so all the work at one place is
 * done in one visit; good, not proven best (it can take on cargo for another system because it is at hand, then has
 * to fly there). The portal put any drop-off before any pickup however far it was, which flies past pickups on the
 * way. Deliveries that can never be flown (bigger than the hold, no name, a place without a loading dock when one is
 * asked for) are left out and listed.
 */
export function planRoute(contracts: readonly Contract[], capacity: number, atlas: Atlas, opts: { dock?: boolean; start?: string } = {}): Route {
  const cap = capacity > 0 ? capacity : 0; // NaN and below zero: nothing fits
  const left: LeftOut[] = [];
  /** leg: the delivery's place in the list, so two deliveries with the same ids (an unclean list) are still two;
   *  todo[2 * leg] is its pickup, todo[2 * leg + 1] its drop-off */
  interface Todo { stop: Omit<Stop, "leg" | "load">; leg: number }
  const todo: Todo[] = [];
  const dockOk = (name: string) => !opts.dock || !!atlas.find(name)?.dock;
  for (const c of contracts) for (const d of c.deliveries) {
    const base = { contract: c.id, delivery: d.id, scu: d.scu, resource: d.resource };
    const why = !d.pickup.trim() || !d.dropoff.trim() ? "no place" : !(d.scu <= cap) ? "too big" : !dockOk(d.pickup) || !dockOk(d.dropoff) ? "no dock" : null;
    if (why) { left.push({ ...base, pickup: d.pickup, dropoff: d.dropoff, why }); continue; }
    const leg = todo.length / 2, k = `${c.id}/${d.id}`;
    todo.push({ leg, stop: { ...base, key: `${k}/pickup`, location: d.pickup, action: "pickup", to: d.dropoff } });
    todo.push({ leg, stop: { ...base, key: `${k}/dropoff`, location: d.dropoff, action: "dropoff" } });
  }
  const start = opts.start?.trim() ?? "";
  const same = (a: string, b: string) => samePlace(atlas, a, b);
  const cost = (a: string, b: string) => (same(a, b) ? 0 : atlas.dist(a, b) ?? FAR);
  const order = todo.length / 2 <= EXACT_MAX ? shortest(todo, cap, start, cost) : greedy(todo, cap, start || todo[0]?.stop.location || "", cost);

  const stops: Stop[] = [];
  let here = start || order[0]?.stop.location || "", load = 0, peak = 0, dist = 0, unknownLegs = 0, visits = 0;
  for (const t of order) {
    const moved = !same(here, t.stop.location);
    const leg = moved ? atlas.dist(here, t.stop.location) : 0;
    if (moved || !stops.length) visits++;
    if (moved) { if (leg === undefined) unknownLegs++; else dist += leg; here = t.stop.location; }
    load += t.stop.action === "pickup" ? t.stop.scu : -t.stop.scu;
    peak = Math.max(peak, load);
    stops.push({ ...t.stop, leg, load });
  }
  return { stops, visits, dist, unknownLegs, peak, left };
}

type Cost = (a: string, b: string) => number;
interface Step { stop: { location: string; action: "pickup" | "dropoff"; scu: number }; leg: number }

function greedy<T extends Step>(todo: readonly T[], cap: number, here: string, cost: Cost): T[] {
  const order: T[] = [], done = new Set<T>(), aboard = new Set<number>();
  let load = 0;
  while (done.size < todo.length) {
    let best: T | null = null, bestScore = Infinity;
    for (const t of todo) {
      if (done.has(t)) continue;
      if (t.stop.action === "dropoff" ? !aboard.has(t.leg) : load + t.stop.scu > cap) continue;
      // twice the distance, one less for a drop-off: the nearest wins, a drop-off breaks a tie
      const score = 2 * cost(here, t.stop.location) - (t.stop.action === "dropoff" ? 1 : 0);
      if (score < bestScore) { bestScore = score; best = t; }
    }
    if (!best) break;
    here = best.stop.location;
    if (best.stop.action === "pickup") { load += best.stop.scu; aboard.add(best.leg); } else { load -= best.stop.scu; aboard.delete(best.leg); }
    done.add(best); order.push(best);
  }
  return order;
}

/** the shortest allowed order: a search over (what is picked up / dropped of each delivery, where the ship is). With
 *  no start the first pickup is free. Each step moves one delivery on (digit 0 -> 1 -> 2 in base 3), so the states
 *  can be walked in numeric order. */
function shortest<T extends Step>(todo: readonly T[], cap: number, start: string, cost: Cost): T[] {
  const n = todo.length / 2, P = 2 * n;
  if (!n) return [];
  const pow = [1];
  for (let i = 1; i <= n; i++) pow.push(pow[i - 1] * 3);
  const S = pow[n];
  const at = todo.map((t) => t.stop.location);
  const m = new Float64Array(P * P);
  // a metre more per move: of orders of one length, the one with fewer stops
  for (let a = 0; a < P; a++) for (let b = 0; b < P; b++) { const c = a === b ? 0 : cost(at[a], at[b]); m[a * P + b] = c && c + 1; }
  const best = new Float64Array(S * P).fill(Infinity), from = new Int32Array(S * P).fill(-1);
  for (let i = 0; i < n; i++) if (todo[2 * i].stop.scu <= cap) best[pow[i] * P + 2 * i] = start ? cost(start, at[2 * i]) : 0;
  const digit = new Uint8Array(n);
  for (let s = 1; s < S; s++) {
    let load = 0;
    for (let i = 0, v = s; i < n; i++, v = Math.floor(v / 3)) { digit[i] = v % 3; if (digit[i] === 1) load += todo[2 * i].stop.scu; }
    for (let p = 0; p < P; p++) {
      const here = best[s * P + p];
      if (here === Infinity) continue;
      for (let j = 0; j < n; j++) {
        const d = digit[j];
        if (d === 2 || (d === 0 && load + todo[2 * j].stop.scu > cap)) continue;
        const q = 2 * j + d, t = s + pow[j], c = here + m[p * P + q];
        if (c < best[t * P + q]) { best[t * P + q] = c; from[t * P + q] = s * P + p; }
      }
    }
  }
  let end = -1, top = Infinity;
  for (let p = 0; p < P; p++) if (best[(S - 1) * P + p] < top) { top = best[(S - 1) * P + p]; end = (S - 1) * P + p; }
  if (end < 0) return [];
  const order: T[] = [];
  for (let k = end; k >= 0; k = from[k]) order.push(todo[k % P]);
  return order.reverse();
}
