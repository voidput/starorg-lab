// Mining and resources page, the Planets tab: what spawns on each body and belt, by biome. Data: "planets" of
// public/resources(-ptu).json (scripts/mining_planets.py). Pure parts only: node tests import this.

export type SpawnKind = "ship" | "vehicle" | "hand" | "plant";
export const SPAWN_KINDS: readonly { id: SpawnKind; label: string; hint: string }[] = [
  { id: "ship", label: "Ship-mined", hint: "Rocks mined with a ship" },
  { id: "vehicle", label: "ROC-mined", hint: "Gems mined with a ROC or other ground vehicle" },
  { id: "hand", label: "Hand-mined", hint: "Gems mined with a multi-tool" },
  { id: "plant", label: "Plants and pick-ups", hint: "Picked up by hand" },
];

export interface Spawn {
  k: SpawnKind; n: string;
  /** mineral id (Mining tab) or resource id (plants) */
  m?: string; r?: string;
  /** ids of the other minerals in the rock */
  with: string[];
  tier?: string;
  /** scanner signature of one rock, mean rocks per patch (estimate) */
  sig: number | null; patch: number | null;
  /** share of this kind's spawns on the body, 0..1; null where the planet's file gives densities instead */
  share: number | null;
}
export interface Biome {
  n: string;
  /** scenery the area is made of */
  look: string[];
  /** multiplier for everything here, then per row [row, multiplier]; rows not named: as elsewhere */
  all: number; x: [number, number][];
  /** ground rules (Nyx I): [row, density] of what spawns here; nothing else does */
  d: [number, number][] | null;
}
export interface Planet {
  id: string; name: string; sys: string | null; type: string;
  /** areas: biomes change the chances; ground: every spawn is tied to a ground; null: the files give no biome rule */
  rules: "areas" | "ground" | null;
  land: string[]; rows: Spawn[]; biomes: Biome[];
}

type Loose = Record<string, unknown>;
const obj = (x: unknown): x is Loose => !!x && typeof x === "object" && !Array.isArray(x);
const arr = (x: unknown): unknown[] => (Array.isArray(x) ? x : []);
const str = (x: unknown): x is string => typeof x === "string" && x !== "";
const numOr = (x: unknown): number | null => (typeof x === "number" && Number.isFinite(x) ? x : null);

/** the baked list with broken entries dropped; row numbers a biome names must exist */
export function normalizePlanets(j: unknown): Planet[] {
  return arr(j).filter((p): p is Loose => obj(p) && str(p.id) && str(p.name)).map((p) => {
    // biomes name rows by position, so a broken row keeps its place as a nameless one and is never shown
    const rows: Spawn[] = arr(p.rows).map((r0) => {
      const r = obj(r0) ? r0 : {};
      const k = SPAWN_KINDS.find((x) => x.id === r.k)?.id;
      return {
        k: k ?? "ship", n: k && str(r.n) ? r.n : "", m: str(r.m) ? r.m : undefined, r: str(r.r) ? r.r : undefined, with: arr(r.with).filter(str),
        tier: str(r.tier) ? r.tier : undefined, sig: numOr(r.sig), patch: numOr(r.patch), share: numOr(r.share),
      };
    });
    const pairs = (x: unknown) => arr(x).filter((c): c is [number, number] =>
      Array.isArray(c) && Number.isInteger(c[0]) && !!rows[c[0] as number]?.n && numOr(c[1]) !== null);
    const rules = p.rules === "areas" || p.rules === "ground" ? p.rules : null;
    return {
      id: p.id as string, name: p.name as string, sys: str(p.sys) ? p.sys : null, type: str(p.type) ? p.type : "", rules,
      land: arr(p.land).filter(str), rows,
      biomes: rules ? arr(p.biomes).filter((b): b is Loose => obj(b) && str(b.n)).map((b) => ({
        n: b.n as string, look: arr(b.look).filter(str), all: numOr(b.all) ?? 1, x: pairs(b.x), d: rules === "ground" ? pairs(b.d) : null,
      })) : [],
    };
  });
}

/** One spawn in one biome. `x`: times the chance elsewhere on the body; `d`: the planet file's density. */
export interface Here { i: number; s: Spawn; x: number; d: number | null }

