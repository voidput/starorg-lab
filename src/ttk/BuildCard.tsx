// One build: header (colour, letter, game version, copy / remove), attacker ship, crew, weapon groups,
// target line, stage tiles, readout, missile salvo.
import { ArrowLeftRight, Copy, Lock, LockOpen, Plus, RotateCcw, Trash2, X } from "lucide-react";
import { memo, useMemo, useState, type ReactNode } from "react";
import { DamageChart } from "./DamageChart.tsx";
import type { ChartSeries } from "../ttkchart.ts";
import { SwapOptions } from "./SwapOptions.tsx";
import { cycleOf, hitChain, pelletDmg, rateOf, shieldMax, shieldRegen, weaponPower, type DmgType, type GunOpts, type GunResult, type TtkGun, type TtkMissile, type TtkShip } from "../ttkmodel.ts";
import { k, secs } from "../shared/format.ts";
import type { Channel } from "../shared/channels.ts";
import { Alert } from "../ui/Alert.tsx";
import { Button } from "../ui/Button.tsx";
import { InsetPanel, Note } from "../ui/Card.tsx";
import { Checkbox } from "../ui/Checkbox.tsx";
import { Combobox } from "../ui/Combobox.tsx";
import { FieldRow } from "../ui/FieldRow.tsx";
import { SegmentedControl } from "../ui/SegmentedControl.tsx";
import { Select } from "../ui/Select.tsx";
import { Table, TableCaption, TABLE_CLS } from "../ui/Table.tsx";
import { Tag, type TagTone } from "../ui/Tag.tsx";
import { Tooltip } from "../ui/Tooltip.tsx";
import { cn } from "../ui/tokens.ts";
import type { BuildAct } from "./actions.ts";
import { IntField, Ink, Tile, uniq } from "./bits.tsx";
import { salvoFor, totalOf } from "./calc.ts";
import {
  BUILD_COLORS, chLabel, gensText, gkey, groupsOf, gunnersOf, headsOf, headsText, MAXB, missingGuns, multOf, NAMES, optionsFor, rowOn,
  fittedGuns, seatsOf, shipIn, shipsOf, volleys, type Build, type DataSets, type Row,
} from "./state.ts";

const dmgStr = (d: Partial<Record<DmgType, number>>) => Object.entries(d).filter(([, v]) => v).map(([t, v]) => `${k(v!)} ${t}`).join(" + ");

export interface BuildCardProps {
  DS: DataSets; chans: Channel[];
  b: Build; i: number; count: number;
  /** page game version, target ship name and its hull HP per build version */
  channel: string; ship: string; hull: number;
  o: GunOpts; wantHull: boolean;
  /** what the times assume about aim ("if every shot hits") */
  hits: string;
  r: GunResult | null; base: GunResult | null;
  act: (i: number, a: BuildAct) => void;
}

const iconCls = "h-3.5 w-3.5";
function IconBtn({ label, hint, onClick, danger, children, active, className }: {
  label: string; hint?: string; onClick: () => void; danger?: boolean; children: ReactNode; active?: boolean; className?: string;
}) {
  return (
    <Tooltip content={hint ?? label}>
      <Button size="icon" variant={danger ? "danger" : "ghost"} aria-label={label} onClick={onClick}
        aria-pressed={active} className={className}>
        {children}
      </Button>
    </Tooltip>
  );
}

/** time against build A, coloured with a word */
function vsA(i: number, t: number | null | undefined, base: number | null | undefined, count: number): ReactNode {
  if (i === 0) return count > 1 ? "baseline" : null;
  if (t == null || base == null) return null;
  const diff = t - base;
  return Math.abs(diff) < 0.005 ? "same as A" : diff < 0 ? <Ink t="g">{secs(-diff)} faster than A</Ink> : <Ink t="r">{secs(diff)} slower than A</Ink>;
}

