// Small parts the Snares panels share, on the lab kit's tokens.
import { Checkbox } from "../ui/Checkbox.tsx";
import { X } from "lucide-react";
import type { ReactNode } from "react";

import { cn } from "../ui/tokens.ts";
import { KIND_COLOR } from "./kinds";
import type { BodyKind } from "./lib/types";

/** Coloured dot for a kind of place, the same colour the map draws it in. */
export const KindDot = ({ kind }: { kind: BodyKind }) => (
  <span aria-hidden className="inline-block h-2 w-2 shrink-0 rounded-full" style={{ background: KIND_COLOR[kind] }} />
);

/** One panel section: Orbitron eyebrow, then its content. */
export function PanelSection({ title, children, className }: { title?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cn("border-b border-line-soft px-3.5 py-3.5 last:border-b-0", className)}>
      {title && <h2 className="mb-2.5 font-orbitron text-xs font-bold uppercase tracking-[0.16em] text-muted">{title}</h2>}
      {children}
    </section>
  );
}

/** Label over a control group (not tied to one input). */
export const FieldLabel = ({ children, title, htmlFor }: { children: ReactNode; title?: string; htmlFor?: string }) => (
  <label htmlFor={htmlFor} title={title} className={cn("mt-3.5 mb-1.5 block text-xs font-medium text-muted first:mt-0", title && "underline decoration-dotted underline-offset-2")}>
    {children}
  </label>
);

/** Muted explanatory text. */
export const Note = ({ children, className, role }: { children: ReactNode; className?: string; role?: string }) => (
  <p role={role} className={cn("mt-2 mb-0 text-xs leading-relaxed text-muted [&_b]:font-semibold [&_b]:text-fg", className)}>{children}</p>
);

/** Amber callout: something the plan cannot do as asked. */
export const Warn = ({ children, className }: { children: ReactNode; className?: string }) => (
  <p className={cn("mt-2 mb-0 rounded-md border-l-2 border-warning bg-warning/10 px-2.5 py-2 text-xs leading-relaxed text-fg/90", className)}>{children}</p>
);

/** A button that reads as a link inside running text. */
export const LinkButton = ({ children, onClick, title }: { children: ReactNode; onClick: () => void; title?: string }) => (
  <button type="button" title={title} onClick={onClick} className="cursor-pointer text-accent-300 underline decoration-dotted underline-offset-2 hover:text-fg">
    {children}
  </button>
);

/** Small × that removes a row. */
export const RemoveButton = ({ label, onClick }: { label: string; onClick: () => void }) => (
  <button type="button" aria-label={label} title={label} onClick={onClick}
    className="touch-target inline-flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted hover:bg-elevated hover:text-fg">
    <X aria-hidden className="h-3.5 w-3.5" />
  </button>
);

/** One choice in a ranked list (scout results, best catches, routes in): a headline and detail lines. */
export function ListChoice({ on, onClick, title, line, children }: { on: boolean; onClick: () => void; title?: string; line: ReactNode; children?: ReactNode }) {
  return (
    <li>
      <button type="button" title={title} onClick={onClick} aria-pressed={on}
        className={cn(
          "grid w-full cursor-pointer gap-0.5 rounded-lg border px-2.5 py-2 text-left transition-colors",
          on ? "border-accent bg-primary/20" : "border-line bg-void/40 hover:border-accent/50 hover:bg-elevated/50",
        )}>
        <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5 text-[13px] font-medium text-fg">{line}</span>
        {children}
      </button>
    </li>
  );
}

/** A detail line under a ListChoice headline. */
export const ChoiceDetail = ({ children }: { children: ReactNode }) => (
  <span className="text-xs leading-snug text-muted [&_b]:font-semibold [&_b]:text-fg">{children}</span>
);

/** Right-aligned mono count in a ListChoice headline. */
export const ChoiceCount = ({ children }: { children: ReactNode }) => (
  <span className="ml-auto font-mono text-xs tabular-nums text-muted">{children}</span>
);

export const ChoiceList = ({ children }: { children: ReactNode }) => <ol className="m-0 mt-2.5 grid list-none gap-1.5 p-0">{children}</ol>;

// The /showlocation paste box and copy-command button moved to the shared position control
// (src/shared/position/PositionControl.tsx).

/** Label | control on one row. */
export function Row({ label, htmlFor, children, className }: { label: ReactNode; htmlFor?: string; children: ReactNode; className?: string }) {
  return (
    <div className={cn("mt-2.5 grid min-h-8 grid-cols-[minmax(0,1fr)_auto] items-center gap-3", className)}>
      <label htmlFor={htmlFor} className="min-w-0 text-[13px] text-fg/90">{label}</label>
      <div className="flex min-w-0 items-center justify-end gap-1.5">{children}</div>
    </div>
  );
}

/** "km" after a number field. */
export const Unit = ({ children = "km" }: { children?: ReactNode }) => <span className="text-xs text-muted">{children}</span>;

/** The switch both searches share: only the places `isBig` counts. */
export function BigOnly({ on, set }: { on: boolean; set: (v: boolean) => void }) {
  return (
    <Checkbox
      label="Big places only"
      checked={on}
      onCheckedChange={set}
      help="Counts planets, Lagrange points, gateways, and anywhere that trades commodities or has a refinery (a moon counts when an outpost on it does), and the Wikelo Emporium stations. Leaves out comm arrays, bare mining and asteroid bases and empty moons, as origins and as destinations to scan. A place you give a priority of 1 or more counts again."
    />
  );
}
