// The kit object and its URL form (?k=<base64url JSON>): docs/plans/specs/fps-kit-lab.md, "The kit object".
// Ids are record short names in lower case. Unknown fields survive decode and encode; an id the channel
// lacks, or an attachment that does not fit its port, is dropped and listed.
import { b64u, unb64u } from "../shared/share.ts";
import { ARMOR_SLOTS, ATT_SLOTS, fits, GUN_SLOTS, gunFitsSlot, type ArmorSlot, type AttSlot, type Db, type GunSlot, type KitGun, type KitV1 } from "../kitmodel.ts";

export const emptyKit = (ch: string): KitV1 => ({ v: 1, ch });
export const isEmptyKit = (k: KitV1) =>
  !Object.keys(k.armor ?? {}).length && !Object.keys(k.guns ?? {}).length && !Object.keys(k.belt?.mags ?? {}).length && !Object.keys(k.belt?.items ?? {}).length && !k.extra;

const count = (v: unknown, max: number) => (typeof v === "number" && isFinite(v) ? Math.max(0, Math.min(max, Math.round(v))) : 0);
const str = (v: unknown) => (typeof v === "string" ? v.toLowerCase() : undefined);

/** shape check only (no data needed): anything that is not a v1 kit gives null; unknown fields are kept */
export function cleanKit(o: unknown): KitV1 | null {
  if (!o || typeof o !== "object" || Array.isArray(o)) return null;
  const k = o as Record<string, unknown>;
  if (k.v !== 1) return null;
  const out: KitV1 = { ...(k as object), v: 1, ch: typeof k.ch === "string" ? k.ch : "live" } as KitV1;
  const armor: Partial<Record<ArmorSlot, string>> = {};
  for (const s of ARMOR_SLOTS) { const id = str((k.armor as Record<string, unknown> | undefined)?.[s]); if (id) armor[s] = id; }
  const guns: Partial<Record<GunSlot, KitGun>> = {};
  for (const s of GUN_SLOTS) {
    const g = (k.guns as Record<string, unknown> | undefined)?.[s] as Record<string, unknown> | undefined;
    const id = str(g?.id);
    if (!g || !id) continue;
    const att: Partial<Record<AttSlot, string>> = {};
    for (const a of ATT_SLOTS) { const v = str((g.att as Record<string, unknown> | undefined)?.[a]); if (v !== undefined) att[a] = v; }
    guns[s] = { ...(g as object), id, ...(Object.keys(att).length ? { att } : { att: undefined }) } as KitGun;
    if (!guns[s]!.att) delete guns[s]!.att;
  }
  const belt = (k.belt ?? {}) as { mags?: Record<string, unknown>; items?: Record<string, unknown> };
  const mags: Partial<Record<GunSlot, number>> = {};
  for (const s of GUN_SLOTS) { const n = count(belt.mags?.[s], 30); if (n) mags[s] = n; }
  const items: Record<string, number> = {};
  for (const [id, v] of Object.entries(belt.items ?? {})) { const n = count(v, 30); if (n) items[id.toLowerCase()] = n; }
  if (Object.keys(armor).length) out.armor = armor; else delete out.armor;
  if (Object.keys(guns).length) out.guns = guns; else delete out.guns;
  if (Object.keys(mags).length || Object.keys(items).length) out.belt = { ...(Object.keys(mags).length ? { mags } : {}), ...(Object.keys(items).length ? { items } : {}) }; else delete out.belt;
  const extra = typeof k.extra === "number" && isFinite(k.extra) ? Math.max(0, Math.min(500, Math.round(k.extra * 10) / 10)) : 0;
  if (extra) out.extra = extra; else delete out.extra;
  if (typeof k.name === "string" && k.name.trim()) out.name = k.name.trim().slice(0, 40); else delete out.name;
  return out;
}

export const encodeKit = (k: KitV1) => b64u(JSON.stringify(k));
export const decodeKit = (v: string | null | undefined) => cleanKit(unb64u(v));

/** the kit as this channel's data can hold it, and what was dropped (shown in an alert) */
export function resolveKit(db: Db, kit: KitV1): { kit: KitV1; dropped: string[] } {
  const dropped: string[] = [];
  const out: KitV1 = { ...kit };
  const armor: Partial<Record<ArmorSlot, string>> = {};
  for (const s of ARMOR_SLOTS) {
    const id = kit.armor?.[s];
    if (!id) continue;
    if (db.pieces.get(id)?.slot === s) armor[s] = id; else dropped.push(`${s}: ${id}`);
  }
  const guns: Partial<Record<GunSlot, KitGun>> = {};
  for (const s of GUN_SLOTS) {
    const g = kit.guns?.[s];
    if (!g) continue;
    const gun = db.guns.get(g.id);
    if (!gun || !gunFitsSlot(gun, s)) { dropped.push(`${s}: ${g.id}`); continue; }
    const att: Partial<Record<AttSlot, string>> = {};
    for (const a of ATT_SLOTS) {
      const id = g.att?.[a];
      if (id === undefined) continue;
      // without the rules file nothing can be checked: keep what the link says
      if (id === "" || !db.rules || (db.rules.att[id] && fits(db.rules.guns[g.id]?.ports?.[a], a, db.rules.att[id]))) att[a] = id;
      else dropped.push(`${s} ${a}: ${id}`);
    }
    guns[s] = { ...g, att };
    if (!Object.keys(att).length) delete guns[s]!.att;
  }
  const items: Record<string, number> = {};
  for (const [id, n] of Object.entries(kit.belt?.items ?? {})) {
    if (!db.rules || db.rules.items[id]) items[id] = n; else dropped.push(`belt: ${id}`);
  }
  const mags: Partial<Record<GunSlot, number>> = {};
  for (const s of GUN_SLOTS) if (kit.belt?.mags?.[s] && guns[s]) mags[s] = kit.belt.mags[s];
  if (Object.keys(armor).length) out.armor = armor; else delete out.armor;
  if (Object.keys(guns).length) out.guns = guns; else delete out.guns;
  if (Object.keys(mags).length || Object.keys(items).length) out.belt = { ...(Object.keys(mags).length ? { mags } : {}), ...(Object.keys(items).length ? { items } : {}) }; else delete out.belt;
  return { kit: out, dropped };
}
