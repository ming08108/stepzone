/**
 * Menu-side view of the input bus: the same ControlRole events, plus
 * hold-to-repeat for pads. Keyboards auto-repeat in the OS; a gamepad or dance
 * pad reports only the press, which made a 3,000-song list one stomp per row.
 *
 * Only directions repeat — a held START or SELECT must never fire twice — and
 * the delay is long enough that standing through a normal step doesn't scroll.
 */
import type { ControlRole } from './controls';
import { keyboardRole, subscribeControls, type ControlEvent } from './inputBus';

/** Hold this long before the first repeat. */
export const REPEAT_DELAY_MS = 420;
/** Gap between repeats: the first few are deliberate, then it runs. */
export const repeatGapMs = (count: number): number => (count < 5 ? 120 : 55);

const DIRECTIONS: ReadonlySet<ControlRole> = new Set(['up', 'down', 'left', 'right']);

/** subscribeControls, with repeats synthesized for held pad directions. */
export function subscribeMenuControls(handler: (e: ControlEvent) => void): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let held: ControlRole | null = null;
  const release = () => {
    clearTimeout(timer);
    held = null;
  };
  const unsubscribe = subscribeControls((e) => {
    // Any fresh press ends the running repeat; the newest direction wins.
    if (e.pressed && !e.repeat) release();
    if (!e.pressed && e.role === held) release();
    if (e.pressed && e.device === 'gamepad' && DIRECTIONS.has(e.role)) {
      held = e.role;
      let count = 0;
      const again = () => {
        timer = setTimeout(again, repeatGapMs(count++));
        handler({ ...e, repeat: true, timeStampMs: performance.now() });
      };
      timer = setTimeout(again, REPEAT_DELAY_MS);
    }
    handler(e);
  });
  return () => {
    release();
    unsubscribe();
  };
}

const KEY_ROLE: Record<string, ControlRole> = {
  ArrowUp: 'up',
  ArrowDown: 'down',
  ArrowLeft: 'left',
  ArrowRight: 'right',
  Enter: 'confirm',
  Escape: 'back',
  Shift: 'back',
};

/**
 * The role of a menu keydown: the player's own binding first (pads that type
 * letters rely on it), then the standard keys — which is also how the
 * code-less events bridged from a gamepad resolve.
 */
export function menuRole(e: KeyboardEvent): ControlRole | undefined {
  if (e.ctrlKey || e.metaKey || e.altKey) return undefined;
  return (e.code ? keyboardRole(e.code) : undefined) ?? KEY_ROLE[e.key];
}
