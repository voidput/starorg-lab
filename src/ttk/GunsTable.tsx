// Guns table: every gun in the target data, Count of each (plus the locked guns), against the target.
import { Search } from "lucide-react";
import { memo, useMemo, type ReactNode } from "react";
import { attainable, dmgTotal, gunTtk, hitChain, onShip, rateOf, reaches, shieldRegen, type GunOpts, type GunResult, type Stage, type TtkGun, type Volley } from "../ttkmodel.ts";
import { k, secs } from "../shared/format.ts";
import type { Channel } from "../shared/channels.ts";
import { Card, Note } from "../ui/Card.tsx";
import { Checkbox } from "../ui/Checkbox.tsx";
import { DataTable, type Column } from "../ui/DataTable.tsx";
import { Filter, FilterBar } from "../ui/FilterBar.tsx";
import { NumberField } from "../ui/NumberField.tsx";
import { Select } from "../ui/Select.tsx";
import { TextInput } from "../ui/TextInput.tsx";
import { Ink } from "./bits.tsx";
import { accText, shipIn,
  BUILD_COLORS, chLabel, gunIn, gunIn2, gunOpts, hullHp, lockedRows, multOf, NAMES, sizeOrAll, sizesOf, TAB_MAX, target, type DataSets, type St,
} from "./state.ts";

export const num = (v: number | null | undefined) => (v == null || !isFinite(v) ? "—" : k(v));
const D_ = "text-muted", R_ = "text-critical-ink", G_ = "text-nominal-ink", Y_ = "text-warning-ink";

/** Time cell: never = red, "up" = the goal was reached with the shield still standing. */
export function timeCell(t: number | null, r: GunResult | null, shield = false): { v: ReactNode; cls?: string; title?: string } {
  if (!r) return { v: "—", cls: D_ };
  if (t != null) return { v: secs(t) };
  if (shield && !r.never) return { v: "up", cls: D_, title: "the goal is reached with the shield still up: physical bleed-through does the work" };
  return { v: "never", cls: R_, title: `not within ${TAB_MAX / 60} min of fire` };
}
const hitsCell = (n: number | null) => ({ v: n == null ? "—" : n.toLocaleString("en-US"), cls: n == null ? D_ : n <= 1 ? G_ : undefined });
/** column from a cell function returning { v, cls, title } */
export function tc<R>(c: Omit<Column<R>, "cell" | "cellClass" | "cellTitle">, f: (r: R) => { v: ReactNode; cls?: string; title?: string }): Column<R> {
  return { ...c, cell: (r) => f(r).v, cellClass: (r) => f(r).cls, cellTitle: (r) => f(r).title };
}

/** Where a gun comes from, for the Guns table. */
const getRank = (g: TtkGun) => (!g.src ? null : g.src.craft ? 1 : g.src.loot ? 2 : g.src.ships?.length ? 3 : 4);
function getCell(g: TtkGun): { v: ReactNode; cls?: string; title?: string } {
  const s = g.src;
  if (!s) return { v: "?", cls: D_ };
  const ships = s.ships?.length ? `stock on ${s.ships.join(", ")}${(s.shipCount ?? 0) > s.ships.length ? ` and ${s.shipCount! - s.ships.length} more` : ""}` : "";
  const tags = [s.craft ? "craft" : "", s.loot ? "loot" : ""].filter(Boolean);
  if (!tags.length && !ships) return { v: "no source", cls: R_, title: "No blueprint, not in the loot or reward data, not stock on any ship" };
  if (!tags.length) return { v: `ship: ${s.ships![0].replace(/^\S+ /, "")}${(s.shipCount ?? 1) > 1 ? ` +${s.shipCount! - 1}` : ""}`, cls: Y_, title: ships };
  return { v: tags.join(" · "), cls: G_, title: ships || undefined };
}

interface GunRowT { g: TtkGun; r: GunResult; rpm: number; mine: boolean; ch: ReturnType<typeof hitChain> }

