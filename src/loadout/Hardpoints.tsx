// Hardpoint list: one card per category, one line per slot (guns per station and missiles per rack grouped).
// Phase 1 shows the fitted items; swaps come in later phases.
import { Lock } from "lucide-react";
import type { ChannelData, Resolved } from "../build/resolve.ts";
import { SWAPPABLE } from "../build/schema.ts";
import { Badge } from "../ui/Badge.tsx";
import { Card, Note } from "../ui/Card.tsx";
import { Tag } from "../ui/Tag.tsx";
import { Tooltip } from "../ui/Tooltip.tsx";
import { catLabel, itemName, lines, portLabel, type Line } from "./lib.ts";

const CONTROL: Record<string, string> = { pilot: "pilot", manned: "gunner", remote: "remote", ai: "AI", pdc: "PDC" };

function lockText(l: Line): string {
  if (!SWAPPABLE.has(l.cat)) return "Shown, not swappable: nothing on this page changes with it yet.";
  if (!l.flagsKnown) return l.flags.length
    ? `Locked: the port's flags (${l.flags.join(", ")}) say neither editable nor uneditable, so the page treats it as locked (unknown).`
    : "Locked: this port has no flags in the game data, so the page treats it as locked (unknown).";
  return `Locked: the port is flagged ${l.flags.join(", ")} in the game data.`;
}

function LineRow({ cd, l }: { cd: ChannelData; l: Line }) {
  const name = itemName(cd, l.cat, l.item);
  const stock = l.item === l.stock;
  return (
    <li className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5 border-b border-line-soft py-1.5 last:border-b-0">
      <span className="w-8 shrink-0 font-mono text-xs text-muted" title="Item size (port limits are not in the game data)">S{l.size ?? "?"}</span>
      <span className={l.on ? "min-w-0 flex-1 truncate text-sm text-fg" : "min-w-0 flex-1 truncate text-sm text-muted line-through"} title={l.item ?? "empty"}>
        {l.n > 1 && <span className="font-mono text-accent-300">{l.n}× </span>}{name}
      </span>
      {stock ? <Badge variant="neutral" title="The ship's stock item">stock</Badge> : <Badge variant="info" title={`Stock: ${itemName(cd, l.cat, l.stock)}`}>changed</Badge>}
      {l.locked && (
        <Tooltip content={lockText(l)} tapToggle>
          <button type="button" aria-label={`${name}: ${lockText(l)}`} className="inline-flex items-center text-muted hover:text-fg">
            <Lock aria-hidden className="h-3.5 w-3.5" />
            {!l.flagsKnown && <span className="ml-1 text-[11px]">unknown</span>}
          </button>
        </Tooltip>
      )}
      <span className="basis-full truncate pl-10 font-mono text-[11px] text-muted" title={l.keys.join("\n")}>
        {l.cat === "msl" ? `rack ${l.where}` : portLabel(l.where)}{l.control ? ` · ${CONTROL[l.control] ?? l.control}` : ""}
      </span>
    </li>
  );
}

export function Hardpoints({ cd, r }: { cd: ChannelData; r: Resolved }) {
  const groups = lines(r);
  return (
    <Card id="s-slots" title="Hardpoints" description="Every slot that draws power or emits, as the ship comes. Locked slots carry a padlock; swaps come in a later version of this page.">
      {groups.length === 0 && <p className="m-0 text-sm text-muted">This ship has no loadout in the game data.</p>}
      <div className="grid gap-3 [grid-template-columns:repeat(auto-fill,minmax(17rem,1fr))]">
        {groups.map((g) => (
          <section key={g.cat} aria-labelledby={`cat-${g.cat}`} className="inset-panel min-w-0 p-2.5">
            <h3 id={`cat-${g.cat}`} className="m-0 mb-1 flex items-center gap-2 font-orbitron text-[11px] font-bold uppercase tracking-[0.14em] text-muted">
              {catLabel(g.cat)}
              <span className="font-mono text-[11px] font-normal normal-case tracking-normal">{g.lines.reduce((a, l) => a + l.n, 0)}</span>
              {!SWAPPABLE.has(g.cat) && <Tag dashed title="Not swappable on this page">locked</Tag>}
            </h3>
            <ul className="m-0 list-none p-0">
              {g.lines.map((l) => <LineRow key={l.key} cd={cd} l={l} />)}
            </ul>
          </section>
        ))}
      </div>
      <Note>Slot sizes are the stock item's size: the game data does not publish port size limits, so a later swap will keep to the same size (model choice).</Note>
    </Card>
  );
}
