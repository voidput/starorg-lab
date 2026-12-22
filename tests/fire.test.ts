// Fire targets model checks. Run: node --no-warnings tests/fire.test.ts
import { readFileSync } from "node:fs";
import { plan, summarize, killCost, igniteChance, deathThermal, damageFor, uncooledEquilibrium, timeToTemp, heatCascade, coolerLoss, coolerLossNote, startTemp, hitsToKill, hitOn, mainType, isPhysical, distortionMisfire, misfireTrigger, type FireData, type FireShip } from "../src/firemodel.ts";
const ok = (c: boolean, m: string) => { if (!c) { console.error("FAIL", m); process.exitCode = 1; } else console.log("ok  ", m); };
const near = (a: number, b: number, e = 1e-6) => Math.abs(a - b) <= e * Math.max(1, Math.abs(b));

for (const file of ["fire.json", "fire-ptu.json"]) {
  const d: FireData = JSON.parse(readFileSync(new URL(`../public/${file}`, import.meta.url), "utf8"));
  const ship = (n: string) => d.ships.find((s) => s.name === n)!;
  ok(d.ships.length > 100, `${file}: ships populated`);
  // global rules: only thermal explosions ignite; bullets and collisions never
  ok(d.rules.explosion.thermal > 0 && Object.entries(d.rules.explosion).every(([k, v]) => k === "thermal" || v === 0), `${file}: explosions ignite via thermal only`);
  ok(Object.values(d.rules.projectile).every((v) => v === 0) && Object.values(d.rules.collision).every((v) => v === 0), `${file}: projectiles / collisions never ignite`);
  // missiles: hit detonation has no thermal, death explosion does
  ok(d.explosives.every((e) => e.hitThermal === 0), `${file}: no missile hit carries thermal`);

  const m = ship("Aegis Idris-M"), p = ship("Aegis Idris-P");
  const stalker = m.parts.find((x) => x.slot === "missiles")!;
  ok(stalker && stalker.count === 10 && igniteChance(stalker) === 1 && stalker.hp === 100, `${file}: Idris-M 10 Stalkers, 100 % ignite, 100 HP`);
  ok(!p.parts.some((x) => x.slot === "missiles"), `${file}: Idris-P carries no missiles`);
  const pp = m.parts.find((x) => x.slot === "powerPlants")!;
  ok(igniteChance(pp) === 0 && deathThermal(pp) > 0, `${file}: power plant: no ignite roll, thermal death explosion`);
  const radar = m.parts.find((x) => x.slot === "radars")!;
  ok(near(killCost(radar, "physical"), 3000 * 0.99 / 0.1), `${file}: radar kill cost = 99 % HP / 0.1`);

  const sm = plan(m, { type: "physical", reroll: false });
  ok(sm[0].part.slot === "missiles" && sm.slice(0, 10).every((x) => x.part.slot === "missiles"), `${file}: Idris-M plan starts with the 10 missiles`);
  ok(near(sm[9].pAny, 1), `${file}: Idris-M sure fire after the missiles`);
  const sp = plan(p, { type: "physical", reroll: false });
  ok(sp[0].part.slot === "radars", `${file}: Idris-P plan starts with the radar`);
  ok(sp.length === 8 && near(sp[7].expected, 1.6) && near(sp[7].pAny, 1 - 0.8 ** 8), `${file}: Idris-P 8 sources, 1.6 expected, P(any) 83 %`);
  ok(sp.every((x, i) => i === 0 || x.cost / x.p >= sp[i - 1].cost / sp[i - 1].p), `${file}: plan sorted by damage per fire`);
  const rr = plan(p, { type: "physical", reroll: true });
  ok(rr.length === 16 && rr[rr.length - 1].expected > sp[sp.length - 1].expected, `${file}: self-repair re-kill doubles the rolls`);
  const s = summarize(p, "physical");
  ok(s.sources === 8 && s.sure === 0 && s.explodeOnly === 2 && near(s.dmg50, damageFor(sp, 0.5)), `${file}: Idris-P summary`);
  ok(killCost(pp, "energy") > 0, `${file}: energy cost finite`);

  // heat cascade (hypothesis): Idris shield generator
  const sh = p.parts.find((x) => x.slot === "shields")!;
  const eq = uncooledEquilibrium(sh)!;
  ok(sh.temperature != null && eq > 293 && eq < 450, `${file}: Idris shield uncooled equilibrium ${eq.toFixed(0)} K < 450 K (no misfire from losing coolers)`);
  const Tf = d.rules.convectionTemp;
  ok(Tf === 900, `${file}: fire room temperature 900 K`);
  const hc = heatCascade(sh, Tf)!;
  ok(hc.tMisfire != null && hc.tMisfire > 25 && hc.tMisfire < 40, `${file}: Idris shield in a 900 K room reaches 450 K in ${hc.tMisfire?.toFixed(1)} s`);
  ok(hc.tOverheat! > hc.tMisfire! && hc.fireAfterMisfire === 1, `${file}: overheat after misfire; top misfire level all fires`);
  ok(timeToTemp(sh, 2000, Tf) === Infinity && timeToTemp(sh, 200, Tf) === 0, `${file}: unreachable -> Infinity, already there -> 0`);
  ok(timeToTemp(sh, 450, 293) === Infinity, `${file}: no fire -> never misfires`);
  const cool = p.parts.find((x) => x.slot === "coolers")!;
  ok(heatCascade(cool, Tf) === null, `${file}: cooler (temperature disabled) -> no cascade`);
  // cascade starts from the part's minCoolingTemperature, else T_AMBIENT
  ok(sh.temperature!.minCooling != null && startTemp(sh) === sh.temperature!.minCooling && near(hc.tMisfire!, timeToTemp(sh, 450, Tf, startTemp(sh))!), `${file}: cascade starts at minCooling ${startTemp(sh)} K`);
  ok(startTemp({ ...sh, temperature: { ...sh.temperature!, minCooling: null } }) === 293, `${file}: no minCooling -> start at 293 K`);
  // losing coolers alone: Idris shield never misfires; card note says so
  const clI = coolerLoss(sh)!;
  ok(clI.tMisfire === Infinity && /no misfire/.test(coolerLossNote(sh)), `${file}: Idris shield: losing coolers alone -> no misfire`);
  // ...but a ship whose part settles past its misfire temperature gets the 'reaches misfire' note
  const sabre = d.ships.find((x) => x.id === "AEGS_Sabre")!;
  const ssh = sabre.parts.find((x) => x.slot === "shields")!;
  const clS = coolerLoss(ssh)!;
  ok(clS.eq >= clS.misfire && isFinite(clS.tMisfire) && clS.tMisfire > 0, `${file}: Sabre shield settles ~${clS.eq.toFixed(0)} K >= misfire ${clS.misfire} K after ${clS.tMisfire.toFixed(0)} s`);
  const note = coolerLossNote(ssh);
  ok(!/no misfire/.test(note) && /reaches misfire/.test(note) && note.includes(`~${Math.round(clS.tMisfire)} s`), `${file}: Sabre note says losing coolers reaches misfire`);
  // QD heat: per-state values are alternatives (max), not summed
  const qds = d.ships.flatMap((x) => x.parts).filter((x) => x.slot === "quantumDrives" && x.temperature);
  ok(qds.length > 0 && qds.every((x) => x.temperature!.heatGen <= 1.0001), `${file}: QD heatGen = max over states (<= 1 K/s, not doubled)`);
}

