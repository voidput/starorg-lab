// FPS kit model (src/kitmodel.ts) on the real baked data: the worked checks of docs/plans/specs/fps-kit-lab.md,
// attachment fit rule, weapon sheet, speed steps, mass, environment. Run: node --no-warnings tests/kit.test.ts
import { readFileSync } from "node:fs";
import {
  attIdOn, attsOn, barrelTable, carried, coneAfter, environment, fits, fitting, indexData, kill, kitTarget, load, massRows, NAKED, refTarget, SETTINGS,
  sheet, sprintSeconds, swaps, through, totalMass, ATT_SLOTS, type Att, type KitData, type KitGun, type KitRules, type KitV1, type Settings,
} from "../src/kitmodel.ts";

let fails = 0;
const ok = (c: boolean, m: string) => { if (!c) { console.error("FAIL", m); fails++; } else console.log("ok  ", m); };
const near = (a: number | null | undefined, b: number, e = 0.005) => a != null && Math.abs(a - b) <= e;
const read = <T,>(f: string): T => JSON.parse(readFileSync(new URL(`../public/${f}`, import.meta.url), "utf8"));

const S: Settings = { ...SETTINGS };
for (const [kf, rf] of [["kit.json", "kit-rules.json"], ["kit-ptu.json", "kit-rules-ptu.json"]]) {
  const data = read<KitData>(kf), rules = read<KitRules>(rf);
  ok(data.build === rules.build, `${kf}: rules build equals data build (${data.build})`);
  const db = indexData(data, rules);
  ok(db.rules !== null && db.pieces.size === data.armor.length, `${kf}: ${db.pieces.size} armour pieces indexed`);
  ok([...db.pieces.values()].every((p) => p.slot === "backpack" || (p.profile != null && !!data.profiles[p.profile])), `${kf}: every armour row resolves a profile or is a backpack`);
  ok(data.guns.every((g) => !g.modes.some((m) => m.kind === "rapid" || m.kind === "single") || !!g.dmg || g.modes.every((m) => !m.dps)), `${kf}: every weapon with a firing mode has ammo damage`);

  // tiers equal a recount of the baked rows
  const cores = db.bySlot.core.filter((p) => p.cls === "Heavy").map((p) => p.mass);
  const t = data.tiers.armor["Core/Heavy"];
  ok(t.rows === cores.length && t.min === Math.min(...cores) && t.max === Math.max(...cores), `${kf}: tier Core/Heavy = recount (${t.rows} rows, ${t.min}..${t.max})`);

  const P4 = "behr_rifle_ballistic_01";
  const gun = db.guns.get(P4)!, gr = rules.guns[P4];
  const kg = (barrel?: string): KitGun => ({ id: P4, att: barrel === undefined ? undefined : { barrel } });
  const sh = (barrel?: string, range = 0, s = S) => sheet(gun, 0, attsOn(rules, kg(barrel), s), gr, rules, range, s);
  const heavy = refTarget("HeavyArmor");
  const kl = (barrel?: string, zone: "head" | "torso" = "torso", target = heavy, range = 0, s = S) => kill(gun, sh(barrel, range, s), target, zone, db, range, s);

  // worked checks: P4-AR 12 physical at 810 rpm
  let k = kl();
  ok(k?.shots === 15 && near(k.seconds, 1.037) && near(k.perShot, 6.84), `${kf}: P4-AR vs heavy torso over undersuit: 15 shots, 1.04 s`);
  k = kl(undefined, "head");
  ok(k?.shots === 10 && near(k.seconds, 0.667) && near(k.perShot, 10.8), `${kf}: heavy helmet: 10 shots, 0.67 s`);
  k = kl(undefined, "head", NAKED);
  ok(k?.shots === 3 && near(k.seconds, 0.148) && near(k.perShot, 48), `${kf}: nothing worn, head: 3 shots, 0.15 s`);
  ok(kl(undefined, "torso", heavy, 0, { ...S, kill: "dead" })?.shots === 25, `${kf}: dead (170) takes 25 shots`);
  ok(near(kl(undefined, "torso", heavy, 0, { ...S, layers: "outer" })?.perShot, 7.2), `${kf}: outer piece only: 12 × 0.6`);
  ok(near(kl(undefined, "torso", NAKED, 0, { ...S, naked: false })?.perShot, 12), `${kf}: naked multiplier off: zone multiplier 1.0`);
  ok(kl(undefined, "torso", heavy, 0, { ...S, hitShare: 0.5 })?.shots === 30, `${kf}: half the shots hit: 30 shots`);

  // damageCap on SuperHeavy
  const th = through(data.profiles, ["SuperHeavyArmor"], "physical", S);
  ok(th.cap === 45 && through(data.profiles, ["SuperHeavyArmor"], "physical", { ...S, cap: false }).cap === Infinity, `${kf}: SuperHeavy caps a hit at 45 (and not with the cap off)`);

  // falloff: at, before and far past minDistance, never under the floor
  ok(near(sh(undefined, 40).atRange, 12) && near(sh(undefined, 60).atRange, 11) && near(sh(undefined, 500).atRange, 10), `${kf}: falloff 12 at 40 m, 11 at 60 m, floor 10`);
  ok(near(sh(undefined, 500, { ...S, falloff: false }).atRange, 12) && near(sh().floorAt, 80), `${kf}: falloff off keeps 12; floor reached at 80 m`);

  // weapon sheet, stock
  const s0 = sh(undefined, 60);
  ok(near(s0.alpha, 12) && s0.rate === 810 && near(s0.dps, 162) && s0.perMag === 40 && near(s0.magDamage, 480) && near(s0.magTime, 2.963), `${kf}: stock sheet 12 / 810 rpm / 162 dps / 480 per magazine in 2.96 s`);
  ok(near(s0.flight, 0.109, 0.0005) && s0.reach === 1100 && s0.sound === 150 && near(s0.group, 0.377), `${kf}: stock 0.109 s to 60 m, reach 1100, sound 150, group 0.38 m`);
  ok(near(s0.mass, 3.65) && kl()?.killsPerMag === 2, `${kf}: rifle + loaded magazine 3.65; 2 kills per magazine`);

  // attachment checks
  let a = sh("arma_barrel_comp_s2_02"); k = kl("arma_barrel_comp_s2_02");
  ok(near(a.alpha, 12) && near(a.rate, 858.6) && near(a.dps, 171.72) && k?.shots === 15 && near(k.seconds, 0.978) && near(a.magDamage, 480) && near(a.magTime, 2.795) && near(a.sound, 150), `${kf}: compensator s2 02: 858.6 rpm, 15 shots 0.98 s, magazine in 2.80 s`);
  ok(attIdOn(rules, kg("arma_barrel_stab_s2_02"), "barrel") === "", `${kf}: energy stabilizer s2 02 does not fit the ballistic P4-AR`);
  a = sh("arma_barrel_supp_s2"); k = kl("arma_barrel_supp_s2");
  ok(near(k?.perShot, 6.293) && k?.shots === 16 && near(k.seconds, 1.111) && near(a.sound, 60), `${kf}: suppressor s2: 16 shots 1.11 s, sound 60`);
  a = sh("arma_barrel_comp_s2_03", 60); k = kl("arma_barrel_comp_s2_03");
  ok(k?.shots === 14 && near(k.seconds, 0.963) && near(a.speed, 742.5) && near(a.flight, 0.0808, 0.0005) && a.reach === 1485 && near(a.coneMin, 0.2205, 0.0001) && near(a.group, 0.462), `${kf}: compensator s2 03: 14 shots 0.96 s, 742.5 m/s, reach 1485, group 0.46 m`);
  ok(near(sh("arma_barrel_comp_s2_03", 500).atRange, 10) && near(sh("arma_barrel_comp_s2_03", 500, { ...S, falloffScale: true }).atRange, 10.5), `${kf}: falloff floor fixed (10) or scaled with the barrel (10.5)`);
  const neutral = sh("");
  ok(JSON.stringify(neutral) === JSON.stringify(sh()), `${kf}: P4-AR has no default barrel: left-out key = empty port`);
  ok(near(coneAfter(s0, [], gr.modes?.Rapid.first, 1), 0.18 + 1.35) && coneAfter(s0, [], gr.modes?.Rapid.first, 50) === 5 && coneAfter(s0, [], undefined, 0) === 0.18, `${kf}: spread cone grows from 0.18 to the 5.0 cap`);

  // fit rule
  const port = gr.ports!.barrel!;
  const att = (id: string): Att => rules.att[id];
  ok(fits(port, "barrel", att("arma_barrel_comp_s2")) && !fits(port, "barrel", att("arma_barrel_comp_s1")) && !fits(port, "barrel", att("arma_barrel_comp_s3")), `${kf}: barrel size below / inside / above the port`);
  const energyOnly = Object.entries(rules.att).find(([, x]) => x.kind === "barrel" && x.size === 2 && !x.tags?.includes("ballistic_attach"))!;
  ok(!fits(port, "barrel", energyOnly[1]) && attIdOn(rules, kg(energyOnly[0]), "barrel") === "", `${kf}: energy barrel ${energyOnly[0]} refused on a ballistic port`);
  ok(fits([1, 3, ["FPS_Barrel"]], "barrel", energyOnly[1]) && !fits(port, "optics", att("arma_barrel_comp_s2")), `${kf}: any barrel on an FPS_Barrel 1-3 port; kind must match`);
  const nb = fitting(rules, P4, "barrel").length;
  const bt = barrelTable(db, kg("arma_barrel_supp_s2"), 0, heavy, "torso", 0, S);
  ok(bt.length === nb + 1 && bt.every((r, i) => i === 0 || (r.kill?.seconds ?? Infinity) >= (bt[i - 1].kill?.seconds ?? Infinity)) && bt.filter((r) => r.fitted).length === 1 && bt.find((r) => r.fitted)?.id === "arma_barrel_supp_s2", `${kf}: barrel table: ${nb} barrels + none, sorted by seconds, fitted one marked`);
  let defs = 0, bad = 0;
  for (const [gid, g] of Object.entries(rules.guns)) for (const sl of ATT_SLOTS) { const d = g.def?.[sl]; if (d) { defs++; if (attIdOn(rules, { id: gid }, sl) !== d) bad++; } }
  ok(defs > 30 && bad === 0, `${kf}: all ${defs} default attachments fit their port and are used when nothing is picked`);
  const withDef = Object.entries(rules.guns).find(([, g]) => g.def?.optics)!;
  ok(attIdOn(rules, { id: withDef[0], att: { optics: "" } }, "optics") === "", `${kf}: "" empties a port that has a default`);

  // pellets never below 1, ammo cost, laser switch
  const shot = data.guns.find((g) => fits(rules.guns[g.id]?.ports?.barrel, "barrel", att("arma_barrel_comp_s3_03")) && (g.modes[0].pellets ?? 1) > 3)!;
  const one = data.guns.find((g) => fits(rules.guns[g.id]?.ports?.barrel, "barrel", att("arma_barrel_comp_s3_03")) && (g.modes[0].pellets ?? 1) === 1);
  const pel = (g: typeof shot) => sheet(g, 0, [att("arma_barrel_comp_s3_03")], rules.guns[g.id], rules, 0, S).pellets;
  ok(pel(shot) === shot.modes[0].pellets! - 3 && (!one || pel(one) === 1), `${kf}: pellets −3 on ${shot.name} (${shot.modes[0].pellets} → ${pel(shot)}), never below 1`);
  ok(sheet(gun, 0, [{ name: "x", kind: "barrel", size: 2, mass: 0.1, ammoCost: 2 }], gr, rules, 0, S).perMag === 20, `${kf}: ammo cost ×2 halves shots per magazine`);
  const laser: KitGun = { id: P4, att: { underbarrel: "klwe_ubarrel_lasr_s1" } };
  const on = sheet(gun, 0, attsOn(rules, laser, S), gr, rules, 0, S), off = sheet(gun, 0, attsOn(rules, laser, { laser: false }), gr, rules, 0, S);
  ok(near(on.coneMin, 0.18 * 0.885, 0.0001) && off.coneMin === 0.18 && near(off.mass, on.mass), `${kf}: laser on tightens spread ×0.885, off leaves it (mass unchanged)`);
  ok(near(sheet(gun, 0, [att("arma_barrel_supp_s2"), att("arma_barrel_stab_s2_02")], gr, rules, 0, S).alpha, 12 * 0.92 * 0.95), `${kf}: two damage multipliers multiply`);

  // sheet dps equals the dataset dps on every rapid and single mode; magTime = shots × 60 ÷ rate
  let n = 0, off2 = 0;
  for (const g of data.guns) g.modes.forEach((m, i) => {
    if ((m.kind !== "rapid" && m.kind !== "single") || !m.dps || !g.dmg) return;
    n++;
    if (Math.abs(sheet(g, i, [], rules.guns[g.id], rules, 0, S).dps - m.dps) > Math.max(0.6, 0.01 * m.dps)) off2++;
  });
  ok(n > 250 && off2 === 0, `${kf}: sheet dps = dataset dps on ${n} rapid and single modes`);

  // carried ammunition
  const c = carried(sh(), 4, kl(), S);
  ok(c?.rounds === 200 && near(c.damage, 2400) && c.kills === 13 && carried(sh(), 4, kl(), { loaded: false })?.rounds === 160, `${kf}: 4 magazines + loaded = 200 rounds, 2400 damage, 13 kills`);

  // speed steps of this channel
  const steps = rules.move.steps, [w0, f0] = steps[0], [wl, fl] = steps[steps.length - 1];
  ok(load(steps, w0 - 0.1, S).factor === 1 && load(steps, w0 - 0.1, S).pinned === "below" && near(load(steps, w0 - 0.1, S).toDown, 0.1), `${kf}: below the first step (${w0}): factor 1.0`);
  ok(load(steps, w0, S).factor === f0 && load(steps, w0, S).toUp === 0 && load(steps, steps[1][0] - 0.1, S).factor === f0 && load(steps, steps[1][0], S).factor === steps[1][1], `${kf}: step lookup at ${w0}, just under and at ${steps[1][0]}`);
  ok(load(steps, wl + 50, S).factor === fl && load(steps, wl + 50, S).pinned === "above" && load(steps, wl + 50, S).toDown === null, `${kf}: above the last step (${wl}): stays at ${fl}`);
  const mid = (w0 + steps[1][0]) / 2;
  ok(near(load(steps, mid, { speed: "linear" }).factor, (f0 + steps[1][1]) / 2, 1e-6), `${kf}: linear between steps`);
  ok(sprintSeconds(rules.move.stamina, 0) > sprintSeconds(rules.move.stamina, 40) && near(sprintSeconds(rules.move.stamina, 0), 0.85 / 0.0768, 0.01), `${kf}: sprint seconds fall with mass`);

  // a kit: mass sum, target, environment, swaps
  const pick = (slot: "undersuit" | "helmet" | "core" | "arms" | "legs", cls: string | null) => db.bySlot[slot].find((p) => p.cls === cls && (slot === "undersuit" ? p.profile === "UndersuitArmor" : p.profile === "HeavyArmor"))!.id;
  const kit: KitV1 = {
    v: 1, ch: data.channel,
    armor: { undersuit: db.bySlot.undersuit.find((p) => p.profile === "UndersuitArmor")!.id, helmet: pick("helmet", "Heavy"), core: pick("core", "Heavy"), arms: pick("arms", "Heavy"), legs: pick("legs", "Heavy") },
    guns: { primary: { id: P4, att: { barrel: "arma_barrel_supp_s2", optics: fitting(rules, P4, "optics")[0].id, underbarrel: "klwe_ubarrel_lasr_s1" } } },
    belt: { mags: { primary: 4 }, items: { behr_gren_frag_01: 2, crlf_consumable_healing_01: 3 } }, extra: 1.5,
  };
  const rows = massRows(db, kit, S), tot = totalMass(rows, S);
  const armourMass = (["undersuit", "helmet", "core", "arms", "legs"] as const).reduce((x, sl) => x + db.pieces.get(kit.armor![sl]!)!.mass, 0);
  ok(near(tot, armourMass + 2.65 + 0.3 + 5 * 1 + 2 * 0.4 + 3 * 0.1 + 1.5, 1e-6) && near(rows.reduce((x, r) => x + r.mass, 0), tot, 1e-9), `${kf}: kit mass ${tot.toFixed(2)} equals the breakdown`);
  ok(near(totalMass(rows, { weight: "carried" }), tot - armourMass, 1e-6), `${kf}: carried only leaves worn armour out`);
  const kt = kitTarget(db, kit);
  ok(JSON.stringify(kt) === JSON.stringify(heavy), `${kf}: the heavy kit equals the heavy reference target`);
  const env = environment(db, kit);
  ok(env.tMin != null && env.tMax != null && env.tMin < env.tMax && env.rad > 0, `${kf}: environment ${env.tMin}..${env.tMax}, radiation ${env.rad}`);
  const sw = swaps(db, kit, S), here = load(steps, tot, S);
  ok(sw.every((x) => load(steps, x.mass, S).step !== here.step && x.to.mass < x.from.mass), `${kf}: ${sw.length} swaps listed, each alone crosses a step`);
  ok(swaps(db, { ...kit, armor: {} }, S).length === 0, `${kf}: no armour, no swap`);
}

if (fails) { console.error(`${fails} failed`); process.exit(1); }
console.log("kit: all ok");
