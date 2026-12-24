// What a surface site can be looted for and which board contracts can pick it: public/map-site-loot.json, baked by
// scripts/build_map_site_loot.py. A slot is a place in the site where something spawns. Pure (tests/map_loot.test.ts).

/** a fixed item of a pool: [name, share of the pool 0..1, ship component type, component size] */
export type LootItem = [name: string, share: number, type?: string, size?: number];
export interface LootConfig {
  n: string;
  /** rarity */
  r?: string;
  /** chance a slot of this kind is filled, when under 1 */
  p?: number;
  /** items a slot picks one of */
  it?: LootItem[];
  /** kinds of item a container rolls from, most weight first */
  k?: string[];
  /** the building all its slots are in */
  w?: string;
}
export interface SiteContract { id: string; title: string; giver: string; scope: string }
export interface LootBody { factions: { n: string; h?: string }[]; configs: LootConfig[]; contracts: SiteContract[]; lists: number[][]; sites: Map<string, SiteLoot> }
export interface LootMeta { build: string; channel: string; bodies: Map<string, LootBody> }
export interface SiteLoot {
  /** loot slots: config and how many the site has */
  slots: { c: LootConfig; n: number }[];
  holder?: { n: string; h?: string };
  contracts: SiteContract[];
}

const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const str = (v: unknown): string | undefined => (typeof v === "string" && v ? v : undefined);
const isItem = (v: unknown): v is LootItem => Array.isArray(v) && typeof v[0] === "string" && typeof v[1] === "number" && v[1] >= 0 && v[1] <= 1;

/** raw JSON -> lookup by body and site; null when it is not that file. Rows that point nowhere are dropped. */
export function parseLoot(raw: unknown): LootMeta | null {
  const R = obj(raw);
  if (!str(R.build) || !R.bodies) return null;
  const bodies = new Map<string, LootBody>();
  for (const [bid, v] of Object.entries(obj(R.bodies))) {
    const b = obj(v);
    const factions = arr(b.factions).map((f) => ({ n: str(obj(f).n) ?? "", h: str(obj(f).h) }));
    const configs = arr(b.configs).map((x): LootConfig => {
      const c = obj(x);
      return { n: str(c.n) ?? "", r: str(c.r), p: typeof c.p === "number" ? c.p : undefined, it: Array.isArray(c.it) ? c.it.filter(isItem) : undefined, k: Array.isArray(c.k) ? c.k.filter((k): k is string => typeof k === "string") : undefined, w: str(c.w) };
    });
    const contracts = arr(b.contracts).map((x): SiteContract => { const c = arr(x); return { id: str(c[0]) ?? "", title: str(c[1]) ?? "", giver: str(c[2]) ?? "", scope: str(c[3]) ?? "" }; });
    const lists = arr(b.lists).map((l) => arr(l).filter((i): i is number => typeof i === "number" && !!contracts[i]?.id));
    // sites with the same contracts share one array
    const picked = lists.map((l) => l.map((i) => contracts[i]));
    const sites = new Map<string, SiteLoot>();
    for (const [sid, sv] of Object.entries(obj(b.sites))) {
      const s = obj(sv), l = arr(s.l) as number[], slots: SiteLoot["slots"] = [];
      for (let i = 0; i + 1 < l.length; i += 2) if (configs[l[i]]?.n && l[i + 1] > 0) slots.push({ c: configs[l[i]], n: l[i + 1] });
      const holder = typeof s.f === "number" ? factions[s.f] : undefined;
      sites.set(sid, { slots, holder: holder?.n ? holder : undefined, contracts: (typeof s.m === "number" && picked[s.m]) || [] });
    }
    bodies.set(bid, { factions, configs, contracts, lists, sites });
  }
  return { build: str(R.build)!, channel: str(R.channel) ?? "", bodies };
}

const isComponent = (c: LootConfig) => !!c.it?.some((i) => i[2]);

export interface ComponentRow { name: string; type: string; size: number; rarity: string; /** chance in one slot of its pool */ perSlot: number; /** chance that at least one of the site's slots holds it */ any: number }
export interface ComponentPool { size: number; rarity: string; slots: number; where?: string; rows: ComponentRow[] }

