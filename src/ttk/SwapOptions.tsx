// "Compare options" for one gun of a build: every gun that could sit in its place, each tried in the build as it is
// (same groups, gunners, ships, target and settings), ranked by how fast the build then gets the job done.
// Unlike the padlock + Guns table (locked guns PLUS n of each gun), this swaps the gun and keeps the rest.
import { useMemo, useState } from "react";
import { attainable, dmgTotal, gunTtk, hitChain, type GunOpts, type GunResult } from "../ttkmodel.ts";
import { k, secs } from "../shared/format.ts";
import { Button } from "../ui/Button.tsx";
import { Checkbox } from "../ui/Checkbox.tsx";
import { Note } from "../ui/Card.tsx";
import { Table, TableCaption, TableFrame, TABLE_CLS } from "../ui/Table.tsx";
import { cn } from "../ui/tokens.ts";
import { Ink } from "./bits.tsx";
import { totalOf } from "./calc.ts";
import { gunIn, shipIn, volleys, type Build, type DataSets } from "./state.ts";

const th = (c = "") => cn(TABLE_CLS.th, "h-8", c);
const td = (c = "") => cn(TABLE_CLS.td, c);

export function SwapOptions({ DS, b, j, ship, hull, o, wantHull, onUse, onClose }: {
  DS: DataSets; b: Build; j: number; ship: string; hull: number; o: GunOpts; wantHull: boolean;
  onUse: (gun: string, all: boolean) => void; onClose: () => void;
}) {
  const d = DS[b.ch], s = shipIn(d, ship), row = b.rows[j], cur = row ? gunIn(d, row.gun) : undefined;
  const same = row ? b.rows.filter((r) => r.gun === row.gun).length : 0;
  const [all, setAll] = useState(true);
  const [anySize, setAnySize] = useState(false);
  const [getOnly, setGetOnly] = useState(true);
  const rows = useMemo(() => {
    if (!s || !row || !cur) return [];
    const run = (name: string): GunResult => {
      const nb: Build = { ...b, rows: b.rows.map((r, i) => ((all ? r.gun === row.gun : i === j) ? { ...r, gun: name } : r)) };
      return gunTtk(s, d.shieldRules, volleys(DS, nb), { ...o, hull });
    };
    return d.guns
      .filter((g) => g.name === cur.name || ((anySize || g.size === cur.size) && (!getOnly || attainable(g))))
      .map((g) => { const r = run(g.name); return { g, r, tot: totalOf(r, wantHull), ch: hitChain(s, d.shieldRules, g.dmg, { ...o, hull }, g.pellets) }; })
      .sort((x, y) => (x.tot?.t ?? Infinity) - (y.tot?.t ?? Infinity) || dmgTotal(y.g.dmg) - dmgTotal(x.g.dmg));
  }, [DS, b, j, s, row, cur, d, o, hull, wantHull, all, anySize, getOnly]);
  if (!s || !row || !cur) return null;
  const now = rows.find((x) => x.g.name === cur.name)?.tot ?? null;
  const goal = wantHull ? "Kill" : "Shield + armour";
  return (
    <div className="my-1.5 rounded-md border border-accent-500/40 bg-void/40 p-2">
      <div className="mb-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
        <b className="font-semibold text-fg">Options for {cur.name}</b>
        <Checkbox label={`swap all ${same} rows with this gun`} checked={all} onCheckedChange={setAll} disabled={same < 2} />
        <Checkbox label="any size" checked={anySize} onCheckedChange={setAnySize} />
        <Checkbox label="attainable only" checked={getOnly} onCheckedChange={setGetOnly} />
        <Button size="xs" variant="ghost" className="ml-auto" onClick={onClose}>Close</Button>
      </div>
      <TableFrame maxHeight="22rem">
        <Table>
          <TableCaption>{`Guns that could replace ${cur.name} in this build, fastest first`}</TableCaption>
          <thead>
            <tr>
              <th scope="col" className={th(cn(TABLE_CLS.thSticky, "text-left"))}>Gun</th>
              <th scope="col" className={th()}>S</th>
              <th scope="col" className={th()} title="Damage of one hit">Alpha</th>
              <th scope="col" className={th()} title="One hit off the hull once armour is gone and the shield is down. Red 0 = it bounces off">→ hull</th>
              <th scope="col" className={th()} title="How far the round goes into the ship">Pen</th>
              <th scope="col" className={th(TABLE_CLS.divider)} title="The whole build with this gun in place: first shot to the goal">{goal}</th>
              <th scope="col" className={th()} title="Against the build as it is now">vs now</th>
              <th scope="col" className={th()}>Shields</th>
              <th scope="col" className={th()}>Armour</th>
              <th scope="col" className={th()}>Hits</th>
              <th scope="col" className={th()}><span className="sr-only">Use</span></th>
            </tr>
          </thead>
          <tbody>
            {rows.map((x) => {
              const mine = x.g.name === cur.name, diff = x.tot && now ? x.tot.t - now.t : null;
              return (
                <tr key={x.g.id} className={cn(TABLE_CLS.tr, mine && "bg-accent-500/10")}>
                  <td className={td(TABLE_CLS.tdSticky)} title={x.g.name}>{x.g.name}{mine && <span className="text-muted"> (now)</span>}</td>
                  <td className={td()}>{x.g.size}</td>
                  <td className={td()}>{k(dmgTotal(x.g.dmg))}</td>
                  <td className={td(x.ch.hull > 0 ? "" : "text-critical-ink")}>{k(x.ch.hull)}</td>
                  <td className={td("text-muted")}>{x.g.pen == null ? "?" : x.g.pen >= 10 ? x.g.pen.toFixed(1) : x.g.pen.toFixed(2)} m</td>
                  <td className={td(cn(TABLE_CLS.divider, "text-fg", !x.tot && "text-critical-ink"))}>{x.tot ? secs(x.tot.t) : "never"}</td>
                  <td className={td()}>{mine ? <span className="text-muted">—</span> : diff == null ? (x.tot ? <Ink t="g">gets there</Ink> : now ? <Ink t="r">never</Ink> : <span className="text-muted">—</span>)
                    : Math.abs(diff) < 0.005 ? <span className="text-muted">same</span> : diff < 0 ? <Ink t="g">{secs(-diff)} faster</Ink> : <Ink t="r">{secs(diff)} slower</Ink>}</td>
                  <td className={td("text-muted")}>{x.r.time.shield != null ? secs(x.r.time.shield) : x.r.never ? "never" : "up"}</td>
                  <td className={td("text-muted")}>{x.r.time.armor != null ? secs(x.r.time.armor) : "never"}</td>
                  <td className={td("text-muted")}>{x.tot ? x.tot.hits.toLocaleString("en-US") : "—"}</td>
                  <td className={td()}>{mine ? null : <Button size="xs" onClick={() => onUse(x.g.name, all)} aria-label={`Use ${x.g.name}`}>Use</Button>}</td>
                </tr>
              );
            })}
          </tbody>
        </Table>
      </TableFrame>
      <Note>Each gun is put in place of {cur.name} ({all && same > 1 ? `all ${same} rows` : "this row"}) and the whole build is run again with everything else unchanged. Use swaps it in.</Note>
    </div>
  );
}
