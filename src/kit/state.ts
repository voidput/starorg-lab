// FPS kit page state: the kit (?k=), the page's own state (?s=: weapon under test, mode, range, zone, target,
// model settings), the channel (?channel=), and what this browser remembers (localStorage lab:kit:v1).
import { b64u, unb64u } from "../shared/share.ts";
import { GUN_SLOTS, SETTINGS, ZONES, type GunSlot, type KitV1, type Settings, type Zone } from "../kitmodel.ts";
import { cleanKit, decodeKit, emptyKit, encodeKit, isEmptyKit } from "./schema.ts";

export const LS_KEY = "lab:kit:v1";
/** bumped when a model default changes, so an older saved choice does not hide the new default */
export const SETTINGS_REV = 1;
export const TARGETS = ["kit", "none", "LightArmor", "MediumArmor", "HeavyArmor"] as const;
export type TargetId = (typeof TARGETS)[number];

export interface View { test: GunSlot; mode: number; range: number; zone: Zone; target: TargetId; settings: Settings }
export const VIEW: View = { test: "primary", mode: 0, range: 20, zone: "torso", target: "kit", settings: SETTINGS };
export interface KitState extends View { channel: string; kit: KitV1 }
export interface SavedKit { name: string; kit: KitV1 }
export interface Saved { rev?: number; channel?: string; kit?: unknown; view?: unknown; kits?: unknown }

const bool = (v: unknown, d: boolean) => (typeof v === "boolean" ? v : d);
const oneOf = <T extends string>(v: unknown, all: readonly T[], d: T): T => (all.includes(v as T) ? (v as T) : d);
const num = (v: unknown, lo: number, hi: number, d: number) => (typeof v === "number" && isFinite(v) ? Math.max(lo, Math.min(hi, v)) : d);

export function cleanSettings(o: unknown): Settings {
  const s = (o && typeof o === "object" ? o : {}) as Record<string, unknown>;
  return {
    layers: oneOf(s.layers, ["multiply", "outer"], SETTINGS.layers), naked: bool(s.naked, SETTINGS.naked), cap: bool(s.cap, SETTINGS.cap),
    kill: oneOf(s.kill, ["downed", "dead"], SETTINGS.kill), falloff: bool(s.falloff, SETTINGS.falloff),
    hitShare: Math.round(num(s.hitShare, 0.1, 1, SETTINGS.hitShare) * 20) / 20, speed: oneOf(s.speed, ["step", "linear"], SETTINGS.speed),
    weight: oneOf(s.weight, ["all", "carried"], SETTINGS.weight), falloffScale: bool(s.falloffScale, SETTINGS.falloffScale),
    spreadHalf: bool(s.spreadHalf, SETTINGS.spreadHalf), zoomMul: bool(s.zoomMul, SETTINGS.zoomMul), laser: bool(s.laser, SETTINGS.laser), loaded: bool(s.loaded, SETTINGS.loaded),
  };
}
export function cleanView(o: unknown): View {
  const v = (o && typeof o === "object" ? o : {}) as Record<string, unknown>;
  return {
    test: oneOf(v.test, GUN_SLOTS, VIEW.test), mode: Math.round(num(v.mode, 0, 9, 0)), range: Math.round(num(v.range, 0, 300, VIEW.range)),
    zone: oneOf(v.zone, ZONES, VIEW.zone), target: oneOf(v.target, TARGETS, VIEW.target), settings: cleanSettings(v.settings),
  };
}
/** only what differs from the defaults (a link without ?s= is the default view) */
export function viewDiff(v: View): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const k of ["test", "mode", "range", "zone", "target"] as const) if (v[k] !== VIEW[k]) out[k] = v[k];
  const s: Record<string, unknown> = {};
  for (const k of Object.keys(SETTINGS) as (keyof Settings)[]) if (v.settings[k] !== SETTINGS[k]) s[k] = v.settings[k];
  if (Object.keys(s).length) out.settings = s;
  return out;
}

/** First state: ?k= and ?s= win over what this browser saved; ?channel= wins over the kit's own channel. */
export function parseState(search: string, saved: Saved = {}): KitState {
  const q = new URLSearchParams(search);
  const linked = decodeKit(q.getAll("k")[0]);
  const kit = linked ?? cleanKit(saved.kit) ?? emptyKit("live");
  const shared = unb64u(q.get("s"));
  const view = cleanView(shared ?? (linked ? {} : saved.rev === SETTINGS_REV ? saved.view : {}));
  const channel = q.get("channel") ?? (linked ? "live" : typeof saved.channel === "string" ? saved.channel : "live");
  return { ...view, channel, kit };
}
export function toQuery(st: KitState): string {
  const q = new URLSearchParams();
  if (st.channel !== "live") q.set("channel", st.channel);
  if (!isEmptyKit(st.kit)) q.set("k", encodeKit({ ...st.kit, ch: st.channel }));
  const d = viewDiff(st);
  if (Object.keys(d).length) q.set("s", b64u(JSON.stringify(d)));
  return q.toString();
}
export const toSaved = (st: KitState, kits: SavedKit[]): Saved => ({
  rev: SETTINGS_REV, channel: st.channel, kit: st.kit, kits,
  view: { test: st.test, mode: st.mode, range: st.range, zone: st.zone, target: st.target, settings: st.settings },
});
export function savedKits(saved: Saved): SavedKit[] {
  if (!Array.isArray(saved.kits)) return [];
  return saved.kits.flatMap((x: unknown) => {
    const e = x as { name?: unknown; kit?: unknown };
    const kit = cleanKit(e?.kit);
    return kit && typeof e.name === "string" && e.name ? [{ name: e.name.slice(0, 40), kit }] : [];
  }).slice(0, 20);
}
