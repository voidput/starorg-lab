// Small parts every Blueprints view shows the same way: the award badge (how sure a contract awards a blueprint), the
// contract title (record name in mono when the game builds the title at run time), and the section heading of the
// detail and Plan panes. Words and tones from model.ts WHERE.
import type { ReactNode } from "react";
import type { Award } from "../contracts/data.ts";
import { Highlight } from "../ui/Highlight.tsx";
import { cn } from "../ui/tokens.ts";
import { awardLabel, contractTitle, whereInfo, whereOf, type Where, type WhereTone } from "./model.ts";
import type { BlueprintMission, BlueprintsData } from "../contracts/data.ts";

const TONE: Record<WhereTone, string> = {
  nominal: "border-nominal/45 bg-nominal/10 text-nominal-ink",
  info: "border-info/50 bg-info/10 text-info-ink",
  warning: "border-warning/45 bg-warning/10 text-warning-ink",
  neutral: "border-line bg-elevated/40 text-muted",
};
const DOT: Record<WhereTone, string> = { nominal: "bg-nominal", info: "bg-info", warning: "bg-warning", neutral: "bg-muted/70" };

/** CSS colour of a tone (the Plan's numbered best-bet marker) */
export const TONE_VAR: Record<WhereTone, string> = {
  nominal: "var(--color-nominal)", info: "var(--color-info)", warning: "var(--color-warning)", neutral: "var(--color-muted)",
};

/** an award's badge: "Guaranteed", "Pool · 1 of 13", "Chance · ≈2.8 %" (per run), or "No known mission" for none */
export function AwardBadge({ award, where, className }: { award: Award | null; where?: Where; className?: string }) {
  const w = whereInfo(where ?? whereOf(award));
  const label = award ? awardLabel(award) : w.label;
  const tip = award?.cls === "other" ? "On an outcome slot other than success (the files do not name it)" : w.tip;
  return (
    <span title={tip}
      className={cn("inline-flex h-5 shrink-0 items-center gap-1 rounded-[5px] border px-1.5 font-sans text-[11px] font-semibold leading-none whitespace-nowrap", TONE[w.tone], className)}>
      <span aria-hidden className={cn("h-1.5 w-1.5 shrink-0 rounded-full", DOT[w.tone])} />
      {label}
    </span>
  );
}

/** a dot in a Where-from tone (chips, summaries) */
export const WhereDot = ({ where, className }: { where: Where; className?: string }) =>
  <span aria-hidden className={cn("inline-block h-1.5 w-1.5 shrink-0 rounded-full", DOT[whereInfo(where).tone], className)} />;

/** a contract's title with the search marked; when the game builds the title at run time, a readable form of its
 *  record name in italics (the raw record name in the tooltip) */
export function ContractName({ m, d, q, className }: { m: BlueprintMission | undefined; d: BlueprintsData; q: string; className?: string }) {
  if (!m) return null;
  return (
    <span className={cn(!m.t && "italic", className)} title={m.t ? undefined : `Name derived from the record ${m.k}: the game builds the title at run time`}>
      <Highlight text={contractTitle(m, d)} q={q} />
    </span>
  );
}

/** a small caps heading with a rule after it (detail and Plan sections) */
export function PaneHeading({ id, children, extra }: { id?: string; children: ReactNode; extra?: ReactNode }) {
  return (
    <h3 id={id} className="m-0 flex items-center gap-2 font-orbitron text-[10.5px] font-bold uppercase tracking-[0.12em] text-muted">
      <span className="shrink-0">{children}</span>
      {extra !== undefined && <span className="shrink-0 font-sans text-xs font-normal normal-case tracking-normal">{extra}</span>}
      <span aria-hidden className="h-px min-w-4 flex-1 bg-line" />
    </h3>
  );
}

export const n = (x: number) => x.toLocaleString("en-US");
