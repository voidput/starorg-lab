import { memo, useCallback, useDeferredValue, useMemo, useState, type MouseEvent } from "react";
import { shipSignal, verdict, type Model, type Pose, type Ship, type Verdict } from "../cm.ts";
import { cmName, k, pct, shipCM, shortMis, SIGNAME, type Index } from "./lib.ts";
import { SegmentedControl } from "../ui/SegmentedControl.tsx";
import { TableCaption, TABLE_CLS } from "../ui/Table.tsx";
import { cn, field } from "../ui/tokens.ts";

export interface MatrixView {
  fShip: string; fSize: string; fKind: "" | "missile" | "torpedo"; fSig: "" | "Infrared" | "Electromagnetic" | "CrossSection";
  fCM: "decoy" | "noise"; sortKey: string; sortDir: 1 | -1;
}
export const MATRIX_DEFAULT: MatrixView = { fShip: "", fSize: "", fKind: "", fSig: "", fCM: "decoy", sortKey: "name", sortDir: 1 };

interface Props {
  ix: Index; md: Model; pose: Pose; view: MatrixView;
  /** lock quality 0..1 (amplifier ramp in the pull test) */
  lq: number;
  setView: (p: Partial<MatrixView>) => void;
  selShip: string; onPick: (id: string) => void;
}

const CELL: Record<Verdict, string> = { nolock: "c-nolock", immune: "c-immune", partial: "c-partial", flareable: "c-flareable" };
const COLS: [string, string][] = [["name", "Ship"], ["size", "S"], ["len", "L m"], ["hp", "Sh+Ar"], ["ir", "IR"], ["em", "EM"], ["cs", "CS"], ["cm", ""]];
/** stat columns hidden below `sm` so verdict cells fit on a phone */
const PHONE_HIDE = new Set(["len", "hp", "ir", "em", "cs"]);
const hideSm = (key: string) => (PHONE_HIDE.has(key) ? "max-sm:hidden" : "");

type Row = {
  s: Ship; cm: ReturnType<typeof shipCM>; ir: number; em: number; cs: number;
  cells: { v: Verdict; txt: string; title: string }[];
};

/** one ship row; rows are memoised so filtering / sorting only re-renders what changed */
const MatrixRow = memo(function MatrixRow({ r, sel, onPick }: { r: Row; sel: boolean; onPick: (id: string) => void }) {
  return (
    <tr className={cn(TABLE_CLS.tr, "group", sel && "sel")}>
      <td className={cn(TABLE_CLS.tdSticky, "max-w-none overflow-visible px-0 group-hover:bg-elevated")}>
        {/* scroll-margin keeps a focused row out from under the sticky header row (WCAG 2.4.11) */}
        <button type="button" onClick={() => onPick(r.s.id)} title={`Select ${r.s.name} as target`}
          className="block w-full max-w-[8.5rem] scroll-mt-40 truncate px-2 py-1 text-left text-fg/90 hover:text-accent-300 sm:max-w-[15rem] pointer-coarse:min-h-11">
          {r.s.name}
        </button>
      </td>
      <td>{r.s.size}</td><td className="max-sm:hidden">{r.s.bbox.y}</td><td className="max-sm:hidden">{k(r.s.shield + r.s.armor)}</td>
      <td className="max-sm:hidden">{k(r.ir)}</td><td className="max-sm:hidden">{k(r.em)}</td><td className="max-sm:hidden">{k(r.cs)}</td>
      <td>{r.cm ? <>{r.cm.count} <span className="text-muted">{cmName(r.cm.c).split(" ")[0]}</span></> : "—"}</td>
      {r.cells.map((c, i) => <td key={i} className={cn("min-w-8 text-center", CELL[c.v])} title={c.title}>{c.txt}</td>)}
    </tr>
  );
});

