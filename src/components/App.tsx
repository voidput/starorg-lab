// Component tier list page (components.html): one kind of part and one size at a time, in tiers S to D by any of its
// stats, as found and at each step of crafted quality. Rows, tiers and the link state: ./model.ts.
import { ChevronRight, Link2, RotateCcw } from "lucide-react";
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { LoadoutData } from "../build/schema.ts";
import { isBlueprintsData } from "../contracts/data.ts";
import { Q_STEPS, TIERS, type Tier } from "../kit/tiers.ts";
import { useChannels } from "../shared/channels.ts";
import { useShops } from "../shared/shops.ts";
import type { TtkGun as Gun } from "../ttkmodel.ts";
import { Alert } from "../ui/Alert.tsx";
import { ActionButton, AppBar, type AppBarProps } from "../ui/AppBar.tsx";
import { Button } from "../ui/Button.tsx";
import { Card, Note } from "../ui/Card.tsx";
import { Checkbox } from "../ui/Checkbox.tsx";
import { EmptyState } from "../ui/EmptyState.tsx";
import { Filter, FilterBar } from "../ui/FilterBar.tsx";
import { PageShell } from "../ui/PageShell.tsx";
import { SegmentedControl } from "../ui/SegmentedControl.tsx";
import { ShopList } from "../ui/ShopList.tsx";
import { Select } from "../ui/Select.tsx";
import { Table, TableCaption, TableFrame, TBody, TD, TH, THead, TR, TABLE_CLS } from "../ui/Table.tsx";
import { TooltipProvider } from "../ui/Tooltip.tsx";
import { cn } from "../ui/tokens.ts";
import {
  bestOf, CAT_NAME, CATS, DEFAULT, METRICS, metricOf, nearSize, parseState, RANKS, recipesOf, rowsOf, show, sizesOf, toQuery,
  type Cat, type Db, type Row, type State,
} from "./model.ts";

/** the best craft beside the stock value, then the rest of the range */
const COLS = [Q_STEPS.length - 1, ...Q_STEPS.keys()].slice(0, Q_STEPS.length);
const TONE: Record<Tier, string> = { S: "text-nominal-ink", A: "text-accent-300", B: "text-info", C: "text-warning-ink", D: "text-muted" };
const atText = (r: string) => (r === "found" ? "as found" : r === "1000" ? "at max craft" : `at quality ${r}`);
type Loaded = Db & { channel: string; build: string; crafting: boolean };

const getJson = async (file: string, signal: AbortSignal): Promise<unknown> => {
  const r = await fetch(`${import.meta.env.BASE_URL}${file}`, { signal });
  if (!r.ok) throw new Error(`${file}: HTTP ${r.status}`);
  return r.json();
};

function subline(r: Row, cat: Cat): string {
  const types = Object.entries(r.gun?.dmg ?? {}).filter(([, v]) => v).map(([t]) => t).join(" + ");
  return [cat === "gun" ? types : "", r.item.mfr ?? "", r.recipe ? "" : "not craftable", !r.recipe && !r.offers.length && !r.item.pool.loot ? "only fitted to ships" : ""].filter(Boolean).join(" · ");
}

