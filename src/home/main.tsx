// Lab home (index.html): what each page answers, grouped; cards come from the page registry (src/ui/pages.ts).
import "../ui/fonts.ts";
import "../ui/theme.css";
import { ArrowRight, ArrowUpRight, FileCode2, GitCompareArrows, Link2, type LucideIcon } from "lucide-react";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import logo from "../brand/starorg-logo.webp";
import { useChannels } from "../shared/channels.ts";
import { AppBar } from "../ui/AppBar.tsx";
import { homeGroups, PAGES, type HomeCard, type PageId } from "../ui/pages.ts";
import { mountFooter } from "../footer.ts";
import { Mark } from "./marks.tsx";

const CARDS: HomeCard[] = homeGroups().flatMap((g) => g.cards);
const card = (id: PageId) => CARDS.find((c) => c.id === id)!;

/** the three pages most people come for, each under the question it answers */
const START: { id: PageId; ask: string; say: string }[] = [
  { id: "ttk", ask: "How fast does it die?", say: "Pick a target and up to 8 builds. See shields, armour and hull go down second by second." },
  { id: "loadout", ask: "What does this build add up to?", say: "Swap a ship's parts, set its power pips, and read DPS, shields, cooling, signature and how far off it is noticed." },
  { id: "map", ask: "Where is it?", say: "Stanton, Pyro and Nyx: places, mining, trade terminals, and your own position from a pasted /showlocation." },
];

const HOW: { icon: LucideIcon; title: string; say: string }[] = [
  { icon: FileCode2, title: "Read from the game files", say: "Numbers come from the game's own data, not from typing them in by hand. Where a page has to assume something, it says so and marks it as a model choice." },
  { icon: GitCompareArrows, title: "LIVE and PTU side by side", say: "The data tools switch between the two, so you can see what a patch changes. The data is rebuilt when a new game build is published." },
  { icon: Link2, title: "Builds are links", say: "A ship build or an armour kit is a link you can paste to your org. Nothing is stored on a server, and there is no account." },
];

/** installable apps: featured above the tool grid, each with what it is and the store it comes from */
const APP_GROUP = "Apps and extensions";
const APP: Partial<Record<PageId, { kind: string; store: string }>> = {
  bot: { kind: "Discord bot", store: "Open StarOrg Tools" },
  codex: { kind: "Windows app", store: "Get it from Microsoft Store" },
  rsiplus: { kind: "Browser extension", store: "Add from Chrome Web Store" },
};

const href = (id: PageId) => PAGES.find((p) => p.id === id)!.href;
const eyebrow = "m-0 mb-3 flex items-center gap-3 font-orbitron text-xs font-bold uppercase tracking-[0.2em] text-muted";
const Rule = () => <span aria-hidden className="h-px flex-1 bg-line-soft" />;
const Tick = () => <span aria-hidden className="h-px w-4 bg-accent" />;

/** game builds the tools are on right now, from the time-to-kill channel index */
function DataPanel() {
  const { list, ready } = useChannels("ttk");
  const rows = Array.isArray(list) ? list.filter((c) => c.build) : [];
  return (
    <aside aria-label="Game data in use" className="card hud-reticle-brackets w-full shrink-0 p-4 lg:w-[19rem]">
      <p className="m-0 mb-3 flex items-center gap-2 font-orbitron text-[10px] font-bold uppercase tracking-[0.2em] text-muted">
        <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-nominal shadow-[0_0_6px_var(--color-nominal)]" />Game data in use
      </p>
      <dl className="m-0 grid grid-cols-[auto_1fr] items-baseline gap-x-4 gap-y-2 font-mono text-[13px] tabular-nums">
        {rows.map((c) => (
          <div key={c.id} className="contents">
            <dt className="font-semibold text-accent-300">{c.label}</dt>
            <dd className="m-0 text-right text-fg">{c.build}</dd>
          </div>
        ))}
        {ready && rows.length === 0 && <dd className="col-span-2 m-0 text-muted">Build number not available</dd>}
        {!ready && <dd className="col-span-2 m-0 text-muted">Reading…</dd>}
      </dl>
      <p className="m-0 mt-3 border-t border-line-soft pt-3 text-xs text-muted">Game build each tool is reading. Missiles &amp; CM, Missions and Blueprints can be on another PTU build (their PTU data comes from its own extract); each page shows its own.</p>
    </aside>
  );
}

