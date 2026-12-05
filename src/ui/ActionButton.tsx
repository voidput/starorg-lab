import type { ReactNode } from "react";
import { Button } from "./Button.tsx";
import { Tooltip } from "./Tooltip.tsx";

export interface ActionButtonProps {
  /** lucide icon (aria-hidden): Link2 share, ImageDown save image, RotateCcw reset all */
  icon: ReactNode;
  label: string;
  onClick: () => void;
  /** tooltip text; defaults to the label */
  hint?: ReactNode;
  disabled?: boolean;
  /** shown in place of the label for a moment (e.g. "Link copied"), nominal tone */
  confirm?: string;
}

/** Top-bar action: ghost Button, icon + label; under sm the label hides (aria-label + Tooltip carry it). */
export function ActionButton({ icon, label, onClick, hint, disabled, confirm }: ActionButtonProps) {
  return (
    <Tooltip content={hint ?? label}>
      <Button variant="ghost" onClick={onClick} disabled={disabled} aria-label={label} icon={icon} className={confirm ? "text-nominal-ink hover:text-nominal-ink" : undefined}>
        <span className="hidden sm:inline">{confirm ?? label}</span>
      </Button>
    </Tooltip>
  );
}
