// FPS kit result sections: protection, environment, weight and movement, the weapon sheet with the barrel table,
// time to kill, and how it is counted (the model settings). All numbers come from ../kitmodel.ts.
import type { ReactNode } from "react";
import { pct, secs } from "../shared/format.ts";
import { Alert } from "../ui/Alert.tsx";
import { Card, Note } from "../ui/Card.tsx";
import { DefList, type DefItem } from "../ui/DefList.tsx";
import { EmptyState } from "../ui/EmptyState.tsx";
import { SegmentedControl } from "../ui/SegmentedControl.tsx";
import { SliderRow } from "../ui/Slider.tsx";
import { StatKPITile } from "../ui/StatKPITile.tsx";
import { Switch } from "../ui/Switch.tsx";
import { Table, TableCaption, TableFrame, TBody, TD, TH, THead, TR } from "../ui/Table.tsx";
import { Tag } from "../ui/Tag.tsx";
import {
  attIdOn, attsOn, barrelTable, carried, coneAfter, DMG_TYPES, environment, GUN_SLOTS, kill, kitTarget, load, massRows, NAKED, refTarget, sheet,
  sprintSeconds, swaps, through, totalMass, zoneMult, ZONES,
  type Db, type GunSlot, type Kill, type KitV1, type Settings, type Sheet, type Target, type Zone,
} from "../kitmodel.ts";
import type { KitState, TargetId } from "./state.ts";

/** mark of a figure that depends on a model choice (record values carry none) */
export const Model = ({ title = "model choice: see How it is counted" }: { title?: string }) => <Tag tone="warning" dashed className="ml-1 px-1" title={title}>model</Tag>;
const L = "text-left font-sans";
const D_ = "text-muted";
const n = (v: number | null | undefined, d = 0) => (v == null || !isFinite(v) ? "—" : (+v.toFixed(d)).toLocaleString("en-US"));
const ZONE_LABEL: Record<Zone, string> = { head: "Head", torso: "Torso", arms: "Arms", legs: "Legs" };
const SLOT_LABEL: Record<GunSlot, string> = { primary: "Primary", secondary: "Secondary", sidearm: "Sidearm" };
export const TARGET_LABEL: Record<TargetId, string> = { kit: "This kit", none: "Unarmoured", LightArmor: "Light", MediumArmor: "Medium", HeavyArmor: "Heavy" };
const NeedRules = ({ what }: { what: string }) => (
  <EmptyState title={`${what} needs the rules file`}>Health, zone multipliers, speed steps and attachments are baked from raw game records (scripts/build_kit_rules.py). No bake matches this game version yet.</EmptyState>
);

export function targetOf(db: Db, kit: KitV1, id: TargetId): Target {
  return id === "kit" ? kitTarget(db, kit) : id === "none" ? NAKED : refTarget(id);
}

// ── Protection ──────────────────────────────────────────────────────────────────────────────────────────────
export function Protection({ db, kit, s }: { db: Db; kit: KitV1; s: Settings }) {
  const t = kitTarget(db, kit);
  const empty = ZONES.every((z) => !t[z].length);
  return (
    <Card id="s-prot" title="Protection" description="Share of a hit's damage the worn pieces let through, per body zone and damage type. Lower is better.">
      {empty ? <EmptyState title="No armour picked">Pick an undersuit or armour pieces in the kit card. Nothing worn takes every hit in full, times the naked zone multiplier.</EmptyState> : (
        <TableFrame maxHeight="none">
          <Table>
            <TableCaption>Damage let through by zone and damage type</TableCaption>
            <THead><TR>
              <TH className={L}>Zone</TH><TH className={L}>Worn</TH>
              {DMG_TYPES.map((d) => <TH key={d}>{d}</TH>)}
              <TH title="Multiplier on every hit to this zone (health config record); the naked value when no piece covers it">Zone ×{db.rules ? <Model /> : null}</TH>
            </TR></THead>
            <TBody>
              {ZONES.map((z) => (
                <TR key={z}>
                  <TD className={L}>{ZONE_LABEL[z]}</TD>
                  <TD className={`${L} ${D_}`}>{t[z].length ? t[z].join(" + ") : "nothing"}</TD>
                  {DMG_TYPES.map((d) => {
                    const th = through(db.data.profiles, t[z], d, s);
                    return <TD key={d} title={t[z].map((p) => `${p} ${db.data.profiles[p]?.[d]?.m ?? 1}`).join(" × ") || "no piece"} className={th.m < 0.65 ? "text-nominal-ink" : th.m < 0.9 ? undefined : D_}>{pct(th.m)}{isFinite(th.cap) && <span className={D_}> ≤{th.cap}</span>}</TD>;
                  })}
                  <TD>{db.rules ? `×${zoneMult(db.rules, z, t[z].length > 0, s)}` : "—"}</TD>
                </TR>
              ))}
            </TBody>
          </Table>
        </TableFrame>
      )}
      <Note>
        Multipliers are game data (the resistance profile of each piece). How an undersuit and armour combine on one zone is a model choice{" "}
        ({s.layers === "multiply" ? "multiplied" : "strongest piece only"}); “≤45” is the most one hit can do to a piece with a damage cap. Stun and distortion are listed but do not count toward a kill.
      </Note>
    </Card>
  );
}

