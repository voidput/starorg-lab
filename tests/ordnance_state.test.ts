// Ordnance saved-settings helpers. Run: node --no-warnings tests/ordnance_state.test.ts
import { changedFrom, nameFor } from "../src/ordnance/state.ts";

let fails = 0;
const ok = (c: boolean, m: string) => { if (!c) { console.error("FAIL", m); fails++; } else console.log("ok  ", m); };

const base = { irA: 1000, fl: 20, csM: 1 };
const v = { irA: 1000, fl: 30, csM: 1, spd: 200 };
const ch = changedFrom(v, base, ["irA", "fl", "csM", "spd"] as const);
ok(JSON.stringify(ch) === JSON.stringify({ fl: 30, spd: 200 }), "only edited / baseline-less keys are kept");
ok(Object.keys(changedFrom({}, base, ["irA"] as const)).length === 0, "missing value skipped");

ok(nameFor(null, "a", "A") === "A", "no URL id: saved name used");
ok(nameFor("a", "a", "A") === "A", "URL id == saved id: saved name used");
ok(nameFor("b", "a", "A") === undefined, "URL id differs: name dropped");
ok(nameFor("", "a", "A") === "A", "empty attacker: name kept");

if (fails) process.exit(1);
