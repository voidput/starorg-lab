// Rail block of the surface view for a body with a ground map: terrain / geology toggles and the geology legend
// (share of the body, the ores that spawn on each rock type).
import { Checkbox, SectionHeading } from "../ui/index.ts";
import type { Mining, Provider } from "./data.ts";
import { groundLabel } from "./mining.ts";
import { GROUND, type GroundId } from "./state.ts";
import { GEO_COLORS, geoName, oreGeology, oreOffMap, type ZoneBody } from "./zones.ts";

export function GroundPanel({ body, zone, providers, ores, zn, onZn, ore }: {
  body: string;
  zone: ZoneBody;
  providers: Provider[];
  ores: Mining["ores"];
  zn: GroundId[];
  onZn(next: GroundId[]): void;
  /** the ore the mining finder is on ("" none) */
  ore: string;
}) {
  const on = new Set(zn);
  const byOre = oreGeology(zone, providers), off = oreOffMap(zone, providers);
  const name = (k: string) => ores?.[k]?.n ?? k;
  const oresOf = (i: number) => [...byOre].filter(([, s]) => s.has(i)).map(([k]) => name(k)).sort((a, b) => a.localeCompare(b));
  const hot = ore ? byOre.get(ore) : undefined;
  const offList = [...off].filter(([k]) => !byOre.has(k)).map(([k, g]) => `${name(k)} (${[...g].map(groundLabel).join(", ")})`).sort((a, b) => a.localeCompare(b));
  return (
    <fieldset className="m-0 min-w-0 border-0 p-0">
      <legend className="mb-1 p-0"><SectionHeading as="h2" className="mb-0">Ground · {body}</SectionHeading></legend>
      <div className="flex flex-col">
        {GROUND.map((g) => (
          <Checkbox key={g.id} checked={on.has(g.id) || (g.id === "geo" && !!hot)} disabled={g.id === "geo" && !!hot}
            onCheckedChange={(v) => onZn(v ? [...zn.filter((x) => x !== g.id), g.id] : zn.filter((x) => x !== g.id))} label={g.label} />
        ))}
      </div>
      <ul className="m-0 mt-1 flex list-none flex-col gap-1 p-0 text-xs">
        {zone.geo.map((g, i) => {
          const list = oresOf(i);
          return (
            <li key={g.k} className={`flex gap-2 ${hot && !hot.has(i) ? "opacity-45" : ""}`}>
              <i aria-hidden className="mt-0.5 inline-block h-3 w-3 shrink-0 rounded-sm" style={{ background: `var(${GEO_COLORS[i % GEO_COLORS.length]})` }} />
              <span className="min-w-0">
                <span className="text-fg">{geoName(g.k)}</span> <span className="font-mono text-muted tabular-nums">{(g.share * 100).toFixed(g.share < 0.1 ? 1 : 0)}%</span>
                <span className="block text-muted">{list.length ? list.join(", ") : "no ore tied to it"}</span>
              </span>
            </li>
          );
        })}
      </ul>
      {hot && <p className="m-0 mt-1 text-xs text-muted">{name(ore)}: the coloured rock is where it can spawn.</p>}
      {ore && !hot && off.has(ore) && <p className="m-0 mt-1 text-xs text-muted">{name(ore)} follows {[...off.get(ore)!].map(groundLabel).join(", ")}: soil and plant cover have no map in the files.</p>}
      {offList.length > 0 && (
        <details className="mt-1 text-xs text-muted">
          <summary className="cursor-pointer">Not on this map ({offList.length})</summary>
          <p className="m-0 mt-1">Tied to soil or plant cover, which the files give no map of: {offList.join("; ")}.</p>
        </details>
      )}
    </fieldset>
  );
}
