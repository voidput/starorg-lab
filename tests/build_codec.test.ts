// Build URL codec (src/build/codec.ts): the encoded form is frozen (TTK, stealth, crafting and ranking read it).
// Run: node --no-warnings tests/build_codec.test.ts
import { B_MAX, buildsQuery, cleanBuild, decode, encode, isStock, normalizeBuild, readBuilds, stockBuild } from "../src/build/codec.ts";
import type { BuildV1 } from "../src/build/schema.ts";
import { b64u } from "../src/shared/b64u.ts";

let fails = 0;
const ok = (c: boolean, m: string) => { if (!c) { console.error("FAIL", m); fails++; } else console.log("ok  ", m); };
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

// frozen encodings: a change here breaks every link already shared
const STOCK = "eyJ2IjoxLCJjaCI6ImxpdmUiLCJzaGlwIjoiQUVHU19HbGFkaXVzIn0";
ok(encode(stockBuild("live", "AEGS_Gladius")) === STOCK, "stock build encodes to v + ch + ship only (pinned)");
ok(eq(JSON.parse(atob(STOCK)), { v: 1, ch: "live", ship: "AEGS_Gladius" }), "pinned stock form is {v:1,ch,ship}");
ok(encode({ v: 1, ch: "live", ship: "AEGS_Gladius", slots: {}, off: [], power: {} }) === STOCK, "empty slots / off / power are dropped");
const full: BuildV1 = {
  v: 1, ch: "ptu", ship: "AEGS_Gladius",
  slots: { "shd:hardpoint_shield_generator_left": "SHLD_GODI_S01_AllStop_SCItem", "gun:hardpoint_gun_nose#1": null },
  power: { wpn: 2 }, off: ["rad:hardpoint_radar"], name: "Test", x: { stealth: { m: "nav" } },
};
const FULL = "eyJ2IjoxLCJjaCI6InB0dSIsInNoaXAiOiJBRUdTX0dsYWRpdXMiLCJzbG90cyI6eyJzaGQ6aGFyZHBvaW50X3NoaWVsZF9nZW5lcmF0b3JfbGVmdCI6IlNITERfR09ESV9TMDFfQWxsU3RvcF9TQ0l0ZW0iLCJndW46aGFyZHBvaW50X2d1bl9ub3NlIzEiOm51bGx9LCJwb3dlciI6eyJ3cG4iOjJ9LCJvZmYiOlsicmFkOmhhcmRwb2ludF9yYWRhciJdLCJuYW1lIjoiVGVzdCIsIngiOnsic3RlYWx0aCI6eyJtIjoibmF2In19fQ";
ok(encode(full) === FULL, "full build encodes to the pinned form (field order v, ch, ship, slots, power, off, name, x)");
ok(eq(decode(FULL), full), "pinned full form decodes back");
ok(encode({ name: "Test", x: full.x, off: full.off, power: full.power, slots: full.slots, ship: "AEGS_Gladius", ch: "ptu", v: 1 }) === FULL, "field order of the input does not change the encoding");

// round trips
for (const b of [stockBuild("live", "AEGS_Gladius"), stockBuild("ptu", "RSI_Polaris"), full]) ok(eq(decode(encode(b)), normalizeBuild(b)), `round trip ${b.ship} ${b.ch}`);
ok(eq(decode(encode({ v: 1, ch: "live", ship: "X", name: "Ünïcode ✓ 名" })), { v: 1, ch: "live", ship: "X", name: "Ünïcode ✓ 名" }), "UTF-8 name survives");

// unknown keys survive decode and re-encode
const fut = b64u(JSON.stringify({ v: 1, ch: "live", ship: "AEGS_Gladius", future: { a: [1, 2] }, x: { craft: { "shd:a": 3 } } }));
const d = decode(fut)!;
ok(eq(d.future, { a: [1, 2] }) && eq(d.x, { craft: { "shd:a": 3 } }), "unknown fields and x.<page> kept on decode");
ok(encode(d) === fut, "and re-encoded byte for byte");

// garbage, oversize, wrong version
ok(decode("") === null && decode(null) === null && decode(undefined) === null, "empty -> null");
ok(decode("!!!not base64!!!") === null, "not base64 -> null");
ok(decode(b64u("not json")) === null && decode(b64u("[1,2]")) === null && decode(b64u("42")) === null, "not an object -> null");
ok(decode(b64u(JSON.stringify({ v: 2, ch: "live", ship: "A" }))) === null, "v 2 -> null");
ok(decode(b64u(JSON.stringify({ v: 1, ch: "", ship: "A" }))) === null && decode(b64u(JSON.stringify({ v: 1, ch: "live" }))) === null, "missing channel or ship -> null");
ok(decode("A".repeat(B_MAX + 1)) === null, `over ${B_MAX} chars -> null`);
ok(decode(b64u(JSON.stringify({ v: 1, ch: "live", ship: "A".repeat(500) }))) === null, "oversize ship id -> null");
ok(decode(btoa("\xff\xfe{}").replace(/=+$/, "")) === null, "invalid UTF-8 -> null");

// cleaning: bad optional entries dropped, the rest kept
const c = cleanBuild({ v: 1, ch: "live", ship: "A", slots: { a: "X", b: 5, c: null, d: "" }, power: { wpn: 3, shd: -1, zz: 4, qd: "2" }, off: ["a", 7, "a"], name: "x".repeat(60), x: 5 })!;
ok(eq(c.slots, { a: "X", c: null }), "bad slot entries dropped, null (emptied) kept");
ok(eq(c.power, { wpn: 3 }), "power: known categories with a non-negative number only");
ok(eq(c.off, ["a"]) && c.name!.length === 40 && c.x === undefined, "off deduped, name cut to 40, non-object x dropped");
ok(isStock(stockBuild("live", "A")) && !isStock(c), "isStock");

// query forms
ok(buildsQuery([stockBuild("live", "AEGS_Gladius")]).toString() === "ship=AEGS_Gladius", "one stock LIVE build = ?ship= (no channel)");
ok(buildsQuery([stockBuild("ptu", "AEGS_Gladius")]).toString() === "ship=AEGS_Gladius&channel=ptu", "one stock PTU build = ?ship=&channel=ptu");
ok(buildsQuery([full]).toString() === `b=${FULL}`, "a swapped build = ?b=");
const two = buildsQuery([stockBuild("live", "A"), full]);
ok(two.getAll("b").length === 2 && !two.has("b2"), "two builds = b repeated, no b2");
ok(eq(readBuilds(`?b=${STOCK}&b=garbage&b=${FULL}`), [stockBuild("live", "AEGS_Gladius"), full]), "readBuilds keeps order, skips garbage");
ok(readBuilds(Array.from({ length: 10 }, () => `b=${STOCK}`).join("&")).length === 8, "readBuilds stops at 8");
ok(encode(stockBuild("live", "AEGS_Gladius")).length < 60, `stock link payload ${STOCK.length} chars`);

if (fails) { console.error(`${fails} failed`); process.exit(1); }
console.log("build codec: all ok");
