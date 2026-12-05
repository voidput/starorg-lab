// Missile lock + countermeasure model checks. Run: node --no-warnings tests/cm.test.ts
import { readFileSync } from "node:fs";
import { shipSignal, lockCheck, falloff, pSeduce, planCM, verdict, hideLevel, separation, DEFAULT_MODEL, LEGACY_MODEL, type Ordnance } from "../src/cm.ts";
const ok = (c: boolean, m: string) => { if (!c) { console.error("FAIL", m); process.exitCode = 1; } else console.log("ok  ", m); };
const d: Ordnance = JSON.parse(readFileSync(new URL("../public/ordnance.json", import.meta.url), "utf8"));
const ship = (n: string) => d.ships.find((s) => s.name === n)!;
const mis = (id: string) => d.missiles.find((m) => m.id === id)!;
const cm = (id: string) => d.countermeasures.find((c) => c.id === id)!;
// pre-audit checks run on LEGACY_MODEL (flare roll, no amplifier on pull): they must reproduce the old numbers
const md = LEGACY_MODEL;
const full = { az: 0, el: 0, emPct: 1, irPct: 1 };

ok(d.missiles.length > 30 && d.ships.length > 100 && d.countermeasures.length >= 4, "ordnance.json populated");
// pure functions
ok(falloff(0, 700, 4.5) === 1 && Math.abs(falloff(700, 700, 4.5) - 0.5) < 1e-12 && falloff(1400, 700, 4.5) < 0.05, "falloff 1 / 0.5 at R / ~0 at 2R");
ok(pSeduce(0.9, 1, 1, 1.7) === 0 && pSeduce(2, 1, 1, 1.7) === 1 && Math.abs(pSeduce(1.35, 1, 1, 1.7) - 0.5) < 1e-12, "pSeduce linear in resilience band");
// CS projected area: nose, side, top pick the matching axes
const p = ship("RSI Perseus");
ok(Math.abs(shipSignal(p, "CrossSection", full) - p.cs.y) < 1e-6, "CS nose = Y");
ok(Math.abs(shipSignal(p, "CrossSection", { ...full, az: 90 }) - p.cs.x) < 1e-6, "CS beam = X");
ok(Math.abs(shipSignal(p, "CrossSection", { ...full, el: 90 }) - p.cs.z) < 1e-6, "CS top = Z");
ok(shipSignal(p, "Electromagnetic", { ...full, emPct: 0.5, mode: "all" }) === p.em * 0.5 * p.mult.em, "EM scales with level");
// torpedo vs fighter: Argos (CS min 9 → 9k) cannot lock a Gladius nose-on (CS Y 1731)
const argos = mis("misl_s09_cs_taln_argos"), glad = ship("Aegis Gladius");
ok(!lockCheck(argos, shipSignal(glad, "CrossSection", full), md).ok, "Argos cannot lock Gladius nose-on (×1000 scale)");
ok(lockCheck(argos, shipSignal(p, "CrossSection", { ...full, el: 90 }), md).ok, "Argos locks Perseus from above");
// Perseus from above has CS 35k > Joker flare CS 20k → flares cannot seduce a CS torp there
const jf = cm("jokr_flare");
ok(verdict(argos, p, { ...full, el: 90 }, jf, md).v === "immune", "Perseus top-aspect immune to Joker flares vs CS torp");
ok(verdict(argos, p, full, jf, md).v !== "nolock", "Perseus nose-on still lockable");
// plan sanity
const plan = planCM(mis("misl_s02_ir_fski_ignite"), cm("behr_flare"), shipSignal(glad, "Infrared", full), md, { range: 3000, closure: 0, accel: 0, goal: 0.95 });
ok(plan.pOne > 0 && plan.pOne < 1 && plan.burst === Math.ceil(Math.log(0.05) / Math.log(1 - plan.pOne)) && plan.window > 0,
  `Gladius vs Ignite: BEHR flare p=${plan.pOne.toFixed(2)} → burst ${plan.burst} (window ${plan.window.toFixed(1)} s, flight ${plan.flight.toFixed(1)} s)`);
