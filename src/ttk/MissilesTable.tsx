// Missiles table: how many to drop the shield, empty the armour, kill the hull; all at once and per build salvo.
// Own markup (two header rows with per-build column groups) on the shared Table parts.
import { Search } from "lucide-react";
import { memo, useMemo, type ReactNode } from "react";
import { carries, dmgTotal, impactTime, missileTtk, type DmgType, type Stage, type TtkMissile } from "../ttkmodel.ts";
import { k, secs } from "../shared/format.ts";
import type { Channel } from "../shared/channels.ts";
import { Card, Note } from "../ui/Card.tsx";
import { Filter, FilterBar } from "../ui/FilterBar.tsx";
import { Select } from "../ui/Select.tsx";
import { Table, TableCaption, TableFrame, TABLE_CLS } from "../ui/Table.tsx";
import { TextInput } from "../ui/TextInput.tsx";
import { cn } from "../ui/tokens.ts";
import { salvoFor } from "./calc.ts";
import { aiMult, BUILD_COLORS, chLabel, hullHp, hullOf, NAMES, opts, shipIn, target, type Build, type DataSets, type St } from "./state.ts";

export const SIZES = ["1", "2", "3", "4", "5", "7", "9", "10", "12"];
const th = (x?: string) => cn(TABLE_CLS.th, x);
const td = (x?: string) => cn(TABLE_CLS.td, x);
const dmgStr = (d: Partial<Record<DmgType, number>>) => Object.entries(d).filter(([, v]) => v).map(([t, v]) => `${k(v!)} ${t}`).join(" + ");
const G_ = "text-nominal-ink", Y_ = "text-warning-ink", R_ = "text-critical-ink", D_ = "text-muted";

