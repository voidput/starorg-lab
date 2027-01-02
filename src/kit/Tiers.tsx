// Armour tier list: one slot at a time, in tiers S to D, as found and at each step of crafted quality (tiers.ts).
import { memo, useEffect, useMemo, useState } from "react";
import { ARMOR_SLOTS, SLOT_LABEL, type ArmorSlot, type KitDb, type KitRules } from "../kitmodel.ts";
import { loadJson, saveJson } from "../shared/persist.ts";
import { Card, Note } from "../ui/Card.tsx";
import { Button } from "../ui/Button.tsx";
import { Checkbox } from "../ui/Checkbox.tsx";
import { SegmentedControl } from "../ui/SegmentedControl.tsx";
import { Select } from "../ui/Select.tsx";
import { Table, TableCaption, TableFrame, TBody, TD, TH, THead, TR, TABLE_CLS } from "../ui/Table.tsx";
import { cn } from "../ui/tokens.ts";
import { BLOCK_FROM, isBlock, isCrafted, Q_STEPS, tierList, TIERS, type Metric, type Tier, type TierPiece } from "./tiers.ts";
import type { Settings } from "./state.ts";

const KEY = "lab:kit:tiers:v1";
const METRICS: { value: Metric; label: string; group: string }[] = [
  ...(["physical", "energy", "thermal", "biochemical", "distortion", "stun"] as const).map((t) => ({ value: t, label: `${t[0].toUpperCase()}${t.slice(1)} damage blocked`, group: "Damage" })),
  { value: "cold", label: "Cold it stands", group: "Environment" }, { value: "heat", label: "Heat it stands", group: "Environment" },
  { value: "rad", label: "Radiation dissipation", group: "Environment" },
  { value: "storage", label: "Storage", group: "Carrying" }, { value: "mass", label: "Mass (light first)", group: "Carrying" },
];
/** column order: the best craft beside the stock value, then the rest of the range */
const COLS = [Q_STEPS.length - 1, ...Q_STEPS.keys()].slice(0, Q_STEPS.length);
const RANKS = ["found", ...COLS.map((i) => String(Q_STEPS[i]))];
const WEIGHTS = ["", "Light", "Medium", "Heavy"];
const TONE: Record<Tier, string> = { S: "text-nominal-ink", A: "text-accent-300", B: "text-info", C: "text-warning-ink", D: "text-muted" };
const one = (v: number) => +v.toFixed(1);
const show = (v: number | null, m: Metric) =>
  (v == null ? "—" : isBlock(m) ? `${one(v * 100)}%` : m === "cold" || m === "heat" ? `${one(v)} °C` : m === "storage" ? `${Math.round(v).toLocaleString("en-US")} µSCU` : String(one(v)));

