/** Moving around the menus with six inputs: focus, holding, difficulty. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ControlEvent } from '../src/input/inputBus';

const bus = vi.hoisted(() => ({ emit: (_: unknown) => {} }));
vi.mock('../src/input/inputBus', () => ({
  keyboardRole: () => undefined,
  subscribeControls: (h: (e: unknown) => void) => {
    bus.emit = h;
    return () => {};
  },
}));

import { REPEAT_DELAY_MS, subscribeMenuControls } from '../src/input/menuControls';
import { nearestSlot, stepSlot } from '../src/ui/difficultyUi';
import { nearestInDirection, type Box } from '../src/ui/useMenuNav';

const box = (left: number, top: number, w = 100, h = 40): Box => ({
  left,
  top,
  right: left + w,
  bottom: top + h,
});

describe('nearestInDirection', () => {
  it('goes to the control below, not a nearer one off to the side', () => {
    expect(nearestInDirection(box(0, 0), [box(400, 50), box(0, 120)], 'down')).toBe(1);
  });

  it('moves along a row and stays put at its end', () => {
    const row = [box(0, 0), box(220, 0)];
    expect(nearestInDirection(box(110, 0), row, 'right')).toBe(1);
    expect(nearestInDirection(box(110, 0), row, 'left')).toBe(0);
    expect(nearestInDirection(box(330, 0), row, 'right')).toBe(-1);
  });
});

describe('difficulty', () => {
  const levels = [null, 4, null, 9, null];
  it('falls back to the closest chart, easier on a tie', () => {
    expect(nearestSlot(levels, 4)).toBe(3);
    expect(nearestSlot(levels, 2)).toBe(1);
    expect(nearestSlot([null, null], 1)).toBe(1);
  });
  it('steps over missing charts and stops at the ends', () => {
    expect(stepSlot(levels, 1, 1)).toBe(3);
    expect(stepSlot(levels, 3, 1)).toBe(3);
  });
});

describe('holding a pad direction', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  const event = (role: string, pressed: boolean, device = 'gamepad') =>
    ({ role, pressed, device, repeat: false, timeStampMs: 0 }) as unknown as ControlEvent;

  /** Presses a role, holds it for `ms`, and returns how many presses arrived. */
  const hold = (role: string, ms: number, device?: string) => {
    const seen: ControlEvent[] = [];
    const stop = subscribeMenuControls((e) => e.pressed && seen.push(e));
    bus.emit(event(role, true, device));
    vi.advanceTimersByTime(ms);
    bus.emit(event(role, false, device));
    vi.advanceTimersByTime(2000);
    stop();
    return seen.length;
  };

  it('repeats until released', () => {
    expect(hold('down', REPEAT_DELAY_MS - 1)).toBe(1);
    expect(hold('down', REPEAT_DELAY_MS + 1000)).toBeGreaterThan(8);
  });

  it('never repeats START or SELECT, or doubles the keyboard’s own repeat', () => {
    expect(hold('confirm', 3000)).toBe(1);
    expect(hold('back', 3000)).toBe(1);
    expect(hold('down', 3000, 'keyboard')).toBe(1);
  });
});
