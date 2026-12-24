/** Settings → Controls: every action with its keys and its pad button. */
import { useEffect, useRef, useState } from 'react';
import { defaultBindings, type Bindings, type ControlRole } from '../input/controls';
import { connectedPadInfo, pressedGamepadButtons, type PadInfo } from '../input/gamepad';
import { setBindCaptureActive } from '../input/inputBus';
import { Button } from './kit';
import { useSettings } from './SettingsContext';

const ROLES: Array<[ControlRole, string]> = [
  ['left', 'Left'],
  ['down', 'Down'],
  ['up', 'Up'],
  ['right', 'Right'],
  ['confirm', 'Start'],
  ['back', 'Select'],
];

const KEY_NAMES: Record<string, string> = {
  ArrowLeft: '←',
  ArrowRight: '→',
  ArrowUp: '↑',
  ArrowDown: '↓',
  Escape: 'Esc',
  Slash: '/',
};
const keyName = (code: string) =>
  KEY_NAMES[code] ?? code.replace(/^(Key|Digit)/, '').replace(/^Numpad/, 'Num ');

/** Browsers hide a pad until it's pressed and fire no event for it, so poll. */
export function usePads(): PadInfo[] {
  const [pads, setPads] = useState<PadInfo[]>([]);
  useEffect(() => {
    let last = '[]';
    const read = () => {
      const info = connectedPadInfo();
      const key = JSON.stringify(info);
      if (key !== last) {
        last = key;
        setPads(info);
      }
    };
    read();
    const timer = setInterval(read, 150);
    return () => clearInterval(timer);
  }, []);
  return pads;
}

type Capture = { role: ControlRole; device: 'keyboard' | 'gamepad' };

export function ControlsPane({ pads, onInputTest }: { pads: PadInfo[]; onInputTest: () => void }) {
  const { settings, update } = useSettings();
  const { bindings } = settings;
  const [capture, setCapture] = useState<Capture | null>(null);
  const save = useRef((_: Bindings) => {});
  save.current = (next) => {
    setCapture(null);
    update({ bindings: next });
  };
  const current = useRef(bindings);
  current.current = bindings;

  // While waiting for a press, the bus is muted so it binds without also
  // driving the menu. Escape cancels, and so does a pad when a key is wanted.
  useEffect(() => {
    if (!capture) return;
    const { role, device } = capture;
    setBindCaptureActive(true);
    const onKey = (e: KeyboardEvent) => {
      if (device === 'gamepad' && e.code !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      if (e.code === 'Escape') setCapture(null);
      else {
        const b = current.current;
        save.current({ ...b, keyboard: { ...b.keyboard, [e.code]: role } });
      }
    };
    window.addEventListener('keydown', onKey, true);

    // The button that opened this is still down: it doesn't count until released.
    const stillHeld = new Set(pressedGamepadButtons());
    let cancel: ReturnType<typeof setTimeout> | undefined;
    const poll = () => {
      const pressed = pressedGamepadButtons();
      const fresh = pressed.find((button) => !stillHeld.has(button));
      if (fresh !== undefined) {
        if (device === 'gamepad') {
          const b = current.current;
          save.current({ ...b, gamepad: { ...b.gamepad, [role]: fresh } });
        } else {
          // Some pads also type a key for the same step: let that bind first.
          cancel = setTimeout(() => setCapture(null), 200);
        }
        return;
      }
      for (const button of stillHeld) if (!pressed.includes(button)) stillHeld.delete(button);
      raf = requestAnimationFrame(poll);
    };
    let raf = requestAnimationFrame(poll);
    return () => {
      clearTimeout(cancel);
      setBindCaptureActive(false);
      window.removeEventListener('keydown', onKey, true);
      cancelAnimationFrame(raf);
    };
  }, [capture]);

  const without = <T extends object>(map: T, key: string): T => {
    const next = { ...map };
    delete (next as Record<string, unknown>)[key];
    return next;
  };
  const waitingFor = (role: ControlRole, device: Capture['device']) =>
    capture?.role === role && capture.device === device;
  const toggle = (role: ControlRole, device: Capture['device']) =>
    setCapture(waitingFor(role, device) ? null : { role, device });

  return (
    <>
      <div>
        <div className="flex items-end gap-2 border-b border-line pb-2">
          <h2 className="flex-1 text-[16px] font-bold">Controls</h2>
          <Button onClick={onInputTest}>Test input</Button>
          <Button onClick={() => update({ bindings: defaultBindings() })}>Reset to defaults</Button>
        </div>
        {ROLES.map(([role, label]) => {
          const button = bindings.gamepad[role];
          return (
            <div
              key={role}
              className="flex min-h-[46px] items-center gap-2 border-b border-raised py-1.5"
            >
              <span className="w-[77px] font-semibold">{label}</span>
              <span className="flex flex-1 flex-wrap gap-2">
                {Object.entries(bindings.keyboard)
                  .filter(([, r]) => r === role)
                  .map(([code]) => (
                    <Button
                      key={code}
                      title={`Remove ${keyName(code)}`}
                      onClick={() =>
                        update({
                          bindings: { ...bindings, keyboard: without(bindings.keyboard, code) },
                        })
                      }
                    >
                      {keyName(code)} <span className="text-faint">×</span>
                    </Button>
                  ))}
                <Button onClick={() => toggle(role, 'keyboard')}>
                  {waitingFor(role, 'keyboard') ? 'Press a key…' : 'Add key'}
                </Button>
              </span>
              {button !== undefined && (
                <Button
                  onClick={() =>
                    update({ bindings: { ...bindings, gamepad: without(bindings.gamepad, role) } })
                  }
                >
                  Use pad default
                </Button>
              )}
              <Button className="w-[175px]" onClick={() => toggle(role, 'gamepad')}>
                {waitingFor(role, 'gamepad')
                  ? 'Press a pad button…'
                  : button !== undefined
                    ? `Pad button ${button}`
                    : 'Set pad button'}
              </Button>
            </div>
          );
        })}
      </div>
      {pads.length === 0 ? (
        <p className="text-muted">
          No gamepad found yet. Press a button on it to wake it up. Pads that act as a keyboard bind
          with “Add key”.
        </p>
      ) : (
        pads.map((p) => (
          <div key={p.index} className="flex gap-4 text-[14px] text-muted">
            <span className="min-w-0 flex-1 truncate">
              {p.id}
              {p.mapping !== 'standard' && (
                <span className="text-warn"> has no standard layout: set its buttons above</span>
              )}
            </span>
            <span className="font-bold text-ink">
              {[
                ...p.pressed.map((b) => `Button ${b}`),
                ...p.hotAxes.map(([i, v]) => `Axis ${i}: ${v}`),
              ].join(', ')}
            </span>
          </div>
        ))
      )}
    </>
  );
}
