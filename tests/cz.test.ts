// Contested zone timers (src/cz/model.ts). Run: node --no-warnings tests/cz.test.ts
import { BUILTIN, cleanState, fmtLeft, lightsAt, parseCycle, phaseAt, PRESETS, syncTo, vaultAt, windows } from "../src/cz/model.ts";
let fails = 0;
const ok = (c: boolean, m: string) => { if (!c) { console.error("FAIL", m); fails++; } else console.log("ok  ", m); };
const MIN = 60_000, t0 = BUILTIN.initialOpenTime, len = BUILTIN.openDuration + BUILTIN.closeDuration;
const s = (e: number) => lightsAt(e * MIN).map((l) => l[0]).join("");
ok(s(0) === "ggggg" && s(12) === "ggggo" && s(59) === "goooo" && s(61) === "ooooo", "open: a light goes dark every 12 min, the last 5 min dark");
ok(s(65) === "rrrrr" && s(89) === "grrrr" && s(184) === "ggggr", "closed: a light turns green every 24 min");
const a = phaseAt(t0, BUILTIN), b = phaseAt(t0 + BUILTIN.openDuration, BUILTIN), before = phaseAt(t0 - 1000, BUILTIN);
ok(a.open && a.left === BUILTIN.openDuration && !b.open && b.left === BUILTIN.closeDuration && !before.open && before.left === 1000, "phaseAt: opens and closes on time, before the first opening too");
ok(phaseAt(t0 + 40 * len + 5000, BUILTIN).left === BUILTIN.openDuration - 5000, "phaseAt: the same 40 cycles on");
for (const now of [t0 + 10 * MIN, t0 + 100 * MIN, t0 + 180 * MIN]) {
  const o = phaseAt(now, BUILTIN, syncTo("open", now, BUILTIN)), c = phaseAt(now, BUILTIN, syncTo("closed", now, BUILTIN));
  ok(Math.min(Math.abs(o.left - BUILTIN.openDuration), o.left) < 1000 && Math.min(Math.abs(c.left - BUILTIN.closeDuration), c.left) < 1000 && Math.abs(syncTo("open", now, BUILTIN)) * 1000 <= len / 2 + 1000, "syncTo: that phase starts now, the nearest way round");
}
const w = windows(t0 + 10 * MIN, BUILTIN, 0, 3), w2 = windows(t0 + 70 * MIN, BUILTIN, 0, 1);
ok(w[0].from === t0 && w[1].from === t0 + len && w[0].to === t0 + BUILTIN.openDuration && w2[0].from === t0 + len, "windows: the running one first, else the next");
ok(!!parseCycle({ ...BUILTIN, more: 1 }) && !parseCycle({ ...BUILTIN, openDuration: 1 }) && !parseCycle({ ...BUILTIN, initialOpenTime: "x" }) && !parseCycle(null) && !parseCycle("x"), "parseCycle refuses anything off");
ok(vaultAt(1000, 1000).open && vaultAt(1000 + 61_000, 1000).left === 20 * MIN - 1000 && vaultAt(1000 + 21 * MIN, 1000).open, "vault: 1 min open, 20 min closed");
ok(fmtLeft(3_723_000) === "1:02:03" && fmtLeft(59_001) === "01:00" && fmtLeft(-5) === "00:00", "fmtLeft");
const c = cleanState({ offset: 99999, ends: { "checkmate-blue-1": 5, nope: 7, "ruin-crypt": "x" as never }, vault: -1, sound: "y" as never });
ok(c.offset === 0 && Object.keys(c.ends).join() === "checkmate-blue-1" && c.vault === 0 && !c.sound && PRESETS.size === 12, "cleanState drops what does not belong");
if (fails) { console.error(`${fails} failed`); process.exit(1); }
console.log("all good");