// ── Environment ─────────────────────────────────────────────────────────────────────────────────────────────
export function Environment({ db, kit }: { db: Db; kit: KitV1 }) {
  const e = environment(db, kit);
  return (
    <Card id="s-env" title="Environment" description="What the worn pieces carry and withstand.">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatKPITile size="sm" pill={false} wrapTitle title={<>Temperature range<Model title="Model choice: the weakest piece sets each end (highest minimum, lowest maximum)" /></>} value={e.tMin == null ? "—" : `${n(e.tMin)} to ${n(e.tMax)}`} subtitle="unit not stated in the records" />
        <StatKPITile size="sm" pill={false} wrapTitle title={<>Radiation capacity<Model title="Model choice: capacities of all pieces added up" /></>} value={n(e.rad)} subtitle={e.rad > 55000 ? "above the SuitRadiation maximum of 55,000" : "sum over pieces"} />
        <StatKPITile size="sm" pill={false} wrapTitle title="Radiation dissipation" value={n(e.radDis, 1)} subtitle="sum over pieces, per second" />
        <StatKPITile size="sm" pill={false} wrapTitle title="Storage" value={`${n(e.storage / 1e6, 2)} SCU`} subtitle={`${n(e.storage)} µSCU, sum over pieces`} />
      </div>
    </Card>
  );
}