/** Guns table base: "auto" = the first build with a locked gun, "off", or a build index. Exported for the saved value. */
export function gunBaseOf(DS: DataSets, st: St) {
  const withLocks = st.builds.map((b, i) => ({ b, i })).filter((x) => lockedRows(DS, x.b).length);
  const gBase = st.gBase !== "auto" && st.gBase !== "off" && !withLocks.some((x) => String(x.i) === st.gBase) ? "auto" : st.gBase;
  const pick = gBase === "off" ? undefined : gBase === "auto" ? withLocks[0] : withLocks.find((x) => String(x.i) === gBase);
  // the table simulates the page channel: take each locked gun from that channel's data (by id, then name);
  // one it lacks keeps the build's own channel stats and is listed in `fallback` for a note
  const fallback: string[] = [];
  const base = pick ? {
    i: pick.i,
    vs: lockedRows(DS, pick.b).map((r) => {
      const here = gunIn2(DS, pick.b.ch, r.gun, st.channel);
      if (!here && pick.b.ch !== st.channel) fallback.push(r.gun);
      return { gun: here ?? gunIn(DS[pick.b.ch], r.gun)!, count: r.count * Math.max(1, multOf(r)) };
    }) as Volley[],
  } : null;
  return { withLocks, gBase, base, fallback };
}