export const TiersPanel = memo(function TiersPanel({ db, rules, settings, wornIds, onWear }: {
  db: KitDb; rules: KitRules | null; settings: Settings;
  /** ids worn now, comma separated */
  wornIds: string;
  /** put a piece in the kit, crafted at `q` (null = as found) */
  onWear(id: string, slot: ArmorSlot, q: number | null): void;
}) {
  const [v, setV] = useState(() => {
    const s = loadJson<Record<string, unknown>>(KEY);
    return {
      slot: ARMOR_SLOTS.find((x) => x === s.slot) ?? "core" as ArmorSlot, metric: METRICS.find((x) => x.value === s.metric)?.value ?? "physical" as Metric,
      rank: RANKS.find((x) => x === s.rank) ?? "1000", craftable: s.craftable === true, weight: WEIGHTS.find((x) => x === s.weight) ?? "",
    };
  });
  useEffect(() => saveJson(KEY, v), [v]);
  const worn = useMemo(() => new Set(wornIds.split(",")), [wornIds]);
  const crafts = isCrafted(v.metric) && !!rules;
  const q = crafts && v.rank !== "found" ? Number(v.rank) : null;
  const rows = useMemo(() => tierList(db, rules, { slot: v.slot, metric: v.metric, q, craftable: v.craftable, weight: v.weight, mix: settings.mix, mit: settings.mit }),
    [db, rules, v.slot, v.metric, q, v.craftable, v.weight, settings.mix, settings.mit]);
  const cols = crafts ? Q_STEPS.length + 3 : 3;
  // heads stay opaque: rows scroll under them
  const head = (r: string) => (on(r) ? "text-fg" : "");
  const on = (r: string) => crafts && v.rank === r ? "text-fg font-semibold bg-elevated/50" : "";
  const range = (t: Tier, list: TierPiece[]) => {
    if (isBlock(v.metric)) return t === "S" ? `blocks ${BLOCK_FROM.S * 100}% or more` : t === "D" ? `under ${BLOCK_FROM.C * 100}%` : `${BLOCK_FROM[t] * 100}% and up`;
    const a = show(list[0].rank, v.metric), b = show(list[list.length - 1].rank, v.metric);
    return a === b ? a : `${a} to ${b}`;
  };
  return (
    <Card id="s-tiers" title="Armour tier list" description="Every armour piece by what it does on its own: as found, and crafted at each step of material quality up to the best, 1000.">
      <div className="mb-3 flex flex-col gap-2">
        <div className="overflow-x-auto"><SegmentedControl<ArmorSlot> aria-label="Armour slot" value={v.slot} onValueChange={(slot) => setV({ ...v, slot })} options={ARMOR_SLOTS.map((s) => ({ value: s, label: SLOT_LABEL[s] }))} /></div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <Select aria-label="Rank by" className="w-60" value={v.metric} onValueChange={(m) => setV({ ...v, metric: m as Metric })} options={METRICS} />
          {crafts && <Select aria-label="Quality to rank at" className="w-52" value={v.rank} onValueChange={(rank) => setV({ ...v, rank })}
            options={RANKS.map((r) => ({ value: r, label: r === "found" ? "Rank as found" : r === "1000" ? "Rank at max craft" : `Rank at quality ${r}` }))} />}
          <Select aria-label="Weight class" className="w-36" value={v.weight} onValueChange={(weight) => setV({ ...v, weight })} options={WEIGHTS.map((w) => ({ value: w, label: w || "All weights" }))} />
          {rules && <Checkbox label="Craftable only" checked={v.craftable} onCheckedChange={(craftable) => setV({ ...v, craftable })} />}
        </div>
      </div>
      {rows.length === 0 ? (
        <p className="m-0 text-sm text-muted">{v.slot === "backpack" && isBlock(v.metric) ? "Backpacks have no damage values in the game files. Rank them by storage or temperature." : "No piece fits these filters."}</p>
      ) : (
        <TableFrame>
          <Table>
            <TableCaption>{SLOT_LABEL[v.slot]} pieces in tiers by {METRICS.find((m) => m.value === v.metric)!.label.toLowerCase()}</TableCaption>
            <THead><TR>
              <TH className={TABLE_CLS.thSticky}>Piece</TH>
              <TH className={head("found")}>As found</TH>
              {crafts && COLS.map((i) => Q_STEPS[i]).map((s) => <TH key={s} className={head(String(s))}>{s === 1000 ? "Max craft" : `Q ${s}`}</TH>)}
              <TH><span className="sr-only">Wear</span></TH>
            </TR></THead>
            {TIERS.map((t) => {
              const list = rows.filter((r) => r.tier === t);
              return list.length > 0 && (
                <TBody key={t}>
                  <TR><th scope="rowgroup" colSpan={cols} className="border-b border-line bg-elevated/70 px-2 py-1.5 text-left font-sans">
                    <span className="sticky left-2 inline-flex items-baseline gap-2"><b className={cn("font-orbitron text-lg leading-none", TONE[t])}>{t}</b><span className="text-xs font-normal text-muted">{range(t, list)} · {list.length} piece{list.length === 1 ? "" : "s"}</span></span>
                  </th></TR>
                  {list.map((r) => {
                    const mine = r.pieces.find((p) => worn.has(p.id)), wq = r.craftable ? q : null;
                    const names = r.pieces.map((p) => p.name).join("\n");
                    return (
                      <TR key={r.key}>
                        <TD className={cn(TABLE_CLS.tdSticky, "font-sans")} title={names}>
                          {r.name}
                          <span className="block truncate text-[11px] text-muted">{[r.weight, r.pieces.length > 1 ? `${r.pieces.length} colours` : "", r.cap != null ? `a hit does at most ${r.cap}` : "", !r.craftable && rules ? "not craftable" : ""].filter(Boolean).join(" · ")}</span>
                        </TD>
                        <TD className={on("found")}>{show(r.base, v.metric)}</TD>
                        {crafts && COLS.map((i) => [r.at[i], i] as const).map(([x, i]) => <TD key={Q_STEPS[i]} className={cn(on(String(Q_STEPS[i])), x == null && "text-muted")} title={x == null && r.craftable ? "The game files hold an impossible factor here" : undefined}>{x == null && r.craftable ? "?" : show(x, v.metric)}</TD>)}
                        <TD><Button size="xs" variant="ghost" aria-label={`Wear ${r.name}${wq != null ? ` at quality ${wq}` : ""}`} onClick={() => onWear((mine ?? r.pieces[0]).id, v.slot, wq)}>{mine ? "Worn" : "Wear"}</Button></TD>
                      </TR>
                    );
                  })}
                </TBody>
              );
            })}
          </Table>
        </TableFrame>
      )}
      <Note>
        {isBlock(v.metric) ? "Damage tiers have the same limits for every slot and quality, so a craft can lift a piece a tier." : "These have no fixed scale: the different values of the slot, best first, in five equal parts."}{" "}
        {crafts && <>A piece that cannot be crafted is ranked as found. Quality 0 to 1000 is the recipe's whole range; the materials you find may not come that low. </>}
        How quality changes a stat is this page's reading (M20, M22, M23 below), not checked in game. Armour only NPCs wear is left out.
      </Note>
    </Card>
  );
});
