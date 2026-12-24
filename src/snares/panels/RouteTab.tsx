// Route: where targets come from, where they go (with up to two route changes), turning places,
// best catch and departure spread.
import { X } from "lucide-react";
import { useState } from "react";

import { Button } from "../../ui/Button.tsx";
import { InsetPanel } from "../../ui/Card.tsx";
import { NumberField } from "../../ui/NumberField.tsx";
import { SegmentedControl } from "../../ui/SegmentedControl.tsx";
import { SliderRow } from "../../ui/Slider.tsx";
import { Tag } from "../../ui/Tag.tsx";
import { TextInput } from "../../ui/TextInput.tsx";
import { ChoiceCount, ChoiceDetail, ChoiceList, FieldLabel, KindDot, LinkButton, ListChoice, Note, PanelSection, RemoveButton, Row, Unit, Warn, BigOnly } from "../bits";
import { LocationPicker } from "../components/LocationPicker";
import { formatDistance, formatDuration, formatPercent } from "../lib/format";
import { parseShowLocation } from "../../shared/position/parse.ts";
import { markerRadius } from "../lib/markers";
import { clockTurn, fixFor, nearestMarker, TURN_PASTE_LIMIT, turnFrom, turnMiss, turnSpeed } from "../lib/spin";
import { length } from "../lib/vec";
import { SPREADS, type Ready } from "../usePlanner";

