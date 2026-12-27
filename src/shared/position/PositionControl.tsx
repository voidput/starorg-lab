// The shared "my position" control, on map.html and snares.html: copy /showlocation, paste the result, pick the
// system, clear, remember, copy a link with the position. `PositionPanel` is the control itself (inline in Snares
// Scout / Verify), `PositionButton` puts it in the top bar behind a popover. Data-specific text (nearest place,
// wrong-system flag) comes from the page.
import * as Popover from "@radix-ui/react-popover";
import { MapPin } from "lucide-react";
import { useState, useSyncExternalStore, type ReactNode } from "react";
import { fmtDist } from "../../map/geo.ts";
import { Button } from "../../ui/Button.tsx";
import { Checkbox } from "../../ui/Checkbox.tsx";
import { SegmentedControl } from "../../ui/SegmentedControl.tsx";
import { Tag } from "../../ui/Tag.tsx";
import { Tooltip } from "../../ui/Tooltip.tsx";
import { cn } from "../../ui/tokens.ts";
import { parsePosition, type Vec3 } from "./parse.ts";
import { decodeMe, fmtAge, isStale, linkTime, positionStore, SHARE_ROUND, STALE_MS, withMe, withoutMe, type Fix } from "./store.ts";
import { useNow, usePosition } from "./usePosition.ts";

export interface PositionProps {
  /** system the page shows: what a new paste is read in */
  sys: string;
  /** systems to pick from */
  systems: string[];
  /** channel the page shows (stored with a fix) */
  channel: string;
  /** nearest place to the fix, from the page's data */
  near?: { name: string; d: number };
  /** the fix is farther out than anything in its system: probably read in another system */
  farOut?: boolean;
  /** the system a pasted point is in, from the page's data (the paste names none); undefined: not clear, keep `sys` */
  guessSys?(pos: Vec3): string | undefined;
  /** a position was pasted (not adopted from a link or storage) */
  onPasted?(): void;
  /** show the fix's system on the page (offered when it differs from `sys`) */
  onShowSystem?(sys: string): void;
  /** extra content under the status (page-specific results) */
  children?: ReactNode;
  className?: string;
}

/** take a position from an opt-in share link (`#me=x,y,z,<system>`) and drop it from the address bar; true when one was
 * read. The link's system is used when it is one of `systems`, else the page's `sys` (older links carry none). */
export function adoptLinkPosition(sys: string, channel: string, systems: readonly string[]): boolean {
  try {
    const me = decodeMe(location.hash);
    if (!me) return false;
    // the link's reading time (met=) when it has one: a point on a turning body was there then, not now
    positionStore().setFix({ sys: me.sys && systems.includes(me.sys) ? me.sys : sys, pos: me.pos, t: linkTime(me.t, Date.now()), src: "link", channel });
    history.replaceState(history.state, "", `${location.pathname}${location.search}${withoutMe(location.hash)}`);
    return true;
  } catch { return false; }
}

const km = (v: number) => Math.round(v / 1000).toLocaleString("en-US");

/** one line: "Stanton · 2.1 Gm from Hurston · 3 min ago" */
export function fixLine(fix: Fix, now: number, near?: { name: string; d: number }): string {
  return [fix.sys, near ? `${fmtDist(near.d)} from ${near.name}` : "", fmtAge(now - fix.t)].filter(Boolean).join(" · ");
}

function useCopy() {
  const [copied, setCopied] = useState("");
  const copy = (what: string, text: string) => {
    void navigator.clipboard?.writeText(text).then(() => { setCopied(what); window.setTimeout(() => setCopied((c) => (c === what ? "" : c)), 1400); }).catch(() => {});
  };
  return { copied, copy };
}

// The pasted text, one copy for every paste box on the page (top bar and inline): typed in one, shown in both.
// In memory only; the position read from it is what the store keeps.
let draft = "";
const draftSubs = new Set<() => void>();
const setDraft = (v: string) => { draft = v; for (const f of draftSubs) f(); };
const subscribeDraft = (f: () => void) => { draftSubs.add(f); return () => { draftSubs.delete(f); }; };
const readDraft = () => draft;

