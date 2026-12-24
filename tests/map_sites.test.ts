// Surface sites (public/map-sites.json from scripts/build_map_sites.py) merged into the map index.
// Run: node --no-warnings tests/map_sites.test.ts
import { readFileSync } from "node:fs";
import { indexMap } from "../src/map/data.ts";
import { latLon } from "../src/map/geo.ts";
import { hoverInfo } from "../src/map/hover.ts";
import { parseLoot } from "../src/map/loot.ts";
import { groundLabel } from "../src/map/mining.ts";
import { layerCounts, prioOf, searchOptions, shown, surfaceSites, systemScene } from "../src/map/scene.ts";
import { catOf, clusterMates, clusterOf, DEFAULT_SITE_CATS, isSiteId, regionOf, SITE_CAT, SITE_FINDS, siteBody, siteFinds, siteExtent, sitesOn, tileSummary, tilesOf, withSites } from "../src/map/sites.ts";
import { DEFAULT_STATE, mergeState, parseState, toSearch } from "../src/map/state.ts";

let fails = 0;
const ok = (c: boolean, m: string) => { if (!c) { console.error("FAIL", m); fails++; } else console.log("ok  ", m); };
const read = (f: string) => JSON.parse(readFileSync(new URL(`../public/${f}`, import.meta.url), "utf8"));

const raw = read("map-sites.json");
ok(typeof raw.build === "string" && /^\d+\.\d+/.test(raw.build) && typeof raw.channel === "string", `map-sites.json carries its build (${raw.channel} ${raw.build})`);

