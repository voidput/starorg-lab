// Components on this ship: fixed order (the kill-order ranking), fire paths, distortion, heat and details.
import { memo, useMemo } from "react";
import {
  deathThermal, distortionMisfire, heatCascade, hitsToKill, igniteChance, igniteRadius, isPhysical, killCost, misfireFire, rankKey, T_AMBIENT,
  type DmgType, type FireData, type FireShip, type Gun, type Part, type Priority,
} from "../firemodel.ts";
import { DataTable, type Column, type RowState } from "../ui/DataTable.tsx";
import { Dash } from "../ui/Table.tsx";
import { Tag } from "../ui/Tag.tsx";
import { Tooltip } from "../ui/Tooltip.tsx";
import { HIDDEN_NOTE, k, MISFIRE_UNCONFIRMED, partLabel, pct, portList, secs, why } from "./lib.ts";

const NO_SORT = { key: "", dir: 1 as const };
const noop = () => {};

const Head = ({ top, sub }: { top: string; sub: string }) => (
  <span className="inline-flex flex-col items-end leading-tight"><span>{top}</span><span className="font-normal text-muted/80">{sub}</span></span>
);

/** pill with its help text as a tooltip (hover, focus) */
const Pill = ({ tip, children, tone, dashed }: { tip?: string; children: string; tone?: "orange" | "critical" | "warning"; dashed?: boolean }) => {
  const tag = <Tag tone={tone} dashed={dashed}>{children}</Tag>;
  return tip ? <Tooltip content={tip}><span tabIndex={0} className="inline-flex rounded-md">{tag}</span></Tooltip> : tag;
};

function paths(p: Part) {
  const c = igniteChance(p), th = deathThermal(p), mf = misfireFire(p);
  const out = [
    c > 0 && <Pill key="f" tone="orange">{`dies → ${pct(c)} fire`}</Pill>,
    th > 0 && <Pill key="b" tone="critical" tip={`When destroyed it explodes; this explosion carries ${th} thermal damage, and thermal explosion damage can start a fire`}>{`death blast ${th} thermal`}</Pill>,
    mf > 0 && <Pill key="m" tone="warning" tip={MISFIRE_UNCONFIRMED}>misfire → fire?</Pill>,
    isPhysical(p) === false && <Pill key="h" dashed tip={`${HIDDEN_NOTE} Port: ${portList(p)}.`}>not physical?</Pill>,
  ].filter(Boolean);
  return out.length ? <span className="inline-flex flex-wrap gap-1">{out}</span> : <span className="font-sans text-muted">no fire path</span>;
}

function hitsCell(p: Part, v: Record<string, number> | null) {
  if (!v) return <Dash />;
  const n = hitsToKill(p, v);
  return !isFinite(n) ? <span className="text-critical-ink">∞</span> : <span className={n <= 1 ? "text-nominal-ink" : n <= 3 ? "text-warning-ink" : undefined}>{n}</span>;
}

function distCell(p: Part, gun: Gun | undefined, v: Record<string, number> | null) {
  const dm = distortionMisfire(p, v, gun?.rate);
  if (!dm) return <Dash />;
  return (
    <span className="inline-flex flex-col items-end leading-tight">
      <span className={dm.fire ? "text-warning-ink" : "text-muted"} title={`${pct(dm.ratio)} of a ${k(dm.max)} pool${dm.fire ? "; its top misfire level is a fire" : "; its misfire levels pick no effect in the records"}`}>{k(dm.need)}</span>
      {dm.hits != null && (isFinite(dm.hits)
        ? <span className="text-muted"><b className="font-medium text-fg">{dm.hits}</b> hit{dm.hits === 1 ? "" : "s"}{dm.seconds != null ? ` · ${dm.seconds.toFixed(1)} s` : ""}</span>
        : <span className="text-critical-ink">never</span>)}
    </span>
  );
}

function inFire(p: Part, D: FireData) {
  const c = heatCascade(p, D.rules.convectionTemp);
  if (!c || (c.tMisfire == null && c.tOverheat == null)) return <Dash />;
  const m = secs(c.tMisfire), o = secs(c.tOverheat);
  return <><span className={c.fireAfterMisfire > 0 && m !== "—" ? "text-warning-ink" : undefined}>{m}</span> <span className="text-muted">/</span> {o}</>;
}

