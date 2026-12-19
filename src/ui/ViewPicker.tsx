// View picker (Table / Collection / Plan …), after StarOrg Codex: a radio group with one tab stop (roving tabindex).
// Arrow keys (and Home / End) only move the focus; Enter, Space or a click picks, so passing over a view never opens
// it. Each option is an icon + name; the names hide below `labelsFrom` (default md) and stay for screen readers and
// in the tooltip. Guide: docs/ui-kit.md.
import { useRef, type KeyboardEvent, type ReactNode } from "react";
import { cn } from "./tokens.ts";

export interface ViewOption<V extends string> {
  id: V;
  label: string;
  /** lucide icon element, rendered aria-hidden */
  icon: ReactNode;
  /** hover title (default the label) */
  hint?: string;
}

export interface ViewPickerProps<V extends string> {
  views: ViewOption<V>[];
  value: V;
  onChange: (v: V) => void;
  /** group name (default "View") */
  "aria-label"?: string;
  /** below this the names hide: "sm" | "md" | "lg" | "never" (always shown); default "md" */
  labelsFrom?: "sm" | "md" | "lg" | "never";
  className?: string;
}

const HIDE = { sm: "max-sm:sr-only", md: "max-md:sr-only", lg: "max-lg:sr-only", never: "" } as const;

export function ViewPicker<V extends string>({ views, value, onChange, "aria-label": aria = "View", labelsFrom = "md", className }: ViewPickerProps<V>) {
  const root = useRef<HTMLDivElement>(null);
  const list = Array.isArray(views) ? views : [];
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const btns = [...(root.current?.querySelectorAll<HTMLElement>("[role=radio]") ?? [])];
    if (!btns.length) return;
    const at = Math.max(0, btns.indexOf(document.activeElement as HTMLElement));
    const step = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
    const to = e.key === "Home" ? 0 : e.key === "End" ? btns.length - 1 : step ? (at + step + btns.length) % btns.length : -1;
    if (to < 0) return;
    e.preventDefault();
    btns[to].focus();
  };
  return (
    <div ref={root} role="radiogroup" aria-label={aria} onKeyDown={onKeyDown}
      className={cn("inline-flex shrink-0 items-center gap-0.5 rounded-lg border border-line bg-void/70 p-0.5", className)}>
      {list.map((v) => {
        const on = v.id === value;
        return (
          <button key={v.id} type="button" role="radio" aria-checked={on} tabIndex={on || !list.some((x) => x.id === value) && v === list[0] ? 0 : -1}
            title={v.hint ?? v.label} data-view={v.id}
            onClick={() => onChange(v.id)}
            onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onChange(v.id); } }}
            className={cn(
              "inline-flex min-h-8 shrink-0 items-center justify-center gap-1.5 rounded-md px-2.5 text-xs font-semibold whitespace-nowrap transition-colors pointer-coarse:min-h-11 pointer-coarse:min-w-11",
              on ? "bg-primary text-on-accent shadow-glow-sm" : "text-muted hover:bg-elevated/70 hover:text-fg",
            )}>
            <span aria-hidden className="inline-flex [&_svg]:h-3.5 [&_svg]:w-3.5">{v.icon}</span>
            <span className={HIDE[labelsFrom]}>{v.label}</span>
          </button>
        );
      })}
    </div>
  );
}