export function RouteTab({ p }: { p: Ready }) {
  const { state, update, bodies, origins, dests, allChips, setAllChips, carriers, turns, clocked, dampening, suggestions, describeCatch, skipGroups } = p;
  const addKind = (kind: "planet" | "jump") =>
    update({
      originIds: [...new Set([...state.originIds, ...bodies.filter((b) => b.kind === kind && b.id !== state.destIds[0]).map((b) => b.id)])],
    });
  const spreadValue = String(state.spread);
  /** What the last pasted reading did to each body's turn, by body id. */
  const [pasted, setPasted] = useState<Record<string, { set: boolean; miss: number } | undefined>>({});
  return (
    <PanelSection title="Route">
      <FieldLabel>Targets come from</FieldLabel>
      {origins.length > 0 && (
        <div className="mb-1.5 flex flex-wrap gap-1.5">
          {Array.isArray(origins) &&
            (allChips || origins.length <= 10 ? origins : origins.slice(0, 8)).map((o) => (
              <button
                key={o.id}
                type="button"
                title="Remove"
                aria-label={`Remove ${o.name}`}
                onClick={() => update({ originIds: state.originIds.filter((id) => id !== o.id) })}
                className="group inline-flex min-h-7 cursor-pointer items-center gap-1.5 rounded-md border border-line bg-elevated/70 px-2 text-xs text-fg hover:border-accent/60 pointer-coarse:min-h-11"
              >
                <KindDot kind={o.kind} />
                {o.name}
                <X aria-hidden className="h-3 w-3 text-muted group-hover:text-fg" />
              </button>
            ))}
          {origins.length > 10 && (
            <Button size="xs" variant="ghost" onClick={() => setAllChips((v) => !v)}>
              {allChips ? "show fewer" : `+${origins.length - 8} more`}
            </Button>
          )}
        </div>
      )}
      <LocationPicker
        bodies={bodies}
        exclude={[...state.originIds, state.destIds[0] ?? ""]}
        placeholder="Add an origin…"
        onPick={(b) => update({ originIds: [...state.originIds, b.id] })}
      />
      <div className="mt-1.5 flex flex-wrap gap-1">
        <Button size="xs" variant="ghost" onClick={() => addKind("planet")}>+ planets</Button>
        <Button size="xs" variant="ghost" onClick={() => addKind("jump")}>+ jump points</Button>
        <Button size="xs" variant="ghost" onClick={() => update({ originIds: [] })} disabled={state.originIds.length === 0}>clear</Button>
      </div>

      <FieldLabel>Heading to</FieldLabel>
      {Array.isArray(dests) &&
        dests.map((d, index) => (
          <div key={`${d.id}-${index}`} className="mb-1 flex min-h-8 items-center gap-2 rounded-lg border border-line bg-void/40 px-2">
            <span className="w-4 text-center font-mono text-xs text-muted">{dests.length > 1 ? index + 1 : "→"}</span>
            <KindDot kind={d.kind} />
            <span className="min-w-0 flex-1 truncate text-[13px] font-medium">{d.name}</span>
            {index < dests.length - 1 && <Tag tone="info">route change</Tag>}
            <RemoveButton label="Remove" onClick={() => update({ destIds: state.destIds.filter((_, i) => i !== index), activeLeg: 0 })} />
          </div>
        ))}
      {dests.length < 3 && (
        <LocationPicker
          bodies={bodies}
          exclude={[state.destIds[state.destIds.length - 1] ?? ""]}
          placeholder={dests.length === 0 ? "Pick the destination…" : "Then they re-route to… (optional)"}
          onPick={(b) => update({ destIds: [...state.destIds, b.id] })}
        />
      )}
      {dests.length > 1 && (
        <Row label="Drift after a drop-out" htmlFor="drift">
          <NumberField id="drift" className="w-24" min={0} step={10} value={Math.round(state.drift / 1000)}
            onValueChange={(v) => update({ drift: Math.max(0, Number(v) || 0) * 1000 })} />
          <Unit />
        </Row>
      )}

      {Array.isArray(carriers) && carriers.length > 0 && (
        // Folded away: the clock keeps the turns, so they need a look only to check or override one. Open when the
        // destination itself turns, where the card says which marker the jump stops at.
        <details className="group mt-3 rounded-lg border border-line bg-void/30" open={carriers.some((c) => c.places.some((pl) => dests.includes(pl) && pl.kind !== "marker")) || undefined}>
          <summary className="flex cursor-pointer select-none items-baseline gap-2 px-2.5 py-2 text-[13px] hover:text-fg">
            <span className="font-semibold text-fg">Turning bodies</span>
            <span className="min-w-0 flex-1 truncate text-xs text-muted">
              {carriers.length}: {carriers.map((c) => c.body.name).join(", ")}
            </span>
            <span className="shrink-0 text-xs text-muted group-open:hidden">
              {carriers.some((c) => state.turnFix[c.body.id] !== undefined) ? "some set by hand" : "on the clock"} · show
            </span>
            <span className="hidden shrink-0 text-xs text-muted group-open:inline">hide</span>
          </summary>
          <div className="px-2.5 pb-2.5">
      {carriers.map(({ body, places }) => {
          const inSpace = places.filter((pl) => !pl.on);
          const onGround = places.filter((pl) => pl.on);
          const degrees = Math.round((((turns[body.id] ?? 0) % 360) + 360) % 360);
          // Kept as degrees off the clock, so the body turns on from where it was put (see `withFix`).
          // The slider sets what is shown, which is the turn at the planner's last tick. A pasted reading is the
          // turn right now, so it is taken off the clock as it stands this instant (`now`): against the last
          // tick, up to 10 s old, it would stay ahead by that much for good (0.4° at Hurston, 7 km at Everus Harbor).
          const setTurn = (value: number, now = false) =>
            update({ turnFix: { ...state.turnFix, [body.id]: fixFor(value, now ? clockTurn(body, Date.now()) : clocked[body.id]) } });
          // By hand (slider or pasted reading) or from the clock.
          const fix = state.turnFix[body.id];
          const byHand = fix !== undefined;
          const onClock = clocked[body.id] !== undefined;
          const followClock = () => {
            const rest = { ...state.turnFix };
            delete rest[body.id];
            update({ turnFix: rest });
            setPasted((was) => ({ ...was, [body.id]: undefined }));
          };
          // A marker picked as the destination is its own stop: no other marker to point to. (A far jump to it
          // still stops on the planet's arrival sphere first, see `stopOverOf`.)
          const stopsFor = places.find((pl) => dests.includes(pl) && pl.kind !== "marker");
          const stop = stopsFor ? nearestMarker(stopsFor, body, bodies) : undefined;
          return (
            <InsetPanel key={body.id} className="mt-3">
              <h3 className="m-0 text-[13px] font-semibold text-fg">{body.name} turns</h3>
              <Note>
                Once every {formatDuration((body.spin ?? 0) * 3600)}, and {places.map((pl) => pl.name).join(", ")} with it
                {inSpace.length > 0 && `: ${inSpace.map((pl) => `${pl.name} at ${formatDistance(turnSpeed(pl, body) * 60)} a minute`).join(", ")}`}.{" "}
                {onClock && !byHand
                  ? `Now at ${degrees}°, worked out from the clock. Nothing to enter.`
                  : onClock
                    ? `The turn is set by hand, ${Math.abs(fix ?? 0).toFixed(2)}° ${(fix ?? 0) < 0 ? "behind" : "ahead of"} the clock, and turns on with it from there. `
                    : byHand
                      ? "The turn is set by hand. The game files give the rate, not where the turn is right now."
                      : "The game files give the rate, not where the turn is right now."}
                {onClock && byHand && <LinkButton onClick={followClock}>Follow the clock again</LinkButton>}
              </Note>
              {inSpace.length > 0 && (
                // Folded while the clock gives the turn: nothing is asked for. Open when there is no clock or a turn is set by hand.
                <details className="mt-1.5 text-xs text-muted" open={!onClock || byHand}>
                  <summary className="cursor-pointer">{onClock ? "Correct the turn by hand" : "Set the turn"}</summary>
                  {onClock && (
                    <Note>
                      Only if stops land off. The clock matched jump stops at Hurston, Crusader, Arial and Aberdeen to about 0.1°; other bodies are
                      unchecked.
                    </Note>
                  )}
                  <div className="mt-2">
                    <SliderRow label="Turn" value={degrees} min={0} max={359} step={1} fmt={(v) => `${Math.round(v)}°`} onChange={setTurn} />
                  </div>
                  <TextInput
                    className="mt-1.5 w-full"
                    size="sm"
                    aria-label={`Paste /showlocation while at ${inSpace[0].name}`}
                    placeholder={`Docked at ${inSpace[0].name}, or within 2 km? Paste /showlocation`}
                    onChange={(e) => {
                      const at = parseShowLocation(e.target.value);
                      const found = at ? turnFrom(at, inSpace[0], body) : undefined;
                      if (!at || found === undefined) {
                        setPasted((was) => ({ ...was, [body.id]: undefined }));
                        return;
                      }
                      const miss = turnMiss(at, inSpace[0], body);
                      const set = miss <= TURN_PASTE_LIMIT;
                      if (set) setTurn(found, true);
                      setPasted((was) => ({ ...was, [body.id]: { set, miss } }));
                    }}
                  />
                  {pasted[body.id] && !pasted[body.id]!.set && (
                    <Warn>
                      That reading is at least {formatDistance(pasted[body.id]!.miss)} from {inSpace[0].name}. A jump ends 24 km out; fly in or
                      dock, then paste. The turn was not changed.
                    </Warn>
                  )}
                  {pasted[body.id]?.set &&
                    (() => {
                      const local = inSpace[0].local ?? [0, 0, 0];
                      const ring = Math.hypot(local[0], local[1]);
                      const radians = ring > 0 ? Math.max(pasted[body.id]!.miss, 1_000) / ring : 0;
                      return (
                        <Note>
                          Turn set from that reading, good to about ±{((radians * 180) / Math.PI).toFixed(2)}°, ±
                          {formatDistance(radians * markerRadius(body))} at {body.name}'s markers. That counts only how far the reading is off{" "}
                          {inSpace[0].name}'s circle; a reading ahead of or behind it along that circle passes the check and is off by as much.
                        </Note>
                      );
                    })()}
                </details>
              )}
              {onGround.length > 0 && (
                <Note>
                  {onGround.map((pl) => pl.name).join(", ")} {onGround.length === 1 ? "is" : "are"} on the ground. The plan aims at {body.name}'s
                  centre; real traffic aims at the place itself, up to {formatDistance(Math.max(...onGround.map((pl) => length(pl.local ?? [0, 0, 0]))))} off
                  that line near {body.name} and moving {formatDistance(Math.max(...onGround.map((pl) => turnSpeed(pl, body))) * 60)} a minute. So a
                  spot close to {body.name} is a rough one. For a spot that holds, catch at the marker the jump stops at.
                </Note>
              )}
              {stopsFor && stop && (
                <>
                  <Note>
                    When {stopsFor.name} is on the far side, the jump stops at an orbital marker first. Nearest is {stop.name};{" "}
                    {stop.rides ? `it turns with ${body.name} too.` : `it sits over the pole and does not turn.`}
                  </Note>
                  <div className="mt-1.5 flex items-center gap-2 text-xs">
                    <KindDot kind="marker" />
                    <span className="min-w-0 flex-1 truncate text-fg">{stop.name}</span>
                    <LinkButton onClick={() => update({ destIds: [stop.id], activeLeg: 0 })}>catch it there</LinkButton>
                  </div>
                </>
              )}
            </InsetPanel>
          );
        })}
          </div>
        </details>
      )}

      {(() => {
        // A fix kept for a body this route does not show still moves its places for the map, the scout and the
        // hits: say so, rather than pin it out of sight.
        const shown = new Set(carriers.map((c) => c.body.id));
        const unseen = Object.keys(state.turnFix).filter((id) => !shown.has(id));
        if (unseen.length === 0) return null;
        return (
          <Note>
            Turn set by hand for {unseen.map((id) => p.byId.get(id)?.name ?? id).join(", ")}, not on this route; the map, the scout and the hits
            use it.{" "}
            <LinkButton
              onClick={() => {
                const rest = { ...state.turnFix };
                for (const id of unseen) delete rest[id];
                update({ turnFix: rest });
              }}
            >
              Follow the clock again
            </LinkButton>
          </Note>
        );
      })()}

      {dests.length > 0 && (
        <div className="mt-3.5">
          <Button variant="primary" className="w-full" onClick={p.findCatches}>
            Find the best catch into {dests[0].name}
          </Button>
          <div className="mt-2">
            <BigOnly on={p.bigOnly} set={p.setBigOnly} />
          </div>
          <Note>
            Don't know where targets come from? This picks the origins for you: the largest sets of places a single
            {dampening ? " dampener position holds" : " snare position covers"} in full.
            {skipGroups.length > 0 && " Narrowed in Scout: some kinds of place are left out."}
            {p.bigOnly && " Small places are left out."}
          </Note>
          {suggestions && suggestions.length === 0 && (
            <Warn>No clear route into {dests[0].name} can be covered with this {dampening ? "dampener" : "snare"}.</Warn>
          )}
          {suggestions && suggestions.length > 0 && (
            <ChoiceList>
              {suggestions.map((c, index) => {
                const text = describeCatch(c);
                const on = c.originIds.length === state.originIds.length && c.originIds.every((id) => state.originIds.includes(id));
                return (
                  <ListChoice key={index} on={on} onClick={() => update({ originIds: c.originIds, activeLeg: 0 })}
                    line={<>{text.title}<ChoiceCount>weight {text.weight}</ChoiceCount></>}>
                    <ChoiceDetail>
                      {text.names} ·{" "}
                      {dampening ? (
                        <><b>{formatDistance(c.margin)}</b> of range to spare</>
                      ) : (
                        <>snare up to <b>{formatDistance(c.maxDistance)}</b> out</>
                      )}
                    </ChoiceDetail>
                  </ListChoice>
                );
              })}
            </ChoiceList>
          )}
        </div>
      )}

      <FieldLabel title="How far from an origin's centre a target may start its jump">Departure spread</FieldLabel>
      <SegmentedControl
        aria-label="Departure spread"
        fullWidth
        value={spreadValue}
        onValueChange={(v) => {
          const picked = SPREADS.find((o) => String(o.value) === v);
          if (picked) update({ spread: picked.value });
        }}
        options={SPREADS.map((o) => ({ value: String(o.value), label: o.label }))}
      />
      <Note>
        {state.spread === "auto"
          ? "Auto: anywhere in orbit around a planet or moon (cities and outposts count as their body), within 10 km of a station."
          : state.spread === "exact"
            ? "Exact: every target leaves from the dead centre of its origin."
            : `Targets leave from within ${formatDistance(state.spread)} of each origin.`}
      </Note>
    </PanelSection>
  );
}
