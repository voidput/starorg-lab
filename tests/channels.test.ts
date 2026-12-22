// Channel index rules (src/shared/channels.ts): build compare, PTU hidden once LIVE has passed it.
// Run: node --no-warnings tests/channels.test.ts
import { compareBuilds, parseChannels, staleChannels } from "../src/shared/channels.ts";

let fails = 0;
const ok = (c: boolean, m: string) => { if (!c) { console.error("FAIL", m); fails++; } else console.log("ok  ", m); };
const idx = (live?: string, ptu?: string) => parseChannels([
  { id: "live", file: "x.json", build: live },
  ...(ptu === undefined ? [] : [{ id: "ptu", file: "x-ptu.json", build: ptu }]),
]);

ok(compareBuilds("5.0.205.33738", "5.0.204.47090") > 0, "5.0.205.33738 is newer than 5.0.204.47090");
ok(compareBuilds("4.10.201.48085", "5.0.204.35660") < 0, "4.10 is older than 5.0");
ok(compareBuilds("4.10.0.1", "4.9.0.1") > 0, "parts compare as numbers, not text");
ok(compareBuilds("5.0.204.47090", "5.0.204.47090") === 0, "same build is equal");
ok(staleChannels(idx("5.0.205.33738", "5.0.204.47090")).join() === "ptu", "LIVE past PTU: PTU hidden");
ok(staleChannels(idx("4.10.201.48085", "5.0.204.35660")).length === 0, "PTU ahead of LIVE: shown");
ok(staleChannels(idx("5.0.204.47090", "5.0.204.47090")).length === 0, "same build: shown");
ok(staleChannels(idx("5.0.205.33738")).length === 0, "no PTU entry: nothing to hide");
ok(staleChannels(idx(undefined, "5.0.204.47090")).length === 0, "no LIVE build: shown");

if (fails) { console.error(`${fails} failed`); process.exit(1); }
