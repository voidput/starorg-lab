// Missions + blueprints baked data (public/missions*.json, public/blueprints*.json from scripts/build_contracts.py) and
// the shared helpers in src/contracts/data.ts: indices resolve, no raw loc keys, joins hold both ways, a recipe matches
// the source file, filters narrow as a hand count says.
// Run: node --no-warnings tests/contracts.test.ts   (source check: SC_GAMEDATA or ../sc-gamedata, skipped when absent)
import { existsSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import {
  addedOf, award, awardRank, blueprintsHref, BLUEPRINT_FILTER, craftTime, filterBlueprints, filterMissions, indexBlueprints,
  indexMissions, isBlueprintsData, isMissionsData, MISSION_FILTER, missionsHref, missionTitle, needsStanding, oddsText,
  pageOf, poolAwards, recipeText, givesRep, statesPay, sortBy, systemMask, systemsOf, words, matches,
  craftStats, craftTotals, curveAt, curveTiers, curveValueText,
  type BlueprintsData, type MissionsData, type QualityCurve,
} from "../src/contracts/data.ts";

let fails = 0;
const ok = (c: boolean, m: string) => { if (!c) { console.error("FAIL", m); fails++; } else console.log("ok  ", m); };
const pub = (f: string) => new URL(`../public/${f}`, import.meta.url);
const read = (f: string) => JSON.parse(readFileSync(pub(f), "utf8"));
const inRange = (i: number | undefined, a: readonly unknown[]) => i === undefined || (Number.isInteger(i) && i >= 0 && i < a.length);
const RAW = (s: string) => /~\w*[([]/.test(s) || s.includes("<EM") || s.startsWith("@");
const LONE = /^\[[^\]]*\]$/;
const GAMEDATA = process.env.SC_GAMEDATA || new URL("../../sc-gamedata", import.meta.url).pathname;

// ---- pure helpers
ok(systemsOf(5).join() === "Stanton,Nyx" && systemMask(["Pyro", "Nyx", "Bogus"]) === 6, "systemsOf / systemMask");
ok([0, 1, 2, 3, 4, 5, 6, 7].every((m) => systemMask(systemsOf(m)) === m), "systemsOf / systemMask round trip 0..7");
ok(award(1, 1, 1, 1).cls === "sure" && award(1, 1, 13, 13).cls === "pool" && award(0.25, 1, 6, 6).cls === "chance"
  && award(1, 1, 1, 1, 1).cls === "other" && award(1, 2, 2, 2).cls === "pool", "award classes (sure needs size 1 + chance 1, other on oc)");
ok(oddsText(award(1, 1, 1, 1)) === "Guaranteed" && oddsText(award(1, 1, 13, 13)) === "1 of 13"
  && oddsText(award(0.25, 1, 6, 6)) === "25 % x 1 of 6" && oddsText(award(1, 1, 1, 1, 1)) === "other outcome", "oddsText");
ok(awardRank(award(1, 1, 1, 1)) < awardRank(award(1, 1, 2, 2)) && awardRank(award(1, 1, 2, 2)) < awardRank(award(0.5, 1, 1, 1)), "awardRank sure < pool < chance");
ok(missionsHref({}) === "./missions.html" && missionsHref({ bp: "a-b", channel: "live" }) === "./missions.html?bp=a-b"
  && missionsHref({ m: "x", channel: "ptu" }) === "./missions.html?m=x&channel=ptu", `missionsHref (${missionsHref({ m: "x", channel: "ptu" })})`);
ok(blueprintsHref({ m: "x" }) === "./blueprints.html?m=x" && blueprintsHref({ bp: "y", giver: "A B", channel: "ptu" }) === "./blueprints.html?giver=A+B&bp=y&channel=ptu",
  `blueprintsHref (${blueprintsHref({ bp: "y", giver: "A B", channel: "ptu" })})`);
ok(matches("5CA 'Akura' Shield", words("akura shi")) && !matches("Akura", words("akura x")), "words / matches");
ok(craftTime(780) === "13 min" && craftTime(90) === "1 min 30 s" && craftTime(0) === "0 s", "craftTime");
ok(sortBy([{ v: 2 }, { v: null }, { v: 1 }], (r) => r.v, "desc").map((r) => r.v).join() === "2,1," &&
  sortBy([{ v: "b" }, { v: "" }, { v: "a" }], (r) => r.v).map((r) => r.v).join() === "a,b,", "sortBy: empty values last both ways");
ok(pageOf([1, 2, 3], 2).rows.length === 2 && pageOf([1, 2, 3], 2).more === 1 && pageOf([1], 300).more === 0, "pageOf");

// ---- crafted quality
{
  const two: QualityCurve = [0, [[0, 500, 0.8, 1], [501, 1000, 1, 1.2]]];
  const steps: QualityCurve = [1, [[0, 249, -2, -2], [250, 499, -1, -1], [500, 699, 0, 0], [700, 899, 1, 1], [900, 1000, 2, 2]]];
  const high: QualityCurve = [0, [[500, 1000, 1, 1.2]]];
  ok(curveAt(two, 0) === 0.8 && curveAt(two, 250) === 0.9 && curveAt(two, 500) === 1 && Math.abs(curveAt(two, 750)! - 1.0998) < 1e-3 && curveAt(two, 1000) === 1.2, "curveAt: linear inside each range");
  ok(curveAt(steps, 0) === -2 && curveAt(steps, 499) === -1 && curveAt(steps, 700) === 1 && curveAt(steps, 1000) === 2, "curveAt: stepped additive tiers");
  ok(curveAt(high, 499) === null && curveAt(two, 500.5) === null && curveAt(undefined, 5) === null, "curveAt: null outside every range");
  ok(curveValueText(0, 0.85) === "−15 %" && curveValueText(0, 1.2) === "+20 %" && curveValueText(0, 1) === "±0 %" && curveValueText(1, 2) === "+2" && curveValueText(1, -3) === "−3" && curveValueText(0, null) === "–", "curveValueText");
  ok(curveTiers(two) === "Q0 −20 % → Q500 ±0 % → Q1000 +20 %", `curveTiers joins a continued line (${curveTiers(two)})`);
  ok(curveTiers(steps) === "Q0–249 −2 · Q250–499 −1 · Q500–699 ±0 · Q700–899 +1 · Q900–1000 +2", `curveTiers lists steps (${curveTiers(steps)})`);
  const st = [
    { row: 0, slot: "A", mat: "Iron", prop: "p", name: "P", curve: two }, { row: 1, slot: "B", mat: "Gold", prop: "p", name: "P", curve: two },
    { row: 1, slot: "B", mat: "Gold", prop: "w", name: "W", curve: steps }, { row: 2, slot: "C", mat: "Tin", prop: "w", name: "W", curve: steps },
    { row: 2, slot: "C", mat: "Tin", prop: "h", name: "H", curve: high },
  ];
  const t = craftTotals(st, (row) => [0, 1000, 950][row]);
  ok(t.length === 3 && Math.abs(t[0].value! - 0.96) < 1e-9 && t[0].slots === 2 && t[1].value === 4 && t[1].kind === 1 && Math.abs(t[2].value! - 1.18) < 1e-9, "craftTotals: factors multiply, additive values sum, per-row quality");
  ok(craftTotals(st, () => 100)[2].value === null, "craftTotals: a quality outside the ranges is not stated");
}

// ---- baked files
const mIdx = read("missions-channels.json") as { id: string; file: string; build: string }[];
const bIdx = read("blueprints-channels.json") as { id: string; file: string; build: string }[];
ok(mIdx.some((c) => c.id === "live" && c.file === "missions.json") && bIdx.some((c) => c.id === "live" && c.file === "blueprints.json"), "channel indexes list LIVE");
ok([...mIdx, ...bIdx].every((c) => /^\d+\.\d+\.\d+\.\d+$/.test(c.build)), "every channel carries a build stamp");

for (const mc of mIdx) {
  const bc = bIdx.find((c) => c.id === mc.id);
  if (!bc) { ok(false, `${mc.id}: blueprints channel`); continue; }
  const mj: unknown = read(mc.file), bj: unknown = read(bc.file);
  ok(isMissionsData(mj) && isBlueprintsData(bj), `${mc.id}: guards accept the files`);
  const M = mj as MissionsData, B = bj as BlueprintsData;
  const tag = `${mc.id}`;
  ok(M.channel === mc.id && M.build === mc.build && B.build === bc.build && M.build === B.build, `${tag}: channel + build match the indexes, both files one build (${M.build})`);
  for (const f of [mc.file, bc.file]) {
    const sz = statSync(pub(f)).size;
    ok(sz < 4 * 1024 * 1024, `${f}: ${(sz / 1024).toFixed(0)} KB < 4 MB`);
  }

  // ---- missions.json
  const rows = M.rows;
  ok(new Set(rows.map((r) => r.id)).size === rows.length, `${tag}: ${rows.length} mission ids unique`);
  ok(rows.every((r) => /^[0-9a-f-]{36}$/.test(r.id)), `${tag}: mission ids are lower-case GUIDs`);
  const cl = rows.filter((r) => r.s !== "b"), rel = cl.filter((r) => !r.nr);
  const n = M.counts;
  ok(n.contracts === cl.length && n.legacy === rows.filter((r) => r.s === "l").length && n.broker === rows.filter((r) => r.s === "b").length
    && n.released === rel.length && n.payout === rel.filter(statesPay).length && n.calculated === rel.filter((r) => r.calc).length
    && n.untitled === cl.filter((r) => r.t === undefined).length, `${tag}: counts match the rows ${JSON.stringify(n)}`);
  ok(n.contracts > 2500 && n.released > 2000 && n.legacy > 300 && n.calculated > 1500, `${tag}: counts sane`);
  // timers: every contract states a respawn, broker entries none; a pair is [time >= 0, variation >= 0]
  const pair = (p: unknown) => Array.isArray(p) && p.length === 2 && p.every((x) => typeof x === "number" && x >= 0);
  ok(cl.every((r) => pair(r.rs)) && rows.filter((r) => r.s === "b").every((r) => r.rs === undefined && r.lt === undefined && r.ra === undefined && r.ab === undefined && r.cd === undefined),
    `${tag}: every contract states a respawn timer, broker entries state no timers`);
  ok(cl.every((r) => (r.lt === undefined || pair(r.lt)) && (r.ab === undefined || (pair(r.ab) && ((r.ra ?? 0) & 1) === 1)) && (r.ra === undefined || [1, 2, 3].includes(r.ra))
    && (r.cdv === undefined || (r.cd !== undefined && r.cdv > 0))), `${tag}: lifetime, abandon cooldown (only with re-accept after abandoning) and cooldown variation are well formed`);
  {
    // "Clear the Board" (Eckhart Security, multi locate and eliminate): respawn 5 ± 2, no personal cooldown, no re-accept
    const ctb = rows.find((r) => r.id === "9fb393dd-ff74-43e8-a0f2-ab64b921028d");
    ok(!!ctb && ctb.rs?.join() === "5,2" && ctb.cd === undefined && ctb.ra === undefined && ctb.ab === undefined, `${tag}: Clear the Board respawns in 5 ± 2 with no personal cooldown`);
  }
  // first-seen builds: in version order, the baseline first; a row's fs indexes them
  for (const [name, D] of [["missions", M], ["blueprints", B]] as const) {
    const s = D.seen;
    ok(!!s && s.base === 0 && s.builds.length > 1 && s.builds.every((b) => b.length === 3 && /^\d+\.\d+\.\d+\.\d+$/.test(b[0])) && /^\d+\.\d+$/.test(s.baseV)
      && (D.rows as { fs?: number; pt?: 1 }[]).every((r) => r.fs === undefined || (Number.isInteger(r.fs) && r.fs >= 0 && r.fs < s.builds.length)),
      `${tag}: ${name} first-seen builds (${s?.builds.length}, at or before ${s?.baseV}) cover every row's fs`);
    ok(addedOf(s, { fs: 0 })?.version === null && addedOf(s, { fs: 0 })?.label === `≤ ${s!.baseV}` && addedOf(s, {}) === null && addedOf(undefined, { fs: 1 }) === null
      && addedOf(s, { fs: s!.builds.length - 1, pt: 1 })?.ptuOnly === true, `${tag}: ${name} addedOf: baseline names no version, no fs = none`);
  }
  const bad: string[] = [];
  const chk = (c: boolean, what: string) => { if (!c && bad.length < 5) bad.push(what); };
  for (const r of rows) {
    chk(inRange(r.t, M.titles) && inRange(r.d, M.descs) && inRange(r.g, M.givers) && inRange(r.ty, M.types) && inRange(r.gn, M.gens), `${r.k} text`);
    chk((r.pl ?? []).every((p) => inRange(p, M.places)), `${r.k} pl`);
    chk((r.rep ?? []).every(([f, s]) => inRange(f, M.factions) && inRange(s, M.scopes)), `${r.k} rep`);
    chk((r.rq ?? []).every(([f, s, lo, hi, mode]) => (f === -1 || inRange(f, M.factions)) && inRange(s, M.scopes) && (lo === -1 || inRange(lo, M.standings))
      && (hi === -1 || inRange(hi, M.standings)) && [0, 1, 2, 3].includes(mode)), `${r.k} rq`);
    chk((r.pre ?? []).every(([ts, c]) => ts.length > 0 && ts.every((t) => inRange(t, M.tags)) && c > 0), `${r.k} pre`);
    chk((r.ex ?? []).every((t) => inRange(t, M.tags)) && (r.giv ?? []).every(([t]) => inRange(t, M.tags)), `${r.k} ex/giv`);
    chk((r.bp ?? []).every(([p, ch]) => inRange(p, M.pools) && ch > 0 && ch <= 1), `${r.k} bp`);
    chk((r.it ?? []).every(([it]) => inRange(it, M.items)), `${r.k} it`);
    chk(r.sy === undefined || (r.sy >= 1 && r.sy <= 7), `${r.k} sy`);
    chk(r.s !== "l" || !!r.rw, `${r.k} legacy without payout`);
    chk((r.crep ?? []).every(([f, s]) => inRange(f, M.factions) && inRange(s, M.scopes)), `${r.k} crep`);
    chk([...(r.ch ?? []), ...(r.as ?? [])].every((x) => inRange(x, rows) && x !== rows.indexOf(r)), `${r.k} ch/as`);
    chk(!r.bp || r.s === "c", `${r.k} pools on a non-contract row`);
  }
  ok(!bad.length, `${tag}: every index in every row resolves, sy in 1..7, legacy rows state a payout (${bad.join("; ")})`);
  ok(M.tags.every((g, t) => g.every((i) => inRange(i, rows) && (rows[i].giv ?? []).some(([x]) => x === t))), `${tag}: every tag granter is a row that grants it`);
  ok(rows.every((r, i) => (r.giv ?? []).every(([t]) => M.tags[t].includes(i))), `${tag}: every grant is listed under its tag`);
  ok(M.pools.every((p) => p.w === p.b.reduce((a, b) => a + b[2], 0) && p.b.length > 0), `${tag}: pool w = sum of weights`);
  ok(M.places.every(([nm, sy]) => !!nm && sy >= 1 && sy <= 7), `${tag}: every place has a name and a system`);
  const display: string[] = [...M.titles, ...M.descs, ...M.givers, ...M.types.map((t) => t[1]), ...M.factions.map((f) => f[1]),
    ...M.places.map((p) => p[0]), ...M.items.map((i) => i[1] ?? ""), ...M.standings.map((s) => s[0] ?? ""), ...M.pools.flatMap((p) => p.b.map((b) => b[1]))];
  const raw = display.filter(RAW);
  ok(!raw.length, `${tag}: no raw ~mission( / <EM / @ in ${display.length} mission strings (${raw.slice(0, 2)})`);
  ok(!M.titles.some((t) => LONE.test(t)) && !M.givers.some((t) => LONE.test(t)), `${tag}: no title / giver is a lone [placeholder]`);
  ok(!display.some((s) => /<\s*=.*=\s*>/.test(s)), `${tag}: no "<= PLACEHOLDER =>" text`);
  ok(new Set(M.givers.map((g) => g.toLowerCase())).size === M.givers.length, `${tag}: givers unique case-insensitively`);

  // ---- blueprints.json
  const br = B.rows;
  ok(new Set(br.map((r) => r.id)).size === br.length && br.every((r) => /^[0-9a-f-]{36}$/.test(r.id)), `${tag}: ${br.length} blueprint ids unique GUIDs`);
  ok(br.every((r) => inRange(r.ty, B.types) && inRange(r.mf, B.makers) && r.r.length > 0 && r.r.every(([s, m, q]) => inRange(s, B.slots) && inRange(m, B.mats) && q > 0)),
    `${tag}: every blueprint index resolves, every recipe has slots`);
  ok(br.every((r) => !r.pick || r.pick < r.r.length), `${tag}: pick below the slot count`);
  ok(B.counts.blueprints === br.length && B.counts.pools === B.pools.length && B.counts.missions === B.missions.length, `${tag}: blueprint counts match`);
  const bdisplay = [...br.map((r) => r.n), ...B.types, ...B.makers.map((m) => m[1]), ...B.slots, ...B.mats.map((m) => m[0]), ...B.givers,
    ...B.missions.map((m) => m.t ?? "")];
  ok(!bdisplay.some(RAW) && !B.missions.some((m) => m.t && LONE.test(m.t)), `${tag}: no raw loc keys in ${bdisplay.length} blueprint strings`);

  // ---- joins both ways
  const bpIds = new Set(br.map((r) => r.id));
  ok(M.pools.length === B.pools.length && M.pools.every((p, i) => p.n === B.pools[i].n && p.w === B.pools[i].w), `${tag}: pool tables identical in order (${M.pools.length})`);
  ok(M.pools.every((p, i) => p.b.every((b, j) => bpIds.has(b[0]) && br[B.pools[i].b[j][0]]?.id === b[0] && br[B.pools[i].b[j][0]].n === b[1])),
    `${tag}: every pool blueprint resolves to the same blueprint row and name in both files`);
  const mById = new Map(rows.map((r) => [r.id, r]));
  ok(B.missions.every((m) => { const r = mById.get(m.id); return !!r && r.s === "c" && JSON.stringify(r.bp) === JSON.stringify(m.p) && r.k === m.k; }),
    `${tag}: every blueprints missions[] id is a contract row with the same pools`);
  ok(rows.filter((r) => r.bp?.length).length === B.missions.length, `${tag}: every contract with pools is in blueprints missions[]`);
  const livePools = new Set(B.missions.filter((m) => !m.nr).flatMap((m) => m.p.map((x) => x[0])));
  const awarded = new Set(B.pools.filter((_, i) => livePools.has(i)).flatMap((p) => p.b.map((b) => b[0])));
  const anyPool = new Set(B.pools.flatMap((p) => p.b.map((b) => b[0])));
  ok(B.counts.awarded === awarded.size && (B.counts.awardedUnreleased ?? 0) === anyPool.size - awarded.size,
    `${tag}: awarded = blueprints in released contracts' pools (${awarded.size}), ${anyPool.size - awarded.size} only in unreleased ones`);

  const mx = indexMissions(M), bx = indexBlueprints(B);
  ok(bx.sources.every((s, i) => s.length === 0 === !anyPool.has(i)) && bx.live.every((s, i) => s.length === 0 === !awarded.has(i)),
    `${tag}: a blueprint has sources iff a pool holds it, released sources iff a released contract's pool does`);
  ok(bx.sources.every((s) => s.every((x, j) => j === 0 || Number(s[j - 1].dev) < Number(x.dev) || (s[j - 1].dev === x.dev && awardRank(s[j - 1].award) <= awardRank(x.award)))),
    `${tag}: sources sorted released first, then surest`);
  ok(bx.live.every((s) => s.every((x) => !B.missions[x.mission].nr)) && bx.sources.every((s) => s.every((x) => x.dev === !!B.missions[x.mission].nr)), `${tag}: live sources are released contracts only`);
  // both ways: contracts awarding a blueprint (missions side) = sources of it (blueprints side)
  let joinBad = 0;
  for (const [i, r] of br.entries()) {
    const a = (mx.byBlueprint.get(r.id) ?? []).map((ri) => rows[ri].id).sort().join();
    const b = [...new Set(bx.sources[i].map((s) => B.missions[s.mission].id))].sort().join();
    if (a !== b) joinBad++;
  }
  ok(joinBad === 0, `${tag}: missions-by-blueprint = blueprint sources for every blueprint (${joinBad} differ)`);
  ok(rows.every((r, i) => mx.unlocks[i].every((u) => mx.needs[u].some((g) => g.includes(i)) || (rows[u].ch ?? []).includes(i))) &&
    rows.every((r, i) => [...mx.needs[i].flat(), ...(r.ch ?? [])].every((x) => x === i || mx.unlocks[x].includes(i))), `${tag}: needs (tags + broker chain) / unlocks inverse`);

  // ---- review findings, pinned on known records
  const row = (id: string) => rows.find((r) => r.id === id);
  const elim = row("b5e03349-beb2-40b6-917f-d6c7e5f90ee7"), sync = row("87faffd7-87ff-4cda-ab1e-78efc345ab9a");
  ok(!!elim && (elim.ch ?? []).some((x) => rows[x].k === "PU_EliminateSpecific_Unlawful_Stanton3_Pacheco_intro")
    && mx.unlocks[rows.findIndex((r) => r.k === "PU_EliminateSpecific_Unlawful_Stanton3_Pacheco_intro")].includes(rows.indexOf(elim)),
    `${tag}: broker chain.requires baked (Pacheco eliminate needs its intro, the intro unlocks it)`);
  ok(!!sync && (sync.ch ?? []).length > 0 && sync.g !== undefined && M.givers[sync.g] === "Tecia Pacheco", `${tag}: giver from giverRecord when the giver text is a run-time token (Tecia Pacheco)`);
  const fox = row("50b65c1a-14ad-4e69-bba6-efac087a3735");
  ok(!!fox && !!fox.crep?.length && givesRep(fox) && M.factions[fox.crep[0][0]][0] === "FactionReputation_Lawful_FoxwellEnforcement", `${tag}: calculated reputation baked (crep) and counts for has=rep`);
  const dere = row("47b3fee8-f33a-4877-a830-94b55d865ab1");
  ok(!!dere && (dere.rq ?? []).filter((x) => x[0] === -1).length === 2 && (dere.rq ?? []).every((x) => x[0] !== -1 || /^NPC_/.test(M.scopes[x[1]])), `${tag}: faction-less NPC standing rules kept (faction -1, scope named)`);
  const race = rows.find((r) => r.k === "WildstarRacing_Race1_LorvilleOutskirts_TimeTrial");
  if (race) ok(race.rw === 0 && (race.rwm ?? 0) > 0 && filterMissions(mx, { ...MISSION_FILTER, paid: true, src: "all", dev: true }).includes(rows.indexOf(race)), `${tag}: a stated reward of 0 with a stated maximum counts as a payout`);

  ok(Array.isArray(B.props) && Array.isArray(B.curves) && br.every((r) => (r.q ?? []).every(([row, pi, ci]) => row < r.r.length && inRange(pi, B.props!) && inRange(ci, B.curves!)))
    && B.curves!.every((c) => (c[0] === 0 || c[0] === 1) && c[1].length > 0 && c[1].every((x) => x.length === 4 && x.every(Number.isFinite) && x[0] <= x[1])), `${tag}: crafted quality rows, stats and curves resolve`);
  // ---- a known blueprint's recipe against the source file
  const akura = br.find((r) => r.k === "BP_CRAFT_SHLD_BEHR_S03_5CA_SCItem");
  ok(!!akura && recipeText(B, akura) === "Iron 1.2 SCU · Corundum 1.9 SCU · Glacosite x170" && akura.ct === 780 && akura.kd === "ship-component" && akura.sz === 3,
    `${tag}: 5CA 'Akura' recipe "${akura && recipeText(B, akura)}", ${akura?.ct} s`);
  const src = join(GAMEDATA, mc.id === "live" ? "data" : "data-ptu", "game-blueprints.json");
  if (existsSync(src)) {
    const sdoc = JSON.parse(readFileSync(src, "utf8"));
    ok(sdoc._build === M.build, `${tag}: source game-blueprints is the baked build`);
    const s = (sdoc.blueprints as any[]).find((b) => b.recordName.endsWith(".BP_CRAFT_SHLD_BEHR_S03_5CA_SCItem"));
    const leaves = s.tiers[0].costs[0].options.map((o: any) => o.options[0]);
    const mine = akura!.r.map(([sl, m, q, mq]) => [B.slots[sl], B.mats[m][2], q, mq].join("|")).join();
    const theirs = s.tiers[0].costs[0].options.map((o: any, j: number) => [o.label, leaves[j].resource ?? leaves[j].item, leaves[j].scu ?? leaves[j].quantity, leaves[j].minQuality ?? 0].join("|")).join();
    ok(mine === theirs && s.tiers[0].craftTimeSeconds === akura!.ct && s.id === akura!.id, `${tag}: Akura recipe = source (${theirs})`);
    // every regular recipe matches the source, slot by slot
    const byId = new Map((sdoc.blueprints as any[]).map((b) => [b.id.toLowerCase(), b]));
    let diff = 0;
    for (const r of br) {
      const b = byId.get(r.id);
      if (!b || r.rx) continue;
      const t = b.tiers[0].costs[0].options.map((o: any) => { const l = o.options[0]; return [o.label, l.resource ?? l.item, l.scu ?? l.quantity].join("|"); }).join();
      if (t !== r.r.map(([sl, m, q]) => [B.slots[sl], B.mats[m][2], q].join("|")).join()) diff++;
    }
    ok(diff === 0, `${tag}: every regular recipe = source (${diff} differ)`);
    // crafted quality: every modifier with value ranges on a regular recipe's slot is baked, with the source's ranges
    // (a dump made before the extractor read modifiers states none: then nothing is baked and the page says so)
    let qDiff = 0, qCount = 0, qSource = 0;
    for (const r of br) {
      const b = byId.get(r.id);
      if (!b || r.rx) continue;
      const theirs: string[] = [];
      b.tiers[0].costs[0].options.forEach((o: any, j: number) => {
        for (const m of o.modifiers ?? []) {
          if (!(m.ranges ?? []).length) continue;
          qSource++;
          theirs.push([j, m.property, m.kind, m.ranges.map((x: any) => [x.startQuality, x.endQuality, x.atStart, x.atEnd].join(":")).join("/")].join("|"));
        }
      });
      const mine = (r.q ?? []).map(([row, pi, ci]) => [row, B.props![pi][0], B.curves![ci][0] ? "additive" : "factor", B.curves![ci][1].map((x) => x.join(":")).join("/")].join("|"));
      qCount += mine.length;
      if (mine.join() !== theirs.join()) qDiff++;
    }
    ok(qDiff === 0 && qCount === qSource && (mc.id !== "live" || qCount > 4000), `${tag}: crafted quality modifiers = source (${qCount} baked of ${qSource}, ${qDiff} blueprints differ)`);
    const aq = craftStats(B, akura!);
    ok(!qSource ? aq.length === 0 : aq.length === 3 && aq[0].name === "Integrity" && aq[0].slot === "Shell" && aq[1].name === "Max. Shield Strength" && curveAt(aq[0].curve, 1000) === 1.2
      && Math.abs(craftTotals(aq, () => 1000)[1].value! - 1.21) < 1e-9, `${tag}: Akura crafted stats (Shell integrity +20 %, two shield slots x1.21 at 1000)`);
    // every blueprint whose crafted item states a maker (manufacturerCode, or manufacturer on "blueprint" items) has one
    const tagsDoc = JSON.parse(readFileSync(join(GAMEDATA, mc.id === "live" ? "data" : "data-ptu", "game-item-tags.json"), "utf8"));
    const items = new Map((tagsDoc.items as any[]).filter((x) => x.className).map((x) => [x.className.toLowerCase(), x]));
    const noMaker = br.filter((r) => { const it = items.get((byId.get(r.id)?.produces ?? "").toLowerCase()); return it && (it.manufacturerCode || it.manufacturer) && r.mf === undefined; });
    ok(noMaker.length === 0, `${tag}: every blueprint whose item states a maker has one (${noMaker.length} without: ${noMaker.slice(0, 2).map((r) => r.k)})`);
    const chim = br.find((r) => r.k === "BP_CRAFT_SHLD_BEHR_S02_5MA_SCItem");
    ok(!chim || (chim.mf !== undefined && B.makers[chim.mf][0] === "BEHR" && B.makers[chim.mf][1] !== "BEHR"), `${tag}: 5MA 'Chimalli' maker BEHR with its name (item states "manufacturer" only)`);
  } else console.log(`skip ${tag}: no ${src} for the source check`);

  // ---- mission filters against hand counts
  const all = (f: Partial<typeof MISSION_FILTER>) => filterMissions(mx, { ...MISSION_FILTER, ...f });
  const def = all({});
  ok(def.length === rel.length && def.every((i) => rows[i].s !== "b" && !rows[i].nr), `${tag}: default = released c + l (${def.length})`);
  ok(all({ src: "all", dev: true }).length === rows.length && all({ src: "b", dev: true }).length === n.broker, `${tag}: src all / b`);
  const giver = M.givers[rows[def[0]].g!];
  ok(all({ giver }).length === rel.filter((r) => r.g !== undefined && M.givers[r.g] === giver).length && all({ giver }).length < def.length, `${tag}: giver "${giver}" narrows (${all({ giver }).length})`);
  const pyro = all({ sys: ["Pyro"] });
  ok(pyro.length === rel.filter((r) => (r.sy ?? 0) & 2).length && pyro.length < def.length && pyro.length > 0, `${tag}: system Pyro (${pyro.length})`);
  ok(all({ sys: ["Stanton", "Pyro"] }).length === rel.filter((r) => (r.sy ?? 0) & 3).length, `${tag}: systems any-of`);
  ok(all({ law: "illegal" }).length === rel.filter((r) => r.il === 1).length && all({ law: "lawful" }).length === rel.filter((r) => r.il === 0).length, `${tag}: law`);
  ok(all({ paid: true }).length === n.payout && all({ pay: 50000 }).length === rel.filter((r) => Math.max(r.rw ?? 0, r.rwm ?? 0) >= 50000).length, `${tag}: paid / pay`);
  ok(all({ has: ["bp"] }).length === rel.filter((r) => r.bp?.length).length && all({ has: ["bp", "rep"] }).length === rel.filter((r) => r.bp?.length && givesRep(r)).length, `${tag}: has bp, bp+rep`);
  ok(all({ norep: true }).length === rel.filter((r) => !needsStanding(M, r)).length && all({ norep: true }).length < def.length, `${tag}: no standing needed (${all({ norep: true }).length})`);
  const ty = M.types.find((t) => t[0] === "mercenary")?.[0] ?? M.types[0][0];
  ok(all({ type: ty }).length === rel.filter((r) => r.ty !== undefined && M.types[r.ty][0] === ty).length, `${tag}: type ${ty}`);
  const fac = M.factions.findIndex((f) => f[0] === "FactionReputation_Lawful_FoxwellEnforcement");
  ok(fac >= 0 && all({ faction: "Lawful_FoxwellEnforcement" }).length === rel.filter((r) => [...(r.rep ?? []), ...(r.rq ?? [])].some((x) => x[0] === fac)).length
    && all({ faction: "Lawful_FoxwellEnforcement" }).length > 0, `${tag}: faction Foxwell (${all({ faction: "Lawful_FoxwellEnforcement" }).length})`);
  const akuraRows = all({ bp: akura!.id, dev: true, src: "all" });
  ok(akuraRows.length > 0 && akuraRows.every((i) => poolAwards(M, rows[i]).some((p) => p.awards.some((a) => a.id === akura!.id))), `${tag}: bp filter = rows awarding Akura (${akuraRows.length})`);
  ok(all({ q: "salvagers adagio" }).every((i) => /salvagers/i.test(missionTitle(M, rows[i]).text)) && all({ q: "salvagers adagio" }).length > 0, `${tag}: search`);

  // ---- blueprint filters against hand counts
  const ball = (f: Partial<typeof BLUEPRINT_FILTER>, owned?: Set<string>) => filterBlueprints(bx, { ...BLUEPRINT_FILTER, ...f }, owned);
  ok(ball({}).length === br.length, `${tag}: no blueprint filter = all`);
  ok(ball({ from: "none" }).length === br.length - B.counts.awarded && ball({ from: "mission" }).length === B.counts.awarded, `${tag}: from none = blueprints - awarded (released contracts only)`);
  ok(ball({ kind: ["armor"] }).length === br.filter((r) => r.kd === "armor").length && ball({ kind: ["armor", "fps-weapon"] }).length === br.filter((r) => r.kd === "armor" || r.kd === "fps-weapon").length, `${tag}: kind`);
  const iron = br.filter((r) => r.r.some(([, m]) => B.mats[m][0] === "Iron")).length;
  ok(ball({ mat: "Iron" }).length === iron && iron > 0 && iron < br.length, `${tag}: material Iron (${iron})`);
  ok(ball({ size: [3] }).length === br.filter((r) => r.sz === 3).length && ball({ mfr: "BEHR" }).length === br.filter((r) => r.mf !== undefined && B.makers[r.mf][0] === "BEHR").length, `${tag}: size / maker`);
  ok(ball({ q: "akura" }).some((i) => br[i].id === akura!.id) && ball({ q: "glacosite" }).length >= 1, `${tag}: search name + material`);
  const mi = bx.missionById.get(rows[akuraRows[0]].id)!;
  const want = [...new Set(B.missions[mi].p.flatMap(([p]) => B.pools[p].b.map((b) => b[0])))].sort((a, b) => a - b).join();
  ok(ball({ m: B.missions[mi].id }).join() === want, `${tag}: m filter = pool union of that contract`);
  const gName = B.givers[B.missions[mi].g!];
  ok(ball({ giver: gName }).every((i) => bx.live[i].some((s) => B.missions[s.mission].g === B.missions[mi].g)) && ball({ giver: gName }).includes(bx.byId.get(akura!.id)!), `${tag}: giver ${gName}`);
  const owned = new Set([akura!.id]);
  ok(ball({ own: "owned" }, owned).length === 1 && ball({ own: "missing" }, owned).length === br.length - 1, `${tag}: owned / missing`);

  // cross-links resolve on the other page
  const link = new URL(missionsHref({ m: B.missions[mi].id, channel: mc.id }), "http://x/").searchParams.get("m")!;
  const blink = new URL(blueprintsHref({ bp: akura!.id, channel: mc.id }), "http://x/").searchParams.get("bp")!;
  ok(mx.byId.has(link) && bx.byId.has(blink), `${tag}: cross-link ids resolve on the other page`);
  ok(sortBy(def.map((i) => rows[i]), (r) => r.rw, "desc")[0].rw === Math.max(...rel.map((r) => r.rw ?? 0)), `${tag}: sort by payout desc`);
}

if (fails) { console.error(`${fails} failed`); process.exit(1); }
console.log("all ok");
