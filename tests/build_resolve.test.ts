// Build resolver (src/build/resolve.ts) on the baked data, both channels.
// Run: node --no-warnings tests/build_resolve.test.ts
import { readFileSync } from "node:fs";
import { stockBuild } from "../src/build/codec.ts";
import { itemOf, resolve, type ChannelData } from "../src/build/resolve.ts";
import type { LoadoutData } from "../src/build/schema.ts";
import type { DataSets } from "../src/ttk/state.ts";
import type { TtkData } from "../src/ttkmodel.ts";

let fails = 0;
const ok = (c: boolean, m: string) => { if (!c) { console.error("FAIL", m); fails++; } else console.log("ok  ", m); };
const read = (f: string) => JSON.parse(readFileSync(new URL(`../public/${f}`, import.meta.url), "utf8"));
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

const L: Record<string, LoadoutData> = { live: read("loadout.json"), ptu: read("loadout-ptu.json") };
const DS: DataSets = { live: read("ttk.json") as TtkData, ptu: read("ttk-ptu.json") as TtkData };
const cd = (ch: string): ChannelData => ({ L: L[ch], T: DS[ch] });

// ---- resolve: stock equals the baked slots, every channel, every ship ----
for (const ch of ["live", "ptu"]) {
  let same = 0, n = 0;
  for (const s of L[ch].ships) {
    const r = resolve(cd(ch), stockBuild(ch, s.id))!;
    n++;
    if (r && r.rows.length === s.slots.length && r.rows.every((x, i) => x.key === s.slots[i].key && x.item === s.slots[i].stock && x.on && x.size === s.slots[i].size)
      && !r.dropped.length && !r.rejected.length) same++;
  }
  ok(same === n, `${ch}: stock resolve equals the baked slots on ${same}/${n} ships`);
}
ok(resolve(cd("live"), stockBuild("live", "NOT_A_SHIP")) === null, "unknown ship -> null");

// ---- overrides: fit rule, locked slots, items the channel lacks ----
const G = "AEGS_Gladius";
const gl = L.live.ships.find((s) => s.id === G)!;
const shdKey = "shd:hardpoint_shield_generator_left";
const shd1 = L.live.items.shd!.filter((i) => i.size === 1 && i.id !== "SHLD_GODI_S01_AllStop_SCItem")[0];
const shd2 = L.live.items.shd!.find((i) => i.size === 2)!;
{
  const r = resolve(cd("live"), { v: 1, ch: "live", ship: G, slots: { [shdKey]: shd1.id } })!;
  ok(r.rows.find((x) => x.key === shdKey)!.item === shd1.id && !r.rejected.length, `same-size swap accepted (${shd1.name})`);
}
{
  const r = resolve(cd("live"), { v: 1, ch: "live", ship: G, slots: { [shdKey]: shd2.id } })!;
  ok(r.rows.find((x) => x.key === shdKey)!.item === "SHLD_GODI_S01_AllStop_SCItem" && r.rejected[0]?.key === shdKey && /size 2/.test(r.rejected[0].why), "wrong-size override rejected, stock kept");
}
{
  const r = resolve(cd("live"), { v: 1, ch: "live", ship: G, slots: { "ls:hardpoint_life_support": null, "shd:hardpoint_power_plant": shd1.id, "nope:x": "Y" } })!;
  ok(r.rows.find((x) => x.key === "ls:hardpoint_life_support")!.item === "LFSP_TYDT_S01_ComfortAir" && r.rejected.some((x) => x.key === "ls:hardpoint_life_support" && /locked/.test(x.why)), "locked-slot override rejected");
  ok(r.rejected.some((x) => x.key === "nope:x" && /no such slot/.test(x.why)) && r.rejected.some((x) => x.key === "shd:hardpoint_power_plant"), "override on a slot the ship lacks rejected");
}
{
  const r = resolve(cd("live"), { v: 1, ch: "live", ship: G, slots: { [shdKey]: null }, off: ["rad:hardpoint_radar"] })!;
  ok(r.rows.find((x) => x.key === shdKey)!.item === null && !r.rows.find((x) => x.key === shdKey)!.on, "null empties an editable slot");
  ok(!r.rows.find((x) => x.key === "rad:hardpoint_radar")!.on, "off switches a slot off");
}
// an item LIVE has that PTU lacks (same category and size), else a made-up id: falls back to stock and is reported
const ptuIds = new Set(Object.values(L.ptu.items).flatMap((xs) => (xs ?? []).map((i) => i.id)));
const onlyLive = L.live.items.shd!.find((i) => i.size === 1 && !ptuIds.has(i.id))?.id ?? "SHLD_NOT_ON_PTU";
{
  const pg = L.ptu.ships.find((s) => s.id === G)!;
  const r = resolve(cd("ptu"), { v: 1, ch: "ptu", ship: G, slots: { [shdKey]: onlyLive } })!;
  ok(!!pg && r.rows.find((x) => x.key === shdKey)!.item === pg.slots.find((x) => x.key === shdKey)!.stock && eq(r.dropped, [{ key: shdKey, item: onlyLive }]), `item absent on PTU (${onlyLive}) falls back to stock and is reported`);
}
{
  const g3 = DS.live.guns.find((g) => g.size === 3 && g.id !== "GATS_BallisticGatling_S3" && !L.live.items.gun?.find((x) => x.id === g.id)?.bespoke)!;
  const r = resolve(cd("live"), { v: 1, ch: "live", ship: G, slots: { "gun:hardpoint_gun_nose#1": g3.id, "gun:hardpoint_gun_left_wing#1": DS.live.guns.find((g) => g.size === 5)!.id } })!;
  ok(r.rows.find((x) => x.key === "gun:hardpoint_gun_nose#1")!.item === g3.id && r.rejected.length === 1, `gun swap checked against ttk.json sizes (${g3.name})`);
}
ok(itemOf(L.live, gl.slots[0].stock)?.cat === "pp", "itemOf finds a catalogue item with its category");

if (fails) { console.error(`${fails} failed`); process.exit(1); }
console.log("build resolve: all ok");
