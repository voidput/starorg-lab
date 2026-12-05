import { AlertTriangle, CheckCircle2, Info, XCircle } from "lucide-react";
import type { ReactNode } from "react";
import { cn, INK, type Tone } from "./tokens.ts";

const BOX: Record<Tone, string> = {
  nominal: "bg-nominal/10 border-nominal/40",
  warning: "bg-warning/10 border-warning/40",
  critical: "bg-critical/10 border-critical/40",
  info: "bg-info/10 border-info/40",
};
const ICON: Record<Tone, typeof Info> = { nominal: CheckCircle2, warning: AlertTriangle, critical: XCircle, info: Info };

export interface AlertProps {
  tone: Tone;
  title?: ReactNode;
  children?: ReactNode;
  /** buttons at the end (Retry, Dismiss) */
  action?: ReactNode;
  className?: string;
}

/** Inline callout: load errors, build warnings, deflection result. role=alert for critical. */
export function Alert({ tone, title, children, action, className }: AlertProps) {
  const Icon = ICON[tone];
  return (
    <div role={tone === "critical" ? "alert" : "status"} className={cn("flex flex-wrap items-start gap-x-3 gap-y-2 rounded-lg border px-3 py-2.5 text-sm text-fg", BOX[tone], className)}>
      <Icon aria-hidden className={cn("mt-0.5 h-4 w-4 shrink-0", INK[tone])} />
      <div className="min-w-0 flex-1">
        {title && <p className={cn("m-0 font-semibold", INK[tone])}>{title}</p>}
        {children && <div className={cn("text-fg/90 [&_b]:font-semibold", title && "mt-0.5")}>{children}</div>}
      </div>
      {action && <div className="flex flex-wrap items-center gap-2">{action}</div>}
    </div>
  );
}
