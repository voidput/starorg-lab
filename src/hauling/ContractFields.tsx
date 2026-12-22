// One contract as editable fields: its reward and its deliveries (pickup, drop-off, commodity, SCU). Used for a
// contract read off a screenshot before it is added, for one typed in by hand, and in place in the contracts list.
import { MapPinOff, Plus, Trash2 } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "../ui/Button.tsx";
import { NumberField } from "../ui/NumberField.tsx";
import { cn } from "../ui/tokens.ts";
import { FreeCombo, type FreeOption } from "./FreeCombo.tsx";
import { MAX_DELIVERIES, MAX_REWARD, MAX_SCU, newId, type Contract, type Delivery } from "./model.ts";

export interface Names { places: FreeOption[]; commodities: FreeOption[]; /** a place the map knows (it gets a distance) */ known: (name: string) => boolean }

export const blankDelivery = (from?: Partial<Delivery>): Delivery => ({ id: newId("d"), pickup: "", dropoff: "", scu: 1, resource: "", ...from });

const ROW = "grid grid-cols-2 items-center gap-1.5 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,0.9fr)_5.5rem_2rem]";

function Place({ value, onChange, label, names, placeholder }: { value: string; onChange: (v: string) => void; label: string; names: Names; placeholder: string }) {
  const off = !!value && !names.known(value);
  return (
    <span className="col-span-2 flex min-w-0 items-center gap-1 sm:col-span-1">
      <FreeCombo aria-label={label} placeholder={placeholder} options={names.places} value={value} onValueChange={onChange} invalid={!value} className="min-w-0 flex-1" />
      {off && (
        <span title="Not a place on the game map: it still routes, with an unknown distance" className="inline-flex shrink-0 text-warning-ink">
          <MapPinOff aria-hidden className="h-3.5 w-3.5" /><span className="sr-only">not on the map</span>
        </span>
      )}
    </span>
  );
}

export function ContractFields({ c, n, onChange, names, head }: {
  c: Contract; /** its number on the page, for labels */ n: number; onChange: (c: Contract) => void; names: Names;
  /** extra controls on the reward row (Add, Discard, Remove) */ head?: ReactNode;
}) {
  const setD = (id: string, p: Partial<Delivery>) => onChange({ ...c, deliveries: c.deliveries.map((d) => (d.id === id ? { ...d, ...p } : d)) });
  const last = c.deliveries.at(-1);
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <label htmlFor={`rw-${c.id}`} className="text-xs text-muted">Reward</label>
        <NumberField id={`rw-${c.id}`} size="sm" min={0} max={MAX_REWARD} step={1000} value={c.reward || null} placeholder="0"
          onValueChange={(v) => onChange({ ...c, reward: v && v > 0 ? Math.min(MAX_REWARD, Math.round(v)) : 0 })} className="w-32" />
        <span className="text-xs text-muted">aUEC</span>
        {c.source && <span className="min-w-0 max-w-[14rem] truncate text-[11px] text-muted" title={`Read from ${c.source}`}>from {c.source}</span>}
        {head && <span className="ml-auto flex flex-wrap items-center gap-1">{head}</span>}
      </div>
      <div className={cn(ROW, "max-sm:hidden")} aria-hidden>
        {["Pickup", "Drop-off", "Commodity", "SCU", ""].map((h, i) => <span key={i} className="text-[11px] font-medium text-muted">{h}</span>)}
      </div>
      <ul className="m-0 flex list-none flex-col gap-2 p-0 sm:gap-1.5">
        {c.deliveries.map((d, i) => {
          const lab = `contract ${n}, delivery ${i + 1}`;
          return (
            <li key={d.id} className={cn(ROW, "max-sm:border-l-2 max-sm:border-line-soft max-sm:pl-2")}>
              <Place label={`Pickup, ${lab}`} placeholder="Pickup…" value={d.pickup} onChange={(v) => setD(d.id, { pickup: v })} names={names} />
              <Place label={`Drop-off, ${lab}`} placeholder="Drop-off…" value={d.dropoff} onChange={(v) => setD(d.id, { dropoff: v })} names={names} />
              <FreeCombo aria-label={`Commodity, ${lab}`} placeholder="Commodity…" options={names.commodities} value={d.resource} onValueChange={(v) => setD(d.id, { resource: v })} className="min-w-0" />
              <span className="flex min-w-0 items-center gap-1.5 sm:contents">
                <NumberField size="sm" aria-label={`SCU, ${lab}`} min={1} max={MAX_SCU} value={d.scu} className="min-w-0 flex-1 sm:flex-none"
                  onValueChange={(v) => setD(d.id, { scu: Math.min(MAX_SCU, Math.max(1, Math.round(v ?? 1))) })} />
                <Button size="icon" variant="ghost" aria-label={`Remove delivery ${i + 1} of contract ${n}`} disabled={c.deliveries.length < 2}
                  title={c.deliveries.length < 2 ? "A contract keeps at least one delivery: remove the contract instead" : undefined}
                  onClick={() => onChange({ ...c, deliveries: c.deliveries.filter((x) => x.id !== d.id) })}>
                  <Trash2 aria-hidden className="h-3.5 w-3.5" />
                </Button>
              </span>
            </li>
          );
        })}
      </ul>
      {c.deliveries.length < MAX_DELIVERIES && (
        <div>
          <Button size="xs" variant="ghost" icon={<Plus aria-hidden className="h-3.5 w-3.5" />}
            onClick={() => onChange({ ...c, deliveries: [...c.deliveries, blankDelivery({ pickup: last?.pickup ?? "", resource: last?.resource ?? "" })] })}>
            Add a delivery
          </Button>
        </div>
      )}
    </div>
  );
}

/** a delivery the route cannot use as it stands: a name is missing */
export const incomplete = (c: Contract) => c.deliveries.some((d) => !d.pickup.trim() || !d.dropoff.trim());
