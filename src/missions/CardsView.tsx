// Cards view: one card per contract (or per set of variants), grouped as chosen, windowed (kit WindowedList: a line
// is a group head or a row of cards). ArrowUp / ArrowDown / Page / Home / End move between lines, ArrowLeft /
// ArrowRight between the cards of a line; Enter opens the detail.
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode, type RefObject } from "react";
import { GroupHeader, WindowedList, type ListGroup, type ListHandle, type ListItem } from "../ui/index.ts";
import { cardRows, entryHas, type CardItem, type Entry, type GroupStat } from "./model.ts";
import { CARD_H, ContractCard, GroupStatText } from "./ViewParts.tsx";

const MIN_CARD = 290;
const GAP = 10;
const HEAD_H = 40;

export function CardsView({ items, q, sel, onOpen, onToggleGroup, listRef, resetKey, reveal, empty, height, via }: {
  items: ListItem<Entry, GroupStat>[];
  q: string;
  sel: string;
  onOpen: (id: string) => void;
  onToggleGroup: (id: string) => void;
  listRef: RefObject<ListHandle | null>;
  resetKey: string;
  reveal: string | null;
  empty: ReactNode;
  height: string;
  via?: (v: Entry["v"]) => string | null;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    setWidth(el.clientWidth);
    return () => ro.disconnect();
  }, []);
  const per = Math.max(1, Math.min(4, Math.floor((width - 16 + GAP) / (MIN_CARD + GAP)) || 1));
  const lines = useMemo(() => cardRows(items, per), [items, per]);

  const did = useRef<string | null>(null);
  useEffect(() => {
    if (!reveal || did.current === `${reveal}|${per}`) return;
    const line = lines.find((x) => x.kind === "cards" && x.entries.some((e) => e.key === reveal));
    if (!line) return;
    did.current = `${reveal}|${per}`;
    requestAnimationFrame(() => listRef.current?.scrollToKey(line.key, "nearest"));
  }, [reveal, lines, per, listRef]);

  const sideKeys = (ev: KeyboardEvent<HTMLButtonElement>) => {
    if (ev.key !== "ArrowLeft" && ev.key !== "ArrowRight") return;
    const btns = [...(ev.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>(":scope > button") ?? [])];
    const at = btns.indexOf(ev.currentTarget);
    const to = btns[at + (ev.key === "ArrowRight" ? 1 : -1)];
    if (to) { ev.preventDefault(); to.focus(); }
  };

  return (
    <div ref={box} className="min-w-0" style={{ height }}>
      <WindowedList<CardItem<GroupStat>>
        label="Contracts" items={lines} itemKey={(x) => x.key} id="mi-list"
        itemHeight={(x) => (x.kind === "group" ? HEAD_H : CARD_H)}
        handleRef={listRef as RefObject<ListHandle>} resetKey={`${resetKey}|${per}`} empty={empty}
        className="h-full rounded-lg border border-line bg-void/40 px-2"
        renderItem={(x, s) => x.kind === "group" ? (
          <div className="flex h-full items-end pb-1">
            <GroupHeader label={x.group.label} count={x.group.count} folded={x.folded} onToggle={() => onToggleGroup(x.group.id)} tabIndex={s.tabIndex}
              stat={<GroupStatText g={x.group as ListGroup<Entry, GroupStat>} />} className="border-b border-line-soft bg-card/60" />
          </div>
        ) : (
          <div className="grid h-full pt-2" style={{ gridTemplateColumns: `repeat(${per}, minmax(0, 1fr))`, columnGap: GAP }}>
            {x.entries.map((e, k) => (
              <ContractCard key={e.key} e={e} q={q} selected={entryHas(e, sel)} tabIndex={k === 0 ? s.tabIndex : -1}
                onOpen={() => onOpen(entryHas(e, sel) ? sel : e.v.id)} onKeyDown={sideKeys} via={via?.(e.v)} />
            ))}
          </div>
        )}
      />
    </div>
  );
}
