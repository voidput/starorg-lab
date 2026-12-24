// Site loot and contracts (public/map-site-loot.json from scripts/build_map_site_loot.py).
// Run: node --no-warnings tests/map_loot.test.ts
import { readFileSync } from "node:fs";
import { indexMap } from "../src/map/data.ts";
import { hoverInfo } from "../src/map/hover.ts";
import { componentPools, componentSlots, contractsByGiver, fmtChance, lootGroups, parseLoot } from "../src/map/loot.ts";
import { siteFinds, sitesOn, withSites } from "../src/map/sites.ts";
import { parseState, toSearch, DEFAULT_STATE } from "../src/map/state.ts";

let fails = 0;
const ok = (c: boolean, m: string) => { if (!c) { console.error("FAIL", m); fails++; } else console.log("ok  ", m); };
const near = (a: number, b: number) => Math.abs(a - b) < 1e-3;
const read = (f: string) => JSON.parse(readFileSync(new URL(`../public/${f}`, import.meta.url), "utf8"));

// the maths, on made-up pools
const fake = parseLoot({ build: "1", channel: "live", bodies: { B: {
  factions: [{ n: "X", h: "Hostile" }],
  configs: [{ n: "Component Small Rare", r: "Rare", it: [["A", 0.25, "Cooler", 1], ["B", 0.75, "Cooler", 1]] }, { n: "Loose DoorAccessKeycard", p: 0.2, it: [["K", 1]] }, { n: "Component Medium Rare", r: "Rare", p: 0.5, it: [["C", 1, "Cooler", 2]] }],
  contracts: [["a", "T", "G", "Cluster"], ["b", "T", "G", "Sector"], ["c", "U", "", "Sector"]], lists: [[0, 1, 2, 9]],
  sites: { s1: { l: [0, 2, 1, 5, 2, 2, 7, 1], f: 0, m: 0 }, s2: {} } } } })!;
const s1 = fake.bodies.get("B")!.sites.get("s1")!, pools = componentPools(s1);
ok(s1.slots.length === 3, "a slot row that points at no config is dropped");
ok(near(pools[0].rows[0].perSlot, 0.25) && near(pools[0].rows[0].any, 1 - 0.75 ** 2), "two slots at 25%: 43.75% for at least one");
ok(near(pools[1].rows[0].perSlot, 0.5) && near(pools[1].rows[0].any, 0.75), "the chance a slot is filled counts");
ok(componentSlots(s1) === 4 && lootGroups(s1).length === 1 && lootGroups(s1)[0].p === 0.2, "keycards are not components");
const by = contractsByGiver(s1.contracts);
ok(by.length === 2 && by.find((g) => g.giver === "G")!.rows[0].n === 2, "variants of one title are one row; a missing contract is dropped");
ok(componentPools(undefined).length === 0 && parseLoot(null) === null && parseLoot({}) === null && parseLoot([]) === null, "no data: nothing, no throw");
ok(fmtChance(0.2) === "20%" && fmtChance(0.014) === "1.4%" && fmtChance(1) === "100%" && fmtChance(0.9999) === ">99.9%", "chance format");

// the file
const loot = parseLoot(read("map-site-loot.json"))!;
const ix = withSites(indexMap(read("map.json")), read("map-sites.json"), loot);
const on = sitesOn(ix, "Nyx1"), byName = (n: string) => on.find((l) => l.n === n)!;
const file = loot.bodies.get("Nyx1")!;
ok([...file.sites.keys()].every((id) => ix.byId.has(`s:Nyx1:${id}`)), "every site in the loot file is on the map");
ok(file.configs.every((c) => !c.it || near(c.it.reduce((a, i) => a + i[1], 0), 1)), "shares of every fixed pool add up to 100%");
ok(file.configs.every((c) => c.it?.length || c.k?.length), "every kind of slot says what is in it");
const comp = on.filter((l) => siteFinds(ix, l, "comp"));
ok(comp.length === 12 && comp.every((l) => l.n.startsWith("Liberated ") && l.site!.loot!.holder?.n === "First Legion"), `ship components: 12 sites, all Liberated, held by the First Legion (${comp.length})`);
const hiram = byName("Liberated Stronghold Hiram"), hp = componentPools(hiram.site!.loot);
ok(hp.map((p) => `S${p.size} ${p.rarity} ${p.slots}`).join() === "S1 Uncommon 6,S1 Rare 4,S2 Rare 3", "Stronghold Hiram: 6 S1 uncommon, 4 S1 rare, 3 S2 rare slots");
ok(hp.every((p) => near(p.rows.reduce((a, r) => a + r.perSlot, 0), 1) && p.where === "command building"), "per-slot chances add up to 100%, all in the command building");
ok(near(hp[2].rows[0].any, 1 - (8 / 9) ** 3), "one S2 rare: 29.8% for at least one");
ok(hoverInfo(ix, hiram.id)!.site!.comps === 13, "the hover card counts them");
ok(hiram.site!.loot!.contracts.length > 10, `contracts can pick it (${hiram.site!.loot!.contracts.length})`);
const known = new Set(read("missions.json").rows.map((r: { id: string }) => r.id));
ok(file.contracts.every((c) => known.has(c.id)), "every contract opens on the missions page");
const bare = withSites(indexMap(read("map.json")), read("map-sites.json"));
ok(sitesOn(bare, "Nyx1").every((l) => !l.site!.loot && !siteFinds(bare, l, "comp")), "without the file the map still has its sites");
ok(parseState(toSearch({ ...DEFAULT_STATE, sf: ["comp"] })).sf?.join() === "comp", "the finder is in the link");

if (fails) { console.error(`${fails} failed`); process.exit(1); }
console.log("all passed");
