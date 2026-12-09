// TTK state helpers: id-based ship resolution, build-base re-indexing, verdict time, link channel. Run: node --no-warnings tests/ttk_state.test.ts
import { accText, cleanGensOff, cleanGunAcc, gensText, gBaseAfter, setBuildChannel, shipNameIn, ST_DEFAULT, type DataSets, type St } from "../src/ttk/state.ts";
import { rankTime, totalOf } from "../src/ttk/calc.ts";
import { applyBuildAct } from "../src/ttk/actions.ts";
import type { GunResult } from "../src/ttkmodel.ts";
const ok = (c: boolean, m: string) => { if (!c) { console.error("FAIL", m); process.exitCode = 1; } else console.log("ok  ", m); };
const ship = (id: string, name: string) => ({ id, name, guns: [] }) as never;
const DS = {
  live: { ships: [ship("A", "Aegis A"), ship("MPUV", "Argo MPUV Tractor")], guns: [] },
  ptu: { ships: [ship("A", "Aegis A"), ship("MPUV", "Argo MPUV 1T")], guns: [] },
} as unknown as DataSets;
ok(shipNameIn(DS, "live", "Argo MPUV Tractor", "ptu") === "Argo MPUV 1T", "rename resolved by id");
ok(shipNameIn(DS, "live", "Aegis A", "ptu") === "Aegis A", "same name kept");
ok(shipNameIn(DS, "live", "Nope", "ptu") === undefined, "unknown ship undefined");

const mk = (): St => ({ ...ST_DEFAULT, channel: "live", ship: "Argo MPUV Tractor", builds: [{ ch: "live", stock: "Argo MPUV Tractor", rows: [{ gun: "x", count: 1 }], salvo: 0 }] }) as St;
const st = mk(), b = st.builds[0];
setBuildChannel(DS, st, b, "ptu");
ok(b.stock === "Argo MPUV 1T" && b.rows.length === 1, "build keeps its ship (renamed) and rows across channel");

ok(gBaseAfter("2", "insert", 1) === "3" && gBaseAfter("0", "insert", 1) === "0" && gBaseAfter("auto", "insert", 1) === "auto", "gBase shifts on insert");
ok(gBaseAfter("1", "remove", 1) === "auto" && gBaseAfter("2", "remove", 1) === "1" && gBaseAfter("0", "remove", 1) === "0" && gBaseAfter("off", "remove", 0) === "off", "gBase shifts on remove");
const s2 = mk(); s2.builds.push(JSON.parse(JSON.stringify(s2.builds[0])), JSON.parse(JSON.stringify(s2.builds[0]))); s2.gBase = "2";
applyBuildAct(DS, [], s2, 0, { t: "rmb" });
ok(s2.builds.length === 2 && s2.gBase === "1", "removing build A re-points the locked base");

const r = { time: { shield: 1.43, armor: 2.64, hull: null }, shots: { shield: 1, armor: 2, hull: null } } as unknown as GunResult;
ok(rankTime(r, false) === 2.64 && totalOf(r, false)?.t === 2.64, "hull 0: verdict ranks by shield+armour total, like the card");
ok(rankTime(null, true) === null && rankTime(r, true) === null, "no result / hull never = null");
{
  const D2 = { live: { ships: [ship("X", "Corsair Exec")], guns: [] }, ptu: { ships: [ship("X1", "Corsair Exec (Stealth)"), ship("X2", "Corsair Exec (Base)")], guns: [] } } as unknown as DataSets;
  ok(shipNameIn(D2, "ptu", "Corsair Exec", "ptu") === "Corsair Exec (Stealth)", "plain name split into tagged variants resolves to the first");
}
ok(JSON.stringify(cleanGunAcc({ a: 82.4, b: 0, c: 300, d: "9", e: null })) === '{"a":82}' && JSON.stringify(cleanGunAcc("x")) === "{}", "saved per-gun accuracy is cleaned");
ok(accText({ acc: "90", gunAcc: {} }) === "90% accuracy" && accText({ acc: "90", gunAcc: { a: 50 } }) === "90% accuracy (1 gun set apart)", "accuracy caption");
ok(JSON.stringify(cleanGensOff({ a: 1, b: 0, c: 1.5, d: "1", e: null })) === '{"a":1}' && JSON.stringify(cleanGensOff(null)) === "{}", "saved generators disabled are cleaned");
{
  const s = { shield: { gens: 2 } } as never;
  ok(gensText(s, {}) === "" && gensText(s, { gensOff: 1 }) === " (1 of 2 generators disabled)" && gensText(s, { gensOff: 9 }) === " (2 of 2 generators disabled)", "generators caption");
}