for (const file of ["map.json", "map-ptu.json"]) {
  const base = indexMap(read(file));
  const n0 = base.D.locations.length;
  const ix = withSites(base, raw);
  ok(base.D.locations.length === n0 && !base.sites, `${file}: the base index is left as it was`);
  const on = sitesOn(ix, "Nyx1");
  ok(on.length > 1500, `${file}: ${on.length} sites on Nyx I`);
  ok(new Set(ix.D.locations.map((l) => l.id)).size === ix.D.locations.length, `${file}: ids stay unique`);
  ok(on.every((l) => isSiteId(l.id) && l.tw === "Nyx1" && l.p === "Nyx1" && l.s === "Nyx" && ix.world.has(l.id)), `${file}: every site turns with Nyx I and has a position`);
  ok(on.every((l) => !!SITE_CAT[l.site!.c]), `${file}: every category is a known one (${[...new Set(on.map((l) => l.site!.c).filter((c) => !SITE_CAT[c]))]})`);
  // on the ground: within terrain range of the mean radius, bar the terraformers (tens of km up) and the graveyards (orbit)
  const R = ix.byId.get("Nyx1")!.body?.radius ?? 1e6;
  const off = on.filter((l) => !["terraformer", "graveyard"].includes(l.site!.c) && Math.abs(latLon(l.loc!, R).alt) > 8000);
  ok(off.length === 0, `${file}: ground sites sit within 8 km of the mean radius (${off.slice(0, 3).map((l) => l.n)})`);
  const ss = surfaceSites(ix, "Nyx1");
  ok(ss.filter((s) => s.l.site?.c === "graveyard").every((s) => s.orbit) && ss.filter((s) => s.l.site?.c === "hab").every((s) => !s.orbit), `${file}: graveyards count as orbit, habitation as ground`);
  // guild halls
  const halls = on.filter((l) => l.site!.gh);
  ok(halls.length === 25 && halls.every((l) => l.site!.hub && (l.site!.pad ?? 0) >= 100), `${file}: 25 guild halls, each at a hub with a 100 m+ pad`);
  const hall = halls[0], tiles = tilesOf(ix, hall);
  ok(tiles.filter((t) => t.kind === "guildhall" && t.size === 80).length === 1, `${file}: ${hall.n} has one 80 m guild hall tile`);
  ok(tiles.every((t) => t.yaw >= 0 && t.yaw < 90 && Number.isInteger(t.e) && Number.isInteger(t.n)), `${file}: tile offsets are whole metres, yaw 0..89`);
  ok(siteExtent(tiles) > 80 && siteExtent(tiles) < 700, `${file}: a hub spans ${Math.round(siteExtent(tiles))} m from its centre`);
  ok(tileSummary(tiles)[0].kind === "guildhall", `${file}: the guild hall leads the tile summary`);
  ok(!!regionOf(ix, hall)?.n && !!clusterOf(ix, hall)?.n, `${file}: ${hall.n} is in ${regionOf(ix, hall)?.n} › ${clusterOf(ix, hall)?.n}`);
  ok(clusterMates(ix, hall).length > 0 && clusterMates(ix, hall).every((l) => l.site!.cl === hall.site!.cl && l.id !== hall.id), `${file}: cluster mates share the cluster`);
  ok(siteBody(ix, "Nyx1")!.regions.length === 8 && siteBody(ix, "Nyx1")!.regions.every((r) => !!r.b), `${file}: 8 named regions, each with its biome word`);
  ok(on.every((l) => !l.site!.t || (l.site!.t.length % 4 === 0 && tilesOf(ix, l).length === l.site!.t.length / 4)), `${file}: every tile resolves to a kind`);
  // scene
  const layers = new Set(DEFAULT_STATE.layers), cats = new Set(DEFAULT_SITE_CATS);
  const sys = systemScene(ix, "Nyx", layers, false, new Set(), cats).filter((x) => x.l.site);
  ok(sys.length > 20 && sys.length < 80 && sys.every((x) => x.l.site!.hub || x.l.site!.c === "graveyard"), `${file}: the system view draws only hubs and graveyards (${sys.length})`);
  const probe = on.find((l) => l.site!.c === "probe")!;
  ok(!shown(probe, layers, false, cats) && shown(probe, layers, false, new Set(["probe"])) && shown(probe, layers, false), `${file}: categories gate sites; no set = all`);
  ok(prioOf(hall) < prioOf(probe) && prioOf(hall) < prioOf(on.find((l) => l.site!.c === "security")!), `${file}: guild hall hubs are labelled first`);
  const opts = searchOptions(ix, "Nyx", false);
  ok(opts.some((o) => o.value === hall.id) && !opts.some((o) => o.value === probe.id), `${file}: search lists named sites, not the unnamed markers`);
  ok(layerCounts(ix, "Nyx", false).outpost === layerCounts(base, "Nyx", false).outpost, `${file}: layer counts are the star map's own`);
  const h = hoverInfo(ix, hall.id)!;
  ok(!!h.site?.guildHall && h.site.what === catOf(hall.site!.c).one && h.site.tiles === tiles.length, `${file}: hover card says ${h.site?.what}, guild hall`);
  ok(withSites(base, { bodies: { Nope: { sites: [] } } }) === base && withSites(base, null) === base, `${file}: a file with nothing for this map changes nothing`);
  const bad = withSites(base, { build: "x", channel: "ptu", bodies: { Nyx1: { regions: [], clusters: [], tiles: [["a", 20]], sites: [{ id: "abcdef12", n: "A", c: "hab", loc: [1e6, 0, 0], t: [0, 1, 2] }, { id: "zz", n: "B", c: "hab", loc: [1, 2] }, { id: "abcdef13", n: "C", c: "hab", loc: [0, 1e6, 0], t: [5, 0, 0, 0] }] } } });
  ok(sitesOn(bad, "Nyx1").length === 2 && sitesOn(bad, "Nyx1").every((l) => !l.site!.t), `${file}: malformed sites are dropped, bad tile lists ignored`);
}

// harvesting: ground types and plants (build_map.py reads them from game-mining-spawns; the LIVE bake carries them)
{
  const live = indexMap(read("map.json"));
  const nyx = live.minesAt.get("Nyx1") ?? [];
  const harv = nyx.flatMap((p) => p.harv ?? []);
  ok(harv.some((h) => h.n === "Pouchweed" && h.g === "Stagnant Water") && harv.length >= 4, `map.json: Nyx I plants with the ground they grow on (${harv.map((h) => h.n).join(", ")})`);
  ok(nyx.some((p) => p.rows.some((r) => r.kind === "ship" && !!r.g)) && nyx.some((p) => p.rows.some((r) => r.kind === "hand" && !!r.g)), "map.json: Nyx I rocks carry their ground type");
  ok((live.minesAt.get("Stanton1") ?? []).flatMap((p) => p.harv ?? []).some((h) => h.n === "Pitambu" && !h.g), "map.json: Hurston plants listed (no ground in its file)");
  ok(live.D.mining.providers.every((p) => (p.harv ?? []).every((h) => !/salvage|scrap/i.test(h.n))), "map.json: salvage and scrap are not listed as plants");
  ok(groundLabel("granite_01") === "granite 01" && groundLabel("LooseRock") === "loose rock", "ground tags read as words");
}