// ── Weight and movement ─────────────────────────────────────────────────────────────────────────────────────
export function Weight({ db, kit, s }: { db: Db; kit: KitV1; s: Settings }) {
  const rows = massRows(db, kit, s), mass = totalMass(rows, s);
  const mv = db.rules?.move;
  const ld = mv ? load(mv.steps, mass, s) : null;
  const sw = mv ? swaps(db, kit, s) : [];
  const last = mv ? mv.steps[mv.steps.length - 1][0] : 1;
  const refs = mv ? (["LightArmor", "MediumArmor", "HeavyArmor"] as const).map((p) => {
    const m = (["undersuit", "helmet", "core", "arms", "legs"] as const).reduce((x, sl) => {
      const ms = db.bySlot[sl].filter((q) => q.profile === (sl === "undersuit" ? "UndersuitArmor" : p)).map((q) => q.mass).sort((a, b) => a - b);
      return x + (ms[Math.floor(ms.length / 2)] ?? 0);
    }, 0);
    return { label: TARGET_LABEL[p], mass: m };
  }) : [];
  return (
    <Card id="s-weight" title="Weight and movement" description="Carried mass, the speed step it puts the kit on, and what one swap would change.">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatKPITile size="sm" pill={false} wrapTitle title={<>Mass that counts<Model title="Model choice: everything worn and carried counts as inventory weight (or carried items only)" /></>} value={n(mass, 2)} subtitle={s.weight === "all" ? "worn and carried" : "carried only (worn armour left out)"} />
        <StatKPITile size="sm" pill={false} wrapTitle title={<>Speed factor<Model title="Model choice: the factor of the last step at or under the mass (or linear between steps)" /></>} value={ld ? `×${n(ld.factor, 4)}` : "—"} status={!ld ? "neutral" : ld.factor >= 0.9 ? "nominal" : ld.factor >= 0.7 ? "warning" : "critical"}
          subtitle={!ld ? "needs the rules file" : ld.pinned === "below" ? "under the first step" : ld.pinned === "above" ? "past the last step: no row exists" : `step at ${n(ld.step)}`} />
        <StatKPITile size="sm" pill={false} wrapTitle title="Run / sprint speed" value={mv && ld ? `${n(mv.speeds.run * ld.factor, 2)} / ${n(mv.speeds.sprint * ld.factor, 2)}` : "—"} subtitle={mv ? `base ${mv.speeds.run} / ${mv.speeds.sprint}, unit not stated` : ""} />
        <StatKPITile size="sm" pill={false} wrapTitle title={<>Sprint time<Model title="Model choice: stamina cost per second × (1 + costPerWeight × mass), from full stamina to the interrupt level" /></>} value={mv ? `${n(sprintSeconds(mv.stamina, mass), 1)} s` : "—"} subtitle={mv ? `${n(sprintSeconds(mv.stamina, 0), 1)} s with nothing carried` : ""} />
      </div>
      {mv && ld ? (
        <div className="mt-4">
          <div className="relative h-9" role="img" aria-label={`Speed steps from ${mv.steps[0][0]} to ${last}; the kit is at ${n(mass, 1)}`}>
            <div className="absolute inset-x-0 top-4 h-px bg-line" />
            {mv.steps.map(([w, f]) => <span key={w} title={`${w} → ×${f}`} className="absolute top-2.5 h-3 w-px bg-muted/70" style={{ left: `${(w / last) * 100}%` }} />)}
            {refs.map((r) => <span key={r.label} title={`${r.label} set without backpack: ${n(r.mass, 1)}`} className="absolute top-0 -translate-x-1/2 text-[10px] text-muted" style={{ left: `${Math.min(100, (r.mass / last) * 100)}%` }}>{r.label[0]}</span>)}
            <span title={`This kit: ${n(mass, 2)}`} className="absolute top-1.5 h-5 w-1 -translate-x-1/2 rounded bg-accent shadow-glow-sm" style={{ left: `${Math.min(100, (mass / last) * 100)}%` }} />
            <span className="absolute left-0 top-6 text-[10px] text-muted">0</span><span className="absolute right-0 top-6 text-[10px] text-muted">{last}</span>
          </div>
          <Note>
            {ld.toDown != null ? <><b>{n(ld.toDown, 2)}</b> more mass reaches the next step down.</> : <>Past the last recorded step ({last}): the factor is assumed to stay.</>}{" "}
            {ld.toUp != null ? <>Drop more than <b>{n(ld.toUp, 2)}</b> to climb one step.</> : <>Under the first step: full speed.</>}{" "}
            Ticks are the {mv.steps.length} speed steps of the game record; L / M / H mark a typical light, medium and heavy set without backpack.
          </Note>
        </div>
      ) : <div className="mt-3"><NeedRules what="The speed ladder" /></div>}
      <div className="mt-3">
        {rows.length ? (
          <TableFrame maxHeight="none">
            <Table>
              <TableCaption>Mass breakdown</TableCaption>
              <THead><TR><TH className={L}>Slot</TH><TH className={L}>Item</TH><TH className={L}>Tier</TH><TH>Mass</TH><TH>Share</TH></TR></THead>
              <TBody>
                {rows.map((r) => {
                  const counts = s.weight === "all" || !r.worn;
                  return <TR key={r.key} className={counts ? undefined : "opacity-55"}><TD className={`${L} capitalize`}>{r.label}</TD><TD className={`${L} max-w-[22rem] truncate`} title={r.item}>{r.item}</TD><TD className={`${L} ${D_}`}>{r.tier}</TD><TD>{n(r.mass, 2)}</TD><TD className={D_}>{counts && mass > 0 ? pct(r.mass / mass) : "—"}</TD></TR>;
                })}
                <TR><TD className={`${L} font-semibold`}>Total</TD><TD /><TD /><TD className="font-semibold">{n(mass, 2)}</TD><TD /></TR>
              </TBody>
            </Table>
          </TableFrame>
        ) : <EmptyState title="Empty kit">Nothing picked, nothing weighed.</EmptyState>}
      </div>
      {sw.length > 0 && (
        <div className="mt-3">
          <p className="m-0 mb-1 text-xs font-semibold text-fg/85">Single swaps that change the speed step<Model /></p>
          <ul className="m-0 grid list-none gap-1 p-0 text-xs">
            {sw.map((x) => <li key={`${x.slot}-${x.to.id}`}><span className="capitalize text-muted">{x.slot}:</span> {x.from.name} → <b className="font-medium">{x.to.name}</b> <span className="text-muted">({x.to.cls ?? "no class"}, {n(x.to.mass, 1)})</span> → mass {n(x.mass, 1)}, <span className="font-mono">×{n(x.factor, 4)}</span></li>)}
          </ul>
        </div>
      )}
      {mv && <Note>Arms lock (record values, not modelled): weight {mv.armsLock.minWeight} to {mv.armsLock.maxWeight}, duration {mv.armsLock.baseMinDuration} to {mv.armsLock.baseMaxDuration} s, heavy item drop delay {mv.armsLock.heavyItemDropDelay} s. Which weight it reads is not stated.</Note>}
    </Card>
  );
}

