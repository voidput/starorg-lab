// Missions page pure parts (src/missions/state.ts, src/missions/model.ts) on the real baked data: URL state round
// trip and defaults, old links and saves, saved state cleaning, a shared link not mixed with saved filters, row views
// and their search text, filters and chip counts against hand counts, sort with empty values last, variant sets,
// grouping, chains and steps, the ladder, card rows and expanded variant lines.
// Run: node --no-warnings tests/missions_state.test.ts
import { readFileSync } from "node:fs";
import {
  filterMissions, fixVersionState, fold, indexMissions, isMissionsData, MISSION_FILTER, missionsHref, repGain, versionMatches, versionsOf, type MissionsData,
} from "../src/contracts/data.ts";
import {
  blueprintNames, buildModel, cardRows, type MissionView, chainSteps, diffRanges, entryBest, entryPay, entrySpread, facets, rangeText, typeChips, varRange, filterViews, fmtMoney, groupEntries, groupExtra, guildFacets, addedFacets,
  itemGroups, ladderRungs, ladderTracks, longSpan, rewardsOf, timerText, SORT_FIELDS, SORT_OPTIONS, sortViews, toEntries, variantKey, withCurrent, withVariants,
} from "../src/missions/model.ts";
import {
  activeFilters, cleanSaved, clearFilters, clearMore, closesOpen, DEFAULT, GROUP_KEYS, isSharedView, moreCount, parseQuery, parseState, SORT_KEYS,
  toFilter, toggle, toQuery, toSaved, VIEW_KEYS, type MissionsState,
} from "../src/missions/state.ts";
import { flattenGroups } from "../src/ui/listing.ts";

let fails = 0;
const ok = (c: boolean, m: string) => { if (!c) { console.error("FAIL", m); fails++; } else console.log("ok  ", m); };
/** same keys and values, key order ignored */
const same = (a: object, b: object) => JSON.stringify(Object.entries(a).sort()) === JSON.stringify(Object.entries(b).sort());

// ---- state: defaults, round trip, bad input
ok(toQuery(DEFAULT) === "", "defaults give an empty query");
ok(JSON.stringify(parseState("")) === JSON.stringify(DEFAULT), "empty query + nothing saved = defaults");
ok(JSON.stringify(toFilter(DEFAULT)) === JSON.stringify(MISSION_FILTER), "default filter = MISSION_FILTER");
const full: MissionsState = {
  ...DEFAULT, channel: "ptu", q: "salvage nyx", giver: "Adagio Holdings", faction: "Lawful_AdagioHoldings", guild: "mercenary", added: "5.0", type: ["salvage", "delivery"],
  sys: ["Pyro", "Nyx"], law: "lawful", pay: 25000, paid: true, norep: true, maxrep: 5000, has: ["bp", "rep"], src: "all", dev: true,
  bp: "6f72bc54-ddc6-4a08-b68e-0b8506cd43a8", m: "67608eaf-63b0-4d4f-9103-7960eeeb9166", sort: "pay", dir: "desc",
  group: "", view: "ladder", vars: false,
};
const qs = toQuery(full);
ok(JSON.stringify(parseState(qs)) === JSON.stringify(full), `round trip: ${qs}`);
ok(qs.includes("sys=Pyro,Nyx") && qs.includes("has=bp,rep") && qs.includes("type=salvage,delivery"), "lists comma separated, unescaped");
ok(qs.includes("group=none") && qs.includes("view=ladder") && qs.includes("vars=0"), "no grouping, view and variant folding in the URL");
for (const k of SORT_KEYS) for (const dir of ["asc", "desc"] as const) {
  const s = { ...DEFAULT, sort: k, dir };
  if (JSON.stringify(parseState(toQuery(s))) !== JSON.stringify(s)) ok(false, `sort round trip ${k} ${dir}`);
}
ok(true, "sort round trip, every key both ways");
for (const g of GROUP_KEYS) for (const v of VIEW_KEYS) {
  const s = { ...DEFAULT, group: g, view: v };
  if (JSON.stringify(parseState(toQuery(s))) !== JSON.stringify(s)) ok(false, `group / view round trip ${g} ${v}`);
}
ok(true, "group and view round trip, every pair");
ok(SORT_KEYS.every((k) => typeof SORT_FIELDS[k] === "function") && SORT_OPTIONS.every((o) => (SORT_KEYS as readonly string[]).includes(o.value)), "every sort key has a field, every option a key");
const bad = parseQuery("sort=bogus&dir=up&law=maybe&src=x&pay=-5&sys=Hurston,nyx&has=bp,zz&m=<script>&bp=nope&channel=LIVE!!&group=zz&view=grid&type=<b>,salvage");
ok(bad.sort === undefined && bad.dir === undefined && bad.law === undefined && bad.src === undefined && bad.pay === undefined
  && bad.m === undefined && bad.bp === undefined && bad.channel === undefined && bad.group === undefined && bad.view === undefined, "bad values are dropped");
