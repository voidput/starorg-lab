// Saved and shared waypoints (src/map/waypoints.ts). Run: node --no-warnings tests/map_waypoints.test.ts
import { addWaypoints, cleanWaypoints, decodeWaypoints, encodeWaypoints, MAX_WAYPOINTS, nextName, withoutWaypoints, type Waypoint } from "../src/map/waypoints.ts";

let fails = 0;
const ok = (c: boolean, m: string) => { if (!c) { console.error("FAIL", m); fails++; } else console.log("ok  ", m); };
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const A: Waypoint = { id: "p:Nyx1:-842841_-350728_408189", n: "Meet here" }, B: Waypoint = { id: "p:Stanton1:1_2_3", n: "a,b:c&d #1 (100%) é🚀'" };
const many = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `p:Nyx1:${i}_0_0`, n: `w${i}` }));

ok(same(decodeWaypoints(`#${encodeWaypoints([A, B])}`), [A, B]), "a list goes through a link, odd names too");
ok(!/[\s()'"#&]/.test(encodeWaypoints([A, B]).slice(3)), "nothing in the link a chat app cuts it at");
ok(same(decodeWaypoints("#me=1,2,3,Nyx&" + encodeWaypoints([A])), [A]) && withoutWaypoints("#me=1,2,3,Nyx&" + encodeWaypoints([A])) === "#me=1,2,3,Nyx" && withoutWaypoints("#" + encodeWaypoints([A])) === "", "beside a position in the hash");
ok(same(decodeWaypoints("#wp=" + encodeURIComponent(encodeWaypoints([A, B]).slice(3))), [A, B]), "a link an app escaped once more still reads");
ok(!decodeWaypoints("").length && !decodeWaypoints("#wp=").length && !decodeWaypoints("#wp=,,x:y,Nyx1:1_2:z").length && decodeWaypoints("#wp=Nyx1:1_2_3:%E0%A4%A")[0].n === "", "broken links: what can be read, no throw");
ok(encodeWaypoints([]) === "", "no list, no hash");

ok(same(cleanWaypoints([A, { ...A, n: "twice" }, null, 5, { id: "s:Nyx1:x", n: "" }, { id: B.id, n: 7 }]), [A, { id: B.id, n: "" }]) && !cleanWaypoints("x").length && !cleanWaypoints(undefined).length, "stored data: bad rows and doubles dropped");
ok(cleanWaypoints(many(500)).length === MAX_WAYPOINTS && decodeWaypoints("#" + encodeWaypoints(many(500))).length === MAX_WAYPOINTS, "never more than the limit");

ok(same(addWaypoints([A], [{ ...A, n: "theirs" }, B, B]), [A, B]), "adding: a spot keeps its own name, once each");
ok(addWaypoints(many(MAX_WAYPOINTS - 1), [A, B]).length === MAX_WAYPOINTS, "adding stops at the limit");
const l = [A]; ok(addWaypoints(l, [A]) === l, "nothing new: the same list");
ok(nextName([]) === "Waypoint 1" && nextName([{ id: A.id, n: "Waypoint 1" }, { id: B.id, n: "Waypoint 3" }]) === "Waypoint 2", "the first free name");

if (fails) { console.error(`${fails} failed`); process.exit(1); }
