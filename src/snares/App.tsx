// Snares page (snares.html): quantum interdiction planner on the lab shell. The planner's state and
// maths live in usePlanner; this file arranges the workspace around the map.
import { MapKey } from "./components/MapKey";
import { formatDistance } from "./lib/format";
import {
  Crosshair, FolderOpen, Info, Link2, Navigation, PanelRightClose, PanelRightOpen, Radar, RotateCcw, Route as RouteIcon, ScanSearch, Ship, Timer,
} from "lucide-react";
import { useState } from "react";

import { ActionButton, AppBar, type AppBarProps } from "../ui/AppBar.tsx";
import { Button } from "../ui/Button.tsx";
import { SegmentedControl } from "../ui/SegmentedControl.tsx";
import { LOADING_MIN } from "../ui/PageShell.tsx";
import { cn } from "../ui/tokens.ts";
import { Tooltip, TooltipProvider } from "../ui/Tooltip.tsx";
import { useMediaQuery } from "../ui/useMediaQuery.ts";
import { About, type AboutView } from "./About";
import { MapView } from "./components/MapView";
import { TabList, TabPanel, type TabDef } from "../ui/Tabs.tsx";
import { formatPercent } from "./lib/format";
import { PickMenu } from "./PickMenu";
import { PlansTab } from "./panels/PlansTab";
import { PositionTop } from "./panels/Position";
import { adoptLinkPosition } from "../shared/position/PositionControl.tsx";
import { SYSTEM_NAMES } from "../shared/position/parse.ts";
import { FlyTab, SpotTab, TimingTab, VerifyTab } from "./panels/ResultTabs";
import { RouteTab } from "./panels/RouteTab";
import { ScoutTab } from "./panels/ScoutTab";
import { ShipTab } from "./panels/ShipTab";
import { Verdict } from "./panels/Verdict";
import { browserStorage, ROLE_LABEL, usePlanner, type Ready } from "./usePlanner";

type SetupTab = "scout" | "route" | "ship" | "plans";
type ResultTab = "details" | "fly" | "verify" | "timing";

/** Left: what you set. */
const SETUP_TABS: TabDef<SetupTab>[] = [
  { id: "scout", label: "Scout", icon: Radar },
  { id: "route", label: "Route", icon: RouteIcon },
  { id: "ship", label: "Ship", icon: Ship },
  { id: "plans", label: "Plans", icon: FolderOpen },
];

/** Right: what you get. */
const RESULT_TABS: TabDef<ResultTab>[] = [
  { id: "details", label: "Spot", icon: Crosshair },
  { id: "fly", label: "Fly in", icon: Navigation },
  { id: "verify", label: "Verify", icon: ScanSearch },
  { id: "timing", label: "Timing", icon: Timer },
];

const RESULTS_OPEN_KEY = "snares.results.open";

/**
 * How the workspace is arranged, from the width on hand.
 * wide: setup left, result right, map between. docked: one sidebar carries both, the map gets
 * the rest. stacked: phone, everything in a column.
 */
export const WIDE_QUERY = "(min-width: 1600px)";
export const STACKED_QUERY = "(max-width: 820px)";

/** The workspace fills the window between the top bar and the docked footer. */
const FILL = "h-[calc(100dvh-var(--hdr,3.5rem)-var(--ftr,0px))] min-h-[30rem]";
const PANEL = "flex min-h-0 min-w-0 flex-col overflow-hidden bg-card/70";
const SCROLL = "min-h-0 flex-1 overflow-y-auto overscroll-contain [scrollbar-width:thin]";

