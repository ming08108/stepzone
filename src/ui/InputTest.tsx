/**
 * Input test — infers each input device's true polling rate from its event
 * timestamps, per controller (and the keyboard).
 *
 * Why it works: a device polled every period P timestamps each report at
 * T0 + k·P, so every timestamp is a multiple of P (offset by a constant) —
 * `timestamp mod P` clusters at one value. That's a property of each timestamp's
 * *value*, so it holds no matter how slowly we sample: reading at the game's own
 * rAF cadence is enough, no Nyquist limit and no busy probe. We scan candidate
 * periods and pick the one whose residuals cluster tightest (the fundamental P);
 * rate ≈ 1000 / P.
 *
 * Everything comes from the ONE input bus, so this measures exactly what
 * gameplay judges on: per-pad gamepad samples via subscribeGamepadSamples (the
 * raw per-pad reads the bus's own poll produces — index, id, Gamepad.timestamp),
 * and keyboard timestamps via subscribeControls (KeyboardEvent.timeStamp — a USB
 * keyboard is polled too, so those quantize to its report rate, though OS/event
 * jitter can blur it). The tap log is the same bus, showing the pipeline.
 */
import { useEffect, useState } from 'react';
import {
  RAW_GAMEPAD_EVENTS,
  rawGamepadSupported,
  subscribeControls,
  subscribeGamepadSamples,
  type ControlEvent,
} from '../input/inputBus';
import { KeyLegend } from './KeyLegend';
import { Heading, Screen, TitleBar } from './kit';
import { useMenuNav } from './useMenuNav';

const RAW_GAMEPAD_SUPPORTED = rawGamepadSupported();

const PHASE_BINS = 24;
const MAX_TS = 300; // timestamps kept per device
const MIN_TS = 12; // need at least this many to estimate

