// How sure a contract is to award a blueprint, as a round badge with an icon (never colour alone), in the Blueprints
// page's words: Guaranteed, From a pool, By chance (and Other outcome for a pool on a non-success slot). After the
// StarOrg Codex AwardBadge. The dot variant is the compact one for table cells and chip-sized places.
import { Check, CircleDashed, CircleDot, Percent } from "lucide-react";
import type { AwardClass } from "../contracts/data.ts";
import { cn } from "../ui/tokens.ts";
import { AWARD_LABEL } from "./model.ts";

const CLS: Record<AwardClass, string> = {
  sure: "border-chart-6/50 bg-chart-6/10 text-chart-6",
  pool: "border-info/50 bg-info/10 text-info-ink",
  chance: "border-warning/50 bg-warning/10 text-warning-ink",
  other: "border-dashed border-line text-muted font-normal",
};
const DOT: Record<AwardClass, string> = { sure: "bg-chart-6", pool: "bg-info", chance: "bg-warning", other: "border border-dashed border-muted" };
const HINT: Record<AwardClass, string> = {
  sure: "Guaranteed: every completion awards it (a pool at 100 % holding only this blueprint)",
  pool: "From a pool: every completion awards one blueprint of a pool it is in",
  chance: "By chance: only some completions award it",
  other: "On an outcome slot other than success",
};

export function AwardIcon({ cls, className }: { cls: AwardClass; className?: string }) {
  const c = cn("h-3 w-3 shrink-0", className);
  return cls === "sure" ? <Check aria-hidden strokeWidth={3} className={c} /> : cls === "pool" ? <CircleDot aria-hidden className={c} />
    : cls === "chance" ? <Percent aria-hidden className={c} /> : <CircleDashed aria-hidden className={c} />;
}

/** round badge: icon + label (+ detail such as "1 of 13") */
export function AwardBadge({ cls, detail, className }: { cls: AwardClass; detail?: string; className?: string }) {
  return (
    <span title={HINT[cls]} className={cn("inline-flex h-5 shrink-0 items-center gap-1 rounded-full border px-2 text-[11px] font-semibold whitespace-nowrap", CLS[cls], className)}>
      <AwardIcon cls={cls} />
      {AWARD_LABEL[cls]}{detail && <span className="font-normal opacity-80">· {detail}</span>}
    </span>
  );
}

/** a coloured dot for the surest award (dense cells); the text sits beside it */
export const AwardDot = ({ cls }: { cls: AwardClass }) => <span aria-hidden className={cn("inline-block h-[7px] w-[7px] shrink-0 rounded-full", DOT[cls])} />;
export const awardHint = (cls: AwardClass) => HINT[cls];
