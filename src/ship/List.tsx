// ship.html without a ship: every ship of the build, to search and open.
import { Search } from "lucide-react";
import { useDeferredValue, useMemo, useState } from "react";
import { Button } from "../ui/Button.tsx";
import { Card } from "../ui/Card.tsx";
import { Checkbox } from "../ui/Checkbox.tsx";
import { Combobox } from "../ui/Combobox.tsx";
import { EmptyState } from "../ui/EmptyState.tsx";
import { Filter, FilterBar } from "../ui/FilterBar.tsx";
import { aUEC, useShops } from "../shared/shops.ts";
import { useMyIds } from "../shared/myShips.ts";
import { SegmentedControl } from "../ui/SegmentedControl.tsx";
import { MyShipsFilter } from "../ui/MyShips.tsx";
import { TextInput } from "../ui/TextInput.tsx";
import { SheetThumb, Thumb } from "./Art.tsx";
import { hullOf, sheetOrder, type HullFile } from "./art.ts";
import { figure, ShipLink } from "./bits.tsx";
import { findShips, metric, valueOf, type Find, type ShipRow } from "./model.ts";

const SHOWN = ["crewed", "shield", "scm", "cargo"].map(metric);
const SHORT: Record<string, string> = { crewed: "DPS", shield: "Shield", scm: "SCM", cargo: "Cargo" };
const PAGE = 48;
const NONE: Find = { q: "", maker: "", size: null, special: false };

