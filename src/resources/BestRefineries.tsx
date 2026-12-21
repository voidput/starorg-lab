// Mining and resources page: the refinery parts the detail panels need without the Refining tab's code (that tab loads
// on first view: Refining.tsx). The "Best refineries" block of a mineral or resource, the source line every UEX
// number sits under, and the bonus colouring. Pure parts in refining.ts.
import { useMemo, type ReactNode } from "react";
import { PaneHeading } from "../blueprints/bits.tsx";
import { cn } from "../ui/tokens.ts";
import type { ResourcesData } from "./data.ts";
import { bestFor, bonusText, dayOf, oreEntries, type RefineryData } from "./refining.ts";

export const LINK = "text-accent-300 underline-offset-2 hover:underline";
/** an in-text button: at least 24 px tall and wide on a touch screen */
export const TAP = "pointer-coarse:inline-block pointer-coarse:min-h-6 pointer-coarse:min-w-6 pointer-coarse:py-0.5";
export const Jump = ({ onClick, title, children, className }: { onClick: () => void; title?: string; children: ReactNode; className?: string }) => (
  <button type="button" onClick={onClick} title={title} className={cn(LINK, TAP, "rounded-sm text-left", className)}>{children}</button>
);

/** a bonus coloured: gain green, loss red, none muted */
export const bonusInk = (v: number): string => (v > 0 ? "font-semibold text-nominal-ink" : v < 0 ? "text-critical-ink" : "text-muted");
/** the line every UEX number sits under: source, snapshot date, span of confirmations, not game data */
export function UexSource({ u, channel, compact }: { u: RefineryData; channel: string; compact?: boolean }) {
  const snap = dayOf(u.fetched) ?? "date not known";
  const ptu = channel !== "live" ? " These are reports from the LIVE servers; this game version may differ." : "";
  if (compact) return <>UEX, player-reported · snapshot {snap}.{ptu}</>;
  return (
    <>
      Player-reported to <a className={LINK} href={u.url || "https://uexcorp.space"} target="_blank" rel="noreferrer">UEX Corp</a> (uexcorp.space),
      snapshot <b>{snap}</b> (UTC){u.span ? <>; rows last updated on UEX between {u.span[0]} and {u.span[1]}</> : null}. The bonuses are set by the game
      servers and are not in the game files, so they can change after a patch without notice.{ptu}
    </>
  );
}

// ---------------------------------------------------------------- the block in the details

/** "Best refineries" in a mineral or resource detail: the top three for each raw form, linking to the Refining tab */
export function BestRefineries({ u, d, ids, channel, onOpen }: {
  u: RefineryData | null; d: ResourcesData; ids: string[]; channel: string;
  /** open the Refining tab on one ore */
  onOpen: (oreKey: string) => void;
}) {
  const ores = useMemo(() => (u ? oreEntries(u, d) : []), [u, d]);
  if (!u) return null;
  const lists = ids.map((id) => ({ id, o: ores.find((x) => x.res === id), best: bestFor(u, ores, id) }));
  const any = lists.some((l) => l.best.length);
  return (
    <section aria-labelledby="best-ref" className="flex flex-col gap-1.5">
      <PaneHeading id="best-ref">Best refineries</PaneHeading>
      {!any && <p className="m-0 text-xs leading-relaxed text-muted">UEX has no refinery bonus reported for {ids.length > 1 ? "these ores" : "this ore"}.</p>}
      {lists.filter((l) => l.best.length && l.o).map(({ id, o, best }) => (
        <div key={id} className="flex flex-col gap-1">
          {lists.length > 1 && <p className="m-0 text-xs text-muted">{o!.name}</p>}
          <ol className="m-0 flex list-none flex-col gap-0.5 p-0 text-[13px]">
            {best.map((r) => (
              <li key={r.station.k} className="flex items-baseline gap-2">
                <span className={cn("w-12 shrink-0 text-right font-mono tabular-nums", bonusInk(r.value))}>{bonusText(r.value)}</span>
                <span>{r.station.n} <span className="text-muted">· {r.station.s}{r.date ? ` · last updated on UEX ${r.date}` : ""}</span></span>
              </li>
            ))}
          </ol>
          <Jump onClick={() => onOpen(o!.key)} className="w-fit text-[13px]">All {o!.rows.length} refineries for {o!.name} on Refining</Jump>
        </div>
      ))}
      <p className="m-0 text-xs leading-relaxed text-muted"><UexSource u={u} channel={channel} compact /> Set by the game servers, not in the game files.</p>
    </section>
  );
}
