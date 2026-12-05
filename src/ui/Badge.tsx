import type { HTMLAttributes, ReactNode } from "react";
import { BADGE, cn, type Status } from "./tokens.ts";

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  variant?: Status;
  children: ReactNode;
}

/** Micro Orbitron status tag (one of the two primitives allowed below the 12px floor). */
export function Badge({ variant = "neutral", className, children, ...props }: BadgeProps) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full px-2 py-px align-middle font-orbitron text-[10px] font-bold uppercase leading-4 tracking-[0.08em] select-none",
        BADGE[variant],
        className,
      )}
      {...props}
    >
      {children}
    </span>
  );
}