export function App() {
  const p = usePlanner();
  // A hand-off from the map ("Plan a snare from here": #…&scout=me) opens Scout; a shared link's #me= sets the position.
  // Both are read before the planner rewrites the hash.
  const [setupTab, setSetupTab] = useState<SetupTab>(() => (new URLSearchParams(window.location.hash.slice(1)).get("scout") === "me" ? "scout" : "route"));
  useState(() => adoptLinkPosition(p.state.system, p.state.channel, SYSTEM_NAMES));
  const [resultTab, setResultTab] = useState<ResultTab>("details");
  const [dockSide, setDockSide] = useState<"setup" | "result">("setup");
  const [about, setAbout] = useState<AboutView>();
  const wideQ = useMediaQuery(WIDE_QUERY);
  const stackedQ = useMediaQuery(STACKED_QUERY);
  const layout = stackedQ ? "stacked" : wideQ ? "wide" : "docked";
  const [resultsOpen, setResultsOpen] = useState(() => {
    try {
      return browserStorage()?.getItem(RESULTS_OPEN_KEY) !== "0";
    } catch {
      return true;
    }
  });
  const toggleResults = () => {
    const next = !resultsOpen;
    setResultsOpen(next);
    try {
      browserStorage()?.setItem(RESULTS_OPEN_KEY, next ? "1" : "0");
    } catch {
      // A per-viewer convenience: without storage the panel just opens again next visit.
    }
  };

  const { universe, system, state } = p;
  const version: AppBarProps["version"] = {
    value: state.channel,
    onChange: (id) => p.pickChannel(id === "ptu" ? "ptu" : "live"),
    options: [
      { id: "live", label: "LIVE", title: "Live servers data" },
      { id: "ptu", label: "PTU", title: `Public test universe data${state.channel === "ptu" && universe ? ` (${universe.build})` : ""}` },
    ],
    note: <span title="game data build">{universe?.build ?? ""}</span>,
  };
  const actions = (
    <>
      <PositionTop p={p} />
      <ActionButton icon={<Link2 aria-hidden className="h-3.5 w-3.5" />} label="Copy link" confirm={p.copied === "link" ? "Link copied" : undefined}
        hint="Copy a link to this plan: everything you set travels in it" onClick={() => p.copy("link", window.location.href)} />
      <ActionButton icon={<Info aria-hidden className="h-3.5 w-3.5" />} label="About" hint="About Snares, privacy and terms" onClick={() => setAbout("about")} />
      <Tooltip content="Clear the route, ship, weights, law settings and scan results. Saved plans and your position stay.">
        <Button variant={p.armed === "reset" ? "danger" : "ghost"} onClick={p.resetAll} icon={<RotateCcw aria-hidden className="h-3.5 w-3.5" />}
          aria-label={p.armed === "reset" ? "Click again to reset" : "Reset all"}>
          <span className={p.armed === "reset" ? undefined : "hidden sm:inline"}>{p.armed === "reset" ? "Click again to reset" : "Reset all"}</span>
        </Button>
      </Tooltip>
    </>
  );

  if (p.error || !universe || !system) {
    return (
      <TooltipProvider>
        <AppBar page="snares" title="Snares" version={version} actions={actions} />
        <main className={cn(LOADING_MIN, "mx-auto max-w-[1680px] px-4 py-10")}>
          {p.error ? (
            <div role="alert" className="card max-w-xl border-critical/40 p-5">
              <p className="m-0 font-orbitron text-sm font-bold uppercase tracking-wider text-critical-ink">Couldn't load game data</p>
              <p className="mt-2 font-mono text-xs text-muted">{p.error}</p>
              <div className="mt-3 flex gap-2">
                <Button onClick={() => window.location.reload()}>Retry</Button>
                {state.channel !== "live" && <Button variant="ghost" onClick={() => p.pickChannel("live")}>Load LIVE instead</Button>}
              </div>
            </div>
          ) : (
            <p className="font-mono text-sm text-muted">Loading game data…</p>
          )}
        </main>
      </TooltipProvider>
    );
  }

  const r = p as Ready;
  const nearYou = r.player ? r.located?.nearest[0] : undefined;
  const playerNear = nearYou ? `${formatDistance(nearYou.d)} from ${nearYou.place.name}` : undefined;
  const summary = r.hasResult && r.leg ? (
    <span className="text-fg/85">
      <b className={cn("font-medium", r.status === "full" ? "text-nominal-ink" : r.status === "partial" ? "text-warning-ink" : "text-critical-ink")}>{formatPercent(r.coverage)}</b>
      {" "}of {r.leg.routes.length} {r.leg.routes.length === 1 ? "route" : "routes"} → {r.leg.dest.name}
    </span>
  ) : undefined;

  const setupContent = (
    <>
      {setupTab === "scout" && <ScoutTab p={r} />}
      {setupTab === "route" && <RouteTab p={r} />}
      {setupTab === "ship" && <ShipTab p={r} />}
      {setupTab === "plans" && <PlansTab p={r} />}
    </>
  );
  // Built only when there is a position: every tab in here reads the active leg.
  const resultContent = r.hasResult ? (
    <>
      {resultTab === "details" && <SpotTab p={r} />}
      {resultTab === "fly" && <FlyTab p={r} />}
      {resultTab === "verify" && <VerifyTab p={r} />}
      {resultTab === "timing" && <TimingTab p={r} />}
    </>
  ) : null;

  const railTabs = SETUP_TABS.map((t) => (t.id === "plans" && r.plans.length > 0 ? { ...t, badge: r.plans.length } : t));
  // Docked: one rail carries both groups, and the panel shows whichever was picked last.
  const dockTabs: TabDef<SetupTab | ResultTab>[] = [...railTabs, ...RESULT_TABS.map((t, i) => ({ ...t, disabled: !r.hasResult, divide: i === 0 }))];
  const dockShowsResult = dockSide === "result" && r.hasResult;
  const dockValue = dockShowsResult ? resultTab : setupTab;
  const pickDockTab = (id: SetupTab | ResultTab) => {
    const setup = SETUP_TABS.find((t) => t.id === id);
    if (setup) {
      setSetupTab(setup.id);
      setDockSide("setup");
    } else {
      setResultTab(id as ResultTab);
      setDockSide("result");
    }
  };

  const mapArea = (
    <div className={cn("relative min-h-0 min-w-0 overflow-hidden bg-void bg-tactical-grid", layout === "stacked" && "h-[50vh] min-h-72")}>
      <MapView
        ref={r.map}
        bodies={r.bodies}
        legs={r.mapLegs}
        activeLeg={r.activeLeg}
        dampen={r.focusShip?.device.dampen ?? state.dampen}
        others={r.others}
        focusLabel={r.fleetOn && r.focusShip ? `${r.focus + 1} ${ROLE_LABEL[r.focusShip.role].toUpperCase()}` : undefined}
        showArmistice={state.careArmistice}
        showMonitored={state.careComms}
        player={r.player}
        playerNear={playerNear}
        approach={r.approach}
        fitKey={`${system.name}|${state.originIds.join(",")}|${state.destIds.join(",")}`}
        onPick={(body, anchor) => r.setMenu({ body, ...anchor })}
      />
      <div className="absolute top-2.5 left-3">
        <SegmentedControl
          aria-label="Star system"
          size="xs"
          className="bg-void/85 backdrop-blur-sm"
          value={system.name}
          onValueChange={r.pickSystem}
          options={(Array.isArray(universe.systems) ? universe.systems : []).map((s) => ({ value: s.name, label: s.name }))}
        />
      </div>
      <MapKey className="absolute top-2.5 right-3 flex flex-col" />
      <PickMenu p={r} />
    </div>
  );

  const railClass = cn(
    "flex gap-1 bg-void/80 p-1.5",
    layout === "stacked"
      ? "sticky top-[var(--hdr,3.5rem)] z-(--layer-hud) flex-row border-y border-line backdrop-blur-md"
      : "flex-col border-r border-line",
  );
  const orientation = layout === "stacked" ? "horizontal" : "vertical";
  const setupRail = <TabList name="setup" label="Plan setup" orientation={orientation} look="rail" tabs={railTabs} value={setupTab} onChange={setSetupTab} className={railClass} />;

  let body;
  if (layout === "docked") {
    body = (
      <div className={cn("grid grid-cols-[68px_clamp(320px,27vw,380px)_minmax(0,1fr)]", FILL)}>
        <TabList name="dock" label="Plan setup and result" orientation="vertical" look="rail" tabs={dockTabs} value={dockValue} onChange={pickDockTab} className={railClass} />
        <aside className={cn(PANEL, "border-r border-line")} aria-label="Plan">
          <Verdict p={r} className="shrink-0" />
          <TabPanel name="dock" id={dockValue} className={SCROLL}>
            {dockShowsResult ? resultContent : setupContent}
          </TabPanel>
        </aside>
        {mapArea}
      </div>
    );
  } else {
    const results = (
      <aside className={cn(PANEL, "relative", layout === "stacked" ? "overflow-visible border-b border-line" : "border-l border-line", layout !== "stacked" && (resultsOpen ? "w-[clamp(340px,20vw,420px)]" : "w-11"))} aria-label="Result">
        <Button
          size="icon"
          variant="ghost"
          className="absolute top-2 right-1.5 z-[2]"
          onClick={toggleResults}
          aria-expanded={resultsOpen}
          aria-label={resultsOpen ? "Hide result panel" : "Show result panel"}
          title={resultsOpen ? "Hide result panel" : "Show result panel"}
        >
          {resultsOpen ? <PanelRightClose aria-hidden className="h-4 w-4" /> : <PanelRightOpen aria-hidden className="h-4 w-4" />}
        </Button>
        {resultsOpen ? (
          <>
            <Verdict p={r} className="shrink-0 pr-12" />
            {r.hasResult && (
              <>
                <TabList name="result" label="Result" tabs={RESULT_TABS} value={resultTab} onChange={setResultTab} className="grid shrink-0 auto-cols-fr grid-flow-col border-b border-line" />
                <TabPanel name="result" id={resultTab} className={layout === "stacked" ? undefined : SCROLL}>
                  {resultContent}
                </TabPanel>
              </>
            )}
          </>
        ) : (
          layout === "stacked" && <div className="min-h-12" />
        )}
      </aside>
    );
    body = layout === "stacked" ? (
      <div className="flex flex-col pb-[var(--ftr,0px)]">
        {mapArea}
        {results}
        {setupRail}
        <aside className={cn(PANEL, "overflow-visible")} aria-label="Plan setup">
          <TabPanel name="setup" id={setupTab}>{setupContent}</TabPanel>
        </aside>
      </div>
    ) : (
      <div className={cn("grid grid-cols-[68px_clamp(320px,19vw,400px)_minmax(0,1fr)_auto]", FILL)}>
        {setupRail}
        <aside className={cn(PANEL, "border-r border-line")} aria-label="Plan setup">
          <TabPanel name="setup" id={setupTab} className={SCROLL}>{setupContent}</TabPanel>
        </aside>
        {mapArea}
        {results}
      </div>
    );
  }

  return (
    <TooltipProvider>
      <AppBar page="snares" title="Snares" version={version} summary={summary} actions={actions} />
      <main>{body}</main>
      <About open={about !== undefined} onOpenChange={(o) => setAbout(o ? "about" : undefined)} view={about ?? "about"} onView={setAbout}
        build={universe.build} extracted={universe.extracted} />
    </TooltipProvider>
  );
}
