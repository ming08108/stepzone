import { useEffect, useRef } from 'react';
import type { ControlRole } from '../input/controls';
import { subscribeMenuControls } from '../input/menuControls';

/**
 * Makes a DOM screen fully navigable from six inputs: directions move focus to
 * the nearest control that way, START activates it, SELECT leaves. ◀▶ on a
 * slider adjusts it; text fields keep their typing keys.
 *
 * `data-nav-start` marks where focus begins. A `data-nav-group` is a column of
 * its own: ▲▼ stay on their side of it, and ◀▶ into it land on its nav-start.
 * A `data-nav-bar` is a row of its own: ◀▶ stay on their side of it. Moving into
 * a radio group lands on the option that is chosen.
 */

const FOCUSABLE =
  'button:not([disabled]), a[href], input:not([disabled]), [tabindex]:not([tabindex="-1"])';

type Direction = Exclude<ControlRole, 'confirm' | 'back'>;
export interface Box {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

/**
 * Index of the box a direction leads to, or -1. Candidates must lie past the
 * current box on the travel axis; distance along it counts once and sideways
 * misalignment (the gap between the boxes, zero when they overlap) counts
 * triple, so "down" prefers the control below over a nearer one off to the side.
 */
export function nearestInDirection(from: Box, boxes: readonly Box[], dir: Direction): number {
  const vertical = dir === 'up' || dir === 'down';
  const forward = dir === 'down' || dir === 'right';
  const [near, far, lo, hi] = vertical
    ? (['top', 'bottom', 'left', 'right'] as const)
    : (['left', 'right', 'top', 'bottom'] as const);
  let best = -1;
  let bestCost = Infinity;
  boxes.forEach((b, i) => {
    const along = forward ? b[near] - from[far] : from[near] - b[far];
    if (along < -4) return; // overlaps or lies behind on the travel axis
    const aside = Math.max(0, b[lo] - from[hi], from[lo] - b[hi]);
    const centre = Math.abs((b[lo] + b[hi]) / 2 - (from[lo] + from[hi]) / 2);
    const cost = Math.max(0, along) + aside * 3 + centre * 0.05;
    if (cost < bestCost) [best, bestCost] = [i, cost];
  });
  return best;
}

function visibleFocusables(): HTMLElement[] {
  // An open dialog owns the pad: nothing behind it is reachable.
  const root = document.querySelector('[role=dialog]') ?? document;
  return Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
    (el) => el.offsetParent !== null,
  );
}

function focus(el: HTMLElement | undefined): void {
  if (!el) return;
  // A gamepad produces no key events, so the browser never grants
  // :focus-visible — mark the pad cursor explicitly (styled in index.css).
  el.setAttribute('data-pad-focus', '');
  const unmark = () => {
    if (document.activeElement === el) return; // only the window lost focus
    el.removeAttribute('data-pad-focus');
    el.removeEventListener('blur', unmark);
  };
  el.addEventListener('blur', unmark);
  el.focus({ preventScroll: true });
  el.scrollIntoView({ block: 'nearest' });
}

function moveFocus(dir: Direction): void {
  const active = document.activeElement as HTMLElement | null;
  const items = visibleFocusables();
  if (!active || !items.includes(active)) return focus(items[0]);
  const groupOf = (el: HTMLElement) => el.closest('[data-nav-group]');
  const zone = dir === 'up' || dir === 'down' ? '[data-nav-group]' : '[data-nav-bar]';
  const others = items.filter((el) => el !== active && el.closest(zone) === active.closest(zone));
  const i = nearestInDirection(
    active.getBoundingClientRect(),
    others.map((el) => el.getBoundingClientRect()),
    dir,
  );
  if (i < 0) return;
  const group = groupOf(others[i]);
  const entry =
    group !== groupOf(active) ? group?.querySelector<HTMLElement>('[data-nav-start]') : null;
  const radios = others[i].closest('[role=radiogroup]');
  const chosen =
    radios && !radios.contains(active)
      ? radios.querySelector<HTMLElement>('[aria-checked=true]')
      : null;
  focus(entry ?? chosen ?? others[i]);
}

/** Nudge a focused <input type=range> from the pad (native arrows only work for
 *  the keyboard). Uses the native value setter so React's onChange fires. */
function adjustRange(el: HTMLInputElement, dir: number): void {
  const step = Number(el.step) || 1;
  const min = el.min === '' ? -Infinity : Number(el.min);
  const max = el.max === '' ? Infinity : Number(el.max);
  const next = String(Math.min(max, Math.max(min, Number(el.value) + dir * step)));
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(el, next);
  el.dispatchEvent(new Event('input', { bubbles: true }));
}

export function useMenuNav(onBack?: () => void): void {
  const onBackRef = useRef(onBack);
  onBackRef.current = onBack;

  useEffect(() => {
    const items = visibleFocusables();
    if (!items.includes(document.activeElement as HTMLElement))
      focus(items.find((el) => 'navStart' in el.dataset) ?? items[0]);

    // Where the current press began: a held ◀▶ that arrives on a slider stops
    // there instead of running its value.
    let pressedOn: Element | null = null;
    return subscribeMenuControls((e) => {
      // Another screen already took this key (e.g. the one that opened this).
      if (!e.pressed || e.nativeEvent?.defaultPrevented) return;
      const active = document.activeElement as HTMLElement | null;
      if (!e.repeat) pressedOn = active;
      const tag = active?.tagName;
      const isRange = tag === 'INPUT' && (active as HTMLInputElement).type === 'range';
      const isField = (tag === 'INPUT' && !isRange) || tag === 'SELECT' || tag === 'TEXTAREA';
      const keyboard = e.device === 'keyboard';
      const code = e.nativeEvent?.code;

      if (e.role === 'confirm' || e.role === 'back') {
        if (e.repeat) return;
        // Typing keys stay typing keys inside a field, whatever they're bound to.
        if (keyboard && isField && code !== 'Escape') return;
        if (e.role === 'back') {
          e.nativeEvent?.preventDefault();
          onBackRef.current?.();
          return;
        }
        // A focused button already activates on the native Enter press.
        if (keyboard && code?.endsWith('Enter') && (tag === 'BUTTON' || tag === 'A')) return;
        e.nativeEvent?.preventDefault();
        active?.click();
        return;
      }

      const sideways = e.role === 'left' || e.role === 'right';
      // In a text field, only ▲▼ leave it; letters bound to roles must type.
      if (keyboard && isField && code !== 'ArrowUp' && code !== 'ArrowDown') return;
      e.nativeEvent?.preventDefault();
      if (isRange && sideways) {
        if (!e.repeat || pressedOn === active)
          adjustRange(active as HTMLInputElement, e.role === 'left' ? -1 : 1);
      } else {
        moveFocus(e.role);
      }
    });
  }, []);
}
