// View helpers for the ordnance page: formatting, labels and data lookups. No combat maths here:
// everything that models lock / decoys / salvos comes from ../cm.ts.
import { controllerFor, DEFAULT_LAUNCH, shipSignal, type CMAmmo, type CMLauncher, type MissileController, type Missile, type Ordnance, type Pose, type Ship, type Sig } from "../cm.ts";

export const k = (v: number) =>
  !isFinite(v) ? "∞" : Math.abs(v) >= 1000 ? `${(v / 1000).toFixed(Math.abs(v) >= 1e5 ? 0 : 1)}k` : v.toFixed(v < 10 && v % 1 ? 1 : 0);
export const pct = (p: number) => `${Math.round(p * 100)}%`;
export const SIGNAME: Record<Sig, string> = { Infrared: "IR", Electromagnetic: "EM", CrossSection: "CS" };
const CMNAME: Record<string, string> = {
  behr_flare: "Behring flare", jokr_flare: "Joker flare", taln_chaff: "Talon noise", jokr_chaff: "Joker noise", nova_chaff: "Nova noise",
};
export const cmNameId = (id: string) => CMNAME[id] ?? id;
export const cmName = (c: CMAmmo) => cmNameId(c.id);
export const misLabel = (m: Missile) => `S${m.size} ${SIGNAME[m.signal]} · ${m.name}`;
export const shortMis = (name: string) => name.replace(/ (Missile|Torpedo)$/, "");
export type Mode = NonNullable<Pose["mode"]>;
export const MODES: { value: Mode; label: string; title: string }[] = [
  { value: "scm", label: "SCM", title: "Combat mode: quantum drive off (its EM / IR left out)" },
  { value: "nav", label: "NAV", title: "Navigation mode: shields off, quantum drive on" },
  { value: "all", label: "All on", title: "Every default component counted (the pre-audit baseline)" },
];
const FULL: Pose = { az: 0, el: 0, emPct: 1, irPct: 1 };
/** default-loadout IR / EM in this master mode × armor multiplier: exactly what shipSignal uses at level 1 */
export const baseIR = (s: Ship, mode: Mode = "scm") => shipSignal(s, "Infrared", { ...FULL, mode });
export const baseEM = (s: Ship, mode: Mode = "scm") => shipSignal(s, "Electromagnetic", { ...FULL, mode });

/** controller limits for this missile on this attacker ("" / unknown / no record = default 4 armed, 4 s) */
export function launchFor(ix: Index, atkId: string, m: Pick<Missile, "kind" | "size">): { ctl: MissileController; rackDelay: number; known: boolean } {
  const L = ix.ship.get(atkId)?.launch;
  return { ctl: controllerFor(L, m), rackDelay: (L ?? DEFAULT_LAUNCH).rackDelay ?? 0, known: !!L };
}
/** the ship's countermeasure launcher group for this ammo (fire rate / cooldown), if it carries one */
export const launcherFor = (s: Ship, ammo?: string): CMLauncher | undefined => (ammo && Array.isArray(s.cml) ? s.cml.find((l) => l.ammo === ammo) : undefined);

/** round tick step giving at most ~`n` ticks up to `max` */
export function niceStep(max: number, n = 6): number {
  const raw = max / n, p = 10 ** Math.floor(Math.log10(raw || 1));
  return [1, 2, 2.5, 5, 10].map((m) => m * p).find((v) => v >= raw) ?? 10 * p;
}

export interface Index {
  D: Ordnance;
  ship: Map<string, Ship>;
  mis: Map<string, Missile>;
  cm: Map<string, CMAmmo>;
}

/** validate + index a fetched ordnance file (tolerates extra / missing optional fields) */
export function indexOrdnance(raw: unknown): Index {
  const D = raw as Ordnance;
  if (!D || !Array.isArray(D.ships) || !Array.isArray(D.missiles)) throw new Error("ordnance data has no ships or missiles");
  if (!Array.isArray(D.countermeasures)) D.countermeasures = [];
  // ships baked without a cross section / bounding box (cs null: Intrepid, Golem, Hull A ...; kept in the file for the TTK page's
  // launch limits and rack fits) have no lock signature to show here
  D.ships = D.ships.filter((s) => s.cs && s.bbox);
  for (const s of D.ships) {
    if (!Array.isArray(s.missiles)) s.missiles = [];
    if (!Array.isArray(s.cm)) s.cm = [];
  }
  return {
    D,
    ship: new Map(D.ships.map((s) => [s.id, s])),
    mis: new Map(D.missiles.map((m) => [m.id, m])),
    cm: new Map(D.countermeasures.map((c) => [c.id, c])),
  };
}

/** the ship's first launcher of a type and how many rounds of that ammo it carries */
export function shipCM(ix: Index, s: Ship, type: "decoy" | "noise"): { c: CMAmmo; count: number } | undefined {
  let found: CMAmmo | undefined, count = 0;
  for (const e of s.cm) {
    const c = ix.cm.get(e.ammo);
    if (c && c.type === type) { found ??= c; if (c === found) count += e.count; }
  }
  return found ? { c: found, count } : undefined;
}

/** attacker's own missiles (known ids only) */
/** missiles the attacker's racks accept but it doesn't carry by default, with slot counts */
export function fitMissiles(ix: Index, atkId: string): { m: Missile; slots: number }[] {
  const atk = ix.ship.get(atkId);
  if (!atk || !Array.isArray(atk.fits)) return [];
  const own = new Set(atk.missiles.map((x) => x.id));
  return atk.fits.flatMap((x) => { const m = ix.mis.get(x.id); return m && !own.has(x.id) ? [{ m, slots: x.slots }] : []; });
}
export function ownMissiles(ix: Index, atkId: string): { m: Missile; count: number }[] {
  const atk = ix.ship.get(atkId);
  if (!atk) return [];
  return atk.missiles.flatMap((x) => { const m = ix.mis.get(x.id); return m ? [{ m, count: x.count }] : []; });
}

/** Salvo size: you arm 1..maxArmed missiles (controller). Cadence is not a player choice: the next salvo can
 * leave after the controller's launchCooldownTime and no sooner than the missile's armTime. */
export function salvoSize(vol: number, maxArmed: number): number { return Math.min(Math.max(1, Math.round(vol)), Math.max(1, maxArmed)); }
export function salvoGap(cooldown: number, armTime: number | undefined): number { return Math.max(cooldown, armTime || 0); }
