// Rounds where goods may ride past a stop: bought at one place and sold two or more places on, in the room the other
// loads leave ("My ships" on trade.html). plan.ts finds the best circle with every load sold at the next stop; this
// looks for one that earns more when they need not be. Pure: tests/trade_plan.test.ts.
import { flight, limitsOf, perHour, singles, type Ask, type Market, type Pace, type Route, type World } from "./model.ts";

/** a load bought at stop `from` of the circle and sold `legs` flights on, at the latest back at the first stop: a round begins with an empty hold */
export interface Haul { from: number; legs: number; pair: Route; units: number }
export interface Circle { path: string[]; hauls: Haul[] }

/**
 * max c·x with A x <= b, x >= 0 and b >= 0: the simplex method on a dense table. Small problems only (some fifty rows).
 * `rows[j]` = the rows variable j is in, with its factor.
 */
export function simplex(c: number[], rows: [number, number][][], b: number[]): number[] {
  const n = c.length, m = b.length, w = n + m + 1, t = new Float64Array((m + 1) * w), base = Array.from({ length: m }, (_, i) => n + i);
  for (let j = 0; j < n; j++) { for (const [i, f] of rows[j]) t[i * w + j] = f; t[m * w + j] = -c[j]; }
  for (let i = 0; i < m; i++) { t[i * w + n + i] = 1; t[i * w + w - 1] = b[i]; }
  for (let turn = 0; turn < 400; turn++) {
    // the steepest column; after many turns the first one, which cannot go round in circles
    let col = -1, low = -1e-7;
    for (let j = 0; j < w - 1; j++) { const v = t[m * w + j]; if (v < low) { col = j; if (turn > 200) break; low = v; } }
    if (col < 0) break;
    let row = -1, least = Infinity;
    for (let i = 0; i < m; i++) { const a = t[i * w + col]; if (a > 1e-9) { const q = t[i * w + w - 1] / a; if (q < least - 1e-12 || (q <= least + 1e-12 && row >= 0 && base[i] < base[row])) { least = q; row = i; } } }
    if (row < 0) break;
    const d = t[row * w + col];
    for (let j = 0; j < w; j++) t[row * w + j] /= d;
    for (let i = 0; i <= m; i++) {
      const f = t[i * w + col];
      if (i === row || !f) continue;
      for (let j = 0; j < w; j++) { const v = t[row * w + j]; if (v) t[i * w + j] -= f * v; }
    }
    base[row] = col;
  }
  const x = new Array<number>(n).fill(0);
  base.forEach((j, i) => { if (j < n) x[j] = Math.max(0, t[i * w + w - 1]); });
  return x;
}

/** circles kept at each length while they are built up, and how many of those are worked out exactly */
const BEAM = 24, EXACT = 16;

/**
 * Good rounds of 2 to `most` places, the first being where it begins, with goods carried past stops, each with its best load. A circle's load is exact
 * (a linear programme: the hold and the money on every flight, every seller's stock, every buyer's demand), rounded
 * down to whole SCU or boxes. Which circles are looked at is not: they are built up from the best pairs of places, one
 * place at a time, by a quick estimate. The caller works out their fees and time and keeps the best, or its own.
 */