export function ShipList({ rows, hulls, channel, onOpen }: { rows: ShipRow[]; hulls: HullFile | null; channel: string; onOpen: (id: string) => void }) {
  const [f, setF] = useState<Find>(NONE);
  const set = (p: Partial<Find>) => setF((x) => ({ ...x, ...p }));
  const late = useDeferredValue(f);
  const ids = useMyIds(rows), [own, setOwn] = useState(false), mine = own && ids.size > 0;
  const shops = useShops(), [sold, setSold] = useState(false), [byPrice, setByPrice] = useState<"" | "up" | "down">("");
  const list = useMemo(() => {
    const all = findShips(rows, mine ? { ...late, special: true } : late);
    const price = (r: ShipRow) => shops?.ships[r.id]?.buy?.[0]?.[1];
    const out = all.filter((r) => (!mine || ids.has(r.id)) && (!sold || price(r) !== undefined));
    if (!byPrice || !shops) return out;
    // ships no shop sells stay at the end either way
    return out.sort((a, b) => { const x = price(a), y = price(b); return x === undefined || y === undefined ? Number(x === undefined) - Number(y === undefined) : byPrice === "up" ? x - y : y - x; });
  }, [rows, late, mine, ids, shops, sold, byPrice]);
  // own ships come out of one sheet: a picture each would tell the server which ones they are
  const order = useMemo(() => sheetOrder(hulls), [hulls]);
  const makers = useMemo(() => [...new Set(rows.map((r) => r.maker))].sort(), [rows]);
  const sizes = useMemo(() => [...new Set(rows.flatMap((r) => (r.size === null ? [] : [r.size])))].sort((a, b) => a - b), [rows]);
  // a page of cards at a time: the whole list is a long way down on a phone
  const [more, setMore] = useState(false);
  const shown = more ? list : list.slice(0, PAGE);
  const filtered = f.q.trim() !== "" || f.maker !== "" || f.size !== null || mine || sold;
  return (
    <Card id="s-ships" title="Ships" description="Pick a ship for its guns, defences, speed, cargo and upkeep, and how each figure places among ships of its size.">
      <FilterBar summary={<span aria-live="polite">{list.length} ships{filtered && <Button size="xs" variant="ghost" className="ml-2" onClick={() => { setF({ ...NONE, special: f.special }); setOwn(false); setSold(false); }}>Clear filters</Button>}</span>}>
        <Filter label="Search" htmlFor="sh-q">
          <TextInput id="sh-q" size="sm" type="search" icon={<Search />} placeholder="name or role" value={f.q} onChange={(e) => set({ q: e.target.value })} className="w-52" />
        </Filter>
        <Filter label="Maker">
          <Combobox aria-label="Maker" size="sm" className="w-48" value={f.maker} onValueChange={(v) => set({ maker: v })}
            options={[{ value: "", label: "every maker" }, ...makers.map((m) => ({ value: m, label: m }))]} />
        </Filter>
        <Filter label="Size">
          <span role="group" aria-label="Ship size" className="inline-flex flex-wrap gap-1">
            {sizes.map((z) => <Button key={z} size="xs" active={f.size === z} onClick={() => set({ size: f.size === z ? null : z })} aria-label={`Size ${z}`}>{z}</Button>)}
          </span>
        </Filter>
        {shops && <Filter label="Order">
          <SegmentedControl aria-label="Order" size="xs" value={byPrice} onValueChange={setByPrice} options={[{ value: "", label: "name" }, { value: "up", label: "cheapest" }, { value: "down", label: "dearest" }]} />
        </Filter>}
        <MyShipsFilter checked={own} onChange={setOwn} />
        {shops && <Checkbox label="sold in game" help="Ships a shop sells for aUEC, by the reports players sent to UEX" checked={sold} onCheckedChange={setSold} />}
        <Checkbox label="special editions" help="Reward and event versions of a ship. A search finds them either way." checked={f.special} onCheckedChange={(v) => set({ special: v })} />
      </FilterBar>
      {list.length === 0 && <EmptyState title="No ship matches" action={<Button size="xs" onClick={() => { setF(NONE); setOwn(false); setSold(false); }}>Clear filters</Button>}>Ground vehicles and ships that are not in the game yet have no page.</EmptyState>}
      <ul className="m-0 mt-3 grid list-none gap-2 p-0 [grid-template-columns:repeat(auto-fill,minmax(min(100%,17rem),1fr))]">
        {shown.map((r) => (
          <li key={r.id} className="min-w-0 [content-visibility:auto] [contain-intrinsic-size:auto_7rem] sm:[contain-intrinsic-size:auto_13rem]">
            <ShipLink r={r} channel={channel} onOpen={onOpen} className="inset-panel group grid h-full grid-cols-[minmax(0,1fr)_6rem] items-center gap-x-3 p-3 sm:block no-underline transition-colors hover:border-accent/60">
              <span className="ship-glow order-last flex h-20 items-center justify-center rounded-md sm:mb-2 sm:h-24">{mine ? <SheetThumb hull={hullOf(hulls, r.id)} order={order} />
                : <Thumb hull={hullOf(hulls, r.id)} className="h-full max-w-full transition-transform duration-300 ease-out group-hover:scale-105" />}</span>
              <span className="block min-w-0">
              <span className="block truncate text-sm font-semibold text-fg group-hover:text-accent-300" title={r.name}>{r.name}</span>
              <span className="block truncate text-xs text-muted">{[r.role, r.size !== null && `size ${r.size}`].filter(Boolean).join(" · ")}</span>
              {shops && (() => { const o = shops.ships[r.id]?.buy?.[0], at = o && shops.shops[o[0]]; return (
                <span className="block truncate text-xs text-muted">{at ? <><b className="font-mono font-semibold tabular-nums text-fg">{aUEC(o[1])}</b> aUEC · {at[1]}</> : "not sold in game"}</span>); })()}
              <span className="mt-2 grid grid-cols-4 gap-1">
                {SHOWN.map((m) => { const v = valueOf(m, r); return (
                  <span key={m.key} className="min-w-0"><span className="block text-[11px] text-muted">{SHORT[m.key]}</span>
                    <span className="block truncate font-mono text-xs tabular-nums text-fg">{v ? figure({ ...m, unit: "" }, v) : "–"}</span></span>); })}
              </span>
              </span>
            </ShipLink>
          </li>
        ))}
      </ul>
      {shown.length < list.length && <div className="mt-3 text-center"><Button onClick={() => setMore(true)}>Show all {list.length} ships</Button></div>}
    </Card>
  );
}
