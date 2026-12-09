// Ships table: each ship's stock guns against the target, and Build A against each ship. Click a row = target.
import { Search } from "lucide-react";
import { memo, useMemo } from "react";
import { dmgTotal, gunTtk, onShip, type GunOpts, type GunResult, type Stage, type TtkShip, type Volley } from "../ttkmodel.ts";
import { k, secs } from "../shared/format.ts";
import type { Channel } from "../shared/channels.ts";
import { Card, Note } from "../ui/Card.tsx";
import { Checkbox } from "../ui/Checkbox.tsx";
import { DataTable, type Column } from "../ui/DataTable.tsx";
import { Filter, FilterBar } from "../ui/FilterBar.tsx";
import { Select } from "../ui/Select.tsx";
import { TextInput } from "../ui/TextInput.tsx";
import { num, tc, timeCell } from "./GunsTable.tsx";
import { accText, aiMult, chLabel, gunOpts, shipIn, hullHp, hullOf, sizeOrAll, sizesOf, TAB_MAX, target, volleys, type DataSets, type St } from "./state.ts";

const seatCount = (s: TtkShip) => (s.stations ?? []).filter((x) => x.control === "manned" || x.control === "remote").length;
interface ShipRow { s: TtkShip; vs: Volley[]; dps: number; sus: number; off: GunResult | null; def: GunResult | null; offT: number | null; defT: number | null; race: number | null }

