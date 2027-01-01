// Detail panel for the selected place: what it is, where, its zones, mining, UEX terminals and children.
import { BookmarkPlus, Check, Globe2, Link2, LocateFixed, Trash2 } from "lucide-react";
import { useState, type ReactNode } from "react";
import { amenityId } from "./amenities.ts";
import type { Index, Loc } from "./data.ts";
import { pathOf } from "./data.ts";
import { fmtDist, fmtLatLon, latLon } from "./geo.ts";
import { LootSection, MissionSection } from "./SiteLoot.tsx";
import { SitePlan } from "./SitePlan.tsx";
import { catOf, SITE_CATS, clusterMates, clusterOf, regionOf, siteBody, sitesOn, tileLabel, tileSummary, tilesOf } from "./sites.ts";
import { fmtShare, groundLabel, MINE_KINDS, MINE_LABEL, minesBy } from "./mining.ts";
import { snapDate, termLabel } from "./trade.ts";
import { Badge } from "../ui/Badge.tsx";
import { Button } from "../ui/Button.tsx";
import { Tag } from "../ui/Tag.tsx";
import { TextInput } from "../ui/TextInput.tsx";
import { MAX_POINT_NAME } from "./point.ts";
import { CodexLink } from "../ui/CodexLink.tsx";
import { SectionHeading } from "../ui/SectionHeading.tsx";
import { CODEX_NEEDS } from "../shared/codexLink.ts";
import { inOrbit } from "./scene.ts";

export const KIND_LABEL: Record<Loc["k"], string> = {
  star: "Star", planet: "Planet", moon: "Moon", station: "Station", comm: "Comm array", lz: "Landing zone", outpost: "Outpost", poi: "Point of interest",
  lagrange: "Lagrange point", pocket: "Lagrange gas pocket", jump: "Jump point", gateway: "Gateway station", asteroid: "Asteroid field / base", belt: "Asteroid belt",
};

const JUR: Record<string, string> = {
  UEE: "UEE", UnclaimedSpace: "Unclaimed space", HurstonDynamics: "Hurston Dynamics", CrusaderIndustries: "Crusader Industries", ArcCorp: "ArcCorp", Microtech: "microTech",
  PeoplesAlliance: "People's Alliance", CitizensForProsperity: "Citizens for Prosperity", RoughAndReady: "Rough & Ready", HeadHunters: "Headhunters", XenoThreat: "XenoThreat",
  KlescherPrison: "Klescher prison", Green: "Green",
};

function Fact({ k, children }: { k: string; children: ReactNode }) {
  return (
    <div className="contents">
      <dt className="text-xs text-muted">{k}</dt>
      <dd className="m-0 min-w-0 font-mono text-xs text-fg/90 tabular-nums [overflow-wrap:anywhere]">{children}</dd>
    </div>
  );
}