// state
const st = { ...DEFAULT_STATE, sys: "Nyx" as const, surf: "Nyx1", sel: "s:Nyx1:4482b01581", sc: ["hab", "probe"], gh: true };
const back = mergeState({}, parseState(`?${toSearch(st)}`));
ok(back.sel === st.sel && back.gh && back.sc.join() === "hab,probe", "site selection, categories and the guild hall finder round-trip through the URL");
ok(!toSearch(DEFAULT_STATE).includes("sc=") && !toSearch(DEFAULT_STATE).includes("gh="), "defaults stay out of the URL");
ok(parseState("?sc=hab,bogus").sc!.join() === "hab", "unknown categories are dropped");
ok(isSiteId("s:Nyx1:4482b01581") && !isSiteId("Stanton1") && !isSiteId("s:Nyx1:<script>"), "site ids are recognisable");

{
  const ix = withSites(indexMap(read("map.json")), raw);
  const az = sitesOn(ix, "Nyx1").filter((l) => l.site!.az);
  ok(az.length >= 25 && az.length < 200, `${az.length} sites are armistice zones`);
  ok(sitesOn(ix, "Nyx1").filter((l) => l.site!.gh).every((l) => l.site!.az), "every guild hall site is an armistice zone");
  ok(az.every((l) => !["cache", "cave", "probe", "empty", "camp"].includes(l.site!.c)), "no stash, cave or probe is one");
  ok(parseState(toSearch({ ...DEFAULT_STATE, az: true })).az === true && !toSearch(DEFAULT_STATE).includes("az="), "state: armistice finder round-trips");
  ok(mergeState({ az: true }, { sys: "Nyx" }).az === false, "state: a shared link resets the armistice finder");
}

{
  const ix = withSites(indexMap(read("map.json")), raw, parseLoot(read("map-site-loot.json"))), on = sitesOn(ix, "Nyx1");
  const n = (id: string) => on.filter((l) => siteFinds(ix, l, id)).length;
  ok(SITE_FINDS.every((f) => n(f.id) > 0), `every site finder matches something (${SITE_FINDS.map((f) => `${f.id} ${n(f.id)}`).join(", ")})`);
  ok(n("cave") === on.filter((l) => l.site!.c === "cave").length && n("nope") === 0, "cave finder = the cave category; unknown finders match nothing");
  ok(parseState(toSearch({ ...DEFAULT_STATE, sf: ["scrap", "nest"] })).sf?.join() === "nest,scrap" && parseState("?sf=x,cave").sf?.join() === "cave", "state: site finders round-trip, unknown ones dropped");
}

// Stanton and Pyro bodies: a flat list of code-named locations the star map does not have
{
  const base = indexMap(read("map.json")), ix = withSites(base, raw);
  const flat = Object.keys(raw.bodies).filter((b) => b !== "Nyx1");
  ok(flat.length >= 20 && flat.every((b) => /^(Stanton|Pyro)\d[a-f]?$/.test(b) && !!base.byId.get(b)), `sites on ${flat.length} Stanton and Pyro bodies, each one a body of the map`);
  let n = 0, off = 0, dup = 0, unknown = 0;
  for (const b of flat) {
    const body = ix.byId.get(b)!, R = body.body?.radius ?? body.r ?? 0;
    const known = base.D.locations.filter((l) => l.tw === b && l.loc);
    for (const l of sitesOn(ix, b)) {
      n++;
      if (Math.abs(Math.hypot(...l.loc!) - R) > 20000) off++;
      if (known.some((k) => Math.hypot(k.loc![0] - l.loc![0], k.loc![1] - l.loc![1], k.loc![2] - l.loc![2]) < 1500)) dup++;
      if (!SITE_CAT[l.site!.c] && l.site!.c !== "other") unknown++;
      if (!l.site!.g) unknown++;
    }
  }
  ok(n > 500 && off === 0, `${n} flat sites, all on their body's surface`);
  ok(dup === 0, "none repeats a place the star map already has");
  ok(unknown === 0, "each has a known category and is marked as having no name of its own");
  ok(sitesOn(ix, "Stanton2b").some((l) => l.site!.c === "cave") && siteBody(ix, "Stanton2b")!.regions.length === 0, "Daymar: caves, no regions");
}

if (fails) { console.error(`${fails} failed`); process.exit(1); }
console.log("map sites: all ok");