/** a tool card: the page's preview on top (fixed 8:5 box, so no layout shift), then its mark, title and blurb */
function ToolCard({ t }: { t: HomeCard }) {
  const external = /^https?:/.test(t.href);
  const title = t.title.replace(/\s*↗$/, "");
  return (
    <a href={t.href} className="card card-link group flex min-w-0 flex-col overflow-hidden no-underline motion-reduce:transform-none">
      {t.preview && (
        <span className="relative block aspect-[8/5] overflow-hidden border-b border-line bg-void">
          <img src={t.preview} alt="" width={800} height={500} loading="lazy" decoding="async"
            className="h-full w-full object-cover [object-position:left_top] opacity-90 transition duration-300 group-hover:scale-[1.03] group-hover:opacity-100 motion-reduce:transform-none" />
          <span aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-1/3 bg-gradient-to-t from-card/80 to-transparent" />
          {external && (
            <span aria-hidden className="absolute top-2 right-2 inline-flex items-center gap-1 rounded-md border border-line bg-void/85 px-2 py-0.5 font-mono text-[11px] font-semibold uppercase tracking-widest text-muted backdrop-blur-sm">
              Separate site <ArrowUpRight className="h-3 w-3" />
            </span>
          )}
        </span>
      )}
      <span className="flex min-w-0 flex-1 gap-3 p-4">
        <Mark icon={t.icon} tint={t.tint} logo={t.logo} />
        <span className="min-w-0 break-words">
          <h3 className="m-0 mb-1 flex items-center gap-1.5 font-orbitron text-sm font-bold uppercase tracking-[0.12em] text-fg">
            {title}
            {external && <><ArrowUpRight aria-hidden className="h-3.5 w-3.5 shrink-0 text-muted" /><span className="sr-only"> (separate site)</span></>}
          </h3>
          <span className="block text-sm text-muted">{t.blurb.replace(/\s*\(separate site\)\.?$/, ".").replace(/\.\.$/, ".")}</span>
        </span>
      </span>
    </a>
  );
}