export const GunsTable = memo(function GunsTable({ DS, chans, st: ui, tst: st, set }: { DS: DataSets; chans: Channel[]; st: St; tst: St; set: (p: Partial<St>) => void }) {
  const d = DS[st.channel], s = target(DS, st);
  const zs = useMemo(() => sizesOf(d.guns.map((g) => g.size)), [d]);
  const gSize = sizeOrAll(st.gSize, zs);
  const n = Math.max(1, Math.min(99, Math.round(+st.gN || 1)));
  const depth = Math.max(0, +st.pDepth || 0);
  const wantHull = hullHp(DS, st) > 0, goal: keyof Stage = wantHull ? "hull" : "armor";
  const { withLocks, gBase, base, fallback } = gunBaseOf(DS, st);
  const bvs = base?.vs ?? [];
  const baseShip = base ? shipIn(d, st.builds[base.i].stock) : undefined;
  const o: GunOpts = { ...gunOpts(DS, st), maxTime: TAB_MAX };
  const q = st.gName.trim().toLowerCase();
  // o and bvs are rebuilt from st on every render: key the simulations on the inputs they read (a sort click reruns none)
  const simKey = JSON.stringify([st.channel, st.ship, st.hull[st.ship], st.oneFace, st.absorb, st.regen, st.deflect, st.bleed, st.pool, st.hullBare, st.hullOrder, st.aiTarget, st.regen2, st.gensOff[st.ship], st.fire, st.acc, st.gunAcc, gSize, q, st.gGet, st.gKill, n, gBase, st.builds]);
  const rows = useMemo(() => {
    const mine = new Set(st.builds.flatMap((b) => b.rows.filter((r) => r.count > 0).map((r) => r.gun)));
    return d.guns
      .filter((g) => (!gSize || String(g.size) === gSize) && (!q || `${g.name} ${g.mfr ?? ""}`.toLowerCase().includes(q)) && (!st.gGet || attainable(g) || mine.has(g.name)))
      .map((g0) => {
        // next to a locked build, everything fires from that build's ship: its capacitor size and weapon power
        const vs = onShip(baseShip, d.guns, [...bvs, { gun: g0, count: n }]);
        return { g: vs[vs.length - 1].gun, vs };
      })
      .map(({ g, vs }) => ({ g, r: gunTtk(s, d.shieldRules, vs, o), rpm: rateOf(g, o), mine: mine.has(g.name), ch: hitChain(s, d.shieldRules, g.dmg, o, g.pellets) }))
      .filter((x) => !st.gKill || x.r.time[goal] != null);
  }, [DS, simKey]);
  const regen = o.regen !== false ? shieldRegen(s, o) : 0;
  // regen only runs after the damaged delay with no hit, so it "keeps up" only when the run really left the shield standing
  const regenHolds = (r: GunResult) => !!regen && r.shieldDps <= regen && r.time.shield == null && r.never;
  const cols: Column<GunRowT>[] = [
    { key: "name", header: "Gun", sticky: true, sortValue: (x) => x.g.name, cell: (x) => x.g.name },
    { key: "size", header: "S", sortValue: (x) => x.g.size, cell: (x) => x.g.size },
    tc({ key: "get", header: "Get", align: "left", help: "Where the gun comes from: craft (a blueprint), loot (loot / reward data), ship (stock on those ships). No source = none of these in the data", sortValue: (x) => getRank(x.g) }, (x) => getCell(x.g)),
    {
      key: "hit", header: "Dmg / hit", help: "Damage of one hit, by type", sortValue: (x) => dmgTotal(x.g.dmg),
      cellTitle: (x) => `${Object.entries(x.g.dmg).filter(([, v]) => v).map(([t, v]) => `${k(v!)} ${t}`).join(" + ")}${x.g.beam ? " per tick: a beam deals damage per second, cut into 10 ticks a second here" : ""}`,
      cell: (x) => <>{k(dmgTotal(x.g.dmg))}{x.g.beam && <span className={D_}>/tick</span>} <span className={D_}>{Object.entries(x.g.dmg).filter(([, v]) => v).map(([t]) => t.slice(0, 4)).join("+")}</span></>,
    },
    { key: "cShield", header: "→ shield", divider: true, help: "One hit: health it takes off a full shield (absorption and resistance applied)", sortValue: (x) => x.ch.shield, cell: (x) => num(x.ch.shield) },
    {
      key: "cArmor", header: "→ armour", help: "One hit: health it takes off the armour pool once the shield is down. In brackets: through a standing shield (bleed-through). Red = bounces off (at or under the deflection threshold)", sortValue: (x) => x.ch.armor,
      cell: (x) => <>{x.ch.bounces ? "bounces" : k(x.ch.armor)} <span className={x.ch.bouncesUp ? R_ : D_}>({x.ch.bouncesUp ? "0" : k(x.ch.armorUp)})</span></>, cellClass: (x) => (x.ch.bounces ? R_ : undefined),
    },
    {
      key: "cHull", header: "→ hull", help: "One hit: health it takes off the hull once the armour is gone and the shield is down. In brackets: through a standing shield", sortValue: (x) => x.ch.hull,
      cell: (x) => <>{k(x.ch.hull)} <span className={D_}>({k(x.ch.hullUp)})</span></>, cellClass: (x) => (x.ch.hull > 0 ? undefined : R_),
    },
    { key: "cComp", header: "→ part", help: "One hit: damage into a component with no multiplier of its own, armour gone and shield down (× the ship's penetration multiplier). With armour left it is this × the share of armour gone", sortValue: (x) => x.ch.comp, cell: (x) => num(x.ch.comp) },
    { key: "rpm", header: "rpm", divider: true, help: "Rounds per minute with the Fire and Accuracy settings", sortValue: (x) => x.rpm, cell: (x) => Math.round(x.rpm) },
    { key: "dps", header: base ? "DPS total" : `DPS${n > 1 ? ` ×${n}` : ""}`, help: `Raw damage per second of the guns counted${base ? " plus the locked guns" : ""}, with the Fire and Accuracy settings`, sortValue: (x) => x.r.dps, cell: (x) => num(x.r.dps) },
    { key: "sus", header: "Sust. ×1", help: "Sustained DPS of one gun (capacitor recharge / overheat / magazine), from the data", sortValue: (x) => x.g.sustained ?? null, cell: (x) => num(x.g.sustained), cellClass: () => D_ },
    { key: "sdps", header: "Into shield", help: "What the shield pool loses per second while it is up (absorption and resistance applied). Red = at or under the shield's regen and the shield never dropped", sortValue: (x) => x.r.shieldDps, cell: (x) => num(x.r.shieldDps), cellClass: (x) => (regenHolds(x.r) ? R_ : undefined) },
    { key: "range", header: "Range", sortValue: (x) => x.g.range ?? null, cell: (x) => num(x.g.range), cellClass: () => D_ },
    { key: "speed", header: "m/s", sortValue: (x) => x.g.speed ?? null, cell: (x) => num(x.g.speed), cellClass: () => D_ },
    {
      key: "pen", header: "Pen m", help: `How far the round goes into the ship (ammo basePenetrationDistance, metres)${depth > 0 ? `. Red = short of the ${depth} m component depth` : ""}`, sortValue: (x) => x.g.pen ?? null,
      cell: (x) => (x.g.pen == null ? "—" : x.g.pen >= 10 ? x.g.pen.toFixed(1) : x.g.pen.toFixed(2)),
      cellClass: (x) => (depth > 0 && !reaches(x.g, depth) ? R_ : undefined), cellTitle: (x) => (x.g.penR ? `penetration radius ${x.g.penR} m` : undefined),
    },
    tc({ key: "shield", header: "Shields down", divider: true, sortValue: (x) => x.r.time.shield }, (x) => timeCell(x.r.time.shield, x.r, true)),
    tc({ key: "shieldN", header: "hits", help: "Hits landed when the shield drops", sortValue: (x) => x.r.shots.shield }, (x) => hitsCell(x.r.shots.shield)),
    tc({ key: wantHull ? "armor" : "goal", header: "Armour gone", sortValue: (x) => x.r.time.armor }, (x) => timeCell(x.r.time.armor, x.r)),
    tc({ key: wantHull ? "armorN" : "goalN", header: "hits", help: "Hits landed when the armour pool is empty", sortValue: (x) => x.r.shots.armor }, (x) => hitsCell(x.r.shots.armor)),
    ...(wantHull ? [
      tc<GunRowT>({ key: "goal", header: "Hull dead", sortValue: (x) => x.r.time.hull }, (x) => timeCell(x.r.time.hull, x.r)),
      tc<GunRowT>({ key: "goalN", header: "hits", help: "Hits landed when the hull dies", sortValue: (x) => x.r.shots.hull }, (x) => hitsCell(x.r.shots.hull)),
    ] : []),
    tc({ key: "note", header: "Note", align: "left", sortValue: (x) => (x.r.deflected ? "a" : "b") },
      (x) => ({ v: x.r.deflected ? "every hit ≤ armour deflection" : regenHolds(x.r) ? "shield regen keeps up" : "", cls: x.r.deflected ? R_ : D_ })),
  ];
  const btxt = base ? bvs.map((v) => `${v.count}× ${v.gun.name}`).join(" + ") : "";
  let baseLine: ReactNode = null;
  if (base) {
    const alone = gunTtk(s, d.shieldRules, onShip(baseShip, d.guns, bvs), o);
    const t = (x: number | null) => (x == null ? <Ink t="r">never</Ink> : <b>{secs(x)}</b>);
    baseLine = <><span style={{ color: BUILD_COLORS[base.i] }}>Build {NAMES[base.i]}</span> locked: <b>{btxt}</b> fire next to every gun below. On their own: shields down {alone.time.shield == null && !alone.never ? <Ink t="d">up</Ink> : t(alone.time.shield)}, armour gone {t(alone.time.armor)}{wantHull && <>, hull dead {t(alone.time.hull)}</>} · {k(alone.dps)} DPS.</>;
  }
  const sub = `${n}× each gun${base ? ` + ${btxt}` : ""} vs ${s.name} · ${chLabel(chans, st.channel)} · ${st.fire}, ${accText(st)} · ${rows.length} guns`;
  const baseOpts = [
    { value: "auto", label: withLocks.length ? "first locked build" : "nothing locked" }, { value: "off", label: "off" },
    ...withLocks.map((x) => ({ value: String(x.i), label: `Build ${NAMES[x.i]}: ${lockedRows(DS, x.b).map((r) => `${r.count * Math.max(1, multOf(r))}× ${r.gun}`).join(" + ")}` })),
  ];
  // rows and columns come from the deferred state: a keystroke in a filter re-renders the bar, not the table
  const table = useMemo(() => (
    <DataTable
      caption={`Guns against ${s.name}`} columns={cols} rows={rows} rowKey={(x) => x.g.id}
      sort={{ key: st.sort.guns.k, dir: st.sort.guns.dir }} onSortChange={(x) => set({ sort: { ...st.sort, guns: { k: x.key, dir: x.dir } } })}
      rowState={(x) => (x.mine ? "stock" : undefined)}
    />
  ), [rows, st]);
  return (
    <Card id="s-guntab" title="Guns" description={sub}>
      <FilterBar>
        <Filter label="Size" htmlFor="ttk-gsize">
          <Select id="ttk-gsize" size="sm" className="w-20" value={sizeOrAll(ui.gSize, zs)} onValueChange={(v) => set({ gSize: v })}
            options={[{ value: "", label: "all" }, ...zs.map((z) => ({ value: String(z), label: String(z) }))]} />
        </Filter>
        <Filter label="Name" htmlFor="ttk-gname">
          <TextInput id="ttk-gname" size="sm" icon={<Search />} placeholder="filter" value={ui.gName} onChange={(e) => set({ gName: e.target.value })} className="w-40" />
        </Filter>
        <Filter label="Count" htmlFor="ttk-gn" help="How many of each gun fire together">
          <NumberField id="ttk-gn" size="sm" min={1} max={99} value={ui.gN === "" ? null : +ui.gN} onValueChange={(v) => set({ gN: v == null ? "" : String(v) })} className="w-16" />
        </Filter>
        <Filter label="With locked" htmlFor="ttk-gbase" help="Guns you locked in a build (the padlock on a gun row) fire alongside every gun in this table, so you compare what to pair with them">
          <Select id="ttk-gbase" size="sm" className="w-auto max-w-[18rem]" value={gunBaseOf(DS, ui).gBase} onValueChange={(v) => set({ gBase: v })} options={baseOpts} />
        </Filter>
        <Checkbox label="attainable only" checked={ui.gGet} onCheckedChange={(v) => set({ gGet: v })}
          help="Hide guns with no known source: no blueprint, not in loot or reward data, not stock on any ship. Mostly NPC, event and store-exclusive variants." />
        <Checkbox label="hide guns that never get there" checked={ui.gKill} onCheckedChange={(v) => set({ gKill: v })} help="Only guns that get through the target's shield and armour" />
      </FilterBar>
      {baseLine && <Note className="mt-0 mb-2">{baseLine}</Note>}
      {fallback.length > 0 && <Note className="mt-0 mb-2">Not in {chLabel(chans, st.channel)} data, so counted with the stats from the build's own game version: {fallback.join(", ")}.</Note>}
      {table}
      <Note>Every ship gun in the target data, the same number of each, against the target on the left. Uses the Fire and Accuracy settings above and the shield model. Click a column to sort. Highlighted = a gun in one of your builds. Lock a gun in a build (padlock) to keep it firing next to every gun here: lock 4× Medusa, set Size 3 and Count 4, and the table ranks the S3 guns to pair with them. Hits = shots that must land (all guns together). Get = where the gun comes from: craft (blueprint), loot (loot / reward data), ship (stock on those ships only); <Ink t="r">no source</Ink> = none of these in the data. Pen = how far the round goes into the ship; red = short of the Depth set under Components. Never = not within 5 min of fire.</Note>
    </Card>
  );
});