ok(JSON.stringify(bad.sys) === '["Nyx"]' && JSON.stringify(bad.has) === '["bp"]' && JSON.stringify(bad.type) === '["salvage"]', "lists keep only known / well-formed values (system case-insensitive)");
ok(parseQuery("pay=1234.9").pay === 1234 && parseQuery("pay=").pay === undefined, "pay: integer, empty ignored");
ok(parseQuery("m=67608EAF-63B0-4D4F-9103-7960EEEB9166").m === "67608eaf-63b0-4d4f-9103-7960eeeb9166", "ids lower-cased");
ok(parseState("channel=ptu").channel === "ptu" && toQuery({ ...DEFAULT, channel: "live" }) === "", "channel left out for LIVE");

// ---- old links and saves keep working
ok(JSON.stringify(parseState("type=salvage").type) === '["salvage"]', "an old single ?type= link is a one-type pick");
ok(JSON.stringify(cleanSaved({ type: "salvage" }).type) === '["salvage"]' && JSON.stringify(cleanSaved({ type: "" }).type) === "[]", "an old save's single type is read as a list");
ok(parseState("sort=items&dir=desc").sort === "items" && parseState("sort=law").sort === "law", "old sort keys (law, items) still parse");
ok(parseState("giver=Headhunters&has=bp&paid=1&norep=1&src=all&dev=1").has[0] === "bp", "old filter params still parse");

// ---- saved state: URL wins; a shared view does not mix with saved filters
const saved = toSaved({ ...full, channel: "ptu" });
ok(!("m" in saved) && !("bp" in saved), "the link-only parts (open contract, blueprint filter) are not saved");
ok(!("bp" in cleanSaved({ bp: full.bp })), "an old save's bp is not read back");
ok(parseState("", { ...saved, bp: full.bp } as unknown).bp === "", "a bare visit after a blueprint link has no bp filter");
ok(same(cleanSaved(JSON.parse(JSON.stringify(saved))), saved), "saved state survives JSON");
ok(JSON.stringify(cleanSaved({ q: 5, sys: "Nyx", src: "zz", dev: "yes", sort: "pay", view: "x" })) === '{"sort":"pay"}', "broken saved fields dropped");
ok(JSON.stringify(cleanSaved(null)) === "{}" && JSON.stringify(cleanSaved([1])) === "{}", "non-object save = nothing");
const restored = parseState("", saved);
ok(restored.q === full.q && restored.src === "all" && restored.channel === "ptu" && restored.m === "" && restored.view === "ladder" && restored.group === "",
  "no query: the saved view comes back (no open contract)");
const shared = parseState("bp=6f72bc54-ddc6-4a08-b68e-0b8506cd43a8", saved);
ok(shared.bp === full.bp && shared.q === "" && shared.src === "c" && !shared.dev && shared.channel === "ptu" && shared.view === "ladder" && shared.group === DEFAULT.group,
  "a shared link: its own params + defaults; the saved channel and view only");
ok(parseState("bp=6f72bc54-ddc6-4a08-b68e-0b8506cd43a8&view=table", saved).view === "table", "a link's own view wins over the saved one");
ok(parseState("channel=live", saved).q === full.q && parseState("channel=live", saved).channel === "live", "channel-only URL keeps the saved filters");
const opened = parseState(`m=${full.m}`, saved);
ok(opened.m === full.m && opened.q === full.q && opened.src === "all" && !isSharedView(`m=${full.m}&channel=ptu`) && isSharedView("bp=6f72bc54-ddc6-4a08-b68e-0b8506cd43a8"),
  "a link that only opens a contract opens it on top of the saved view; a bp link is a whole view");

// ---- helpers
ok(activeFilters(DEFAULT) === 0 && activeFilters(full) === 15, "activeFilters counts each narrowing filter");
ok(activeFilters({ ...DEFAULT, q: "salvage" }) === 0, "the search alone is not a filter Clear filters clears");
ok(moreCount(DEFAULT) === 0 && moreCount(full) === 9, "moreCount counts the More filters part");
const cl = clearFilters(full);
ok(activeFilters(cl) === 0 && cl.q === full.q && cl.channel === "ptu" && cl.sort === "pay" && cl.m === full.m && cl.view === "ladder" && cl.group === "" && !cl.vars,
  "clearFilters keeps the search, channel, sort, grouping, view, variant folding and the open contract");
{
  const m = full.m, s = (key: string, hidden: boolean, mm = m) => ({ key, m: mm, hidden });
  ok(closesOpen(s("a", false), s("b", true)) && !closesOpen(null, s("a", true)) && !closesOpen(s("a", true), s("b", true))
    && !closesOpen(s("a", false), s("a", true)) && !closesOpen(s("a", false, "x"), s("b", true)) && !closesOpen(s("a", false), s("b", false)),
  "closesOpen: only a filter change that hides a contract the list showed closes it (a hidden link, or clearing filters while the search still hides it, keeps it open)");
}
ok(moreCount({ ...full, ...clearMore() }) === 0 && activeFilters({ ...full, ...clearMore() }) === 6, "clearMore clears only the More filters");
ok(JSON.stringify(toggle(["Nyx"], "Stanton", ["Stanton", "Pyro", "Nyx"])) === '["Stanton","Nyx"]' && JSON.stringify(toggle(["Nyx"], "Nyx", ["Nyx"])) === "[]", "toggle keeps the given order");
ok(fmtMoney(1234567) === "1,234,567 aUEC" && fmtMoney(8000, "MER") === "8,000 MER", "money: thousands separators, currency");
ok(missionsHref({ bp: full.bp, channel: "live" }) === `./missions.html?bp=${full.bp}`, "incoming blueprint link parses into the bp filter");
ok(parseState(missionsHref({ bp: full.bp, channel: "ptu" }).split("?")[1]).bp === full.bp, "missionsHref -> parseState: bp");
ok(parseState(missionsHref({ m: full.m }).split("?")[1]).m === full.m, "missionsHref -> parseState: m");