function StageTiles({ b, i, count, r, base, wantHull, hits }: { hits: string; b: Build; i: number; count: number; r: GunResult; base: GunResult | null; wantHull: boolean }) {
  const stage = (lab: string, t: number | null, wanted: boolean, bt: number | null | undefined) => !wanted
    ? <Tile title={lab} value="—" tone="muted" sub="enter hull HP" />
    // not reached but the fight is over: the hull died first (bleed-through, or hull and armour draining together)
    : t == null && !r.never
      ? <Tile title={lab} value="still up" tone="muted" sub="hull died first" />
      : <Tile title={lab} value={t == null ? "never" : secs(t)} tone={t == null ? "critical" : undefined} sub={vsA(i, t, bt, count) ?? " "} />;
  const heads = headsOf(b);
  const x = totalOf(r, wantHull), b0 = totalOf(base, wantHull);
  const cmp = i === 0 || !x || !b0 ? null : vsA(i, x.t, b0.t, count);
  return (
    <div className="mt-2 grid grid-cols-3 gap-2">
      {stage("Shields down", r.time.shield, true, base?.time.shield)}
      {stage("Armour gone", r.time.armor, true, base?.time.armor)}
      {stage("Hull dead", r.time.hull, wantHull, base?.time.hull)}
      <Tile
        className="col-span-3 border-accent/40 bg-primary/10" big
        title={`Total ${wantHull ? "to kill" : "shield + armour"}`}
        value={x ? secs(x.t) : "never"} tone={x ? undefined : "critical"} accent={BUILD_COLORS[i]}
        sub={x
          ? <><b>{hits}</b> · <b>{heads}</b> crew · <b>{x.hits.toLocaleString("en-US")}</b> hits · first shot to {wantHull ? "hull dead" : "both gone"}{cmp && <> · {cmp}</>}</>
          : <><b>{heads}</b> crew · not within 15 min of fire</>}
      />
    </div>
  );
}

