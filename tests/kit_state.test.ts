// FPS kit object, link codec and page state. Run: node --no-warnings tests/kit_state.test.ts
import { asKit, decodeKit, encodeKit, readKits, resolveKit, withArmor, withGun, type KitLookup, type KitV1 } from "../src/kit/schema.ts";
import { cleanSaved, cleanSettings, initialState, keptOnReset, saveKit, SETTINGS_DEFAULT, SETTINGS_REV, shareSettings, type St } from "../src/kit/state.ts";
import { pageQuery } from "../src/kit/persist.ts";
import { b64u, readShare } from "../src/shared/share.ts";
const ok = (c: boolean, m: string) => { if (!c) { console.error("FAIL", m); process.exitCode = 1; } else console.log("ok  ", m); };
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

// shared codec (moved from src/ttk/persist.ts): UTF-8 safe, url safe, broken input -> null
{
  const o = { a: "ü «ö» ✓", n: 1 };
  const enc = b64u(JSON.stringify(o));
  ok(/^[A-Za-z0-9_-]+$/.test(enc) && same(readShare(enc), o), "b64u / readShare round trip (UTF-8, no + / =)");
  ok(readShare("%%%") === null && readShare(null) === null && readShare(b64u("[1]")) !== null && readShare(b64u("3")) === null, "readShare: broken / non-object -> null");
}