// ---- game versions in the state: filter mode + build, Compare's two builds
{
  const v = { ...DEFAULT, ver: "changed" as const, vb: "5.0.203.55743", vfrom: "4.10.196.36804", vto: "5.0.205.33738", view: "compare" as const };
  const q = toQuery(v);
  ok(q === "view=compare&ver=changed&vb=5.0.203.55743&vfrom=4.10.196.36804&vto=5.0.205.33738" && JSON.stringify(parseState(q)) === JSON.stringify(v), `version state round trip: ${q}`);
  ok(!("ver" in parseQuery("ver=added&vb=5.0.203.55743")) && !("ver" in parseQuery("ver=since")), "added / since modes are gone (Added in is its own filter: added=5.0)");
  ok(toQuery({ ...DEFAULT, ver: "new", vb: "5.0.203.55743" }) === "ver=new", "ver=new carries no build (defaults left out)");
  ok(VIEW_KEYS.includes("compare") && toQuery({ ...DEFAULT, view: "compare" }) === "view=compare", "compare is a view");
  const bad = parseQuery("ver=bogus&vb=5.0;drop&vfrom=latest&vto=<x>");
  ok(!("ver" in bad) && !("vb" in bad) && !("vfrom" in bad) && !("vto" in bad), `bad version params dropped (${JSON.stringify(bad)})`);
  ok(JSON.stringify(cleanSaved({ ver: "changed", vb: "5.0.203.55743", vfrom: "x", vto: "" })) === `{"ver":"changed","vb":"5.0.203.55743","vto":""}`, "saved version state cleaned field by field");
  ok(isSharedView("ver=new") && isSharedView("vfrom=4.10.196.36804"), "a version link is a shared view");
  ok(activeFilters({ ...DEFAULT, ver: "new" }) === 1 && moreCount({ ...DEFAULT, ver: "new" }) === 0 && moreCount({ ...DEFAULT, ver: "changed", vb: "4.10.196.36804" }) === 1,
    "New in this build is a chip; the other modes count under More filters");
  const cf = clearFilters({ ...v, ver: "changed" });
  ok(cf.ver === "" && cf.vb === "" && cf.vfrom === v.vfrom && cf.vto === v.vto && cf.view === "compare", "Clear filters clears the version filter, keeps Compare's builds");
  ok(clearMore({ ver: "new" }).ver === undefined && clearMore({ ver: "changed" }).ver === "" && clearMore({ ver: "changed" }).added === "", "clearMore keeps the New chip, clears the Game version field and Added in");
}

