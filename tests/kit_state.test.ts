// Kit codec and page state (src/kit/schema.ts, state.ts): round trip, unknown fields kept, unknown ids dropped and
// reported, URL and saved state. Run: node --no-warnings tests/kit_state.test.ts
import { readFileSync } from "node:fs";
import { indexData, SETTINGS, type KitData, type KitRules, type KitV1 } from "../src/kitmodel.ts";
import { cleanKit, decodeKit, emptyKit, encodeKit, isEmptyKit, resolveKit } from "../src/kit/schema.ts";
import { cleanView, parseState, savedKits, SETTINGS_REV, toQuery, toSaved, VIEW, viewDiff, type KitState } from "../src/kit/state.ts";

let fails = 0;
const ok = (c: boolean, m: string) => { if (!c) { console.error("FAIL", m); fails++; } else console.log("ok  ", m); };
const read = <T,>(f: string): T => JSON.parse(readFileSync(new URL(`../public/${f}`, import.meta.url), "utf8"));
const db = indexData(read<KitData>("kit.json"), read<KitRules>("kit-rules.json"));
const P4 = "behr_rifle_ballistic_01";
const core = db.bySlot.core[0].id, helmet = db.bySlot.helmet[0].id;

const kit: KitV1 = {
  v: 1, ch: "live", armor: { helmet, core }, guns: { primary: { id: P4, att: { optics: "", barrel: "arma_barrel_supp_s2" } } },
  belt: { mags: { primary: 4 }, items: { behr_gren_frag_01: 2 } }, extra: 2.5, name: "Bunker", x: { craft: { q: { core: 700 } } },
};
const back = decodeKit(encodeKit(kit));
ok(JSON.stringify(back) === JSON.stringify(kit), "kit round trip through ?k=");
ok(/^[A-Za-z0-9_-]+$/.test(encodeKit(kit)), "encoded kit is URL safe");
const odd = decodeKit(encodeKit({ ...kit, future: { a: 1 }, guns: { primary: { id: P4, skin: "x" } } } as unknown as KitV1)) as unknown as Record<string, unknown>;
ok(JSON.stringify(odd.future) === '{"a":1}' && (odd.guns as { primary: { skin: string } }).primary.skin === "x" && JSON.stringify(odd.x) === JSON.stringify(kit.x), "unknown fields and x.craft survive");
ok(decodeKit("nope") === null && decodeKit(null) === null && cleanKit({ v: 2 }) === null && cleanKit([]) === null, "broken or foreign input gives null");
const dirty = cleanKit({ v: 1, ch: "ptu", armor: { core: "ABC", nose: "x", helmet: 5 }, guns: { primary: { id: "GUN", att: { barrel: "B", grip: "g" } }, tertiary: { id: "z" } }, belt: { mags: { primary: 99.6, sidearm: -2 }, items: { A: 3, b: "x" } }, extra: -5, name: "  x".repeat(40) })!;
ok(dirty.armor?.core === "abc" && Object.keys(dirty.armor!).length === 1 && dirty.guns?.primary?.id === "gun" && JSON.stringify(dirty.guns.primary.att) === '{"barrel":"b"}' && Object.keys(dirty.guns).length === 1, "ids lower-cased, unknown slots left out");
ok(dirty.belt?.mags?.primary === 30 && dirty.belt.mags.sidearm === undefined && dirty.belt.items?.a === 3 && dirty.extra === undefined && dirty.name!.length <= 40, "counts clamped, bad values dropped, name cut to 40");
ok(isEmptyKit(emptyKit("live")) && !isEmptyKit(kit), "empty kit");

// resolve against the channel's data
let r = resolveKit(db, kit);
ok(r.dropped.length === 0 && JSON.stringify(r.kit) === JSON.stringify(kit), "a valid kit resolves unchanged (\"\" keeps the port empty)");
r = resolveKit(db, { v: 1, ch: "live", armor: { core: "no_such_core", helmet: core }, guns: { primary: { id: "no_such_gun" }, secondary: { id: P4, att: { barrel: "arma_barrel_stab_s2_02", optics: "no_such_optic" } } }, belt: { mags: { primary: 3, secondary: 2 }, items: { nope: 1, behr_gren_frag_01: 1 } } });
ok(r.dropped.length === 6 && !r.kit.armor && !r.kit.guns?.primary && r.kit.guns?.secondary?.id === P4 && !r.kit.guns.secondary.att, `unknown ids, a wrong slot and unfit attachments dropped and listed (${r.dropped.length})`);
ok(r.kit.belt?.mags?.secondary === 2 && r.kit.belt.mags.primary === undefined && JSON.stringify(r.kit.belt.items) === '{"behr_gren_frag_01":1}', "magazines of a dropped gun and unknown belt items go");
const side = db.data.guns.find((g) => g.size === 1 && g.sub === "Small")!;
ok(resolveKit(db, { v: 1, ch: "live", guns: { primary: { id: side.id }, sidearm: { id: side.id } } }).kit.guns?.primary === undefined, "a pistol is not a primary");
ok(resolveKit(indexData(db.data, null), kit).dropped.length === 0, "no rules file: attachments are kept unchecked");

// page state and URL
const st: KitState = { ...VIEW, channel: "live", kit };
ok(toQuery({ ...VIEW, channel: "live", kit: emptyKit("live") }) === "", "defaults and an empty kit give an empty query");
const qs = toQuery({ ...st, channel: "ptu", range: 60, zone: "head", settings: { ...SETTINGS, kill: "dead", hitShare: 0.5 } });
ok(qs.includes("channel=ptu") && qs.includes("k=") && qs.includes("s="), `query carries channel, kit and view (${qs.length} chars)`);
const p = parseState(`?${qs}`);
ok(p.channel === "ptu" && p.range === 60 && p.zone === "head" && p.settings.kill === "dead" && p.settings.hitShare === 0.5 && p.settings.layers === SETTINGS.layers && JSON.stringify(p.kit) === JSON.stringify({ ...kit, ch: "ptu" }), "URL round trip");
ok(!toQuery(st).includes("s=") && JSON.stringify(viewDiff(VIEW)) === "{}", "a default view leaves ?s= out");
const two = parseState(`?k=${encodeKit(kit)}&k=${encodeKit(emptyKit("live"))}`);
ok(two.kit.name === "Bunker", "k repeated: the first kit is the page's kit");
const saved = toSaved({ ...st, range: 99 }, [{ name: "A", kit }]);
ok(parseState("", saved).range === 99 && parseState("", saved).kit.name === "Bunker", "a bare URL takes what this browser saved");
ok(parseState(`?k=${encodeKit(emptyKit("live"))}`, saved).range === VIEW.range && parseState(`?k=${encodeKit(emptyKit("live"))}`, { ...saved, channel: "ptu" }).channel === "live", "a kit link ignores the saved view and channel");
ok(parseState("", { ...saved, rev: SETTINGS_REV - 1 }).range === VIEW.range, "a view saved under older defaults is not carried over");
ok(savedKits(saved).length === 1 && savedKits({ kits: [{ name: "", kit }, { name: "x", kit: { v: 9 } }, 5] }).length === 0, "saved kits are cleaned");
const cv = cleanView({ test: "tertiary", mode: -3, range: 9999, zone: "tail", target: "x", settings: { kill: "maybe", hitShare: 7 } });
ok(cv.test === "primary" && cv.mode === 0 && cv.range === 300 && cv.zone === "torso" && cv.target === "kit" && cv.settings.kill === "downed" && cv.settings.hitShare === 1, "bad view values fall back");

if (fails) { console.error(`${fails} failed`); process.exit(1); }
console.log("kit_state: all ok");
