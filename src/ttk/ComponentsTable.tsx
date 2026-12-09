// Components table: the target's stock components, hits and seconds for each build to break one.
// Own markup (two header rows, cells spanning both build columns) on the shared Table parts.
import { memo, useMemo } from "react";
import { partDamage, partTtk, reaches, type DmgType, type PartResult, type TtkPart } from "../ttkmodel.ts";
import { k, secs } from "../shared/format.ts";
import type { Channel } from "../shared/channels.ts";
import { Card, Note } from "../ui/Card.tsx";
import { Filter, FilterBar } from "../ui/FilterBar.tsx";
import { NumberField } from "../ui/NumberField.tsx";
import { Table, TableCaption, TableFrame, TABLE_CLS } from "../ui/Table.tsx";
import { cn } from "../ui/tokens.ts";
import { Select } from "../ui/Select.tsx";
import { accText, aiMult, BUILD_COLORS, chLabel, gunOpts, NAMES, PEN_LABEL, shipIn, TAB_MAX, target, volleys, type DataSets, type PartPen, type St } from "./state.ts";

const th = (x?: string) => cn(TABLE_CLS.th, x);
const td = (x?: string) => cn(TABLE_CLS.td, x);

export const ComponentsTable = memo(function ComponentsTable({ DS, chans, st: ui, tst: st, set }: { DS: DataSets; chans: Channel[]; st: St; tst: St; set: (p: Partial<St>) => void }) {
  const depth = Math.max(0, +st.pDepth || 0);
  const tgt = target(DS, st);
  const simKey = JSON.stringify([st.channel, st.ship, st.hull, st.oneFace, st.absorb, st.regen, st.deflect, st.bleed, st.pool, st.hullBare, st.hullOrder, st.aiTarget, st.regen2, st.gensOff, st.fire, st.acc, st.gunAcc, depth, st.pPen, st.builds]);
  const { per, rows } = useMemo(() => {
    const o = { ...gunOpts(DS, st), maxTime: TAB_MAX, depth, pen: st.pPen };
    const per = st.builds.map((b) => {
      const d = DS[b.ch], s = shipIn(d, st.ship);
      return { b, d, s, vs: volleys(DS, b), parts: new Map((s?.parts ?? []).map((p) => [`${p.slot}|${p.name}`, p])) };
    });
    // rows: the target's components in the page channel, plus any only in a build's channel
    const keys = new Map<string, TtkPart>();
    for (const p of tgt.parts ?? []) keys.set(`${p.slot}|${p.name}`, p);
    for (const x of per) for (const [key, p] of x.parts) if (!keys.has(key)) keys.set(key, p);
    const rows = [...keys.entries()].map(([key, p]) => ({ key, p, res: per.map((x) => { const q = x.parts.get(key); return x.s && q ? { q, r: partTtk(x.s, x.d.shieldRules, x.vs, q, { ...o, dmgMult: aiMult(st, x.b.ch) }) } : null; }) }));
    const best = (r: typeof rows[number]) => { const t = r.res.map((x) => x?.r.time ?? null).filter((v): v is number => v != null); return t.length ? Math.min(...t) : null; };
    rows.sort((a, b) => (best(a) ?? Infinity) - (best(b) ?? Infinity) || a.p.type.localeCompare(b.p.type) || b.p.hp - a.p.hp);
    return { per, rows };
  }, [DS, simKey]);
  const m = (p: TtkPart, t: DmgType) => p.mult[t] ?? 1;
  const cell = (x: { q: TtkPart; r: PartResult } | null, i: number) => {
    if (!x) return <td key={i} colSpan={2} className={td(cn(TABLE_CLS.divider, "text-muted"))} title={`not on the target in ${chLabel(chans, st.builds[i]?.ch ?? "")}`}>—</td>;
    if (!x.r.reach) return <td key={i} colSpan={2} className={td(cn(TABLE_CLS.divider, "text-critical-ink"))} title={`no gun in this build penetrates ${depth} m`}>too shallow</td>;
    if (x.r.never) return <td key={i} colSpan={2} className={td(cn(TABLE_CLS.divider, "text-critical-ink"))} title={`not within ${TAB_MAX / 60} min of fire: deflected, the shield regen keeps up, or the armour never wears down enough to let rounds ${depth > 0 ? `${depth} m ` : ""}in`}>never</td>;
    return [<td key={`${i}a`} className={td(TABLE_CLS.divider)}>{x.r.shots!.toLocaleString("en-US")}</td>, <td key={`${i}b`} className={td()}>{secs(x.r.time)}</td>];
  };
  const sub = `${tgt.name} · penetration multiplier ×${tgt.compPen ?? 1}${depth > 0 ? ` · ${depth} m deep` : " · any depth"} · ${st.fire}, ${accText(st)}`;
  const probe: TtkPart = { slot: "", type: "", name: "", count: 1, hp: 1, mult: {} };
  return (
    <Card id="s-parts" title="Components" description={sub}>
      <FilterBar summary={
        <span className="font-mono">
          {per.map((x, i) => (
            <span key={i}>{i > 0 && " · "}<span style={{ color: BUILD_COLORS[i] }}>{NAMES[i]}</span>{" "}
              {x.vs.length ? x.vs.map((v, j) => (
                <span key={j}>{j > 0 && ", "}<span className={reaches(v.gun, depth) ? undefined : "text-critical-ink"}
                  title={`${v.gun.name}: ${k(partDamage(x.s ?? tgt, probe, v.gun.dmg))} per ${v.gun.pellets && v.gun.pellets > 1 ? `shot (${v.gun.pellets} pellets)` : "hit"} into a ×1 component, shield down, before deflection`}>{v.gun.name} {v.gun.pen ?? "?"} m</span></span>
              )) : "no guns"}
            </span>
          ))}
        </span>
      }>
        <Filter label="Depth" htmlFor="ttk-depth" help="Metres from the hull surface to the component. Only guns whose rounds penetrate at least this far (Pen in the guns table) damage it. 0 = every gun reaches.">
          <NumberField id="ttk-depth" size="sm" min={0} max={100} step={0.1} value={ui.pDepth === "" ? null : +ui.pDepth} onValueChange={(v) => set({ pDepth: v == null ? "" : String(v) })} className="w-20" />
          <span className="text-xs text-muted">m</span>
        </Filter>
        <Filter label="Penetration" htmlFor="ttk-ppen" help="Alpha 4.5 patch notes: armour percentage changes weapon penetration linearly, none at 100 % armour and all of it at 0 %. So a component only starts taking damage once the armour pool has been worn down, and takes more the lower it gets.">
          <Select id="ttk-ppen" size="sm" className="w-auto" value={ui.pPen} onValueChange={(v) => set({ pPen: v as PartPen })}
            options={(Object.keys(PEN_LABEL) as PartPen[]).map((v) => ({ value: v, label: PEN_LABEL[v] }))} />
        </Filter>
      </FilterBar>
      <TableFrame>
        <Table>
          <TableCaption>{`Components of ${tgt.name}, per build`}</TableCaption>
          <thead>
            <tr>
              <th scope="col" rowSpan={2} className={th(cn(TABLE_CLS.thSticky, "text-left"))}>Component</th>
              <th scope="col" rowSpan={2} className={th("text-left")}>Type</th>
              <th scope="col" rowSpan={2} className={th()}>S</th>
              <th scope="col" rowSpan={2} className={th()} title="How many the stock ship carries; times are for one">#</th>
              <th scope="col" rowSpan={2} className={th()}>HP</th>
              <th scope="col" rowSpan={2} className={th()} title="The component's own damage multiplier: physical / energy. Below 1 = it shrugs off that share">× phys / en</th>
              {per.map((x, i) => (
                <th key={i} scope="colgroup" colSpan={2} className={cn(TABLE_CLS.thGroup, TABLE_CLS.divider, "h-7")} style={{ color: BUILD_COLORS[i] }} title={`${x.b.stock} · ${chLabel(chans, x.b.ch)}`}>Build {NAMES[i]}</th>
              ))}
            </tr>
            <tr className="[&>th]:top-7">
              {per.map((_, i) => [
                <th key={`${i}a`} scope="col" className={th(TABLE_CLS.divider)} title="Hits landed (all guns of the build) when the component breaks">hits</th>,
                <th key={`${i}b`} scope="col" className={th()} title="Seconds of fire">time</th>,
              ])}
            </tr>
          </thead>
          <tbody>
            {rows.length ? rows.map((r) => (
              <tr key={r.key} className={TABLE_CLS.tr}>
                <td className={td(TABLE_CLS.tdSticky)} title={r.p.name}>{r.p.name}</td>
                <td className={td("text-left text-muted")}>{r.p.type}</td>
                <td className={td()}>{r.p.size ?? ""}</td>
                <td className={td("text-muted")}>{r.p.count}</td>
                <td className={td()}>{k(r.p.hp)}</td>
                <td className={td("text-muted")}>{m(r.p, "physical")} / {m(r.p, "energy")}</td>
                {r.res.map(cell)}
              </tr>
            )) : (
              <tr><td colSpan={6 + per.length * 2} className={td("text-left font-sans text-muted")}>no component data for {tgt.name}</td></tr>
            )}
          </tbody>
        </Table>
      </TableFrame>
      <Note>The target's stock components, one of each kind, shot through the hull by each build: hits landed and seconds of fire until its health is gone. Shield and armour deflection apply first; then damage × the share of armour already gone × the ship's penetration multiplier × the component's own multiplier. At full armour nothing gets through: the build has to wear the armour pool down first. Where a component sits is not in the game data: set Depth to how far inside you think it is. See <a href="#s-gloss" className="text-accent-300 hover:underline">How it's counted</a>.</Note>
    </Card>
  );
});
