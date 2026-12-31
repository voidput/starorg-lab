// Time to kill: saved settings (localStorage mcsim:ttk:v2, same shape as before the UI pass), the share
// link (?s=, base64url JSON) and the ?ship= / ?channel= URL sync.
import { linkMiss, type LinkMiss } from "../shared/linkMiss.ts";
import { b64u, readB64uJson } from "../shared/b64u.ts";
import { cancelSave, loadJson, removeJson, saveJsonDebounced } from "../shared/persist.ts";
import { readBuilds } from "../build/codec.ts";
import type { LoadoutData } from "../build/schema.ts";
import { toTtkBuildNoted } from "../build/ttk.ts";
import { cleanGensOff, cleanGunAcc, MAXB, normalize, shipIn, shipNameIn, stockRows, ST_DEFAULT, validBuild, type Build, type DataSets, type St } from "./state.ts";

export const SKEY = "mcsim:ttk:v2";
/** Bumped when the damage-model defaults change, so an older saved choice does not hide the new default. */
export const SETTINGS_REV = 4;
export interface Saved {
  rev?: number; bleed?: string; pool?: string; hullBare?: string; hullOrder?: string; aiTarget?: boolean; regen2?: boolean;
  channel?: string; ship?: string; hull?: Record<string, number>; oneFace?: boolean; absorb?: string; deflect?: string; regen?: boolean; fire?: string; acc?: string; gunAcc?: Record<string, number>; gensOff?: Record<string, number>; mSize?: string; mName?: string; builds?: Build[];
  gSize?: string; gName?: string; gN?: string; gKill?: boolean; gGet?: boolean; pDepth?: string; pPen?: string; gBase?: string; sSize?: string; sName?: string; sArmed?: boolean;
  sort?: Record<string, { k: string; dir: 1 | -1 }>;
}

export const loadSaved = (): Saved => loadJson<Saved>(SKEY) as Saved;

/** Saved form of the page state. `eff` = values as the page shows them (size filter fallback, Guns table base). */
export function toSaved(st: St, eff: { gSize: string; sSize: string; mSize: string; gBase: string }): Saved {
  return {
    rev: SETTINGS_REV, channel: st.channel, ship: st.ship, hull: st.hull,
    oneFace: st.oneFace, absorb: st.absorb, deflect: st.deflect, bleed: st.bleed, pool: st.pool, hullBare: st.hullBare, hullOrder: st.hullOrder, aiTarget: st.aiTarget, regen2: st.regen2, regen: st.regen, fire: st.fire, acc: st.acc, gunAcc: st.gunAcc, gensOff: st.gensOff,
    mSize: eff.mSize, mName: st.mName, builds: st.builds,
    gSize: eff.gSize, gName: st.gName, gN: st.gN, gKill: st.gKill, gGet: st.gGet, pDepth: st.pDepth, pPen: st.pPen, gBase: eff.gBase,
    sSize: eff.sSize, sName: st.sName, sArmed: st.sArmed, sort: st.sort,
  };
}
export const saveSoon = (v: Saved) => saveJsonDebounced(SKEY, v, 150);

/** What a shared link carries: target, model settings and builds (not the table filters). */
export function shareState(st: St): Saved {
  return {
    rev: SETTINGS_REV, channel: st.channel, ship: st.ship, hull: st.hull[st.ship] != null ? { [st.ship]: st.hull[st.ship] } : {},
    oneFace: st.oneFace, absorb: st.absorb, deflect: st.deflect, bleed: st.bleed, pool: st.pool, hullBare: st.hullBare, hullOrder: st.hullOrder, aiTarget: st.aiTarget, regen2: st.regen2, regen: st.regen,
    fire: st.fire, acc: st.acc, gunAcc: st.gunAcc, gensOff: st.gensOff[st.ship] ? { [st.ship]: st.gensOff[st.ship] } : {}, builds: st.builds,
  };
}
/** ?s= payload (base64url JSON, codec shared with the build's ?b= in src/shared/b64u.ts) */
export const readShare = (v: string | null): Saved | null => readB64uJson(v) as Saved | null;
export const shareUrl = (st: St) => `${location.origin}${location.pathname}?s=${b64u(JSON.stringify(shareState(st)))}`;

/** a shared link is applied once: after that the page's own state rules */
export function setUrl(ship: string, channel: string) {
  const q = new URLSearchParams(location.search);
  q.delete("s");
  q.delete("b");
  q.set("ship", ship);
  if (channel === "live") q.delete("channel"); else q.set("channel", channel);
  history.replaceState(null, "", `${location.pathname}?${q}${location.hash}`);
}

/** the page as a first visit shows it. The caller keeps the old state for Undo; the page saves whichever it shows. */
export const freshState = (DS: DataSets): St => initialState(DS, undefined, "", {}).st;
/** for a page whose data never came in: nothing to undo, so forget the saved state and load again */
export function resetAll() {
  cancelSave(SKEY);
  removeJson(SKEY);
  location.href = location.pathname;
}

/** First page state once the data is in: a shared link (?s=) wins over what this browser saved; ?ship= and ?channel= win over both.
 *  Shared builds (?b=, repeatable, src/build/) replace the builds: with ?s= beside them, ?s= gives the settings and b the
 *  builds. `LD` = loadout data per channel, needed only for builds that change guns. */
