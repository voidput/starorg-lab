// Links to a bare spot on a planet or moon (src/map/point.ts). Run: node --no-warnings tests/map_point.test.ts
import { readFileSync } from "node:fs";
import { indexMap } from "../src/map/data.ts";
import { isPointId, pointAt, pointId, pointLoc, pointName, withPoints } from "../src/map/point.ts";
import { surfaceSites } from "../src/map/scene.ts";
import { DEFAULT_STATE, mergeState, parseState, toSearch } from "../src/map/state.ts";
import { codexLink } from "../src/shared/codexLink.ts";

let fails = 0;
const ok = (c: boolean, m: string) => { if (!c) { console.error("FAIL", m); fails++; } else console.log("ok  ", m); };
const ix = indexMap(JSON.parse(readFileSync(new URL("../public/map.json", import.meta.url), "utf8")));
const ID = "p:Nyx1:-842841_-350728_408189";

ok(pointId("Nyx1", [-842841, -350728, 408189]) === ID && pointId("Nyx1", [-0.2, 1.6, 2]) === "p:Nyx1:0_2_2", "id: whole metres, no -0");
ok(isPointId(ID) && !isPointId("s:Nyx1:45dc236f94") && !isPointId("p:Nyx1:1_2") && !isPointId("p:Nyx1:1e9_2_3") && !isPointId(`${ID} `), "only whole ids count");
const l = pointLoc(ix, ID, "Meet here");
ok(l?.n === "Meet here" && l.s === "Nyx" && l.tw === "Nyx1" && l.loc?.join() === "-842841,-350728,408189", "a spot on Nyx I");
ok(pointLoc(ix, ID)?.n === "Waypoint", "no name: a plain one");
ok(!pointLoc(ix, "p:Nope:-842841_-350728_408189") && !pointLoc(ix, "p:Nyx1:0_0_0") && !pointLoc(ix, "p:Nyx1:-8428410_0_0"), "unknown body, its middle and open space are refused");
ok(pointName(" a\u202eb\n ") === "ab" && Array.from(pointName("🚀".repeat(200))).length === 80, "names: no hidden characters, cut whole");

const at = pointAt(24.091, -157.407, 1_000_000, 5);
ok(Math.hypot(at[0] + 842841, at[1] + 350728, at[2] - 408189) < 60 && Math.abs(Math.hypot(...at) - 1_000_005) < 1e-6, "latitude / longitude / height to the body's frame");

const p = withPoints(ix, [{ id: ID, n: "x" }, { id: ID, n: "y" }, { id: "p:Nope:1_2_3", n: "" }]);
ok(p.byId.has(ID) && p.world.has(ID) && !ix.byId.has(ID) && p.D.locations.length === ix.D.locations.length + 1, "added once to a copy, the base stays as it was");
ok(surfaceSites(p, "Nyx1").some((s) => s.l.id === ID && !s.orbit), "drawn on the surface");
ok(withPoints(ix, []) === ix && withPoints(ix, [{ id: "Nyx1", n: "" }]) === ix, "nothing to add: the same index");

const q = `channel=live&sys=Nyx&sel=${ID}&pn=Meet%20here&surf=Nyx1`;
const st = mergeState({}, parseState(`?${q}`));
ok(st.sel === ID && st.pn === "Meet here" && st.surf === "Nyx1", "the link is read");
ok(parseState(`?${toSearch(st)}`).pn === "Meet here" && parseState(`?${toSearch(st)}`).sel === ID, "and written back");
ok(!toSearch({ ...st, sel: "Nyx1" }).includes("pn=") && parseState("?sel=Nyx1&pn=x").pn === "", "the name goes with the spot only");
ok(mergeState({ ...DEFAULT_STATE, sel: ID, pn: "old" }, parseState("?sys=Nyx")).pn === "", "a saved name does not leak into a link");
ok(codexLink({ body: "Nyx1", loc: l!.loc!, name: l!.n, ch: "live", sel: ID }) === "starorg-codex://nav/go?v=1&body=Nyx1&loc=-842841,-350728,408189&n=Meet%20here&ch=live&sel=p%3ANyx1%3A-842841_-350728_408189", "Codex gets the same spot");

if (fails) { console.error(`${fails} failed`); process.exit(1); }
