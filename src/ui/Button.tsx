import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from "react";
import { cn } from "./tokens.ts";

export type ButtonVariant = "secondary" | "ghost" | "primary" | "danger";
const V: Record<ButtonVariant, string> = {
  primary: "bg-primary text-on-accent border border-accent hover:bg-accent shadow-glow-sm hover:shadow-glow-md",
  secondary: "bg-elevated/70 text-fg border border-line hover:border-accent/60 hover:bg-elevated",
  ghost: "text-muted border border-transparent hover:text-fg hover:bg-elevated/60",
  danger: "text-critical-ink border border-transparent hover:bg-critical/15 hover:border-critical/40",
};
const SIZE = {
  sm: "min-h-8 px-2.5 pointer-coarse:min-h-11",
  xs: "min-h-7 px-2 text-xs pointer-coarse:min-h-11",
  icon: "touch-target h-7 w-7 pointer-coarse:h-11 pointer-coarse:w-11",
} as const;

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  /** sm: default 32px; xs: 28px for build cards / table toolbars; icon: 28px square, 44px on touch (needs aria-label + Tooltip) */
  size?: keyof typeof SIZE;
  /** pressed state (aria-pressed) for toggle buttons */
  active?: boolean;
  /** icon rendered before the label (lucide, aria-hidden) */
  icon?: ReactNode;
}

/** Button (trimmed StarOrg Button: no router/audio). */
export const Button = forwardRef<HTMLButtonElement, ButtonProps>(({ variant = "secondary", size = "sm", active, icon, className, type = "button", children, ...props }, ref) => (
  <button
    ref={ref}
    type={type}
    aria-pressed={active}
    className={cn(
      "relative inline-flex select-none items-center justify-center gap-1.5 rounded-md text-xs font-semibold transition-colors disabled:cursor-default disabled:opacity-35 disabled:hover:bg-transparent disabled:hover:border-transparent aria-disabled:cursor-default aria-disabled:opacity-35 aria-disabled:hover:bg-transparent aria-disabled:hover:border-transparent",
      SIZE[size],
      V[variant],
      active && "border-accent bg-primary/30 text-fg",
      className,
    )}
    {...props}
  >
    {icon}
    {children}
  </button>
));
Button.displayName = "Button";