// ── Weapons: sheet + barrel table ───────────────────────────────────────────────────────────────────────────
type Row = { label: ReactNode; get: (x: Sheet) => number | null; d?: number; unit?: string; less?: boolean };
function sheetRows(k0: Kill | null, k1: Kill | null): { row: Row; kills?: [Kill | null, Kill | null] }[] {
  const r = (label: ReactNode, get: Row["get"], d = 0, unit = "", less = false) => ({ row: { label, get, d, unit, less } });
  return [
    r("Damage per shot", (x) => (x.beam ? null : x.alpha), 2),
    r("Fire rate", (x) => (x.beam ? null : x.rate), 0, " rpm"),
    r("Damage per second", (x) => x.dps, 1),
    r("Shots per magazine", (x) => x.perMag),
    r("Magazine damage", (x) => x.magDamage, 0),
    r("Time to empty the magazine", (x) => x.magTime, 2, " s"),
    { row: { label: <>Shots to kill<Model /></>, get: () => null, less: true }, kills: [k0, k1] },
    r(<>Damage per shot at range<Model /></>, (x) => (x.beam ? null : x.atRange), 2),
    r(<>Falloff floor reached at<Model /></>, (x) => x.floorAt, 0, " m"),
    r("Projectile speed", (x) => x.speed, 1, " m/s"),
    r(<>Flight time to range<Model /></>, (x) => x.flight, 3, " s", true),
    r(<>Reach (speed × lifetime)<Model /></>, (x) => x.reach, 0, " m"),
    r("Spread, minimum", (x) => x.coneMin, 3, "", true),
    r("Spread, maximum", (x) => x.coneMax, 2, "", true),
    r(<>Group size at range<Model /></>, (x) => x.group, 2, " m", true),
    r(<>Sound radius<Model /></>, (x) => x.sound, 0, " m", true),
    r(<>Zoom<Model /></>, (x) => x.zoom, 2, "×"),
    r(<>Aim time<Model /></>, (x) => x.aimTime, 3, " s", true),
    r("Charge time", (x) => x.chargeTime, 2, " s", true),
    r("Heat per shot", (x) => x.heat || null, 2, "", true),
    r(<>Shots to overheat<Model /></>, (x) => x.shotsToOverheat),
    r("Recoil, hip (record ×)", (x) => (x.recoilHip !== 1 ? x.recoilHip : null), 2, "", true),
    r("Recoil, aimed (record ×)", (x) => (x.recoilAim !== 1 ? x.recoilAim : null), 2, "", true),
    r("Mass with attachments and magazine", (x) => x.mass, 2, "", true),
  ];
}
const delta = (a: number | null, b: number | null, less: boolean | undefined, d: number) => {
  if (a == null || b == null || Math.abs(b - a) < 1e-9) return <span className={D_}>—</span>;
  const good = less ? b < a : b > a;
  return <span className={good ? "text-nominal-ink" : "text-critical-ink"}>{b > a ? "+" : "−"}{n(Math.abs(b - a), d)}{a !== 0 ? ` (${b > a ? "+" : "−"}${Math.abs(Math.round((b / a - 1) * 100))}%)` : ""}</span>;
};

