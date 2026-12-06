// Trade layer: UEX community terminals per location and UEX item prices. Not game files. Pure (tests/map_trade.test.ts).
import type { Index, Terminal, UexItems } from "./data.ts";

export const TERM_TYPES: { id: string; label: string }[] = [
  { id: "commodity", label: "Commodities" },
  { id: "commodity_raw", label: "Raw commodities" },
  { id: "refinery", label: "Refinery" },
  { id: "item", label: "Items" },
  { id: "fuel", label: "Fuel" },
  { id: "vehicle_rent", label: "Vehicle rental" },
  { id: "vehicle_buy", label: "Vehicle sales" },
];
export const termLabel = (t: string) => TERM_TYPES.find((x) => x.id === t)?.label ?? t;

/** game star map amenities that mean commodity trading / refining here (the game's own word, beside UEX's) */
export const TRADE_AMENITY = /Commodity Trading|Refinery/;

/** location ids with a terminal of type `type` ("" = any), in one system or all */
export function placesWithType(ix: Index, type: string): Set<string> {
  const out = new Set<string>();
  for (const [at, ts] of ix.termsAt) if (ts.some((t) => !type || t.t === type)) out.add(at);
  return out;
}

export interface ItemOffer { terminal: Terminal | undefined; tid: number; buy: number; sell?: number }

/** offers for an item, cheapest buy first (0 / missing buy last) */
export function offersFor(items: UexItems | null, ix: Index, name: string): ItemOffer[] {
  const row = items?.items.find((x) => x[0] === name);
  if (!row) return [];
  const byTid = new Map<number, Terminal>((ix.D.uex?.terminals ?? []).map((t) => [t.id, t]));
  return row[1]
    .map(([tid, buy, sell]) => ({ terminal: byTid.get(tid), tid, buy, sell }))
    .sort((a, b) => (a.buy > 0 ? a.buy : Infinity) - (b.buy > 0 ? b.buy : Infinity));
}

/** location id -> cheapest buy price there for an item */
export function itemPlaces(offers: ItemOffer[]): Map<string, number> {
  const out = new Map<string, number>();
  for (const o of offers) {
    const at = o.terminal?.at;
    if (!at) continue;
    const v = o.buy > 0 ? o.buy : Infinity;
    out.set(at, Math.min(out.get(at) ?? Infinity, v));
  }
  return out;
}

/** "2026-11-15" from an ISO stamp */
export const snapDate = (iso?: string) => (iso ? iso.slice(0, 10) : "unknown date");

export const fmtAuec = (v: number | undefined) => (v == null || !isFinite(v) || v <= 0 ? "—" : `${Math.round(v).toLocaleString("en-US")} aUEC`);
