import type { ReactNode } from "react";
import { Tooltip } from "./Tooltip.tsx";
import { cn } from "./tokens.ts";

export interface FieldRowProps {
  label: ReactNode;
  /** tooltip on the label (hover, focus, tap) */
  help?: string;
  htmlFor?: string;
  /** mono readout at the right */
  value?: ReactNode;
  /** trailing action, e.g. a reset icon Button */
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}

/** One settings row: label | control | value | action. */
export function FieldRow({ label, help, htmlFor, value, action, children, className }: FieldRowProps) {
  const lab = <label htmlFor={htmlFor} className="min-w-0 truncate text-xs font-medium text-muted">{label}</label>;
  return (
    <div className={cn("grid min-h-8 grid-cols-[6rem_minmax(0,1fr)_auto_auto] items-center gap-2 pointer-coarse:min-h-11", className)}>
      {help ? (
        <span className="flex min-w-0">
          {/* the visible label is the help button; the control keeps its name through an sr-only <label> */}
          {htmlFor && <label htmlFor={htmlFor} className="sr-only">{label}</label>}
          <Tooltip content={help} tapToggle>
            <button type="button" className="touch-target min-w-0 truncate text-left text-xs font-medium text-muted underline decoration-dotted underline-offset-2 hover:text-fg">
              {label}
            </button>
          </Tooltip>
        </span>
      ) : lab}
      <div className="min-w-0">{children}</div>
      {value !== undefined ? <output className="font-mono text-[13px] tabular-nums text-accent-300">{value}</output> : <span />}
      {action ?? <span />}
    </div>
  );
}
