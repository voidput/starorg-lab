// Details panel of a surface site: what can be looted there (ship components first, with their chances) and the
// board contracts that can pick it.
import { ChevronRight } from "lucide-react";
import { useMemo } from "react";
import { missionsHref } from "../contracts/data.ts";
import { componentPools, contractsByGiver, fmtChance, lootGroups, SCOPE_LABEL, type SiteLoot } from "./loot.ts";
import { SectionHeading } from "../ui/SectionHeading.tsx";
import { Tag, type TagTone } from "../ui/Tag.tsx";

const RARITY: Record<string, TagTone> = { Common: "neutral", Uncommon: "nominal", Rare: "info", Legendary: "orange" };
const SUMMARY = "flex cursor-pointer items-baseline justify-between gap-2 rounded px-1 py-1 hover:bg-elevated/60 focus-visible:outline-2 focus-visible:outline-accent-400 pointer-coarse:py-2.5";

export function LootSection({ loot, build }: { loot: SiteLoot; build: string }) {
  const pools = useMemo(() => componentPools(loot), [loot]);
  const groups = useMemo(() => lootGroups(loot), [loot]);
  if (!loot.slots.length) return null;
  const total = pools.reduce((a, p) => a + p.slots, 0), where = pools.length && pools.every((p) => p.where === pools[0].where) ? pools[0].where : undefined;
  return (
    <div>
      <SectionHeading as="h3" description={`Spawn slots in the site's files (${build}). Which slots are filled at a given moment is up to the server.`}>Loot</SectionHeading>
      {pools.length > 0 ? (
        <>
          <p className="m-0 mb-1 text-xs text-fg/90"><span className="font-semibold">Ship components: {total} slots</span>{where ? `, all in the ${where}` : ""}. Each slot holds one component from its pool.</p>
          {pools.map((p) => (
            <table key={`${p.size}${p.rarity}`} className="mb-2 w-full border-collapse text-xs">
              <caption className="py-1 text-left"><Tag tone={RARITY[p.rarity] ?? "neutral"}>S{p.size} {p.rarity}</Tag> <span className="text-muted">{p.slots} slots</span></caption>
              <thead>
                <tr className="text-left text-muted">
                  <th scope="col" className="py-0.5 font-normal">Component</th>
                  <th scope="col" className="py-0.5 text-right font-normal" title="chance that one slot of this pool holds it">Per slot</th>
                  <th scope="col" className="py-0.5 pl-2 text-right font-normal" title={`chance that at least one of the ${p.slots} slots holds it, each slot drawn on its own`}>At least one</th>
                </tr>
              </thead>
              <tbody>
                {p.rows.map((r) => (
                  <tr key={r.name} className="border-t border-line-soft">
                    <td className="py-1 pr-2 text-fg/90">{r.name} <span className="text-muted">{r.type}</span></td>
                    <td className="py-1 text-right font-mono tabular-nums">{fmtChance(r.perSlot)}</td>
                    <td className="py-1 pl-2 text-right font-mono tabular-nums">{fmtChance(r.any)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ))}
        </>
      ) : <p className="m-0 mb-1 text-xs text-muted">No ship component slots here.</p>}
      <ul className="m-0 flex list-none flex-col p-0 text-xs">
        {groups.map((g) => (
          <li key={g.label} className="border-t border-line-soft">
            <details className="group">
              <summary className={SUMMARY}>
                <span className="text-fg/90"><ChevronRight aria-hidden className="mr-1 inline h-3 w-3 text-muted transition-transform group-open:rotate-90" />{g.label}</span>
                <span className="shrink-0 font-mono text-muted tabular-nums">{g.n} slot{g.n === 1 ? "" : "s"}</span>
              </summary>
              <div className="px-1 pb-2 text-muted">
                {g.p !== undefined && <p className="m-0 mb-1">Each slot is filled {fmtChance(g.p)} of the time.</p>}
                {g.rarity.length > 0 && <p className="m-0 mb-1">{g.rarity.map(([r, n]) => `${n} ${r.toLowerCase()}`).join(" · ")}</p>}
                <p className="m-0 text-fg/90">{g.has.map((h) => (h.p !== undefined && g.has.length > 1 ? `${h.n} ${fmtChance(h.p)}` : h.n)).join(" · ")}</p>
              </div>
            </details>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function MissionSection({ loot }: { loot: SiteLoot }) {
  const by = useMemo(() => contractsByGiver(loot.contracts), [loot.contracts]);
  if (!by.length) return null;
  const n = by.reduce((a, g) => a + g.rows.length, 0);
  return (
    <div>
      <SectionHeading as="h3" description="Contracts whose location rules (kind, size, purpose, who holds it) fit this site. The board picks one of all the sites that fit, so taking one does not guarantee this place.">Missions that can send you here ({n})</SectionHeading>
      <ul className="m-0 flex list-none flex-col p-0 text-xs">
        {by.map((g) => (
          <li key={g.giver} className="border-t border-line-soft">
            <details className="group">
              <summary className={SUMMARY}>
                <span className="min-w-0 truncate text-fg/90"><ChevronRight aria-hidden className="mr-1 inline h-3 w-3 text-muted transition-transform group-open:rotate-90" />{g.giver}</span>
                <span className="shrink-0 font-mono text-muted tabular-nums">{g.rows.length}</span>
              </summary>
              <ul className="m-0 flex list-none flex-col p-0 pb-1">
                {g.rows.map((r) => (
                  <li key={r.id}>
                    <a href={missionsHref({ m: r.id })} className="flex items-baseline justify-between gap-2 rounded px-1 py-1 text-accent-300 no-underline hover:underline pointer-coarse:py-2.5">
                      <span className="min-w-0 [overflow-wrap:anywhere]">{r.title}{r.n > 1 && <span className="text-muted"> × {r.n}</span>}</span>
                      <span className="shrink-0 text-muted">{r.scopes.map((s) => SCOPE_LABEL[s] ?? s).join(", ")}</span>
                    </a>
                  </li>
                ))}
              </ul>
            </details>
          </li>
        ))}
      </ul>
    </div>
  );
}
