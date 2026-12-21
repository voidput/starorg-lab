// Blueprints and contracts: for every piece of the kit, the crafting blueprint that makes it (the Blueprints page's
// data, joined on the record name), whether this browser owns it (the same owned list as the Blueprints page), what
// it costs to craft, and the contract that awards it (linked into Missions). Totals for the whole kit underneath.
import { ExternalLink } from "lucide-react";
import { memo } from "react";
import { blueprintsHref, craftTime, missionsHref, type BlueprintIndex } from "../contracts/data.ts";
import { blueprintOf, materialTotals, type KitBlueprint } from "../contracts/kitlink.ts";
import { AwardBadge } from "../blueprints/bits.tsx";
import { amountText, contractTitle } from "../blueprints/model.ts";
import { ARMOR_SLOTS, GUN_SLOTS, SLOT_LABEL, type ArmorSlot, type GunSlot, type KitWeapon, type Worn } from "../kitmodel.ts";
import { Card, Note } from "../ui/Card.tsx";
import { EmptyState } from "../ui/EmptyState.tsx";
import { OwnMark } from "../ui/Progress.tsx";
import { Dash, Table, TableCaption, TD, TH, TR } from "../ui/Table.tsx";
import { Tag } from "../ui/Tag.tsx";

export interface KitBlueprints { ix: BlueprintIndex; byItem: ReadonlyMap<string, number> }
interface Line { slot: ArmorSlot | GunSlot; id: string; name: string; bp: KitBlueprint | null }

const LINK = "text-accent-300 hover:underline";
const L = "whitespace-normal px-2 text-left font-sans";

export function linesOf(bps: KitBlueprints, worn: Worn, guns: Partial<Record<GunSlot, KitWeapon>>): Line[] {
  const out: Line[] = [];
  for (const s of ARMOR_SLOTS) { const p = worn[s]; if (p) out.push({ slot: s, id: p.id, name: p.name, bp: blueprintOf(bps.ix, bps.byItem, p.id) }); }
  for (const s of GUN_SLOTS) { const w = guns[s]; if (w) out.push({ slot: s, id: w.id, name: w.name, bp: blueprintOf(bps.ix, bps.byItem, w.id) }); }
  return out;
}

