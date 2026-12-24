// Ship: the interdictor and its radii, snare or dampen, the fleet, and the law checks.
import { Plus } from "lucide-react";
import type { ReactNode } from "react";

import { Button } from "../../ui/Button.tsx";
import { NumberField } from "../../ui/NumberField.tsx";
import { SegmentedControl } from "../../ui/SegmentedControl.tsx";
import { Select } from "../../ui/Select.tsx";
import { Switch } from "../../ui/Switch.tsx";
import { FieldLabel, Note, PanelSection, RemoveButton, Row, Unit } from "../bits";
import { formatDistance } from "../lib/format";
import { MAX_FLEET, type FleetRole } from "../lib/share";
import { ROLE_OPTIONS, type Ready } from "../usePlanner";

/** Two-line segment label: what it is, over what it does. */
const TwoLine = ({ name, what }: { name: string; what: string }) => (
  <span className="flex flex-col items-center py-1 leading-tight">
    <span>{name}</span>
    <span className="text-[10px] font-medium opacity-80">{what}</span>
  </span>
);

/** Switch label with a line of explanation under it. */
const Explained = ({ title, children }: { title: string; children: ReactNode }) => (
  <span className="block">
    {title}
    <small className="mt-0.5 block text-xs leading-snug text-muted">{children}</small>
  </span>
);

