// Lab home (index.html): what each page answers, grouped; cards come from the page registry (src/ui/pages.ts).
import "../ui/fonts.ts";
import "../ui/theme.css";
import { ArrowUpRight, Crosshair, Flame, Gamepad2, ListOrdered, Map as MapIcon, Radar, Rocket, ScanEye, Shield, Timer, Wrench, type LucideIcon } from "lucide-react";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import logo from "../brand/starorg-logo.webp";
import { AppBar } from "../ui/AppBar.tsx";
import { homeGroups, type PageId } from "../ui/pages.ts";
import { mountFooter } from "../footer.ts";

const ICON: Partial<Record<PageId, LucideIcon>> = {
  ttk: Timer, fire: Flame, ordnance: Rocket, loadout: Wrench, ranking: ListOrdered, kit: Shield,
  snares: Radar, map: MapIcon, hullprint: ScanEye, sim: Crosshair, binds: Gamepad2,
};

function Home() {
  return (
    <>
      <AppBar page="home" title="Home" />
      <main className="mx-auto max-w-[1100px] px-4 py-8">
        {/* StarOrg PageHeader: mono accent eyebrow, Orbitron title, description, rule below */}
        <header className="mb-8 flex items-center gap-5 border-b border-line pb-6">
          <img src={logo} alt="" width={72} height={72} className="hidden h-[72px] w-[72px] shrink-0 drop-shadow-[0_0_12px_rgba(59,130,246,0.4)] sm:block" />
          <div className="min-w-0">
            <p className="m-0 font-mono text-xs font-semibold uppercase tracking-widest text-accent-400">StarOrg Tools</p>
            <p className="m-0 mt-1 font-orbitron text-[1.75rem] leading-tight font-bold text-fg">StarOrg <span className="text-accent-400">Lab</span></p>
            <p className="m-0 mt-2 max-w-[60ch] text-sm text-muted">
              Star Citizen tools and trainers built from the game files, for LIVE and PTU. Open source:{" "}
              <a className="text-accent-300 hover:underline" href="https://github.com/voidput/starorg-lab">github.com/voidput/starorg-lab</a>.
            </p>
          </div>
        </header>
        {homeGroups().map((g) => (
          <section key={g.group} aria-labelledby={`group-${g.cards[0].id}`} className="mb-8">
            <h2 id={`group-${g.cards[0].id}`} className="m-0 mb-3 flex items-center gap-3 font-orbitron text-xs font-bold uppercase tracking-[0.2em] text-muted">
              <span aria-hidden className="h-px w-4 bg-accent" />{g.group}<span aria-hidden className="h-px flex-1 bg-line-soft" />
            </h2>
            <div className="grid gap-3 [grid-template-columns:repeat(auto-fill,minmax(18rem,1fr))]">
              {g.cards.map((t) => {
                const Icon = ICON[t.id as PageId];
                const external = /^https?:/.test(t.href);
                return (
                  <a key={t.id} href={t.href} className="card card-link hud-reticle-brackets flex gap-3 p-4 no-underline motion-reduce:transform-none">
                    {Icon && (
                      <span aria-hidden className="grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-accent/30 bg-accent/10 text-accent-300">
                        <Icon className="h-[18px] w-[18px]" />
                      </span>
                    )}
                    <span className="min-w-0 break-words">
                      <h3 className="m-0 mb-1 flex items-center gap-1.5 font-orbitron text-sm font-bold uppercase tracking-[0.12em] text-fg">
                        {t.title.replace(/\s*↗$/, "")}
                        {external && <><ArrowUpRight aria-hidden className="h-3.5 w-3.5 text-muted" /><span className="sr-only"> (separate site)</span></>}
                      </h3>
                      <span className="block text-sm text-muted">{t.blurb.replace(/\s*\(separate site\)\.?$/, ".").replace(/\.\.$/, ".")}</span>
                    </span>
                  </a>
                );
              })}
            </div>
          </section>
        ))}
      </main>
    </>
  );
}

createRoot(document.getElementById("root")!).render(<StrictMode><Home /></StrictMode>);
mountFooter();