// hits to kill with a picked gun (per-channel gun damage)
{
  const L: FireData = JSON.parse(readFileSync(new URL("../public/fire.json", import.meta.url), "utf8"));
  const P: FireData = JSON.parse(readFileSync(new URL("../public/fire-ptu.json", import.meta.url), "utf8"));
  ok((L.guns?.length ?? 0) > 100 && (P.guns?.length ?? 0) > 100, "guns baked for LIVE and PTU");
  const gun = (d: FireData, id: string) => d.guns!.find((g) => g.id === id)!;
  const m9L = gun(L, "BEHR_LaserCannon_S7"), m9P = gun(P, "BEHR_LaserCannon_S7");
  // No LIVE-vs-PTU gap is assumed: both channels can carry the same build.
  ok(mainType(m9L.dmg) === "energy" && mainType(m9P.dmg) === "energy" && m9L.dmg.energy > 0 && m9P.dmg.energy > 0, "M9A is an energy gun on LIVE and PTU");
  const part = (d: FireData, ship: string, slot: string) => d.ships.find((s) => s.name === ship)!.parts.find((x) => x.slot === slot)!;
  const cool = part(L, "RSI Perseus", "coolers");
  ok(near(hitOn(cool, { energy: 1000 }), 900) && hitsToKill(cool, { energy: 1000 }) === 2, "Perseus cooler: 1300 HP x0.9 -> 2 hits of 1000 energy");
  ok(hitsToKill(cool, { energy: 0 }) === Infinity, "zero damage -> never");
  const idrisCool = part(P, "Aegis Idris-M", "coolers");
  const m9Hits = hitsToKill(idrisCool, m9P.dmg);
  ok(m9Hits === Math.ceil(idrisCool.hp / hitOn(idrisCool, m9P.dmg)) && m9Hits < hitsToKill(idrisCool, { energy: m9P.dmg.energy / 2 }), "Idris cooler: M9A hits = HP / hit, half the damage takes more");
}