/** readout under the tiles: DPS, warnings, crew, cycle, guns (the old #read<i> lines) */
function notesFor(DS: DataSets, chans: Channel[], b: Build, ship: string, r: GunResult, o: GunOpts): ReactNode[] {
  const d = DS[b.ch], s = shipIn(d, ship)!;
  const vs = volleys(DS, b);
  const notes: ReactNode[] = [];
  notes.push(<><b>{k(r.dps)}</b> DPS raw · <b>{k(r.shieldDps)}</b>/s into the shield pool{o.fire === "sustained" ? " (sustained)" : o.fire === "cycle" ? " while firing" : ""} <Ink t="d">({chLabel(chans, b.ch)} {d.build})</Ink></>);
  const regen = o.regen !== false ? shieldRegen(s, o) : 0;
  if (regen && r.shieldDps <= regen && r.time.shield == null) notes.push(<Ink t="y">shield DPS ≤ regen ({k(regen)}/s): only bleed-through and pauses matter</Ink>);
  const dOf = (t: DmgType) => s.armor.deflection[t] ?? 0;
  // one projectile as it lands: a scattergun pellet, with the AI damage bonus when it applies
  const hitOf = (g: TtkGun) => Object.entries(pelletDmg(g)).map(([t, x]) => [t as DmgType, (x ?? 0) * (o.dmgMult ?? 1)] as const);
  const blocked = vs.filter((v) => hitOf(v.gun).every(([t, x]) => x <= dOf(t)));
  if (blocked.length) {
    const names = uniq(blocked.map((v) => v.gun.name)).join(", ");
    notes.push(o.deflect && o.deflect !== "fixed"
      ? <Ink t="y">{names}: every hit ≤ armour deflection at full armour; {o.deflect === "scale" ? "bites as the armour pool wears down" : "cannot strip armour, but hurts the hull once other guns have emptied the armour pool"}</Ink>
      : <><Ink t="r">{names}: every hit ≤ armour deflection, does nothing past the shield</Ink> <Ink t="d">(Deflection is set to Always on. Armour model → Deflection has the other readings.)</Ink></>);
  }
  const physOf = (g: TtkGun) => hitOf(g).find(([t]) => t === "physical")?.[1] ?? 0;
  const bleedLess = vs.filter((v) => !blocked.includes(v) && physOf(v.gun) > 0 && physOf(v.gun) * (1 - (d.shieldRules.absorption.physical?.[1] ?? 0)) <= dOf("physical"));
  if (bleedLess.length) notes.push(<Ink t="y">{uniq(bleedLess.map((v) => v.gun.name)).join(", ")}: physical bleed-through ≤ deflection, hurts the hull only once the shield is down</Ink>);
  if (r.never) notes.push(<Ink t="r">not done after 15 min of fire</Ink>);
  if (!vs.length) return ["add a gun"];
  const crew = [shipsOf(b) > 1 ? `${shipsOf(b)} ships` : "", b.pilot === false ? "pilot guns off" : ""].filter(Boolean).join(" · ");
  notes.push(<><Ink t="a"><b>{headsOf(b)}</b> crew{crew ? ` · ${crew}` : ""}</Ink> <Ink t="d">({headsText(b)})</Ink></>);
  const own = shipIn(d, b.stock);
  if (own?.wpn && o.fire !== "burst" && vs.some((v) => v.gun.cap)) {
    const p = weaponPower(own, d.guns, fittedGuns(DS, b));
    notes.push(<>{own.name} weapon power: <b>{own.wpn.pips}</b> pips for a draw of <b>{p.draw.toFixed(1)}</b> (every gun on board, fired or not) = <b>{Math.round(p.share * 100)}%</b>{own.wpn.ammoLoad ? <> · capacitors <b>×{own.wpn.ammoLoad}</b> on this ship</> : null}</>);
  }
  if (o.fire === "cycle") {
    const cs = vs.map((v) => ({ v, c: cycleOf(v.gun, o) })).filter((x, i, a) => a.findIndex((y) => y.v.gun.name === x.v.gun.name) === i);
    notes.push(<>{cs.map((x, i) => <span key={i}>{i > 0 && " · "}{x.c
      ? <>{x.v.gun.name}: {x.c.shots} shots in {(x.c.period - x.c.pause).toFixed(1)} s, then {x.c.pause.toFixed(1)} s to recover <Ink t="d">({x.v.gun.burst?.limit ?? "limit"})</Ink></>
      : `${x.v.gun.name}: never has to stop`}</span>)}</>);
  }
  return notes;
}

