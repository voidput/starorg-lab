import type { ComponentType, KeyboardEvent, ReactNode } from "react";

import { cn } from "../../ui/tokens.ts";

export interface TabDef<T extends string> {
  id: T;
  label: string;
  icon?: ComponentType<{ size?: number | string; "aria-hidden"?: boolean }>;
  /** Small count or state mark shown beside the label. */
  badge?: ReactNode;
  disabled?: boolean;
  /** Set a gap and a rule above this tab (the docked rail's result group). */
  divide?: boolean;
}

interface Props<T extends string> {
  /** Names the set for assistive tech, and prefixes the tab and panel ids. */
  name: string;
  label: string;
  tabs: TabDef<T>[];
  value: T;
  onChange: (id: T) => void;
  orientation?: "horizontal" | "vertical";
  /** rail: icon over label, filled when current (a row on a phone); strip: icon beside label, underlined when current */
  look?: "rail" | "strip";
  className?: string;
}

export const tabId = (name: string, id: string) => `${name}-tab-${id}`;
export const panelId = (name: string, id: string) => `${name}-panel-${id}`;

const LOOK = {
  rail: "relative flex min-h-14 flex-col items-center justify-center gap-1 rounded-lg px-0.5 py-1.5 text-[11px] font-medium text-muted transition-colors hover:bg-elevated hover:text-fg aria-selected:bg-primary aria-selected:font-bold aria-selected:text-on-accent aria-selected:shadow-glow-sm disabled:opacity-35 disabled:hover:bg-transparent disabled:hover:text-muted max-[820px]:min-h-12 max-[820px]:flex-1",
  strip: "flex min-h-10 items-center justify-center gap-1.5 border-b-2 border-transparent px-1 text-[13px] font-medium text-muted transition-colors hover:text-fg aria-selected:border-accent aria-selected:text-accent-300 pointer-coarse:min-h-11",
} as const;

/**
 * A tab strip: one tab stop, arrow keys move between tabs, Home and End jump to the ends.
 * The rail look follows SC-ORG-BOT's sidebar nav item: icon over label, accent fill when current.
 */
export function TabList<T extends string>({ name, label, tabs, value, onChange, orientation = "horizontal", look = "strip", className }: Props<T>) {
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const open = tabs.filter((t) => !t.disabled);
    const at = open.findIndex((t) => t.id === value);
    const [back, forward] = orientation === "vertical" ? ["ArrowUp", "ArrowDown"] : ["ArrowLeft", "ArrowRight"];
    let next: number | undefined;
    if (event.key === forward || (orientation === "vertical" && event.key === "ArrowRight")) next = (at + 1) % open.length;
    else if (event.key === back || (orientation === "vertical" && event.key === "ArrowLeft")) next = (at - 1 + open.length) % open.length;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = open.length - 1;
    if (next === undefined || !open[next]) return;
    event.preventDefault();
    onChange(open[next].id);
    document.getElementById(tabId(name, open[next].id))?.focus();
  };

  return (
    <div role="tablist" aria-label={label} aria-orientation={orientation} className={className} onKeyDown={onKeyDown}>
      {Array.isArray(tabs) &&
        tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            id={tabId(name, tab.id)}
            aria-selected={tab.id === value}
            aria-controls={panelId(name, tab.id)}
            tabIndex={tab.id === value ? 0 : -1}
            disabled={tab.disabled}
            onClick={() => onChange(tab.id)}
            className={cn(
              "cursor-pointer disabled:cursor-default",
              LOOK[look],
              tab.divide && "mt-3 before:absolute before:inset-x-2 before:-top-[7px] before:border-t before:border-line",
            )}
          >
            {tab.icon && <tab.icon size={look === "rail" ? 18 : 16} aria-hidden />}
            <span>{tab.label}</span>
            {tab.badge !== undefined && tab.badge !== null && (
              <span className={cn("min-w-4 rounded-full bg-elevated px-1 text-center font-mono text-[10px] leading-4 font-semibold text-fg", look === "rail" && "absolute top-1 right-1.5")}>
                {tab.badge}
              </span>
            )}
          </button>
        ))}
    </div>
  );
}

export function TabPanel({ name, id, className, children }: { name: string; id: string; className?: string; children: ReactNode }) {
  return (
    <div role="tabpanel" id={panelId(name, id)} aria-labelledby={tabId(name, id)} className={className}>
      {children}
    </div>
  );
}
