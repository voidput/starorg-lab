// Scout: rank every destination in the system, set priorities, and "a snare right here".
import { Button } from "../../ui/Button.tsx";
import { NumberField } from "../../ui/NumberField.tsx";
import { SegmentedControl } from "../../ui/SegmentedControl.tsx";
import { Tag } from "../../ui/Tag.tsx";
import {
  ChoiceCount, ChoiceDetail, ChoiceList, FieldLabel, KindDot, ListChoice, Note, PanelSection, PasteBox, RemoveButton, ShowLocationCommand, Warn,
} from "../bits";
import { LocationPicker } from "../components/LocationPicker";
import { formatDistance, formatPercent } from "../lib/format";
import { groupOf, PLACE_GROUPS } from "../lib/plan";
import { EASE, type Ready } from "../usePlanner";

export function ScoutTab({ p }: { p: Ready }) {
  const { system, state, update, bodies, byId, dampening, scanned, skipGroups, setSkipGroups, ease, setEase, easeHalf, describeCatch, hits } = p;
  const scanning = !!scanned && scanned.done < scanned.total;
  return (
    <>
      <PanelSection title={`Scout ${system.name}`}>
        <Button variant="primary" className="w-full" onClick={p.runScan} disabled={scanning}>
          {scanning ? `Scanning… ${scanned.done} / ${scanned.total}` : `Find the best ${dampening ? "dampening" : "snare"} spots in ${system.name}`}
        </Button>
        <Note>
          Checks every destination in the system and ranks the spots where one {dampening ? "dampener" : "snare"} takes
          the most traffic. Uses your ship and departure spread.
        </Note>
        <FieldLabel title="Only traffic between the kinds of place switched on is counted">Count traffic between</FieldLabel>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Kinds of place to count">
          {PLACE_GROUPS.filter((g) => bodies.some((b) => !b.on && !b.hidden && b.kind !== "star" && b.kind !== "marker" && groupOf(b) === g.id)).map((g) => {
            const on = !skipGroups.includes(g.id);
            return (
              <Button key={g.id} size="xs" active={on} onClick={() => setSkipGroups(on ? [...skipGroups, g.id] : skipGroups.filter((x) => x !== g.id))}>
                {g.label}
              </Button>
            );
          })}
        </div>
        <div className="mt-1.5 flex flex-wrap gap-1">
          <Button size="xs" variant="ghost" onClick={() => setSkipGroups([])} disabled={skipGroups.length === 0}>all</Button>
          <Button size="xs" variant="ghost" onClick={() => setSkipGroups(PLACE_GROUPS.map((g) => g.id).filter((id) => id !== "planet"))}>planets only</Button>
          <Button size="xs" variant="ghost" onClick={() => setSkipGroups(PLACE_GROUPS.map((g) => g.id).filter((id) => id !== "station" && id !== "jump"))}>
            stations + gateways
          </Button>
        </div>
        <FieldLabel title="Mark a spot down by how far out from its destination you have to fly">Easy to reach</FieldLabel>
        <SegmentedControl
          aria-label="Easy to reach"
          fullWidth
          value={String(ease)}
          onValueChange={(v) => setEase(Number(v))}
          options={EASE.map((option, index) => ({ value: String(index), label: option.label, title: option.title }))}
        />
        <Note>
          {easeHalf > 0
            ? `A spot ${formatDistance(easeHalf)} out from its destination scores half, and less the farther out it sits. Where on its corridor a spot sits follows the placement slider.`
            : "Spots are ranked by traffic alone. Each result still says how to fly out to it."}
        </Note>
        {skipGroups.length > 0 && (
          <Note>
            Left out: {PLACE_GROUPS.filter((g) => skipGroups.includes(g.id)).map((g) => g.label.toLowerCase()).join(", ")}. They are skipped
            as destinations here and as origins in both searches.
          </Note>
        )}
        <Note>
          Weighting. Hot: city planet 10, refinery station 9, full-service hub 8, gateway into a live system 7.
          Lesser: other serviced station 4, planet 3, moon 2. Cold: gateway to a system not in the game 0.5, comm array
          or asteroid base 0.25. A spot scores its origins' weights times the destination's.
        </Note>
        <FieldLabel title="Raise a place for an event or hotspot, or set 0 to ignore it">Priorities</FieldLabel>
        {Object.keys(state.weights).length === 0 && (
          <Note className="mt-0">
            Event on, or a hotspot you want to hunt? Give a place its own weight and both searches favour spots that catch
            traffic from it. 0 ignores a place.
          </Note>
        )}
        {Object.entries(state.weights).map(([id, weight]) => {
          const body = byId.get(id);
          if (!body) return null;
          return (
            <div key={id} className="mt-1.5 flex min-h-8 items-center gap-2">
              <KindDot kind={body.kind} />
              <span className="min-w-0 flex-1 truncate text-[13px]">
                {body.name}
                <span className="text-xs text-muted"> normally {body.weight ?? 1}</span>
              </span>
              <NumberField
                className="w-20"
                size="sm"
                min={0}
                step={5}
                aria-label={`Weight for ${body.name}`}
                value={weight}
                onValueChange={(v) => update({ weights: { ...state.weights, [id]: Math.max(0, Number(v) || 0) } })}
              />
              <RemoveButton label="Back to normal weight" onClick={() => update({ weights: Object.fromEntries(Object.entries(state.weights).filter(([k]) => k !== id)) })} />
            </div>
          );
        })}
        <LocationPicker
          bodies={bodies}
          exclude={Object.keys(state.weights)}
          placeholder="Prioritise a place…"
          onPick={(b) => update({ weights: { ...state.weights, [b.id]: Math.max(50, (b.weight ?? 1) * 5) } })}
        />

        {scanned && scanned.done >= scanned.total && scanned.results.length === 0 && <Warn>Nothing in {system.name} can be covered with this ship.</Warn>}
        {scanned && scanned.results.length > 0 && (
          <ChoiceList>
            {scanned.results.map(({ destId, best, watched, reach, value }, index) => {
              const dest = byId.get(destId);
              if (!dest) return null;
              const text = describeCatch(best);
              const on =
                state.destIds.length === 1 &&
                state.destIds[0] === destId &&
                best.originIds.length === state.originIds.length &&
                best.originIds.every((id) => state.originIds.includes(id));
              return (
                <ListChoice
                  key={destId}
                  on={on}
                  onClick={() => update({ destIds: [destId], originIds: best.originIds, activeLeg: 0 })}
                  line={
                    <>
                      <span className="inline-flex h-5 min-w-5 items-center justify-center rounded bg-elevated px-1 font-mono text-[11px] text-fg">{index + 1}</span>
                      {dest.name}
                      {state.careComms && <Tag tone={watched ? "warning" : "nominal"}>{watched ? "watched" : "dark"}</Tag>}
                      <ChoiceCount>weight {Math.round(value)}</ChoiceCount>
                    </>
                  }
                >
                  <ChoiceDetail>{text.title}: {text.names}</ChoiceDetail>
                  <ChoiceDetail>
                    {!reach ? (
                      `No marker to fly toward from ${dest.name}.`
                    ) : (
                      <>
                        Get there: from {dest.name} fly <b>{formatDistance(reach.distance)}</b> toward {reach.toward}
                        {reach.miss > 500 ? `, ${formatDistance(reach.miss)} off that line` : ", dead on"}
                      </>
                    )}
                  </ChoiceDetail>
                </ListChoice>
              );
            })}
          </ChoiceList>
        )}
      </PanelSection>
      <PanelSection title="A snare right here">
        <Note className="mt-0">
          Type <ShowLocationCommand copied={p.copied === "command"} onCopy={() => p.copy("command", "/showlocation")} /> in game chat and paste the result to see what a{" "}
          {formatDistance(state.radius)} snare at that spot pulls out of quantum.
        </Note>
        <PasteBox value={p.locationText} onChange={p.setLocationText} />
        {p.locationText.trim() !== "" && !p.player && <Warn>No coordinates found in that text.</Warn>}
        {hits && hits.length === 0 && (
          <Warn>No route in {system.name} crosses a snare there. Coordinates are read as {system.name}'s; pick the system you are in.</Warn>
        )}
        {hits && hits.length > 0 && (
          <>
            <Note>
              Traffic into {hits.length} {hits.length === 1 ? "place" : "places"} crosses this spot. Pick one to plan it.
            </Note>
            <ChoiceList>
              {hits.slice(0, 12).map(({ dest, routes }) => {
                const full = routes.filter((r) => r.coverage >= 0.999);
                const part = routes.filter((r) => r.coverage < 0.999);
                const on =
                  state.destIds.length === 1 &&
                  state.destIds[0] === dest.id &&
                  routes.length === state.originIds.length &&
                  routes.every((r) => state.originIds.includes(r.origin.id));
                return (
                  <ListChoice
                    key={dest.id}
                    on={on}
                    title={`Plan the catch into ${dest.name} from these origins`}
                    onClick={() => update({ destIds: [dest.id], originIds: routes.map((r) => r.origin.id), activeLeg: 0 })}
                    line={
                      <>
                        <span className="text-accent-300">→</span> {dest.name}
                        <ChoiceCount>
                          {full.length > 0 ? `${full.length} in full` : ""}
                          {full.length > 0 && part.length > 0 ? ", " : ""}
                          {part.length > 0 ? `${part.length} in part` : ""}
                        </ChoiceCount>
                      </>
                    }
                  >
                    <ChoiceDetail>
                      from{" "}
                      {[
                        ...full.slice(0, 6).map((r) => r.origin.name),
                        ...part.slice(0, Math.max(0, 6 - full.length)).map((r) => `${r.origin.name} ${formatPercent(r.coverage)}`),
                      ].join(", ")}
                      {routes.length > 6 ? `, +${routes.length - 6} more` : ""}
                    </ChoiceDetail>
                  </ListChoice>
                );
              })}
            </ChoiceList>
            {hits.length > 12 && <Note>And {hits.length - 12} more with less traffic.</Note>}
          </>
        )}
      </PanelSection>
    </>
  );
}