export function PositionPanel({ sys, systems, channel, near, farOut, guessSys, onPasted, onShowSystem, children, className }: PositionProps) {
  const { fix, remember } = usePosition();
  const store = positionStore();
  const now = useNow(!!fix);
  const text = useSyncExternalStore(subscribeDraft, readDraft, readDraft);
  const setText = setDraft;
  const { copied, copy } = useCopy();
  const bad = text.trim() !== "" && !parsePosition(text);
  const onText = (v: string) => {
    setText(v);
    const got = parsePosition(v);
    if (!got) return;
    // the system: named in the text (assumed format), else the one whose places the point is clearly nearest, else
    // the one the page shows
    const guess = got.system ? undefined : guessSys?.(got.pos);
    const at = got.system && systems.includes(got.system) ? got.system : guess && systems.includes(guess) ? guess : sys;
    store.setFix({ sys: at, pos: got.pos, t: Date.now(), src: "pasted", channel });
    if (at !== sys) onShowSystem?.(at);
    onPasted?.();
  };
  /** the picker moves the fix to another system and the page with it */
  const pickSys = (v: string) => { if (fix) store.setSys(v); if (v !== sys) onShowSystem?.(v); };
  const stale = !!fix && isStale(fix, now);
  const sysPick = fix?.sys ?? sys;

  return (
    <div className={cn("flex min-w-0 flex-col gap-2 text-[13px]", className)}>
      <p className="m-0 text-xs leading-relaxed text-muted">
        Type{" "}
        <button type="button" title="Copy /showlocation" onClick={() => copy("cmd", "/showlocation")}
          className="inline-flex cursor-pointer items-baseline gap-1.5 rounded-md border border-line bg-void/60 px-1.5 py-px align-baseline hover:border-accent/60">
          <code className="font-mono text-xs text-accent-300">/showlocation</code>
          <span aria-live="polite" className="font-orbitron text-[10px] font-bold uppercase tracking-[0.08em] text-muted">{copied === "cmd" ? "copied" : "copy"}</span>
        </button>{" "}
        in game chat, paste the result.
      </p>
      <textarea
        rows={2}
        spellCheck={false}
        aria-label="Pasted /showlocation output"
        placeholder="Coordinates: x:… y:… z:…"
        value={text}
        onChange={(e) => onText(e.target.value)}
        className="block w-full min-w-0 resize-y rounded-lg border border-line bg-card/60 px-2.5 py-2 font-mono text-xs text-fg placeholder:text-muted/70 hover:border-accent/50 focus-visible:border-accent focus-visible:shadow-glow-sm focus-visible:outline-none"
      />
      {bad && <p role="alert" className="m-0 rounded-md border-l-2 border-warning bg-warning/10 px-2.5 py-1.5 text-xs text-fg/90">No coordinates found in that text.</p>}
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs text-muted" title="Not in the pasted text: taken from the nearest place when one system is clearly nearest, else the one on screen. Pick another here.">System</span>
        <SegmentedControl aria-label="System the position is in" size="xs" value={sysPick}
          onValueChange={pickSys}
          options={systems.map((s) => ({ value: s, label: s }))} />
      </div>
      {fix ? (
        <div aria-live="polite" className={cn("grid gap-1 rounded-lg border px-2.5 py-2", stale ? "border-warning/50 bg-warning/5" : "border-line bg-void/40")}>
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="min-w-0 font-medium text-fg">{fixLine(fix, now, fix.sys === sys ? near : undefined)}</span>
            <Tag tone={fix.src === "link" ? "violet" : "info"} title={fix.src === "link" ? "From a shared link (rounded to 100 m)" : "From a pasted /showlocation"}>{fix.src === "link" ? "link" : "pasted"}</Tag>
            {stale && <Tag tone="warning" title={`Older than ${STALE_MS / 60000} minutes (a model choice): paste a fresh one`}>stale</Tag>}
          </div>
          <span className="font-mono text-[11px] tabular-nums text-muted" title="x, y, z in km, system frame">{fix.pos.map(km).join(", ")} km</span>
          {fix.sys !== sys && (
            <span className="text-xs text-warning-ink">
              Your position is in {fix.sys}; this page shows {sys}.{" "}
              {onShowSystem && <button type="button" className="cursor-pointer text-accent-300 underline decoration-dotted underline-offset-2 hover:text-fg" onClick={() => onShowSystem(fix.sys)}>Show {fix.sys}</button>}
            </span>
          )}
          {fix.sys === sys && farOut && (
            <span className="text-xs text-warning-ink">Farther from {sys}'s star than anything in it (×1.5). Read in another system? Pick it above.</span>
          )}
          {fix.channel !== channel && <span className="text-xs text-muted">Taken with {fix.channel.toUpperCase()} data on screen; positions do not depend on it.</span>}
        </div>
      ) : (
        <p className="m-0 text-xs text-muted">No position set.</p>
      )}
      {children}
      <div className="flex flex-wrap items-center gap-1.5">
        <Button size="xs" disabled={!fix} onClick={() => { store.clear(); setText(""); }}>Clear</Button>
        <Tooltip content={`Puts your position and when it was read in the link's # part (rounded to ${SHARE_ROUND} m). Anyone with the link sees it.`}>
          <Button size="xs" variant="ghost" disabled={!fix} onClick={() => fix && copy("link", withMe(location.href, fix.pos, fix.sys, fix.t))}>
            {copied === "link" ? "Link copied" : "Copy link with my position"}
          </Button>
        </Tooltip>
      </div>
      <Checkbox label="Remember on this device" checked={remember} onCheckedChange={store.setRemember}
        help="Off: kept for this tab only (sessionStorage). On: also kept in this browser's local storage until you clear it." />
      <details className="text-xs text-muted">
        <summary className="cursor-pointer select-none hover:text-fg">How it is read · privacy</summary>
        <ul className="m-0 mt-1.5 grid list-disc gap-1 pl-4 leading-relaxed">
          <li>Read as the system's own coordinates in metres, star at the centre (assumed: not yet checked against a fresh in-game capture). The system is not in the text: it is the one whose places the point is clearly nearest, else the one on screen; pick another above.</li>
          <li>Inside a planet's or moon's rotating zone a parked ship turns with it: the point is moved on by the turn since you pasted.</li>
          <li>A position and anything you paste are used in this page only and are not sent anywhere; the site has no server to send them to.</li>
          <li>Kept for this tab only, unless you tick "remember" or copy a link that contains it. A link with a position shows it to anyone who has the link.</li>
          <li>The clipboard is written only when you press a copy button, and never read.</li>
        </ul>
      </details>
    </div>
  );
}