// ---- model on the baked data, both channels
for (const file of ["missions.json", "missions-ptu.json"]) {
  const j: unknown = JSON.parse(readFileSync(new URL(`../public/${file}`, import.meta.url), "utf8"));
  if (!isMissionsData(j)) { ok(false, `${file}: missions data`); continue; }
  const d: MissionsData = j;
  const ix = indexMissions(d);
  const t0 = performance.now();
  const { views, chains } = buildModel(ix);
  const tBuild = performance.now() - t0;
  ok(views.length === d.rows.length && views.every((v, i) => v.i === i && v.id === d.rows[i].id), `${file}: one view per row (${views.length}, built in ${tBuild.toFixed(0)} ms)`);
  ok(views.every((v) => v.title && !v.title.includes("~mission(") && !v.title.startsWith("@")), `${file}: every view has a readable title`);
  ok(views.filter((v) => v.untitled).length === d.rows.filter((r) => r.t === undefined).length, `${file}: untitled = rows with no title index`);
  ok(views.every((v, i) => v.rep === repGain(d.rows[i]) && v.bps === ix.bpIds[i].length), `${file}: rep and blueprint counts`);
  {
    // an untitled row shows its record name as words (not the raw record), keeps the raw record for the detail and search
    const un = views.filter((v) => v.untitled);
    ok(un.length > 0 && un.every((v) => (v.title !== v.record || /^[A-Z][a-z]+$/.test(v.record)) && !v.title.includes("_") && v.record === d.rows[v.i].k && v.hay.includes(fold(v.record)) && v.hay.includes(fold(v.title))),
      `${file}: untitled rows: readable derived title, raw record kept and searchable`);
    const bz = un.find((v) => v.record === "BitZeros_BlackBoxRecovery_Nyx_Easy");
    if (bz) ok(bz.title === "Black Box Recovery · Nyx · Easy", `${file}: derived title example (${bz.title})`);
    // ladder labels: the scope in words, no part repeating the faction
    const tl = views.map((v) => v.trackLabel).filter((x): x is string => !!x);
    ok(tl.every((x) => !/_/.test(x)), `${file}: ladder track labels hold no raw scope names (${[...new Set(tl)].slice(0, 3).join(" | ")})`);
    const bh = tl.find((x) => x.startsWith("Bounty Hunters Guild ·"));
    if (bh) ok(bh === "Bounty Hunters Guild · Bounty Hunter", `${file}: BHG track label (${bh})`);
  }
  ok(views.every((v) => v.hay.startsWith(" ") && v.hay.includes(fold(v.title)) && (!v.giver || v.hay.includes(fold(v.giver)))), `${file}: search text holds title and giver, folded`);
  const withBp = views.find((v) => v.bps > 0)!;
  const bpName = d.pools[d.rows[withBp.i].bp![0][0]].b[0][1];
  ok(withBp.hay.includes(fold(bpName)), `${file}: search text holds the blueprints it awards (${bpName})`);

  // default view: released c + l rows only, same as the data layer's filter
  const F = (p: Partial<MissionsState>) => filterViews(ix, views, { ...DEFAULT, ...p });
  const def = F({});
  // reputation per faction: the guild's part and the company's part add up to the sum; a guild filter and its facet agree
  ok(views.every((v) => (v.guildRep ?? 0) + (v.ownRep ?? 0) === v.rep && v.repParts.reduce((x, p) => x + p.amount, 0) === v.rep
    && (v.guild === null) === (v.guildRep === null) && v.repDiffers === (v.guildRep !== null && v.ownRep !== null && v.guildRep !== v.ownRep)), `${file}: guild + company reputation = the sum, row by row`);
  // added in: every contract is in the first-seen index, broker entries are not; 396 came with 5.0
  const af = addedFacets(views, { src: "all", dev: true });
  ok(!!d.seen && views.every((v) => (v.added !== null) === (v.s !== "b")) && af.length === 1 && af[0].value === "5.0" && af[0].n === 396
    && F({ added: "5.0", dev: true }).rows.every((v) => v.added?.version === "5.0") && views.filter((v) => v.added && !v.added.version).every((v) => v.added!.label === "≤ 4.10"),
    `${file}: added in (${af.map((x) => `${x.value} ${x.n}`).join(", ")}): contracts only, baseline reads "≤ 4.10"`);
  ok(sortViews(def.rows, "added", "desc")[0].added?.version === "5.0", `${file}: added desc: newest first`);
  const gf = guildFacets(views, { src: "c", dev: false });
  ok(gf.length >= 4 && ["industrial", "mercenary", "transport", "science"].every((g) => gf.some((x) => x.value === g))
    && gf.every((x) => x.n > 0 && F({ guild: x.value }).rows.length === x.n && F({ guild: x.value }).rows.every((v) => v.guildKey === x.value)), `${file}: guild facets (${gf.map((x) => `${x.label} ${x.n}`).join(", ")}) = what the guild filter lists`);
  {
    const ctb = views.find((v) => v.id === "9fb393dd-ff74-43e8-a0f2-ab64b921028d");
    ok(!!ctb && ctb.guild === "Mercenary" && ctb.guildRep === 150 && ctb.ownRep === 175 && ctb.repDiffers && ctb.repParts[0].guild && ctb.repParts.length === 2, `${file}: Clear the Board pays the Mercenary guild 150 and Eckhart Security 175`);
    const byGuild = sortViews(def.rows, "guildrep", "desc");
    ok(byGuild[0].guildRep !== null && byGuild[byGuild.length - 1].guildRep === null, `${file}: guild reputation desc: guild contracts first`);
  }
  const hand = d.rows.filter((r) => r.s !== "b" && !r.nr).length;
  ok(def.rows.length === hand && hand === d.counts.released, `${file}: default view = released contracts (${hand})`);
  // game versions: the filter narrows as a hand count says; a build the table lacks is dropped from the state
  const vs = versionsOf(d);
  ok(!!vs, `${file}: has a build table`);
  if (vs) {
    const b203 = vs.builds.indexOf("5.0.203.55743");
    const handCh = d.rows.filter((r) => r.s !== "b" && !r.nr && (r.vc ?? []).some((x) => x[0] === b203)).length;
    ok(F({ ver: "changed", vb: "5.0.203.55743" }).rows.length === handCh, `${file}: changed in 5.0.203.55743 = ${handCh} released contracts`);
    const handNew = views.filter((x) => !x.unreleased && x.s !== "b" && x.ver === "new").length;
    ok(b203 > 0 && F({ ver: "new" }).rows.length === handNew && (def.counts.ver.get("new") ?? 0) === handNew, `${file}: New in this build chip count = rows (${handNew})`);
    const vfile = { seen: d.seen, build: d.build, v: vs };
    ok(views.every((x) => (x.ver === "new") === versionMatches(vfile, d.rows[x.i], { ver: "new", vb: "" }))
      && views.every((x) => (x.ver === "new") === (x.added !== null && x.added.version !== null && x.added.build === d.build)), `${file}: the row tag, the New filter and the Added in index agree`);
    ok(F({ ver: "changed", vb: "1.2.3.4" }).rows.length === 0 && JSON.stringify(fixVersionState({ ver: "changed", vb: "1.2.3.4", vfrom: "", vto: "" }, vs, true)) === `{"vb":"","ver":""}`,
      `${file}: a build the file lacks matches nothing and is dropped from the state`);
  }
  const t1 = performance.now();
  for (const q of ["s", "sa", "sal", "salv", "salvage", "salvage pyro"]) F({ q });
  const tType = (performance.now() - t1) / 6;
  ok(tType < 40, `${file}: a search keystroke filters in ${tType.toFixed(1)} ms`);

  // filters against hand counts and the data layer
  const cnt = (p: Partial<MissionsState>) => F(p).rows.length;
  const g = d.givers[d.rows.find((r) => r.s === "c" && !r.nr && r.g !== undefined)!.g!];
  ok(cnt({ giver: g }) === filterMissions(ix, toFilter({ ...DEFAULT, giver: g })).length, `${file}: giver ${g} = data layer`);
  ok(cnt({ sys: ["Nyx"], src: "all", dev: true }) === d.rows.filter((r) => ((r.sy ?? 0) & 4) !== 0).length, `${file}: system Nyx, all rows`);
  ok(cnt({ paid: true, src: "all", dev: true }) === d.rows.filter((r) => Math.max(r.rw ?? 0, r.rwm ?? 0) > 0).length, `${file}: states a payout (reward or its maximum above 0)`);
  ok(cnt({ has: ["bp"], src: "all", dev: true }) === d.rows.filter((r) => r.bp?.length).length, `${file}: has blueprints`);
  ok(cnt({ src: "b", dev: true }) === d.counts.broker, `${file}: broker entries = counts.broker`);
  for (const p of [{ law: "illegal" as const }, { norep: true }, { pay: 20000 }, { q: "salvage" }, { has: ["item" as const, "rep" as const] }]) {
    ok(cnt(p) === filterMissions(ix, toFilter({ ...DEFAULT, ...p })).length, `${file}: ${JSON.stringify(p)} = data layer`);
  }
  const types = d.types.map((t) => t[0]);
  const two = types.slice(0, 2);
  ok(cnt({ type: two }) === two.reduce((a, t) => a + cnt({ type: [t] }), 0), `${file}: types are any of (${two.join(", ")})`);
  const mr = 2000;
  ok(F({ maxrep: mr }).rows.every((v) => v.minRep === null || v.minRep <= mr) && cnt({ maxrep: mr }) < hand, `${file}: most reputation needed ${mr}`);
  ok(cnt({ q: bpName }) >= 1 && F({ q: bpName }).rows.some((v) => v.id === withBp.id || v.bps > 0), `${file}: searching a blueprint name finds contracts that award it`);

  // chip counts: what each chip gives
  const base = { sys: ["Stanton" as const], law: "lawful" as const };
  const fb = F(base);
  const someType = [...fb.counts.type].find(([, n]) => n > 0)!;
  ok(fb.counts.type.get(someType[0]) === cnt({ ...base, type: [someType[0]] }), `${file}: type chip count = picking it (${someType[0]})`);
  ok(fb.counts.sys.get("Pyro") === cnt({ ...base, sys: ["Pyro"] }), `${file}: system chip count = what that system alone gives`);
  ok(fb.counts.law.get("illegal") === cnt({ ...base, law: "illegal" }), `${file}: law chip count = picking it`);
  ok(fb.counts.rew.get("bp") === cnt({ ...base, has: ["bp"] }) && fb.counts.rew.get("pay") === cnt({ ...base, paid: true }), `${file}: reward chip count = adding it`);
  ok(def.rows.every((v) => rewardsOf(v).includes("bp") === v.bps > 0), `${file}: rewardsOf`);

  // sort: every field, empty values last both ways
  for (const k of SORT_KEYS) {
    for (const dir of ["asc", "desc"] as const) {
      const s = sortViews(views, k, dir);
      const vals = s.map(SORT_FIELDS[k]);
      const firstEmpty = vals.findIndex((x) => x == null || x === "");
      const emptyLast = firstEmpty < 0 || vals.slice(firstEmpty).every((x) => x == null || x === "");
      const filled = vals.filter((x) => x != null && x !== "");
      const cmp = (a: string | number, b: string | number) => (typeof a === "number" && typeof b === "number" ? a - b : String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: "base" }));
      const ordered = filled.every((x, i) => i === 0 || (dir === "asc" ? cmp(filled[i - 1]!, x!) <= 0 : cmp(filled[i - 1]!, x!) >= 0));
      if (!(s.length === views.length && emptyLast && ordered)) ok(false, `${file}: sort ${k} ${dir}`);
    }
  }
  ok(true, `${file}: every field sorts, empty values last both ways`);
  const byPay = sortViews(views, "pay", "desc");
  ok(byPay[0].payTop !== null && byPay[byPay.length - 1].payTop === null, `${file}: payout desc: stated first, none last`);

  // variant sets
  const sorted = sortViews(def.rows, "giver", "asc");
  const ents = toEntries(sorted, true);
  const plain = toEntries(sorted, false);
  ok(plain.length === sorted.length && ents.length < sorted.length, `${file}: folding variants: ${sorted.length} contracts -> ${ents.length} entries`);
  ok(ents.reduce((a, e) => a + e.vars.length, 0) === sorted.length, `${file}: every contract in exactly one entry`);
  ok(ents.every((e) => e.vars.every((v) => variantKey(v) === e.vk)) && ents.every((e) => e.vars[0] === e.v), `${file}: a set shares title, giver and type; its first is shown`);
  ok(new Set(ents.map((e) => e.key)).size === ents.length, `${file}: entry keys unique`);
  ok(ents.filter((e) => e.v.untitled).every((e) => e.vars.length === 1), `${file}: untitled rows never fold`);
  const big = ents.reduce((a, e) => (e.vars.length > a.vars.length ? e : a));
  const pr = entryPay(big);
  ok(big.vars.length > 1 && (pr === null || pr[0] <= pr[1]) && (entryBest(big) === null || typeof entryBest(big) === "string"), `${file}: largest set ${big.vars.length} (${big.v.title})`);
  // a folded set never differs in a field a row, card or the detail shows as one value
  const one = (v: MissionView) => JSON.stringify([v.standing, v.minRep, v.track, v.rep, v.crep, v.bps, v.items, [...ix.bpIds[v.i]].sort(), d.rows[v.i].pre ?? null, v.chain, v.step]);
  const mixed = ents.filter((e) => new Set(e.vars.map(one)).size > 1);
  ok(mixed.length === 0, `${file}: no folded set mixes standing, reputation, blueprints, items, prerequisites or chain step (${mixed.length}${mixed[0] ? `: ${mixed[0].v.title}` : ""})`);
  const order = ents.map((e) => sorted.indexOf(e.v));
  ok(order.every((x, i) => i === 0 || x > order[i - 1]), `${file}: entries keep the sort (a set sits where its first contract sorts)`);

  // grouping
  for (const mode of GROUP_KEYS) {
    const es = toEntries(sorted, true, groupExtra(mode, chains));
    const gs = groupEntries(es, mode, chains);
    if (!mode) { ok(gs === null, `${file}: no grouping = null`); continue; }
    const n = gs!.reduce((a, x) => a + x.count, 0);
    const c = gs!.reduce((a, x) => a + x.stat.contracts, 0);
    ok(n === es.length && c === sorted.length && gs!.every((x) => x.count === x.rows.length), `${file}: group by ${mode}: ${gs!.length} groups hold every entry and contract`);
    ok(gs!.findIndex((x) => x.id === "_") === -1 || gs![gs!.length - 1].id === "_", `${file}: group by ${mode}: the other group is last`);
  }
  const bySys = groupEntries(toEntries(sorted, true, groupExtra("sys")), "sys")!;
  ok(bySys[0].label === "Stanton" && bySys.every((x) => x.id === "_" || x.rows.every((e) => e.vars.every((v) => String(v.sysMask) === x.id))), `${file}: system groups: single systems first, a set never spans two`);
  const bySt = groupEntries(toEntries(sorted, true, groupExtra("standing")), "standing")!.filter((x) => x.id !== "_");
  ok(bySt.every((x, i) => i === 0 || (bySt[i - 1].stat.rep ?? 0) <= (x.stat.rep ?? 0)), `${file}: standing groups: lowest reputation first`);
  const items = flattenGroups(groupEntries(ents, "giver"), ents, new Set(), (e) => e.key);
  ok(items.length === ents.length + groupEntries(ents, "giver")!.length, `${file}: flattened groups: heads + entries`);

  // chains and steps
  ok(chains.list.length > 0 && chains.list.every((c) => c.rows.length > 1 && c.label), `${file}: ${chains.list.length} chains, each named`);
  const firstStep = views.filter((v) => v.chain >= 0 && v.step === 0).length;
  ok(firstStep > 0 && views.every((v) => v.chain >= 0 || v.step === 0), `${file}: chains have first steps; rows outside a chain are step 0`);
  const needer = views.find((v) => v.chain >= 0 && (ix.needs[v.i]?.flat().length ?? 0) > 0 && v.step > 0);
  ok(!!needer && (ix.needs[needer.i] ?? []).flat().some((g) => views[g].step < needer.step), `${file}: a contract's step is after one of its prerequisites`);
  const topChain = chains.list.reduce((a, c) => (c.rows.length > a.rows.length ? c : a));
  const chainEnts = toEntries(sortViews(topChain.rows.map((i) => views[i]), "giver", "asc"), true);
  const cs = chainSteps(chainEnts, chains);
  ok(cs.length === 1 && cs[0].steps.length > 1 && cs[0].contracts === topChain.rows.length && cs[0].steps[0].n === 1, `${file}: biggest chain "${topChain.label}": ${cs[0]?.steps.length} steps`);

  // ladder
  const giver = d.givers[d.rows.find((r) => r.s === "c" && !r.nr && r.rq?.length && r.g !== undefined)!.g!];
  const gRows = sortViews(F({ giver }).rows, "title", "asc");
  const rungs = ladderRungs(toEntries(gRows, true));
  ok(rungs.length > 0 && rungs.reduce((a, r) => a + r.contracts, 0) === gRows.length, `${file}: ladder for ${giver}: ${rungs.length} rungs hold every contract`);
  const named = rungs.filter((r) => r.name !== null);
  ok(named.every((r, i) => i === 0 || (named[i - 1].rep ?? 0) <= (r.rep ?? 0)) && rungs.findIndex((r) => r.name === null) <= 0, `${file}: ladder: no-standing rung first, then by reputation`);

  // with the defaults (fold on, grouped by giver) each rung holds exactly the contracts that need its standing
  for (const gv of [...new Set(def.rows.filter((v) => v.standing && v.giver).map((v) => v.giver!))]) {
    const gr = sortViews(F({ giver: gv }).rows, "giver", "asc");
    const lts = ladderTracks(toEntries(gr, true, groupExtra("giver", chains)));
    const tally = new Map<string, number>();
    for (const v of gr) if (v.standing && v.track) { const k = `${v.track}#${v.minRep ?? ""}|${v.standing}`; tally.set(k, (tally.get(k) ?? 0) + 1); }
    const got = new Map<string, number>();
    for (const t of lts.tracks) for (const r of t.rungs) got.set(`${t.id}#${r.id}`, r.contracts);
    const rungRep = lts.tracks.every((t) => t.rungs.every((r) => r.entries.every((e) => e.vars.every((v) => v.minRep === r.rep && v.standing === r.name))));
    if (!(same(Object.fromEntries([...tally].sort()), Object.fromEntries([...got].sort())) && rungRep)) { ok(false, `${file}: ladder for ${gv}: rung counts = per-contract tally, rung reputation = its standing's`); break; }
  }
  ok(true, `${file}: ladder for every giver: rung counts = per-contract tally, rung reputation = its standing's`);

  const lt = ladderTracks(toEntries(gRows, true));
  ok(lt.open.reduce((a, e) => a + e.vars.length, 0) + lt.tracks.reduce((a, t) => a + t.contracts, 0) === gRows.length
    && lt.tracks.every((t) => t.rungs.every((r) => r.name !== null) && t.rungs.every((r) => r.entries.every((e) => e.v.track === t.id))), `${file}: ladder tracks: one per standing scale, every contract once`);

  // card rows and expanded variant lines
  const cr = cardRows(items, 3);
  ok(cr.filter((x) => x.kind === "cards").every((x) => x.kind === "cards" && x.entries.length >= 1 && x.entries.length <= 3)
    && cr.filter((x) => x.kind === "cards").reduce((a, x) => a + (x.kind === "cards" ? x.entries.length : 0), 0) === ents.length, `${file}: card rows of 3 hold every entry`);
  ok(new Set(cr.map((x) => x.key)).size === cr.length, `${file}: card row keys unique`);
  const flat = flattenGroups(null, ents, new Set(), (e) => e.key);
  const wv = withVariants(flat, new Set([big.key]));
  ok(wv.length === flat.length + big.vars.length && new Set(wv.map((x) => x.key)).size === wv.length, `${file}: an expanded set lists its ${big.vars.length} variants under it`);

  // facets: only values present, counts add up to the rows that carry one
  const f = facets(d);
  const fd = facets(d, { src: DEFAULT.src, dev: DEFAULT.dev });
  ok(fd.givers.every((x) => x.n > 0 && cnt({ giver: x.value }) === x.n) && fd.factions.every((x) => cnt({ faction: x.value }) === x.n), `${file}: default-view facet counts = what picking the option shows`);
  ok(withCurrent(fd.givers, "Nobody")[0].value === "Nobody" && withCurrent(fd.givers, "Nobody")[0].label.includes("not in this view") && withCurrent(fd.givers, "") === fd.givers,
    `${file}: an unknown filter value from a link is offered and marked`);
  ok(f.givers.reduce((a, x) => a + x.n, 0) === d.rows.filter((r) => r.g !== undefined).length, `${file}: giver facet counts`);
  ok(f.factions.every((x) => x.value && !x.value.startsWith("FactionReputation_")), `${file}: faction facet values are URL slugs`);

  // blueprint filter from a pool's blueprint, and its name
  const names = blueprintNames(d);
  const [bid, bname] = [...names][0];
  ok(!!bname && cnt({ bp: bid, src: "all", dev: true }) === (ix.byBlueprint.get(bid)?.length ?? 0), `${file}: bp filter = rows whose pools hold ${bname}`);

  // items split
  const withChoice = d.rows.find((r) => r.it?.some((x) => x[2] >= 0));
  if (withChoice) {
    const gs = itemGroups(withChoice);
    ok(gs.always.length + gs.groups.reduce((a, x) => a + x.entries.length, 0) === withChoice.it!.length, `${file}: item groups keep every entry`);
  }
}