export const BlueprintsPanel = memo(function BlueprintsPanel({ bps, loading, worn, guns, channel, kitBuild, owned, setOwn }: {
  /** null = this game version has no blueprint data (or it failed to load) */
  bps: KitBlueprints | null; loading: boolean; worn: Worn; guns: Partial<Record<GunSlot, KitWeapon>>; channel: string; kitBuild: string | null;
  owned: ReadonlySet<string>; setOwn: (id: string, on: boolean) => void;
}) {
  const head = { id: "s-bp", title: "Blueprints and contracts", description: "Which crafting blueprint makes each piece of the kit, what it costs to craft, and the contract that awards it." };
  if (!bps) {
    return (
      <Card {...head}>
        {loading ? <p className="m-0 text-sm text-muted">Loading blueprints…</p>
          : <EmptyState title="No blueprint data for this game version">The Blueprints page has no bake for this version, so the kit cannot be matched to blueprints here.</EmptyState>}
      </Card>
    );
  }
  const d = bps.ix.d;
  const lines = linesOf(bps, worn, guns);
  const made = lines.filter((l) => l.bp);
  const have = made.filter((l) => owned.has(l.bp!.row.id));
  const missing = made.filter((l) => !owned.has(l.bp!.row.id));
  const winnable = missing.filter((l) => l.bp!.best);
  const mats = materialTotals(d, made.map((l) => l.bp!.row));
  const time = made.reduce((a, l) => a + (l.bp!.row.ct ?? 0), 0);
  const loose = made.some((l) => l.bp!.row.pick || l.bp!.row.rx);
  const otherBuild = !!kitBuild && d.build !== kitBuild;

  return (
    <Card {...head}
      action={made.length ? <Tag tone={have.length === made.length ? "nominal" : "info"} title="Blueprints of this kit ticked as owned in this browser (the Blueprints page's list)">{have.length} of {made.length} owned</Tag> : undefined}>
      {!lines.length ? (
        <EmptyState title="Empty kit">Pick armour or a weapon: its blueprint, recipe and the contracts that award it show here.</EmptyState>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-line-soft">
          <Table className="w-full">
            <TableCaption>Blueprint, crafting cost and best contract per kit slot</TableCaption>
            <thead><TR>
              <TH className="text-left">Slot</TH><TH className="text-left">Blueprint</TH><TH title="Craft time the blueprint states">Craft</TH>
              <TH className="text-left">Materials</TH><TH className="text-left">How to get it</TH>
            </TR></thead>
            <tbody>
              {lines.map((l) => {
                const b = l.bp;
                if (!b) {
                  return (
                    <TR key={l.slot}>
                      <TD className={`${L} text-muted`}>{SLOT_LABEL[l.slot]}</TD>
                      <TD className={L}>{l.name}<span className="block text-[11px] text-muted">no crafting blueprint in the files</span></TD>
                      <TD><Dash /></TD><TD className={L}><Dash /></TD>
                      <TD className={`${L} text-xs text-muted`}>Not craftable: shops, loot or rewards (not in the published data).</TD>
                    </TR>
                  );
                }
                const r = b.row, own = owned.has(r.id);
                const m = b.best ? d.missions[b.best.mission] : undefined;
                return (
                  <TR key={l.slot}>
                    <TD className={`${L} text-muted`}>{SLOT_LABEL[l.slot]}</TD>
                    <TD className={L}>
                      <span className="flex min-w-0 items-start gap-1.5">
                        <OwnMark state={own ? "owned" : "missing"} onToggle={() => setOwn(r.id, !own)} hint={own ? `Mark the ${r.n} blueprint as not owned` : `Mark the ${r.n} blueprint as owned`} className="mt-0.5" />
                        <a href={blueprintsHref({ bp: r.id, channel })} className={`min-w-0 font-medium text-fg hover:text-accent-300 [overflow-wrap:anywhere]`} title={`Open ${r.n} on the Blueprints page`}>{r.n}</a>
                      </span>
                    </TD>
                    <TD className="px-2 whitespace-nowrap">{r.ct != null ? craftTime(r.ct) : <Dash />}</TD>
                    <TD className={`${L} text-xs`}>
                      {Array.isArray(r.r) && r.r.length ? r.r.map(([, mat, qty], i) => (
                        <span key={i} className="mr-2 inline-block whitespace-nowrap">{d.mats[mat]?.[0] ?? "?"} <span className="font-mono text-muted">{d.mats[mat]?.[1] === 1 ? `x${amountText(qty)}` : `${amountText(qty)} SCU`}</span></span>
                      )) : <span className="text-muted">no recipe in the files</span>}
                    </TD>
                    <TD className={L}>
                      {b.best && m ? (
                        <span className="flex min-w-0 flex-col gap-0.5">
                          <span className="flex flex-wrap items-center gap-1.5">
                            <AwardBadge award={b.best.award} />
                            <a href={missionsHref({ m: m.id, channel })} className={`min-w-0 text-fg hover:text-accent-300 [overflow-wrap:anywhere] ${m.t ? "" : "italic"}`} title="Open this contract on the Missions page">{contractTitle(m, d)}</a>
                          </span>
                          {b.contracts > 1 && <a href={missionsHref({ bp: r.id, channel })} className={`w-fit text-xs ${LINK}`}>all {b.contracts} contracts</a>}
                        </span>
                      ) : <span className="text-xs text-muted">No released contract awards it.</span>}
                    </TD>
                  </TR>
                );
              })}
            </tbody>
          </Table>
        </div>
      )}
      {made.length > 0 && (
        <dl className="m-0 mt-3 grid gap-x-4 gap-y-2 text-xs sm:grid-cols-[auto_minmax(0,1fr)]">
          <dt className="text-muted">To craft the whole kit</dt>
          <dd className="m-0">
            {mats.length ? mats.map((x) => <span key={x.name} className="mr-3 inline-block whitespace-nowrap">{x.name} <span className="font-mono text-fg/90">{x.item ? `x${amountText(x.qty)}` : `${amountText(x.qty)} SCU`}</span></span>) : <span className="text-muted">no recipe in the files</span>}
            {time > 0 && <span className="whitespace-nowrap text-muted">· {craftTime(time)} of craft time</span>}
          </dd>
          <dt className="text-muted">Still to win</dt>
          <dd className="m-0">
            {!missing.length ? <span className="text-nominal-ink">Every blueprint of this kit is owned.</span> : (
              <>
                {missing.map((l) => l.bp!.row.n).join(", ")}
                {winnable.length > 0 && (
                  <a href={missionsHref({ bp: winnable.map((l) => l.bp!.row.id).join(","), channel })} className={`ml-2 inline-flex items-center gap-1 whitespace-nowrap ${LINK}`}>
                    Contracts that award {winnable.length > 1 ? "any of them" : "it"} <ExternalLink aria-hidden className="h-3 w-3" />
                  </a>
                )}
              </>
            )}
          </dd>
        </dl>
      )}
      <Note>
        A blueprint is matched to a piece by record name (BP_CRAFT_ + the item's record). Owned ticks are this browser's list, shared with the Blueprints page.
        Odds and award classes are the files' values as the Blueprints page reads them. Crafted pieces take their quality from the materials: set it under the piece in the kit card.
        {loose && <> One recipe here asks for only some of its slots or lists alternatives: its materials are summed as listed.</>}
        {otherBuild && <> <b>Blueprints are from build {d.build}</b>, items from {kitBuild}.</>}
      </Note>
    </Card>
  );
});