export function App() {
  const lo = useChannels("loadout"), tk = useChannels("ttk"), bp = useChannels("blueprints");
  const ready = lo.ready && tk.ready && bp.ready;
  const [st, setSt] = useState<State>(() => parseState(location.search));
  const set = useCallback((p: Partial<State>) => setSt((s) => ({ ...s, ...p })), []);
  const [data, setData] = useState<Loaded | null>(null);
  const [err, setErr] = useState("");
  const [copied, setCopied] = useState(false);
  const shops = useShops();
  /** the part whose shops are open */
  const [open, setOpen] = useState("");
  const cache = useRef(new Map<string, Loaded>());

  // a channel that is not baked: LIVE
  const chan = ready ? lo.list.find((c) => c.id === st.channel) : undefined;
  useEffect(() => { if (ready && !chan) set({ channel: lo.list.find((c) => c.id === "live")?.id ?? lo.list[0]?.id ?? "live" }); }, [ready, !!chan]);

  const id = chan?.id ?? "", file = chan?.file ?? "";
  const gunFile = tk.list.find((c) => c.id === id)?.file ?? "", bpFile = bp.list.find((c) => c.id === id)?.file ?? "";
  useEffect(() => {
    if (!file) return;
    setErr("");
    const have = cache.current.get(id);
    if (have) { setData(have); return; }
    const ctl = new AbortController();
    // the parts are the page; guns and recipes are additions, so the rest stands without them
    const extra = (f: string) => (f ? getJson(f, ctl.signal).catch(() => null) : Promise.resolve(null));
    Promise.all([getJson(file, ctl.signal), extra(gunFile), extra(bpFile)])
      .then(([l, t, b]) => {
        if (ctl.signal.aborted) return;
        const loadout = l as LoadoutData | null, guns = (t as { guns?: Gun[] } | null)?.guns;
        if (!loadout?.items) throw new Error(`${file}: not loadout data`);
        const d: Loaded = {
          channel: id, build: loadout.build, loadout, guns: new Map((Array.isArray(guns) ? guns : []).map((g) => [g.id, g])),
          recipes: recipesOf(isBlueprintsData(b) ? b : null), crafting: isBlueprintsData(b),
        };
        if (d.crafting && d.guns.size) cache.current.set(id, d);
        setData(d);
      })
      .catch((e: Error) => { if (!ctl.signal.aborted) setErr(String(e.message ?? e)); });
    return () => ctl.abort();
  }, [id, file, gunFile, bpFile]);

  const qs = toQuery(st);
  useEffect(() => { history.replaceState(null, "", `${location.pathname}${qs ? `?${qs}` : ""}${location.hash}`); }, [qs]);

  const sizes = useMemo(() => (data ? sizesOf(data, st.cat) : []), [data, st.cat]);
  const size = nearSize(sizes, st.size);
  const m = metricOf(st.cat, st.by), rank = data?.crafting ? st.rank : "found", q = rank === "found" ? null : Number(rank);
  const { rows, unranked } = useMemo(() => (data ? rowsOf({ ...data, shops }, { cat: st.cat, size, metric: m.id, q, craftable: st.craftable, sold: st.sold && !!shops }) : { rows: [], unranked: 0 }),
    [data, shops, st.cat, size, m.id, q, st.craftable, st.sold]);
  const best = useMemo(() => bestOf(st.cat, rows), [st.cat, rows]);
  const crafts = !!m.prop && !!data?.crafting, others = METRICS[st.cat].filter((x) => x.id !== m.id && (shops || x.id !== "price"));
  const flat = rows.length > 1 && new Set(rows.map((r) => r.rank)).size === 1;
  // heads stay opaque: rows scroll under them
  const head = (r: string) => (on(r) ? "text-fg" : "");
  const on = (r: string) => (crafts && rank === r ? "bg-elevated/50 font-semibold text-fg" : "");
  const span = 2 + (crafts ? COLS.length : 0) + others.length;

  const copyLink = () => {
    navigator.clipboard?.writeText(location.href).then(() => { setCopied(true); window.setTimeout(() => setCopied(false), 1600); }).catch(() => window.prompt("Copy this link", location.href));
  };
  const version: AppBarProps["version"] = {
    value: chan?.id ?? st.channel, onChange: (c) => set({ channel: c }), hint: "Game data for the whole list.",
    options: [...lo.known, ...lo.list.filter((c) => !lo.known.some((x) => x.id === c.id))].map((c) => {
      const have = lo.list.find((x) => x.id === c.id);
      return { id: c.id, label: have?.label ?? c.label, disabled: !have, title: have ? `${have.label} game data ${have.build ?? ""}` : `${c.label}: not baked yet` };
    }),
    note: <span title="game data build">{data?.build ?? chan?.build ?? ""}{data && chan && data.channel !== chan.id && !err ? ` · loading ${chan.label}…` : ""}</span>,
  };
  const group = (t: Tier, list: Row[]) => {
    const a = show(list[0].rank, m), b = show(list[list.length - 1].rank, m);
    return (
      <TBody key={t}>
        <TR><th scope="rowgroup" colSpan={span} className="border-b border-line bg-elevated/70 px-2 py-1.5 text-left font-sans">
          <span className="sticky left-2 inline-flex items-baseline gap-2">
            {!flat && <b className={cn("font-orbitron text-lg leading-none", TONE[t])}>{t}</b>}
            <span className="text-xs font-normal text-muted">{flat ? `All the same: ${a}` : a === b ? a : `${a} to ${b}`} · {list.length} part{list.length === 1 ? "" : "s"}</span>
          </span>
        </th></TR>
        {list.map((r) => { const shut = open !== r.item.id; return (
          <Fragment key={r.key}><TR>
            <TD className={cn(TABLE_CLS.tdSticky, "font-sans")} title={r.item.name}>
              <button type="button" aria-expanded={!shut} aria-label={`${r.name}: where to get it`} onClick={() => setOpen(shut ? r.item.id : "")} className="flex max-w-full cursor-pointer items-center gap-1 text-left text-fg hover:text-accent-300">
                <ChevronRight aria-hidden className={cn("h-3.5 w-3.5 shrink-0 text-muted transition-transform", !shut && "rotate-90")} /><span className="truncate">{r.name}</span>
              </button>
              <span className="block truncate pl-[1.125rem] text-[11px] text-muted">{subline(r, st.cat)}</span>
            </TD>
            <TD className={on("found")}>{show(r.base, m)}</TD>
            {crafts && COLS.map((i) => <TD key={i} className={cn(on(String(Q_STEPS[i])), r.at[i] == null && "text-muted")}>{show(r.at[i], m)}</TD>)}
            {others.map((x, i) => {
              const v = r.all[x.id], top = v != null && v === best[x.id];
              return <TD key={x.id} className={cn(i === 0 && TABLE_CLS.divider, top ? "font-semibold text-nominal-ink" : "text-muted")} title={top ? `Best ${x.label} of this size` : undefined}>{show(v, x)}</TD>;
            })}
          </TR>
          {!shut && <tr><td colSpan={span} className="border-b border-line bg-elevated/30 p-0 font-sans">
            <div className="sticky left-0 w-[min(100%,calc(100vw-4rem))] max-w-2xl p-3 pl-6">
              {r.offers.length > 0 && shops ? <ShopList key={r.key} offers={r.offers} fetched={shops.fetched} label={`Shops selling ${r.name}`} />
                : <p className="m-0 whitespace-normal text-sm text-muted">{shops ? "No shop is known to sell it." : "Shop prices did not load."}{r.item.pool.loot ? " It can be looted or earned." : ""}</p>}
              {r.recipe && <a className="mt-2 inline-block text-sm text-accent-300 hover:underline" href={`./blueprints.html?${st.channel !== "live" ? `channel=${st.channel}&` : ""}bp=${r.recipe.id}`}>Open its recipe</a>}
            </div>
          </td></tr>}
          </Fragment>
        ); })}
      </TBody>
    );
  };

  return (
    <TooltipProvider>
      <AppBar page="components" title="Component tiers" version={version}
        summary={data ? <span className="text-fg/85">{rows.length} parts{copied && <span className="sr-only"> · link copied</span>}</span> : undefined}
        actions={<>
          <ActionButton icon={<Link2 aria-hidden className="h-3.5 w-3.5" />} label="Copy link" hint="Copy a link to this exact list" onClick={copyLink} confirm={copied ? "Link copied" : undefined} />
          <ActionButton icon={<RotateCcw aria-hidden className="h-3.5 w-3.5" />} label="Reset" hint="Back to size 1 power plants (keeps LIVE / PTU)" onClick={() => setSt({ ...DEFAULT, channel: st.channel })} />
        </>} />
      <PageShell banner={err ? <Alert tone="critical" title="Failed to load">{err}</Alert>
        : data && !data.crafting ? <Alert tone="warning" title="Recipes did not load">Crafted values are missing; parts are ranked as found. Reload the page to try again.</Alert> : undefined}>
        {!data ? !err && <Card><p className="m-0 text-sm text-muted">Loading game data…</p></Card> : (
          <Card id="s-components" title={`${CAT_NAME[st.cat]}, size ${size}`} description="Each part on its own, before it goes in a ship: as found, and crafted at each step of material quality up to the best, 1000.">
            <div className="mb-3 flex flex-col gap-2">
              <div className="overflow-x-auto">
                <SegmentedControl<Cat> aria-label="Kind of part" value={st.cat} onValueChange={(cat) => set({ cat, by: metricOf(cat, st.by).id })} options={CATS.map((c) => ({ value: c, label: CAT_NAME[c] }))} />
              </div>
              <FilterBar>
                <Filter label="Size">
                  <span role="group" aria-label="Part size" className="inline-flex flex-wrap gap-1">
                    {sizes.map((z) => <Button key={z} size="xs" active={z === size} aria-pressed={z === size} aria-label={`Size ${z}`} onClick={() => set({ size: z })}>{z}</Button>)}
                  </span>
                </Filter>
                <Filter label="Rank by">
                  <Select aria-label="Rank by" className="w-52" value={m.id} onValueChange={(by) => set({ by })} options={METRICS[st.cat].filter((x) => shops || x.id !== "price").map((x) => ({ value: x.id, label: x.low ? `${x.label} (low first)` : x.label }))} />
                </Filter>
                {data.crafting && <Filter label="Quality">
                  <Select aria-label="Quality to rank at" className="w-36" value={rank} onValueChange={(r) => set({ rank: r })} options={RANKS.map((r) => ({ value: r, label: r === "found" ? "As found" : r === "1000" ? "Max craft" : `Quality ${r}` }))} />
                </Filter>}
                {shops && <Checkbox label="Sold in shops" checked={st.sold} onCheckedChange={(sold) => set({ sold })} />}
                {data.crafting && <Checkbox label="Craftable only" checked={st.craftable} onCheckedChange={(craftable) => set({ craftable })} />}
              </FilterBar>
            </div>
            {rows.length === 0 ? (
              <EmptyState title={st.cat === "gun" && !data.guns.size ? "Gun data did not load. Reload the page to try again." : "No part of this size has a value to rank"}
                action={st.craftable || st.sold ? <Button size="xs" onClick={() => set({ craftable: false, sold: false })}>Clear filters</Button> : undefined} />
            ) : (
              <TableFrame>
                <Table>
                  <TableCaption>{CAT_NAME[st.cat]} of size {size} in tiers by {m.label}, {atText(rank)}</TableCaption>
                  <THead><TR>
                    <TH className={TABLE_CLS.thSticky}>Part</TH>
                    <TH className={head("found")}>{crafts ? "As found" : m.short}</TH>
                    {crafts && COLS.map((i) => <TH key={i} className={head(String(Q_STEPS[i]))}>{Q_STEPS[i] === 1000 ? "Max craft" : `Q ${Q_STEPS[i]}`}</TH>)}
                    {others.map((x, i) => (
                      <TH key={x.id} className={cn(i === 0 && TABLE_CLS.divider)}>
                        <button type="button" className="cursor-pointer rounded-sm hover:text-fg hover:underline" title={`Rank by ${x.label}`} aria-label={`Rank by ${x.label}`} onClick={() => set({ by: x.id })}>{x.short}</button>
                      </TH>
                    ))}
                  </TR></THead>
                  {TIERS.map((t) => { const list = rows.filter((r) => r.tier === t); return list.length > 0 && group(t, list); })}
                </Table>
              </TableFrame>
            )}
            <Note>
              Tiers split the different values of this size, best first, in five equal parts: our choice, not the game's. They rank one stat, not the whole part; equal parts are listed by lowest EM.
              The columns after the line are the other stats {atText(rank)}, the best of the size in green; pick a heading to rank by it. Open a part to see who sells it.{" "}
              {data.crafting && <>A part that cannot be crafted keeps its values as found. Quality 0 to 1000 is the recipe's whole range. Where two materials change one stat we combine both; the game files do not say how. </>}
              {shops && <>Prices are what players reported to UEX for LIVE, as of {shops.fetched}, not game data. A bought part has the values as found. </>}
              {data.crafting && !m.prop && m.id !== "price" && <>Crafting does not change {m.label}. </>}
              {st.cat === "rad" && <>Crafting a radar also changes its aim assist distances, which are not in this list. </>}
              {st.cat === "gun" && <>Damage adds up every damage type, distortion too. Guns only: no mining, salvage or tractor heads. </>}
              {unranked > 0 && <>{unranked} part{unranked === 1 ? " has" : "s have"} no {m.id === "price" ? "known shop" : `${m.label} in the game files`} and {unranked === 1 ? "is" : "are"} left out. </>}
            </Note>
          </Card>
        )}
      </PageShell>
    </TooltipProvider>
  );
}
