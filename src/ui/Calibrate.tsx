/**
 * Offset calibration: play a steady metronome, tap on every beat, and measure
 * the mean error on the same input path gameplay uses. Every tap is plotted, so
 * accepting the number is a decision rather than a leap.
 */
import { useEffect, useRef, useState } from 'react';
import { WebAudioClock } from '../audio/clock';
import { makeClickTrack, type Click } from '../audio/synth';
import { isRecord, loadJson, saveJson } from '../app/storage';
import { tickColor, timingX } from './hud/PlayHud';
import { Button, Heading, Screen, TitleBar } from './kit';
import { KeyLegend } from './KeyLegend';
import { PartyBar } from './PartyBar';
import { useControls } from './useControls';
import { useSettings } from './SettingsContext';

const BPM = 120;
const BEAT = 60 / BPM; // 0.5s
const DURATION = 40;
/** Minimum taps the trimmed mean needs; the confident target. */
const MIN_TAPS = 6;
const GOOD_TAPS = 32;

/* ── previous calibrations, persisted ────────────────────────────────────── */

const LOG_KEY = 'notefield.calibrations.v1';
interface CalRun {
  at: number;
  ms: number;
}
function loadCalLog(): CalRun[] {
  const p = loadJson<unknown>(LOG_KEY);
  if (!Array.isArray(p)) return [];
  return p
    .filter(
      (e): e is CalRun =>
        isRecord(e) &&
        typeof e.at === 'number' &&
        typeof e.ms === 'number' &&
        Number.isFinite(e.ms),
    )
    .slice(-5);
}
function pushCalLog(ms: number): CalRun[] {
  const log = [...loadCalLog(), { at: Date.now(), ms }].slice(-5);
  saveJson(LOG_KEY, log);
  return log;
}
function fmtWhen(at: number): string {
  const d = Math.floor((Date.now() - at) / 86_400_000);
  if (d <= 0) return 'Today';
  if (d === 1) return 'Yesterday';
  return new Date(at).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}

/** 20% trimmed mean in ms (the value APPLY negates), or null under MIN_TAPS. */
function trimmedMeanMs(offsets: readonly number[]): number | null {
  if (offsets.length < MIN_TAPS) return null;
  const arr = [...offsets].sort((a, b) => a - b);
  const k = Math.floor(arr.length * 0.2);
  const trimmed = arr.slice(k, arr.length - k);
  return (trimmed.reduce((s, x) => s + x, 0) / trimmed.length) * 1000;
}

/** Every tap from early (left) to late (right), on the gameplay timing bar's
 *  scale and colours; the newest are brightest. */
function TapScatter({
  ms,
  meanMs,
  height,
}: {
  ms: readonly number[];
  meanMs: number | null;
  height: number;
}) {
  return (
    <div>
      <div className="relative overflow-hidden bg-raised" style={{ height }}>
        <div
          className="absolute inset-y-0 bg-good/15"
          style={{ left: `${timingX(-11)}%`, right: `${100 - timingX(11)}%` }}
        />
        <div className="absolute inset-y-0 left-1/2 -ml-px w-[2px] bg-muted" />
        {ms.map((v, i) => (
          <div
            key={i}
            className="absolute -ml-[6px] h-[12px] w-[12px] rounded-full"
            style={{
              left: `${timingX(v)}%`,
              top: 8 + ((i * 37) % (height - 28)),
              background: tickColor(v),
              opacity: 0.35 + 0.65 * ((i + 1) / ms.length),
            }}
          />
        ))}
        {meanMs != null && (
          <div
            className="absolute inset-y-0 -ml-[2px] w-[5px] bg-ink"
            style={{ left: `${timingX(meanMs)}%` }}
          />
        )}
      </div>
      <div className="mt-1 flex justify-between text-muted">
        <span>Early</span>
        <span>Late</span>
      </div>
    </div>
  );
}

function Reading({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="flex-1">
      <div className="text-muted">{label}</div>
      <div className="font-bold text-[30px] leading-[1.05]">{value}</div>
      <div className="text-muted">{note}</div>
    </div>
  );
}

const signed = (ms: number) => `${ms > 0 ? '+' : ''}${Math.round(ms)} ms`;

