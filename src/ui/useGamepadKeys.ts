/**
 * Bridges pad presses to keydown events for the screens driven by one keydown
 * handler (song select, player options, party bar). Real keys reach those
 * handlers directly, so only gamepad events are bridged. The synthetic events
 * carry no `code`, so the bus ignores them (no feedback loop); held directions
 * arrive as repeats, like a held key.
 */
import { useEffect } from 'react';
import type { ControlRole } from '../input/controls';
import { subscribeMenuControls } from '../input/menuControls';

const KEY_FOR: Record<ControlRole, string> = {
  up: 'ArrowUp',
  down: 'ArrowDown',
  left: 'ArrowLeft',
  right: 'ArrowRight',
  confirm: 'Enter',
  back: 'Escape',
};

export function useGamepadKeys(): void {
  useEffect(
    () =>
      subscribeMenuControls((e) => {
        if (e.device !== 'gamepad' || !e.pressed) return;
        window.dispatchEvent(
          new KeyboardEvent('keydown', {
            key: KEY_FOR[e.role],
            repeat: e.repeat,
            bubbles: true,
            cancelable: true,
          }),
        );
      }),
    [],
  );
}
