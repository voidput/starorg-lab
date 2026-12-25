// Links that name a ship or an ore: found, not found, none. The parameter names (channel, ship, tab, ore) are used by
// StarOrg Codex: do not rename them. Run: node --no-warnings tests/link_miss.test.ts
import { readFileSync } from "node:fs";
const at = (search: string) => { (globalThis as { location?: unknown }).location = { search, origin: "", pathname: "/x.html", hash: "" }; };
const store = new Map<string, string>();
Object.assign(globalThis, { localStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v), removeItem: (k: string) => store.delete(k) } });
at("");
const { linkMiss, missText } = await import("../src/shared/linkMiss.ts");
const { initialState } = await import("../src/ttk/persist.ts");
const ord = await import("../src/ordnance/state.ts");
const fire = await import("../src/fire/persist.ts");
const map = await import("../src/map/state.ts");
type DataSets = Parameters<typeof initialState>[0];

let fails = 0;
const ok = (c: boolean, m: string) => { if (!c) { console.error("FAIL", m); fails++; } else console.log("ok  ", m); };
const json = (f: string) => JSON.parse(readFileSync(new URL(`../public/${f}`, import.meta.url), "utf8"));

ok(missText(linkMiss("AEGS_Example", false, "Aegis Gladius")!, "LIVE") === "AEGS_Example is not in the Lab's LIVE data yet. Showing Aegis Gladius.", "the notice names what was asked and what is shown");
ok(!linkMiss(null, false, "x") && !linkMiss("", false, "x") && !linkMiss("  ", false, "x") && !linkMiss("A", true, "x"), "no notice without a ship, or when it was found");
ok(linkMiss("a".repeat(500), false, "x")!.asked.length === 61, "a long value is cut");

const DS = { live: json("ttk.json") } as DataSets;
const ttk = (q: string) => { at(q); return initialState(DS); };
let r = ttk("?channel=live&ship=AEGS_Gladius");
ok(r.st.ship === "Aegis Gladius" && r.st.channel === "live" && !r.miss, "ttk: known id");
ok(!ttk("?ship=Aegis%20Gladius").miss, "ttk: a name works too");
r = ttk("?channel=live&ship=AEGS_Example");
ok(r.miss?.asked === "AEGS_Example" && r.miss.shown === r.st.ship, "ttk: unknown id is reported with the ship shown");
ok(!ttk("").miss && !ttk("?channel=live").miss, "ttk: no ship, no notice");

at("?channel=live&ship=AEGS_Gladius");
ok(ord.readUrl().ship === "AEGS_Gladius" && ord.readUrl().channel === "live", "ordnance: reads channel and ship");
ok(fire.readUrl().ship === "AEGS_Gladius" && fire.readUrl().channel === "live", "fire: reads channel and ship");
for (const f of ["ttk", "ordnance", "fire"]) ok(json(`${f}.json`).ships.some((s: { id: string }) => s.id === "AEGS_Gladius"), `${f}.json: ships go by record id`);

const m = map.parseState("?channel=live&tab=mining&ore=quantainium");
ok(m.channel === "live" && m.tab === "mining" && m.ore === "quantainium" && !!json("map.json").mining.ores.quantainium, "map: reads channel, tab and ore");

if (fails) { console.error(`${fails} failed`); process.exit(1); }
console.log("all good");