export const ShipsTable = memo(function ShipsTable({ DS, chans, st: ui, tst: st, set, setShip }: {
  DS: DataSets; chans: Channel[]; st: St; tst: St; set: (p: Partial<St>) => void; setShip: (name: string) => void;
}) {
  const d = DS[st.channel], tgt = target(DS, st);
  const zs = useMemo(() => sizesOf(d.ships.map((x) => x.size)), [d]);
  const sSize = sizeOrAll(st.sSize, zs);
  const wantHull = hullHp(DS, st) > 0, goal: keyof Stage = wantHull ? "hull" : "armor";
  const q = st.sName.trim().toLowerCase();
  const a = st.builds[0];
  const simKey = JSON.stringify([st.channel, st.ship, st.hull, st.oneFace, st.absorb, st.regen, st.deflect, st.bleed, st.pool, st.hullBare, st.hullOrder, st.aiTarget, st.regen2, st.gensOff, st.fire, st.acc, st.gunAcc, sSize, q, st.sArmed, a]);
  const rows = useMemo(() => {
    const o: GunOpts = { ...gunOpts(DS, st), maxTime: TAB_MAX };
    const aVs = a ? volleys(DS, a) : [];
    return d.ships
      .filter((s) => (!sSize || String(s.size ?? "") === sSize) && (!q || `${s.name} ${s.role ?? ""}`.toLowerCase().includes(q)) && (!st.sArmed || s.guns.length > 0))
      .map((s): ShipRow => {
        const vs: Volley[] = onShip(s, d.guns, s.guns.map((g) => ({ gun: d.guns.find((x) => x.id === g.id)!, count: g.count })).filter((v) => v.gun && v.count > 0));
        const off = vs.length ? gunTtk(tgt, d.shieldRules, vs, o) : null;
        // Build A against this ship: its own hull HP when you entered one, else stop at armour gone
        // Build A fights in its own game version: this ship as it is there, with that version's AI bonus
        const ad = DS[a?.ch ?? st.channel] ?? d, sa = shipIn(ad, s.name);
        const hp = hullOf(st, ad, s.name);
        const def = aVs.length && sa ? gunTtk(sa, ad.shieldRules, aVs, { ...o, hull: hp, gensOff: st.gensOff[s.name] ?? 0, dmgMult: aiMult(st, a?.ch ?? st.channel) }) : null;
        const offT = off?.time[goal] ?? null, defT = def?.time[hp > 0 ? "hull" : "armor"] ?? null;
        return {
          s, vs, off, def, offT, defT,
          dps: vs.reduce((x, v) => x + (dmgTotal(v.gun.dmg) * v.count * v.gun.rate) / 60, 0),
          sus: vs.reduce((x, v) => x + (v.gun.sustained ?? v.gun.dps ?? 0) * v.count, 0),
          // > 0: this ship finishes first by that many seconds; < 0: Build A does
          race: offT != null && defT != null ? defT - offT : offT != null ? Infinity : defT != null ? -Infinity : null,
        };
      });
  }, [DS, simKey]);
  const builds = new Set(st.builds.map((b) => b.stock));
  const gunsTxt = (r: ShipRow) => r.vs.map((v) => `${v.count}× S${v.gun.size}`).join(" + ");
  const gunList = (r: ShipRow) => r.vs.map((v) => `${v.count}× ${v.gun.name}`).join(", ");
  const aName = a ? `Build A (${a.stock})` : "Build A";
  const D_ = "text-muted", R_ = "text-critical-ink", G_ = "text-nominal-ink", Y_ = "text-warning-ink";
  const cols: Column<ShipRow>[] = [
    { key: "name", header: "Ship", sticky: true, sortValue: (r) => r.s.name, cell: (r) => r.s.name, cellTitle: (r) => r.s.name },
    { key: "size", header: "S", sortValue: (r) => r.s.size ?? null, cell: (r) => r.s.size ?? "?" },
    { key: "role", header: "Role", align: "left", sortValue: (r) => r.s.role ?? null, cell: (r) => r.s.role ?? "", cellClass: () => D_ },
    {
      key: "crew", header: "Crew", help: "People to fire every stock gun: a pilot plus one per manned or remote turret (seats from the item records). Dim = the ship's listed crew size",
      sortValue: (r) => (r.s.stations ? 1 + seatCount(r.s) : null), cellTitle: (r) => `listed crew size ${r.s.crew ?? "?"}`,
      cell: (r) => <>{r.s.stations ? 1 + seatCount(r.s) : "—"}{r.s.crew != null && <span className={D_}> / {r.s.crew}</span>}</>,
    },
    {
      key: "shield", header: "Shield", help: "Total shield pool", divider: true, sortValue: (r) => r.s.shield.hp,
      cell: (r) => <>{k(r.s.shield.hp)}{r.s.shield.faces > 1 && <span className={D_} title={`quadrant shield: ${r.s.shield.faces} faces`}> ÷{r.s.shield.faces}</span>}</>,
    },
    { key: "regen", header: "Regen /s", help: "Shield regen per second, after the damaged delay", sortValue: (r) => r.s.shield.regen, cell: (r) => k(r.s.shield.regen), cellTitle: (r) => `after ${r.s.shield.damagedDelay} s without a hit, ${r.s.shield.downedDelay} s when downed` },
    { key: "armor", header: "Armour", help: "Armour pool health", sortValue: (r) => r.s.armor.hp, cell: (r) => num(r.s.armor.hp) },
    {
      key: "hull", header: "Hull", help: "Health of the hull part whose death destroys the ship (vehicle XML). Yellow = your override", sortValue: (r) => hullOf(st, d, r.s.name) || null,
      cell: (r) => (hullOf(st, d, r.s.name) ? k(hullOf(st, d, r.s.name)) : "—"), cellClass: (r) => (st.hull[r.s.name] != null ? Y_ : undefined), cellTitle: (r) => r.s.hullPart ?? undefined,
    },
    { key: "defl", header: "Deflects", help: "Armour deflection per hit: physical / energy. A hit at or under it does nothing past the shield", sortValue: (r) => r.s.armor.deflection.physical ?? 0, cell: (r) => `${r.s.armor.deflection.physical ?? 0} / ${r.s.armor.deflection.energy ?? 0}`, cellClass: () => D_ },
    { key: "dps", header: "Stock DPS", help: "Raw burst DPS of every stock gun firing", divider: true, sortValue: (r) => (r.vs.length ? r.dps : null), cell: (r) => (r.vs.length ? k(r.dps) : "—"), cellTitle: gunList },
    { key: "sus", header: "Sustained", help: "Sustained DPS of every stock gun (capacitor recharge / overheat / magazine)", sortValue: (r) => (r.vs.length ? r.sus : null), cell: (r) => num(r.vs.length ? r.sus : null), cellClass: () => D_ },
    { key: "guns", header: "Guns", align: "left", sortValue: (r) => (r.vs.length ? r.vs.reduce((x, v) => x + v.count, 0) : null), cell: gunsTxt, cellClass: () => D_, cellTitle: gunList },
    tc({ key: "offS", header: "→ target: shields", help: `Its stock guns: time to drop ${tgt.name}'s shield`, divider: true, sortValue: (r) => r.off?.time.shield ?? null }, (r) => timeCell(r.off?.time.shield ?? null, r.off, true)),
    tc({ key: "off", header: `→ target: ${wantHull ? "kill" : "armour"}`, help: `Its stock guns: time to ${wantHull ? "kill" : "strip shield and armour of"} ${tgt.name}`, sortValue: (r) => r.offT }, (r) => timeCell(r.offT, r.off)),
    tc({ key: "defS", header: "A → it: shields", help: `${aName}: time to drop this ship's shield`, divider: true, sortValue: (r) => r.def?.time.shield ?? null }, (r) => timeCell(r.def?.time.shield ?? null, r.def, true)),
    tc({ key: "def", header: "A → it: armour / kill", help: `${aName}: time to kill this ship (its hull HP from the game data or what you typed; armour gone where it has none)`, sortValue: (r) => r.defT }, (r) => timeCell(r.defT, r.def)),
    tc({ key: "race", header: "Race", help: `Its stock guns vs ${tgt.name} against ${aName} vs it: who finishes first, and by how long`, sortValue: (r) => r.race },
      (r) => r.race == null ? { v: "—", cls: D_ } : !isFinite(r.race) ? (r.race > 0 ? { v: "it wins", cls: R_ } : { v: "A wins", cls: G_ })
        : Math.abs(r.race) < 0.005 ? { v: "even", cls: D_ } : r.race > 0 ? { v: `it, by ${secs(r.race)}`, cls: R_ } : { v: `A, by ${secs(-r.race)}`, cls: G_ }),
  ];
  const sub = `stock guns vs ${tgt.name} · ${aName} vs each · ${chLabel(chans, st.channel)} · ${st.fire}, ${accText(st)} · ${rows.length} ships`;
  // rows and columns come from the deferred state: a keystroke in a filter re-renders the bar, not the table
  const table = useMemo(() => (
    <DataTable
      caption={`Ships against ${tgt.name}`} columns={cols} rows={rows} rowKey={(r) => r.s.id}
      sort={{ key: st.sort.ships.k, dir: st.sort.ships.dir }} onSortChange={(x) => set({ sort: { ...st.sort, ships: { k: x.key, dir: x.dir } } })}
      rowState={(r) => (r.s.name === tgt.name ? "selected" : builds.has(r.s.name) ? "stock" : undefined)}
      onRowClick={(r) => { if (r.s.name !== st.ship) setShip(r.s.name); }}
      rowActionLabel={(r) => `Make ${r.s.name} the target`}
    />
  ), [rows, st]);
  return (
    <Card id="s-ships" title="Ships" description={sub}>
      <FilterBar>
        <Filter label="Size" htmlFor="ttk-ssize">
          <Select id="ttk-ssize" size="sm" className="w-20" value={sizeOrAll(ui.sSize, zs)} onValueChange={(v) => set({ sSize: v })}
            options={[{ value: "", label: "all" }, ...zs.map((z) => ({ value: String(z), label: String(z) }))]} />
        </Filter>
        <Filter label="Name / role" htmlFor="ttk-sname">
          <TextInput id="ttk-sname" size="sm" icon={<Search />} placeholder="filter" value={ui.sName} onChange={(e) => set({ sName: e.target.value })} className="w-40" />
        </Filter>
        <Checkbox label="armed only" help="Only ships with guns in the stock loadout" checked={ui.sArmed} onCheckedChange={(v) => set({ sArmed: v })} />
      </FilterBar>
      {table}
      <Note>Every ship with its stock guns (all of them firing: pilot guns and every turret). <b>→ target</b> = its stock guns against the target on the left. <b>A → it</b> = Build A's guns against that ship. Race = which of the two finishes first. Each side is run to the other's hull HP (game data, or what you typed for that ship); armour gone where a ship has none. Click a column to sort, click a ship to make it the target. Never = not within 5 min of fire.</Note>
    </Card>
  );
});
