// Build -> Time to kill build. The guns the build fits (resolve), per station, then the same grouping TTK uses for a
// stock ship (stockRows: pilot / gunner seats / AI turrets). Crew and fight settings (n, gunners, pilot, salvo, mult)
// stay TTK's own. A stock build gives exactly TTK's stock rows.
import type { TtkData, TtkShip } from "../ttkmodel.ts";
import { stockRows, type Build, type DataSets } from "../ttk/state.ts";
import { isStock, normalizeBuild } from "./codec.ts";
import { resolve, type Resolved } from "./resolve.ts";
import type { BuildV1, LoadoutData } from "./schema.ts";

/** The TTK ship with its guns (and stations' guns) replaced by what the resolved build fits. */
export function shipWithGuns(s: TtkShip, r: Resolved): TtkShip {
  const guns: { id: string; count: number }[] = [];
  const byStation = new Map<string, { id: string; count: number }[]>();
  const add = (list: { id: string; count: number }[], id: string, n: number) => { const h = list.find((g) => g.id === id); if (h) h.count += n; else list.push({ id, count: n }); };
  for (const x of r.rows) {
    if (x.cat !== "gun" || !x.on || !x.item) continue;
    add(guns, x.item, x.count);
    const st = x.slot.station ?? "";
    if (!byStation.has(st)) byStation.set(st, []);
    add(byStation.get(st)!, x.item, x.count);
  }
  if (!s.stations?.length) return { ...s, guns };
  const stations = s.stations.map((x) => ({ ...x, guns: byStation.get(x.port) ?? [] })).filter((x) => x.guns.length);
  return { ...s, guns, stations };
}

/** A build as a TTK Build (null when its channel or ship is not in the TTK data). `LD` = loadout data per channel; without
 *  it (or for a stock build) the ship's stock guns are used. The build rides along as `ref`. */
export function toTtkBuild(DS: DataSets, b: BuildV1, LD?: Record<string, LoadoutData | undefined>): Build | null {
  return toTtkBuildNoted(DS, b, LD).build;
}

/** toTtkBuild plus what it could not apply, in words for the page: overrides dropped (item not in this game data) or
 *  rejected (wrong size, locked slot), or every override when the channel's loadout data is missing (stock guns used). */
export function toTtkBuildNoted(DS: DataSets, b: BuildV1, LD?: Record<string, LoadoutData | undefined>): { build: Build | null; notes: string[] } {
  const d: TtkData | undefined = DS[b.ch];
  const s = d?.ships.find((x) => x.id === b.ship);
  if (!d || !s) return { build: null, notes: [] };
  const L = LD?.[b.ch];
  const r = L && !isStock(b) ? resolve({ L, T: d }, b) : null;
  // only gun slots reach TTK; overrides elsewhere are the workbench's business
  const gun = (k: string) => k.startsWith("gun:");
  const notes: string[] = [];
  const gunChange = Object.keys(b.slots ?? {}).some(gun) || (b.off ?? []).some(gun);
  if (gunChange && !r) notes.push(`${s.name}: the ${b.ch.toUpperCase()} loadout data did not load (or lacks this ship), so its stock guns are used.`);
  if (r) {
    for (const x of r.dropped) if (gun(x.key)) notes.push(`${s.name}: ${x.item} is not in this game data; ${x.key} keeps its stock gun.`);
    for (const x of r.rejected) if (gun(x.key)) notes.push(`${s.name}: ${x.item ?? "empty"} in ${x.key} was not applied (${x.why}).`);
  }
  return { build: { ch: b.ch, stock: s.name, rows: stockRows(d, r ? shipWithGuns(s, r) : s), salvo: 0, ref: normalizeBuild(b) }, notes };
}