/** One hit of each gun type in the build, down the chain (alpha, not DPS): shield, armour, hull, a plain component, pen */
function HitChain({ DS, b, ship, hull, o }: { DS: DataSets; b: Build; ship: string; hull: number; o: GunOpts }) {
  const d = DS[b.ch], s = shipIn(d, ship);
  const vs = volleys(DS, b);
  if (!s || !vs.length) return null;
  const byGun = new Map<string, { gun: TtkGun; n: number }>();
  for (const v of vs) { const x = byGun.get(v.gun.name); if (x) x.n += v.count; else byGun.set(v.gun.name, { gun: v.gun, n: v.count }); }
  const th = (x?: string) => cn(TABLE_CLS.th, "static h-7", x);
  const td = (x?: string) => cn(TABLE_CLS.td, "py-0.5", x);
  const head: [string, string][] = [["alpha", "Per-hit damage"], ["shield", "Off a full shield"], ["armour", "Off the armour pool, shield down (through a standing shield)"],
    ["hull", "Off the hull, armour gone and shield down (through a standing shield)"], ["part", "Into a plain component, armour gone and shield down"], ["pen", "How far the round goes into the ship"]];
  return (
    <div className="mt-2 overflow-x-auto rounded-md border border-line">
      <Table className="text-[11px]">
        <TableCaption>One hit of each gun in this build</TableCaption>
        <thead>
          <tr>
            <th scope="col" className={th("text-left")}>One hit of</th>
            {head.map(([h, t]) => <th key={h} scope="col" className={th()} title={t}>{h}</th>)}
          </tr>
        </thead>
        <tbody>
          {[...byGun.values()].map(({ gun, n }) => {
            const c = hitChain(s, d.shieldRules, gun.dmg, { ...o, hull }, gun.pellets);
            return (
              <tr key={gun.name}>
                <td className={td("max-w-[11rem] truncate text-left")} title={`${gun.name} · ${dmgStr(gun.dmg)} × ${Math.round(rateOf(gun, o))} rpm`}>{n}× {gun.name}</td>
                <td className={td("text-accent-300")}>{k(c.alpha)}</td>
                <td className={td()}>{k(c.shield)}</td>
                <td className={td(c.bounces ? "text-critical-ink" : undefined)}>{c.bounces ? "bounces" : k(c.armor)} <Ink t={c.bouncesUp ? "r" : "d"}>({c.bouncesUp ? "0" : k(c.armorUp)})</Ink></td>
                <td className={td(c.hull > 0 ? undefined : "text-critical-ink")}>{k(c.hull)} <Ink t="d">({k(c.hullUp)})</Ink></td>
                <td className={td()}>{k(c.comp)}</td>
                <td className={td("text-muted")}>{gun.pen == null ? "?" : gun.pen >= 10 ? gun.pen.toFixed(1) : gun.pen.toFixed(2)} m</td>
              </tr>
            );
          })}
        </tbody>
      </Table>
    </div>
  );
}

/** Salvo line under a build (the old #salvoInfo<i>) */
function salvoNote(DS: DataSets, chans: Channel[], b: Build): ReactNode {
  const d = DS[b.ch], a = shipIn(d, b.stock), L = a?.launch;
  const probe = { id: "", name: "", size: 2, dmg: {} } as TtkMissile;
  const m = salvoFor(DS, b, probe), t = salvoFor(DS, b, { ...probe, size: 9, kind: "torpedo" });
  const ob = d.ordnanceBuild && d.ordnanceBuild !== d.build ? <> <Ink t="d">(ordnance data {d.ordnanceBuild})</Ink></> : null;
  return L
    ? <>Missiles: max <b>{L.missile.maxArmed}</b> armed, <b>{L.missile.cooldown} s</b> cooldown{L.torpedo.maxArmed !== L.missile.maxArmed || L.torpedo.cooldown !== L.missile.cooldown ? ` (torpedoes ${L.torpedo.maxArmed} / ${L.torpedo.cooldown} s)` : ""} · rack delay {L.rackDelay ?? "?"} s · firing <b>{m.salvo.size}</b>{t.salvo.size !== m.salvo.size ? ` / ${t.salvo.size} torpedoes` : ""} per salvo; next salvo no sooner than the missile's arm time.{ob}</>
    : <Ink t="y">{b.stock}: no missile controller in the {chLabel(chans, b.ch)} ordnance data; using {m.ctl.maxArmed} armed, {m.ctl.cooldown} s, {m.rackDelay} s rack delay.</Ink>;
}

const WHO_TONE = { p: "info", g: "nominal", a: "violet", x: "neutral" } as const satisfies Record<string, TagTone>;

