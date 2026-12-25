// Contested zone timers (Pyro): the executive hangar cycle, keycard printers, the Ruin Station vault door.
// Community data, not from the game files. The cycle and its light table follow cztimer.com and exec.xyxyll.com
// (MIT, (c) 2025 Xyxyll), by way of github.com/NyleGarcia/cztimer-opendeck. Pure (tests/cz.test.ts).

export interface Cycle { /** a moment the hangars opened, ms */ initialOpenTime: number; openDuration: number; closeDuration: number }

const MIN = 60_000;
const OPEN = 65 * MIN, CLOSE = 120 * MIN;
export const CYCLE_URL = "https://cztimer.com/timer-config.json";
/** used until the live values are in: cztimer.com on 2026-12-24 */
export const BUILTIN: Cycle = { initialOpenTime: 1798069757924, openDuration: 3900098, closeDuration: 7200181 };

/** a cycle from outside, or undefined unless it is whole and within 5% of the known lengths */
export function parseCycle(raw: unknown, now = Date.now()): Cycle | undefined {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const { initialOpenTime: t, openDuration: o, closeDuration: c } = r;
  if (typeof t !== "number" || typeof o !== "number" || typeof c !== "number") return undefined;
  const good = Math.abs(o - OPEN) < OPEN * 0.05 && Math.abs(c - CLOSE) < CLOSE * 0.05 && t > Date.UTC(2020, 0, 1) && t < now + 366 * 86_400_000;
  return good ? { initialOpenTime: t, openDuration: o, closeDuration: c } : undefined;
}

export type Light = "green" | "red" | "off";
const row = (fn: (i: number) => Light): Light[] => [0, 1, 2, 3, 4].map(fn);
/** the five lights `e` ms after an opening: open = all green, one goes dark every 12 min, the last 5 min dark;
 *  closed = all red, one turns green every 24 min */
export function lightsAt(e: number): Light[] {
  if (e < 60 * MIN) { const on = 5 - Math.floor(e / (12 * MIN)); return row((i) => (i < on ? "green" : "off")); }
  if (e < 65 * MIN) return row(() => "off");
  const greens = Math.floor((e - 65 * MIN) / (24 * MIN));
  return row((i) => (i < greens ? "green" : "red"));
}

export interface Phase { open: boolean; /** ms to the next opening or closing */ left: number; next: number; share: number; lights: Light[] }
/** `offset` = seconds the player moved the cycle by (syncTo) */
export function phaseAt(now: number, c: Cycle, offset = 0): Phase {
  const len = c.openDuration + c.closeDuration, e = (((now + offset * 1000 - c.initialOpenTime) % len) + len) % len;
  const open = e < c.openDuration, left = open ? c.openDuration - e : len - e;
  return { open, left, next: now + left, share: left / (open ? c.openDuration : c.closeDuration), lights: lightsAt(e) };
}

/** the offset that makes the hangars open (or close) right now, the nearest way round */
export function syncTo(phase: "open" | "closed", now: number, c: Cycle): number {
  const len = c.openDuration + c.closeDuration, into = (((now - c.initialOpenTime) % len) + len) % len;
  let x = (phase === "open" ? 0 : c.openDuration) - into;
  if (x < -len / 2) x += len; else if (x > len / 2) x -= len;
  return Math.round(x / 1000);
}

/** the next `n` open windows, the running one first */
export function windows(now: number, c: Cycle, offset: number, n: number): { from: number; to: number }[] {
  const p = phaseAt(now, c, offset), len = c.openDuration + c.closeDuration;
  const first = p.open ? p.next - c.openDuration : p.next;
  return Array.from({ length: n }, (_, i) => ({ from: first + i * len, to: first + i * len + c.openDuration }));
}

export interface Preset { id: string; name: string; min: number; tint: "blue" | "green" | "yellow" | "red" | "plain" }
/** timers started by hand; `min` = minutes until ready */
export const ZONES: { zone: string; items: Preset[] }[] = [
  { zone: "Checkmate", items: [1, 2, 3, 4].map((n) => ({ id: `checkmate-blue-${n}`, name: `Blue keycard ${n}`, min: 30, tint: "blue" as const })) },
  { zone: "Orbituary", items: [1, 2].map((n) => ({ id: `orbituary-blue-${n}`, name: `Blue keycard ${n}`, min: 30, tint: "blue" as const })) },
  { zone: "Ruin Station", items: [
    { id: "ruin-crypt", name: "The Crypt (green)", min: 30, tint: "green" }, { id: "ruin-wasteland", name: "The Wasteland (yellow)", min: 30, tint: "yellow" },
    { id: "ruin-lastresort", name: "The Last Resort", min: 30, tint: "plain" }] },
  { zone: "Pyro III and mine", items: [
    { id: "supervisor-l4", name: "Supervisor red, L4", min: 30, tint: "red" }, { id: "supervisor-l5", name: "Supervisor red, L5", min: 30, tint: "red" },
    { id: "align-mine-hole", name: "Align & Mine hole", min: 120, tint: "plain" }] },
];
export const PRESETS = new Map(ZONES.flatMap((z) => z.items.map((p) => [p.id, { ...p, zone: z.zone }] as const)));

export const VAULT_OPEN = MIN, VAULT_CYCLE = 21 * MIN;
/** the Ruin Station vault door, from the moment the player saw it open: 1 min open, 20 min closed */
export function vaultAt(now: number, syncedAt: number): { open: boolean; left: number } {
  const e = (((now - syncedAt) % VAULT_CYCLE) + VAULT_CYCLE) % VAULT_CYCLE;
  return e < VAULT_OPEN ? { open: true, left: VAULT_OPEN - e } : { open: false, left: VAULT_CYCLE - e };
}

/** 1:02:03 / 02:03, rounded up so it reads 00:00 only when it is over */
export function fmtLeft(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000)), h = Math.floor(s / 3600), p = (n: number) => String(n).padStart(2, "0");
  return `${h ? `${h}:` : ""}${p(Math.floor((s % 3600) / 60))}:${p(s % 60)}`;
}

export interface CzState { offset: number; /** preset id -> ready at, ms */ ends: Record<string, number>; vault: number; sound: boolean }
export const CZ_DEFAULT: CzState = { offset: 0, ends: {}, vault: 0, sound: false };
/** saved state with anything that does not belong dropped */
export function cleanState(raw: Partial<CzState>): CzState {
  const n = (v: unknown) => (typeof v === "number" && isFinite(v) ? v : 0);
  const ends = Object.fromEntries(Object.entries(raw.ends && typeof raw.ends === "object" ? raw.ends : {}).filter(([k, v]) => PRESETS.has(k) && n(v) > 0));
  return { offset: Math.abs(n(raw.offset)) <= 5551 ? n(raw.offset) : 0, ends, vault: Math.max(0, n(raw.vault)), sound: raw.sound === true };
}