/** what spawns in a biome, in the body's row order */
export function spawnsIn(p: Planet, b: Biome): Here[] {
  if (b.d) return b.d.map(([i, d]) => ({ i, s: p.rows[i], x: 1, d }));
  const mult = new Map(b.x);
  return p.rows.map((s, i) => ({ i, s, x: b.all * (mult.get(i) ?? 1), d: null })).filter((h) => h.s.n && h.x > 0);
}
/** what the biome stops: rows of the body that do not spawn there (area rules only) */
export function missingIn(p: Planet, b: Biome): Spawn[] {
  const here = new Set(spawnsIn(p, b).map((h) => h.i));
  return b.d ? [] : p.rows.filter((s, i) => s.n && !here.has(i));
}
/** "no ship-mined rocks" reads better than four names: whole kinds missing, then the single ones left */
export function missingText(p: Planet, b: Biome): string {
  const gone = missingIn(p, b), out: string[] = [];
  if (gone.length && gone.length === p.rows.filter((s) => s.n).length) return "everything";
  for (const k of SPAWN_KINDS) {
    const of = gone.filter((s) => s.k === k.id);
    if (!of.length) continue;
    if (of.length > 1 && of.length === p.rows.filter((s) => s.n && s.k === k.id).length) out.push(`all ${k.label.toLowerCase().replace("roc", "ROC")}`);
    else out.push(...of.map((s) => shortName(s.n)));
  }
  return out.join(", ");
}

/** "Agricium (Ore)" -> "Agricium", "Raw Ice" -> "Ice" */
export const shortName = (n: string): string => n.replace(/\s*\((Ore|Raw|R)\)\s*$/i, "").replace(/^Raw\s+/i, "");
export const timesText = (x: number): string => `×${Number(x.toFixed(2))}`;

/** Where one row spawns best, for the table: biome names, or "" when the files give no rule for it. */
export function bestIn(p: Planet, i: number): string {
  if (p.rules === "ground") {
    const at = p.biomes.flatMap((b) => (b.d ?? []).filter((c) => c[0] === i).map((c) => ({ n: b.n, v: c[1] })));
    const top = Math.max(0, ...at.map((a) => a.v));
    return at.filter((a) => a.v === top).map((a) => a.n).join(", ");
  }
  const at = p.biomes.map((b) => ({ n: b.n, v: spawnsIn(p, b).find((h) => h.i === i)?.x ?? 0 }));
  const more = at.filter((a) => a.v > 1).sort((a, b) => b.v - a.v);
  if (more.length) return more.map((a) => `${a.n} ${timesText(a.v)}`).join(", ");
  const none = at.filter((a) => a.v === 0).map((a) => a.n);
  return none.length ? `not in ${none.join(", ")}` : "";
}

// ---------------------------------------------------------------- search
/** Most rocks one scanned signature is read as (the Codex app's rule: a cluster shows the sum of its rocks). */
export const MAX_ROCKS = 30;
/** a search that is a scanner number: "3885", "12,840" */
export function signatureOf(q: string): number | null {
  const t = q.trim().replace(/[,\s]/g, "");
  return /^\d{4,6}$/.test(t) ? Number(t) : null;
}
/** how many rocks of `s` add up to the scanned number, null when none do */
export function rocksFor(s: Spawn, scan: number): number | null {
  if (!s.sig || scan % s.sig) return null;
  const c = scan / s.sig;
  return c >= 1 && c <= MAX_ROCKS ? c : null;
}
const fold = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/** a row the search names, or whose signature adds up to the number searched */
export function rowMatches(s: Spawn, q: string): boolean {
  const scan = signatureOf(q);
  if (scan !== null) return rocksFor(s, scan) !== null;
  const ws = fold(q).split(/\s+/).filter(Boolean);
  return ws.length > 0 && ws.every((w) => fold(s.n).includes(w));
}
/** bodies the search and the system chips leave: by name, biome, or something that spawns there */
export function filterPlanets(ps: Planet[], f: { q: string; sys: string[] }, skip: "" | "sys" = ""): Planet[] {
  const ws = signatureOf(f.q) === null ? fold(f.q).split(/\s+/).filter(Boolean) : [];
  return ps.filter((p) => {
    if (skip !== "sys" && f.sys.length && !(p.sys && f.sys.includes(p.sys))) return false;
    if (!f.q.trim()) return true;
    if (p.rows.some((s) => s.n && rowMatches(s, f.q))) return true;
    const text = fold([p.name, p.sys ?? "", p.type, ...p.biomes.map((b) => b.n)].join(" "));
    return ws.length > 0 && ws.every((w) => text.includes(w));
  });
}
/** bodies in the order of the picker: planets and moons per system, belts after them */
export function planetGroups(ps: Planet[]): { label: string; rows: Planet[] }[] {
  const out = new Map<string, Planet[]>();
  for (const p of ps) {
    const k = p.type === "Belt" ? "Belts and asteroid fields" : p.sys ?? "Other";
    out.set(k, [...(out.get(k) ?? []), p]);
  }
  return [...out].map(([label, rows]) => ({ label, rows })).sort((a, b) => Number(a.label.startsWith("Belts")) - Number(b.label.startsWith("Belts")));
}
