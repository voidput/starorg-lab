// Baked loadout data (public/loadout*.json from scripts/build_loadout.py): slot keys, stock ids, build stamps.
// Run: node --no-warnings tests/loadout_data.test.ts
import { readFileSync } from "node:fs";
import { itemOf } from "../src/build/resolve.ts";
import { SLOT_CATS, type LoadoutData } from "../src/build/schema.ts";
import type { TtkData } from "../src/ttkmodel.ts";

let fails = 0;
const ok = (c: boolean, m: string) => { if (!c) { console.error("FAIL", m); fails++; } else console.log("ok  ", m); };
const read = (f: string) => JSON.parse(readFileSync(new URL(`../public/${f}`, import.meta.url), "utf8"));

const idx = read("loadout-channels.json") as { id: string; file: string; build: string }[];
const ttkIdx = read("ttk-channels.json") as { id: string; file: string; build: string }[];
ok(Array.isArray(idx) && idx.some((c) => c.id === "live" && c.file === "loadout.json"), "channel index lists LIVE loadout.json");

for (const ch of idx) {
  const L = read(ch.file) as LoadoutData, f = ch.file;
  const tf = ttkIdx.find((c) => c.id === ch.id)?.file;
  const T = tf ? read(tf) as TtkData : null;
  ok(L.channel === ch.id && L.build === ch.build, `${f}: channel + build match the index (${L.build})`);
  ok(!!T && T.build === L.build, `${f}: same game build as ${tf} (${T?.build})`);
  ok(L.ships.length > 250, `${f}: ${L.ships.length} ships`);
  const tIds = new Set(T?.ships.map((s) => s.id));
  ok(L.ships.every((s) => tIds.has(s.id) || !(s.armor.health || s.totals.shieldHealth)), `${f}: every ship TTK can target has the same id in ${tf}`);
  let dupKeys = 0, badCat = 0, unresolved: string[] = [], slots = 0;
  for (const s of L.ships) {
    const keys = new Set<string>();
    for (const x of s.slots) {
      slots++;
      if (keys.has(x.key)) dupKeys++;
      keys.add(x.key);
      if (!SLOT_CATS.includes(x.cat) || !x.key.startsWith(`${x.cat}:`)) badCat++;
      const known = x.cat === "gun" ? T?.guns.some((g) => g.id === x.stock) || !!itemOf(L, x.stock)
        : x.cat === "msl" ? T?.missiles.some((m) => m.id === x.stock)
        : x.cat === "tool" ? !!itemOf(L, x.stock) : itemOf(L, x.stock)?.cat === x.cat;
      if (!known) unresolved.push(`${s.id} ${x.key} ${x.stock}`);
    }
  }
  ok(dupKeys === 0, `${f}: every slot key unique per ship (${slots} slots)`);
  ok(badCat === 0, `${f}: slot keys start with their category`);
  ok(unresolved.length === 0, `${f}: every stock id resolves${unresolved.length ? `: ${unresolved.slice(0, 5).join("; ")} (+${unresolved.length - 5})` : ""}`);
  ok(L.ships.every((s) => s.slots.every((x) => x.count === 1)), `${f}: one item per slot`);
  ok(L.ships.every((s) => s.slots.every((x) => x.flagsKnown || x.locked)), `${f}: ports without flags are locked`);
  const editTok = (x: { flags?: string[] }) => (x.flags ?? []).some((t) => /editable|swaponly/i.test(t));
  ok(L.ships.every((s) => s.slots.every((x) => x.flagsKnown === editTok(x))), `${f}: flags known only when they carry an edit token (editable / uneditable / swaponly)`);
  ok(L.ships.every((s) => s.slots.every((x) => !["ls", "qe", "jd", "ft", "qft", "tool"].includes(x.cat) || x.locked)), `${f}: categories out of scope are locked`);
  const keyRe = /^(pp|cool|shd|qd|rad|ls|qe|jd|ft|qft):[a-z0-9_]+$|^(gun|tool):[a-z0-9_]+#\d+$|^msl:[a-z0-9_]+#\d+$/;
  const badKeys = L.ships.flatMap((s) => s.slots.filter((x) => !keyRe.test(x.key)).map((x) => `${s.id} ${x.key}`));
  ok(badKeys.length === 0, `${f}: slot keys are lower case <cat>:<port> / <cat>:<port>#<n>${badKeys.length ? `: ${badKeys.slice(0, 4).join("; ")}` : ""}`);
  // flight: new-model fields only under flight.unconfirmed
  ok(L.ships.every((s) => !s.flight || !("boost" in s.flight) && !("positiveLinearTimeToFullSpeed" in s.flight)), `${f}: boost block and time to full speed only under flight.unconfirmed`);
  ok(L.ships.filter((s) => s.flight).length > 200, `${f}: ${L.ships.filter((s) => s.flight).length} ships with flight data`);
}

if (fails) { console.error(`${fails} failed`); process.exit(1); }
console.log("loadout data: all ok");