function GroupHead({ b, i, r, keyId, on, act }: { b: Build; i: number; r: Row; keyId: string; on: boolean; act: BuildCardProps["act"] }) {
  const rows = b.rows.filter((x) => gkey(x) === keyId), m = multOf(rows[0]);
  const byPilot = r.who === "gunner" && rows.some((x) => x.by === "pilot");
  const cls = r.who === "pilot" || byPilot ? "p" : r.who === "gunner" ? "g" : r.who === "auto" ? "a" : "x";
  const tag = r.who === "pilot" ? "P" : r.who === "gunner" ? `${byPilot ? "P" : "G"}${r.seat}` : r.who === "auto" ? "AI" : "—";
  const name = r.who === "pilot" ? "Pilot guns" : r.who === "gunner" ? (byPilot ? `Turret ${r.seat}` : `Gunner ${r.seat}`) : r.who === "auto" ? "AI turrets" : "No crew";
  const sub = r.who === "gunner" ? (rows.find((x) => x.at)?.at ?? "your group") : r.who === "pilot" ? "one pilot fires all of these" : r.who === "auto" ? "fire on their own" : "always fire, nobody counted";
  const mlab = r.who === "gunner" && !byPilot ? "gunners" : "×";
  const mtitle = r.who === "gunner" ? "Gunners in this group: each one fires every gun listed under it, and counts as a person. 0 = nobody, the group does not fire."
    : "Multiplier for every gun in this group (no extra crew). 0 = the group does not fire.";
  return (
    <div className={cn("mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-t-md border border-line bg-elevated/50 px-2 py-1 text-xs", !on && "opacity-45")}>
      <Tag tone={WHO_TONE[cls]} strike={!on} className="min-w-7 justify-center">{tag}</Tag>
      <span className="min-w-0 flex-1 truncate max-sm:basis-[calc(100%-3rem)] pointer-coarse:basis-[calc(100%-3rem)]" title={sub}><span className="text-fg">{name}</span> <span className="text-muted">{sub}</span></span>
      {r.who === "gunner" && (
        <Tooltip content="Who fires this group. A gunner sits in it (counted in the crew), or the pilot fires it from the cockpit: remote turrets can be slaved to the pilot on many ships. The game data does not say which, so set it as you fly it.">
          <span className="inline-flex w-[5.5rem]">
            <Select size="sm" aria-label={`${name} fired by`} value={byPilot ? "pilot" : ""} onValueChange={(v) => act(i, { t: "by", key: keyId, v })}
              options={[{ value: "", label: "gunner" }, { value: "pilot", label: "pilot" }]} className="h-7" />
          </span>
        </Tooltip>
      )}
      <Tooltip content={mtitle}>
        <span className="inline-flex items-center gap-1 text-muted">
          {mlab}
          <IntField aria-label={`${name} ${mlab}`} value={m} min={0} max={99} fallback={0} onChange={(v) => act(i, { t: "mult", key: keyId, v })} className="w-12" />
        </span>
      </Tooltip>
      <Tooltip content="Add a gun to this group">
        <Button size="xs" variant="ghost" icon={<Plus aria-hidden className="h-3 w-3" />} onClick={() => act(i, { t: "addto", key: keyId })}>gun</Button>
      </Tooltip>
      <IconBtn label={`Duplicate ${name}`} hint={r.who === "gunner" ? (m > 1 ? "Split one gunner off into a group of their own (same guns), so you can change just that turret" : "Copy this group as one more gunner with the same guns") : "Duplicate every gun in this group"} onClick={() => act(i, { t: "dupg", key: keyId })}>
        <Copy aria-hidden className={iconCls} />
      </IconBtn>
      <IconBtn label={`Remove ${name}`} hint="Remove this group and its guns" danger onClick={() => act(i, { t: "rmg", key: keyId })}>
        <Trash2 aria-hidden className={iconCls} />
      </IconBtn>
    </div>
  );
}

