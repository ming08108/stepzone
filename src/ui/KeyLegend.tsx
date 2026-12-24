/**
 * What the pad's buttons do right now. The slots never move or reorder — only
 * the words change — and a button with nothing to do fades rather than
 * disappearing, so your feet learn one map.
 */
import { Arrow } from './kit';

const SLOTS = ['updown', 'leftright', 'start', 'select'] as const;
type Slot = (typeof SLOTS)[number];

/** `null` (or omitted) means the button does nothing here. */
export type LegendActions = Partial<Record<Slot, string | null>>;
/** Keyboard-only shortcuts, listed after the pad buttons. */
export type LegendExtra = { key: string; act: string };

const CAP: Record<Slot, React.ReactNode> = {
  updown: (
    <>
      <Arrow dir="up" size={11} />
      <Arrow dir="down" size={11} />
    </>
  ),
  leftright: (
    <>
      <Arrow dir="left" size={11} />
      <Arrow dir="right" size={11} />
    </>
  ),
  start: 'START',
  select: 'SELECT',
};

function Key({ cap, act, off = false }: { cap: React.ReactNode; act?: string; off?: boolean }) {
  return (
    <span className={`flex items-center gap-2 whitespace-nowrap ${off ? 'opacity-30' : ''}`}>
      <span className="flex h-[20px] items-center gap-[3px] rounded-[3px] border border-faint px-[6px] text-[11px] font-bold">
        {cap}
      </span>
      {act && <span className="text-muted">{act}</span>}
    </span>
  );
}

export function KeyLegend({
  actions,
  note,
  extras,
}: {
  actions: LegendActions;
  /** One line of news on the right, e.g. what the room's host is doing. */
  note?: string;
  extras?: LegendExtra[];
}) {
  return (
    <div className="flex h-[36px] flex-none items-center gap-6 border-t border-line bg-panel px-4 text-[13px]">
      {SLOTS.map((slot) => (
        <Key key={slot} cap={CAP[slot]} act={actions[slot] ?? undefined} off={!actions[slot]} />
      ))}
      <span className="flex-1" />
      {note && <span className="truncate font-semibold text-warn">{note}</span>}
      {extras?.map((x) => (
        <Key key={x.key} cap={x.key} act={x.act} />
      ))}
    </div>
  );
}
