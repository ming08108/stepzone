import { describe, expect, it } from 'vitest';
import { uiZoom } from '../src/ui/kit';

/** A physical window of `w`×`h` at a browser zoom level: the page shrinks as it zooms in. */
const at = (w: number, h: number, browser: number) => ({
  w: w / browser,
  h: h / browser,
  outerW: w,
});
/** How big the menus end up on the glass. */
const onScreen = (w: number, h: number, browser: number) =>
  uiZoom(at(w, h, browser), 'medium') * browser;

describe('uiZoom', () => {
  it('leaves the browser zoom in charge, in and out', () => {
    for (const [w, h] of [
      [1920, 1080],
      [1440, 800],
    ]) {
      const normal = onScreen(w, h, 1);
      for (const z of [0.5, 0.8, 1.1, 1.25, 1.4]) {
        expect(onScreen(w, h, z) / normal, `${w}×${h} at ${z}`).toBeCloseTo(z, 5);
      }
    }
  });

  it('grows with the window and never outgrows the smallest layout', () => {
    expect(uiZoom(at(1600, 900, 1), 'medium')).toBe(1);
    expect(uiZoom(at(3200, 1800, 1), 'medium')).toBe(2);
    for (const z of [2, 3, 5]) {
      const win = at(1920, 1080, z);
      expect(win.w / uiZoom(win, 'large')).toBeGreaterThanOrEqual(959.99);
      expect(win.h / uiZoom(win, 'large')).toBeGreaterThanOrEqual(539.99);
    }
  });
});
