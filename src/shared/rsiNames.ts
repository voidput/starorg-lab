// The RSI site's ship names -> the Lab's record ids. Ship pages (resolveShip) and the "My ships" list use the same rules.
import { matchFleet } from "../trade/fleet.ts";

export interface Named { id: string; name: string }
/** names the shared matcher (../trade/fleet.ts) does not reach, letters and digits only -> record id */
const RSI_NAMES: Record<string, string> = {
  aresion: "CRUS_Starfighter_Ion", aresinferno: "CRUS_Starfighter_Inferno", f7cmsuperhornetheartseekermki: "ANVL_Hornet_F7CM_Heartseeker", mpuvtractor: "ARGO_MPUV_1T", dragonflyblack: "DRAK_Dragonfly", pirategladius: "AEGS_Gladius_PIR",
  m50: "ORIG_m50", c8rpisces: "ANVL_C8R_Pisces",
};
/** a paint, reward or event version of another ship */
export const isSpecial = (id: string, name = "") => /_(Collector|Exec)(_|$)/i.test(id)
  || /\b(Wikelo|PYAM|Teach's|Dunlevy|CitizenCon)\b|\((GS|TSG|BALLISTIC|S3 Bombs)\)| Alliance$/i.test(name);

/** the id a name means among `ships`: the extra names first, then the matcher; undefined = none of them */
export function idOfName(ships: Named[], name: string, code = ""): string | undefined {
  const also = RSI_NAMES[name.toLowerCase().replace(/[^a-z0-9]/g, "")];
  if (also && ships.some((s) => s.id === also)) return also;
  // plain hulls before special editions, so a name both could mean is the hull
  return matchFleet([{ name, code }], [...ships.filter((s) => !isSpecial(s.id, s.name)), ...ships.filter((s) => isSpecial(s.id, s.name))]).ids[0];
}
