// About Snares, its privacy policy and terms: a side sheet opened from the top bar. The Fankit mark,
// trademark notice, CIG disclaimer, tip links and referral code live in the lab footer (src/footer.ts).
import { ExternalLink } from "lucide-react";
import { useState } from "react";

import { SegmentedControl } from "../ui/SegmentedControl.tsx";
import { Sheet } from "../ui/Sheet.tsx";
import { PrivacyPolicy, Terms } from "./components/Policies";
import { ISSUES_URL, REPO_URL } from "./lib/support";

export type AboutView = "about" | "privacy" | "terms";

const ext = "inline-flex items-center gap-1 text-accent-300 underline decoration-dotted underline-offset-2 hover:text-fg";

export function About({ open, onOpenChange, view, onView, build, extracted }: {
  open: boolean; onOpenChange: (open: boolean) => void; view: AboutView; onView: (v: AboutView) => void; build: string; extracted?: string;
}) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange} title="About Snares" side="right">
      <SegmentedControl
        aria-label="About Snares"
        fullWidth
        className="mb-3"
        value={view}
        onValueChange={onView}
        options={[{ value: "about", label: "About" }, { value: "privacy", label: "Privacy" }, { value: "terms", label: "Terms" }]}
      />
      {view === "about" && (
        <div className="grid gap-2.5 text-[13px] leading-relaxed text-fg/90">
          <p className="m-0">
            Snares is a quantum interdiction planner: pick where targets come from and where they are going, and it finds where to
            park a snare so every route passes through it, and how to get there.
          </p>
          <p className="m-0">
            Positions, radii, armistice and monitored zones, and ship and drive figures are read from the game's own files
            (build <span className="font-mono text-xs text-accent-300">{build}</span>
            {extracted ? `, extracted ${extracted.slice(0, 10)}` : ""}) for planning only. No game code, art or audio is included. Free to use: no paid
            features, no ads, no accounts, no tracking.
          </p>
          <p className="m-0">
            Found something wrong, or want it to do more?{" "}
            <a className={ext} href={ISSUES_URL} target="_blank" rel="noopener noreferrer">
              Open an issue on GitHub <ExternalLink aria-hidden className="h-3 w-3" />
            </a>{" "}
            (needs a GitHub account). The{" "}
            <a className={ext} href={REPO_URL} target="_blank" rel="noopener noreferrer">
              source <ExternalLink aria-hidden className="h-3 w-3" />
            </a>{" "}
            is there too.
          </p>
          <p className="m-0 text-xs text-muted">The trademark notice and Cloud Imperium's disclaimer are in the page footer, under More.</p>
        </div>
      )}
      {view === "privacy" && <PrivacyPolicy />}
      {view === "terms" && <Terms />}
    </Sheet>
  );
}
