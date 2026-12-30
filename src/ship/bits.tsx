// Small pieces of the ship pages: a link that stays on the page, figures with their place, lists of facts.
import type { MouseEvent, ReactNode } from "react";
import { k } from "../shared/format.ts";
import { shipPage } from "../shared/shipPage.ts";
import { Tag } from "../ui/Tag.tsx";
import { Tooltip } from "../ui/Tooltip.tsx";
import { cn } from "../ui/tokens.ts";
import { placeOf, type Metric, type Place, type ShipRow } from "./model.ts";

export const LINK = "text-accent-300 hover:underline";
export const Model = () => <Tag tone="warning" dashed className="px-1" title="the Lab's own sum or estimate, not a number of the game files">model</Tag>;

export function ordinal(n: number): string {
  const t = n % 100, u = n % 10;
  return `${n.toLocaleString("en-US")}${t > 10 && t < 14 ? "th" : u === 1 ? "st" : u === 2 ? "nd" : u === 3 ? "rd" : "th"}`;
}
/** whole numbers in full up to 9,999, then 12.5k; speeds and rates always in full */
export const figure = (m: Metric, v: number) => `${m.unit?.trim() === "km/s" || Math.abs(v) < 10000 ? Math.round(v).toLocaleString("en-US") : k(v)}${m.unit ?? ""}`;

/** a ship's page: opens in place on a plain click, a normal link otherwise */
export function ShipLink({ r, channel, onOpen, className, children }: { r: ShipRow; channel: string; onOpen: (id: string) => void; className?: string; children?: ReactNode }) {
  const click = (e: MouseEvent) => {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    onOpen(r.id);
  };
  return <a href={shipPage(r.id, channel)} onClick={click} className={className ?? LINK}>{children ?? r.name}</a>;
}

const tone = (p: Place) => (p.share >= 0.75 ? "bg-nominal" : p.share <= 0.25 ? "bg-warning" : "bg-accent");
/** one figure: name, value, and a bar for how many of the other ships it equals or beats */
export function FigureRow({ m, r, peers }: { m: Metric; r: ShipRow; peers: ShipRow[] }) {
  const p = placeOf(m, r, peers);
  return (
    <li className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-3 gap-y-1 border-b border-line-soft py-2 last:border-b-0">
      <span className="flex min-w-0 flex-wrap items-center gap-x-1.5 text-[13px] text-muted">
        <Tooltip content={m.help} tapToggle><button type="button" className="cursor-help text-left underline decoration-dotted decoration-line underline-offset-4 hover:text-fg">{m.label}</button></Tooltip>
        {m.model && <Model />}
      </span>
      <span className="font-mono text-sm font-semibold tabular-nums text-fg">{p ? figure(m, p.value) : <span className="font-normal text-muted">none</span>}</span>
      {p && (
        <span className="col-span-2 flex items-center gap-3">
          <span aria-hidden className="ship-meter h-1.5 min-w-0 flex-1 bg-line"><span className={cn("block h-full", tone(p))} style={{ width: `${Math.max(1, Math.round(p.share * 20)) * 5}%` }} /></span>
          <span className="w-24 shrink-0 text-right font-mono text-[11px] tabular-nums text-muted">{ordinal(p.place)} of {p.of}</span>
        </span>
      )}
    </li>
  );
}

/** label / value lines */
export function Facts({ items }: { items: ([ReactNode, ReactNode] | null | false | undefined | 0 | "")[] }) {
  const rows = items.filter((x): x is [ReactNode, ReactNode] => Array.isArray(x));
  return (
    <dl className="m-0 text-sm">
      {rows.map(([a, b], i) => (
        <div key={i} className="flex items-baseline justify-between gap-4 border-b border-line-soft py-1.5 last:border-b-0">
          <dt className="min-w-0 text-[13px] text-muted">{a}</dt>
          <dd className="m-0 min-w-0 text-right font-mono text-[13px] tabular-nums text-fg">{b}</dd>
        </div>
      ))}
    </dl>
  );
}