export function Details({ ix, id, am, onAmenity, onSelect, onFly, onSurface, inSurface, hasRelief, point }: {
  ix: Index; id: string;
  /** amenity ids ringed on the map right now */
  am: string[];
  /** toggle an amenity in the finder */
  onAmenity(id: string): void;
  onSelect(id: string): void;
  onFly(id: string): void;
  /** open the surface view of a body (and centre on `site` when given) */
  onSurface(body: string, site?: string): void;
  /** body whose surface is on screen ("" = system view) */
  inSurface: string;
  /** the body has a height map to show, even with no places on it */
  hasRelief?(id: string): boolean;
  /** the selected place is a waypoint: its name as typed, the link to share it, and whether this browser keeps it */
  point?: { name: string; onName(name: string): void; onCopy(): void; copied: boolean; saved: boolean; full: boolean; onSave(): void; onRemove(): void };
}) {
  const [allKids, setAllKids] = useState(false);
  const l = ix.byId.get(id);
  if (!l) return null;
  const path = pathOf(ix, id);
  const desc = l.d !== undefined ? ix.D.descs[l.d] : "";
  const kids = ix.kids.get(id) ?? [];
  const mines = ix.minesAt.get(id) ?? [];
  const terms = ix.termsAt.get(id) ?? [];
  const placed = ix.world.has(id) || (l.k === "belt" && !!l.ring);
  const isBody = l.k === "planet" || l.k === "moon";
  const surfaceKids = isBody ? ix.D.locations.filter((x) => x.tw === id && !x.pt).length : 0;
  const R = l.body?.radius ?? (isBody ? l.r : undefined);
  const by = minesBy(mines);
  const harvest = mines.flatMap((p) => (Array.isArray(p.harv) ? p.harv : []));
  const hasGround = harvest.some((h) => h.g) || mines.some((p) => p.rows.some((r) => r.g));
  const uex = ix.D.uex;
  // a surface site (map-sites.json): what it is comes from its category, not the star map type
  const site = l.site;
  const kindLabel = site ? catOf(site.c).one : l.pt ? "Waypoint" : KIND_LABEL[l.k];
  const tiles = site ? tilesOf(ix, l) : [];
  const region = site ? regionOf(ix, l) : undefined, cluster = site ? clusterOf(ix, l) : undefined;
  const mates = site ? clusterMates(ix, l) : [];
  const ll = (site || l.pt) && l.loc && l.tw ? latLon(l.loc, ix.byId.get(l.tw)?.body?.radius ?? ix.byId.get(l.tw)?.r ?? 0) : undefined;
  // a spot on the ground can be handed to StarOrg Codex
  const twR = l.tw ? ix.byId.get(l.tw)?.body?.radius ?? ix.byId.get(l.tw)?.r ?? 0 : 0;
  const ground = l.tw && l.loc && !inOrbit(l.k, latLon(l.loc, twR).alt) ? { body: l.tw, loc: l.loc } : undefined;
  // a body that has such sites: its regions and guild halls, summed up
  const sb = isBody ? siteBody(ix, id) : undefined;
  const onBody = sb ? sitesOn(ix, id) : [];
  const halls = onBody.filter((x) => x.site!.gh);

  return (
    <div className="flex min-w-0 flex-col gap-3">
      <div>
        <div className="flex flex-wrap items-center gap-1.5">
          <Tag tone="info">{kindLabel}</Tag>
          {site?.gh && <Badge variant="warning">guild hall</Badge>}
          {site?.az && <Tag tone="nominal" title="Green zone flags on the location: no FPS or ship weapons, no melee, no takedowns, no ship self-destruct. The files give no radius.">armistice</Tag>}
          {site?.hub && <Tag>hub</Tag>}
          {l.h && <Tag dashed title="hiddenInStarmap: the in-game star map doesn't show it">hidden in game map</Tag>}
          {!placed && <Tag tone="warning" title="the game files give no position for it">no position</Tag>}
          {l.arm && <Badge variant="nominal">armistice</Badge>}
          {l.mon && <Badge variant="info">monitored</Badge>}
          {l.jam && <Badge variant="critical">jammed</Badge>}
        </div>
        <h2 className="mt-1.5 mb-0 text-base font-semibold text-fg">{l.n}</h2>
        {path.length > 0 && (
          <nav aria-label="Parent places" className="mt-0.5 flex flex-wrap items-center gap-x-1 text-xs text-muted">
            {path.map((p, i) => (
              <span key={p.id} className="inline-flex items-center gap-1">
                {i > 0 && <span aria-hidden>›</span>}
                <button type="button" className="hover:text-accent-300 hover:underline" onClick={() => onSelect(p.id)}>{p.n}</button>
              </span>
            ))}
          </nav>
        )}
        <div className="mt-2 flex flex-wrap gap-1.5">
          {placed && <Button size="xs" icon={<LocateFixed aria-hidden className="h-3.5 w-3.5" />} onClick={() => onFly(id)}>Show on map</Button>}
          {isBody && placed && (surfaceKids > 0 || hasRelief?.(id)) && inSurface !== id && <Button size="xs" variant="primary" icon={<Globe2 aria-hidden className="h-3.5 w-3.5" />} onClick={() => onSurface(id)}>{surfaceKids > 0 ? `Surface (${surfaceKids})` : "Surface relief"}</Button>}
          {l.tw && l.loc && inSurface !== l.tw && <Button size="xs" icon={<Globe2 aria-hidden className="h-3.5 w-3.5" />} onClick={() => onSurface(l.tw!, id)}>On the surface</Button>}
          {ground && <CodexLink key={id} body={ground.body} loc={ground.loc} name={l.n} ch={ix.D.channel} sel={id} />}
        </div>
        {point && (
          <div className="mt-2 flex flex-col gap-1.5">
            <label className="flex flex-col gap-1 text-xs text-muted">Name of the waypoint
              <TextInput size="sm" value={point.name} maxLength={MAX_POINT_NAME} placeholder="Waypoint" onChange={(e) => point.onName(e.target.value)} />
            </label>
            <Button size="sm" variant="primary" icon={point.copied ? <Check aria-hidden className="h-3.5 w-3.5" /> : <Link2 aria-hidden className="h-3.5 w-3.5" />} onClick={point.onCopy}>{point.copied ? "Link copied" : "Copy link to this waypoint"}</Button>
            {point.saved
              ? <Button size="sm" variant="ghost" icon={<Trash2 aria-hidden className="h-3.5 w-3.5" />} onClick={point.onRemove}>Remove waypoint</Button>
              : <Button size="sm" disabled={point.full} icon={<BookmarkPlus aria-hidden className="h-3.5 w-3.5" />} onClick={point.onSave}>{point.full ? "Your waypoint list is full" : "Save to my waypoints"}</Button>}
            <p className="m-0 text-xs text-muted">Placed by hand, not from the game files. {point.saved ? "Saved in this browser only." : "Not saved yet."}</p>
          </div>
        )}
        {ground && <p className="mt-1 mb-0 text-xs text-muted">{CODEX_NEEDS} If nothing opens, copy the link and paste it on its Navigation page.</p>}
      </div>
      {desc && <p className="m-0 text-[13px] leading-relaxed whitespace-pre-line text-fg/85">{desc}</p>}
      <dl className="m-0 grid grid-cols-[minmax(7rem,auto)_1fr] gap-x-3 gap-y-1">
        <Fact k="Type">{kindLabel}</Fact>
        {region && <Fact k="Region">{region.n}{region.b ? ` (${region.b})` : ""}</Fact>}
        {cluster?.n && <Fact k="Cluster">{cluster.n}</Fact>}
        {ll && <Fact k="Lat / long">{fmtLatLon(ll.lat, ll.lon, 3)}</Fact>}
        {ll && <Fact k="Altitude">{fmtDist(Math.abs(ll.alt))} {Math.round(ll.alt) < 0 ? "under" : "over"} the mean radius</Fact>}
        {site?.pad && <Fact k="Largest pad">{site.pad} m</Fact>}
        {(site?.loot?.holder || site?.fac) && <Fact k="Held by">{site.loot?.holder ? `${site.loot.holder.n}${site.loot.holder.h ? ` (${site.loot.holder.h.toLowerCase()} by default)` : ""}` : site.fac}</Fact>}
        {site?.az && <Fact k="Armistice">no weapons, melee, takedowns, self-destruct</Fact>}
        <Fact k="System">{l.s}</Fact>
        {R !== undefined && <Fact k="Radius">{fmtDist(R)}</Fact>}
        {l.q !== undefined && <Fact k="Quantum arrival">{fmtDist(l.q)}</Fact>}
        {l.ad !== undefined && <Fact k="Adoption radius">{fmtDist(l.ad)}</Fact>}
        {l.ring !== undefined && <Fact k="Ring radius">{fmtDist(l.ring)} (from {l.ringFrom})</Fact>}
        {l.arm !== undefined && <Fact k="Armistice radius">{fmtDist(l.arm)}</Fact>}
        {l.mon !== undefined && <Fact k="Monitored radius">{fmtDist(l.mon)}</Fact>}
        {l.jam !== undefined && <Fact k="Jammer radius">{fmtDist(l.jam)}</Fact>}
        {l.jur && <Fact k="Jurisdiction">{JUR[l.jur] ?? l.jur}</Fact>}
        {l.aff && <Fact k="Affiliation">{l.aff}</Fact>}
        {(l.body?.rot ?? l.rot) !== undefined && <Fact k="Day length">{(l.body?.rot ?? l.rot)!.toFixed(2)} h</Fact>}
        {l.body?.g !== undefined && <Fact k="Gravity">{l.body.g.toFixed(2)} m/s²</Fact>}
        {l.body?.atmo && <Fact k="Atmosphere">{fmtDist(l.body.atmo.h)} high · {l.body.atmo.p} bar · {Math.round(l.body.atmo.T - 273.15)} °C</Fact>}
        {l.body?.atmo?.qAlt !== undefined && <Fact k="Quantum from">{fmtDist(l.body.atmo.qAlt)} up (air thin enough)</Fact>}
        {l.loc && l.tw && <Fact k="Turns with">{ix.byId.get(l.tw)?.n ?? l.tw}</Fact>}
      </dl>
      {site && tiles.length > 0 && (
        <div>
          <SectionHeading as="h3" description="North up. Each tile is a square of its nominal size about its anchor: the files give no outline. Hover a tile for what it is.">Site plan ({tiles.length} tiles)</SectionHeading>
          <SitePlan tiles={tiles} name={l.n} />
          <ul className="m-0 mt-1.5 flex list-none flex-wrap gap-1 p-0">
            {tileSummary(tiles).map((t) => (
              <li key={`${t.kind}${t.size}`}><Tag tone={t.kind === "guildhall" ? "orange" : "neutral"}>{tileLabel(t.kind)} {t.size} m{t.n > 1 ? ` × ${t.n}` : ""}</Tag></li>
            ))}
          </ul>
        </div>
      )}
      {site?.loot && <LootSection key={`loot${id}`} loot={site.loot} build={ix.sites?.lootBuild ?? ""} />}
      {site?.loot && <MissionSection key={`missions${id}`} loot={site.loot} />}
      {mates.length > 0 && (
        <div>
          <SectionHeading as="h3">Same cluster{cluster?.n ? `: ${cluster.n}` : ""} ({mates.length})</SectionHeading>
          <ul className="m-0 flex list-none flex-col p-0 text-xs">
            {(allKids ? mates : mates.slice(0, 12)).map((k) => (
              <li key={k.id}>
                <button type="button" onClick={() => onSurface(k.tw!, k.id)} className="flex w-full items-baseline justify-between gap-2 rounded px-1 py-1 text-left hover:bg-elevated/60 pointer-coarse:py-2.5">
                  <span className="min-w-0 truncate text-fg/90">{k.n}</span>
                  <span className="shrink-0 text-muted">{catOf(k.site!.c).one}{k.site!.gh ? " · guild hall" : ""}</span>
                </button>
              </li>
            ))}
          </ul>
          {mates.length > 12 && <Button size="xs" variant="ghost" onClick={() => setAllKids((v) => !v)}>{allKids ? "Show fewer" : `Show all ${mates.length}`}</Button>}
        </div>
      )}
      {sb && onBody.length > 0 && (
        <div>
          <SectionHeading as="h3" description={`From the body's object container (${ix.sites!.channel.toUpperCase()} ${ix.sites!.build}), not the star map: the in-game map may show none of them.`}>Surface sites ({onBody.length})</SectionHeading>
          {halls.length > 0 && (
            <>
              <p className="m-0 mb-1 text-xs font-semibold text-fg/90">Guild halls ({halls.length})</p>
              <ul className="m-0 mb-2 flex list-none flex-col p-0 text-xs">
                {halls.map((k) => (
                  <li key={k.id}>
                    <button type="button" onClick={() => onSurface(id, k.id)} className="flex w-full items-baseline justify-between gap-2 rounded px-1 py-1 text-left hover:bg-elevated/60 pointer-coarse:py-2.5">
                      <span className="min-w-0 truncate text-fg/90">{k.n}</span>
                      <span className="shrink-0 text-muted">{regionOf(ix, k)?.n ?? ""}{k.site!.pad ? ` · pad ${k.site!.pad} m` : ""}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
          {sb.regions.length === 0 && (
            <table className="w-full border-collapse text-xs">
              <tbody>
                {SITE_CATS.map((c) => [c, onBody.filter((x) => x.site!.c === c.id).length] as const).filter(([, n]) => n > 0).map(([c, n]) => (
                  <tr key={c.id} className="border-t border-line-soft">
                    <td className="py-1 pr-2">{c.label}</td>
                    <td className="py-1 text-right font-mono tabular-nums">{n}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {sb.regions.length > 0 && <p className="m-0 mb-1 text-xs font-semibold text-fg/90">Regions</p>}
          <table className="w-full border-collapse text-xs">
            <tbody>
              {sb.regions.map((r, i) => (
                <tr key={r.n} className="border-t border-line-soft">
                  <td className="py-1 pr-2">{r.n}</td>
                  <td className="py-1 pr-2 text-muted">{r.b}</td>
                  <td className="py-1 text-right font-mono tabular-nums">{onBody.filter((x) => x.site!.reg === i).length} sites</td>
                  <td className="w-0 py-0.5 pl-2"><CodexLink compact body={id} loc={r.loc} name={r.n} ch={ix.D.channel} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {l.am && l.am.length > 0 && (
        <div>
          <SectionHeading as="h3">Amenities</SectionHeading>
          <ul className="m-0 flex list-none flex-wrap gap-1 p-0">
            {l.am.map((a) => {
              const aid = amenityId(ix.D.amenities[a]), on = am.includes(aid);
              return (
                <li key={a}>
                  <button type="button" aria-pressed={on} onClick={() => onAmenity(aid)} title={on ? "Stop ringing places with this amenity" : "Ring every place with this amenity on the map"}
                    className="m-0 cursor-pointer rounded-md border-0 bg-transparent p-0 focus-visible:outline-2 focus-visible:outline-accent-400 pointer-coarse:py-1.5">
                    <Tag tone={on ? "info" : "neutral"} className="hover:border-accent/60 hover:text-fg">{ix.D.amenities[a]}</Tag>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}
      {mines.length > 0 && (
        <div>
          <SectionHeading as="h3" description="Spawn share: compare only within one mining kind. % = the ore's share of a rock.">Mining &amp; harvesting</SectionHeading>
          {MINE_KINDS.map((k) => by[k].length > 0 && (
            <div key={k} className="mb-2">
              <p className="m-0 mb-1 text-xs font-semibold text-fg/90">{MINE_LABEL[k]}</p>
              <table className="w-full border-collapse text-xs">
                <thead>
                  <tr className="text-left text-muted"><th className="py-0.5 font-normal">Deposit</th><th className="py-0.5 font-normal">Ores (%)</th><th className="py-0.5 text-right font-normal">Share</th></tr>
                </thead>
                <tbody>
                  {by[k].map((r, i) => (
                    <tr key={i} className="border-t border-line-soft align-top">
                      <td className="py-1 pr-2">{r.dep}{r.tier && <span className="ml-1 text-muted">· {r.tier}</span>}{r.g && <span className="block text-muted">on {groundLabel(r.g)}</span>}</td>
                      <td className="py-1 pr-2 font-mono tabular-nums">{r.ores.map(([o, a, b]) => `${ix.D.mining.ores[o]?.n ?? o} ${a}–${b}`).join(", ") || "—"}</td>
                      <td className="py-1 text-right font-mono tabular-nums">{fmtShare(r.share)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ))}
          {harvest.length > 0 && (
            <div className="mb-2">
              <p className="m-0 mb-1 text-xs font-semibold text-fg/90">Plants &amp; fungi (picked by hand)</p>
              <ul className="m-0 flex list-none flex-col p-0 text-xs">
                {harvest.map((h) => (
                  <li key={`${h.n}${h.g ?? ""}`} className="flex items-baseline justify-between gap-2 border-t border-line-soft py-1">
                    <span className="text-fg/90">{h.n}</span>
                    {h.g && <span className="min-w-0 text-right text-muted">on {groundLabel(h.g)}</span>}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {hasGround && <p className="m-0 text-xs text-muted">"On …" is the ground or vegetation type the planet's file ties the spawn to. The files hold no map of where each type lies{sb ? "; the region names below carry a biome word (forest, swamp, desert…) that hints at it" : ""}.</p>}
        </div>
      )}
      {terms.length > 0 && uex && (
        <div>
          <SectionHeading as="h3" description={<>UEX community data, snapshot {snapDate(uex.fetched)}{uex.channel !== ix.D.channel ? ` (${uex.channel.toUpperCase()})` : ""}: not from the game files.</>}>Trade terminals</SectionHeading>
          <ul className="m-0 flex list-none flex-col gap-0.5 p-0 text-xs">
            {terms.map((t) => (
              <li key={t.id} className="flex items-baseline justify-between gap-2 border-t border-line-soft py-1">
                <span className="min-w-0 truncate text-fg/90">{t.shop ?? t.n}</span>
                <span className="shrink-0 text-muted">{termLabel(t.t)}{t.off ? " · not on LIVE" : ""}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {kids.length > 0 && (
        <div>
          <SectionHeading as="h3">Inside / around ({kids.length})</SectionHeading>
          <ul className="m-0 flex list-none flex-col p-0 text-xs">
            {(allKids ? kids : kids.slice(0, 25)).map((k) => (
              <li key={k.id}>
                <button type="button" onClick={() => onSelect(k.id)} className="flex w-full items-baseline justify-between gap-2 rounded px-1 py-1 text-left hover:bg-elevated/60 pointer-coarse:py-2.5">
                  <span className="min-w-0 truncate text-fg/90">{k.n}</span>
                  <span className="shrink-0 text-muted">{KIND_LABEL[k.k]}{!ix.world.has(k.id) && k.k !== "belt" ? " · no position" : ""}</span>
                </button>
              </li>
            ))}
          </ul>
          {kids.length > 25 && <Button size="xs" variant="ghost" onClick={() => setAllKids((v) => !v)}>{allKids ? "Show fewer" : `Show all ${kids.length}`}</Button>}
        </div>
      )}
    </div>
  );
}
