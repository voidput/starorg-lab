// Lab home (index.html): what each page answers, grouped; cards come from the page registry (src/ui/pages.ts).
import "../ui/fonts.ts";
import "../ui/theme.css";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { AppBar } from "../ui/AppBar.tsx";
import { homeGroups } from "../ui/pages.ts";
import { mountFooter } from "../footer.ts";

function Home() {
  return (
    <>
      <AppBar page="home" title="Home" />
      <main className="mx-auto max-w-[1100px] px-4 py-8">
        <p className="mt-0 mb-6 max-w-[60ch] text-sm text-muted">
          Star Citizen tools and trainers built from the game files, for LIVE and PTU. Open source:{" "}
          <a className="text-accent-300 hover:underline" href="https://github.com/voidput/starorg-lab">github.com/voidput/starorg-lab</a>.
        </p>
        {homeGroups().map((g) => (
          <section key={g.group} aria-labelledby={`group-${g.cards[0].id}`} className="mb-8">
            <h2 id={`group-${g.cards[0].id}`} className="m-0 mb-3 font-orbitron text-xs font-bold uppercase tracking-[0.16em] text-muted">{g.group}</h2>
            <div className="grid gap-3 [grid-template-columns:repeat(auto-fit,minmax(16rem,1fr))]">
              {g.cards.map((t) => (
                <a key={t.id} href={t.href} className="block rounded-lg border border-line bg-elevated/40 p-4 no-underline hover:border-accent-300">
                  <h3 className="m-0 mb-1 font-orbitron text-sm font-bold uppercase tracking-[0.12em] text-fg">{t.title}</h3>
                  <p className="m-0 text-sm text-muted">{t.blurb}</p>
                </a>
              ))}
            </div>
          </section>
        ))}
      </main>
    </>
  );
}

createRoot(document.getElementById("root")!).render(<StrictMode><Home /></StrictMode>);
mountFooter();
