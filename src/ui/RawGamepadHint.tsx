/**
 * One-time hint: if the event-driven Gamepad API isn't enabled and a controller
 * is present, suggest turning on the browser flag for lower-latency, complete
 * input (see docs/LATENCY.md). Only shows when it's actually relevant — a
 * gamepad/dance pad is connected — and never again once dismissed. Rendered
 * over the menus (not gameplay).
 */
import { useEffect, useRef, useState } from 'react';
import { rawGamepadSupported } from '../input/inputBus';
import { loadJson, saveJson } from '../app/storage';
import { Button, useUiZoom } from './kit';

const DISMISS_KEY = 'notefield.rawGamepadHint.dismissed.v1';
const SUPPORTED = rawGamepadSupported();

export function RawGamepadHint() {
  const [show, setShow] = useState(false);
  const zoom = useUiZoom();
  const dismissed = useRef(false);

  const dismiss = () => {
    dismissed.current = true;
    saveJson(DISMISS_KEY, true);
    setShow(false);
  };

  useEffect(() => {
    if (SUPPORTED || loadJson<boolean>(DISMISS_KEY)) return;
    // Browsers hide a pad from getGamepads() until it gets input, so poll (like
    // the controls list) — the hint appears the moment a controller is actually
    // used, and never for a keyboard-only player.
    const check = () => {
      if (dismissed.current) return;
      const pads = navigator.getGamepads ? navigator.getGamepads() : [];
      if (Array.from(pads).some(Boolean)) setShow(true);
    };
    check();
    const id = window.setInterval(check, 1000);
    return () => window.clearInterval(id);
  }, []);

  // A passive banner can't be dismissed by a pad button without hijacking the
  // menu nav underneath (the bus has no event-consume), so it clears itself
  // after a read's worth of time — a controller-only player is never stuck with
  // it. Mouse users can still hit ✕ immediately.
  useEffect(() => {
    if (!show) return;
    const id = window.setTimeout(dismiss, 15000);
    return () => window.clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [show]);

  if (!show) return null;

  return (
    <div
      className="fixed bottom-[52px] left-1/2 z-[80] flex -translate-x-1/2 items-center gap-4 rounded-[4px] border border-faint bg-raised py-2 pr-2 pl-4 font-display text-[13px] text-ink"
      style={{ zoom }}
      role="status"
    >
      <span className="max-w-[620px]">
        Your pad can respond faster. Turn on{' '}
        <span className="font-bold">chrome://flags/#gamepad-raw-input-change-event</span> and
        restart the browser.
      </span>
      <Button tabIndex={-1} onClick={dismiss}>
        Got it
      </Button>
    </div>
  );
}
