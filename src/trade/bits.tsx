// Small parts the trade page's list and its route view share.
import { Button } from "../ui/Button.tsx";
import { Tag } from "../ui/Tag.tsx";
import { age, num, perHour, riskOf, RISK_LABEL, STALE_DAYS, type Basis, type Risk, type Route } from "./model.ts";

/** a colour per commodity of a mixed load (MAX_PARTS of them), the theme's chart colours as hex: three.js reads no CSS variables */
export const PART_COLOR = ["#3cc8ff", "#ffd166", "#06d6a0", "#fb8500", "#c77dff", "#ffafcc"];

export const signed = (v: number) => `${v < 0 ? "−" : ""}${num(Math.abs(v))}`;
/** "1.22 M", "675 k", "840": a figure to compare at a glance; the exact one is in its title */
export function short(v: number): string {
  const a = Math.abs(v), s = v < 0 ? "−" : "";
  return a >= 999_500 ? `${s}${(a / 1e6).toFixed(a >= 99.95e6 ? 0 : a >= 9.995e6 ? 1 : 2)} M` : a >= 1000 ? `${s}${Math.round(a / 1000)} k` : `${s}${Math.round(a)}`;
}
/** what stands under a profit: the month's worst to best, or how much more the best prices pay when the profit is the worst case already */
export const rangeText = (x: { profit: number; low: number; high: number }) => (x.low === x.high ? "one price" : short(x.low) === short(x.high) ? "hardly varies" : Math.abs(x.profit - x.low) < 1 ? `up to ${short(x.high)}` : `${short(x.low)} – ${short(x.high)}`);
export const hourText = (profit: number, secs: number | undefined) => { const h = perHour(profit, secs); return h === undefined ? "—" : short(h); };
export const MARGIN_TIP = "Margin: profit as a share of the money invested in the load";
export const percent = (v: number | undefined) => (v === undefined ? "—" : `${v < 0 ? "−" : ""}${(Math.abs(v) * 100).toFixed(Math.abs(v) < 0.0995 ? 1 : 0)} %`);
export const dayText = (day: string, now: Date) => {
  const a = age(day, now);
  return a === undefined ? "no date" : a === 0 ? "today" : a === 1 ? "1 day" : `${a} days`;
};
/** the oldest report a route rests on */
export const older = (r: Route) => (r.parts ?? [r]).flatMap((p) => [p.buy.day, p.sell.day]).filter(Boolean).sort()[0] ?? "";
export const isOld = (day: string, now: Date) => (age(day, now) ?? 0) > STALE_DAYS;

export const BASIS_TIP: Record<Basis, string> = {
  low: "Pay the month's highest price, get its lowest: what the run pays when the terminals are against you",
  mean: "The month's mean price at both ends", high: "Pay the month's lowest price, get its highest", last: "The price of the last report at both ends",
};
const RISK_TONE: Record<Risk, "nominal" | "warning" | "critical"> = { low: "nominal", medium: "warning", high: "critical" };
type Risky = { low: number; mean: number; jumps?: number; thin?: boolean; unsure?: boolean; pvp?: boolean; lawless?: boolean };
/** the reasons behind a risk, as short sentences */
export const riskWhy = (x: Risky): string[] => [
  x.pvp ? "Players report heavy PvP at a place of this run" : "",
  x.lawless ? "Pyro has no law: other players can attack without a crime stat" : "",
  x.low <= 0 ? "Loses at the month's worst prices" : x.thin && x.low === x.mean ? "" : `The month's worst prices pay ${Math.round((x.low / Math.max(x.mean, 1)) * 100)} % of the mean`,
  x.jumps ? `${x.jumps} jump${x.jumps === 1 ? "" : "s"} to another system` : "",
  x.unsure ? "A buyer has no demand reported: it may not take the whole load" : "",
  x.thin ? "Thin prices: one price all month, or a report over a month old" : "",
].filter(Boolean);
export function RiskTag({ x }: { x: Risky }) {
  const risk = riskOf(x);
  return <span className="inline-flex flex-wrap gap-1">
    <Tag tone={RISK_TONE[risk]} title={riskWhy(x).join(". ")}>{RISK_LABEL[risk]} risk</Tag>
    {x.pvp && <Tag tone="critical" title="Players report heavy PvP at a place of this run. The score is halved.">PvP</Tag>}
    {x.unsure && <Tag title="No demand reported at a buyer of this load: UEX has the price but not how much it takes. The score is cut by a fifth.">demand ?</Tag>}
    {x.thin && <Tag title="One price reported all month at both ends (a single report or a steady price: the data cannot tell), or a report over a month old. The score is cut by a fifth.">thin</Tag>}
  </span>;
}

/** previous and next under a list shown in pages; nothing when one page holds it all */
export function Pager({ page, pages, total, what, onPage }: { page: number; pages: number; total: number; what: string; onPage: (p: number) => void }) {
  if (pages < 2) return null;
  return (
    <nav aria-label={`Pages of ${what}`} className="mt-3 flex items-center justify-center gap-3 text-sm">
      <Button disabled={page === 0} onClick={() => onPage(page - 1)}>Previous</Button>
      <span aria-live="polite" className="font-mono text-xs text-muted tabular-nums">{page + 1} / {pages}<span className="font-sans"> · {total} {what}</span></span>
      <Button disabled={page >= pages - 1} onClick={() => onPage(page + 1)}>Next</Button>
    </nav>
  );
}