function median(xs: number[]): number {
  if (xs.length === 0) return 0;
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/**
 * Find the report period P by testing which P makes the timestamps land on
 * multiples of it: `timestamp mod P` mapped to a phase angle has high circular
 * concentration (0..1) only when P divides the true period, and highest at the
 * fundamental (larger P = less relative jitter). Argmax over P is the period;
 * conf is that concentration (fit quality).
 */
function inferPeriod(ts: number[]): { periodMs: number; hz: number; conf: number } {
  if (ts.length < MIN_TS) return { periodMs: 0, hz: 0, conf: 0 };
  let best = { periodMs: 0, hz: 0, conf: 0 };
  for (let p = 0.7; p <= 20; p += 0.05) {
    let sx = 0;
    let sy = 0;
    for (const t of ts) {
      const a = ((t % p) / p) * (2 * Math.PI);
      sx += Math.cos(a);
      sy += Math.sin(a);
    }
    const r = Math.hypot(sx, sy) / ts.length;
    if (r > best.conf) best = { periodMs: p, hz: 1000 / p, conf: r };
  }
  return best;
}

function phaseHistogram(ts: number[], periodMs: number): number[] {
  const bins = new Array<number>(PHASE_BINS).fill(0);
  if (periodMs > 0)
    for (const t of ts)
      bins[Math.min(PHASE_BINS - 1, Math.floor(((t % periodMs) / periodMs) * PHASE_BINS))]++;
  return bins;
}

interface DeviceView {
  key: string;
  label: string;
  hasTimestamp: boolean;
  samples: number;
  hz: number;
  conf: number;
  phase: number[];
}

function measure(key: string, label: string, ts: number[], hasTs: boolean): DeviceView {
  const { periodMs, hz, conf } = inferPeriod(ts);
  return {
    key,
    label,
    hasTimestamp: hasTs,
    samples: ts.length,
    hz,
    conf,
    phase: phaseHistogram(ts, periodMs),
  };
}

interface Snapshot {
  displayHz: number;
  displayMs: number;
  devices: DeviceView[];
}

interface Tap {
  seq: number;
  device: ControlEvent['device'];
  role: ControlEvent['role'];
  dt: number | null;
}

const EMPTY: Snapshot = { displayHz: 0, displayMs: 0, devices: [] };

/** Where timestamps land within one detected period: one spike = a fixed rate. */
function PhaseChart({ phase }: { phase: number[] }) {
  const peak = Math.max(1, ...phase);
  return (
    <div className="flex h-[39px] items-end gap-1">
      {phase.map((c, i) => (
        <div
          key={i}
          className={`flex-1 ${c > 0 ? 'bg-ink' : 'bg-raised'}`}
          style={{ height: `${Math.max(6, (c / peak) * 100)}%` }}
        />
      ))}
    </div>
  );
}

function Tile({ label, value, note }: { label: string; value: string; note: string }) {
  return (
    <div className="flex-1 bg-panel px-4 py-4">
      <div className="text-muted">{label}</div>
      <div className="font-bold text-[22px] leading-[1.1]">{value}</div>
      <div className="text-muted">{note}</div>
    </div>
  );
}

export function InputTest({ onBack }: { onBack: () => void }) {
  useMenuNav(onBack);
  const [snap, setSnap] = useState<Snapshot>(EMPTY);
  const [taps, setTaps] = useState<Tap[]>([]);
  const [rawEvents, setRawEvents] = useState(0);

  // Live event-driven-API count — the honest "is it firing" signal.
  useEffect(() => {
    const bump = () => setRawEvents((n) => n + 1);
    for (const name of RAW_GAMEPAD_EVENTS) window.addEventListener(name, bump);
    return () => {
      for (const name of RAW_GAMEPAD_EVENTS) window.removeEventListener(name, bump);
    };
  }, []);

  useEffect(() => {
    let running = true;
    const kbTs: number[] = []; // keyboard timestamps, from the unified bus
    const pads = new Map<number, { id: string; hasTs: boolean; ts: number[] }>();
    const lastTs = new Map<number, number>();
    const rafIntervals: number[] = [];
    let lastRaf = 0;
    let seq = 0;
    let prevTap = 0;

    const push = (arr: number[], v: number) => {
      arr.push(v);
      if (arr.length > MAX_TS) arr.shift();
    };

    // Unified bus: keyboard timestamps for its estimate + the tap log.
    const unsub = subscribeControls((e) => {
      if (e.repeat) return;
      if (e.device === 'keyboard') push(kbTs, e.timeStampMs);
      if (!e.pressed) return;
      const dt = prevTap ? e.timeStampMs - prevTap : null;
      prevTap = e.timeStampMs;
      setTaps((prev) => [{ seq: seq++, device: e.device, role: e.role, dt }, ...prev].slice(0, 10));
    });

    // Per-pad samples FROM THE SAME BUS POLL gameplay consumes (no second poll).
    const unsubSamples = subscribeGamepadSamples((snapshot) => {
      for (const p of snapshot) {
        let st = pads.get(p.index);
        if (!st) {
          st = { id: p.id, hasTs: p.timestamp > 0, ts: [] };
          pads.set(p.index, st);
        }
        st.hasTs = st.hasTs || p.timestamp > 0;
        const prev = lastTs.get(p.index);
        if (prev === undefined || p.timestamp > prev) {
          push(st.ts, p.timestamp);
          lastTs.set(p.index, p.timestamp);
        }
      }
    });

    // rAF only measures the display refresh (for the tiles) — no input here.
    const raf = (t: number) => {
      if (!running) return;
      if (lastRaf) {
        rafIntervals.push(t - lastRaf);
        if (rafIntervals.length > 240) rafIntervals.shift();
      }
      lastRaf = t;
      rafHandle = requestAnimationFrame(raf);
    };
    let rafHandle = requestAnimationFrame(raf);

    const flush = window.setInterval(() => {
      const devices: DeviceView[] = [];
      if (kbTs.length > 0) devices.push(measure('kb', 'Keyboard', kbTs, true));
      for (const [index, st] of pads) devices.push(measure(`gp${index}`, st.id, st.ts, st.hasTs));
      const dMs = median(rafIntervals);
      setSnap({ displayMs: dMs, displayHz: dMs > 0 ? 1000 / dMs : 0, devices });
    }, 350);

    return () => {
      running = false;
      unsub();
      unsubSamples();
      cancelAnimationFrame(rafHandle);
      window.clearInterval(flush);
    };
  }, []);

  const hz = snap.displayHz > 0 ? `${snap.displayHz.toFixed(0)} Hz` : '–';

  return (
    <Screen>
      <TitleBar title="Input test" back="Back to settings" onBack={onBack} />
      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-8 py-5">
        <div className="flex gap-4">
          <Tile label="Display" value={hz} note={`${snap.displayMs.toFixed(1)} ms per frame`} />
          <Tile
            label="Pad input"
            value={rawEvents > 0 ? 'Instant' : hz}
            note={
              rawEvents > 0
                ? `${rawEvents} events so far`
                : RAW_GAMEPAD_SUPPORTED
                  ? 'Press a pad button to check for instant input'
                  : 'Read once per frame'
            }
          />
        </div>
        {!RAW_GAMEPAD_SUPPORTED && rawEvents === 0 && (
          <p className="max-w-[532px] text-muted">
            For faster pad input, turn on{' '}
            <span className="font-bold text-ink">
              chrome://flags/#gamepad-raw-input-change-event
            </span>{' '}
            and restart the browser.
          </p>
        )}

        <div className="flex min-h-0 flex-1 gap-6">
          <div className="flex flex-1 flex-col gap-4">
            <Heading>How often each device reports</Heading>
            {snap.devices.length === 0 && (
              <p className="text-muted">Mash some keys or buttons to measure a device.</p>
            )}
            {snap.devices.map((d) => (
              <div key={d.key} className="bg-panel px-4 py-4">
                <div className="truncate text-muted">{d.label}</div>
                <div className="font-bold text-[20px] leading-[1.2]">
                  {!d.hasTimestamp
                    ? 'This device sends no timestamps'
                    : d.samples >= MIN_TS && d.conf >= 0.6
                      ? `About ${Math.round(d.hz)} Hz`
                      : 'Keep mashing…'}
                </div>
                <PhaseChart phase={d.phase} />
              </div>
            ))}
          </div>
          <div className="w-[364px]">
            <Heading right="since the last one">Presses</Heading>
            {taps.map((tap) => (
              <div key={tap.seq} className="flex border-b border-raised py-1.5 text-[14px]">
                <span className="w-[91px] font-bold">{tap.role}</span>
                <span className="flex-1 text-muted">{tap.device}</span>
                <span>{tap.dt == null ? '' : `${tap.dt.toFixed(1)} ms`}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
      <KeyLegend actions={{ select: 'Back to settings' }} />
    </Screen>
  );
}