// port-flag targetability + priority modes (synthetic ship, so it does not depend on the overlay bake)
{
  const part = (id: string, hp: number, flags: string[][] | null): any => ({
    id, slot: "radars", type: "Radar", name: id, count: 1, hp, mult: { physical: 1, energy: 1 },
    ignite: [{ state: "Destroyed", below: 0.01, chance: 0.2, strength: 100, radius: 1 }], misfire: null,
    ...(flags ? { ports: flags.map((f, i) => ({ port: `p${i}`, flags: f })) } : {}),
  });
  const s = { id: "T", name: "T", shield: 0, armor: { hp: 0, deflection: { physical: 0, energy: 0 }, mult: { physical: 1, energy: 1 } },
    parts: [part("cheapHidden", 100, [["invisible", "editable"]]), part("mid", 300, [["uneditable"]]), part("unknown", 500, null), part("mixed", 900, [["invisible"], ["uneditable"]])] } as FireShip;
  const ids = (o: any) => plan(s, { type: "physical", reroll: false, ...o }).map((x) => x.part.id).join(",");
  ok(isPhysical(s.parts[0]) === false && isPhysical(s.parts[1]) === true && isPhysical(s.parts[2]) === null && isPhysical(s.parts[3]) === true, "isPhysical: all-invisible false, visible true, no data null, mixed true");
  ok(ids({ priority: "off" }) === "cheapHidden,mid,unknown,mixed", "priority off: pure cost order");
  ok(ids({ priority: "first" }) === "mid,unknown,mixed,cheapHidden", "priority first: hidden part goes last");
  ok(ids({ priority: "only" }) === "mid,unknown,mixed", "priority only: hidden part dropped");
  ok(ids({ priority: "weight", penalty: 4 }) === "mid,cheapHidden,unknown,mixed", "priority weight x4: 100 -> 400 sorts between 300 and 500");
  ok(ids({}) === "cheapHidden,mid,unknown,mixed", "no priority given = old behaviour");
}

// distortion -> misfire (real Idris-P parts, LIVE + PTU) and distortion never counting as health damage
for (const file of ["fire.json", "fire-ptu.json"]) {
  const d: FireData = JSON.parse(readFileSync(new URL(`../public/${file}`, import.meta.url), "utf8"));
  const ip = d.ships.find((s) => s.id === "AEGS_Idris_P")!;
  const part = (slot: string) => ip.parts.find((x) => x.slot === slot)!;
  const radar = part("radars"), cool = part("coolers");
  const dr = distortionMisfire(radar)!;
  ok(dr && dr.fire && near(dr.ratio, 0.6) && near(dr.need, 0.6 * radar.distortion!.max), `${file}: Idris radar: distortion to misfire = 60 % of its pool (${dr?.need})`);
  const dc = distortionMisfire(cool);
  ok(!!dc && !dc.fire && misfireTrigger(cool)?.fire === false, `${file}: Idris cooler misfires on distortion but with no fire effect`);
  const sp = d.guns!.find((g) => g.id === "JOKR_DistortionCannon_S3")!;
  const h = distortionMisfire(radar, sp.dmg, sp.rate)!;
  ok(h.hits === Math.ceil(dr.need / sp.dmg.distortion - 1e-9) && near(h.seconds!, (h.hits! - 1) * 60 / sp.rate!), `${file}: Suckerpunch-XL: ${h.hits} hits / ${h.seconds?.toFixed(1)} s to the radar trigger`);
  ok(hitsToKill(radar, sp.dmg) === Infinity, `${file}: distortion gun never kills a component (distortion is not health damage)`);
}
// slow gun: pool drains between shots
{
  const p: any = { id: "x", slot: "radars", type: "Radar", name: "x", count: 1, hp: 1, mult: { distortion: 1 }, ignite: [],
    misfire: { fireByLevel: [0, 0, 0, 1], trigger: { distortion: 0.6 }, window: [15, 120] }, distortion: { max: 1000, decayDelay: 1, decayRate: 100 } };
  // 600 needed; 100 per shot every 3 s -> loses (3-1)*100 = 200 between shots -> never
  ok(distortionMisfire(p, { distortion: 100 }, 20)!.hits === Infinity, "slow gun whose shots drain away never reaches the trigger");
  // every 1.5 s -> loses 50 -> net 50: 1 + ceil((600-100)/50) = 11 hits
  ok(distortionMisfire(p, { distortion: 100 }, 40)!.hits === 11, "partial drain between shots slows the build-up");
  ok(distortionMisfire(p, { distortion: 100 }, 600)!.hits === 6, "fast gun: no drain, 6 hits of 100");
}