function Home() {
  return (
    <>
      <AppBar page="home" title="Home" />
      {/* hero band: accent glow behind the mark, over the page grid */}
      <div className="relative overflow-hidden border-b border-line">
        <div aria-hidden className="pointer-events-none absolute inset-0 bg-[radial-gradient(60rem_28rem_at_20%_0%,rgba(37,99,235,0.22),transparent_70%)]" />
        <header className="relative mx-auto flex max-w-[1100px] flex-col gap-8 px-4 py-10 sm:py-14 lg:flex-row lg:items-center lg:justify-between">
          <div className="min-w-0">
            <p className="m-0 flex items-center gap-3 font-mono text-xs font-semibold uppercase tracking-widest text-accent-400">
              <img src={logo} alt="" width={40} height={40} className="h-10 w-10 drop-shadow-[0_0_10px_rgba(59,130,246,0.5)]" />
              StarOrg Tools · Lab
            </p>
            <p className="m-0 mt-4 font-orbitron text-[2rem] leading-[1.1] font-bold text-fg sm:text-[2.5rem]">
              Star Citizen, <span className="block text-accent-400">by the numbers</span>
            </p>
            <p className="m-0 mt-4 max-w-[56ch] text-base text-muted">
              Time to kill, ship builds, armour kits, missiles, snares and a map. Free tools built from the game files, for LIVE and PTU.
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              <a href={href("ttk")} className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-primary px-5 text-sm font-semibold text-on-accent no-underline transition-shadow hover:shadow-glow-md">
                Open Time to kill <ArrowRight aria-hidden className="h-4 w-4" />
              </a>
              <a href={href("ranking")} className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-line bg-card/60 px-5 text-sm font-semibold text-fg no-underline transition-colors hover:border-accent/60">
                Compare every ship
              </a>
            </div>
          </div>
          <DataPanel />
        </header>
      </div>
      <main className="mx-auto max-w-[1100px] px-4 py-10">
        <section aria-labelledby="start-h" className="mb-12">
          <h2 id="start-h" className={eyebrow}><Tick />Start here<Rule /></h2>
          <div className="grid gap-3 md:grid-cols-3">
            {START.map((t) => {
              const page = PAGES.find((p) => p.id === t.id)!;
              const c = card(t.id);
              return (
                <a key={t.id} href={page.href} className="card card-link hud-reticle-brackets group flex flex-col p-5 no-underline motion-reduce:transform-none">
                  <Mark icon={c.icon} tint={c.tint} size="md" className="mb-4" />
                  <h3 className="m-0 font-orbitron text-lg leading-snug font-semibold text-fg">{t.ask}</h3>
                  <span className="mt-2 block text-sm text-muted">{t.say}</span>
                  <span className="mt-auto flex items-center gap-1.5 pt-4 font-mono text-xs font-semibold uppercase tracking-widest text-accent-300">
                    {"title" in page ? page.title : page.label}
                    <ArrowRight aria-hidden className="h-3.5 w-3.5 transition-transform group-hover:translate-x-1 motion-reduce:transform-none" />
                  </span>
                </a>
              );
            })}
          </div>
        </section>

        <section aria-labelledby="apps-h" className="mb-12">
          <h2 id="apps-h" className={eyebrow}><Tick />Discord bot and apps<Rule /></h2>
          <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
            {(homeGroups().find((g) => g.group === APP_GROUP)?.cards ?? []).map((t) => {
              const app = APP[t.id as PageId];
              return (
                <a key={t.id} href={t.href} target="_blank" rel="noopener noreferrer"
                  className="card card-link hud-reticle-brackets group relative flex flex-col overflow-hidden border-accent/40 p-5 no-underline motion-reduce:transform-none sm:p-6">
                  <span aria-hidden className="pointer-events-none absolute inset-0 bg-[radial-gradient(28rem_14rem_at_0%_0%,rgba(37,99,235,0.2),transparent_70%)]" />
                  <span className="relative flex items-center gap-4">
                    <Mark icon={t.icon} tint={t.tint} logo={t.logo} size="lg" />
                    <span className="min-w-0">
                      {app && <span className="mb-1 block font-mono text-[11px] font-semibold uppercase tracking-widest text-accent-300">{app.kind}</span>}
                      <h3 className="m-0 font-orbitron text-xl leading-tight font-bold text-fg">{t.title.replace(/\s*↗$/, "")}</h3>
                    </span>
                  </span>
                  <span className="relative mt-4 block text-sm text-muted">{t.blurb}</span>
                  <span className="relative mt-auto pt-5">
                    <span className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-primary px-4 text-sm font-semibold text-on-accent transition-shadow group-hover:shadow-glow-md">
                      {app?.store ?? "Open"} <ArrowUpRight aria-hidden className="h-4 w-4" /><span className="sr-only"> (opens in a new tab)</span>
                    </span>
                  </span>
                </a>
              );
            })}
          </div>
        </section>

        <p className="m-0 mb-6 font-orbitron text-[1.375rem] font-semibold text-fg">All tools</p>
        {homeGroups().filter((g) => g.group !== APP_GROUP).map((g) => (
          <section key={g.group} aria-labelledby={`group-${g.cards[0].id}`} className="mb-8">
            <h2 id={`group-${g.cards[0].id}`} className={eyebrow}><Tick />{g.group}<Rule /></h2>
            <div className="grid gap-3 [grid-template-columns:repeat(auto-fill,minmax(min(18rem,100%),1fr))]">
              {g.cards.map((t) => <ToolCard key={t.id} t={t} />)}
            </div>
          </section>
        ))}

        <section aria-labelledby="how-h" className="mt-12 border-t border-line pt-10">
          <h2 id="how-h" className={eyebrow}><Tick />How the numbers are made<Rule /></h2>
          <div className="grid gap-6 md:grid-cols-3">
            {HOW.map((h) => (
              <div key={h.title} className="min-w-0">
                <h.icon aria-hidden className="mb-3 h-5 w-5 text-accent-300" />
                <h3 className="m-0 mb-1 text-base font-semibold text-fg">{h.title}</h3>
                <p className="m-0 text-sm text-muted">{h.say}</p>
              </div>
            ))}
          </div>
          <p className="m-0 mt-8 text-sm text-muted">
            Open source:{" "}
            <a className="text-accent-300 hover:underline" href="https://github.com/voidput/starorg-lab">github.com/voidput/starorg-lab</a>. Found a wrong number? Open an issue there.
          </p>
        </section>
      </main>
    </>
  );
}

createRoot(document.getElementById("root")!).render(<StrictMode><Home /></StrictMode>);
mountFooter();
