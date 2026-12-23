/**
 * Everything on the gameplay screen that isn't the note field: score, timing,
 * the shape of the chart, judgments and song info. DOM over the canvas, updated
 * at HUD_HZ, so the render loop never waits on it.
 *
 * Drawn for a 1920×1080 stage and zoomed to the window. All text sits on a
 * solid panel — song videos can be any colour.
 */
import { memo, useMemo, type CSSProperties } from 'react';
import type { ChartStats } from '../../analysis/chartStats';
import type { HudDensity, NoteSkin } from '../../game/playOptions';
import { TapNoteScore } from '../../notes/noteTypes';
import { A3_JUDGMENT } from '../../render/gpu/ddrA3Art';
import { difficultyToString } from '../../song/difficulty';
import type { Song } from '../../song/song';
import type { Steps } from '../../song/steps';
import { difficultyColor, DIFF_SLOT_NAMES, difficultySlot } from '../difficultyUi';
import { gradeColor } from '../grades';
import { chartStatsOf, formatTime } from '../kit';
import { fieldMetrics } from './fieldMetrics';
import type { HudTelemetry } from './useHudTelemetry';

/** Wider than any judgment window, so a tick never clamps silently. */
export const TIMING_RANGE_MS = 90;

/** Tick colour by |error|, matching the judgment it corresponds to. */
export function tickColor(ms: number): string {
  const a = Math.abs(ms);
  if (a <= 11) return '#38f0ff';
  if (a <= 23) return '#ffd23d';
  if (a <= 45) return '#59f07f';
  return '#c86bff';
}

export const timingX = (ms: number): number =>
  50 + (Math.max(-TIMING_RANGE_MS, Math.min(TIMING_RANGE_MS, ms)) / TIMING_RANGE_MS) * 50;

export const driftLabel = (ms: number): string =>
  Math.abs(ms) <= 5 ? 'on time' : `${Math.abs(ms).toFixed(0)} ms ${ms > 0 ? 'late' : 'early'}`;

const TALLY_ORDER = [
  TapNoteScore.W1,
  TapNoteScore.W2,
  TapNoteScore.W3,
  TapNoteScore.W4,
  TapNoteScore.W5,
  TapNoteScore.Miss,
] as const;

