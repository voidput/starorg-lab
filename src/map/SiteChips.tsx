// Surface sites of the body on screen (Nyx I): the guild hall finder and the category toggles with counts.
import { Landmark, ShieldCheck } from "lucide-react";
import type { Index, Loc } from "./data.ts";
import { DEFAULT_SITE_CATS, SITE_CATS, SITE_FINDS, siteFinds } from "./sites.ts";
import { Button } from "../ui/Button.tsx";
import { Checkbox } from "../ui/Checkbox.tsx";
import { SectionHeading } from "../ui/SectionHeading.tsx";

/** header button: ring every site that has a guild hall */
export function GuildHallButton({ sites, on, onChange }: { sites: Loc[]; on: boolean; onChange(on: boolean): void }) {
  const halls = sites.filter((l) => l.site?.gh).length;
  if (!halls) return null;
  return (
    <Button size="xs" active={on} icon={<Landmark aria-hidden className="h-3.5 w-3.5" />} onClick={() => onChange(!on)} title="Ring every site that has a guild hall">
      Guild halls <span className="font-mono font-normal text-muted tabular-nums">{halls}</span>
    </Button>
  );
}

/** header button: ring every site inside an armistice (green) zone */
export function ArmisticeButton({ sites, on, onChange }: { sites: Loc[]; on: boolean; onChange(on: boolean): void }) {
  const n = sites.filter((l) => l.site?.az).length;
  if (!n) return null;
  return (
    <Button size="xs" active={on} icon={<ShieldCheck aria-hidden className="h-3.5 w-3.5" />} onClick={() => onChange(!on)} title="Ring every site that is an armistice zone: no weapons, melee, takedowns or self-destruct">
      Armistice <span className="font-mono font-normal text-muted tabular-nums">{n}</span>
    </Button>
  );
}

/** rail block: ring the sites that have a kind of tile (creature nest, scrap, turret ...) or are of a kind (cave) */
export function SiteFinders({ ix, sites, on, onChange }: { ix: Index; sites: Loc[]; on: string[]; onChange(next: string[]): void }) {
  const rows = SITE_FINDS.map((f) => ({ f, n: sites.filter((l) => siteFinds(ix, l, f.id)).length })).filter((r) => r.n > 0);
  if (!rows.length) return null;
  const picked = new Set(on);
  return (
    <fieldset className="m-0 min-w-0 border-0 p-0">
      <legend className="mb-1 p-0"><SectionHeading as="h2" className="mb-0">Find sites with</SectionHeading></legend>
      <div className="flex flex-wrap gap-1">
        {rows.map(({ f, n }) => (
          <Button key={f.id} size="xs" active={picked.has(f.id)} title={`Ring the ${n} ${f.hint}`} onClick={() => onChange(picked.has(f.id) ? on.filter((x) => x !== f.id) : [...on, f.id])}>
            {f.label} <span className="font-mono font-normal text-muted tabular-nums">{n}</span>
          </Button>
        ))}
      </div>
    </fieldset>
  );
}

/** rail block: which site categories the globe draws */
export function SiteCats({ body, sites, shown, onShown }: {
  body: string;
  /** every site of the body */
  sites: Loc[];
  shown: string[];
  onShown(next: string[]): void;
}) {
  const n = new Map<string, number>();
  for (const l of sites) n.set(l.site!.c, (n.get(l.site!.c) ?? 0) + 1);
  const have = SITE_CATS.filter((c) => n.has(c.id)), on = new Set(shown);
  if (!have.length) return null;
  return (
    <fieldset className="m-0 min-w-0 border-0 p-0">
      <legend className="mb-1 p-0"><SectionHeading as="h2" className="mb-0">Surface sites · {body}</SectionHeading></legend>
      <div className="flex flex-col">
        {have.map((c) => (
          <Checkbox key={c.id} checked={on.has(c.id)} onCheckedChange={(v) => onShown(v ? [...shown.filter((x) => x !== c.id), c.id] : shown.filter((x) => x !== c.id))}
            label={<span className="inline-flex items-center gap-2"><i aria-hidden className="inline-block h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: `var(${c.color})` }} />{c.label} <span className="font-mono text-xs text-muted tabular-nums">{n.get(c.id)}</span></span>} />
        ))}
      </div>
      <div className="mt-1 flex gap-1.5">
        <Button size="xs" variant="ghost" onClick={() => onShown(have.map((c) => c.id))}>All</Button>
        <Button size="xs" variant="ghost" onClick={() => onShown(DEFAULT_SITE_CATS)}>Default</Button>
      </div>
    </fieldset>
  );
}
