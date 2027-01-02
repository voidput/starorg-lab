// Power pips: deal the plants' segments out between the groups, by hand or from a preset, and read what each group gives.
// Each row is one slider (arrow keys, Home, End); a click sets the pip, a click on the last lit pip takes it back.
import { Minus, Plus } from "lucide-react";
import type { KeyboardEvent } from "react";
import { PIP_LABEL, PRESETS, type Group, type Preset } from "../build/pips.ts";
import type { PowerCat } from "../build/schema.ts";
import { MODEL } from "../build/stats.ts";
import { k, pct } from "../shared/format.ts";
import { Button } from "../ui/Button.tsx";
import { Card, Note } from "../ui/Card.tsx";
import { Tooltip } from "../ui/Tooltip.tsx";
import { cn } from "../ui/tokens.ts";
import type { PipStats } from "./lib.ts";

function gives(s: PipStats, g: Group, n: number): string {
  if (!n) return "off";
  switch (g.cat) {
    case "wpn": return s.off.draw > 0 ? `${pct(s.off.share)} recharge` : "on";
    case "thr": return `${pct(n / g.max)} power`;
    case "shd": return `${k(s.def.regen)}/s regen`;
    case "cool": return `${k(s.cool.supply)} coolant`;
    default: return n < g.min ? "partly on" : "on";
  }
}

/** the next value one step up or down: from off straight to the fewest segments that switch the group on, and back */
const step = (g: Group, n: number, d: 1 | -1) => (d > 0 ? (n < g.first ? g.first : Math.min(g.max, n + 1)) : n <= g.first ? 0 : n - 1);

function Row({ s, g, set }: { s: PipStats; g: Group; set: (c: PowerCat, n: number) => void }) {
  const n = s.al.pips[g.cat] ?? 0, label = PIP_LABEL[g.cat], text = gives(s, g, n);
  const key = (e: KeyboardEvent) => {
    const to = e.key === "ArrowRight" || e.key === "ArrowUp" ? step(g, n, 1) : e.key === "ArrowLeft" || e.key === "ArrowDown" ? step(g, n, -1)
      : e.key === "Home" ? 0 : e.key === "End" ? g.max : null;
    if (to == null) return;
    e.preventDefault();
    if (to !== n) set(g.cat, to);
  };
  return (
    <li className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 border-b border-line-soft py-2 last:border-b-0 sm:grid-cols-[7rem_minmax(0,1fr)_auto_7.5rem]">
      <span className="text-sm text-fg">{label}</span>
      <div
        role="slider" tabIndex={0} aria-label={`${label} pips`} aria-valuemin={0} aria-valuemax={g.max} aria-valuenow={n} aria-valuetext={`${n} of ${g.max}, ${text}`}
        onKeyDown={key}
        className="order-3 col-span-2 flex min-w-0 flex-wrap gap-1 rounded sm:order-none sm:col-span-1"
      >
        {Array.from({ length: g.max }, (_, i) => i + 1).map((i) => (
          <span
            key={i} data-pip={i}
            onClick={() => set(g.cat, i === n ? step(g, n, -1) : Math.max(i, g.first))}
            className={cn(
              "h-6 min-w-3 max-w-7 flex-1 cursor-pointer rounded-sm border transition-colors pointer-coarse:h-9",
              i <= n ? "border-accent bg-accent/80 hover:bg-accent" : "border-line bg-void/60 hover:border-accent/60",
              i <= g.min && i > n && "border-dashed",
            )}
          />
        ))}
      </div>
      <span className="order-2 flex items-center gap-1 sm:order-none">
        <Button size="icon" variant="ghost" aria-label={`${label}: fewer pips`} disabled={n === 0} onClick={() => set(g.cat, step(g, n, -1))}><Minus aria-hidden className="h-3.5 w-3.5" /></Button>
        <span className="w-12 text-center font-mono text-xs tabular-nums text-fg">{n} / {g.max}</span>
        <Button size="icon" variant="ghost" aria-label={`${label}: more pips`} disabled={n >= g.max} onClick={() => set(g.cat, step(g, n, 1))}><Plus aria-hidden className="h-3.5 w-3.5" /></Button>
      </span>
      <span className={cn("order-4 col-span-2 font-mono text-xs sm:order-none sm:col-span-1 sm:text-right", n ? "text-muted" : "text-warning-ink")}>{text}</span>
    </li>
  );
}

export function PipPlanner({ s, preset, set, pick }: { s: PipStats; preset: string | null; set: (c: PowerCat, n: number) => void; pick: (p: Preset) => void }) {
  const { al } = s;
  const spare = al.groups.find((g) => g.cat === "shd")?.spare ?? 0;
  if (!al.groups.length || !al.supply) return (
    <Card id="s-pips" title="Power pips"><p className="m-0 text-sm text-muted">{al.groups.length ? "No power plant fitted, so there is nothing to deal out." : "Nothing on this ship asks for power in the game data."}</p></Card>
  );
  return (
    <Card id="s-pips" title="Power pips" description="Deal the power plants' segments out. The numbers below follow.">
      <div role="group" aria-label="Pip presets" className="flex flex-wrap gap-1.5">
        {PRESETS.map((p) => (
          <Tooltip key={p.id} content={p.help}><Button active={preset === p.id} onClick={() => pick(p)}>{p.label}</Button></Tooltip>
        ))}
      </div>
      <p className="m-0 mt-3 font-mono text-xs text-muted" aria-live="polite">
        <b className="font-medium text-fg">{al.used} of {al.supply}</b> segments used{al.used < al.supply ? `, ${al.supply - al.used} free` : ""}
      </p>
      <ul className="m-0 mt-1 list-none p-0">{al.groups.map((g) => <Row key={g.cat} s={s} g={g} set={set} />)}</ul>
      <Note>
        Dashed pips are the fewest that keep every part of a group on. When you ask for more than the plants make, the other groups give way.
        {spare > 0 && <> This ship powers {s.def.gens || "two"} shield generators at once; {spare} more {spare === 1 ? "is a spare" : "are spares"} and not counted.</>}
        {" "}{MODEL.pips}
      </Note>
    </Card>
  );
}
