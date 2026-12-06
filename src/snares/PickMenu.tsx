// What a click on a place on the map offers: add it as an origin, or plan into it.
import { Button } from "../ui/Button.tsx";
import { KindDot } from "./bits";
import { formatDistance } from "./lib/format";
import { arrivalOf, spreadOf } from "./lib/plan";
import type { Ready } from "./usePlanner";

export function PickMenu({ p }: { p: Ready }) {
  const { menu, setMenu, state, update } = p;
  if (!menu) return null;
  return (
    <div
      role="dialog"
      aria-label={menu.body.name}
      className="absolute z-10 grid min-w-48 translate-x-3 translate-y-3 gap-1.5 rounded-lg border border-accent/40 bg-elevated/95 p-2.5 shadow-2xl backdrop-blur-md"
      style={{ left: menu.x, top: menu.y }}
      onKeyDown={(e) => {
        if (e.key === "Escape") setMenu(undefined);
      }}
    >
      <div className="flex items-center gap-2 text-[13px] font-semibold text-fg">
        <KindDot kind={menu.body.kind} />
        {menu.body.name}
      </div>
      <div className="mb-0.5 font-mono text-[11px] text-muted">
        arrival {formatDistance(arrivalOf(menu.body))} · auto spread {formatDistance(spreadOf(menu.body, "auto"))}
      </div>
      <Button
        size="xs"
        disabled={state.originIds.includes(menu.body.id)}
        onClick={() => {
          update({ originIds: [...state.originIds, menu.body.id] });
          setMenu(undefined);
        }}
      >
        Add as origin
      </Button>
      <Button
        size="xs"
        variant="primary"
        onClick={() => {
          update({ destIds: [menu.body.id], originIds: state.originIds.filter((id) => id !== menu.body.id), activeLeg: 0 });
          setMenu(undefined);
        }}
      >
        Set as destination
      </Button>
      <Button size="xs" variant="ghost" onClick={() => setMenu(undefined)}>Close</Button>
    </div>
  );
}