const stack = planCM(mis("misl_s02_ir_fski_ignite"), cm("behr_flare"), shipSignal(glad, "Infrared", full), { ...md, roll: "stack" }, { range: 3000, closure: 0, accel: 0, goal: 1 });
ok(stack.burst === 2, `stacked: 2 BEHR flares beat r=1.7 on Gladius IR (got ${stack.burst})`);
ok(Math.abs(plan.immuneAbove - 20000) < 1e-6, "immune above = decoy IR / resilienceMin");
// noise cloud: edge starts at centre − radius, never negative
ok(separation(cm("jokr_chaff"), 5, 0) === 0, "Joker noise cloud envelops the ship (edge ≤ 0)");
// hiding: IR missile lock threshold reachable by turning down
const h = hideLevel(mis("misl_s02_ir_fski_ignite"), glad, full, md);
ok(h !== null && h > 0 && h <= 1, `Gladius hides from Ignite below ${(h! * 100).toFixed(0)}% IR`);
const h2 = hideLevel(mis("misl_s02_ir_fski_ignite"), glad, full, { ...md, ampOnLock: true })!;
ok(h2 < h!, `amplifier on lock makes hiding harder (${(h2 * 100).toFixed(0)}%)`);
ok(hideLevel(argos, glad, full, md) === null, "CS cannot be turned down");
// salvo: releases shared, cost grows with span not count
{
  const { salvo, neededVsSignal } = await import("../src/cm.ts");
  const ign = mis("misl_s02_ir_fski_ignite"), bf = cm("behr_flare"), gsig = shipSignal(glad, "Infrared", full);
  const o = { range: 3000, closure: 0, accel: 0, goal: 0.9, n: 1, interval: 0 };
  const one = salvo(ign, gsig, bf, 48, undefined, 0, md, o), four = salvo(ign, gsig, bf, 48, undefined, 0, md, { ...o, n: 4 });
  ok(one.decoy!.needed === four.decoy!.needed, `4 simultaneous = same flares as 1 (${one.decoy!.needed})`);
  const rip = salvo(ign, gsig, bf, 48, undefined, 0, md, { ...o, n: 4, interval: 5 });
  ok(rip.decoy!.needed > one.decoy!.needed, `rippled salvo costs more (${rip.decoy!.needed})`);
  const dry = salvo(ign, gsig, bf, 0, undefined, 0, { ...md, ampOnLock: true }, { ...o, n: 2 });
  ok(Math.abs(dry.hits - 2) < 1e-9, "no flares → every locked missile hits");
  const nolock = salvo(argos, shipSignal(glad, "CrossSection", full), bf, 0, undefined, 0, md, o);
  ok(!nolock.locks && nolock.hits === 0, "no lock → no hits");
  const sw = neededVsSignal(ign, bf, { ...md, ampOnLock: true }, o, [5000, 10000, 15000, 25000]);
  ok(sw[0].need <= sw[1].need && sw[1].need <= sw[2].need && sw[3].need === Infinity, `flares needed rises with IR, ∞ past decoy: ${sw.map((x) => x.need).join(",")}`);
}
// burst override: fewer per press → lower chance, fewer used; recommended unchanged
{
  const { salvo } = await import("../src/cm.ts");
  const ign = mis("misl_s02_ir_fski_ignite"), bf = cm("behr_flare"), gsig = shipSignal(glad, "Infrared", full);
  const o = { range: 3000, closure: 0, accel: 0, goal: 0.9, n: 1, interval: 0 }, m2 = { ...md, ampOnLock: true };
  const auto = salvo(ign, gsig, bf, 48, undefined, 0, m2, o).decoy!, one = salvo(ign, gsig, bf, 48, undefined, 0, m2, { ...o, decBurst: 1 }).decoy!;
  ok(one.burst === 1 && one.recBurst === auto.burst && one.pPress < auto.pPress && one.needed < auto.needed,
    `burst 1: ${pct(one.pPress)}/press, ${one.needed} used vs auto ${auto.burst}/press ${pct(auto.pPress)}`);
  function pct(x: number) { return `${Math.round(x * 100)}%`; }
}

