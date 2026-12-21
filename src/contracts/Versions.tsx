// Game versions on the Missions and Blueprints pages: the "Game version" filter field (New in this build / Changed
// in), the New / Changed row tag, a row's change list for the detail panel, the "Compare versions" view and the words
// that say what a version is here. "Added in" is the first-seen index's (data.ts addedOf: the Added column, filter and
// detail line); changes and removed records are the snapshots'. Pure helpers: ./data.ts (versionDiff ...).
import { useState, type ReactNode } from "react";
import { Button } from "../ui/Button.tsx";
import type { DefItem } from "../ui/DefList.tsx";
import { Select, type SelectOption } from "../ui/Select.tsx";
import { Tag } from "../ui/Tag.tsx";
import { cn } from "../ui/tokens.ts";
import {
  addedOf, buildIndex, changesOf, changeWords, nounsWithout, snapsOf, SOURCE_NOUN, uncheckedIn, type RemovedEntry, type SeenInfo, type VersionDiff,
  type VersionMode, type Versioned, type Versions,
} from "./data.ts";

/** the plain words every version view repeats */
export const VERSION_WORDS = "Changes are what the files show between two of our snapshots (game builds we have snapshots of, not every patch). Added in comes from the first-seen index of the published dumps.";

/** "5.0.205.33738 · LIVE" */
export function buildLabel(v: Versions, i: number): string {
  const b = v.builds[i] ?? "";
  const marks = [b === v.live ? "LIVE" : "", b === v.ptu ? "PTU" : ""].filter(Boolean);
  return marks.length ? `${b} · ${marks.join(" · ")}` : b;
}

/** builds as Select options, newest first */
export function buildOptions(v: Versions, upTo = v.builds.length - 1): SelectOption[] {
  return v.builds.map((_, i) => i).filter((i) => i <= upTo).reverse().map((i) => ({ value: v.builds[i], label: buildLabel(v, i) }));
}

/** the small row tag: first seen in, or changed in, the build of the file */
export function VersionTag({ ver, build }: { ver: "new" | "changed" | null | undefined; build?: string }) {
  if (!ver) return null;
  return ver === "new"
    ? <Tag tone="info" title={`First seen in this build${build ? ` (${build})` : ""}, by the first-seen index`}>new</Tag>
    : <Tag tone="violet" title={`Changed in this build${build ? ` (${build})` : ""}`}>changed</Tag>;
}

const MODES: { value: VersionMode; label: string; needsBuild: boolean }[] = [
  { value: "", label: "Any", needsBuild: false },
  { value: "new", label: "New in this build", needsBuild: false },
  { value: "changed", label: "Changed in", needsBuild: true },
];

/** "contracts and broker entries" */
const andList = (xs: readonly string[]): string => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);

/** the snapshots of the sources that have fewer than the table: "Contracts snapshots: 4.10.201.48085, 5.0.203.55743, …" */
function partialSnaps(v: Versions, srcs: readonly string[]): string {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const s of srcs) {
    const n = SOURCE_NOUN[s] ?? s, h = snapsOf(v, s);
    if (seen.has(n) || h.length >= v.builds.length) continue;
    seen.add(n);
    out.push(`${n} snapshots: ${h.map((i) => v.builds[i]).join(", ")}`);
  }
  return out.join("; ");
}

/** a carried bake's note: the builds whose changes were not looked for */
const uncheckedNote = (v: Versions, idx: readonly number[]): string =>
  idx.length ? `${idx.map((i) => v.builds[i]).join(", ")} ${idx.length === 1 ? "was" : "were"} baked without snapshots: changes into ${idx.length === 1 ? "it" : "them"} were not looked for (removed records are against the previous bake).` : "";

/** the Game version filter: New in this build (the first-seen index), or Changed in a build (the snapshots). `srcs`:
 *  the sources the page lists (missions: c / l / b, blueprints: bp), to say which of them have no snapshot at the
 *  picked build. `seen`: the file has a first-seen index. */
