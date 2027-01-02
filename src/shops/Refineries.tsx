// Shops page, "Refineries": every refinery with what it refines best, or one ore's refineries best first. Bonuses are
// player reports to UEX (public/resources-uex.json); the full matrix and the methods are on the Mining page.
import { useEffect, useMemo, useState } from "react";
import {
  bonusText, dayOf, findOre, normalizeRefineryData, oreEntries, oresAt, rankForOre, stationOrder, type RefineryData,
} from "../resources/refining.ts";
import { Alert } from "../ui/Alert.tsx";
import { Button } from "../ui/Button.tsx";
import { Card, Note } from "../ui/Card.tsx";
import { Select } from "../ui/Select.tsx";
import { Table, TableCaption, TableFrame, TBody, TD, TH, THead, TR } from "../ui/Table.tsx";
import { cn } from "../ui/tokens.ts";
import { placeRows, type ShopData, type State } from "./model.ts";

const LINK = "text-accent-300 underline-offset-2 hover:underline";
const short = (n: string) => n.replace(/\s*\((Ore|Raw|R)\)\s*$/i, "").replace(/^Raw\s+/i, "");
const ink = (v: number) => (v > 0 ? "text-nominal-ink" : v < 0 ? "text-critical-ink" : "text-muted");

export function Refineries({ d, st, set, openPlace }: { d: ShopData; st: State; set: (p: Partial<State>) => void; openPlace: (p: string) => void }) {
  const [u, setU] = useState<RefineryData | null>(null);
  const [err, setErr] = useState("");
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    const ctl = new AbortController();
    setErr("");
    fetch(`${import.meta.env.BASE_URL}resources-uex.json`, { signal: ctl.signal })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then((j: unknown) => { const x = normalizeRefineryData(j); if (!x) throw new Error("not refinery data"); setU(x); })
      .catch((e: Error) => { if (e.name !== "AbortError") setErr(String(e.message ?? e)); });
    return () => ctl.abort();
  }, [retry]);
  const ores = useMemo(() => (u ? oreEntries(u, null) : []), [u]);
  const shops = useMemo(() => new Map(placeRows(d).map((p) => [p.place.id, p.shops.length])), [d]);
  if (err) return <Alert tone="critical" title="Failed to load the refineries" action={<Button size="xs" onClick={() => setRetry((x) => x + 1)}>Retry</Button>}>{err}</Alert>;
  if (!u) return <Card><p className="m-0 text-sm text-muted" role="status">Loading refineries…</p></Card>;
  // "Gold" finds "Gold (Ore)"
  const ore = st.ore ? findOre(ores, st.ore) ?? ores.find((o) => short(o.name).toLowerCase() === st.ore.toLowerCase()) : undefined;
  const ranked = ore ? rankForOre(u, ore) : [];
  const rows = ore ? ranked.map((r) => ({ i: r.i, s: r.station, value: r.value, date: r.date })) : stationOrder(u).map((x) => ({ ...x, value: null, date: null }));
  return (
    <Card id="s-ref" title={ore ? `Where to refine ${short(ore.name)}` : "Refineries"}
      action={<a className={cn(LINK, "text-xs")} href={`./resources.html?tab=refining${ore ? `&rv=ore&ore=${encodeURIComponent(ore.key)}` : ""}`}>All bonuses and methods</a>}>
      <div className="mb-3 max-w-xs">
        <Select aria-label="Ore to refine" value={ore?.key ?? ""} onValueChange={(v) => set({ ore: v })} options={[{ value: "", label: "Any ore" }, ...ores.map((o) => ({ value: o.key, label: short(o.name) }))]} />
      </div>
      {st.ore && !ore && <Alert tone="warning" className="mb-3" title="Ore not reported">No refinery bonus is reported for {st.ore}; showing every refinery.</Alert>}
      <TableFrame>
        <Table>
          <TableCaption>{ore ? `Refineries for ${ore.name}, best bonus first` : "Refineries and what each refines best"}</TableCaption>
          <THead><TR>
            <TH className="text-left">Refinery</TH><TH className="text-left">System</TH>
            {ore ? <><TH title="Extra or lost refined yield">Yield</TH><TH className="text-left">Last updated</TH></> : <TH className="text-left">Best for</TH>}
            <TH className="text-left">There too</TH>
          </TR></THead>
          <TBody>
            {rows.map((r) => {
              const k = r.s.at ? shops.get(r.s.at) : undefined;
              return (
                <TR key={r.s.k}>
                  <TD className="text-left font-sans text-[13px] font-medium">{r.s.at ? <a className={LINK} title="Show it on the map" href={`./map.html?channel=live&sys=${encodeURIComponent(r.s.s)}&sel=${encodeURIComponent(r.s.at)}`}>{r.s.n}</a> : r.s.n}</TD>
                  <TD className="text-left font-sans text-muted">{r.s.s}</TD>
                  {ore ? <><TD className={ink(r.value ?? 0)}>{bonusText(r.value ?? 0)}</TD><TD className="text-left text-muted">{r.date ?? "—"}</TD></>
                    : <TD className="whitespace-normal text-left font-sans">{oresAt(ores, r.i).filter((o) => o.value > 0).slice(0, 4).map((o) => (
                      <button key={o.ore.key} type="button" className={cn(LINK, "mr-3 inline-block")} onClick={() => set({ ore: o.ore.key })}>{short(o.ore.name)} <span className="font-mono text-[11px] text-nominal-ink">{bonusText(o.value)}</span></button>
                    ))}</TD>}
                  <TD className="text-left font-sans">{k ? <button type="button" className={LINK} onClick={() => openPlace(r.s.at!)}>{k} {k === 1 ? "shop" : "shops"}</button> : <span className="text-muted">no reported shop</span>}</TD>
                </TR>
              );
            })}
          </TBody>
        </Table>
      </TableFrame>
      <Note>Bonuses are player reports to UEX from {dayOf(u.fetched) ?? "an unknown day"}: the game's servers set them, and the files do not hold them. They add to or take from what your refining method yields.</Note>
    </Card>
  );
}