export function initialState(DS: DataSets, LD?: Record<string, LoadoutData | undefined>, search = location.search, stored?: Saved): { st: St; shared: boolean; dropped: number; notes: string[]; miss?: LinkMiss } {
  const q = new URLSearchParams(search);
  const shared = readShare(q.get("s"));
  const bs = readBuilds(q, MAXB);
  const conv = bs.map((b) => toTtkBuildNoted(DS, b, LD));
  const fromB = conv.map((x) => x.build).filter((b): b is Build => !!b);
  const notes = conv.flatMap((x) => (x.build ? x.notes : []));
  const saved = shared ?? stored ?? loadSaved();
  // a link that carries a target but no ?channel= means LIVE (setUrl drops it there); the saved channel only rules a bare URL
  const want = q.get("channel") ?? (shared ? shared.channel : q.get("ship") !== null ? "live" : fromB.length ? fromB[0].ch : saved.channel) ?? "live";
  const channel = DS[want] ? want : DS.live ? "live" : Object.keys(DS)[0];
  const D = DS[channel];
  const byId = (id?: string | null) => (id ? D.ships.find((x) => x.id === id)?.name : undefined);
  // saved names belong to the saved channel's data: a ship renamed since (or between versions) is found by id
  const savedCh = saved.channel && DS[saved.channel] ? saved.channel : channel;
  const byName = (n?: string | null) => (n ? shipNameIn(DS, savedCh, n, channel) : undefined);
  const linked = byId(q.get("ship")) ?? byName(q.get("ship"));
  const ship = linked ?? byName(saved.ship) ?? byName("Aegis Gladius") ?? D.ships[0].name;
  const st: St = { ...ST_DEFAULT, hull: {}, sort: { ...ST_DEFAULT.sort }, channel, ship, builds: [] };
  for (const [n, hp] of Object.entries(saved.hull ?? {})) if (typeof hp === "number" && hp >= 0) st.hull[n] = hp;
  const sb = Array.isArray(saved.builds) ? saved.builds.filter((b) => validBuild(DS, b)).slice(0, MAXB) : [];
  if (fromB.length) {
    st.builds = fromB;
    st.builds.forEach(normalize);
  } else if (sb.length) {
    st.builds = sb.map((b) => ({ ...b, stock: shipNameIn(DS, b.ch, b.stock, b.ch) ?? b.stock, rows: b.rows.map((r) => ({ ...r })), salvo: Math.max(0, Math.min(16, Math.round(b.salvo || 0))) }));
    st.builds.forEach(normalize);
  } else {
    // default: the target's own stock guns, on the page's game version (Copy on a build flips it to the other one)
    const s = shipIn(D, ship) ?? D.ships[0];
    st.builds = [{ ch: channel, stock: s.name, rows: stockRows(D, s), salvo: 0 }];
  }
  // damage-model choices saved before the defaults last changed are not carried over
  if (saved.rev === SETTINGS_REV) {
    if (typeof saved.oneFace === "boolean") st.oneFace = saved.oneFace;
    if (saved.absorb === "share" || saved.absorb === "max" || saved.absorb === "scale") st.absorb = saved.absorb;
    if (saved.deflect === "fixed" || saved.deflect === "scale" || saved.deflect === "gone") st.deflect = saved.deflect;
    if (saved.bleed === "on" || saved.bleed === "off") st.bleed = saved.bleed;
    if (saved.pool === "both" || saved.pool === "pool" || saved.pool === "mult") st.pool = saved.pool;
    if (saved.hullBare === "on" || saved.hullBare === "off") st.hullBare = saved.hullBare;
    if (typeof saved.regen2 === "boolean") st.regen2 = saved.regen2;
    if (saved.hullOrder === "graded" || saved.hullOrder === "together" || saved.hullOrder === "pool") st.hullOrder = saved.hullOrder;
  }
  if (typeof saved.aiTarget === "boolean") st.aiTarget = saved.aiTarget;
  if (typeof saved.regen === "boolean") st.regen = saved.regen;
  if (saved.fire === "burst" || saved.fire === "sustained" || saved.fire === "cycle") st.fire = saved.fire;
  // the old range input snapped to 10..100 in steps of 5
  if (saved.acc) { const a = Math.round(Math.max(10, Math.min(100, +saved.acc || 100)) / 5) * 5; st.acc = String(a); }
  st.gunAcc = cleanGunAcc(saved.gunAcc);
  st.gensOff = cleanGensOff(saved.gensOff);
  if (saved.mSize != null) st.mSize = String(saved.mSize);
  if (saved.mName) st.mName = saved.mName;
  if (saved.gName) st.gName = saved.gName;
  if (saved.gN) st.gN = saved.gN;
  if (saved.pDepth) st.pDepth = saved.pDepth;
  if (saved.pPen === "armor" || saved.pPen === "ignore") st.pPen = saved.pPen;
  if (typeof saved.gBase === "string") st.gBase = saved.gBase;
  if (typeof saved.gKill === "boolean") st.gKill = saved.gKill;
  if (typeof saved.gGet === "boolean") st.gGet = saved.gGet;
  if (saved.sName) st.sName = saved.sName;
  if (typeof saved.sArmed === "boolean") st.sArmed = saved.sArmed;
  for (const id of ["guns", "ships"] as const) { const v = saved.sort?.[id]; if (v && typeof v.k === "string" && (v.dir === 1 || v.dir === -1)) st.sort[id] = { k: v.k, dir: v.dir }; }
  if (saved.gSize != null) st.gSize = String(saved.gSize);
  if (saved.sSize != null) st.sSize = String(saved.sSize);
  return { st, shared: !!shared || bs.length > 0, dropped: q.getAll("b").length - fromB.length, notes, miss: linkMiss(q.get("ship"), !!linked, ship) };
}