const kit: KitV1 = {
  v: 1, ch: "live", name: "Bunker heavy",
  armor: { helmet: "cds_armor_heavy_helmet_01_01_01", core: "cds_armor_heavy_core_01_01_01" },
  guns: { primary: { id: "behr_rifle_ballistic_01", att: { optics: "x" } } }, extra: 4,
  x: { craft: { q: { core: 800 }, all: 500 } },
};
// round trip, unknown fields kept
{
  const withUnknown = { ...kit, future: { a: 1 }, armor: { ...kit.armor, gloves: "g1" } } as unknown as KitV1;
  const back = decodeKit(encodeKit(withUnknown)) as unknown as Record<string, unknown>;
  ok(same(back, withUnknown), "kit round trip keeps every field (unknown top-level, unknown armour slot, x.craft, attachments)");
  ok(same(decodeKit(encodeKit(back as unknown as KitV1)), withUnknown), "decode -> encode -> decode is stable");
}
// cleaning
{
  ok(asKit({ v: 2, ch: "live" }) === null && asKit({ v: 1 }) === null && asKit("x") === null && asKit(null) === null, "v must be 1 and ch a string");
  const k = asKit({ v: 1, ch: "ptu", name: "x".repeat(60), armor: { helmet: "ABC_Helmet", core: 5, legs: "" }, guns: { sidearm: { id: "KLWE_P" }, primary: "nope" }, extra: -3, x: 7 })!;
  ok(k.name!.length === 40 && k.armor!.helmet === "abc_helmet" && !("core" in k.armor!) && !("legs" in k.armor!), "name cut to 40, ids lower-cased, bad armour ids removed");
  ok(k.guns!.sidearm!.id === "klwe_p" && !("primary" in k.guns!) && !("extra" in k) && !("x" in k), "bad gun entries, negative extra and a non-object x are removed");
}
// repeated k: compare (max 2), broken ones skipped
{
  const a = encodeKit(kit), b = encodeKit({ v: 1, ch: "ptu" });
  ok(readKits(`?k=${a}&k=${b}`).length === 2 && readKits(`?k=${a}&k=${b}&k=${a}`).length === 2, "k repeated twice reads 2 kits; a third is ignored");
  ok(readKits(`?k=broken&k=${b}`).length === 1 && readKits(`?k=broken&k=${b}`)[0].ch === "ptu", "a broken k is skipped");
  ok(readKits("?b=xyz").length === 0, "the ship build's b is not a kit");
}
// resolve on a channel: unknown ids dropped and reported, wrong slot dropped, rest kept
{
  const look: KitLookup = {
    armorSlot: (id) => (id === "cds_armor_heavy_helmet_01_01_01" ? "helmet" : id === "legs_1" ? "legs" : undefined),
    gunFits: (id, slot) => (id === "behr_rifle_ballistic_01" ? slot !== "sidearm" : id === "rifle_2" ? slot !== "sidearm" : undefined),
  };
  const k2: KitV1 = { ...kit, armor: { ...kit.armor, arms: "legs_1" }, guns: { ...kit.guns, sidearm: { id: "rifle_2" }, secondary: { id: "gone" } } };
  const r = resolveKit(k2, "ptu", look);
  ok(same(r.dropped.map((d) => `${d.slot}:${d.id}:${d.why}`).sort(), ["arms:legs_1:slot", "core:cds_armor_heavy_core_01_01_01:missing", "secondary:gone:missing", "sidearm:rifle_2:slot"]),
    "dropped: missing core, legs piece in the arms slot, missing secondary, rifle as sidearm");
  ok(r.kit.ch === "ptu" && r.kit.armor!.helmet === kit.armor!.helmet && !r.kit.armor!.core && r.kit.guns!.primary!.att!.optics === "x" && same(r.kit.x, kit.x) && r.kit.name === kit.name,
    "resolved kit keeps the rest (attachments, x.craft, name) and takes the channel");
  ok(resolveKit(kit, "live", { armorSlot: () => "helmet", gunFits: () => true }).dropped.length === 1, "a core id that the lookup files as a helmet is dropped");
}
// edits
{
  ok(withGun(kit, "primary", "behr_rifle_ballistic_01").guns!.primary!.att?.optics === "x" && !withGun(kit, "primary", "other").guns!.primary!.att, "same gun keeps its attachments, a new gun starts bare");
  ok(!("helmet" in withArmor(kit, "helmet", null).armor!) && withArmor(kit, "legs", "l").armor!.legs === "l" && kit.armor!.legs === undefined, "withArmor sets / clears without touching the original");
}
// settings, saved kits
{
  ok(same(cleanSettings({ layer: "outer", temp: "widest" }, SETTINGS_REV), { ...SETTINGS_DEFAULT, layer: "outer", temp: "widest" }), "settings of this rev are kept");
  ok(same(cleanSettings({ load: "carried", mit: "through", mix: "average" }, SETTINGS_REV), { ...SETTINGS_DEFAULT, load: "carried", mit: "through", mix: "average" }), "weight and crafting settings are kept");
  ok(same(cleanSettings({ load: "x", mit: 1, mix: null }, SETTINGS_REV), SETTINGS_DEFAULT), "bad weight and crafting settings fall back to the defaults");
  ok(same(cleanSettings({ layer: "outer" }, SETTINGS_REV - 1), SETTINGS_DEFAULT) && same(cleanSettings({ layer: "zzz" }, SETTINGS_REV), SETTINGS_DEFAULT), "older rev or bad values fall back to the defaults");
  ok(shareSettings(SETTINGS_DEFAULT) === null && same(shareSettings({ ...SETTINGS_DEFAULT, layer: "outer" }), { rev: SETTINGS_REV, layer: "outer" }), "?s= carries only what differs");
  let list = saveKit([], "A", kit);
  list = saveKit(list, "B", { v: 1, ch: "live" });
  list = saveKit(list, "A", { v: 1, ch: "ptu" });
  ok(list.length === 2 && list[0].name === "A" && list[0].kit.ch === "ptu" && list[0].kit.name === "A", "saving under an existing name replaces it, newest first");
  ok(saveKit(list, "  ", kit) === list, "an empty name saves nothing");
  ok(cleanSaved([{ name: "ok", kit }, { name: "", kit }, { name: "bad", kit: { v: 9 } }, { name: "ok", kit }, "x"]).length === 1 && cleanSaved(null).length === 0, "saved kits are cleaned (name, valid kit, no duplicates)");
}
// first state: link over saved, channel order, settings
{
  const chans = ["live", "ptu"];
  const saved = { rev: SETTINGS_REV, channel: "ptu", settings: { layer: "outer" as const }, last: { v: 1 as const, ch: "ptu", name: "last" }, kits: [{ name: "S", kit }] };
  const bare = initialState("", saved, chans);
  ok(bare.st.channel === "ptu" && bare.st.kit.name === "last" && bare.st.settings.layer === "outer" && bare.st.saved.length === 1 && bare.linked === 0, "bare URL: saved channel, last kit, saved settings and kits");
  const link = initialState(`?k=${encodeKit(kit)}`, saved, chans);
  ok(link.st.channel === "live" && link.st.kit.name === "Bunker heavy" && link.linked === 1, "a kit link wins over the last kit and opens on the kit's channel");
  const forced = initialState(`?k=${encodeKit(kit)}&channel=ptu`, saved, chans);
  ok(forced.st.channel === "ptu" && forced.st.kit.ch === "live", "?channel= wins over the kit's ch (ids resolve there later)");
  ok(initialState("?channel=nope", {}, chans).st.channel === "live" && initialState("", {}, ["ptu"]).st.channel === "ptu", "unknown channel falls back to LIVE, else the first baked one");
  ok(initialState("", {}, chans).st.kit.v === 1 && !initialState("", {}, chans).st.kit.armor, "nothing saved: an empty kit");
  const s = b64u(JSON.stringify({ rev: SETTINGS_REV, temp: "widest" }));
  const ws = initialState(`?s=${s}`, saved, chans);
  ok(ws.st.settings.temp === "widest" && ws.st.settings.layer === "multiply", "?s= settings replace the saved ones");
  // the page's own query reproduces the page
  const st: St = { channel: "ptu", kit: { ...kit, ch: "ptu" }, settings: { ...SETTINGS_DEFAULT, layer: "outer", mit: "through" }, saved: [] };
  const q = pageQuery(st);
  const back = initialState(q, {}, chans);
  ok(q.includes("channel=ptu") && back.st.channel === "ptu" && same(back.st.kit, st.kit) && same(back.st.settings, st.settings), "pageQuery -> initialState gives the same channel, kit and settings");
  ok(pageQuery({ channel: "live", kit: { v: 1, ch: "live" }, settings: SETTINGS_DEFAULT, saved: [] }) === "", "LIVE, empty kit, default settings: no query at all");
  // a compare link (two k) keeps its second kit through the page state and the page's own query
  const k2: KitV1 = { v: 1, ch: "live", name: "Second", armor: { helmet: "h2" } };
  const two = initialState(`?k=${encodeKit(kit)}&k=${encodeKit(k2)}`, saved, chans);
  ok(two.linked === 2 && two.st.kit.name === "Bunker heavy" && same(two.st.more, [k2]), "two k: first kit shown, second kept in more");
  const q2 = new URLSearchParams(pageQuery(two.st)).getAll("k");
  ok(q2.length === 2 && same(readKits(pageQuery(two.st)), [two.st.kit, k2]), "two k: pageQuery writes both kits, in order");
  const emptied = pageQuery({ ...two.st, kit: { v: 1, ch: "live" } });
  ok(same(readKits(emptied).map((k) => k.name), [undefined, "Second"]), "two k: an emptied first kit still holds its place, the second stays second");
  ok(initialState(`?k=${encodeKit(kit)}`, saved, chans).st.more === undefined, "one k: no more");
}

// Reset all keeps saved kits, also when clicked before the page has state
{
  const stored = { kits: [{ name: "Keep me", kit }] };
  ok(same(keptOnReset(undefined, stored).map((x) => x.name), ["Keep me"]), "reset before the page loads: storage's saved kits kept");
  ok(keptOnReset([], stored).length === 0, "reset after the user deleted every saved kit: the page's (empty) list wins");
  const page = saveKit([], "New", kit);
  ok(same(keptOnReset(page, stored).map((x) => x.name), ["New"]), "reset with page state: the page's list (unsaved adds included)");
  ok(keptOnReset(undefined, {}).length === 0, "nothing anywhere: nothing kept");
}
if (process.exitCode) console.error("kit_state: failures"); else console.log("kit_state: all ok");
