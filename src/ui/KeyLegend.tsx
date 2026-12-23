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
      <Arrow dir="up" />
      <Arrow dir="down" />
    </>
  ),
  leftright: (
    <>
      <Arrow dir="left" />
      <Arrow dir="right" />
    </>
  ),
  start: 'START',
  select: 'SELECT',
};

function Key({ cap, act, off = false }: { cap: React.ReactNode; act?: string; off?: boolean }) {
  return (
    <span className={`flex items-center gap-3 whitespace-nowrap ${off ? 'opacity-30' : ''}`}>
      <span className="flex h-[30px] items-center gap-1 rounded-[5px] bg-ink px-[9px] text-[15px] font-bold text-void">
        {cap}
      </span>
      {act && <span className="text-[19px] font-semibold">{act}</span>}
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
    <div className="flex h-[58px] flex-none items-center gap-9 bg-panel px-8">
      {SLOTS.map((slot) => (
        <Key key={slot} cap={CAP[slot]} act={actions[slot] ?? undefined} off={!actions[slot]} />
      ))}
      <span className="flex-1" />
      {note && <span className="truncate text-[19px] font-semibold text-warn">{note}</span>}
      {extras?.map((x) => (
        <span key={x.key} className="text-muted">
          <Key cap={x.key} act={x.act} />
        </span>
      ))}
    </div>
  );
}