export function VersionField({ v, seen, ver, vb, onChange, idPrefix, srcs = ["bp"] }: {
  v: Versions | null; seen: boolean; ver: VersionMode; vb: string; onChange: (p: { ver: VersionMode; vb: string }) => void; idPrefix: string; srcs?: readonly string[];
}) {
  const modes = MODES.filter((m) => (m.value === "new" ? seen : m.value === "changed" ? !!v : true));
  if (modes.length < 2) return <p className="m-0 text-[11px] text-muted">This file has no game-version history.</p>;
  const mode = MODES.find((m) => m.value === ver) ?? MODES[0];
  const opts = v ? buildOptions(v) : [];
  const pickBuild = v ? (vb && v.builds.includes(vb) ? vb : v.builds[v.last]) : "";
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <span id={`${idPrefix}-ver`} className="text-xs font-medium text-fg/85">Game version</span>
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <Select size="sm" aria-labelledby={`${idPrefix}-ver`} className="w-auto min-w-[9.5rem]" value={ver}
          options={modes.map((m) => ({ value: m.value, label: m.label }))}
          onValueChange={(m) => {
            const next = MODES.find((x) => x.value === m) ?? MODES[0];
            onChange({ ver: next.value, vb: next.needsBuild ? pickBuild : "" });
          }} />
        {mode.needsBuild && (
          <Select size="sm" aria-label="Build" className="w-auto min-w-[11rem]" value={pickBuild} options={opts}
            onValueChange={(b) => onChange({ ver, vb: b })} />
        )}
      </div>
      {mode.needsBuild && v && <BuildNote v={v} b={buildIndex(v, pickBuild)} srcs={srcs} />}
      <span className="text-[11px] leading-snug text-muted">
        {ver === "changed" ? "Differs from the previous snapshot of its kind in a field we compare. Only builds we have snapshots of." : "New: first seen in the build of this file, by the first-seen index. For a game version, use Added in."}
      </span>
    </div>
  );
}

/** what the picked build cannot say: kinds with no snapshot there, a build whose changes were not looked for */
function BuildNote({ v, b, srcs }: { v: Versions; b: number; srcs: readonly string[] }) {
  if (b < 0) return null;
  const without = nounsWithout(v, srcs, b);
  const unchecked = uncheckedIn(v, b - 1, b);
  if (!without.length && !unchecked.length) return null;
  return (
    <span className="text-[11px] leading-snug text-warning-ink">
      {without.length ? `No ${andList(without)} snapshot at ${v.builds[b]}: no ${andList(without)} are listed as changed in it (${partialSnaps(v, srcs)}). ` : ""}
      {uncheckedNote(v, unchecked)}
    </span>
  );
}

/** the detail panel's change lines: gaps, then every change (build: what). When it was added is the detail's
 *  "Added" line (the first-seen index), not repeated here. */
export function VersionHistory({ v, r, names, gaps = [] }: { v: Versions | null; r: Versioned; names: Record<string, string>; gaps?: readonly RemovedEntry[] }) {
  if (!v) return <p className="m-0 text-xs text-muted">This file has no change history (baked before it).</p>;
  const ch = changesOf(v, r, names);
  return (
    <div className="flex flex-col gap-1.5 text-[13px]">
      {gaps.map((g) => <p key={`${g[4]}-${g[6]}`} className="m-0 text-fg/90">Not in {v.builds[g[4]]}{g[6]! - g[4] > 1 ? ` to ${v.builds[g[6]! - 1]}` : ""}; back in {v.builds[g[6]!]}</p>)}
      {ch.length ? (
        <ul className="m-0 flex list-none flex-col gap-1 p-0">
          {ch.map((c) => (
            <li key={c.build} className="flex min-w-0 flex-wrap gap-x-2">
              <span className="font-mono text-xs text-fg/85">{buildLabel(v, c.build)}</span>
              <span className="text-fg/80">changed: {c.what.join(", ")}</span>
            </li>
          ))}
        </ul>
      ) : <p className="m-0 text-xs text-muted">No change in the fields we compare, {v.builds[0]} to {v.builds[v.last]}.</p>}
      <p className="m-0 text-[11px] leading-snug text-muted">{VERSION_WORDS}{v.from === "carried" ? ` This file was baked without snapshots: its history is carried over from the last bake. ${uncheckedNote(v, uncheckedIn(v, -1, v.last))}` : ""}</p>
    </div>
  );
}

/** the "Changes between builds" entry of How to read this (the Added in entry is the page's own caveat). `srcs`: the
 *  sources the page lists */