// ===== audit upgrades =====
{
  const C = await import("../src/cm.ts");
  const { salvo } = C;
  const near = (a: number, b: number, e = 1e-6) => Math.abs(a - b) <= e;
  const ign = mis("misl_s02_ir_fski_ignite"), bf = cm("behr_flare"), jc = cm("jokr_chaff"), tc = cm("taln_chaff");
  const scim = mis("misl_s05_em_taln_scimitar");
  const D = C.DEFAULT_MODEL, L = C.LEGACY_MODEL;
  const gIR = shipSignal(glad, "Infrared", full);
  const pTop = shipSignal(p, "CrossSection", { ...full, el: 90 });
  const po = { range: 3000, closure: 0, accel: 0, goal: 1 };

  // --- U1: amplifier in the pull test, scaled by lock quality
  ok(C.ampAt(argos, 0) === 1 && C.ampAt(argos, 1) === 5 && C.ampAt(argos, 0.5) === 3 && C.ampAt(argos, 2) === 5, "U1 ampAt Argos 0/0.5/1 → 1/3/5 (clamped)");
  ok(argos.lockIncreaseRate === 0.6 && argos.lockDecreaseRate === 9999, "U1 lockIncreaseRate / lockDecreaseRate baked (Argos 0.6 / 9999)");
  ok(near(C.lockQuality(argos, 1), 0.6) && C.lockQuality(argos, 10) === 1 && C.lockQuality(argos, 0) === 0, "U1 lockQuality = held × lockIncreaseRate, clamped");
  ok(near(C.lockQuality({ ...argos, lockIncreaseRate: undefined }, 2.5), 0.5), "U1 lockQuality falls back to 1/lockTime");
  ok(near(gIR, 16407.6, 1e-6), `U1 Gladius IR (SCM) = 14520 × 1.13 = ${gIR}`);
  const s1 = planCM(ign, bf, gIR, D, { ...po, lockQuality: 1 }), s0 = planCM(ign, bf, gIR, D, { ...po, lockQuality: 0 });
  ok(s1.burst === 4 && s0.burst === 2, `U1 stack Gladius vs Ignite II, Behring: q=1 burst ${s1.burst} (4), q=0 burst ${s0.burst} (2)`);
  ok(s1.burst === Math.ceil(1.7 * 16407.6 * 2.5 / 20000), "U1 burst = ceil(1.7 × 16407.6 × 2.5 / 20000)");
  const f1 = planCM(ign, bf, gIR, { ...D, roll: "flare" }, { ...po, lockQuality: 1 });
  ok(f1.pOne === 0 && near(f1.immuneAbove, 8000), `U1 flare + amp, q=1: pOne ${f1.pOne}, immuneAbove ${f1.immuneAbove} (8000)`);
  let prev = 0, mono = true;
  for (let q = 0; q <= 1.0001; q += 0.1) { const b = planCM(ign, bf, gIR, D, { ...po, lockQuality: q }).burst; if (b < prev) mono = false; prev = b; }
  ok(mono, "U1 burst needed non-decreasing in lock quality");
  ok(planCM(ign, bf, gIR, { ...D, roll: "stack" }, po).burst === s1.burst, "U1 lockQuality default = 1 (worst case)");
  const legacyStack = planCM(ign, bf, gIR, { ...L, roll: "stack" }, po);
  ok(legacyStack.burst === 2 && legacyStack.amp === 1, "U1 ampOnPull false = old stack numbers");
  ok(C.pBurst(ign, s1, 4, gIR, D) === s1.pRelease && C.pBurst(ign, s1, 2, gIR, D, 0) === 1, "U1 pBurst uses plan amp; explicit q overrides");
  const cc = C.cmCurve(ign, bf, gIR, 0), cc5 = C.cmCurve(ign, bf, gIR, 0, 0.25, 2.5);
  ok(cc.length === cc5.length && cc[0].p > 0 && cc5[0].p === 0 && cc[0].weight === cc5[0].weight, "U1 cmCurve tgtAmp trailing param (default 1)");

  // --- U2: default switches + roll-aware verdict
  ok(D.roll === "stack" && D.ampOnPull === true && D.ampOnLock === false && D.minScale === 1000, "U2 DEFAULT_MODEL stack + ampOnPull, ampOnLock off, ×1000");
  ok(L.roll === "flare" && L.ampOnPull === false, "U2 LEGACY_MODEL = old defaults");
  const top = { ...full, el: 90 }, jf2 = cm("jokr_flare");
  ok(near(pTop, 35430), "U2 Perseus top CS 35430");
  const vp = verdict(argos, p, top, jf2, D, { stock: 50 }), vi = verdict(argos, p, top, jf2, D, { stock: 8 });
  ok(vp.needMin === 9 && vp.need === 16 && vp.v === "partial" && vi.v === "immune", `U2 Perseus top vs Argos, Joker: needMin ${vp.needMin} (9), need ${vp.need} (16), stock 50 ${vp.v}, stock 8 ${vi.v}`);
  ok(verdict(argos, p, top, jf2, D).v === "partial", "U2 stack verdict without stock: a burst can win → partial (not immune)");
  ok(verdict(argos, p, top, jf2, L).v === "immune", "U2 LEGACY verdict still immune");
  ok(verdict(argos, p, top, jf2, D, { lockQuality: 0 }).need === Math.ceil(1.7 * 35430 / 20000), "U2 verdict lockQuality 0 drops the amplifier");
  const mcs = { ...D, minScaleBy: { cs: 100 } };
  ok(C.lockNeed(argos, mcs) === 900 && C.lockNeed(ign, mcs) === C.lockNeed(ign, L) && C.lockNeed(argos, D) === 9000, "U2 lockNeed minScaleBy {cs:100}: Argos 900, IR unchanged");
  ok(lockCheck(argos, 1000, mcs).ok && !lockCheck(argos, 1000, D).ok, "U2 lockCheck honours minScaleBy");
  ok(hideLevel(ign, glad, full, { ...D, minScaleBy: { ir: 500 } })! < hideLevel(ign, glad, full, D)!, "U2 hideLevel uses lockNeed");

  // --- U3: combat EM drops the quantum drive
  ok(shipSignal(p, "Electromagnetic", full) === 37418, `U3 Perseus EM SCM = 71218 − 33800 = ${shipSignal(p, "Electromagnetic", full)}`);
  ok(shipSignal(p, "Electromagnetic", { ...full, mode: "all" }) === 71218, "U3 Perseus EM all = 71218");
  ok(shipSignal(p, "Electromagnetic", { ...full, mode: "nav" }) === 67098, "U3 Perseus EM NAV = 71218 − 2×2060 = 67098");
  const bare = { ...p, emParts: undefined, irParts: undefined };
  ok(shipSignal(bare, "Electromagnetic", { ...full, emPct: 0.5 }) === p.em * 0.5 * p.mult.em, "U3 ship without emParts = em × pct × mult");
  ok(d.ships.every((s) => s.emParts && Math.abs(Object.values(s.emParts).reduce((a, b) => a + (b ?? 0), 0) - s.em) <= 0.5 && Math.abs(Object.values(s.irParts!).reduce((a, b) => a + (b ?? 0), 0) - s.ir) <= 0.5), "U3 Σ emParts / irParts = em / ir on every baked ship");
  ok(shipSignal(p, "Infrared", full) === 23200, "U3 Perseus IR SCM unchanged (23200)");
  ok(C.emFloor === 0.7, "U3 emFloor 0.7");
  const hg = hideLevel(ign, glad, full, D)!;
  ok(C.hideReachable(ign, glad, full, D) === (hg >= 0.7) && C.hideReachable(ign, glad, full, D, true) && !C.hideReachable(argos, glad, full, D), `U3 hideReachable: Gladius vs Ignite hide ${hg.toFixed(2)} ≥ floor? ${hg >= 0.7}; CS never`);

  // --- U4: launcher fire rate and burst timing
  const pl = p.cml!.find((x) => x.ammo === "jokr_flare")!, pn = p.cml!.find((x) => x.ammo === "jokr_chaff")!, gl = glad.cml!.find((x) => x.ammo === "behr_flare")!;
  ok(pl.launchers === 2 && pl.capacity === 25 && pl.fireRate === 300 && pl.cooldown === 1 && pl.mode === "burst", "U4 Perseus decoy launcher baked 2 × 25, 300 rpm, 1.0 s");
  ok(pn.mode === "single" && pn.fireRate === 50 && pn.cooldown === 0, "U4 Perseus noise launcher single, 50 rpm");
  const arrEq = (a: number[], b: number[]) => a.length === b.length && a.every((x, i) => near(x, b[i], 1e-3));
  ok(arrEq(C.releaseTimes(pl, 2), [0, 0]) && arrEq(C.releaseTimes(pl, 6), [0, 0, 0.2, 0.2, 0.4, 0.4]), "U4 releaseTimes Perseus b=2 / b=6");
  ok(near(C.pressCycle(pl, 2), 1.0) && near(C.pressCycle(pl, 6), 1.4), "U4 pressCycle Perseus 2 → 1.0 s, 6 → 1.4 s");
  ok(arrEq(C.releaseTimes(gl, 4), [0, 0.1333, 0.2667, 0.4]), "U4 releaseTimes Gladius b=4 (450 rpm)");
  ok(arrEq(C.releaseTimes({ ...pn, launchers: 1 }, 2), [0, 1.2]), "U4 noise 50 rpm single: 1.2 s apart");
  ok(arrEq(C.releaseTimes(pl, 4, { together: false }), [0, 0.1, 0.2, 0.3]), "U4 alternating launchers interleave");
  let maOk = true, maPrev = 0;
  for (const life of [2, 4, 8, 12, 20]) { const a = C.maxAlive(pl, { ...jf2, lifetime: life }, 2, 50); if (a > 50 || a < maPrev) maOk = false; maPrev = a; }
  ok(maOk && C.maxAlive(pl, jf2, 2, 10) <= 10, "U4 maxAlive ≤ stock, monotone in lifetime");
  const a2 = C.maxAlive(pl, jf2, 2, 50), a1 = C.maxAlive({ ...pl, launchers: 1 }, jf2, 1, 25);
  ok(a2 >= 16 && a1 < 16, `U4 16 Joker flares alive: 2 launchers × burst 2 → ${a2} (feasible); 1 launcher × 1 → ${a1} (infeasible)`);
  const so = { range: 10000, closure: 0, accel: 0, goal: 1, n: 1, interval: 0 };
  const sv = salvo(argos, pTop, jf2, 50, undefined, 0, D, { ...so, launcher: { decoy: pl } }).decoy!;
  ok(sv.burst === 16 && isFinite(sv.needed) && sv.pPress === 1 && (sv.spacing ?? 0) >= C.pressCycle(pl, 16), `U4 Perseus vs Argos burst 16 with launcher: pPress ${sv.pPress}, spacing ${sv.spacing?.toFixed(2)} s`);
  const slow = { ...pl, launchers: 1, fireRate: 6 };
  ok(salvo(argos, pTop, jf2, 50, undefined, 0, D, { ...so, launcher: { decoy: slow } }).decoy!.needed === Infinity, "U4 burst that cannot be out at once → needed ∞");
  const r0 = salvo(ign, gIR, bf, 48, undefined, 0, L, { ...so, range: 3000, goal: 0.9, n: 3, interval: 2 }), r0b = salvo(ign, gIR, bf, 48, undefined, 0, L, { ...so, range: 3000, goal: 0.9, n: 3, interval: 2 });
  ok(JSON.stringify(r0) === JSON.stringify(r0b) && r0.decoy!.spacing === r0.decoy!.plan.window && r0.decoy!.maxAlive === undefined, "U4 salvo without launcher unchanged (spacing = window)");
  ok(C.stackedWeight(ign, bf, [0, 0], 0, 0) === 40000 && C.stackedWeight(ign, bf, [0], 9, 0) === 0, "U4 stackedWeight sums live rounds");

  // --- U5 (part A): engagement envelope
  const ea = C.engagement(argos, 10000, 0);
  ok(ea.minRange === 2500 && ea.maxRange === 40000 && argos.safetyDistance === 1500, `U5 Argos minRange ${ea.minRange} (2500), maxRange ${ea.maxRange} (40000)`);
  const ei = C.engagement(ign, 1000, 0);
  ok(!ei.armed && near(ei.flight, 1000 / 1029), "U5 Ignite II at 1000 m: flight 0.97 s < arm 1.25 → not armed");
  const kOpts = { range: 1000, closure: 0, accel: 0, goal: 0.9, n: 1, interval: 0 };
  ok(salvo(ign, gIR, undefined, 0, undefined, 0, { ...L, ampOnLock: true }, { ...kOpts, kinematics: true }).hits === 0 && salvo(ign, gIR, undefined, 0, undefined, 0, { ...L, ampOnLock: true }, kOpts).hits === 1, "U5 kinematics flag: unarmed missile = no hit; without flag unchanged");

  // --- U6: noise cloud in the world frame, damp switch
  ok(separation(jc, 5, 0) === 0 && C.noiseSeparation(jc, 5, { accel: 0, shipSpeed: 0 }) === 0, "U6 jokr_chaff shipSpeed 0: edge 0 at t = 5");
  ok(near(C.noiseSeparation(jc, 4.08, { accel: 0, shipSpeed: 200 }), 0, 1e-6) && C.noiseSeparation(jc, 4.2, { accel: 0, shipSpeed: 200 }) > 0, "U6 jokr_chaff at 200 m/s: leaves the 800 m cloud at t = 4.08 s");
  const ic = C.inCloud(jc, { accel: 0, shipSpeed: 200 });
  ok(Math.abs(ic - (4.08 - 0.8)) < 0.05, `U6 inCloud ${ic.toFixed(2)} s (cloud alive from 0.8 s to 4.08 s)`);
  ok(near(C.noiseSeparation(tc, 2.08, { accel: 0, shipSpeed: 200 }), 0, 1e-6) && C.noiseSeparation(tc, 2.2, { accel: 0, shipSpeed: 200 }) > 0, "U6 taln_chaff (400 m) at 200 m/s: out at t = 2.08 s");
  const dampMd = { ...D, noiseMode: "damp" as const };
  const dc = C.cmCurve(argos, jc, pTop, 0, 0.25, 1, { shipSpeed: 200, md: dampMd });
  const at = (t: number) => dc.find((q) => near(q.t, t, 1e-9))!.p;
  ok(at(2) === 1 && at(6) === 0, "U6 damp: p = 1 inside (t 2 s), 0 outside (t 6 s)");
  for (const v of [0, 200, 500]) if (C.noiseSeparation(jc, 6, { accel: 0, shipSpeed: v }, { ...D, noiseFrame: "ship" }) !== separation(jc, 6, 0)) ok(false, "U6 ship frame");
  ok(true, "U6 noiseFrame ship = old separation at any speed");
  ok(planCM(argos, jc, pTop, L, { range: 10000, closure: 0, accel: 0, goal: 0.9 }).burst === planCM(argos, jc, pTop, L, { range: 10000, closure: 0, accel: 0, goal: 0.9, shipSpeed: 0 }).burst, "U6 planCM shipSpeed default 0 = unchanged");
  ok(planCM(argos, jc, pTop, dampMd, { range: 10000, closure: 0, accel: 0, goal: 0.9, shipSpeed: 200 }).burst === 1, "U6 damp: one cloud masks you while inside");

  // --- U7: lock gate / break
  const g = (r: number, o: number) => C.lockGate(argos, { range: r, offBoresight: o });
  ok(!g(2000, 0).inRange && !g(41000, 0).inRange && g(10000, 10).ok && !g(10000, 13).inCone, "U7 Argos gate: 2000/41000 out of range, 10° ok, 13° out of cone");
  ok(!C.lockGate(argos, { range: 10000, offBoresight: 10 }, { ...D, lockAngleIsFull: true }).inCone, "U7 lockAngleIsFull halves the cone");
  const bi = C.lockBreak(ign, { range: 2000, crossSpeed: 300, attackerTurn: 0 });
  ok(near(bi.losRate, 8.594, 0.01) && near(bi.timeToExit, 6.98, 0.01) && !bi.breaks, `U7 Ignite II: los ${bi.losRate.toFixed(2)}°/s, exit ${bi.timeToExit.toFixed(2)} s, holds`);
  const ba = C.lockBreak(argos, { range: 3000, crossSpeed: 250, attackerTurn: 0 }), ba2 = C.lockBreak(argos, { range: 3000, crossSpeed: 250, attackerTurn: p.turn!.yaw });
  ok(near(ba.losRate, 4.775, 0.01) && near(ba.timeToExit, 2.513, 0.01) && ba.breaks && !ba2.breaks && p.turn!.yaw === 15, "U7 Argos: breaks at 3 km / 250 m/s; Perseus yaw 15°/s keeps it");
  const gs = salvo(argos, pTop, jf2, 50, undefined, 0, D, { ...so, offBoresight: 20 });
  ok(!gs.locks && gs.gate!.inCone === false && gs.hits === 0 && salvo(argos, pTop, jf2, 50, undefined, 0, D, so).gate === undefined, "U7 salvo offBoresight gate; absent = unchanged");
  ok(C.preLaunchSpoof(argos, 30000, 40000) && !C.preLaunchSpoof(argos, 30000, 20000), "U7 preLaunchSpoof: decoys outweigh target before launch");

  // --- U8: maxTimesCanMiss
  ok(C.canReacquire(argos) && !C.canReacquire(scim), "U8 canReacquire Argos true, Scimitar false");
  const gEM = shipSignal(p, "Electromagnetic", full); // Perseus SCM EM 37418 ≥ Scimitar need 22000
  const o8 = { range: 10000, closure: 0, accel: 0, goal: 0.9, n: 1, interval: 0 };
  const rec = salvo(scim, gEM, jf2, Infinity, undefined, 0, D, o8).decoy!;
  const one = rec.burst, sc1 = salvo(scim, gEM, jf2, one, undefined, 0, D, o8);
  const reac = salvo({ ...scim, maxTimesCanMiss: -1 }, gEM, jf2, one, undefined, 0, D, o8);
  ok(sc1.locks && sc1.flight > rec.plan.window && sc1.per[0].pDef > 0 && reac.per[0].pDef === 0 && reac.per[0].reacquires === true,
    `U8 Scimitar, stock = 1 burst (${one}), flight ${sc1.flight.toFixed(1)} s > window ${rec.plan.window.toFixed(1)} s: one-pass pDef ${sc1.per[0].pDef.toFixed(2)}, re-acquire 0`);
  const sc10 = salvo(scim, gEM, jf2, one * 10, undefined, 0, D, o8);
  ok(sc10.per[0].pDef === sc1.per[0].pDef, "U8 stack: extra presses do not raise a one-pass missile's pDef");
  const nr = salvo({ ...scim, maxTimesCanMiss: -1 }, gEM, jf2, one, undefined, 0, D, { ...o8, reacquire: false });
  ok(nr.per[0].pDef === sc1.per[0].pDef, "U8 reacquire false treats both as one-pass");
  const fl1 = salvo(scim, gEM, jf2, one, undefined, 0, { ...L, ampOnPull: false }, o8), fl3 = salvo(scim, gEM, jf2, Infinity, undefined, 0, { ...L, ampOnPull: false }, o8);
  ok(fl3.per[0].pDef >= fl1.per[0].pDef, "U8 flare mode: more presses in flight compound");

  // --- U10: calibration harness
  const D1k = { ...D, minScaleBy: undefined };
  const obs = d.missiles.slice(0, 12).flatMap((m) => [{ missile: m, sig: C.lockNeed(m, D1k) * 0.6, locked: false }, { missile: m, sig: C.lockNeed(m, D1k) * 1.5, locked: true }]);
  const cal = C.calibrate(obs);
  ok(cal[0].scale === 1000 && cal[0].agree === obs.length && cal[1].agree < obs.length, "U10 calibrate recovers ×1000 from synthetic observations");
  ok(C.calibrate([]).every((r) => r.agree === 0 && r.total === 0), "U10 calibrate with no observations");
  const sh = [100, 500, 1000, 2000].map((s) => C.lockableShare(d, { ...D, minScale: s, minScaleBy: undefined }, full).all);
  ok(sh.every((x, i) => i === 0 || x <= sh[i - 1]), `U10 lockableShare non-increasing in minScale: ${sh.map((x) => x.toFixed(2)).join(",")}`);
  ok(!lockCheck(ign, gIR, L).ok && lockCheck(ign, gIR, D).ok, `U10 plausibility: Ignite II vs Gladius full IR 16408 — no lock at ×1000 (17800), locks with the calibrated IR scale (${Math.round(C.lockNeed(ign, D))})`);
  const vt = d.missiles.find((m) => m.id === "misl_s10_ir_behr_torpedo")!;
  ok(Math.abs(C.lockNeed(vt, D) - 7200) < 1e-6 && C.lockNeed(vt, L) === 11200, "CAL Veritas lock need = 7.2k (in-game calibration), legacy 11.2k");
  ok(C.lockNeed(argos, D) === C.lockNeed(argos, L), "CAL CS seekers keep ×1000 (no reading)");

  // --- assumption 2 switches
  ok(C.cmSignal(jf2, "Infrared", 0, { ...D, decoySigSource: "base" }) === 3300 && C.cmSignal(jf2, "Infrared", 0, D) === 40000, "A2 decoySigSource base: Joker IR 3300 vs type 40000");
  ok(C.cmCurve(ign, bf, gIR, 0, 0.25, 1, { md: { ...D, falloffMode: "hard" } }).every((q) => q.weight === (q.sep <= 700 && q.t <= bf.lifetime ? 20000 : 0)), "A2 falloffMode hard: full weight inside R, 0 outside");

  // --- review fixes: overridden em/ir with baked parts (page sliders), damp bursts, mutation-killing checks
  const ovr = (s: typeof p, em: number, ir: number) => ({ ...s, em, ir, mult: { ir: 1, em: 1, cs: s.mult.cs } });
  ok(shipSignal(ovr(p, 1000, 1000), "Electromagnetic", { ...full, mode: "all" }) === 1000 && shipSignal(ovr(p, 1000, 1000), "Infrared", { ...full, mode: "all" }) === 1000 && shipSignal(ovr(p, 0, 0), "Electromagnetic", full) === 0 && shipSignal(ovr(p, 0, 0), "Infrared", full) === 0,
    "R1 em/ir override wins over baked parts (sliders 1000 / 0 → 1000 / 0)");
  ok(near(shipSignal(ovr(p, 1000, 1000), "Electromagnetic", full), 1000 * 37418 / 71218), "R1 override keeps the SCM share of the parts (QD dropped)");
  ok(near(shipSignal(ovr(glad, glad.em * glad.mult.em, glad.ir * glad.mult.ir), "Infrared", full), gIR), "R1 Gladius at slider baseline = armor-scaled IR 16407.6");
  const dmD = { ...D, noiseMode: "damp" as const, noiseDamp: 0.9 };
  const dz = salvo(scim, gEM, undefined, 0, jc, 50, dmD, { ...o8, noiBurst: 2 });
  ok(dz.noise!.plan.pOne === 0 && dz.noise!.plan.damp === true && dz.noise!.pPress === 0 && dz.per[0].pDef === 0, `R4 damp cloud that cannot hide you: burst override pPress ${dz.noise!.pPress}, pDef ${dz.per[0].pDef} (0)`);
  ok(C.pBurst(scim, dz.noise!.plan, 2, gEM, dmD) === 0 && C.neededVsSignal(scim, jc, dmD, { ...o8, noiBurst: 2 }, [gEM])[0].need === Infinity, "R4 pBurst honours damp; neededVsSignal (stock ∞) terminates");
  const dHide = planCM(argos, jc, pTop, { ...D, noiseMode: "damp" }, { range: 10000, closure: 0, accel: 0, goal: 0.9, shipSpeed: 200 });
  ok(dHide.pOne === 1 && C.pBurst(argos, dHide, 3, pTop, { ...D, noiseMode: "damp" }) === 1, "R4 damp cloud that hides you: pBurst = pOne regardless of count");
  // launcher: cycle longer than the window sets the spacing
  const lc = { ...pl, cooldown: 30 }, svc = salvo(argos, pTop, jf2, 50, undefined, 0, D, { ...so, launcher: { decoy: lc } }).decoy!;
  ok(near(svc.spacing!, C.pressCycle(lc, 16)) && svc.spacing! > svc.plan.window, `R5 launcher cycle ${C.pressCycle(lc, 16).toFixed(1)} s > window ${svc.plan.window} s sets spacing`);
  // launcher: staggered rounds stack to a lower peak than an instant burst
  const l60 = { ...pl, fireRate: 60 }, st14 = salvo(argos, pTop, jf2, 50, undefined, 0, D, { ...so, decBurst: 14, launcher: { decoy: l60 } }).decoy!;
  const in14 = salvo(argos, pTop, jf2, 50, undefined, 0, D, { ...so, decBurst: 14 }).decoy!;
  ok(st14.pPress > 0 && st14.pPress < in14.pPress - 0.05, `R5 staggered burst 14 @60 rpm: pPress ${st14.pPress.toFixed(3)} < instant ${in14.pPress.toFixed(3)}`);
  // kinematics: unreachable range
  const far = argos.speed * argos.lifetime * 1.5, ef = C.engagement(argos, far, 0);
  ok(!ef.reachable && ef.armed && C.engagement(argos, 10000, 0).reachable, "R5 engagement: beyond speed × lifetime is unreachable");
  ok(salvo(argos, pTop, undefined, 0, undefined, 0, D, { ...so, range: far, kinematics: true }).hits === 0 && salvo(argos, pTop, undefined, 0, undefined, 0, D, { ...so, range: far }).hits === 1, "R5 kinematics: unreachable missile = no hit");
  // damp: a cloud too thin to mask you does not hide you
  const dc1 = C.cmCurve(argos, jc, pTop, 0, 0.25, 1, { shipSpeed: 200, md: { ...D, noiseMode: "damp", noiseDamp: 1 } });
  ok(dc1.find((q) => near(q.t, 2, 1e-9))!.p === 0, "R5 damp noiseDamp 1: still lockable inside → p 0");
  ok(!g(2000, 0).ok && !g(10000, 13).ok, "R5 lockGate.ok needs range and cone");
  // one-pass missiles: stack = strongest press only, flare = presses compound, presses before launch do not count
  const sb5 = salvo(scim, gEM, jf2, 50, undefined, 0, D, { ...o8, decBurst: 5 });
  ok(sb5.decoy!.pPress > 0 && sb5.decoy!.pPress < 1 && sb5.flight > 2 * sb5.decoy!.spacing! && sb5.per[0].pDef === sb5.decoy!.pPress, `R5 stack one-pass, ${Math.floor(sb5.flight / sb5.decoy!.spacing!) + 1} presses in flight: pDef = pPress ${sb5.decoy!.pPress.toFixed(3)}`);
  const fp1 = salvo(scim, gEM, jf2, 1, undefined, 0, L, { ...o8, decBurst: 1 }), fp10 = salvo(scim, gEM, jf2, 10, undefined, 0, L, { ...o8, decBurst: 1 });
  const pp = fp1.decoy!.pPress, kk = Math.floor(fp10.flight / fp10.decoy!.spacing!) + 1;
  ok(pp > 0 && pp < 1 && fp1.per[0].pDef === pp && kk >= 2 && near(fp10.per[0].pDef, 1 - (1 - pp) ** kk), `R5 flare one-pass: ${kk} presses compound ${pp.toFixed(3)} → ${fp10.per[0].pDef.toFixed(4)}`);
  const late = salvo(scim, gEM, jf2, rec.burst, undefined, 0, D, { ...o8, n: 2, interval: 100 });
  ok(late.per[0].pDef > 0 && late.per[1].pDef === 0, "R5 one-pass: a press that ended before launch does not cover a later missile");
  ok(C.maxAlive(pl, jf2, 2, 3) === 3 && C.maxAlive(pl, jf2, 2, 0) === 0, "R5 maxAlive capped by stock");
  const sh2 = [1, 1e9].map((s) => C.lockableShare(d, { ...D, minScale: s, minScaleBy: undefined }, full));
  ok(sh2[0].all === 1 && sh2[1].all === 0 && sh2[0].CrossSection === 1 && sh2[1].Infrared === 0, "R5 lockableShare 1 at ×1, 0 at ×1e9");
  ok(planCM(ign, bf, gIR, { ...D, ampOnPull: undefined }, po).amp === 2.5 && planCM(ign, bf, gIR, { ...D, ampOnPull: false }, po).amp === 1, "R5 ampOnPull undefined = on");
  ok(near(planCM(argos, jc, pTop, D, { range: 10000, closure: 0, accel: 0, goal: 0.9, shipSpeed: 200 }).inCloud!, ic) && planCM(ign, bf, gIR, D, po).inCloud === 0, "R5 CMPlan.inCloud = inCloud(); 0 for decoys");
}

