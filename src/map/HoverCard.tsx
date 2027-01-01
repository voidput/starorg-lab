// Hover card over a place on either canvas: the short version of the detail panel, so a sweep of the mouse
// answers "what's here" (refinery, cargo, hangars, ores, terminals) without clicking each dot.
import type { Index } from "./data.ts";
import { KIND_LABEL } from "./Details.tsx";
import { hoverInfo } from "./hover.ts";
import { Tag } from "../ui/Tag.tsx";

const ZONE = { arm: "armistice", mon: "monitored", jam: "jammed" } as const;
const MAX_AM = 9, MAX_ORE = 6;

export function HoverCard({ ix, id }: { ix: Index; id: string }) {
  const h = hoverInfo(ix, id);
  if (!h) return null;
  const empty = !h.amenities.length && !h.ores.length && !h.terms.length && !h.site;
  return (
    <div className="w-max max-w-[19rem] rounded-md border border-line bg-card/95 px-2.5 py-2 text-xs shadow-lg backdrop-blur-sm">
      <div className="flex flex-wrap items-center gap-1">
        <Tag tone="info">{ix.byId.get(id)?.pt ? "Waypoint" : h.site?.what ?? KIND_LABEL[h.kind]}</Tag>
        {h.site?.guildHall && <Tag tone="orange">guild hall</Tag>}
        {h.site?.armistice && <Tag tone="nominal">armistice</Tag>}
        {!!h.site?.comps && <Tag tone="info">{h.site.comps} component slots</Tag>}
        {h.refinery && <Tag tone="orange">refinery</Tag>}
        {h.zones.map((z) => <Tag key={z} tone={z === "jam" ? "critical" : z === "arm" ? "nominal" : "neutral"}>{ZONE[z]}</Tag>)}
        {h.hidden && <Tag dashed>hidden in game</Tag>}
      </div>
      <p className="m-0 mt-1 text-sm font-semibold text-fg">{h.name}</p>
      {h.where && <p className="m-0 text-muted">{h.where}{h.site?.where ? ` › ${h.site.where}` : ""}</p>}
      {h.site && (h.site.pad || h.site.tiles > 0) && (
        <p className="m-0 mt-1 text-fg/90">{h.site.pad ? `Pad up to ${h.site.pad} m` : ""}{h.site.pad && h.site.tiles ? " · " : ""}{h.site.tiles ? `${h.site.tiles} tiles` : ""}</p>
      )}
      {h.amenities.length > 0 && (
        <p className="m-0 mt-1.5 text-fg/90"><span className="text-muted">Has </span>{h.amenities.slice(0, MAX_AM).join(" · ")}{h.amenities.length > MAX_AM && <span className="text-muted"> +{h.amenities.length - MAX_AM}</span>}</p>
      )}
      {h.ores.length > 0 && (
        <p className="m-0 mt-1 text-fg/90"><span className="text-muted">Ores </span>{h.ores.slice(0, MAX_ORE).join(" · ")}{h.ores.length > MAX_ORE && <span className="text-muted"> +{h.ores.length - MAX_ORE}</span>}</p>
      )}
      {h.terms.length > 0 && <p className="m-0 mt-1 text-fg/90"><span className="text-muted">Terminals (UEX) </span>{h.terms.join(" · ")}</p>}
      {empty && h.kids > 0 && <p className="m-0 mt-1 text-muted">{h.kids} place{h.kids === 1 ? "" : "s"} inside / around</p>}
      <p className="m-0 mt-1.5 text-[11px] text-muted">Click for details{h.site?.tiles ? " and the site plan" : ""}{h.kind === "planet" || h.kind === "moon" ? " · double-click for the surface" : ""}</p>
    </div>
  );
}

/** where the card sits: beside the place, on the side of the canvas with room */
export function tipStyle(x: number, y: number, w: number, h: number) {
  return { left: x, top: y, transform: `translate(${x > w * 0.55 ? "calc(-100% - 14px)" : "14px"}, ${y > h * 0.55 ? "calc(-100% - 14px)" : "14px"})` };
}
