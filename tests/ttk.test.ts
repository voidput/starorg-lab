// Time-to-kill model checks. Run: node --no-warnings tests/ttk.test.ts
import { readFileSync } from "node:fs";
import { fresh, hit, advance, deflectionAt, hitChain, cycleOf, gunTtk, partTtk, partDamage, penFactor, reaches, attainable, missileTtk, shieldMax, shieldRegen, launchLimits, impactTime, carries, onShip, weaponPower, DEFAULT_CONTROLLER, type TtkData } from "../src/ttkmodel.ts";
const ok = (c: boolean, m: string) => { if (!c) { console.error("FAIL", m); process.exitCode = 1; } else console.log("ok  ", m); };
const exoOf = (d: TtkData) => d.guns.find((x) => x.name === "Exodus-10 Laser Beam")!;
const sum1 = (x: { dmg: Record<string, number | undefined> }) => Object.values(x.dmg).reduce((a: number, v) => a + (v ?? 0), 0);
const near = (a: number, b: number, e = 1e-6) => Math.abs(a - b) <= e * Math.max(1, Math.abs(b));

for (const file of ["ttk.json", "ttk-ptu.json"]) {
  const d: TtkData = JSON.parse(readFileSync(new URL(`../public/${file}`, import.meta.url), "utf8"));
  const R = d.shieldRules;
  const ship = (n: string) => d.ships.find((s) => s.name === n)!;
  const mis = (n: string) => d.missiles.find((m) => m.name === n)!;
  ok(d.ships.length > 100 && d.guns.length > 100 && d.missiles.length > 40, `${file}: populated`);
  // 4.x builds have the older shield rules (bleed-through); by build, not channel: 5.0 went LIVE at 5.0.205
  const v4 = Number(d.build.split(".")[0]) < 5;
  const [abP, rsP, rsE] = [R.absorption.physical![1], R.resistance.physical![1], R.resistance.energy![1]];
  ok(R.absorption.energy![1] === 1 && (v4 ? near(abP, 0.45) && near(rsP, 0.25) && rsE === 0 : near(abP, 0.8) && near(rsP, 0.5) && near(rsE, 0.45)),
    `${file}: shield rules physical absorb ${abP} resist ${rsP}, energy resist ${rsE}`);

  const g = ship("Aegis Gladius");
  ok(g.shield.hp === (v4 ? 6336 : 7414) && g.armor.hp === (v4 ? 3300 : 3036) && g.shield.faces === 1, `${file}: Gladius ${g.shield.hp} shield, ${g.armor.hp} armour, bubble`);
  ok(g.guns.length > 0 && g.guns.every((x) => d.guns.some((y) => y.id === x.id)), `${file}: Gladius stock guns resolve`);

  // one 800 physical hit on a full Gladius shield: 45 % absorbed, 25 % of that resisted, 55 % bleeds to the armour pool x 0.81
  const st = fresh(g, {});
  const r = hit(g, R, st, { physical: 800 }, {});
  ok(near(r.shield, 800 * abP * (1 - rsP)) && near(st.shield, g.shield.hp - 800 * abP * (1 - rsP)), `${file}: shield takes ${800 * abP * (1 - rsP)} of an 800 physical hit`);
  ok(near(r.bleed, 800 * (1 - abP)) && near(r.armor, 800 * (1 - abP) * g.armor.pool.physical!), `${file}: ${800 * (1 - abP)} bleeds through, armour pool takes ×${g.armor.pool.physical}`);
  // energy: all absorbed, nothing past a full shield
  const st2 = fresh(g, {});
  const e = hit(g, R, st2, { energy: 500 }, {});
  ok(near(e.shield, 500 * (1 - rsE)) && e.bleed === 0 && st2.armor === g.armor.hp, `${file}: energy is fully absorbed (×${1 - rsE} off the pool)`);
  // overflow: a hit bigger than the pool carries the unspent absorbed part on
  const st3 = fresh(g, {}); st3.shield = 100;
  const o = hit(g, R, st3, { energy: 500 }, {});
  ok(st3.shield === 0 && near(o.bleed, 500 - 100 / (1 - rsE)), `${file}: shield overflow carries on`);
  // deflection: a hit at or under the armour's deflection does nothing once past the shield
  const st4 = fresh(g, {}); st4.shield = 0;
  hit(g, R, st4, { physical: g.armor.deflection.physical! }, {});
  ok(st4.armor === g.armor.hp, `${file}: hit ≤ deflection does nothing`);
  // regen waits for the damaged delay
  const st5 = fresh(g, {}); st5.shield = 1000; st5.lastHit = 0;
  advance(g, st5, g.shield.damagedDelay - 0.01, {});
  ok(st5.shield === 1000, `${file}: no regen inside the damaged delay`);
  advance(g, st5, g.shield.damagedDelay + 1, {});
  ok(near(st5.shield, 1000 + g.shield.regen), `${file}: regen ${g.shield.regen}/s after the delay`);
  const st6 = fresh(g, {}); st6.shield = 1000; st6.lastHit = 0;
  advance(g, st6, 60, { regen: false });
  ok(st6.shield === 1000, `${file}: regen off`);

  // missiles: all at once, armour before shield (bleed), more when spaced only if the shield is the stage
  const spark = mis("Spark I Missile");
  const a = missileTtk(g, R, spark, { hull: 2134 });
  // a dead hull ends the fight: here bleed-through strips the armour and kills the hull before the shield ever drops
  if (v4) ok(a.count.armor! < (a.count.shield ?? Infinity) && a.count.hull != null, `${file}: Sparks empty the Gladius armour before the shield drops (bleed-through)`);
  else ok(a.count.hull! > missileTtk(g, d.shieldRules, spark, { hull: 2134 }).count.armor!, `${file}: Sparks: hull after armour`);
  ok(a.count.hull != null && a.count.hull >= a.count.armor!, `${file}: hull after armour`);
  const sp = missileTtk(g, R, spark, { hull: 2134, interval: 15 });
  ok(sp.count.hull! >= a.count.hull!, `${file}: spaced Sparks need at least as many (${sp.count.hull} vs ${a.count.hull} at once)`);
  if (v4) ok(sp.count.shield == null, `${file}: spaced Sparks: shield regens and never drops`);
  const noHull = missileTtk(g, R, spark, {});
  ok(noHull.count.hull == null && !noHull.never, `${file}: no hull HP: stop at armour`);

  // salvos (ordnance data): Gladius controller 4 armed / 4 s, 0.125 s rack delay; Dominator arm time 1.25 s
  const dom = mis("Dominator II Missile");
  ok(dom.armTime != null && dom.kind === "missile", `${file}: Dominator carries ordnance arm time ${dom.armTime} s`);
  const L = launchLimits(g, dom);
  ok(L.known && L.ctl.maxArmed === 4 && L.gap === 4 && L.rackDelay === 0.125, `${file}: Gladius salvo 4 armed, 4 s gap, 0.125 s rack`);
  ok(launchLimits(undefined, dom).ctl === DEFAULT_CONTROLLER, `${file}: unknown attacker = default controller`);
  const sv = { size: 4, gap: L.gap, rackDelay: L.rackDelay };
  ok(impactTime(0, { salvo: sv }) === 0 && near(impactTime(3, { salvo: sv }), 0.375) && near(impactTime(4, { salvo: sv }), 4) && near(impactTime(9, { salvo: sv }), 8.125), `${file}: impact times by salvo`);
  ok(carries(g, dom) === 4 && carries(g, mis("Thunderbolt III Missile")) === 2, `${file}: Gladius racks: 4 Dominators or 2 Thunderbolts`);
  // 4 s between salvos is inside the Gladius damaged delay: no regen, same count as all at once
  ok(g.shield.damagedDelay > L.gap, `${file}: salvo gap < Gladius damaged delay`);
  const once = missileTtk(g, R, dom, { hull: 4000 }), sal = missileTtk(g, R, dom, { hull: 4000, salvo: sv }), one = missileTtk(g, R, dom, { hull: 4000, salvo: { ...sv, size: 1 } });
  ok(sal.count.hull === once.count.hull && one.count.hull === once.count.hull, `${file}: Dominators: salvos of 4 or 1 = all at once (${once.count.hull}) when the gap beats regen`);
  const slow = missileTtk(g, R, dom, { hull: 4000, salvo: { ...sv, size: 1, gap: 30 } });
  if (v4) ok(slow.count.hull === once.count.hull, `${file}: LIVE bleed-through: shield regen doesn't change the hull count (${slow.count.hull})`);
  else ok(slow.count.hull! > once.count.hull!, `${file}: PTU: a gap past the regen delay needs more (${slow.count.hull} vs ${once.count.hull})`);

  // guns: Gladius stock guns vs a Gladius, stages in order, sustained slower than burst
  const vol = g.guns.map((x) => ({ gun: d.guns.find((y) => y.id === x.id)!, count: x.count }));
  const b = gunTtk(g, R, vol, { hull: 2134, fire: "burst" }), s = gunTtk(g, R, vol, { hull: 2134, fire: "sustained" });
  ok(!b.never && b.time.shield! > 0 && b.time.hull! >= b.time.armor! && b.time.hull! >= b.time.shield!, `${file}: Gladius vs Gladius stages (${b.time.shield?.toFixed(2)} / ${b.time.armor?.toFixed(2)} / ${b.time.hull?.toFixed(2)} s)`);
  ok(s.time.hull! >= b.time.hull!, `${file}: sustained no faster than burst`);
  const half = gunTtk(g, R, vol, { hull: 2134, fire: "burst", accuracy: 0.5 });
  ok(half.time.hull! > b.time.hull! * 1.5, `${file}: 50 % accuracy ~ doubles TTK`);
  // accuracy per gun wins over the general one, and leaves other guns alone
  for (const fire of ["burst", "cycle", "sustained"] as const) {
    const at = (o: object) => gunTtk(g, R, vol, { hull: 2134, fire, ...o }).time.hull;
    const all = Object.fromEntries(vol.map((v) => [v.gun.name, 0.5]));
    ok(at({ gunAcc: all }) === at({ accuracy: 0.5 }) && at({ accuracy: 0.2, gunAcc: all }) === at({ accuracy: 0.5 }) && at({ accuracy: 0.5, gunAcc: { other: 0.1 } }) === at({ accuracy: 0.5 }), `${file}: ${fire}: accuracy per gun`);
  }

  // quadrant: one face = pool / 4
  const p = ship("RSI Perseus");
  ok(p.shield.faces === 4 && near(shieldMax(p, { oneFace: true }), p.shield.hp / 4), `${file}: Perseus quadrant, one face = ¼ pool`);
  // small gun vs capital: bleed under deflection, shield regen outpaces one S1 -> never
  const s1 = d.guns.filter((x) => x.size === 1 && x.dmg.energy).sort((x, y) => x.dps! - y.dps!)[0];
  const idris = ship("Aegis Idris-P");
  const n = gunTtk(idris, R, [{ gun: s1, count: 1 }], { maxTime: 60 });
  ok(n.never && n.time.shield == null, `${file}: one ${s1.name} never drops an Idris-P shield`);

  // hull HP from the vehicle XML (sc-gamedata hull.health) and gun stations
  const per = ship("RSI Perseus");
  ok(g.hull === 2350 && g.hullPart === "Body" && idris.hull === 3600000 && d.ships.filter((x) => x.hull! > 0).length > 240, `${file}: hull HP baked (Gladius ${g.hull} ${g.hullPart}, Idris-P ${idris.hull})`);
  const seats = per.stations!.filter((x) => x.control === "manned" || x.control === "remote");
  ok(seats.length === 4 && per.stations!.every((x) => x.control !== "pilot") && g.stations!.every((x) => x.control === "pilot") && g.stations!.length === 3,
    `${file}: Perseus 4 gunner seats and no pilot guns, Gladius 3 pilot guns`);
  ok(per.stations!.reduce((a, x) => a + x.guns.reduce((b, y) => b + y.count, 0), 0) === per.guns.reduce((a, x) => a + x.count, 0), `${file}: Perseus station guns add up to the stock guns`);
  const kill = gunTtk(g, R, g.guns.map((x) => ({ gun: d.guns.find((y) => y.id === x.id)!, count: x.count })), { hull: g.hull });
  ok(!kill.never && kill.time.hull! >= kill.time.armor! && kill.shots.hull! > kill.shots.armor!, `${file}: Gladius stock guns kill a Gladius in ${kill.time.hull!.toFixed(1)} s (${kill.shots.hull} hits)`);

  // armour wear what-ifs: a hit just under the Perseus energy deflection, shield down
  {
    const dv = per.armor.deflection.energy!, shot = { energy: dv * 0.9 };
    const at = (frac: number, deflect: "fixed" | "scale" | "gone") => {
      const x = fresh(per, { hull: per.hull }); x.shield = 0; x.armor = per.armor.hp * frac;
      const r = hit(per, R, x, shot, { hull: per.hull, deflect });
      return r.armor + r.hull;
    };
    ok(deflectionAt(per, "energy", per.armor.hp * 0.5, { deflect: "scale" }) === dv * 0.5 && deflectionAt(per, "energy", 0, { deflect: "gone" }) === 0 && deflectionAt(per, "energy", 0, {}) === dv,
      `${file}: deflection ${dv} energy: half at half armour (scale), none at empty (gone), fixed otherwise`);
    ok(at(1, "fixed") === 0 && at(0.5, "fixed") === 0 && at(0, "fixed") === 0, `${file}: fixed deflection: a ${shot.energy.toFixed(0)} energy hit never gets through`);
    ok(at(1, "scale") === 0 && at(0.95, "scale") === 0 && at(0.5, "scale") > 0 && at(0, "scale") > 0, `${file}: weakening armour: it gets through once the pool is under 90 %`);
    ok(at(0.5, "gone") === 0 && at(0, "gone") > 0, `${file}: gone when empty: it gets through only with the pool at zero`);
  }

  // fire cycle: burst then recover. Long fight sits between burst and sustained; a kill inside the first burst = burst
  {
    const cg = d.guns.filter((x) => x.size === 3 && x.burst?.shots && x.sustained! < x.dps! * 0.8 && x.dmg.energy).sort((x, y) => y.dps! - x.dps!)[0];
    const c = cycleOf(cg, { fire: "cycle" })!;
    ok(c.shots === cg.burst!.shots && near(c.period, cg.burst!.seconds! * cg.dps! / cg.sustained!) && c.pause > 0 && cycleOf(cg, { fire: "burst" }) === null && cycleOf(exoOf(d), { fire: "cycle" }) === null,
      `${file}: ${cg.name} cycle ${c.shots} shots / ${cg.burst!.seconds} s then ${c.pause.toFixed(1)} s pause; beams never stop`);
    // a shield worth 2.5 bursts of 8 guns, no regen: burst never pauses, cycle pauses twice, sustained is the even average
    const need = cg.dmg.energy! * (1 - rsE) * 8 * cg.burst!.shots! * 2.5;
    const big = { ...per, shield: { ...per.shield, hp: need, regen: 0, faces: 1 } };
    const t = (fire: "burst" | "sustained" | "cycle") => gunTtk(big, R, [{ gun: cg, count: 8 }], { fire, hull: 0, maxTime: 3000 }).time.shield!;
    ok(t("burst") < t("cycle") && t("cycle") <= t("sustained") + 60 / cg.rate && t("cycle") > 2 * c.period && t("cycle") < 3 * c.period,
      `${file}: 8x ${cg.name} vs a 2.5-burst shield: burst ${t("burst").toFixed(1)} s < cycle ${t("cycle").toFixed(1)} s <= sustained ${t("sustained").toFixed(1)} s`);
    const one = { ...g, shield: { ...g.shield, hp: cg.dmg.energy! * 3 }, armor: { ...g.armor, hp: 0 } };
    ok(gunTtk(one, R, [{ gun: cg, count: 1 }], { fire: "cycle" }).time.shield === gunTtk(one, R, [{ gun: cg, count: 1 }], { fire: "burst" }).time.shield, `${file}: a kill inside the first burst takes the same time in cycle and burst`);
  }

  // beams: damage per second cut into 10 energy ticks a second
  const exo = d.guns.find((x) => x.name === "Exodus-10 Laser Beam")!;
  ok(!!exo?.beam && exo.rate === 600 && near(exo.dmg.energy! * 10, exo.dps!) && exo.dps === (v4 ? 15000 : 36750) && attainable(exo) && exo.src?.ships?.includes("Aegis Idris-P") === true,
    `${file}: Exodus-10 beam ${exo.dps} energy DPS as 10 ticks / s, Idris nose module`);
  const ex = gunTtk(g, R, [{ gun: exo, count: 1 }], { hull: g.hull });
  ok(!ex.never && near(ex.dps, exo.dps!) && ex.time.hull! < 2, `${file}: one Exodus-10 kills a Gladius in ${ex.time.hull!.toFixed(1)} s`);

  // gun sources: Medusa is bespoke (stock on the Perseus only), Panther is sold, NPC / event variants have none
  const gn = (n: string) => d.guns.find((x) => x.name === n)!;
  const med = gn("RSI Medusa Cannon"), none = d.guns.filter((x) => !attainable(x));
  ok(!!gn("CF-337 Panther Repeater").src?.craft && !med.src?.craft && med.src?.ships?.includes("RSI Perseus") === true && attainable(med), `${file}: Panther has a blueprint, Medusa only stock on the Perseus`);
  ok(none.length > 5 && none.length < 50 && none.every((x) => !d.ships.some((y) => y.guns.some((z) => z.id === x.id))), `${file}: ${none.length} guns with no known source, none of them stock on a ship`);

  // one hit down the chain: 800 physical on a Gladius
  {
    const c = hitChain(g, R, { physical: 800 });
    ok(c.alpha === 800 && near(c.shield, 800 * abP * (1 - rsP)) && near(c.armorUp, 800 * (1 - abP) * g.armor.pool.physical!) && near(c.armor, 800 * g.armor.pool.physical!)
      && near(c.hull, 800 * g.armor.mult.physical!) && near(c.hullUp, 800 * (1 - abP) * g.armor.mult.physical!) && near(c.comp, 800 * g.compPen!) && !c.bounces && !c.bouncesUp,
      `${file}: 800 physical on a Gladius: shield ${c.shield.toFixed(0)}, armour ${c.armor.toFixed(0)} (${c.armorUp.toFixed(0)} through shield), hull ${c.hull.toFixed(0)}, part ${c.comp.toFixed(0)}`);
    const small = hitChain(idris, R, { energy: 50 });
    ok(small.shield > 0 && small.bounces && small.armor === 0 && small.hull === 0 && small.armorUp === 0, `${file}: 50 energy on an Idris-P: shield only, bounces off the armour`);
  }

  // resistance on the bleed-through + pool by multiplier, a worked example: 683.1 physical, absorption 45 %, shield
  // resistance 25 %, armour multiplier 0.70 (pool resistance 0.68 is NOT what its 197.2 uses), deflection 32
  {
    const ex: typeof g = { ...g, shield: { ...g.shield, hp: 29920, faces: 1 }, armor: { hp: 12150, deflection: { physical: 32, energy: 39 }, mult: { physical: 0.7, energy: 0.5 }, pool: { physical: 0.68, energy: 1.28 } } };
    const VR = { absorption: { physical: [0.45, 0.45] as [number, number], energy: [1, 1] as [number, number] }, resistance: { physical: [0.25, 0.25] as [number, number], energy: [0, 0] as [number, number] } };
    const v = hitChain(ex, VR, { physical: 683.1 }, { bleedResist: true, poolBy: "mult" }), rec = hitChain(ex, VR, { physical: 683.1 }, {});
    ok(Math.abs(v.shield - 230.5) < 0.06 && Math.abs(v.armorUp - 197.2) < 0.06 && v.hullUp > 0 && Math.abs(rec.shield - 230.5) < 0.06 && near(rec.armorUp, 683.1 * 0.55 * 0.68),
      `${file}: bleedResist + mult reproduces 683.1 -> shield ${v.shield.toFixed(1)}, armour ${v.armorUp.toFixed(1)} (defaults: ${rec.armorUp.toFixed(1)})`);
    const stv = fresh(ex, { hull: 1000 }); const hv = hit(ex, VR, stv, { physical: 683.1 }, { hull: 1000, bleedResist: true, poolBy: "mult" });
    ok(hv.hull === 0 && stv.hull === 1000, `${file}: hull takes nothing while the armour pool has health`);
  }

  // armour and hull together (4.10 reading): while the pool has health the hull takes the hit x the armour multiplier
  {
    const x = fresh(per, { hull: per.hull }); x.shield = 0;
    const r = hit(per, R, x, { physical: 1000 }, { hull: per.hull, hullOrder: "together", poolBy: "pool" });
    ok(near(r.armor, 1000 * per.armor.pool.physical!) && near(r.hull, 1000 * per.armor.mult.physical!), `${file}: together: 1000 physical takes ${r.armor.toFixed(0)} off the armour and ${r.hull.toFixed(0)} off the hull`);
    const y = fresh(per, { hull: per.hull }); y.shield = 0;
    ok(hit(per, R, y, { physical: 1000 }, { hull: per.hull, hullOrder: "pool" }).hull === 0, `${file}: pool first: the hull takes nothing while armour stands`);
    const med = d.guns.find((z) => z.name === "RSI Medusa Cannon")!, run = (hullOrder: "together" | "pool") => gunTtk(per, R, [{ gun: med, count: 4 }], { hull: per.hull, hullOrder });
    ok(run("together").time.hull! < run("pool").time.hull!, `${file}: 4 Medusas kill a Perseus sooner when the hull drains with the armour (${run("together").time.hull} s vs ${run("pool").time.hull} s)`);
    const ai = gunTtk(per, R, [{ gun: med, count: 4 }], { hull: per.hull, dmgMult: 1.4 });
    ok(ai.time.hull! < run("pool").time.hull! && ai.dps > run("pool").dps * 1.39, `${file}: +40 % damage multiplier shortens the kill`);
  }

  // hits: no regen, energy only -> hits to drop the shield = ceil(pool / (damage x (1 - resist)))
  const rep = d.guns.find((x) => x.size === 3 && x.dmg.energy && !x.dmg.physical)!;
  const hr = gunTtk(g, R, [{ gun: rep, count: 2 }], { regen: false });
  const perHit = rep.dmg.energy! * (1 - rsE);
  ok(hr.shots.shield === Math.ceil(g.shield.hp / perHit - 1e-9) && hr.shots.armor! > hr.shots.shield! && near(hr.time.shield!, Math.floor((hr.shots.shield! - 1) / 2) * 60 / rep.rate),
    `${file}: 2x ${rep.name} drop the Gladius shield in ${hr.shots.shield} hits`);

  // components: penetration multiplier 0.4 on the Gladius, power plant x0.7 energy
  const pp = g.parts!.find((x) => x.slot === "powerPlants")!;
  ok(g.compPen === 0.4 && pp.hp > 0 && d.ships.filter((x) => x.parts?.length).length > 200 && d.guns.filter((x) => x.pen! > 0).length > 100, `${file}: components + penetration baked (Gladius x${g.compPen}, ${pp.name} ${pp.hp} HP)`);
  const dmgPP = partDamage(g, pp, rep.dmg);
  ok(near(dmgPP, rep.dmg.energy! * 0.4 * (pp.mult.energy ?? 1)), `${file}: ${rep.name} does ${dmgPP.toFixed(1)} per hit to the ${pp.name}`);
  // energy never reaches a component through a standing shield: part hits = shield hits + ceil(hp / per hit) (overflow of the breaking hit aside)
  const pr = partTtk(g, R, [{ gun: rep, count: 2 }], pp, { regen: false, pen: "ignore" });
  const after = Math.ceil(pp.hp / dmgPP - 1e-9);
  ok(!pr.never && pr.shots! >= hr.shots.shield! + after - 1 && pr.shots! <= hr.shots.shield! + after, `${file}: power plant breaks ${pr.shots! - hr.shots.shield!} hits after the shield (${pr.shots} total, ${pr.time!.toFixed(2)} s)`);
  // depth gate: a round that goes less deep than the component never hurts it
  ok(reaches(rep, 0) && !reaches(rep, rep.pen! + 0.01) && !partTtk(g, R, [{ gun: rep, count: 2 }], pp, { depth: rep.pen! + 0.01, pen: "ignore" }).reach, `${file}: ${rep.name} (pen ${rep.pen} m) cannot reach a deeper component`);
  // 4.5 patch notes: penetration grows linearly as armour is lost. None at full armour, half at half, all at none
  ok(penFactor(g, g.armor.hp) === 0 && near(penFactor(g, g.armor.hp / 2), 0.5) && penFactor(g, 0) === 1 && penFactor(g, g.armor.hp, { pen: "ignore" }) === 1,
    `${file}: penetration factor 0 / 0.5 / 1 at full / half / no armour`);
  ok(!reaches(rep, 0, 0) && reaches(rep, rep.pen! * 0.5, 0.5) && !reaches(rep, rep.pen! * 0.51, 0.5), `${file}: reach shrinks with the armour factor`);
  const pa = partTtk(g, R, [{ gun: rep, count: 2 }], pp, { regen: false });
  const ar = gunTtk(g, R, [{ gun: rep, count: 2 }], { regen: false });
  ok(!pa.never && pa.shots! >= pr.shots! && pa.shots! > hr.shots.shield! && pa.shots! <= ar.shots.armor! + Math.ceil(pp.hp / dmgPP) + 1,
    `${file}: with armour in the way the power plant breaks after ${pa.shots} hits (${pr.shots} if armour is ignored, armour gone at ${ar.shots.armor})`);
  // a deflected gun cannot break a component either
  const pi = idris.parts!.find((x) => x.slot === "powerPlants")!;
  ok(partTtk(idris, R, [{ gun: s1, count: 1 }], pi, { maxTime: 60 }).never, `${file}: one ${s1.name} never breaks an Idris-P power plant`);

  // audit fixes
  {
    // scatterguns: 8 pellets, each its own hit. Deflection between one pellet and the whole shot stops every pellet
    const sg = d.guns.find((x) => x.name === "Dominance-1 Scattergun")!, pel = sg.dmg.energy! / 8;
    const wall = { ...g, shield: { ...g.shield, hp: 0 }, armor: { ...g.armor, deflection: { energy: pel * 2 } } };
    const rs = gunTtk(wall, R, [{ gun: sg, count: 1 }], { hull: g.hull, maxTime: 30 });
    ok(sg.pellets === 8 && rs.never && rs.deflected && hitChain(wall, R, sg.dmg, {}, sg.pellets).bounces && !hitChain(wall, R, sg.dmg, {}).bounces,
      `${file}: ${sg.name} pellets (${pel.toFixed(1)} each) bounce off a ${(pel * 2).toFixed(0)} deflection the whole shot would beat`);
    const open = gunTtk({ ...wall, armor: { ...g.armor, deflection: {} } }, R, [{ gun: sg, count: 1 }], { hull: g.hull, hullOrder: "together", poolBy: "pool" });
    ok(open.shots.hull === Math.ceil(g.hull! / (sg.dmg.energy! * g.armor.mult.energy!) - 1e-9), `${file}: with no deflection the shot does its full damage (${open.shots.hull} shots, counted per shot)`);
    // distortion: the shield absorbs it, armour and hull take none
    const x = fresh(g, { hull: g.hull }); x.shield = 0;
    const rd = hit(g, R, x, { distortion: 500 }, { hull: g.hull, hullOrder: "together" });
    ok(rd.armor === 0 && rd.hull === 0 && x.hull === g.hull && hit(g, R, fresh(g, {}), { distortion: 500 }, {}).shield > 0, `${file}: distortion does nothing to armour or hull`);
    // deflected flag follows the hits: a damage bonus that lifts a hit over the threshold clears it
    const thr = { ...g, shield: { ...g.shield, hp: 0 }, armor: { ...g.armor, deflection: { energy: rep.dmg.energy! * 1.2 } } };
    ok(gunTtk(thr, R, [{ gun: rep, count: 1 }], { hull: g.hull, maxTime: 20 }).deflected && !gunTtk(thr, R, [{ gun: rep, count: 1 }], { hull: g.hull, maxTime: 20, dmgMult: 1.4 }).deflected,
      `${file}: deflected flag: on under the threshold, off once +40 % lifts the hit over it`);
    // a gun whose own hit beats the threshold is not "deflected" just because a standing shield cuts its bleed under it
    const ph = d.guns.find((z) => z.dmg.physical && !z.dmg.energy && !z.pellets && z.size >= 4)!;
    const cut = { ...g, shield: { ...g.shield, hp: 1e9, regen: 1e9 }, armor: { ...g.armor, deflection: { physical: ph.dmg.physical! * 0.9 } } };
    ok(!gunTtk(cut, R, [{ gun: ph, count: 1 }], { hull: g.hull, maxTime: 20 }).deflected, `${file}: ${ph.name} over the threshold is not flagged deflected behind a standing shield`);
    // an absorbed energy hit is not a bounce
    ok(!hitChain(g, R, { energy: 500 }).bouncesUp, `${file}: energy absorbed by a standing shield is not a bounce`);
    // cycle fire and accuracy: a 3-round burst at 10 % lands 0.3 rounds a cycle, not 1
    const md = d.guns.filter((y) => y.burst?.shots && y.burst.shots <= 6 && cycleOf(y, { fire: "cycle" }))[0];
    if (md) {
      const c = cycleOf(md, { fire: "cycle", accuracy: 0.1 })!, tank = { ...g, shield: { ...g.shield, hp: 0 }, armor: { ...g.armor, hp: 0, deflection: {} } };
      const n = 30, hp = sum1(md) * n, r = gunTtk(tank, R, [{ gun: md, count: 1 }], { fire: "cycle", accuracy: 0.1, hull: hp, hullBare: true, maxTime: 1e7 });
      const want = ((n - 1) / (0.1 * c.shots)) * c.period;
      ok(c.shots === md.burst!.shots && r.time.hull! > want * 0.8 && r.time.hull! < want * 1.2, `${file}: ${md.name} cycle at 10 % accuracy: ${n} hits in ${r.time.hull!.toFixed(0)} s (~${want.toFixed(0)} s expected)`);
    }
    // one-shot heat guns have no pause to schedule: cycle fire falls back to the sustained rate
    const os = d.guns.find((y) => y.burst?.shots != null && y.burst.shots <= 1 && y.dps && y.sustained && y.sustained < y.dps * 0.5);
    if (os) {
      const bare = { ...g, shield: { ...g.shield, hp: 0 }, armor: { ...g.armor, hp: 0, deflection: {} } }, hp = sum1(os) * 100;
      const tc = gunTtk(bare, R, [{ gun: os, count: 1 }], { fire: "cycle", hull: hp, hullBare: true, maxTime: 1e7 }).time.hull!;
      const ts = gunTtk(bare, R, [{ gun: os, count: 1 }], { fire: "sustained", hull: hp, hullBare: true, maxTime: 1e7 }).time.hull!;
      ok(tc > ts * 0.9 && tc < ts * 1.1, `${file}: ${os.name} one-shot cycle ${tc.toFixed(0)} s ~ sustained ${ts.toFixed(0)} s`);
    }
    // scale absorption with ballistics only: the shield still ends up down
    const bal = d.guns.find((y) => y.size === 3 && y.dmg.physical && !y.dmg.energy)!;
    ok(gunTtk(g, R, [{ gun: bal, count: 2 }], { absorb: "scale", regen: false, maxTime: 300 }).time.shield != null, `${file}: scale absorption: ${bal.name} still drops the shield`);
    // together: the hit that empties the pool is only cut by the armour multiplier for the share the pool took
    const y = fresh(g, { hull: 1e9 }); y.shield = 0;
    const big = hit(g, R, y, { physical: 560000 }, { hull: 1e9, hullOrder: "together", poolBy: "pool", hullBare: true });
    ok(big.hull > 560000 * 0.99 && big.armor === g.armor.hp, `${file}: together: an overkill hit meets bare hull once the pool is gone (${big.hull.toFixed(0)})`);
  }
}