/** Ships × missiles verdict matrix (247 × 43 cells), memoised on everything it depends on. */
export const CompareTable = memo(function CompareTable({ ix, md, pose, lq, view, setView, selShip, onPick }: Props) {
  const { fShip, fSize, fKind, fSig, fCM, sortKey, sortDir } = view;
  const { az, el, emPct, irPct, mode } = pose;
  const stack = md.roll === "stack";

  // verdicts: once per data / model / pose / missile filter / CM type (the expensive part)
  const rows = useMemo(() => {
    const p: Pose = { az, el, emPct, irPct, mode };
    const cmWord = fCM === "decoy" ? "flares" : "noise";
    const mis = ix.D.missiles.filter((m) => (!fKind || m.kind === fKind) && (!fSig || m.signal === fSig));
    const all: Row[] = ix.D.ships.map((s) => {
      const cm = shipCM(ix, s, fCM);
      return {
        s, cm,
        ir: shipSignal(s, "Infrared", p), em: shipSignal(s, "Electromagnetic", p), cs: shipSignal(s, "CrossSection", p),
        cells: mis.map((m) => {
          const stock = cm?.count ?? 0;
          const v = verdict(m, s, p, cm?.c, md, { stock, lockQuality: lq });
          // stack: a cell is CMs per release (certain pull; from–to when a smaller burst already has a chance)
          const need = v.needMin < v.need ? `${v.needMin}–${v.need}` : `${v.need}`;
          const why = v.v === "nolock" ? ""
            : stack ? (isFinite(v.need) ? `, ${need} ${cmWord} per release to pull (carries ${stock})${v.v === "immune" ? ": not enough" : ""}` : `, ${cmWord} can't pull it`)
            : `, ${fCM} pull ${pct(v.pOne)}`;
          return {
            v: v.v,
            txt: v.v === "nolock" ? "✓" : v.v === "immune" ? "×" : v.v === "flareable" ? "CM" : stack ? need : pct(v.pOne),
            title: `${s.name} vs ${m.name}: signal ×${v.lock.ratio.toFixed(2)} of lock min${why}`,
          };
        }),
      };
    });
    return { mis, all };
  }, [ix, md, lq, stack, az, el, emPct, irPct, mode, fKind, fSig, fCM]);

  // name / size filter + sort: cheap, over the rows above. The typed filter is deferred so typing stays responsive.
  const qShip = useDeferredValue(fShip);
  const ships = useMemo(() => {
    const q = qShip.trim().toLowerCase();
    const keyOf = (r: Row): number | string => {
      switch (sortKey) {
        case "size": return r.s.size; case "len": return r.s.bbox.y; case "ir": return r.ir; case "em": return r.em; case "cs": return r.cs;
        case "cm": return r.cm?.count ?? 0; case "hp": return r.s.shield + r.s.armor; default: return r.s.name;
      }
    };
    return rows.all
      .filter((r) => (!q || r.s.name.toLowerCase().includes(q)) && (!fSize || String(r.s.size) === fSize))
      .map((r) => ({ r, key: keyOf(r) }))
      .sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0) * sortDir)
      .map(({ r }) => r);
  }, [rows, qShip, fSize, sortKey, sortDir]);
  const grid = { mis: rows.mis, ships };

  // tap / click a cell → its details (title= alone is hover-only)
  const [detail, setDetail] = useState("");
  const onCell = useCallback((e: MouseEvent<HTMLTableSectionElement>) => {
    const td = (e.target as HTMLElement).closest("td[title]");
    if (td) setDetail(td.getAttribute("title") ?? "");
  }, []);

  const body = useMemo(() => (
    <tbody onClick={onCell}>
      {grid.ships.map((r) => <MatrixRow key={r.s.id} r={r} sel={r.s.id === selShip} onPick={onPick} />)}
    </tbody>
  ), [grid.ships, selShip, onPick, onCell]);

  const sortBy = (key: string) => setView({ sortKey: key, sortDir: sortKey === key ? (-sortDir as 1 | -1) : 1 });

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-muted">
        <label className="flex min-w-0 items-center gap-2">
          Ships
          <input type="search" value={fShip} onChange={(e) => setView({ fShip: e.target.value })} placeholder="name filter" aria-label="Filter ships by name"
            className={cn(field, "h-8 w-40 px-2.5 pointer-coarse:h-11")} />
        </label>
        <span className="flex items-center gap-2">Size
          <SegmentedControl aria-label="Ship size" value={fSize || "all"} onValueChange={(v) => setView({ fSize: v === "all" ? "" : v })}
            options={["all", "1", "2", "3", "4", "5", "6"].map((v) => ({ value: v, label: v }))} />
        </span>
        <span className="flex items-center gap-2">Missiles
          <SegmentedControl aria-label="Missile kind" value={fKind || "all"} onValueChange={(v) => setView({ fKind: v === "all" ? "" : (v as MatrixView["fKind"]) })}
            options={[{ value: "all", label: "all" }, { value: "missile", label: "missiles" }, { value: "torpedo", label: "torpedoes" }]} />
        </span>
        <span className="flex items-center gap-2">Signal
          <SegmentedControl aria-label="Seeker signal" value={fSig || "all"} onValueChange={(v) => setView({ fSig: v === "all" ? "" : (v as MatrixView["fSig"]) })}
            options={[{ value: "all", label: "all" }, { value: "Infrared", label: "IR" }, { value: "Electromagnetic", label: "EM" }, { value: "CrossSection", label: "CS" }]} />
        </span>
        <span className="flex items-center gap-2">vs
          <SegmentedControl aria-label="Countermeasure compared" value={fCM} onValueChange={(v) => setView({ fCM: v })}
            options={[{ value: "decoy", label: "ship's flares" }, { value: "noise", label: "ship's noise" }]} />
        </span>
      </div>
      <div className="mb-2 flex flex-wrap items-center gap-1.5 text-xs">
        <span className="rounded px-1.5 py-0.5 matrix-chip c-nolock">no lock</span>
        <span className="rounded px-1.5 py-0.5 matrix-chip c-immune">locks, CM can't pull it (or not enough carried)</span>
        <span className="rounded px-1.5 py-0.5 matrix-chip c-partial">{stack ? "locks, needs a burst: CMs per release" : "locks, CM % chance per decoy"}</span>
        <span className="rounded px-1.5 py-0.5 matrix-chip c-flareable">locks, one CM pulls it</span>
        <span className="text-muted">uses aspect + emission levels above · click a ship to select it · click a header to sort · tap a cell for details · {grid.ships.length} ships × {grid.mis.length} missiles</span>
      </div>
      <p aria-live="polite" className="mb-2 min-h-4 font-mono text-xs text-muted">{detail}</p>
      <div className={cn("matrix max-h-[70vh] [contain-intrinsic-size:auto_70vh] [content-visibility:auto]", TABLE_CLS.frame)}>
        <table className={cn(TABLE_CLS.table, "[&_td]:border-b [&_td]:border-line-soft [&_td]:px-1.5 [&_td]:py-1 [&_td]:text-right [&_td]:whitespace-nowrap")}>
          <TableCaption>Ships against missiles: does each missile lock, and what it takes to pull it</TableCaption>
          <thead>
            <tr>
              {COLS.map(([key, lab], i) => (
                <th key={key} aria-sort={sortKey === key ? (sortDir > 0 ? "ascending" : "descending") : undefined}
                  className={cn(TABLE_CLS.th, "h-auto p-0 align-bottom font-mono font-normal", i === 0 && TABLE_CLS.thSticky, hideSm(key))}>
                  {/* scroll-margin-left: a focused sort button isn't left under the sticky Ship column */}
                  <button type="button" onClick={() => sortBy(key)} className={cn("w-full px-1.5 py-1.5 hover:text-fg pointer-coarse:min-h-11", i === 0 ? "text-left" : "scroll-ml-[9.5rem] text-right sm:scroll-ml-[16rem]")}>
                    {key === "cm" ? (fCM === "decoy" ? "Flares" : "Noise") : lab}{sortKey === key ? (sortDir > 0 ? " ▲" : " ▼") : ""}
                  </button>
                </th>
              ))}
              {grid.mis.map((m) => (
                <th key={m.id} title={m.name} className={cn(TABLE_CLS.th, "mcol h-36 px-1 py-1.5 text-left font-mono font-normal")}>
                  S{m.size} {SIGNAME[m.signal]} {shortMis(m.name)}
                </th>
              ))}
            </tr>
          </thead>
          {body}
        </table>
      </div>
    </div>
  );
});
