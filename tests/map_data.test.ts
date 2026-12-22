// Baked map data (public/map*.json from scripts/build_map.py) + the page's index over it.
// Run: node --no-warnings tests/map_data.test.ts
import { existsSync, readFileSync } from "node:fs";
import { amenityGroups, amenityId, amenityIds, placesWithAmenities, quickAmenities } from "../src/map/amenities.ts";
import { hoverInfo } from "../src/map/hover.ts";
import { anchorOf, bodyOf, indexMap, pathOf, SYSTEMS, type MapData } from "../src/map/data.ts";
import { rankOre } from "../src/map/mining.ts";
import { layerCounts, searchOptions, surfaceSites, systemScene } from "../src/map/scene.ts";
import { DEFAULT_STATE, mergeState, parseState, toSearch } from "../src/map/state.ts";
import { placesWithType } from "../src/map/trade.ts";

let fails = 0;
const ok = (c: boolean, m: string) => { if (!c) { console.error("FAIL", m); fails++; } else console.log("ok  ", m); };
const read = (f: string) => JSON.parse(readFileSync(new URL(`../public/${f}`, import.meta.url), "utf8"));

const idx = read("map-channels.json") as { id: string; file: string; build: string }[];
ok(Array.isArray(idx) && idx.some((c) => c.id === "live" && c.file === "map.json"), "channel index lists LIVE map.json");
ok(idx.every((c) => typeof c.build === "string" && /^\d+\.\d+/.test(c.build)), "every channel carries a build stamp");