// weapon power: an energy gun's capacitor follows the ship it is on and every gun fitted there
{
  const d = JSON.parse(readFileSync("public/ttk-ptu.json", "utf8")) as TtkData;
  // pool and buff set here, so a sync from a dump without the buff field still passes
  const per = { ...d.ships.find((x) => x.id === "RSI_Perseus")!, wpn: { pips: 10, ammoLoad: 2.7 } }, gun = (n: string) => d.guns.find((x) => x.name === n)!;
  const med = gun("RSI Medusa Cannon"), m5 = gun("M5A Cannon");
  const one = [{ gun: med, count: 2 }, { gun: m5, count: 2 }], full = [{ gun: med, count: 4 }, { gun: m5, count: 8 }];
  const a = weaponPower(per, d.guns, one), b = weaponPower(per, d.guns, full);
  const stock = (n: number, id: string) => n * (d.guns.find((x) => x.id === id)!.power ?? 0);
  ok(near(a.draw, 4 * med.power! + 2 * m5.power! + stock(6, "GATS_BallisticGatling_S3")), `one turret: the other turrets' stock guns still draw (${a.draw.toFixed(2)})`);
  ok(a.share === 1 && b.share < 1 && near(b.share, per.wpn.pips / b.draw), `8 M5A overdraw the Perseus pool (${b.share.toFixed(3)})`);
  const shots = (fit: typeof one) => onShip(per, d.guns, one, fit)[1].gun.burst!.shots!;
  ok(shots(one) === Math.round(m5.cap!.shots * 2.7) && shots(full) < shots(one), `M5A on a Perseus: ${shots(one)} shots, ${shots(full)} with M5A in every slot`);
  ok(onShip(per, d.guns, one)[0].gun === med && onShip(undefined, d.guns, one) === one, "ballistic guns and shipless lists are untouched");
  // Constellation Mk V, the published check: 4 pips, draw 12.2, x9 capacitors, 75-shot gun = 221 shots
  const g = { ...m5, power: 12.2, cap: { shots: 75, regen: 15, cool: 1 } }, mk5 = { ...per, guns: [], wpn: { pips: 4, ammoLoad: 9 } };
  ok(onShip(mk5, [], [{ gun: g, count: 1 }])[0].gun.burst!.shots === 221, "Constellation Mk V: 221 shots at 4 pips");
}
// generators disabled: each takes its share of pool and regen; the 2-generator regen cap counts working ones
{
  const d: TtkData = JSON.parse(readFileSync(new URL("../public/ttk.json", import.meta.url), "utf8"));
  const per = d.ships.find((s) => s.id === "RSI_Perseus")!, four = d.ships.find((s) => s.shield.gens === 4)!, none = d.ships.find((s) => !s.shield.gens)!;
  const q = per.shield.hp / per.shield.gens;
  ok(shieldMax(per, { gensOff: 1 }) === q && shieldMax(per, { gensOff: 2 }) === 0 && shieldMax(per, { gensOff: 9 }) === 0 && shieldMax(per, { gensOff: 1, oneFace: true }) === q / per.shield.faces, `Perseus with 1 generator: ${q} shield`);
  const r1 = four.shield.regen / 4, at = (gensOff: number, regen2: boolean) => shieldRegen(four, { gensOff, regen2 }) / r1;
  ok(near(at(0, true), 2) && near(at(1, true), 2) && near(at(2, true), 2) && near(at(3, true), 1) && near(at(4, true), 0) && near(at(1, false), 3), "regen counts working generators, at most 2");
  ok(shieldMax(none, { gensOff: 1 }) === 0 && shieldRegen(none, { gensOff: 1 }) === none.shield.regen, "ships with no generators are untouched");
}
// page defaults ("graded" hull, pool x both multipliers, absorption following shield health, one face): reference hits and kills
{
  const N = { oneFace: true, absorb: "share", deflect: "scale", bleedResist: true, poolBy: "both", hullBare: true, hullOrder: "graded" } as const;
  const load = (f: string): TtkData => JSON.parse(readFileSync(new URL(`../public/${f}`, import.meta.url), "utf8"));
  // the 4.10 references need 4.10 data: a cut of the last 4.10 LIVE bake (Perseus, its three reference guns, shield rules)
  const live = load("../tests/fixtures/ttk-4.10-perseus.json"), ptu = load("ttk-ptu.json");
  const one = (d: TtkData, shield: boolean, armour: number) => {
    const s = d.ships.find((x) => x.id === "RSI_Perseus")!, g = d.guns.find((x) => x.name === "RSI Medusa Cannon")!, st = fresh(s, { ...N, hull: s.hull });
    if (!shield) st.shield = 0;
    st.armor = armour * s.armor.hp;
    return hit(s, d.shieldRules, st, g.dmg, { ...N, hull: s.hull });
  };
  const is = (r: { armor: number; hull: number }, a: number, h: number) => Math.abs(r.armor - a) < 0.1 && Math.abs(r.hull - h) < 0.1;
  ok(is(one(live, true, 1), 1263, 420.2) && is(one(live, false, 1), 3061.8, 1123.3) && is(one(live, false, 0.49), 3061.8, 2569.2) && is(one(live, false, 0.03), 1460.2, 4627.4) && is(one(live, false, 0), 0, 5400) && is(one(ptu, true, 1), 661.3, 204.8),
    "graded: one Medusa hit on a Perseus, from full shield and armour to bare hull");
  const kill = (d: TtkData, gun: string, gensOff = 0) => {
    const s = d.ships.find((x) => x.id === "RSI_Perseus")!;
    return gunTtk(s, d.shieldRules, [{ gun: d.guns.find((x) => x.name === gun)!, count: 1 }], { ...N, hull: s.hull, gensOff, fire: "burst", regen: false, maxTime: 5000 }).shots.hull!;
  };
  const got = [kill(live, "RSI Medusa Cannon"), kill(live, "RSI Medusa Cannon", 1), kill(live, "RSI Medusa Cannon", 2), kill(live, "M6A Cannon"), kill(live, "M7A Cannon"), kill(ptu, "RSI Medusa Cannon")], want = [46, 42, 26, 325, 217, 72];
  ok(got.every((x, i) => Math.abs(x - want[i]) <= 1), `graded: hits to kill a Perseus ${got.join(" / ")} (reference ${want.join(" / ")}, within 1)`);
}
