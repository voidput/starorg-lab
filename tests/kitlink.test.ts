// Kit <-> Blueprints / Missions links (src/contracts/kitlink.ts, addToKit, the missions bp list): on the baked files.
import { readFileSync } from "node:fs";
import { filterMissions, indexBlueprints, indexMissions, MISSION_FILTER, missionsHref, type BlueprintsData, type MissionsData } from "../src/contracts/data.ts";
import { blueprintOf, blueprintsByItem, kitHref, kitItemOf, materialTotals, oddsIn, readAdd } from "../src/contracts/kitlink.ts";
import { decodeKitData, GUN_SLOTS, type KitData } from "../src/kitmodel.ts";
import { addToKit, exampleKit } from "../src/kit/state.ts";
import { parseQuery } from "../src/missions/state.ts";

let failed = 0;
const ok = (c: unknown, msg: string) => { if (!c) { failed++; console.error(`FAIL ${msg}`); } };
const load = <T>(f: string) => JSON.parse(readFileSync(new URL(`../public/${f}`, import.meta.url), "utf8")) as T;

ok(kitItemOf({ k: "BP_CRAFT_behr_rifle_ballistic_01", kd: "fps-weapon" }) === "behr_rifle_ballistic_01", "blueprint record -> item id, lower case");
ok(kitItemOf({ k: "BP_CRAFT_x", kd: "ship-weapon" }) === null && kitItemOf({ k: "other_name", kd: "armor" }) === null && kitItemOf({ k: "BP_CRAFT_", kd: "armor" }) === null, "ship parts and records not named after an item give none");
ok(kitHref({ add: "a_b" }) === "./kit.html?add=a_b" && kitHref({ add: ["a", "b"], channel: "ptu" }) === "./kit.html?add=a%2Cb&channel=ptu" && kitHref({ add: "x", channel: "live" }) === "./kit.html?add=x", "kitHref");
ok(JSON.stringify(readAdd("?add=A_b, c_d ,a_b,<x>,&k=1")) === '["a_b","c_d"]' && readAdd("?k=1").length === 0 && readAdd(`?add=${Array.from({ length: 30 }, (_, i) => `it_${i}`).join(",")}`).length === 12, "readAdd: lower case, unique, bad ids dropped, at most 12");
ok(Math.abs(oddsIn({ cls: "chance", chance: 0.5, share: 0.5, size: 2 } as never, 2) - 0.4375) < 1e-9, "odds over 2 runs of a 25% award");
ok(JSON.stringify(parseQuery("?bp=AAAAAAAA-1111,bad!,bbbbbbbb-2222").bp) === '"aaaaaaaa-1111,bbbbbbbb-2222"', "missions bp takes several ids, bad ones dropped");

for (const ch of ["", "-ptu"]) {
  const B = load<BlueprintsData>(`blueprints${ch}.json`), M = load<MissionsData>(`missions${ch}.json`), db = decodeKitData(load<KitData>(`kit${ch}.json`));
  const ix = indexBlueprints(B), byItem = blueprintsByItem(B), tag = ch || "live";
  // the join: nearly every armour / FPS weapon blueprint names a kit piece (the rest are clothes and attachments)
  const kinds = B.rows.filter((r) => r.kd === "armor" || r.kd === "fps-weapon");
  const hit = kinds.filter((r) => { const it = kitItemOf(r); return !!it && (db.armorById.has(it) || db.weaponById.has(it)); });
  ok(hit.length / kinds.length > 0.95, `${tag}: ${hit.length} of ${kinds.length} armour and weapon blueprints name a kit piece`);
  ok(byItem.size >= kinds.length - 2 && byItem.size <= kinds.length, `${tag}: one blueprint per item, bar a duplicate record (${byItem.size} of ${kinds.length})`);

  // the worked example: the P4-AR has a blueprint with a recipe; an unknown item has none
  const p4 = blueprintOf(ix, byItem, "behr_rifle_ballistic_01");
  ok(!!p4 && p4.row.kd === "fps-weapon" && p4.row.r.length > 0 && (p4.contracts === 0) === (p4.best === null), `${tag}: P4-AR blueprint found`);
  ok(blueprintOf(ix, byItem, "no_such_item") === null, `${tag}: unknown item has no blueprint`);
  const tot = materialTotals(B, p4 ? [p4.row, p4.row] : []);
  ok(tot.length > 0 && p4!.row.r.every(([, m, q]) => { const t = tot.find((x) => x.name === B.mats[m][0]); return !!t && t.qty >= 2 * q - 1e-9; }), `${tag}: materials of two blueprints add up`);

  // a won blueprint: its contracts are what Missions shows for the same id, alone or in a list
  const won = [...byItem].map(([it]) => blueprintOf(ix, byItem, it)!).filter((b) => b.best).slice(0, 2);
  ok(won.length === 2, `${tag}: kit blueprints with a released contract exist`);
  const mix = indexMissions(M);
  const count = (bp: string) => filterMissions(mix, { ...MISSION_FILTER, bp }).length;
  const [a, b] = won.map((w) => count(w.row.id));
  const both = count(won.map((w) => w.row.id).join(","));
  ok(a > 0 && b > 0 && both >= Math.max(a, b) && both <= a + b, `${tag}: a bp list matches any of its blueprints (${a}, ${b}, ${both})`);
  ok(missionsHref({ bp: won.map((w) => w.row.id).join(",") }).includes("%2C"), `${tag}: the list survives the link`);

  // ?add=: armour to its slot, a weapon to a free slot it fits, unknown ids reported, nothing twice
  const base = exampleKit(ch ? "ptu" : "live");
  const helm = db.armor.find((p) => p.slot === "helmet" && p.id !== base.armor!.helmet)!;
  const rifle = db.weapons.find((w) => w.subType === "Medium" && w.id !== base.guns!.primary!.id)!;
  const r = addToKit(db, base, [helm.id, rifle.id, "nope_item", rifle.id]);
  ok(r.kit.armor!.helmet === helm.id && r.kit.guns!.secondary?.id === rifle.id && r.kit.guns!.primary!.id === base.guns!.primary!.id, `${tag}: helmet replaced, rifle to the free secondary slot`);
  ok(JSON.stringify(r.unknown) === '["nope_item"]' && r.added.length === 3 && GUN_SLOTS.filter((s) => r.kit.guns?.[s]?.id === rifle.id).length === 1, `${tag}: unknown id reported, same weapon not added twice`);
  ok(addToKit(db, base, []).kit === base, `${tag}: nothing to add leaves the kit untouched`);
}
if (failed) { console.error(`kitlink: ${failed} failed`); process.exit(1); }
console.log("kitlink: all ok");