export function versionsCaveat(v: Versions | null, noun: string, srcs: readonly string[] = ["bp"]): DefItem {
  if (!v) return { term: "Changes between builds", children: <>This file was baked before changes were recorded: no change history is shown.</> };
  const partial = partialSnaps(v, srcs);
  const unchecked = uncheckedIn(v, -1, v.last);
  return {
    term: "Changes between builds", tag: "data",
    children: <>Changed and removed {noun}s come from our snapshots of the game files: {v.builds.length} builds, {v.builds[0]} to {v.builds[v.last]}, not every patch. A change is a difference from the previous snapshot of its kind in a few fields that every snapshot states the same way (an extractor format change is not counted; blueprint slot labels are not compared). {partial ? `Not every snapshot holds every kind of record (${partial}): between two snapshots of its kind nothing is known about a record, and Compare leaves a kind's changes out when From or To has no snapshot of it. ` : ""}When a {noun} was added is not read from the snapshots: Added in, the New chip and Compare's Added list follow the first-seen index. {v.from === "carried" ? `This file was baked without snapshots: its changes are carried over from the last bake. ${uncheckedNote(v, unchecked)} ` : ""}Build numbers are as the files give them; no patch names or dates are implied.</>,
  };
}

/** how many entries a Compare list shows before "Show all" */
const FIRST = 150;

function DiffList<T>({ title, items, render, empty, note }: { title: string; items: readonly T[]; render: (x: T) => ReactNode; empty: string; note?: ReactNode }) {
  const [all, setAll] = useState(false);
  const shown = all ? items : items.slice(0, FIRST);
  return (
    <section className="min-w-0 rounded-lg border border-line-soft bg-void/30 p-2.5">
      <h3 className="m-0 mb-1.5 flex items-baseline gap-2 font-orbitron text-xs font-bold uppercase tracking-[0.16em] text-muted">
        {title}<span className="font-mono text-[11px] font-normal tracking-normal text-fg/85 tabular-nums">{items.length.toLocaleString("en-US")}</span>
      </h3>
      {note && <p className="m-0 mb-1.5 text-[11px] leading-snug text-muted">{note}</p>}
      {items.length ? (
        <ul className="m-0 flex list-none flex-col p-0">{shown.map(render)}</ul>
      ) : <p className="m-0 text-xs text-muted">{empty}</p>}
      {items.length > FIRST && <Button size="xs" variant="ghost" className="mt-1" onClick={() => setAll(!all)}>{all ? "Show fewer" : `Show all ${items.length.toLocaleString("en-US")}`}</Button>}
    </section>
  );
}

export interface CompareProps {
  v: Versions | null;
  /** the first-seen index (Added list) */
  seen?: SeenInfo;
  from: number;
  to: number;
  onRange: (p: { vfrom: string; vto: string }) => void;
  diff: VersionDiff;
  /** a row's name and an extra line (giver, kind) */
  label: (row: number) => { name: string; meta?: string; untitled?: boolean };
  /** a row's record (id, source, history) */
  row: (row: number) => Versioned;
  onOpen: (id: string) => void;
  selected: string;
  names: Record<string, string>;
  /** "contracts" / "blueprints" */
  noun: string;
  /** the filters the lists follow, in words ("released contracts", "") */
  scope?: string;
  /** a line under the scope: changes the filters hide (with a button to show them) */
  extra?: ReactNode;
  /** the sources the page lists (missions: c / l / b), for the "no snapshot of this kind" note */
  srcs?: readonly string[];
}

