import { Check } from "lucide-react";
import { useId, type ReactNode } from "react";
import { Tooltip } from "./Tooltip.tsx";
import { cn } from "./tokens.ts";

export interface CheckboxProps {
  label: ReactNode;
  checked: boolean;
  onCheckedChange: (v: boolean) => void;
  /** tooltip on the label (today's title text) */
  help?: string;
  id?: string;
  disabled?: boolean;
  className?: string;
}

/** Native checkbox, visually a 16px box; the whole row is the hit area (28px, 44px on touch). */
export function Checkbox({ label, checked, onCheckedChange, help, id, disabled, className }: CheckboxProps) {
  const auto = useId();
  const cid = id ?? auto;
  const row = (
    <label htmlFor={cid} className={cn("inline-flex min-h-7 cursor-pointer select-none items-center gap-2 text-[13px] text-fg/90 pointer-coarse:min-h-11", disabled && "cursor-default opacity-35", className)}>
      <span className="relative inline-flex h-4 w-4 shrink-0">
        <input
          id={cid}
          type="checkbox"
          checked={checked}
          disabled={disabled}
          onChange={(e) => onCheckedChange(e.target.checked)}
          className="peer absolute inset-0 m-0 cursor-pointer appearance-none rounded-[4px] border border-line bg-card/60 transition-colors checked:border-accent checked:bg-primary hover:border-accent/60 disabled:cursor-default"
        />
        <Check aria-hidden className="pointer-events-none absolute inset-0 m-auto h-3 w-3 text-on-accent opacity-0 peer-checked:opacity-100" strokeWidth={3} />
      </span>
      <span className={help ? "underline decoration-dotted decoration-muted underline-offset-2" : undefined}>{label}</span>
    </label>
  );
  return help ? <Tooltip content={help}>{row}</Tooltip> : row;
}
