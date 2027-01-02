// Shops selling one thing, cheapest first: price, shop, place (linked to the map) and the day of the last report.
import { useState } from "react";
import { aUEC, isOld, placeHref, type Offer } from "../shared/shops.ts";
import { Button } from "./Button.tsx";

const FIRST = 6;
const DAY = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

export function ShopList({ offers, fetched, label, onShop }: { offers: Offer[]; fetched: string; label: string; /** the shop name opens it (Shops page) */ onShop?: (o: Offer) => void }) {
  const [all, setAll] = useState(false);
  const shown = all ? offers : offers.slice(0, FIRST);
  return (
    <div>
      <ul aria-label={label} className="m-0 list-none p-0">
        {shown.map((o, i) => {
          const href = placeHref(o);
          return (
            <li key={`${o.shop}|${o.place}|${i}`} className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-4 border-b border-line-soft py-1.5 text-sm last:border-b-0">
              <span className="min-w-0 whitespace-normal">
                {href ? <a className="text-accent-300 hover:underline" href={href} title={`Show ${o.place} on the map`}>{o.place}</a> : <span className="text-fg">{o.place}</span>}
                <span className="text-muted"> · {o.sys} · {onShop ? <button type="button" className="text-left text-accent-300 hover:underline" title={`What ${o.shop} sells`} onClick={() => onShop(o)}>{o.shop}</button> : o.shop}</span>
              </span>
              <span className="whitespace-nowrap text-right">
                <b className="font-mono font-semibold tabular-nums text-fg">{aUEC(o.price)}</b> <span className="text-xs text-muted">aUEC</span>
                <span className={`block text-[11px] ${isOld(o.day, fetched) ? "text-warning-ink" : "text-muted"}`}>{o.day ? `${isOld(o.day, fetched) ? "old report, " : ""}${DAY.format(new Date(o.day))}` : "no report date"}</span>
              </span>
            </li>
          );
        })}
      </ul>
      {offers.length > FIRST && <Button size="xs" variant="ghost" className="mt-1" onClick={() => setAll(!all)}>{all ? "Show the cheapest only" : `Show all ${offers.length} shops`}</Button>}
    </div>
  );
}
