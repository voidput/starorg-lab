// Build -> TTK bridge (src/build/ttk.ts): toTtkBuild(stock build) = TTK's own stock rows on every ship, both channels.
// Run: node --no-warnings tests/build_ttk.test.ts
import { readFileSync } from "node:fs";
import { stockBuild } from "../src/build/codec.ts";
import { resolve, type ChannelData } from "../src/build/resolve.ts";
import type { BuildV1, LoadoutData } from "../src/build/schema.ts";
import { shipWithGuns, toTtkBuild, toTtkBuildNoted } from "../src/build/ttk.ts";
import { stockRows, type DataSets } from "../src/ttk/state.ts";
import type { TtkData } from "../src/ttkmodel.ts";

let fails = 0;
const ok = (c: boolean, m: string) => { if (!c) { console.error("FAIL", m); fails++; } else console.log("ok  ", m); };
const read = (f: string) => JSON.parse(readFileSync(new URL(`../public/${f}`, import.meta.url), "utf8"));
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

const L: Record<string, LoadoutData> = { live: read("loadout.json"), ptu: read("loadout-ptu.json") };
const DS: DataSets = { live: read("ttk.json") as TtkData, ptu: read("ttk-ptu.json") as TtkData };
const cd = (ch: string): ChannelData => ({ L: L[ch], T: DS[ch] });

const G = "AEGS_Gladius";
const shdKey = "shd:hardpoint_shield_generator_left";
// ---- TTK bridge: a stock build gives exactly TTK's stock rows, every ship on both channels ----
for (const ch of ["live", "ptu"]) {
  let same = 0, through = 0, n = 0;
  for (const s of DS[ch].ships) {
    n++;
    const b = toTtkBuild(DS, stockBuild(ch, s.id), L);
    if (b && b.stock === s.name && b.ch === ch && eq(b.rows, stockRows(DS[ch], s))) same++;
    // the same through the resolver (a no-op override forces it)
    const r = resolve(cd(ch), stockBuild(ch, s.id));
    if (r && eq(stockRows(DS[ch], shipWithGuns(s, r)), stockRows(DS[ch], s))) through++;
  }
  ok(same === n, `${ch}: toTtkBuild(stock) deep-equals stockRows on ${same}/${n} ships`);
  ok(through === n, `${ch}: stock guns rebuilt from the resolved slots give the same rows on ${through}/${n} ships`);
}
const forced: BuildV1 = { v: 1, ch: "live", ship: G, slots: { [shdKey]: "SHLD_GODI_S01_AllStop_SCItem" } };
ok(eq(toTtkBuild(DS, forced, L)!.rows, stockRows(DS.live, DS.live.ships.find((s) => s.id === G))), "a no-op override through the resolver = stock rows");
ok(toTtkBuild(DS, stockBuild("live", "NOT_A_SHIP"), L) === null && toTtkBuild(DS, stockBuild("tech", G), L) === null, "unknown ship / channel -> null");

{
  const g3 = DS.live.guns.find((g) => g.size === 3 && g.id !== "GATS_BallisticGatling_S3" && !L.live.items.gun?.find((x) => x.id === g.id)?.bespoke)!;
  const tb = toTtkBuild(DS, { v: 1, ch: "live", ship: G, slots: { "gun:hardpoint_gun_nose#1": g3.id } }, L)!;
  ok(tb.rows.some((x) => x.gun === g3.name && x.who === "pilot") && !tb.rows.some((x) => x.gun === "Mantis GT-220 Gatling"), `a swapped gun (${g3.name}) lands on the pilot's station`);
  ok(tb.ref?.slots?.["gun:hardpoint_gun_nose#1"] === g3.id, "the build rides along as ref");
  const plain = toTtkBuild(DS, { v: 1, ch: "live", ship: G, slots: { "gun:hardpoint_gun_nose#1": g3.id } })!;
  ok(eq(plain.rows, stockRows(DS.live, DS.live.ships.find((s) => s.id === G))), "without loadout data the ship's stock guns are used");
  const nb = toTtkBuildNoted(DS, { v: 1, ch: "live", ship: G, slots: { "gun:hardpoint_gun_nose#1": g3.id } });
  ok(nb.notes.length === 1 && /did not load/.test(nb.notes[0]), "without loadout data the page is told the gun overrides were not applied");
  const bad = toTtkBuildNoted(DS, { v: 1, ch: "live", ship: G, slots: { "gun:hardpoint_gun_nose#1": "NOT_A_GUN", "gun:no_such_port#1": g3.id, [shdKey]: "NOT_A_SHIELD" } }, L);
  ok(bad.notes.length === 2 && bad.notes.some((n) => n.includes("NOT_A_GUN")) && bad.notes.some((n) => n.includes("no such slot")), "dropped / rejected gun overrides are listed; non-gun ones are not TTK's business");
  ok(toTtkBuildNoted(DS, stockBuild("live", G)).notes.length === 0 && toTtkBuildNoted(DS, forced, L).notes.length === 0, "stock / no-op builds: no notes");
}

if (fails) { console.error(`${fails} failed`); process.exit(1); }
console.log("build ttk: all ok");