export function Weapons({ db, st, set }: { db: Db; st: KitState; set: (p: Partial<KitState>) => void }) {
  const s = st.settings, rules = db.rules;
  const carriedGuns = GUN_SLOTS.filter((g) => st.kit.guns?.[g] && db.guns.get(st.kit.guns[g]!.id));
  const slot = carriedGuns.includes(st.test) ? st.test : carriedGuns[0];
  const kg = slot ? st.kit.guns![slot]! : undefined, gun = kg ? db.guns.get(kg.id) : undefined;
  if (!kg || !gun || !slot) return <Card id="s-guns" title="Weapons"><EmptyState title="No weapon picked">Pick a primary, secondary or sidearm in the kit card to see its numbers, bare and as fitted.</EmptyState></Card>;
  const mode = Math.min(st.mode, gun.modes.length - 1);
  const gr = rules?.guns[gun.id];
  const atts = attsOn(rules, kg, s);
  const stock = sheet(gun, mode, [], gr, rules, st.range, s), fit = sheet(gun, mode, atts, gr, rules, st.range, s);
  const target = targetOf(db, st.kit, st.target);
  const k0 = kill(gun, stock, target, st.zone, db, st.range, s), k1 = kill(gun, fit, target, st.zone, db, st.range, s);
  const rows = sheetRows(k0, k1).filter(({ row, kills }) => kills ? !!rules : row.get(stock) != null || row.get(fit) != null);
  const cr = carried(fit, st.kit.belt?.mags?.[slot] ?? 0, k1, s);
  const bt = rules?.guns[gun.id]?.ports?.barrel ? barrelTable(db, kg, mode, target, st.zone, st.range, s) : [];
  const hasLaser = rules ? rules.att[attIdOn(rules, kg, "underbarrel")]?.family === "Laser" : false;
  const c5 = coneAfter(fit, atts, gr?.modes?.[fit.mode.name]?.first, 5);
  return (
    <Card id="s-guns" title="Weapons" description={`Bare weapon against the weapon as fitted, at ${st.range} m, against ${TARGET_LABEL[st.target].toLowerCase()} (${ZONE_LABEL[st.zone].toLowerCase()}).`}>
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <SegmentedControl aria-label="Weapon under test" size="xs" value={slot} onValueChange={(v) => set({ test: v, mode: 0 })}
          options={carriedGuns.map((g) => ({ value: g, label: `${SLOT_LABEL[g]}: ${db.guns.get(st.kit.guns![g]!.id)!.name}` }))} />
        {gun.modes.length > 1 && <SegmentedControl aria-label="Fire mode" size="xs" value={String(mode)} onValueChange={(v) => set({ mode: +v })} options={gun.modes.map((m, i) => ({ value: String(i), label: m.name || m.kind }))} />}
        {hasLaser && <div className="w-40"><Switch label="Laser on" checked={s.laser} onCheckedChange={(v) => set({ settings: { ...s, laser: v } })} /></div>}
      </div>
      {!fit.usable && <Alert tone="info" title="No damage figures">This mode ({fit.kind}) has no damage per shot or fire rate in the data: only mass and handling rows apply.</Alert>}
      <TableFrame maxHeight="none">
        <Table>
          <TableCaption>Weapon sheet: bare, fitted, difference</TableCaption>
          <THead><TR><TH className={L}>{gun.name} · {fit.mode.name || fit.kind}</TH><TH>Bare</TH><TH>Fitted</TH><TH>Difference</TH></TR></THead>
          <TBody>
            {rows.map(({ row, kills }, i) => kills ? (
              <TR key={i}>
                <TD className={L}>{row.label}</TD>
                {kills.map((k, j) => <TD key={j}>{k?.shots ? <>{k.shots} <span className={D_}>in {secs(k.seconds)}</span></> : k?.seconds ? secs(k.seconds) : "—"}</TD>)}
                <TD>{delta(kills[0]?.seconds ?? null, kills[1]?.seconds ?? null, true, 2)}</TD>
              </TR>
            ) : (
              <TR key={i}>
                <TD className={L}>{row.label}</TD>
                <TD>{row.get(stock) == null ? "—" : `${n(row.get(stock), row.d)}${row.unit}`}</TD>
                <TD>{row.get(fit) == null ? "—" : `${n(row.get(fit), row.d)}${row.unit}`}</TD>
                <TD>{delta(row.get(stock), row.get(fit), row.less, row.d ?? 0)}</TD>
              </TR>
            ))}
          </TBody>
        </Table>
      </TableFrame>
      <Note>
        Fitted: {atts.length ? atts.map((a) => a.name).join(", ") : "no attachment"}. Bare is the weapon with every port empty, which is what the game data lists.
        {c5 != null && <> Spread after 5 shots held down: <b>{n(c5, 2)}</b> (capped at the maximum; unit and half or full angle are not stated).</>}
        {cr && <> Carried: <b>{n(cr.rounds)}</b> rounds, <b>{n(cr.damage)}</b> damage{cr.kills != null && <>, <b>{cr.kills}</b> kills on this target</>} ({s.loaded ? "spare magazines and the loaded one" : "spare magazines only"}).</>}
        {k1?.mags != null && k1.mags > 1 && <> <b>A kill takes {k1.mags} magazines</b>: reload time is not in the data, so the seconds leave it out.</>}
      </Note>
      {bt.length > 1 && (
        <div className="mt-4">
          <p className="m-0 mb-1 text-xs font-semibold text-fg/85">Every barrel that fits, by time to kill<Model /></p>
          <TableFrame maxHeight="22rem">
            <Table>
              <TableCaption>Barrels that fit this weapon, ranked by seconds to kill</TableCaption>
              <THead><TR><TH className={L}>Barrel</TH><TH>Shots</TH><TH>Seconds</TH><TH>DPS</TH><TH>Sound</TH><TH>Spread min</TH><TH>Recoil hip</TH><TH>Recoil aimed</TH></TR></THead>
              <TBody>
                {bt.map((b) => (
                  <TR key={b.id || "none"} className={b.fitted ? "bg-info/10" : undefined}>
                    <TD className={L}>{b.name}{b.fitted && <Tag tone="info" className="ml-1.5 px-1">fitted</Tag>}</TD>
                    <TD>{b.kill?.shots ?? "—"}</TD><TD>{secs(b.kill?.seconds ?? null)}</TD><TD>{n(b.sheet.dps, 1)}</TD><TD>{n(b.sheet.sound)}</TD>
                    <TD>{n(b.sheet.coneMin, 3)}</TD><TD className={D_}>{pct(b.sheet.recoilHip)}</TD><TD className={D_}>{pct(b.sheet.recoilAim)}</TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          </TableFrame>
          <Note>One row per barrel the port accepts (size and tag), other ports as fitted. Recoil columns are record multipliers (100% = unchanged); no recoil is computed.</Note>
        </div>
      )}
    </Card>
  );
}

// ── Time to kill ────────────────────────────────────────────────────────────────────────────────────────────
export function TimeToKill({ db, st, set }: { db: Db; st: KitState; set: (p: Partial<KitState>) => void }) {
  const s = st.settings, rules = db.rules;
  const carriedGuns = GUN_SLOTS.filter((g) => st.kit.guns?.[g] && db.guns.get(st.kit.guns[g]!.id));
  const slot = carriedGuns.includes(st.test) ? st.test : carriedGuns[0];
  const kg = slot ? st.kit.guns![slot]! : undefined, gun = kg ? db.guns.get(kg.id) : undefined;
  const controls = (
    <div className="grid max-w-xl gap-1">
      <SliderRow label="Range" value={st.range} min={0} max={300} step={5} fmt={(v) => `${v} m`} onChange={(v) => set({ range: v })} />
      <SliderRow label="Shots that hit" help="Model choice: no spread or aim model. Every shot hits the chosen zone; this share scales the damage per shot." value={Math.round(s.hitShare * 100)} min={10} max={100} step={5} fmt={(v) => `${v}%`} onChange={(v) => set({ settings: { ...s, hitShare: v / 100 } })} base={100} onReset={() => set({ settings: { ...s, hitShare: 1 } })} />
    </div>
  );
  if (!rules) return <Card id="s-ttk" title="Time to kill"><NeedRules what="Time to kill" /></Card>;
  if (!kg || !gun) return <Card id="s-ttk" title="Time to kill">{controls}<EmptyState title="No weapon picked">Pick a weapon in the kit card: it is tested against this kit and against light, medium and heavy reference sets.</EmptyState></Card>;
  const mode = Math.min(st.mode, gun.modes.length - 1);
  const sh = sheet(gun, mode, attsOn(rules, kg, s), rules.guns[gun.id], rules, st.range, s);
  const targets: TargetId[] = ["none", "LightArmor", "MediumArmor", "HeavyArmor", "kit"];
  const cell = (k: Kill | null) => !k || (!k.shots && !k.seconds) ? <span className={D_}>—</span> : <>{k.shots ? <>{k.shots} <span className={D_}>·</span> </> : null}{secs(k.seconds)}{k.mags != null && k.mags > 1 && <span className="text-warning-ink" title={`needs ${k.mags} magazines; reload time not counted`}> ⟳{k.mags}</span>}</>;
  return (
    <Card id="s-ttk" title="Time to kill" description={`${gun.name}, ${sh.mode.name || sh.kind}, as fitted: shots · seconds to ${s.kill === "downed" ? `down a player (${rules.health.pool} health)` : `kill a player (${rules.health.pool + rules.health.downed})`}.`}>
      {controls}
      {!sh.usable ? <Alert tone="info" title="No damage figures" className="mt-3">This weapon mode has no damage per shot or fire rate in the data.</Alert> : (
        <TableFrame maxHeight="none" className="mt-3">
          <Table>
            <TableCaption>Shots and seconds to kill by target and zone</TableCaption>
            <THead><TR><TH className={L}>Target<Model title="Reference targets are an undersuit plus one armour class on every zone: a reference, not a real set" /></TH>{ZONES.map((z) => <TH key={z}>{ZONE_LABEL[z]}</TH>)}</TR></THead>
            <TBody>
              {targets.map((id) => {
                const t = targetOf(db, st.kit, id);
                return (
                  <TR key={id} className={id === st.target ? "bg-info/10" : undefined}>
                    <TD className={L}><button type="button" className="cursor-pointer hover:text-accent-300 hover:underline" title="Use as the target of the weapon sheet and barrel table" onClick={() => set({ target: id })}>{TARGET_LABEL[id]}</button></TD>
                    {ZONES.map((z) => <TD key={z} className={id === st.target && z === st.zone ? "font-semibold text-accent-300" : undefined}><button type="button" className="cursor-pointer hover:underline" title="Use this target and zone for the weapon sheet" onClick={() => set({ target: id, zone: z })}>{cell(kill(gun, sh, t, z, db, st.range, s))}</button></TD>)}
                  </TR>
                );
              })}
            </TBody>
          </Table>
        </TableFrame>
      )}
      <Note>
        Seconds run from the first shot: (shots − 1) × 60 ÷ rate; burst modes use the sustained rate, charged modes add the charge time per shot and deal the charged damage, beams divide health by damage per second.
        ⟳ marks a kill that needs more than one magazine (reload time is not in the data). Click a cell to make it the target of the weapon sheet. Stun and distortion damage are left out.
      </Note>
    </Card>
  );
}

// ── How it is counted: the model settings ───────────────────────────────────────────────────────────────────
export function HowCounted({ s, set }: { s: Settings; set: (s: Settings) => void }) {
  const seg = <K extends keyof Settings>(key: K, label: string, opts: [Settings[K], string][]) => (
    <SegmentedControl aria-label={label} size="xs" value={String(s[key])} onValueChange={(v) => set({ ...s, [key]: opts.find((o) => String(o[0]) === v)![0] })} options={opts.map(([v, l]) => ({ value: String(v), label: l }))} />
  );
  const items: DefItem[] = [
    { term: "Game data", tag: "data", children: <>Armour resistance profiles, piece and weapon mass, temperature, radiation, storage, ammo damage, fire rates, falloff, spread, health pools, zone multipliers, speed steps, stamina costs and every attachment multiplier are read from the game files. Figures without a <Tag tone="warning" dashed className="px-1">model</Tag> mark are those values or plain sums of them.</> },
    { term: "Layers on one zone (M2)", tag: "hypothesis", children: <>{seg("layers", "Layers", [["multiply", "multiply"], ["outer", "strongest piece only"]])}<br />An undersuit under armour: both multipliers apply (0.95 × 0.6), or only the stronger piece. The records do not say.</> },
    { term: "Bare zones (M3)", tag: "hypothesis", children: <>{seg("naked", "Naked multiplier", [[true, "naked multiplier"], [false, "normal multiplier"]])}<br />A zone no piece covers takes <code>nakedDamageMultiplier</code> (head ×4). Read from the field name.</> },
    { term: "Damage cap (M4)", tag: "hypothesis", children: <>{seg("cap", "Damage cap", [[true, "caps one hit"], [false, "ignored"]])}<br />Only super-heavy armour has a cap (45 per hit). How it applies is not in the records.</> },
    { term: "Kill (M5)", tag: "hypothesis", children: <>{seg("kill", "Kill", [["downed", "downed (100)"], ["dead", "dead (170)"]])}<br />Health pool empty = downed; plus the downed damage = dead. Damage to an empty body part is assumed to keep passing to the pool.</> },
    { term: "Range falloff (M7, M29)", tag: "hypothesis", children: <>{seg("falloff", "Falloff", [[true, "on"], [false, "off"]])} {seg("falloffScale", "Falloff scaling", [[false, "floor fixed"], [true, "floor scales with barrel"]])}<br />Damage falls by <code>perMeter</code> past <code>minDistance</code>, never under <code>floor</code>. Whether a barrel's damage multiplier also moves the floor is not stated.</> },
    { term: "Speed factor (M11)", tag: "hypothesis", children: <>{seg("speed", "Speed factor", [["step", "steps"], ["linear", "linear between steps"]])}<br />The record lists weight thresholds; steps or a sampled line is not stated.</> },
    { term: "What weighs (M12)", tag: "hypothesis", children: <>{seg("weight", "Inventory weight", [["all", "worn and carried"], ["carried", "carried only"]])}<br />Whether worn armour counts as inventory weight needs an in-game test: the largest unknown of this page.</> },
    { term: "Spread angle (M31)", tag: "hypothesis", children: <>{seg("spreadHalf", "Spread angle", [[true, "half angle"], [false, "full cone"]])}<br />Group size = 2 × range × tan(spread). Degrees are assumed; half or full angle is not stated. Spread does not feed time to kill.</> },
    { term: "Zoom with an optic (M33)", tag: "hypothesis", children: <>{seg("zoomMul", "Zoom", [[true, "weapon × optic"], [false, "optic replaces"]])}</> },
    { term: "Carried ammunition (M38)", tag: "hypothesis", children: <>{seg("loaded", "Loaded magazine", [[true, "with the loaded magazine"], [false, "spares only"]])}</> },
    { term: "Attachments (M26 to M28)", tag: "hypothesis", children: <>An attachment fits a port when its kind matches, its size is inside the port's range and it carries every tag the port requires. A port left alone holds the weapon's default attachment. Multipliers of several attachments multiply; pellets add, never under 1.</> },
    { term: "Not on this page", children: <>Crafted quality, recoil and hit chance, reload time, melee, grenades as damage, healing, gravity and NPC targets. The spec lists why: docs/plans/specs/fps-kit-lab.md.</> },
  ];
  return <Card id="s-gloss" title="How it is counted" description="What is game data, what is a model choice, and the switches for each choice."><DefList items={items} /></Card>;
}