/** Recent taps from early (left) to late (right); the newest are brightest. */
export function TimingBar({ recentMs, meanMs }: { recentMs: number[]; meanMs: number | null }) {
  return (
    <div>
      <div className="relative h-[52px] overflow-hidden bg-raised">
        <div className="absolute inset-y-0 left-1/2 -ml-px w-[2px] bg-muted" />
        {recentMs.map((ms, i) => (
          <div
            key={i}
            className="absolute inset-y-[8px] w-[3px]"
            style={{
              left: `${timingX(ms)}%`,
              background: tickColor(ms),
              opacity: 0.3 + 0.7 * ((i + 1) / recentMs.length),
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
      <div className="mt-1 flex justify-between text-[18px] text-muted">
        <span>Early</span>
        {meanMs != null && <span className="font-bold text-ink">{driftLabel(meanMs)}</span>}
        <span>Late</span>
      </div>
    </div>
  );
}

/** Seconds until the next sustained dense passage, or null if none is near. */
function nextStream(stats: ChartStats, now: number): number | null {
  const bin = stats.nps.find((b) => b.t0 > now + 2 && b.h >= 0.8);
  return bin && bin.t0 <= now + 40 ? bin.t0 - now : null;
}

/** The chart's density, top to bottom. Memoised: it never changes mid-song. */
const TimelineBars = memo(function TimelineBars({ stats }: { stats: ChartStats }) {
  const path = useMemo(() => {
    const y = (t: number) => ((t / Math.max(0.001, stats.lengthSeconds)) * 100).toFixed(2);
    const bars = stats.nps.map((b) => {
      const x = (8 + b.h * 92).toFixed(1);
      return `L${x} ${y(b.t0)}L${x} ${y(b.t1)}`;
    });
    const last = stats.nps[stats.nps.length - 1];
    return last ? `M0 ${y(stats.nps[0].t0)}${bars.join('')}L0 ${y(last.t1)}Z` : '';
  }, [stats]);
  return (
    <svg className="h-full w-full text-faint" viewBox="0 0 100 100" preserveAspectRatio="none">
      <path d={path} fill="currentColor" />
    </svg>
  );
});

function ChartTimeline({ stats, elapsed }: { stats: ChartStats; elapsed: number }) {
  const progress = Math.max(0, Math.min(1, elapsed / Math.max(0.001, stats.lengthSeconds)));
  const stream = nextStream(stats, elapsed);
  return (
    <div className="relative h-full w-[60px] bg-base/85">
      <TimelineBars stats={stats} />
      <div
        className="absolute -inset-x-[6px] h-[4px] bg-ink"
        style={{ top: `${progress * 100}%` }}
      />
      {stream != null && (
        <div
          className="absolute left-[72px] -mt-[18px] bg-warn px-3 py-1 text-[20px] font-bold whitespace-nowrap text-void"
          style={{ top: `${Math.min(92, progress * 100)}%` }}
        >
          Stream in {Math.ceil(stream)}
        </div>
      )}
    </div>
  );
}

export function PlayHud({
  song,
  chart,
  telemetry: t,
  density,
  skin,
  reverse,
  numTracks = 4,
  musicRate,
  pbPercent,
  note,
  fps,
  viewport,
  onFullscreen,
}: {
  song: Song;
  chart: Steps;
  telemetry: HudTelemetry;
  density: HudDensity;
  skin: NoteSkin;
  reverse: boolean;
  numTracks?: number;
  musicRate: number;
  /** Your stored best on this chart, 0..1, or null if there isn't one. */
  pbPercent: number | null;
  /** What kind of run this is, when it isn't a normal one. */
  note?: string | null;
  fps: number;
  viewport: { w: number; h: number };
  onFullscreen: () => void;
}) {
  const stats = useMemo(() => chartStatsOf(song, chart), [song, chart]);
  const m = fieldMetrics(viewport.w, viewport.h, numTracks, skin, reverse);
  const full = density === 'full';
  // Field edges in stage pixels.
  const fieldLeft = m.fieldLeft / m.k;
  const fieldRight = m.fieldRight / m.k;
  const stageW = viewport.w / m.k;
  const columnLeft = Math.min(fieldRight + (full ? 250 : 60), stageW - 380);
  const columnWidth = Math.min(440, stageW - columnLeft - 30);

  const percent = (t.score?.percent ?? 0) * 100;
  const delta = t.score && pbPercent !== null ? percent - pbPercent * 100 : null;
  const length = stats?.lengthSeconds ?? 0;
  const progress = length > 0 ? Math.max(0, Math.min(1, t.elapsed / length)) : 0;
  const difficulty = difficultyToString(chart.difficulty);

  // Danger is a red vignette: you see it without looking away from the arrows.
  const danger = !t.failed && t.life < 0.25;
  const dangerAlpha = danger ? 0.12 + 0.28 * (1 - t.life / 0.25) : 0;

  return (
    <div
      className="pointer-events-none absolute inset-0 z-[3] font-display text-ink"
      style={{ zoom: m.k, '--armed': difficultyColor(difficulty) } as CSSProperties}
    >
      {danger && (
        <div
          className="absolute inset-0"
          style={{ boxShadow: `inset 0 0 190px 60px rgba(224,24,24,${dangerAlpha.toFixed(2)})` }}
        />
      )}

      {/* Above the life gauge the field draws; reverse has none up here. */}
      {!reverse && (
        <div
          className={`absolute top-[24px] px-2 text-[18px] font-bold ${danger ? 'bg-[#e01818]' : 'bg-base/85'}`}
          style={{ left: fieldLeft }}
        >
          {danger ? 'Danger' : 'Life'} {Math.round(t.life * 100)}%
        </div>
      )}

      {full && stats && (
        <div className="absolute top-[40px] bottom-[118px]" style={{ left: fieldRight + 34 }}>
          <ChartTimeline stats={stats} elapsed={t.elapsed} />
        </div>
      )}

      <div
        className="absolute top-[40px] flex flex-col gap-6 bg-base/85 p-7"
        style={{ left: columnLeft, width: columnWidth }}
      >
        <div>
          <div className="heavy flex items-baseline justify-between leading-[0.9]">
            <span className="text-[88px]">
              {percent.toFixed(2)}
              <span className="text-[44px]">%</span>
            </span>
            <span className="text-[72px]" style={{ color: gradeColor(t.score?.grade ?? '') }}>
              {t.score?.grade}
            </span>
          </div>
          <div className="mt-3 text-[21px] text-muted">
            {pbPercent === null ? (
              'No best on this chart yet'
            ) : delta === null ? (
              `Your best is ${(pbPercent * 100).toFixed(2)}%`
            ) : (
              <>
                <span className={`font-bold ${delta >= 0 ? 'text-good' : 'text-warn'}`}>
                  {delta >= 0 ? '+' : ''}
                  {delta.toFixed(2)}
                </span>{' '}
                against your best
              </>
            )}
          </div>
        </div>

        <TimingBar recentMs={t.recentMs} meanMs={t.meanMs} />

        {full && (
          <div className="text-[23px] leading-[1.5]">
            {TALLY_ORDER.map((tns) => (
              <div key={tns} className="flex justify-between">
                <span className="font-semibold" style={{ color: A3_JUDGMENT[tns]?.color }}>
                  {A3_JUDGMENT[tns]?.label}
                </span>
                <span className="font-bold">{t.counts[tns] ?? 0}</span>
              </div>
            ))}
            <div className="mt-1 flex justify-between border-t-2 border-line pt-1">
              <span className="text-muted">Max combo</span>
              <span className="font-bold">{t.maxCombo}</span>
            </div>
          </div>
        )}
      </div>

      <div className="pointer-events-auto absolute inset-x-0 bottom-0 flex h-[78px] items-center gap-6 bg-base px-7 text-[21px] whitespace-nowrap">
        <div className="absolute inset-x-0 top-0 h-[6px] bg-raised">
          <div className="h-full bg-armed" style={{ width: `${progress * 100}%` }} />
        </div>
        <span className="heavy bg-armed px-3 py-1 text-[23px] leading-none text-void">
          {DIFF_SLOT_NAMES[difficultySlot(difficulty)]} {chart.meter}
        </span>
        <span className="truncate text-[27px] font-bold">
          {song.displayFullTitle || 'Untitled'}
        </span>
        <span className="truncate text-muted">{song.artist}</span>
        {musicRate !== 1 && <span className="font-bold text-warn">{musicRate.toFixed(2)}×</span>}
        {note && <span className="font-bold text-warn">{note}</span>}
        <span className="flex-1" />
        {length > 0 && <span className="font-bold">{formatTime(length - t.elapsed)} left</span>}
        <QuitHint />
        <button onClick={onFullscreen} className="h-[44px] bg-raised px-4 font-bold hover:bg-line">
          Fullscreen
        </button>
        <span className="w-[84px] text-right text-muted">{fps} fps</span>
      </div>
    </div>
  );
}

/** How a pad player leaves a song. */
export function QuitHint() {
  return (
    <span className="flex items-center gap-3 text-muted">
      <span className="rounded-[5px] bg-ink px-2 py-[2px] text-[16px] font-bold text-void">
        SELECT
      </span>
      Hold to quit
    </span>
  );
}