// ---- ship salvo limits: missile controllers (maxArmed / cooldown) + rack launchDelay ----
{
  const C = await import("../src/cm.ts");
  const near = (a: number, b: number, e = 1e-6) => Math.abs(a - b) <= e;
  const pol = ship("RSI Polaris"), idris = ship("Aegis Idris-M");
  const ver = mis("misl_s10_ir_behr_torpedo"), ign = mis("misl_s02_ir_fski_ignite");
  ok(pol.launch?.torpedo.maxArmed === 8 && pol.launch.torpedo.cooldown === 4 && pol.launch.missile.maxArmed === 4 && pol.launch.rackDelay === 0.125, "L1 Polaris launch: torpedo 8 / 4 s, missile 4 / 4 s, rack delay 0.125 s");
  ok(C.controllerFor(pol.launch, ver).maxArmed === 8 && C.controllerFor(pol.launch, ign).maxArmed === 4, "L1 controllerFor: torpedo → torpedo controller, missile → missile controller");
  ok(C.controllerFor(undefined, ver).maxArmed === 4 && C.controllerFor(undefined, ver).cooldown === 4, "L1 no attacker: default 4 / 4 s");
  ok(!!idris?.launch && C.controllerFor(idris.launch, ver).maxArmed === 4, "L1 Idris-M torpedoes: max 4 armed");
  // optional module: the Idris-P ships with an empty nose; the Hammerfall launcher gives it 20 S12 torpedoes
  for (const n of ["Aegis Idris-P", "Aegis Idris-P Wikelo War Special"]) {
    const ip = ship(n), cal = ip.missiles.find((x) => x.id === "misl_s12_cs_taln_calamity");
    ok(!!ip.optional && cal?.count === 20 && ip.missiles.length === 1 && ip.launch?.rackDelay === 0.125, `L1 ${n}: optional nose launcher, 20 Calamity XII-CS, rack delay 0.125 s`);
    ok(!!ip.fits?.length && ip.fits.every((f) => f.slots === 20 && mis(f.id).size === 12 && mis(f.id).kind === "torpedo"), `L1 ${n}: nose launcher fits only S12 torpedoes (${ip.fits?.length})`);
  }
  ok(!idris.optional && idris.missiles.length === 1 && idris.missiles[0].count === 10, "L1 Idris-M: stock Stalkers untouched");
  // 28 Veritas in volleys of 8, 4 s apart, 0.125 s inside a volley → 4 volleys (8, 8, 8, 4)
  const lt = C.launchTimes({ n: 28, interval: 0, volley: 8, volleyGap: 4, rackDelay: 0.125 });
  ok(lt.length === 28 && lt[7] === 0.875 && lt[8] === 4 && lt[24] === 12 && lt[27] === 12.375 && new Set(lt.map((t) => Math.floor(t / 4))).size === 4, "L2 launchTimes: 28 in volleys of 8 → 4 volleys, last at 12.375 s");
  const sig = shipSignal(idris, "Infrared", full), o = { range: 8000, closure: 0, accel: 0, goal: 0.9, n: 28, interval: 0, volley: 8, volleyGap: 4, rackDelay: 0.125 };
  const r = C.salvo(ver, sig, undefined, 0, undefined, 0, DEFAULT_MODEL, o);
  ok(r.per.length === 28 && near(r.per[27].t, 12.375 + r.flight) && near(r.span, 12.375 + r.flight), `L2 salvo: last impact ${r.per[27].t.toFixed(2)} s = 12.375 + flight ${r.flight.toFixed(2)} s`);
  // maxArmed 4: 12 missiles = 3 volleys, the old interval schedule is unchanged without volley
  const l4 = C.launchTimes({ n: 12, interval: 0, volley: 4, volleyGap: 4, rackDelay: 0 });
  ok(l4[3] === 0 && l4[4] === 4 && l4[11] === 8, "L3 maxArmed 4: 12 missiles → volleys at 0 / 4 / 8 s");
  ok(C.launchTimes({ n: 3, interval: 2 }).join() === "0,2,4", "L3 no volley: i × interval (old schedule)");
}