export const MissilesTable = memo(function MissilesTable({ DS, chans, st: ui, tst: st, set }: { DS: DataSets; chans: Channel[]; st: St; tst: St; set: (p: Partial<St>) => void }) {
  const d = DS[st.channel], s = target(DS, st);
  const mSize = SIZES.includes(st.mSize) ? st.mSize : "";
  const q = st.mName.trim().toLowerCase();
  const wantHull = hullHp(DS, st) > 0;
  const goal: keyof Stage = wantHull ? "hull" : "armor";
  const label = (ch: string) => chLabel(chans, ch);
  const tag = (b: Build) => `${b.stock} · ${label(b.ch)}`;
  const simKey = JSON.stringify([st.channel, st.ship, st.hull, st.oneFace, st.absorb, st.regen, st.deflect, st.bleed, st.pool, st.hullBare, st.hullOrder, st.aiTarget, st.regen2, st.gensOff, mSize, q, st.builds]);
  const body = useMemo(() => {
    const o = opts(DS, st);
    const stock = new Set(st.builds.flatMap((b) => (shipIn(DS[b.ch], b.stock)?.missiles ?? []).map((m) => m.id)));
    const ids = new Set<string>();
    const list: TtkMissile[] = [];
    // rows: the page channel's missiles, plus any only in a build's channel
    for (const x of [d, ...st.builds.map((b) => DS[b.ch])]) for (const m of x.missiles) if (!ids.has(m.id)) { ids.add(m.id); list.push(m); }
    const shown = list.filter((m) => (!mSize || String(m.size) === mSize) && (!q || m.name.toLowerCase().includes(q)))
      .sort((a, b) => a.size - b.size || dmgTotal(b.dmg) - dmgTotal(a.dmg) || a.name.localeCompare(b.name));
    const cell = (key: string, n: number | null, never: boolean) => n == null
      ? (never ? <td key={key} className={td(R_)} title="not reached by 999 missiles">∞</td> : <td key={key} className={td(D_)}>—</td>)
      : <td key={key} className={td(n <= 1 ? G_ : n <= 4 ? Y_ : undefined)}>{n}</td>;
    const shieldCell = (n: number | null, r: { count: Stage }) => n == null && r.count.armor != null && (!wantHull || r.count.hull != null)
      ? <td key="sh" className={td(D_)} title="the shield is still up when the hull goes: physical bleed-through does the work">up</td> : cell("sh", n, n == null);
    const buildCells = (b: Build, bi: number, id: string): ReactNode => {
      const bd = DS[b.ch], m = bd.missiles.find((x) => x.id === id), tgt = shipIn(bd, st.ship);
      const dv = cn(TABLE_CLS.divider);
      if (!m || !tgt) return <td key={bi} colSpan={4} className={td(cn(dv, D_))} title={`not in ${label(b.ch)}`}>—</td>;
      const sv = salvoFor(DS, b, m);
      const r = missileTtk(tgt, bd.shieldRules, m, { ...o, hull: hullOf(st, bd, st.ship), dmgMult: aiMult(st, b.ch), salvo: sv.salvo });
      const n = r.count[goal];
      const cap = carries(shipIn(bd, b.stock), m);
      if (n == null) return [
        <td key={`${bi}a`} className={td(cn(dv, R_))} title="not reached by 999 missiles">∞</td>,
        <td key={`${bi}b`} className={td(D_)}>—</td>, <td key={`${bi}c`} className={td(D_)}>—</td>,
        <td key={`${bi}d`} className={td(cap ? undefined : D_)}>{cap ?? "?"}</td>,
      ];
      const vols = Math.ceil(n / sv.salvo.size), t = impactTime(n - 1, { salvo: sv.salvo });
      const capCls = cap == null ? D_ : cap >= n ? G_ : R_;
      const capTitle = cap == null ? "rack fits not in the ordnance data" : cap === 0 ? "the stock racks don't take this missile" : cap >= n ? "enough on the racks" : `needs ${n}, racks hold ${cap}: ${Math.ceil(n / Math.max(1, cap))} loads`;
      return [
        <td key={`${bi}a`} className={td(cn(dv, n <= 1 ? G_ : n <= sv.salvo.size ? Y_ : undefined))} title={`${k(dmgTotal(m.dmg))} damage (${label(b.ch)}) · ${sv.salvo.size} per salvo, ${sv.salvo.gap} s between salvos, ${sv.salvo.rackDelay} s rack delay`}>{n}</td>,
        <td key={`${bi}b`} className={td()}>{vols}</td>,
        <td key={`${bi}c`} className={td()} title="first to last impact">{secs(t)}</td>,
        <td key={`${bi}d`} className={td(capCls)} title={capTitle}>{cap ?? "?"}</td>,
      ];
    };
    return shown.map((m) => {
      const here = d.missiles.find((x) => x.id === m.id);
      const a = here ? missileTtk(s, d.shieldRules, here, { ...o, interval: 0 }) : null;
      return (
        <tr key={m.id} className={cn(TABLE_CLS.tr, stock.has(m.id) && "bg-info/10")}>
          <td className={td(TABLE_CLS.tdSticky)} title={`${m.id}${m.armTime != null ? ` · arm ${m.armTime} s · lock ${m.lockTime} s` : " · not in the ordnance data"}`}>{m.name}</td>
          <td className={td()} title={m.size ? `size ${m.size}` : "rocket"}>{m.size || "R"}</td>
          <td className={td()} title={dmgStr(m.dmg)}>{k(dmgTotal(m.dmg))}</td>
          {a ? [shieldCell(a.count.shield, a), cell("ar", a.count.armor, a.never), wantHull ? cell("hu", a.count.hull, a.never) : <td key="hu" className={td(D_)}>—</td>]
            : <td colSpan={3} className={td(D_)}>not in {label(st.channel)}</td>}
          {st.builds.map((b, bi) => buildCells(b, bi, m.id))}
        </tr>
      );
    });
  }, [DS, chans, simKey]);
  const goalName = wantHull ? "kill" : "armour";
  const od = d.ordnanceBuild;
  return (
    <Card id="s-missiles" title="Missiles" description="how many to drop the shield, empty the armour, kill the hull">
      <FilterBar>
        <Filter label="Size" htmlFor="ttk-msize">
          <Select id="ttk-msize" size="sm" className="w-20" value={SIZES.includes(ui.mSize) ? ui.mSize : ""} onValueChange={(v) => set({ mSize: v })}
            options={[{ value: "", label: "all" }, ...SIZES.map((z) => ({ value: z, label: z }))]} />
        </Filter>
        <Filter label="Name" htmlFor="ttk-mname">
          <TextInput id="ttk-mname" size="sm" icon={<Search />} placeholder="filter" value={ui.mName} onChange={(e) => set({ mName: e.target.value })} className="w-40" />
        </Filter>
      </FilterBar>
      <TableFrame>
        <Table>
          <TableCaption>{`Missiles against ${s.name}`}</TableCaption>
          <thead>
            <tr>
              <th scope="col" rowSpan={2} className={th(cn(TABLE_CLS.thSticky, "text-left"))}>Missile</th>
              <th scope="col" rowSpan={2} className={th()}>Size</th>
              <th scope="col" rowSpan={2} className={th()} title={`${label(st.channel)} damage`}>Damage</th>
              <th scope="colgroup" colSpan={3} className={cn(TABLE_CLS.thGroup, TABLE_CLS.divider, "text-muted")}>All at once ({label(st.channel)})</th>
              {st.builds.map((b, i) => (
                <th key={i} scope="colgroup" colSpan={4} className={cn(TABLE_CLS.thGroup, TABLE_CLS.divider)} style={{ color: BUILD_COLORS[i] }}>{NAMES[i]}: {tag(b)}</th>
              ))}
            </tr>
            <tr className="[&>th]:top-7">
              <th scope="col" className={th(TABLE_CLS.divider)}>Shield</th><th scope="col" className={th()}>Armour</th><th scope="col" className={th()}>Hull</th>
              {st.builds.map((_, i) => [
                <th key={`${i}a`} scope="col" className={th(TABLE_CLS.divider)} title={`missiles to ${goalName}`}>To {goalName}</th>,
                <th key={`${i}b`} scope="col" className={th()}>Salvos</th>,
                <th key={`${i}c`} scope="col" className={th()}>Time</th>,
                <th key={`${i}d`} scope="col" className={th()} title="rack slots for this missile on the stock racks">Racks</th>,
              ])}
            </tr>
          </thead>
          <tbody>
            {body.length ? body : <tr><td colSpan={6 + 4 * st.builds.length} className={td("text-left font-sans text-muted")}>no missiles match</td></tr>}
          </tbody>
        </Table>
      </TableFrame>
      <Note>All at once = every missile lands before the shield can regen. Build salvos = each build's attacker fires its salvo size (set in each build, capped by its missile controller), in that build's own LIVE / PTU data, rack delay apart, next salvo after the controller cooldown or the missile's arm time; the shield regens between salvos when the gap allows. Racks green = the attacker carries enough in one load, red = it needs reloads. Highlighted rows = the builds' stock missiles. Salvo limits and rack fits come from the Missiles &amp; CM data ({od ? `${label(st.channel)} build ${od}${od !== d.build ? `, older than ${d.build}` : ""}` : "not baked for this channel"}). Counts stop at 999.</Note>
    </Card>
  );
});