function GunRow({ DS, b, i, j, r, on, act, cmp, onCmp }: { DS: DataSets; b: Build; i: number; j: number; r: Row; on: boolean; act: BuildCardProps["act"]; cmp: boolean; onCmp: () => void }) {
  const seats = groupsOf(b);
  const grp = [["p", "P · pilot"], ...Array.from({ length: seats }, (_, n) => [`g${n + 1}`, `G${n + 1} · gunner ${n + 1}`]), [`g${seats + 1}`, `G${seats + 1} · new gunner`], ["a", "AI · fires alone"], ["x", "— · no crew"]]
    .map(([value, label]) => ({ value, label, short: label.split(" · ")[0] }));
  // on a phone or by touch the row takes two lines, so the gun's name has the card's width
  const lockCls = r.lock ? "border-warning/40" : undefined;
  return (
    <div className={cn("grid grid-cols-[3.5rem_minmax(0,1fr)_3rem_1.75rem_1.75rem_1.75rem] items-center gap-1 py-0.5", "max-sm:grid-cols-[3.75rem_minmax(0,1fr)_2.75rem_2.75rem_2.75rem] max-sm:border-b max-sm:border-line-soft max-sm:py-1.5 max-sm:last:border-b-0", "pointer-coarse:grid-cols-[3.75rem_minmax(0,1fr)_2.75rem_2.75rem_2.75rem] pointer-coarse:border-b pointer-coarse:border-line-soft pointer-coarse:py-1.5", !on && "opacity-40")}>
      <Tooltip content="Who fires this gun. Pick another group to move it, or a new gunner to start one.">
        <span className="inline-flex min-w-0">
          <Select size="sm" aria-label="Group" value={gkey(r)} onValueChange={(key) => act(i, { t: "grp", j, key })} options={grp}
            className={cn("h-7 gap-1 px-1.5 text-muted", !on && "line-through decoration-critical-ink", lockCls)} />
        </span>
      </Tooltip>
      <div className="min-w-0 max-sm:col-span-4 pointer-coarse:col-span-4">
        <Combobox aria-label={`Gun ${j + 1}`} size="sm" options={optionsFor(DS[b.ch]).guns} value={r.gun} placeholder={r.gun || "Search…"}
          onValueChange={(v) => act(i, { t: "gun", j, v })} className={cn("h-7", lockCls)} />
      </div>
      <Tooltip content="Guns of this kind in the group">
        <span className="inline-flex min-w-0 max-sm:col-span-2 max-sm:w-16 pointer-coarse:col-span-2 pointer-coarse:w-16">
          <IntField aria-label="Guns" value={r.count} min={0} max={99} fallback={0} onChange={(v) => act(i, { t: "n", j, v })} className={cn("w-full", r.lock && "[&>div]:border-warning/40")} />
        </span>
      </Tooltip>
      <IconBtn label={cmp ? "Close options" : "Compare options for this gun"} hint="Compare options: try every other gun in this one's place and see what the build does" active={cmp}
        onClick={onCmp} className={cmp ? "border-accent-500/60 bg-accent-500/15 text-accent-300 hover:text-accent-300" : undefined}>
        <ArrowLeftRight aria-hidden className={iconCls} />
      </IconBtn>
      <IconBtn label={r.lock ? "Unlock this gun" : "Lock this gun"} hint="Lock: keep this gun and compare every other gun alongside it in the Guns table" active={!!r.lock}
        onClick={() => act(i, { t: "lock", j })} className={r.lock ? "border-warning/60 bg-warning/15 text-warning-ink hover:text-warning-ink" : undefined}>
        {r.lock ? <Lock aria-hidden className={iconCls} /> : <LockOpen aria-hidden className={iconCls} />}
      </IconBtn>
      <IconBtn label="Remove" hint="Remove" danger onClick={() => act(i, { t: "rm", j })}>
        <X aria-hidden className={iconCls} />
      </IconBtn>
    </div>
  );
}

/** this build alone: shield, armour and hull left over time */
function BuildChart({ r, s, o, hull, wantHull, i, name }: { r: GunResult; s: TtkShip; o: GunOpts; hull: number; wantHull: boolean; i: number; name: string }) {
  const series = useMemo<ChartSeries[]>(() => (r.trace ? [{ name, label: NAMES[i], color: BUILD_COLORS[i], trace: r.trace, max: { shield: shieldMax(s, o), armor: s.armor.hp, hull } }] : []),
    [r, s, o, hull, i, name]);
  return <div className="mt-2"><DamageChart series={series} wantHull={wantHull} height={130} minWidth={300} /></div>;
}