/** top-bar button: the position at a glance; opens the control */
export function PositionButton(props: PositionProps) {
  const { fix } = usePosition();
  const now = useNow(!!fix, 30000);
  const stale = !!fix && isStale(fix, now);
  const label = fix ? fixLine(fix, now, fix.sys === props.sys ? props.near : undefined) : "My position";
  return (
    <Popover.Root>
      <Tooltip content={fix ? `Your position: ${label}` : "Set your position from /showlocation"}>
        <Popover.Trigger asChild>
          <Button variant="ghost" aria-label={fix ? `Your position: ${label}` : "My position"} icon={<MapPin aria-hidden className={cn("h-3.5 w-3.5", fix && (stale ? "text-warning-ink" : "text-chart-5"))} />}>
            <span className="hidden max-w-[16rem] truncate sm:inline">{fix ? label : "Position"}</span>
          </Button>
        </Popover.Trigger>
      </Tooltip>
      <Popover.Portal>
        <Popover.Content align="end" sideOffset={6} collisionPadding={8}
          className="z-(--layer-popover) max-h-[calc(100dvh-5rem)] w-[min(24rem,calc(100vw-16px))] overflow-y-auto rounded-lg border border-accent/50 bg-elevated/95 p-3 shadow-2xl backdrop-blur-md">
          <h2 className="m-0 mb-2 font-orbitron text-xs font-bold uppercase tracking-[0.16em] text-muted">My position</h2>
          <PositionPanel {...props} />
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