/** Compare versions: pick From and To; what was added, changed and removed between them */
export function CompareView({ v, seen, from, to, onRange, diff, label, row, onOpen, selected, names, noun, scope, extra, srcs = ["bp"] }: CompareProps) {
  if (!v || v.builds.length < 2) {
    return <div className="rounded-lg border border-line-soft p-4 text-sm text-muted">This file has {v ? "one snapshot only" : "no game-version history"}: there is nothing to compare.</div>;
  }
  const lo = Math.min(from, to), hi = Math.max(from, to);
  const rowOf = row;
  const leftSrcs = Object.keys(diff.left).filter((s) => diff.left[s] > 0);
  const leftNouns = [...new Set(leftSrcs.map((s) => SOURCE_NOUN[s] ?? s))];
  const leftN = leftSrcs.reduce((n, s) => n + diff.left[s], 0);
  const missing = [lo, hi].filter((b) => nounsWithout(v, leftSrcs, b).length).map((b) => v.builds[b]);
  const leftNote = leftN ? `Changes of ${leftN.toLocaleString("en-US")} ${andList(leftNouns)} not checked: no snapshot of them at ${andList(missing)} (${partialSnaps(v, leftSrcs)}). Pick two builds that have one to compare them.` : "";
  const unchecked = uncheckedIn(v, lo, hi);
  const item = (i: number, extra?: ReactNode) => {
    const id = rowOf(i).id, l = label(i);
    return (
      <li key={id} className="min-w-0">
        <button type="button" onClick={() => onOpen(id)} aria-current={selected === id || undefined}
          className={cn("flex w-full min-w-0 flex-col items-start rounded-md px-1.5 py-1 text-left hover:bg-card focus-visible:outline-2 focus-visible:outline-accent pointer-coarse:min-h-11",
            selected === id && "bg-card ring-1 ring-accent/60")}>
          <span className={cn("w-full min-w-0 truncate text-[13px] text-fg", l.untitled && "italic text-fg/80")}>{l.name}</span>
          {(l.meta || extra) && <span className="w-full min-w-0 truncate text-[11px] text-muted">{[l.meta, extra].filter(Boolean).map((x, i) => <span key={i}>{i ? " · " : ""}{x}</span>)}</span>}
        </button>
      </li>
    );
  };
  const gone = (x: RemovedEntry, what: string) => (
    <li key={`${x[0]}-${x[4]}`} className="min-w-0 px-1.5 py-1">
      <span className="block min-w-0 truncate text-[13px] text-fg/85">{x[1]}</span>
      <span className="block min-w-0 truncate text-[11px] text-muted">{what}</span>
    </li>
  );
  return (
    <div className="flex min-w-0 flex-col gap-3">
      <div className="flex min-w-0 flex-col gap-2 rounded-lg border border-line-soft bg-card/70 p-2.5">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <span id="vc-from" className="text-xs text-muted">From</span>
          <Select size="sm" aria-labelledby="vc-from" className="w-auto min-w-[11rem]" value={v.builds[from]} options={buildOptions(v)}
            onValueChange={(b) => onRange({ vfrom: b, vto: v.builds[to] })} />
          <span id="vc-to" className="text-xs text-muted">to</span>
          <Select size="sm" aria-labelledby="vc-to" className="w-auto min-w-[11rem]" value={v.builds[to]} options={buildOptions(v)}
            onValueChange={(b) => onRange({ vfrom: v.builds[from], vto: b })} />
          {from > to && <span className="text-[11px] text-warning-ink">read as {v.builds[lo]} to {v.builds[hi]}</span>}
        </div>
        <p className="m-0 text-[11px] leading-snug text-muted">
          {VERSION_WORDS} {from === to ? "Pick two different builds." : `Between ${v.builds[lo]} and ${v.builds[hi]}${scope ? `, ${scope}` : ""}.`}
        </p>
        {from !== to && leftNote && <p className="m-0 text-[11px] leading-snug text-warning-ink">{leftNote}</p>}
        {from !== to && unchecked.length > 0 && <p className="m-0 text-[11px] leading-snug text-warning-ink">{uncheckedNote(v, unchecked)} The Changed list cannot show them.</p>}
        {from !== to && extra}
      </div>
      {from !== to && (
        <div className="grid min-w-0 gap-3 lg:grid-cols-3">
          <DiffList title="Added" items={diff.added}
            empty={seen ? `No ${noun} first seen in this range.` : "This file has no first-seen index: added records are not known."}
            note={seen ? "First seen after From, up to To, by the first-seen index (its builds need not be ours; records already in its oldest build are never listed)." : undefined}
            render={(i) => {
              const a = addedOf(seen, rowOf(i));
              return item(i, a ? `added in ${a.version} · first seen ${a.build}${a.ptuOnly ? " · PTU only" : ""}` : undefined);
            }} />
          <DiffList title="Changed" items={diff.changed} empty={unchecked.length ? `No ${noun} changed in the fields we compare, in the builds that were checked.` : `No ${noun} changed in the fields we compare.`}
            render={(c) => item(c.row, changeWords(c.codes, names).join(", "))} />
          <DiffList title="Removed" items={diff.removed} empty={`No ${noun} gone in this range.`}
            note={diff.removed.length ? "Not in the newer build: shown by name only, as their last file gave it. They follow the search text only (no other filter knows them)." : "The Removed list follows the search text only."}
            render={(x) => gone(x, x[6] !== undefined ? `last seen ${v.builds[x[3]]} · gone in ${v.builds[x[4]]} · back in ${v.builds[x[6]]}` : `last seen ${v.builds[x[3]]} · gone in ${v.builds[x[4]]}`)} />
          {diff.back.length > 0 && (
            <DiffList title="Back" items={diff.back} empty=""
              note="Missing from a snapshot up to From and in the files again by To (snapshots). Not added: the Added list is the first-seen index's."
              render={(b) => item(b.row, `back in ${v.builds[b.gap[6]!]} (not in ${v.builds[b.gap[4]]})`)} />
          )}
        </div>
      )}
    </div>
  );
}
