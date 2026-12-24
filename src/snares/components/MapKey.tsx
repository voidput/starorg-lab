// The map's key: what each colour, line and ring on the snare map stands for. Swatches are drawn the way
// MapView draws the real thing (same colours and dashes), so the two read alike.
import { useState } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";
import { KIND_COLOR } from "../kinds";
import { DAMPEN, PLAYER, SNARE } from "./MapView";

const ROUTE = "#3cc8ff";
const BAD = "#ef4444";
const ADOPTION = "rgb(167,139,250)";
const MONITORED = "rgb(234,179,8)";
const STORE_KEY = "snares.mapkey.open";

type Mark =
  | { type: "dot"; color: string; big?: boolean }
  | { type: "line"; color: string; dash?: string; width?: number }
  | { type: "ring"; color: string; dash?: string; fill?: boolean }
  | { type: "you" };

const Swatch = ({ mark }: { mark: Mark }) => (
  <svg width="26" height="14" viewBox="0 0 26 14" aria-hidden className="shrink-0">
    {mark.type === "dot" && <circle cx="13" cy="7" r={mark.big ? 4 : 2.5} fill={mark.color} />}
    {mark.type === "line" && <line x1="1" y1="7" x2="25" y2="7" stroke={mark.color} strokeWidth={mark.width ?? 1.4} strokeDasharray={mark.dash} />}
    {mark.type === "ring" && <circle cx="13" cy="7" r="5.5" fill={mark.fill ? mark.color : "none"} fillOpacity={0.15} stroke={mark.color} strokeWidth="1.2" strokeDasharray={mark.dash} />}
    {mark.type === "you" && <path d="M13 1 L19 13 L7 13 Z" fill={PLAYER} />}
  </svg>
);

const GROUPS: { title: string; rows: { mark: Mark; label: string; note?: string }[] }[] = [
  {
    title: "Places",
    rows: [
      { mark: { type: "dot", color: KIND_COLOR.star, big: true }, label: "Star" },
      { mark: { type: "dot", color: KIND_COLOR.planet, big: true }, label: "Planet" },
      { mark: { type: "dot", color: KIND_COLOR.moon }, label: "Moon" },
      { mark: { type: "dot", color: KIND_COLOR.station }, label: "Station" },
      { mark: { type: "dot", color: KIND_COLOR.lagrange }, label: "Lagrange point" },
      { mark: { type: "dot", color: KIND_COLOR.jump }, label: "Jump point, gateway" },
      { mark: { type: "dot", color: KIND_COLOR.marker }, label: "Orbital marker (OM)" },
      { mark: { type: "dot", color: KIND_COLOR.asteroid }, label: "Asteroid base, other" },
    ],
  },
  {
    title: "Lines",
    rows: [
      { mark: { type: "line", color: ROUTE }, label: "Target route", note: "the last run into the destination" },
      { mark: { type: "line", color: ROUTE, dash: "5 4" }, label: "Earlier jumps", note: "out to each place the route stops at first" },
      { mark: { type: "line", color: BAD, dash: "5 4" }, label: "Blocked route", note: "a star, planet or moon is in the way; the game will not plot it" },
      { mark: { type: "line", color: SNARE, width: 4 }, label: "Where to sit", note: "anywhere on it catches every route" },
      { mark: { type: "line", color: PLAYER, dash: "2 4" }, label: "Your fly-in", note: "a jump to drop out of to reach the spot" },
      { mark: { type: "line", color: KIND_COLOR.station, dash: "4 4" }, label: "Path of a turning place", note: "it rides its planet or moon round" },
    ],
  },
  {
    title: "Circles",
    rows: [
      { mark: { type: "ring", color: SNARE, fill: true }, label: "Snare", note: "ships crossing it are pulled out" },
      { mark: { type: "ring", color: DAMPEN, dash: "3 3" }, label: "Dampener", note: "inside it a ship cannot spool; solid when the plan is to dampen" },
      { mark: { type: "ring", color: "#4fd67f", fill: true }, label: "Drop-out point", note: "when dampening: green is held, red is not" },
      { mark: { type: "ring", color: KIND_COLOR.station, dash: "1.5 3.5" }, label: "Arrival", note: "where a jump to the place ends; its colour" },
      { mark: { type: "ring", color: ADOPTION, dash: "7 3 1.5 3" }, label: "Adoption", note: "from outside it, a jump to anything belonging to the place stops here first" },
      { mark: { type: "ring", color: BAD, fill: true }, label: "Armistice zone" },
      { mark: { type: "ring", color: MONITORED, dash: "1.5 4", fill: true }, label: "Monitored", note: "crime is reported" },
      { mark: { type: "ring", color: PLAYER, dash: "4 3.5", fill: true }, label: "Jammer dead zone", note: "monitoring cancelled" },
      { mark: { type: "ring", color: "rgb(127,180,255)" }, label: "Orbit", note: "faint; planets round the star, moons round planets" },
    ],
  },
  {
    title: "You",
    rows: [
      { mark: { type: "you" }, label: "Your position", note: "from /showlocation" },
      { mark: { type: "dot", color: "#fff" }, label: "White name or ring", note: "a place in the plan" },
    ],
  },
];

const stored = () => {
  try { return window.localStorage.getItem(STORE_KEY) === "1"; } catch { return false; }
};

export function MapKey({ className }: { className?: string }) {
  const [open, setOpen] = useState(stored);
  const toggle = () => {
    const next = !open;
    setOpen(next);
    try { window.localStorage.setItem(STORE_KEY, next ? "1" : "0"); } catch { /* storage blocked */ }
  };
  return (
    <div className={className}>
      <button type="button" onClick={toggle} aria-expanded={open} aria-controls="snares-map-key"
        className="ml-auto flex cursor-pointer items-center gap-1.5 rounded-md border border-line bg-void/85 px-2 py-1 text-xs font-medium text-fg/90 backdrop-blur-sm hover:border-accent/60">
        Map key
        {open ? <ChevronUp aria-hidden className="h-3.5 w-3.5" /> : <ChevronDown aria-hidden className="h-3.5 w-3.5" />}
      </button>
      {open && (
        <div id="snares-map-key" className="mt-1.5 grid max-h-[min(70vh,34rem)] w-64 gap-2.5 overflow-y-auto rounded-lg border border-line bg-void/92 p-2.5 text-xs backdrop-blur-sm">
          {GROUPS.map((group) => (
            <section key={group.title} className="grid gap-1">
              <h3 className="m-0 font-orbitron text-[10px] font-bold uppercase tracking-[0.1em] text-muted">{group.title}</h3>
              <ul className="m-0 grid list-none gap-1 p-0">
                {group.rows.map((row) => (
                  <li key={row.label} className="flex items-start gap-2 leading-snug">
                    <span className="mt-px"><Swatch mark={row.mark} /></span>
                    <span className="min-w-0 text-fg/90">
                      {row.label}
                      {row.note && <span className="text-muted"> · {row.note}</span>}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          ))}
          <p className="m-0 text-[11px] leading-snug text-muted">Rings show once you zoom in far enough to tell them from the place. Armistice and monitored zones follow the Ship tab's cautions.</p>
        </div>
      )}
    </div>
  );
}
