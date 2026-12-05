// indexOrdnance drops ships baked with cs null (no cross section in the dump). Run: node --no-warnings tests/ordnance_index.test.ts
import { indexOrdnance } from "../src/ordnance/lib.ts";

let fails = 0;
const ok = (c: boolean, m: string) => { if (!c) { console.error("FAIL", m); fails++; } else console.log("ok  ", m); };

const ship = (id: string, cs: unknown) => ({ id, name: id, size: 1, bbox: { x: 1, y: 1, z: 1 }, cs, missiles: [], cm: [] });
const ix = indexOrdnance({ ships: [ship("A", { x: 1, y: 2, z: 3 }), ship("B", null)], missiles: [], countermeasures: [] });
ok(ix.D.ships.length === 1 && ix.ship.has("A") && !ix.ship.has("B"), "ship with cs null is not offered");

// the real files: every ship the page keeps has a cross section
for (const f of ["ordnance.json", "ordnance-ptu.json"]) {
  const d = indexOrdnance(JSON.parse((await import("node:fs")).readFileSync(new URL(`../public/${f}`, import.meta.url), "utf8")));
  ok(d.D.ships.length > 0 && d.D.ships.every((s) => s.cs && s.cs.x > 0), `${f}: kept ships all have a cross section`);
}
if (fails) process.exit(1);
