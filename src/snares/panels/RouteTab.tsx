// Route: where targets come from, where they go (with up to two route changes), turning places,
// best catch and departure spread.
import { X } from "lucide-react";

import { Button } from "../../ui/Button.tsx";
import { InsetPanel } from "../../ui/Card.tsx";
import { NumberField } from "../../ui/NumberField.tsx";
import { SegmentedControl } from "../../ui/SegmentedControl.tsx";
import { SliderRow } from "../../ui/Slider.tsx";
import { Tag } from "../../ui/Tag.tsx";
import { TextInput } from "../../ui/TextInput.tsx";
import { ChoiceCount, ChoiceDetail, ChoiceList, FieldLabel, KindDot, LinkButton, ListChoice, Note, PanelSection, RemoveButton, Row, Unit, Warn } from "../bits";
import { LocationPicker } from "../components/LocationPicker";
import { formatDistance, formatDuration, formatPercent } from "../lib/format";
import { parseShowLocation } from "../../shared/position/parse.ts";
import { lastStops, turnFrom, turnSpeed } from "../lib/spin";
import { length } from "../lib/vec";
import { SPREADS, type Ready } from "../usePlanner";

export function RouteTab({ p }: { p: Ready }) {
  const { state, update, bodies, origins, dests, allChips, setAllChips, carriers, dampening, suggestions, describeCatch, skipGroups } = p;
  const addKind = (kind: "planet" | "jump") =>
    update({
      originIds: [...new Set([...state.originIds, ...bodies.filter((b) => b.kind === kind && b.id !== state.destIds[0]).map((b) => b.id)])],
    });
  const spreadValue = String(state.spread);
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

      {Array.isArray(carriers) &&
        carriers.map(({ body, places }) => {
          const inSpace = places.filter((pl) => !pl.on);
          const onGround = places.filter((pl) => pl.on);
          const degrees = Math.round((((state.turns[body.id] ?? 0) % 360) + 360) % 360);
          const setTurn = (value: number) => update({ turns: { ...state.turns, [body.id]: value } });
          const stopsFor = places.find((pl) => dests.includes(pl));
          const stops = stopsFor ? lastStops(stopsFor, body, bodies) : [];
          return (
            <InsetPanel key={body.id} className="mt-3">
              <h3 className="m-0 text-[13px] font-semibold text-fg">{body.name} turns</h3>
              <Note>
                Once every {formatDuration((body.spin ?? 0) * 3600)}, and {places.map((pl) => pl.name).join(", ")} with it
                {inSpace.length > 0 && `: ${inSpace.map((pl) => `${pl.name} at ${formatDistance(turnSpeed(pl, body) * 60)} a minute`).join(", ")}`}. The game
                files give the rate, not where the turn is right now.
              </Note>
              {inSpace.length > 0 && (
                <>
                  <div className="mt-2">
                    <SliderRow label="Turn" value={degrees} min={0} max={359} step={1} fmt={(v) => `${Math.round(v)}°`} onChange={setTurn} />
                  </div>
                  <TextInput
                    className="mt-1.5 w-full"
                    size="sm"
                    aria-label={`Paste /showlocation while at ${inSpace[0].name}`}
                    placeholder={`At ${inSpace[0].name}? Paste /showlocation to set the turn`}
                    onChange={(e) => {
                      const at = parseShowLocation(e.target.value);
                      const found = at ? turnFrom(at, inSpace[0], body) : undefined;
                      if (found !== undefined) setTurn(found);
                    }}
                  />
                </>
              )}
              {onGround.length > 0 && (
                <Note>
                  {onGround.map((pl) => pl.name).join(", ")} {onGround.length === 1 ? "is" : "are"} on the ground. The plan aims at {body.name}'s
                  centre; real traffic aims at the place itself, up to {formatDistance(Math.max(...onGround.map((pl) => length(pl.local ?? [0, 0, 0]))))} off
                  that line near {body.name} and moving {formatDistance(Math.max(...onGround.map((pl) => turnSpeed(pl, body))) * 60)} a minute. So a
                  spot close to {body.name} is a rough one. For a spot that holds, catch at the marker the jump stops at.
                </Note>
              )}
              {stopsFor && stops.length > 0 && (
                <>
                  <Note>When {stopsFor.name} is on the far side, the jump stops at the nearest orbital marker first:</Note>
                  <ul className="m-0 mt-1.5 grid list-none gap-1 p-0">
                    {stops.map(({ marker, share }) => (
                      <li key={marker.id} className="flex items-center gap-2 text-xs">
                        <KindDot kind="marker" />
                        <span className="min-w-0 flex-1 truncate text-fg">{marker.name}</span>
                        <span className="font-mono text-muted">{share >= 0.995 ? "always" : `${formatPercent(share)} of a turn`}</span>
                        <LinkButton onClick={() => update({ destIds: [marker.id], activeLeg: 0 })}>catch it there</LinkButton>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </InsetPanel>
          );
        })}

      {dests.length > 0 && (
        <div className="mt-3.5">
          <Button variant="primary" className="w-full" onClick={p.findCatches}>
            Find the best catch into {dests[0].name}
          </Button>
          <Note>
            Don't know where targets come from? This picks the origins for you: the largest sets of places a single
            {dampening ? " dampener position holds" : " snare position covers"} in full.
            {skipGroups.length > 0 && " Narrowed in Scout: some kinds of place are left out."}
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