export function Calibrate({ onBack }: { onBack: () => void }) {
  const { settings, update } = useSettings();
  const clockRef = useRef<WebAudioClock | null>(null);
  const offsetsRef = useRef<number[]>([]);
  const rafRef = useRef(0);
  const [running, setRunning] = useState(false);
  const [count, setCount] = useState(0);
  // Bumped when the click track actually starts — keys the anticipation ring's
  // CSS animation to the audio clock instead of to the button press.
  const [ringSeq, setRingSeq] = useState(0);
  const [applied, setApplied] = useState<number | null>(null);
  const [calLog, setCalLog] = useState<CalRun[]>(loadCalLog);
  const [, force] = useState(0);

  // Every teardown path (unmount, re-START, STOP, Apply, Back) funnels through
  // here. dispose() stops playback AND closes the AudioContext — browsers cap
  // concurrent contexts, so each run's clock must be released, not just stopped.
  const stop = () => {
    cancelAnimationFrame(rafRef.current);
    void clockRef.current?.dispose();
    clockRef.current = null;
    setRunning(false);
  };

  useEffect(() => () => stop(), []);

  const start = async () => {
    stop();
    const clock = new WebAudioClock();
    // Claim the ref (and show STOP) BEFORE the await, so a second START or a
    // stop/back during resume() can find and dispose this exact context.
    clockRef.current = clock;
    setRunning(true);
    await clock.resume();
    if (clockRef.current !== clock) {
      void clock.dispose(); // superseded or torn down while resuming
      return;
    }
    const clicks: Click[] = [];
    for (let b = 0; b * BEAT < DURATION; b++) clicks.push({ time: b * BEAT, accent: b % 4 === 0 });
    clock.setBuffer(makeClickTrack(clock.ctx, clicks, DURATION + 0.5));
    clock.sync.audioOffsetSeconds = 0; // measure raw
    clock.start(0, 0.3);
    setRingSeq((s) => s + 1); // key the ring animation to the audio start
    offsetsRef.current = [];
    setCount(0);
    setApplied(null);

    const loop = () => {
      if (clockRef.current !== clock) return; // a newer run (or stop) supersedes us
      clock.refresh(); // keep the sync anchor fresh
      force((x) => x + 1);
      rafRef.current = requestAnimationFrame(loop);
    };
    rafRef.current = requestAnimationFrame(loop);
  };

  const meanMs = trimmedMeanMs(offsetsRef.current);
  const rawMs = offsetsRef.current.map((s) => s * 1000);
  const allMean = rawMs.length ? rawMs.reduce((a, b) => a + b, 0) / rawMs.length : null;
  const sd =
    allMean != null && rawMs.length > 1
      ? Math.sqrt(rawMs.reduce((a, b) => a + (b - allMean) * (b - allMean), 0) / rawMs.length)
      : null;
  const applyMs = meanMs != null ? Math.round(-meanMs) : null;
  // The one average the screen talks about. Once the trimmed mean exists it IS
  // the number APPLY negates — showing the raw mean next to an APPLY built from
  // the trimmed one reads as two different verdicts on the same taps.
  const shownMean = meanMs ?? allMean;

  const apply = () => {
    if (applyMs == null) return;
    update({ audioOffsetMs: applyMs });
    setApplied(applyMs);
    setCalLog(pushCalLog(applyMs));
    stop();
  };

  // Taps come through the unified input bus, so you calibrate with whatever
  // you play with — same timestamp path as gameplay.
  useControls((e) => {
    if (!e.pressed || e.repeat) return;
    if (e.device === 'keyboard') e.nativeEvent?.preventDefault();
    if (e.role === 'back') {
      // Running → STOP this run but stay (a pad-reachable STOP); idle → leave.
      if (clockRef.current) stop();
      else onBack();
      return;
    }
    if (e.role === 'confirm') {
      if (!clockRef.current) {
        // Stopped WITH usable data: START takes the lit APPLY button, it must
        // not silently restart and wipe the taps. A fresh START comes after
        // applying (or with no data).
        if (applied === null && offsetsRef.current.length >= MIN_TAPS) apply();
        else void start();
      } else if (offsetsRef.current.length >= MIN_TAPS) {
        apply();
      }
      return;
    }
    const clock = clockRef.current;
    if (!clock) return;
    clock.refresh();
    const t = clock.songSecondsAtEvent(e.timeStampMs);
    if (t < 0.25) return; // skip lead-in
    const nearest = Math.round(t / BEAT) * BEAT;
    const err = t - nearest;
    if (Math.abs(err) > BEAT / 2) return;
    offsetsRef.current.push(err);
    setCount(offsetsRef.current.length);
  });

  // Metronome pulse, clock-derived (the CSS ring is the anticipation cue).
  const now = clockRef.current ? clockRef.current.sync.songSecondsAtPerf(performance.now()) : -1;
  const phase = now >= 0 ? now / BEAT - Math.floor(now / BEAT) : 0;
  const flash = now >= 0 && phase < 0.15;

  const tight = sd != null && sd <= 12;
  const primary = running || (applied === null && count >= MIN_TAPS) ? 'Use this offset' : 'Start';

  return (
    <Screen>
      <TitleBar title="Calibrate" back="Back to settings" onBack={onBack} />
      <div className="flex min-h-0 flex-1 gap-8 overflow-y-auto px-8 py-6">
        <div className="flex w-[280px] flex-none flex-col items-center gap-5">
          <div className="text-center">
            <div className="font-bold text-[20px] leading-tight">Tap on every beat</div>
            <p className="text-muted">Any arrow will do. Use whatever you play with.</p>
          </div>
          <div className="relative flex h-[161px] w-[161px] items-center justify-center">
            {running && (
              // Keyed to the click track's real start, so every cycle closes ON a click.
              <span
                key={ringSeq}
                className="absolute inset-0 rounded-full border-[5px] border-ink"
                style={{ animation: `beatRing ${BEAT * 1000}ms linear infinite 0.3s` }}
              />
            )}
            <div
              className={`absolute inset-[28px] rounded-full border-[5px] border-line ${flash ? 'bg-ink/30' : ''}`}
            />
            <div className="relative text-center">
              <div className="font-bold text-[44px] leading-none">{count}</div>
              <div className="text-muted">of {GOOD_TAPS} taps</div>
            </div>
          </div>
          <div className="flex w-full items-center gap-3">
            {running && (
              <Button className="flex-1!" onClick={stop}>
                Stop
              </Button>
            )}
            <Button
              primary
              className="h-[42px]! flex-1!"
              disabled={running && applyMs == null}
              onClick={() => (primary === 'Start' ? void start() : apply())}
            >
              {primary}
            </Button>
          </div>
          {applied !== null && (
            <div className="font-bold text-good">Audio offset is now {signed(applied)}</div>
          )}
          {calLog.length > 0 && (
            <div className="w-full">
              <Heading>Earlier results</Heading>
              {[...calLog].reverse().map((r) => (
                <div key={r.at} className="flex justify-between text-[14px] leading-[1.6]">
                  <span className="text-muted">{fmtWhen(r.at)}</span>
                  <span className="font-bold">{signed(r.ms)}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="flex min-w-0 flex-1 flex-col gap-5">
          <div>
            <Heading>Your taps</Heading>
            <div className="mt-2">
              <TapScatter ms={rawMs} meanMs={shownMean} height={230} />
            </div>
          </div>
          <div className="flex gap-5">
            <Reading
              label="Your average"
              value={shownMean == null ? '–' : signed(shownMean)}
              note={
                shownMean == null
                  ? undefined
                  : shownMean > 5
                    ? 'late'
                    : shownMean < -5
                      ? 'early'
                      : 'on time'
              }
            />
            <Reading
              label="Spread"
              value={sd == null ? '–' : `±${Math.round(sd)} ms`}
              note={sd == null ? undefined : tight ? 'steady' : 'uneven, tap some more'}
            />
            <Reading label="Offset in use" value={signed(settings.audioOffsetMs)} />
          </div>
          {applyMs != null && (
            <div>
              <Heading>With an offset of {signed(applyMs)}</Heading>
              <div className="mt-2">
                <TapScatter
                  ms={rawMs.map((v) => v + applyMs)}
                  meanMs={shownMean != null ? shownMean + applyMs : null}
                  height={100}
                />
              </div>
            </div>
          )}
          <p className="max-w-[448px] text-muted">
            The offset belongs to your speakers or headphones. Calibrate again when you change them.
          </p>
        </div>
      </div>
      <PartyBar />
      <KeyLegend
        actions={{
          updown: running ? 'Tap the beat' : null,
          leftright: running ? 'Tap the beat' : null,
          start: running && count < MIN_TAPS ? `${MIN_TAPS - count} more taps` : primary,
          select: running ? 'Stop' : 'Back to settings',
        }}
      />
    </Screen>
  );
}