export const BuildCard = memo(function BuildCard({ DS, chans, b, i, count, channel, ship, hull, o, wantHull, hits, r, base, act }: BuildCardProps) {
  const L = NAMES[i], d = DS[b.ch], s = shipIn(d, ship);
  /** row whose Compare options panel is open */
  const [cmp, setCmp] = useState<number | null>(null);
  const loaded = chans.filter((c) => DS[c.id]);
  const miss = missingGuns(DS, b);
  const hasPilot = b.rows.some((x) => x.who === "pilot" || x.by === "pilot");
  const seats = seatsOf(b);
  // rows grouped by who fires them: one header per group, rows under it
  const blocks: { key: string; first: Row; rows: { r: Row; j: number }[] }[] = [];
  b.rows.forEach((x, j) => {
    const key = gkey(x), last = blocks[blocks.length - 1];
    if (last && last.key === key) last.rows.push({ r: x, j }); else blocks.push({ key, first: x, rows: [{ r: x, j }] });
  });
  const notes = r && s ? notesFor(DS, chans, b, ship, r, o) : null;
  return (
    <InsetPanel className="flex flex-col">
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <span aria-hidden className="h-2.5 w-2.5 rounded-sm" style={{ background: BUILD_COLORS[i] }} />
        <h3 className="m-0 font-orbitron text-xs font-bold uppercase tracking-[0.12em]" style={{ color: BUILD_COLORS[i] }}>Build {L}</h3>
        {loaded.length > 1 && (
          <SegmentedControl aria-label={`Build ${L} game data`} size="xs" value={b.ch} onValueChange={(ch) => act(i, { t: "ch", ch })}
            options={loaded.map((c) => ({ value: c.id, label: c.label, title: `${c.label} game data ${DS[c.id].build}` }))} />
        )}
        <span className="ml-auto flex items-center gap-1">
          {count < MAXB && (
            <Tooltip content="Copy this build (then switch its channel to compare LIVE vs PTU)">
              <Button size="xs" variant="ghost" icon={<Copy aria-hidden className="h-3 w-3" />} onClick={() => act(i, { t: "dup" })}>Copy</Button>
            </Tooltip>
          )}
          {count > 1 && <IconBtn label={`Remove build ${L}`} hint="Remove build" danger onClick={() => act(i, { t: "rmb" })}><X aria-hidden className={iconCls} /></IconBtn>}
        </span>
      </div>
      <FieldRow label="Ship" help="Attacker ship: loads its stock guns; its missile controller and racks set the salvos">
        <Combobox aria-label={`Build ${L} ship`} size="sm" options={optionsFor(d).ships} value={b.stock} onValueChange={(v) => act(i, { t: "stock", v })} />
      </FieldRow>
      {r && s ? <StageTiles b={b} i={i} count={count} r={r} base={base} wantHull={wantHull} hits={hits} /> : null}
      <div className="mt-3 mb-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
        <Tooltip content="How many of this ship fire together: every gun count × this">
          <span className="inline-flex items-center gap-1.5">Ships <IntField aria-label="Ships" value={shipsOf(b)} min={1} max={99} fallback={1} onChange={(v) => act(i, { t: "ships", v })} className="w-12" /></span>
        </Tooltip>
        <Tooltip content="Gunners on board, out of every gunner position the groups below ask for. They fill the groups from the top (the hardest-hitting turrets first), so with fewer people the last groups run short or stay empty.">
          <span className="inline-flex items-center gap-1.5">Gunners <IntField aria-label="Gunners" value={gunnersOf(b)} min={0} max={seats} fallback={0} disabled={!seats} onChange={(v) => act(i, { t: "gunners", v })} className="w-12" /> <span>/ {seats}</span></span>
        </Tooltip>
        <Checkbox label="Pilot guns" help="Pilot-controlled guns fire (hull mounts, gimbals, pilot-slaved turrets)" checked={b.pilot !== false} disabled={!hasPilot} onCheckedChange={(v) => act(i, { t: "pilot", v })} className="text-xs" />
        <Tooltip content="People needed: one pilot per ship plus one per manned gunner seat">
          <span tabIndex={0} className="font-mono text-accent-300">{headsOf(b)} crew</span>
        </Tooltip>
      </div>
      {blocks.map((g) => (
        <div key={`${g.key}-${g.rows[0].j}`}>
          <GroupHead b={b} i={i} r={g.first} keyId={g.key} on={b.rows.some((x) => gkey(x) === g.key && rowOn(b, x))} act={act} />
          <div className="rounded-b-md border border-t-0 border-line-soft px-1.5 py-1">
            {g.rows.map(({ r: x, j }) => (
              <div key={j}>
                <GunRow DS={DS} b={b} i={i} j={j} r={x} on={rowOn(b, x)} act={act} cmp={cmp === j} onCmp={() => setCmp(cmp === j ? null : j)} />
                {cmp === j && <SwapOptions DS={DS} b={b} j={j} ship={ship} hull={hull} o={o} wantHull={wantHull}
                  onUse={(v, all) => act(i, { t: "swap", j, v, all })} onClose={() => setCmp(null)} />}
              </div>
            ))}
          </div>
        </div>
      ))}
      {miss.length > 0 && <Alert tone="warning" className="mt-2 py-1.5 text-xs">Not in {chLabel(chans, b.ch)}: {miss.join(", ")}</Alert>}
      <div className="mt-2 flex flex-wrap gap-1.5">
        <Button size="xs" icon={<Plus aria-hidden className="h-3 w-3" />} onClick={() => act(i, { t: "add" })}>Add gun</Button>
        <Tooltip content="Reset guns to the ship's stock loadout">
          <Button size="xs" icon={<RotateCcw aria-hidden className="h-3 w-3" />} onClick={() => act(i, { t: "restock" })}>Stock guns</Button>
        </Tooltip>
      </div>
      {r && s && (
        <p className="mt-2 mb-0 text-xs text-muted [&_b]:font-normal [&_b]:text-fg">
          vs <b>{s.name}</b> as it is on <b>{chLabel(chans, b.ch)}</b> {d.build}: shield {k(shieldMax(s, o))}{gensText(s, o)} · armour {k(s.armor.hp)} · hull {hull ? k(hull) : "—"}
          {b.ch !== channel && <> <Tooltip content={`This build and its target use ${chLabel(chans, b.ch)} data while the page (target panel and tables) is on ${chLabel(chans, channel)}. That is how you compare patches; pick a game version in the header to put everything on one.`}>
            <span tabIndex={0} className="cursor-help text-warning-ink">≠ page {chLabel(chans, channel)}</span>
          </Tooltip></>}
        </p>
      )}
      {r?.trace && s ? <BuildChart r={r} s={s} o={o} hull={hull} wantHull={wantHull} i={i} name={`${b.stock} · ${chLabel(chans, b.ch)}`} /> : null}
      <p className="mt-2 mb-0 min-h-[1.5em] text-xs leading-relaxed text-muted [&_b]:font-normal [&_b]:text-fg">
        {notes ? notes.map((n, x) => <span key={x}>{x > 0 && <br />}{n}</span>) : <Ink t="r">{ship} is not in {chLabel(chans, b.ch)}</Ink>}
      </p>
      {r && s && <HitChain DS={DS} b={b} ship={ship} hull={hull} o={o} />}
      <FieldRow label="Salvo" help="Missiles you arm and fire together, up to the attacker's missile controller max (maxArmedMissiles). 0 = max." className="mt-2">
        <IntField aria-label="Missiles per salvo" value={b.salvo} min={0} max={16} fallback={0} onChange={(v) => act(i, { t: "salvo", v })} className="w-16" />
      </FieldRow>
      <Note>{salvoNote(DS, chans, b)}</Note>
    </InsetPanel>
  );
});
