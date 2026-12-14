// Small page-local pieces: the model-choice marker and the number formats of the kit page.
import type { ReactNode } from "react";
import { Badge } from "../ui/Badge.tsx";
import { Tooltip } from "../ui/Tooltip.tsx";

/** Marks a figure that depends on a model choice (same warning badge as TTK's "hypothesis" tag). `m` = the
 *  choice's number in fps-kit-lab.md, explained under How it is counted. Record values carry no mark. */
export const ModelMark = ({ m, tip }: { m: string; tip: ReactNode }) => (
  <Tooltip content={tip} tapToggle>
    <button type="button" className="touch-target inline-flex align-middle" aria-label={`Model choice ${m}`}>
      <Badge variant="warning">model {m}</Badge>
    </button>
  </Tooltip>
);

/** share let through: 0.57 -> "57%", 0.125 -> "12.5%" (one decimal at most) */
export const thru = (p: number) => `${+(p * 100).toFixed(1)}%`;
/** a record number as the data has it, trimmed to 2 decimals */
export const n2 = (v: number | null | undefined) => (v == null ? "—" : String(+v.toFixed(2)));
/** whole numbers with thousands separators */
export const int = (v: number | null | undefined) => (v == null ? "—" : Math.round(v).toLocaleString("en-US"));