// ---- type chips: non-empty first, then empty (dimmed), the short row spends no slot on an empty chip
{
  const o = (value: string, n: number) => ({ value, label: value, n });
  const opts = [o("e", 0), o("a", 3), o("b", 9), o("z", 0), o("c", 3), o("y", 0)];
  const t = typeChips(opts, [], 6, false);
  ok(t.order.map((x) => x.value).join() === "b,a,c,e,y,z", "type chips: most first, ties by name, empty ones after by name");
  ok(t.shown.map((x) => x.value).join() === "b,a,c" && t.hidden === 3, "type chips: the short row shows no empty chip");
  ok(typeChips(opts, ["z"], 2, false).shown.map((x) => x.value).join() === "b,a,z", "type chips: a picked chip is shown even when empty");
  ok(typeChips(opts, [], 6, true).shown.length === 6, "type chips: all of them when expanded");
}

// ---- spread over a set's variants (est. time, difficulty)
{
  const mk = (ttc: number | null, df: number[] | null) => ({ ttc, df } as unknown as MissionView);
  const vs = [mk(25, [2, 3, 1, 2]), mk(10, [4, 3, 1, 0]), mk(null, null)];
  const r = varRange(vs, (v) => v.ttc);
  ok(!!r && r.lo === 10 && r.hi === 25 && r.n === 2 && rangeText(r) === "10–25" && rangeText({ lo: 5, hi: 5 }) === "5", "varRange / rangeText: low–high over the variants that state it");
  ok(varRange([mk(null, null)], (v) => v.ttc) === null, "varRange: none stated");
  const dr = diffRanges(vs)!;
  ok(dr[0]!.lo === 2 && dr[0]!.hi === 4 && dr[1]!.lo === 3 && dr[1]!.hi === 3 && dr[3]!.lo === 2 && dr[3]!.n === 1, "diffRanges: per digit, zeros not counted");
  const e = (vars: MissionView[]) => ({ key: "k", v: vars[0], vars, vk: "x" });
  ok(entrySpread(e([mk(10, [1, 1, 1, 1]), mk(10, [1, 1, 1, 1])])) === null && entrySpread(e([mk(10, null)])) === null, "entrySpread: none when the variants agree or a plain row");
  const sp = entrySpread(e(vs));
  ok(!!sp && sp.ttc?.lo === 10 && sp.diff, "entrySpread: time range and differing difficulty");
}