export function ShipTab({ p }: { p: Ready }) {
  const { universe, state, update, ship, dampening, stock, activeLeg, monitorReach, addShip } = p;
  const interdictors = Array.isArray(universe.interdictors) ? universe.interdictors : [];
  return (
    <>
      <PanelSection title="Your ship">
        <Row label="Interdictor" htmlFor="ship" className="mt-0">
          <Select
            id="ship"
            className="w-56 max-w-full"
            value={state.ship ?? ""}
            onValueChange={(v) => {
              const picked = universe.interdictors.find((i) => i.id === v);
              if (!picked) return update({ ship: undefined });
              update({
                ship: picked.id,
                radius: picked.snareRadius || state.radius,
                dampen: picked.dampenRange,
                // A ship with no snare can only dampen.
                mode: picked.snareRadius ? state.mode : "dampen",
                myDrive: universe.drives.some((d) => d.id === picked.drive) ? picked.drive : state.myDrive,
              });
            }}
            options={[
              ...interdictors.map((i) => ({
                value: i.id,
                label: `${i.name} · ${i.snareRadius ? `snare ${formatDistance(i.snareRadius)}` : `dampener ${formatDistance(i.dampenRange)}`}`,
                short: i.name,
              })),
              { value: "", label: "Custom" },
            ]}
          />
        </Row>

        <FieldLabel>Plan for</FieldLabel>
        <SegmentedControl
          aria-label="Plan for"
          fullWidth
          value={dampening ? "dampen" : "snare"}
          onValueChange={(v) => (v === "snare" ? update({ mode: "snare" }) : update({ mode: "dampen", activeLeg }))}
          options={[
            {
              value: "snare",
              label: <TwoLine name="Snare" what="pull from quantum" />,
              disabled: !!ship && ship.snareRadius === 0,
              title: ship && ship.snareRadius === 0 ? `${ship.name} has no snare` : undefined,
            },
            { value: "dampen", label: <TwoLine name="Dampen" what="hold at arrival" /> },
          ]}
        />
        <Note>
          {dampening
            ? "A dampener pulls nothing out of quantum. It stops ships inside its range from spooling, so the plan is where to wait so targets drop out next to you and cannot leave."
            : "A snare pulls every ship whose quantum path crosses its sphere out of quantum, so the plan is where on the routes to wait."}
        </Note>

        {!(ship && ship.snareRadius === 0) && (
          <Row label="Snare radius" htmlFor="radius">
            <NumberField id="radius" className="w-24" min={0.1} step={1} value={Math.round(state.radius / 100) / 10}
              onValueChange={(v) => update({ radius: Math.max(0.1, Number(v) || 0) * 1000 })} />
            <Unit />
          </Row>
        )}
        <Row label="Dampener range" htmlFor="dampen">
          <NumberField id="dampen" className="w-24" min={0.1} step={0.25} value={Math.round(state.dampen / 10) / 100}
            onValueChange={(v) => update({ dampen: Math.max(0.1, Number(v) || 0) * 1000 })} />
          <Unit />
        </Row>
        {ship && (
          <Note>
            <span className="font-mono text-fg/85">{ship.device}</span>
            {stock ? " as the game files have it" : " — values changed from the game files"}: {ship.chargeTime}s to charge; an unused
            charge drains in {ship.dischargeTime}s.
            {ship.activationTime !== undefined && ship.fireTime !== undefined && (
              <>
                {" "}
                {ship.activationTime}s to activate, {ship.fireTime}s fire sequence (game files; the order they run in is inferred). How long
                the net stays up is in no file: unknown.
              </>
            )}
            {ship.snareGreenZone !== undefined && ship.dampenGreenZone !== undefined && (
              <>
                {" "}
                Switched off within {formatDistance(ship.snareGreenZone)} (snare) and {formatDistance(ship.dampenGreenZone)} (dampener) of an
                armistice zone (game files).
              </>
            )}
            {ship.snareRadius === 0 && " No snare: it cannot pull ships out of quantum."}
          </Note>
        )}
      </PanelSection>
      <PanelSection title="Fleet">
        <Note className="mt-0">More than one ship? Add them and each gets its own spot. Ship 1 is yours, above.</Note>
        {state.fleet.map((member, i) => (
          <div key={i} className="mt-2 grid grid-cols-[1.5rem_minmax(0,1fr)_minmax(0,1fr)_auto] items-center gap-1.5">
            <span className="inline-flex h-6 w-6 items-center justify-center rounded bg-elevated font-mono text-xs text-fg">{i + 2}</span>
            <Select
              size="sm"
              aria-label={`Ship ${i + 2} role`}
              value={member.role}
              onValueChange={(v) => update({ fleet: state.fleet.map((m, j) => (j === i ? { ...m, role: v as FleetRole } : m)) })}
              options={ROLE_OPTIONS.map((r) => ({ value: r.value, label: r.label }))}
            />
            <Select
              size="sm"
              aria-label={`Ship ${i + 2} interdictor`}
              value={member.ship ?? ""}
              onValueChange={(v) => update({ fleet: state.fleet.map((m, j) => (j === i ? { ...m, ship: v || undefined } : m)) })}
              options={[{ value: "", label: "Same as ship 1" }, ...interdictors.map((x) => ({ value: x.id, label: x.name }))]}
            />
            <RemoveButton label={`Remove ship ${i + 2}`} onClick={() => update({ fleet: state.fleet.filter((_, j) => j !== i) })} />
          </div>
        ))}
        <div className="mt-2 flex flex-wrap gap-1.5">
          {ROLE_OPTIONS.map((r) => (
            <Button key={r.value} size="xs" icon={<Plus aria-hidden className="h-3 w-3" />} disabled={state.fleet.length >= MAX_FLEET} onClick={() => addShip(r.value)}>
              {r.label.toLowerCase()}
            </Button>
          ))}
        </div>
        <Note>
          <b>Split</b>: another net, when one spot cannot cover every route. <b>Hold</b>: a dampener where a net's catch
          comes to rest, so it cannot spool away. <b>Backstop</b>: a second net behind another, nearer the destination.
          {dampening ? " While dampening, every extra ship is another dampener on the arrivals." : ""}
        </Note>
      </PanelSection>
      <PanelSection title="Law">
        <Switch
          label={<Explained title="Keep clear of armistice zones">A target pulled out beside one just flies in and is safe.</Explained>}
          checked={state.careArmistice}
          onCheckedChange={(v) => update({ careArmistice: v })}
        />
        {state.careArmistice && (
          <Row label="Stand-off from the zone" htmlFor="standoff" className="mt-0.5">
            <NumberField id="standoff" className="w-24" min={0} step={5} value={Math.round(state.standoff / 1000)}
              onValueChange={(v) => update({ standoff: Math.max(0, Number(v) || 0) * 1000 })} />
            <Unit />
          </Row>
        )}
        <Switch
          label={
            <Explained title="Avoid monitored space">
              Comm arrays and stations see crime within {formatDistance(monitorReach)}, except inside a jammer's dead zone (Grim HEX).
              The scout marks watched spots down.
            </Explained>
          }
          checked={state.careComms}
          onCheckedChange={(v) => update({ careComms: v })}
        />
      </PanelSection>
    </>
  );
}
