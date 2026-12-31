// Small parts the trade page's list and its route view share.
import type { ReactNode } from "react";
import { Button } from "../ui/Button.tsx";
import { Tag } from "../ui/Tag.tsx";
import { age, fmtTime, num, perHour, riskOf, RISK_LABEL, STALE_DAYS, type Basis, type Risk, type Route, type Sort } from "./model.ts";

/** a colour per commodity of a mixed load (MAX_PARTS of them), the theme's chart colours as hex: three.js reads no CSS variables */
const TINTS = ["#3cc8ff", "#ffd166", "#06d6a0", "#fb8500", "#c77dff", "#ffafcc", "#5b8cff", "#b8e04a", "#e07bb5", "#8ce8e0", "#d9a066", "#b5bdd6"];
const own = (name: string) => { let h = 7; for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0; return h % TINTS.length; };
/** a commodity's colour, the same in every row. Two of one load that share a colour: the later one by name takes the next free */
export function tintsOf(names: string[]): Record<string, string> {
  const out: Record<string, string> = {}, used = new Set<number>();
  for (const n of [...new Set(names)].sort()) {
    let k = own(n);
    while (used.has(k) && used.size < TINTS.length) k = (k + 1) % TINTS.length;
    used.add(k); out[n] = TINTS[k];
  }
  return out;
}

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
/** the same reasons as marks of a word or two, for a row */
export const riskMarks = (x: Risky): { mark: string; why: string }[] => [
  x.low <= 0 && { mark: "can lose", why: "Loses at the month's worst prices" },
  x.low > 0 && x.low / Math.max(x.mean, 1) < 0.75 && { mark: "prices swing", why: "The month's worst prices pay under three quarters of the mean" },
  x.lawless && { mark: "Pyro", why: "An end is in Pyro, which has no law: other players can attack without a crime stat" },
  !!x.jumps && { mark: `${x.jumps} jump${x.jumps === 1 ? "" : "s"}`, why: "Through a jump point to another system" },
  x.unsure && { mark: "demand ?", why: "No demand reported at a buyer: it may not take the whole load. The larger the load, the more the score is cut" },
  x.thin && { mark: "thin prices", why: "One price all month at both ends, or a report over a month old. The score is cut by a fifth" },
].filter((m) => typeof m === "object");
/** a badge only where a route stands out, for better or worse: nearly every route is in between, and its reasons say more */
export function RiskBadge({ x }: { x: Risky }) {
  const risk = riskOf(x);
  return <>{risk !== "medium" && <Tag tone={RISK_TONE[risk]} title={riskWhy(x).join(". ")}>{RISK_LABEL[risk]} risk</Tag>}
    {x.pvp && <Tag tone="critical" title="Players report heavy PvP at a place of this run. The score is halved.">PvP</Tag>}</>;
}
export function RiskTag({ x }: { x: Risky }) {
  const marks = riskMarks(x);
  return <span className="inline-flex flex-wrap items-center gap-x-1.5 gap-y-1"><RiskBadge x={x} />
    {marks.length > 0 && <span className="text-xs text-muted">{marks.map((m, i) => <span key={m.mark} title={m.why}>{i > 0 && " · "}{m.mark}</span>)}</span>}</span>;
}
/** what the marks mean, for a screen with no pointer to hover with */
export const MarksHelp = () => (
  <details className="mt-3 text-xs text-muted">
    <summary className="w-fit cursor-pointer rounded hover:text-fg pointer-coarse:py-3">What the marks mean</summary>
    <dl className="m-0 mt-1.5 grid max-w-[75ch] grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1">
      {[["low / high risk", "The worst prices still pay three quarters of the mean with nothing else against it / a loss, under 40 % of the mean, or a known PvP spot. No badge: in between."],
        ["Pyro", "No law there: other players can attack without a crime stat."], ["1 jump", "Through a jump point to another system."],
        ["demand ?", "Nobody reported how much the buyer takes. It may not take a large load."], ["thin prices", "One price all month, or a report over a month old: less to go by."],
        ["prices swing", "The month's worst prices pay under three quarters of the mean."], ["can lose", "Loses money at the month's worst prices."]].map(([k, v]) => <div key={k} className="contents"><dt className="font-medium text-fg">{k}</dt><dd className="m-0">{v}</dd></div>)}
    </dl>
  </details>
);

/** the figures of a round on one line, what the list is ranked by first and largest */
export function Figures({ x, by, dist }: { x: { profit: number; low: number; high: number; cost: number; secs?: number }; by: Sort; dist: string }) {
  type Key = "profit" | "hour" | "margin";
  const lead: Key = by === "hour" || by === "margin" ? by : "profit";
  const keys: Key[] = [lead, ...(["profit", "hour"] as Key[]).filter((k) => k !== lead)];
  const all: Record<Key, { v: string; l: string; tip: string; more?: ReactNode }> = {
    profit: { v: short(x.profit), l: "profit", tip: "Profit of one round, and what the month's best prices would pay", more: <span className="text-xs text-muted">({rangeText(x)})</span> },
    hour: { v: hourText(x.profit, x.secs), l: "an hour", tip: "Profit over the time of the round" },
    margin: { v: percent(x.cost > 0 ? x.profit / x.cost : undefined), l: "margin", tip: MARGIN_TIP },
  };
  return (
    <span className="ml-auto flex flex-wrap items-baseline gap-x-4 gap-y-1 font-mono text-sm tabular-nums">
      {keys.map((k) => (
        <span key={k} title={all[k].tip}><span className={k === lead ? "text-lg font-semibold text-nominal-ink" : ""}>{all[k].v}</span> <span className="font-sans text-xs text-muted">{all[k].l}</span>{all[k].more && <> {all[k].more}</>}</span>
      ))}
      <span title={`One round: ${dist}`}>{fmtTime(x.secs)}</span>
      <span className="text-muted" title="The most money tied up in goods at once: what you need to start">needs {short(x.cost)}</span>
    </span>
  );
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