// ---- timers
ok(timerText([5, 2]) === "5 ± 2" && timerText([240, 0]) === "240" && timerText([0, 0]) === "0" && timerText([2880, 1]) === "2,880 ± 1", "timerText: time ± variation, no ± when the variation is 0");
ok(longSpan(45) === null && longSpan(120) === "2 h" && longSpan(440) === "7.3 h" && longSpan(2880) === "2 d" && longSpan(10080) === "7 d", "longSpan: hours from 120, whole days as days");

// ---- ace pilots: a file baked with spawn data (two contracts given spawn groups by hand)
{
  const d0 = JSON.parse(readFileSync(new URL("../public/missions.json", import.meta.url), "utf8")) as MissionsData;
  const live = d0.rows.map((r, i) => [r, i] as const).filter(([r]) => r.s !== "b" && !r.nr);
  const [ai, ni] = [live[0][1], live[1][1]];
  const d: MissionsData = { ...d0, spawns: { contracts: 2, ace: 1 }, rows: d0.rows.map((r, i) =>
    i === ai ? { ...r, sw: [["Hostile", 1, 50, 0], ["Hostile", 2, 85, 1]] } : i === ni ? { ...r, sw: [["Target", 0, -1, 1], ["Hostile", 1, 40, 0]] } : r) };
  const ix = indexMissions(d);
  const { views } = buildModel(ix);
  ok(views[ai].ace && !views[ni].ace, "ace: a hostile group with an ace marks the contract; an ace in a non-hostile group does not");
  const F = (p: Partial<MissionsState>) => filterViews(ix, views, { ...DEFAULT, ...p });
  ok(F({ ace: true }).rows.map((v) => v.i).join() === String(ai) && F({}).counts.ace === 1, "ace filter lists the one ace contract; its chip counts 1");
  ok(F({ ace: true }).counts.law.get(views[ai].law === 1 ? "illegal" : "lawful") === 1, "with the ace chip on, other chip counts follow it");
  ok(variantKey(views[ai]) !== variantKey({ ...views[ai], vsig: viewsNoAce(views[ai]) }), "ace is part of what must match to fold variants");
  ok(toQuery({ ...DEFAULT, ace: true }) === "ace=1" && parseState("ace=1").ace && cleanSaved({ ace: true }).ace === true && cleanSaved({ ace: "1" }).ace === undefined,
    "ace: URL ace=1 round trip; a save keeps only a boolean");
  ok(activeFilters({ ...DEFAULT, ace: true }) === 1 && !clearFilters({ ...DEFAULT, ace: true }).ace, "ace counts as a filter and Clear filters clears it");
  const plain = buildModel(indexMissions(d0)).views;
  ok(d0.spawns || plain.every((v) => !v.ace), "a file without spawn data marks no contract ace");
}
function viewsNoAce(v: MissionView): string { const a = JSON.parse(v.vsig) as unknown[]; a[a.length - 1] = !a[a.length - 1]; return JSON.stringify(a); }

if (fails) { console.error(`${fails} failed`); process.exit(1); }
console.log("all ok");