export function carried(m: Market, w: World, ask: Ask, most: number, goal: "hour" | "profit", also: string[][] = []): Circle[] {
  const pace = ask.pace;
  if (!pace) return [];
  const hold = Math.floor(ask.scu), whole = Math.max(1, ask.need?.box ?? 0);
  if (hold < whole) return [];
  // the best pair of terminals for each commodity between two places
  const ids: string[] = [], ix = new Map<string, number>(), sys: string[] = [];
  const place = (r: { id: string; sys: string }) => { let i = ix.get(r.id); if (i === undefined) { ix.set(r.id, (i = ids.length)); ids.push(r.id); sys.push(r.sys); } return i; };
  const best = new Map<string, Route>();
  for (const r of singles(m, w, { ...ask, from: "", to: "" })) {
    if (ask.commodity && r.commodity.toLowerCase() !== ask.commodity.toLowerCase()) continue;
    const k = `${r.at!.id}>${r.to!.id}>${r.commodity}`, was = best.get(k);
    if (!was || r.profit / r.units > was.profit / was.units) best.set(k, r);
  }
  type Good = { r: Route; gain: number; cost: number; stock: number; demand: number; b: string; s: string };
  const n0 = [...best.values()]; for (const r of n0) { place(r.at!); place(r.to!); }
  const n = ids.length, goods: Good[][] = Array.from({ length: n * n }, () => []);
  const boxFee = (pace.handling?.fee !== undefined ? pace.handling.box["32"]?.[2] ?? 0 : 0) / 32;
  for (const r of n0) {
    const gain = r.profit / r.units - boxFee, l = limitsOf(r.buy, r.sell, ask);
    if (gain > 0) goods[ix.get(r.at!.id)! * n + ix.get(r.to!.id)!].push({ r, gain, cost: r.cost / r.units, stock: Math.min(hold, l.stock), demand: Math.min(hold, l.demand), b: `${r.buy.c}:${r.buy.t}`, s: `${r.sell.c}:${r.sell.t}` });
  }
  for (const g of goods) g.sort((x, y) => y.gain - x.gain);
  const flown = new Float64Array(n * n).fill(-1);
  const fly = (a: number, b: number) => {
    const k = a * n + b;
    if (flown[k] === -1) {
      const d = w.hops ? undefined : w.dist(ids[a], ids[b]), h = w.hops ? w.hops(ids[a], ids[b]) : d !== undefined ? { legs: [d], jumps: 0 } : undefined;
      const t = h ? flight(h, pace) : Infinity;
      flown[k] = (ask.stay && sys[a] !== sys[b]) || (ask.legMax && t > ask.legMax * 60) ? Infinity : t;
    }
    return flown[k];
  };
  const secs = (p: number[]) => p.reduce((a, x, i) => a + fly(x, p[(i + 1) % p.length]) + pace.stop + (pace.handling ? pace.handling.load + pace.handling.unload : 0), 0);
  /** a load by the goods that gain most for each flight they take room on: near the best, and quick */
  const rough = (p: number[]) => {
    const k = p.length, list: { g: Good; i: number; legs: number; per: number }[] = [];
    for (let i = 0; i < k; i++) for (let legs = 1; legs < k && i + legs <= k; legs++) for (const g of goods[p[i] * n + p[(i + legs) % k]]) list.push({ g, i, legs, per: g.gain / legs });
    list.sort((x, y) => y.per - x.per);
    const room = new Array<number>(k).fill(hold), left = new Map<string, number>();
    let sum = 0;
    for (const { g, i, legs } of list) {
      let u = Math.min(left.get(`b${g.b}`) ?? g.stock, left.get(`s${g.s}`) ?? g.demand);
      for (let x = 0; x < legs; x++) u = Math.min(u, room[i + x]);
      if (u <= 0) continue;
      for (let x = 0; x < legs; x++) room[i + x] -= u;
      left.set(`b${g.b}`, (left.get(`b${g.b}`) ?? g.stock) - u); left.set(`s${g.s}`, (left.get(`s${g.s}`) ?? g.demand) - u);
      sum += u * g.gain;
    }
    return sum;
  };
  const worth = (p: number[]) => { const t = secs(p); return t === Infinity ? -Infinity : goal === "hour" ? perHour(rough(p), t)! : rough(p); };
  const exact = (p: number[]): Circle | undefined => {
    const k = p.length, vars: { g: Good; i: number; legs: number }[] = [], c: number[] = [], rows: [number, number][][] = [], b: number[] = new Array(k).fill(hold), row = new Map<string, number>();
    const money = ask.budget > 0 ? k : 0;
    for (let i = 0; i < money; i++) b.push(ask.budget / 1000);
    const limit = (key: string, v: number) => { let r = row.get(key); if (r === undefined) { row.set(key, (r = b.length)); b.push(v); } return r; };
    for (let i = 0; i < k; i++) for (let legs = 1; legs < k && i + legs <= k; legs++) for (const g of goods[p[i] * n + p[(i + legs) % k]]) {
      const r: [number, number][] = [[limit(`b${g.b}`, g.stock), 1], [limit(`s${g.s}`, g.demand), 1]];
      for (let x = 0; x < legs; x++) { r.push([i + x, 1]); if (money) r.push([k + i + x, g.cost / 1000]); }
      vars.push({ g, i, legs }); c.push(g.gain); rows.push(r);
    }
    if (!vars.length) return undefined;
    const hauls = simplex(c, rows, b).map((x, j): Haul => { const u = Math.floor(x + 1e-6); return { from: vars[j].i, legs: vars[j].legs, pair: vars[j].g.r, units: u - (u % whole) }; }).filter((h) => h.units > 0);
    return hauls.length ? { path: p.map((i) => ids[i]), hauls } : undefined;
  };
  const must = [ask.from, ask.to].filter((x): x is string => !!x).map((x) => ix.get(x));
  if (must.includes(undefined)) return [];
  const first = ask.from ? ix.get(ask.from) : undefined;
  const seen = new Set<string>(), found: Circle[] = [];
  let beam: { p: number[]; v: number }[] = [];
  const offer = (list: { p: number[]; v: number }[], p: number[]) => {
    const id = p.join(">");
    if (seen.has(id) || (first !== undefined && p[0] !== first)) return;
    seen.add(id);
    const v = worth(p);
    if (v > 0) list.push({ p, v });
  };
  for (let size = 2; size <= Math.min(most, n); size++) {
    const next: { p: number[]; v: number }[] = [];
    if (size === 2) { for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) if (a !== b && (goods[a * n + b].length || goods[b * n + a].length) && must.every((x) => x === a || x === b)) offer(next, [a, b]); }
    else for (const { p } of beam) for (let x = 0; x < n; x++) if (!p.includes(x)) for (let i = 0; i <= p.length; i++) offer(next, [...p.slice(0, i), x, ...p.slice(i)]);
    next.sort((x, y) => y.v - x.v);
    for (const { p } of next.slice(0, EXACT)) { const got = exact(p); if (got) found.push(got); }
    beam = next.slice(0, BEAM);
  }
  for (const path of also) { const p = path.map((id) => ix.get(id)); if (p.every((x): x is number => x !== undefined)) { const got = exact(p); if (got) found.push(got); } }
  // a place asked for by name is one of trade
  return found.filter((f) => f.hauls.some((h) => h.from === 0) && (!ask.to || f.hauls.some((h) => f.path[(h.from + h.legs) % f.path.length] === ask.to)));
}