/** ship component pools of a site, small and common first, with the odds of each component */
export function componentPools(l: SiteLoot | undefined): ComponentPool[] {
  const order = ["Common", "Uncommon", "Rare", "Legendary"];
  return (l?.slots ?? []).filter((s) => isComponent(s.c)).map(({ c, n }) => {
    const fill = c.p ?? 1, items = (c.it ?? []).filter((i) => i[2]);
    const rows = items.map((i): ComponentRow => ({
      name: i[0], type: i[2]!, size: i[3] ?? 0, rarity: c.r ?? "", perSlot: fill * i[1],
      // each slot draws on its own
      any: 1 - (1 - fill * i[1]) ** n,
    }));
    return { size: items[0]?.[3] ?? 0, rarity: c.r ?? "", slots: n, where: c.w, rows };
  }).sort((a, b) => a.size - b.size || order.indexOf(a.rarity) - order.indexOf(b.rarity));
}
export const componentSlots = (l: SiteLoot | undefined): number => (l?.slots ?? []).reduce((a, s) => a + (isComponent(s.c) ? s.n : 0), 0);

export interface LootGroup { label: string; n: number; /** slots by rarity */ rarity: [string, number][]; /** what is in it: names, with a chance per filled slot for fixed items */ has: { n: string; p?: number }[]; p?: number }

/** every slot that is not a ship component, by what it is ("Weapons", "Medical", "Weapon racks", ...), most first */
export function lootGroups(l: SiteLoot | undefined): LootGroup[] {
  const m = new Map<string, { n: number; rarity: Map<string, number>; has: Map<string, number>; fixed: boolean; p?: number }>();
  for (const { c, n } of l?.slots ?? []) {
    if (isComponent(c)) continue;
    const g = groupLabel(c.n);
    let e = m.get(g);
    if (!e) m.set(g, (e = { n: 0, rarity: new Map(), has: new Map(), fixed: !!c.it?.length, p: c.p }));
    e.n += n;
    if (c.r) e.rarity.set(c.r, (e.rarity.get(c.r) ?? 0) + n);
    for (const i of c.it ?? []) e.has.set(i[0], (e.has.get(i[0]) ?? 0) + i[1] * n);
    for (const k of c.k ?? []) if (!e.has.has(k)) e.has.set(k, 0);
  }
  return [...m].map(([label, e]) => {
    const has = [...e.has].map(([n, w]) => (e.fixed ? { n, p: w / e.n } : { n }));
    if (e.fixed) has.sort((a, b) => (b.p ?? 0) - (a.p ?? 0));
    return { label, n: e.n, rarity: [...e.rarity].sort((a, b) => b[1] - a[1]), has, p: e.p };
  }).sort((a, b) => b.n - a.n || a.label.localeCompare(b.label));
}
function groupLabel(n: string): string {
  if (/DoorAccessKeycard/i.test(n)) return "Door keycards";
  if (/^Weapons Rack/i.test(n)) return "Weapon racks";
  if (/^Loose Commodity/i.test(n)) return "Loose commodities";
  const w = n.split(" ")[0];
  return ({ Generic: "Mixed containers", Weapons: "Weapon boxes", Medical: "Medical boxes", Armour: "Armour boxes", Personal: "Personal storage", Food: "Food boxes", Repair: "Repair boxes", Mining: "Mining boxes", Salvageable: "Ship debris to salvage", Harvestables: "Harvestable boxes", Plant: "Plants" } as Record<string, string>)[w] ?? n;
}

/** contracts by giver, most first; the same title in several variants is one row that opens the first of them */
export function contractsByGiver(cs: SiteContract[]): { giver: string; rows: { id: string; title: string; scopes: string[]; n: number }[] }[] {
  const m = new Map<string, Map<string, { id: string; title: string; scopes: string[]; n: number }>>();
  for (const c of cs) {
    const g = c.giver || "Notice boards and others";
    let rows = m.get(g);
    if (!rows) m.set(g, (rows = new Map()));
    const r = rows.get(c.title);
    if (!r) rows.set(c.title, { id: c.id, title: c.title, scopes: [c.scope], n: 1 });
    else { r.n++; if (!r.scopes.includes(c.scope)) r.scopes.push(c.scope); }
  }
  return [...m].map(([giver, rows]) => ({ giver, rows: [...rows.values()].sort((a, b) => a.title.localeCompare(b.title)) }))
    .sort((a, b) => b.rows.length - a.rows.length || a.giver.localeCompare(b.giver));
}

/** how far from its board a contract looks for a site */
export const SCOPE_LABEL: Record<string, string> = { Cluster: "same cluster", Sector: "same region", PlanetaryBody: "anywhere on the planet", SolarSystem: "anywhere in the system" };

export const fmtChance = (p: number): string => {
  const v = p * 100;
  return v > 0 && v < 0.1 ? "<0.1%" : v > 99.9 && v < 100 ? ">99.9%" : `${v >= 10 ? Math.round(v) : v.toFixed(1)}%`;
};
