// Daylight page rows (src/daylight/model.ts). Run: node --no-warnings tests/daylight.test.ts
import { rowOf, sortRows, ticks, type Spot } from "../src/daylight/model.ts";
let fails = 0;
const ok = (c: boolean, m: string) => { if (!c) { console.error("FAIL", m); fails++; } else console.log("ok  ", m); };
const near = (a: number | undefined, b: number, eps = 1e-6) => a !== undefined && Math.abs(a - b) <= eps;
const at = (name: string, lon: number, lat = 0): Spot => ({ id: name, name, lat, lon });
const sun = { lat: 0, lon: 0 }, rot = 4;
const noon = rowOf(at("noon", 0), sun, rot), eve = rowOf(at("eve", 80), sun, rot), night = rowOf(at("night", 180), sun, rot), dawn = rowOf(at("dawn", -100), sun, rot);
ok(noon.light && near(noon.left, 1) && near(noon.back, 3) && noon.hour === 12, "noon: a quarter day of light left, sunrise after three quarters");
ok(eve.light && eve.left! < 0.2 && !night.light && near(night.left, 1), "evening is nearly over; midnight waits a quarter day");
ok(near(noon.lit.reduce((s, [a, b]) => s + b - a, 0), 0.5) && near(night.lit.reduce((s, [a, b]) => s + b - a, 0), 0.5), "on the equator half the day is lit");
const { light, dark } = sortRows([eve, night, noon, dawn]);
ok(light.map((r) => r.name).join() === "noon,eve" && dark.map((r) => r.name).join() === "dawn,night", "most light first; first to get light first");
const pole = rowOf(at("pole", 0, 85), { lat: 20, lon: 180 }, rot);
ok(pole.light && pole.left === undefined && pole.lit[0][1] === 1, "a pole that faces the sun is always light");
const t = ticks(Date.UTC(2026, 0, 1, 7, 56), 2.5);
ok(t.length === 5 && t.every((x) => x.t % 1_800_000 === 0 && x.at > 0 && x.at < 1) && ticks(0, 6).every((x) => x.t % 3_600_000 === 0), "ticks: half hours on short days, hours on long ones");
if (fails) { console.error(`${fails} failed`); process.exit(1); }
console.log("all good");