export interface PartsTableProps { D: FireData; s: FireShip; t: DmgType; prio: Priority; penalty: number; gun: Gun | undefined; vec: Record<string, number> | null }

export const PartsTable = memo(function PartsTable({ D, s, t, prio, penalty, gun, vec }: PartsTableProps) {
  const rows = useMemo(() => {
    const po = { priority: prio, penalty };
    const kOf = (p: Part): [number, number] => { const c = igniteChance(p); return c ? rankKey(p, killCost(p, t), c, po) : [isPhysical(p) === false && po.priority === "first" ? 1 : 0, Infinity]; };
    return [...s.parts].sort((a, b) => {
      const ka = kOf(a), kb = kOf(b);
      return ka[0] - kb[0] || ka[1] - kb[1] || killCost(a, t) - killCost(b, t);
    });
  }, [s, t, prio, penalty]);

  const columns = useMemo((): Column<Part>[] => [
    { key: "c", header: "Component", sticky: true, cell: (p) => <>{partLabel(p)}{p.size ? <span className="text-muted"> S{p.size}</span> : null}</>, cellTitle: (p) => partLabel(p) },
    { key: "n", header: "#", cell: (p) => p.count, cellClass: () => "text-muted" },
    { key: "hp", header: "HP", cell: (p) => k(p.hp) },
    { key: "m", header: `×${t}`, cell: (p) => p.mult[t] ?? 1 },
    { key: "kc", header: "Kill cost", cell: (p) => k(killCost(p, t)) },
    {
      key: "hits", header: <Head top="Hits" sub={gun?.name ?? (vec ? "manual" : "pick a gun")} />,
      help: "Hits of your gun (or manual per-hit) to take one from full health to Destroyed, after the component's damage multipliers. Does not include shields / armor in front of it.",
      cell: (p) => hitsCell(p, vec),
    },
    { key: "ig", header: "Ignite", cell: (p) => { const c = igniteChance(p); return c ? pct(c) : <Dash />; } },
    { key: "rad", header: "Fire radius", cell: (p) => (igniteChance(p) ? `${igniteRadius(p)} m` : <Dash />) },
    { key: "pf", header: "Per fire", cell: (p) => { const c = igniteChance(p); return c ? k(killCost(p, t) / c) : <Dash />; } },
    {
      key: "dist", header: <Head top="Distortion" sub="to misfire" />,
      help: "Hypothesis: distortion damage that fills the part's distortion pool to its misfire trigger (misfire condition distortion 0.6 x pool max). With a distortion gun picked: hits and seconds of fire. Shields / armor in front not counted. Whether misfires happen live is unconfirmed.",
      cell: (p) => distCell(p, gun, vec),
    },
    {
      key: "fire", header: <Head top="In a fire" sub="misfire / overheat" />,
      help: `Hypothesis: seconds to reach the misfire / overheat temperature when the room around it burns at ${D.rules.convectionTemp} K, starting from its minCoolingTemperature (else ${T_AMBIENT} K). — = never gets there, temperature disabled, or no data.`,
      cell: (p) => inFire(p, D),
    },
    { key: "paths", header: "Fire paths", align: "left", divider: true, cell: (p) => paths(p) },
    { key: "why", header: "Details", align: "left", wrap: true, cell: (p) => why(p, D) },
  ], [D, t, gun, vec]);

  const state = (p: Part): RowState | undefined => {
    const c = igniteChance(p);
    if (c >= 1) return "sure";
    if (c === 0 && !deathThermal(p) && !misfireFire(p)) return "none";
    return isPhysical(p) === false ? "dim" : undefined;
  };
  // a not-physical part keeps its 55% opacity also when it is a "sure" / "none" row
  const dimCells = (p: Part) => (isPhysical(p) === false && state(p) !== "dim" ? "opacity-55" : undefined);
  const cols = useMemo(() => columns.map((c) => ({ ...c, cellClass: (p: Part) => [c.cellClass?.(p), dimCells(p)].filter(Boolean).join(" ") || undefined })), [columns]);

  return (
    <DataTable
      caption={`Components on the ${s.name}`}
      columns={cols}
      rows={rows}
      rowKey={(p) => p.id}
      sort={NO_SORT}
      onSortChange={noop}
      presorted
      rowState={state}
      empty={`${s.name}: no components in the records.`}
    />
  );
});