for (const ch of idx) {
  const raw = read(ch.file) as MapData;
  const f = ch.file;
  ok(raw.channel === ch.id && raw.build === ch.build, `${f}: channel + build match the index (${raw.build})`);
  const ix = indexMap(raw);
  ok(ix.D.locations.length > 900, `${f}: ${ix.D.locations.length} locations`);
  const ids = new Set<string>();
  let dup = 0;
  for (const l of ix.D.locations) { if (ids.has(l.id)) dup++; ids.add(l.id); }
  ok(dup === 0, `${f}: location ids unique`);
  ok(ix.D.locations.every((l) => !l.p || ix.byId.has(l.p)), `${f}: every parent id resolves`);
  ok(ix.D.locations.every((l) => !l.tw || (ix.byId.has(l.tw) && ["planet", "moon"].includes(ix.byId.get(l.tw)!.k))), `${f}: turnsWith is always a kept planet / moon`);
  ok(ix.D.locations.every((l) => l.d === undefined || typeof ix.D.descs[l.d] === "string"), `${f}: description indexes resolve`);
  ok(ix.D.locations.every((l) => (l.am ?? []).every((a) => typeof ix.D.amenities[a] === "string")), `${f}: amenity indexes resolve`);
  for (const s of SYSTEMS) {
    ok(!!ix.star.get(s) && !!ix.world.get(ix.star.get(s)!.id), `${f}: ${s} has a placed star`);
    const planets = (ix.bySystem.get(s) ?? []).filter((l) => l.k === "planet" && ix.world.has(l.id));
    // PTU 5.0 gives Nyx II / III no position (data gap), so Nyx only needs one
    ok(planets.length >= (s === "Nyx" ? 1 : 3), `${f}: ${s} has ${planets.length} placed planets`);
  }
  // positions are finite and the system frame is metres (planets within ~100 Gm of the star)
  const far = ix.D.locations.filter((l) => ix.world.has(l.id) && Math.hypot(...ix.world.get(l.id)!) > 1.5e11);
  ok(far.length === 0, `${f}: nothing placed beyond 150 Gm (${far.map((l) => l.id).slice(0, 3)})`);
  // zones
  const gh = ix.byId.get("GrimHEX");
  ok(!!gh && !!gh.arm && !!gh.jam, `${f}: Grim HEX carries armistice + jammer radii`);
  ok(ix.D.locations.filter((l) => l.mon).length > 50, `${f}: monitored radii baked`);
  // bodies + surface
  const hur = ix.byId.get("Stanton1")!;
  ok(hur.k === "planet" && hur.body?.radius === 1e6 && (hur.body?.g ?? 0) > 5, `${f}: Hurston radius + gravity from game-bodies`);
  const sites = surfaceSites(ix, "Stanton1");
  const lor = sites.find((x) => x.l.n === "Lorville");
  ok(!!lor && !lor.orbit && Math.abs(lor.ll.alt) < 5000, `${f}: Lorville on Hurston's surface (alt ${lor?.ll.alt.toFixed(0)} m)`);
  ok(sites.some((x) => x.l.n === "Everus Harbor" && x.orbit), `${f}: Everus Harbor counts as orbit`);
  ok(pathOf(ix, lor!.l.id).map((l) => l.n).join(">") === "Stanton>Hurston", `${f}: path of Lorville`);
  ok(bodyOf(ix, lor!.l.id)?.id === "Stanton1", `${f}: bodyOf Lorville = Hurston`);
  const unplaced = ix.D.locations.find((l) => !ix.world.has(l.id) && l.k === "outpost" && l.p);
  ok(!unplaced || !!anchorOf(ix, unplaced.id), `${f}: an unplaced outpost anchors to an ancestor`);
  // belts
  const glac = ix.byId.get("belt_GlaciemRing");
  ok(!!glac && (glac.ring ?? 0) > 1e10, `${f}: Glaciem Ring has a ring radius`);
  ok(systemScene(ix, "Nyx", new Set(DEFAULT_STATE.layers), false).some((x) => x.l.id === "belt_GlaciemRing"), `${f}: belts are in the Nyx scene`);
  // mining
  ok(ix.minesAt.has("Stanton1b") && ix.minesAt.has("Pyro5e"), `${f}: mining drawn on Aberdeen and Fuego`);
  const q = rankOre(ix.D.mining, "quantainium");
  ok(q.length > 5 && q.some((h) => h.at === "Stanton1b" && h.kind === "ship"), `${f}: quantainium ranks Aberdeen (ship)`);
  ok(Object.keys(ix.D.mining.ores).every((k) => typeof ix.D.mining.ores[k].n === "string" && !/\(Ore\)|\(Raw\)/.test(ix.D.mining.ores[k].n)), `${f}: ore display names cleaned`);
  // UEX
  ok(!!ix.D.uex && ix.D.uex.terminals.length > 500 && /^\d{4}-\d\d-\d\d/.test(ix.D.uex.fetched ?? ""), `${f}: UEX terminals + snapshot date`);
  ok(ix.D.uex!.unplaced < 20, `${f}: UEX terminals mapped to places (${ix.D.uex!.unplaced} unplaced)`);
  ok(placesWithType(ix, "refinery").size >= 10, `${f}: refineries on the map`);
  ok(ix.termsAt.get("GrimHEX")?.length ? true : false, `${f}: Grim HEX has UEX terminals`);
  // amenity finder (game star map flags)
  const groups = amenityGroups(ix), aopts = groups.flatMap((g) => g.opts);
  ok(groups[0].label === "Cargo & refining" && groups[0].opts.some((o) => o.id === "refinery") && !groups.some((g) => g.label === "Other"), `${f}: amenities grouped, none left over (${aopts.length})`);
  ok(new Set(aopts.map((o) => o.id)).size === aopts.length && aopts.every((o) => amenityIds(ix).has(o.id) && placesWithAmenities(ix, [o.id]).length === o.n), `${f}: amenity ids unique, counts = places found`);
  const refs = placesWithAmenities(ix, ["refinery"]), dock = amenityId("Commodity Trading - Loading Dock");
  const both = placesWithAmenities(ix, ["refinery", dock]);
  ok(refs.length >= 10 && both.length > 0 && both.length < refs.length && both.every((l) => refs.includes(l)), `${f}: refinery + loading dock narrows ${refs.length} refineries to ${both.length}`);
  ok(placesWithAmenities(ix, []).length === 0 && placesWithAmenities(ix, ["refinery", "no-such"]).length === 0, `${f}: no pick / unknown amenity rings nothing`);
  // quick picks + hover card
  const quick = quickAmenities(ix);
  ok(quick[0]?.id === "refinery" && quick[0].n === refs.length && quick.some((o) => o.label === "Freight Elevator") && quick.every((o) => amenityIds(ix).has(o.id)), `${f}: quick amenity picks lead with Refinery (${quick.length})`);
  const hv = hoverInfo(ix, refs.find((l) => l.s === "Stanton" && l.k === "station")!.id)!;
  ok(hv.refinery && hv.amenities[0] !== undefined && hv.amenities.includes("Refinery") && !hv.amenities.some((a) => a.startsWith("Commodity Trading")) && hv.where.includes("Stanton"), `${f}: hover card of ${hv.name}: refinery, ${hv.amenities.length} amenities, under ${hv.where}`);
  const hvBody = hoverInfo(ix, [...ix.minesAt.keys()].find((id) => ["planet", "moon"].includes(ix.byId.get(id)?.k ?? ""))!)!;
  ok(hvBody.ores.length > 0 && hoverInfo(ix, "no-such-place") === null, `${f}: hover card of ${hvBody.name} lists ${hvBody.ores.length} ores; unknown id gives none`);
  // UI helpers on real data
  const counts = layerCounts(ix, "Stanton", false);
  ok(counts.bodies >= 13 && counts.station > 10 && counts.lagrange >= 20, `${f}: Stanton layer counts (${counts.bodies} bodies, ${counts.station} stations, ${counts.lagrange} Lagrange)`);
  const opts = searchOptions(ix, "Stanton", false);
  ok(opts[0].group === "Bodies" && opts.some((o) => o.label.startsWith("Lorville")), `${f}: search options grouped, Lorville findable`);

  // rankOre reproduces sc-gamedata ores[].belts (when the dataset is next door)
  const gd = process.env.SC_GAMEDATA ?? new URL("../../sc-gamedata", import.meta.url).pathname;
  const src = `${gd}/${ch.id === "live" ? "data" : "data-ptu"}/game-mining-spawns.json`;
  if (existsSync(src)) {
    const ms = JSON.parse(readFileSync(src, "utf8"));
    if (ms._build === raw.build) {
      // the source has a row per rock; the page ranks places: sum shares, widest range per (place, kind)
      let bad = 0, n = 0;
      for (const [ore, o] of Object.entries<{ belts: { location: string; kind: string; spawnShare?: number; minPercent: number; maxPercent: number }[] }>(ms.ores)) {
        if (!ix.D.mining.ores[ore]) continue;
        const mine = rankOre(ix.D.mining, ore);
        const agg = new Map<string, { share: number; min: number; max: number }>();
        for (const b of o.belts) {
          const k = `${b.location}|${b.kind}`, a = agg.get(k);
          if (!a) agg.set(k, { share: b.spawnShare ?? 0, min: b.minPercent, max: b.maxPercent });
          else { a.share += b.spawnShare ?? 0; a.min = Math.min(a.min, b.minPercent); a.max = Math.max(a.max, b.maxPercent); }
        }
        for (const [k, a] of agg) {
          n++;
          const [loc, kind] = k.split("|");
          const h = mine.find((x) => x.key === loc && x.kind === kind);
          if (!h || Math.abs(h.share - a.share) > 1e-3 * Math.max(1, a.share) || h.min !== a.min || h.max !== a.max) bad++;
        }
        if (mine.length !== agg.size) bad++;
      }
      ok(bad === 0 && n > 200, `${f}: rankOre = game-mining-spawns ores[].belts summed per place (${n} places, ${bad} off)`);
    } else console.log(`skip ${f}: sc-gamedata build ${ms._build} != baked ${raw.build}`);
  }
}

