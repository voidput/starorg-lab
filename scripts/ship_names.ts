// public/ship-names.json: the ships that have a page (ship.html), for RSI+ to know which links lead somewhere.
// Run after a new public/loadout.json: npm run bake:ship-names. tests/ship.test.ts fails when it is behind.
import { readFileSync, writeFileSync } from "node:fs";
import { shipNames } from "../src/ship/model.ts";

const at = (f: string) => new URL(`../public/${f}`, import.meta.url);
const names = shipNames(JSON.parse(readFileSync(at("loadout.json"), "utf8")));
writeFileSync(at("ship-names.json"), `${JSON.stringify(names)}\n`);
console.log(`ship-names.json: ${names.ships.length} ships, ${names.build}`);
