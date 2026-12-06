// Lab home (index.html): what each page answers, plus the turret sim on its own site.
import "../ui/fonts.ts";
import "../ui/theme.css";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { AppBar } from "../ui/AppBar.tsx";
import { mountFooter } from "../footer.ts";

const TOOLS = [
  { href: "./ttk.html", title: "Time to kill", body: "Ship guns and missiles against a ship's shields, armour and hull: compare up to 8 builds, LIVE and PTU." },
  { href: "./fire.html", title: "Fire targets", body: "Which components burn, what a fire costs a ship, and the order to kill parts in." },
  { href: "./ordnance.html", title: "Missiles & countermeasures", body: "Lock ranges, signatures, flares and noise needed, missile by missile." },
  { href: "./snares.html", title: "Snares", body: "Quantum interdiction planner: where to park a snare or dampener so every route into a destination passes through it." },
  { href: "./map.html", title: "Map", body: "Interactive map of Stanton, Pyro and Nyx: locations by type, mining resources, armistice and monitored zones, trade terminals." },
  { href: "https://mcsim.starorg.tools/", title: "Turret sim ↗", body: "Multicrew turret firing arcs and coverage on 3D ships (separate site)." },
];

function Home() {
  return (
    <>
      <AppBar page="home" title="Home" />
      <main className="mx-auto max-w-[1100px] px-4 py-8">
        <p className="mt-0 mb-6 max-w-[60ch] text-sm text-muted">
          Star Citizen combat numbers read from the game files, for LIVE and PTU. Open source:{" "}
          <a className="text-accent-300 hover:underline" href="https://github.com/voidput/starorg-lab">github.com/voidput/starorg-lab</a>.
        </p>
        <div className="grid gap-3 [grid-template-columns:repeat(auto-fit,minmax(16rem,1fr))]">
          {TOOLS.map((t) => (
            <a key={t.href} href={t.href} className="block rounded-lg border border-line bg-elevated/40 p-4 no-underline hover:border-accent-300">
              <h2 className="m-0 mb-1 font-orbitron text-sm font-bold uppercase tracking-[0.12em] text-fg">{t.title}</h2>
              <p className="m-0 text-sm text-muted">{t.body}</p>
            </a>
          ))}
        </div>
      </main>
    </>
  );
}

createRoot(document.getElementById("root")!).render(<StrictMode><Home /></StrictMode>);
mountFooter();
