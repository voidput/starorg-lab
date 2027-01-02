// Where ship parts and ships are sold or rented: public/shops.json (scripts/build_shops.py), prices players reported
// to UEX on LIVE. Not game data.
import { useEffect, useState } from "react";

/** shop index, aUEC, day of the last report (YYYY-MM-DD) */
type RawOffer = [number, number, string];
export interface ShopsData {
  source: string; fetched: string;
  /** shop, place, system, map place id */
  shops: [string, string, string, string | null][];
  items: Record<string, RawOffer[]>;
  ships: Record<string, { buy?: RawOffer[]; rent?: RawOffer[] }>;
}
export interface Offer { shop: string; place: string; sys: string; at: string | null; price: number; day: string }

export function isShopsData(j: unknown): j is ShopsData {
  const d = j as ShopsData | null;
  return !!d && typeof d === "object" && typeof d.fetched === "string" && Array.isArray(d.shops) && !!d.items && !!d.ships;
}
/** offers of one list, cheapest first */
export function offersOf(d: ShopsData | null | undefined, raw: RawOffer[] | undefined): Offer[] {
  if (!d || !Array.isArray(raw)) return [];
  return raw.flatMap(([i, price, day]) => { const s = d.shops[i]; return s ? [{ shop: s[0], place: s[1], sys: s[2], at: s[3], price, day }] : []; })
    .sort((a, b) => a.price - b.price);
}
/** a report this much older than the snapshot is marked old */
const OLD_DAYS = 90;
export const isOld = (day: string, fetched: string): boolean => !day || Date.parse(fetched) - Date.parse(day) > OLD_DAYS * 864e5;
export const aUEC = (v: number): string => v.toLocaleString("en-US");
export const placeHref = (o: Offer): string | null => (o.at ? `./map.html?channel=live&sys=${o.sys}&sel=${encodeURIComponent(o.at)}` : null);

/** the price list; null while loading or when it did not load (pages stand without it) */
export function useShops(): ShopsData | null {
  const [data, setData] = useState<ShopsData | null>(null);
  useEffect(() => {
    const ctl = new AbortController();
    fetch(`${import.meta.env.BASE_URL}shops.json`, { signal: ctl.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((j: unknown) => { if (!ctl.signal.aborted && isShopsData(j)) setData(j); })
      .catch(() => { /* no prices: the page leaves them out */ });
    return () => ctl.abort();
  }, []);
  return data;
}
