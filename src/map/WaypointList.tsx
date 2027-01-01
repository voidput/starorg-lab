// The rail's list of saved waypoints: open one, take one away, copy a link to one planet's or to all of them.
import { Check, ChevronDown, Link2, Trash2 } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import type { Index, Loc } from "./data.ts";
import { MAX_WAYPOINTS, type Waypoint } from "./waypoints.ts";
import { Button } from "../ui/Button.tsx";
import { SectionHeading } from "../ui/SectionHeading.tsx";

/** a Discord message ends here */
const LONG_LINK = 2000;

export function WaypointList({ ix, list, kept, sel, onOpen, onRemove, linkTo }: {
  ix: Index; list: Waypoint[];
  /** false: this browser does not store them */
  kept: boolean;
  sel: string;
  onOpen(id: string): void;
  onRemove(id: string): void;
  /** the link that shares these */
  linkTo(list: Waypoint[]): string;
}) {
  const [copied, setCopied] = useState("");
  const [long, setLong] = useState(0);
  const timer = useRef(0);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const groups = useMemo(() => {
    const m = new Map<string, { body: Loc; rows: { w: Waypoint; l: Loc }[] }>();
    for (const w of list) {
      const l = ix.byId.get(w.id), body = l?.tw ? ix.byId.get(l.tw) : undefined;
      if (!l || !body) continue;
      if (!m.has(body.id)) m.set(body.id, { body, rows: [] });
      m.get(body.id)!.rows.push({ w, l });
    }
    return [...m.values()].sort((a, b) => a.body.n.localeCompare(b.body.n));
  }, [ix, list]);
  const copy = (key: string, what: Waypoint[]) => {
    const url = linkTo(what), ask = () => { window.prompt("Copy this link", url); };
    setLong(url.length > LONG_LINK ? url.length : 0);
    if (!navigator.clipboard) { ask(); return; }
    navigator.clipboard.writeText(url).then(() => {
      setCopied(key);
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => setCopied(""), 1600);
    }, ask);
  };
  const icon = (key: string) => (copied === key ? <Check aria-hidden className="h-3.5 w-3.5" /> : <Link2 aria-hidden className="h-3.5 w-3.5" />);
  const lost = list.length - groups.reduce((n, g) => n + g.rows.length, 0);
  return (
    <details open className="group border-t border-line/60 pt-2">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-2 rounded focus-visible:outline-2 focus-visible:outline-accent-400 pointer-coarse:py-1.5 [&::-webkit-details-marker]:hidden">
        <SectionHeading as="h2" className="mb-0">My waypoints</SectionHeading>
        <span className="inline-flex items-center gap-1.5 text-xs text-muted">{list.length || "none"}<ChevronDown aria-hidden className="h-3.5 w-3.5 transition-transform duration-200 group-open:rotate-180" /></span>
      </summary>
      <div className="mt-2 flex flex-col gap-2">
        {list.length === 0 && <p className="m-0 text-xs text-muted">Open a planet or moon, press the pin in the map tools and click the ground. Waypoints stay in this browser.</p>}
        {groups.length > 0 && (
          <div className="flex max-h-72 flex-col gap-2 overflow-y-auto">
            {groups.map(({ body, rows }) => (
              <div key={body.id}>
                <div className="flex items-center justify-between gap-2 text-xs text-muted">
                  <h3 className="m-0 text-xs font-semibold text-muted">{body.n}</h3>
                  {groups.length > 1 && <Button size="xs" variant="ghost" icon={icon(body.id)} aria-label={`Copy link to the waypoints on ${body.n}`} onClick={() => copy(body.id, rows.map((r) => r.w))}>{copied === body.id ? "Copied" : "Copy link"}</Button>}
                </div>
                <ul className="m-0 flex list-none flex-col p-0">
                  {rows.map(({ w, l }) => (
                    <li key={w.id} className={`flex items-center gap-1 rounded ${w.id === sel ? "bg-elevated/70" : "hover:bg-elevated/60"}`}>
                      <button type="button" aria-current={w.id === sel || undefined} onClick={() => onOpen(w.id)} className="min-w-0 flex-1 truncate rounded px-1.5 py-1 text-left text-sm text-fg/90 pointer-coarse:py-2.5">{l.n}</button>
                      <Button size="icon" variant="ghost" aria-label={`Remove ${l.n}`} title={`Remove ${l.n}`} onClick={() => onRemove(w.id)}><Trash2 aria-hidden className="h-3.5 w-3.5" /></Button>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        )}
        {list.length > 0 && <Button size="sm" icon={icon("all")} onClick={() => copy("all", list)}>{copied === "all" ? "Link copied" : list.length === 1 ? "Copy link to share it" : `Copy link to all ${list.length}`}</Button>}
        <span role="status" className="sr-only">{copied ? "Link copied" : ""}</span>
        {long > 0 && <p className="m-0 text-xs text-warning-ink">This link has {long.toLocaleString("en-US")} characters. Discord takes {LONG_LINK.toLocaleString("en-US")} in a message: share one planet at a time.</p>}
        {list.length >= MAX_WAYPOINTS && <p className="m-0 text-xs text-warning-ink">The list is full ({MAX_WAYPOINTS}). Remove one to add another.</p>}
        {lost > 0 && <p className="m-0 text-xs text-muted">{lost} on a planet or moon this data does not have.</p>}
        {!kept && <p className="m-0 text-xs text-warning-ink">This browser does not store site data: the waypoints are gone when you leave. Copy the link to keep them.</p>}
      </div>
    </details>
  );
}