// amenity picks survive the URL round trip; junk is dropped
const amSt = { ...DEFAULT_STATE, am: ["refinery", "commodity-trading-loading-dock"] };
ok(toSearch(amSt).includes("am=refinery,commodity-trading-loading-dock") && mergeState({}, parseState(`?${toSearch(amSt)}`)).am.join() === amSt.am.join(), "state: amenity picks round-trip through the URL");
ok(parseState("?am=Refinery,ok-1,%3Cx%3E,ok-1").am!.join() === "ok-1" && !toSearch(DEFAULT_STATE).includes("am="), "state: bad amenity ids dropped, default leaves am out");
ok(mergeState({ am: ["refinery"] }, { sys: "Pyro" }).am.length === 0 && mergeState({ am: ["refinery"] }, {}).am.join() === "refinery", "state: a shared link doesn't inherit saved amenity picks");
ok(toSearch({ ...DEFAULT_STATE, only: true }).includes("only=1") && parseState("?only=1").only === true && !toSearch(DEFAULT_STATE).includes("only") && mergeState({ only: true }, { sys: "Pyro" }).only === false, "state: only-matches round-trips, default left out, not inherited by a shared link");

// UEX item prices (lazy file)
const uex = read("map-uex.json") as { fetched: string; items: [string, [number, number, number?][]][] };
ok(uex.items.length > 1000 && uex.items.every(([n, rows]) => typeof n === "string" && rows.length > 0), `map-uex.json: ${uex.items.length} items with prices`);

if (fails) process.exit(1);
