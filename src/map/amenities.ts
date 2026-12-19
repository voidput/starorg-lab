// Amenity finder: the game star map's amenity flags per place (freight elevator, loading dock, refinery, hangars,
// shops, clinics, ...). Game files, not UEX. Pure (tests/map_data.test.ts).
import type { Index, Loc } from "./data.ts";

/** URL-safe id of an amenity name: "Commodity Trading - Loading Dock" -> "commodity-trading-loading-dock" */
export const amenityId = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

/** rail groups, first match wins; anything a new build adds falls into the last one */
const GROUPS: { label: string; re: RegExp }[] = [
  { label: "Cargo & refining", re: /Commodity Trading|Refinery/ },
  { label: "Ship & vehicle", re: /Hangar|Landing Pad|Docking|Garage|Vehicle Services/ },
  { label: "Shops", re: /Buy|Rent/ },
  { label: "Medical & food", re: /Clinic|Hospital|Food/ },
  { label: "Other", re: /./ },
];

export interface AmenityOpt { id: string; label: string; /** places with it, all systems */ n: number }

/** amenities of this bake grouped for the rail, with how many places carry each */
export function amenityGroups(ix: Index): { label: string; opts: AmenityOpt[] }[] {
  const n = new Map<number, number>();
  for (const l of ix.D.locations) for (const a of l.am ?? []) n.set(a, (n.get(a) ?? 0) + 1);
  const out = GROUPS.map((g) => ({ label: g.label, opts: [] as AmenityOpt[] }));
  ix.D.amenities.forEach((name, i) => {
    if (!n.get(i)) return;
    out[GROUPS.findIndex((g) => g.re.test(name))].opts.push({ id: amenityId(name), label: name, n: n.get(i)! });
  });
  for (const g of out) g.opts.sort((a, b) => a.label.localeCompare(b.label, "en", { numeric: true }));
  return out.filter((g) => g.opts.length);
}

/** amenity ids this bake knows */
export const amenityIds = (ix: Index) => new Set(ix.D.amenities.map(amenityId));

export const amenityLabel = (ix: Index, id: string) => ix.D.amenities.find((a) => amenityId(a) === id) ?? id;

/** places carrying every one of `ids` (all systems); none picked = none */
export function placesWithAmenities(ix: Index, ids: string[]): Loc[] {
  const want = ids.map((id) => ix.D.amenities.findIndex((a) => amenityId(a) === id));
  if (!want.length || want.includes(-1)) return [];
  return ix.D.locations.filter((l) => l.am && want.every((w) => l.am!.includes(w)));
}

/** "Commodity Trading - Freight Elevator" -> "Freight Elevator": the short name chips and the hover card use */
export const amenityShort = (name: string) => name.replace(/^Commodity Trading - /, "");

/** the amenities people look for first, in this order (rail quick picks); the full list sits under them */
const QUICK = ["Refinery", "Commodity Trading - Freight Elevator", "Commodity Trading - Loading Dock", "Clinic", "Hospital", "Docking", "Hangar XL", "Food Court"];

/** quick picks this bake actually has, with place counts */
export function quickAmenities(ix: Index): AmenityOpt[] {
  const all = new Map(amenityGroups(ix).flatMap((g) => g.opts).map((o) => [o.label, o]));
  return QUICK.flatMap((n) => { const o = all.get(n); return o ? [{ ...o, label: amenityShort(n) }] : []; });
}

/** a place's amenity names, most looked-for group first (cargo & refining, ships, shops, medical) */
export function amenitiesOf(ix: Index, l: Loc): string[] {
  const rank = (n: string) => GROUPS.findIndex((g) => g.re.test(n));
  return (l.am ?? []).map((a) => ix.D.amenities[a]).filter((n): n is string => typeof n === "string")
    .sort((a, b) => rank(a) - rank(b) || a.localeCompare(b, "en", { numeric: true }));
}
