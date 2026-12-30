/**
 * Everything on the gameplay screen that isn't the note field: score, timing,
 * the shape of the chart, judgments and song info. DOM over the canvas, updated
 * at HUD_HZ, so the render loop never waits on it.
 *
 * Drawn for a 1920×1080 stage and zoomed to the window. All text sits on a
 * solid panel — song videos can be any colour.
 */
import { memo, useMemo, type CSSProperties, type ReactNode } from 'react';
import type { ChartStats } from '../../analysis/chartStats';
import type { HudDensity, NoteSkin } from '../../game/playOptions';
import { TapNoteScore } from '../../notes/noteTypes';
import { A3_JUDGMENT } from '../../render/gpu/ddrA3Art';
import { difficultyToString } from '../../song/difficulty';
import type { Song } from '../../song/song';
import type { Steps } from '../../song/steps';
import { difficultyColor, difficultySlot } from '../difficultyUi';
import type { UiSize } from '../../app/settings';
import { gradeColor } from '../grades';
import { useSettings } from '../SettingsContext';
import { chartStatsOf, formatTime, ChartTag } from '../kit';
import { fieldMetrics } from './fieldMetrics';
import type { HudTelemetry } from './useHudTelemetry';

/** The panel and bottom bar follow Settings, Interface size; the field doesn't. */
const HUD_SIZE: Record<UiSize, number> = { small: 0.88, medium: 1, large: 1.25 };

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
      <div className="relative h-[36px] overflow-hidden rounded-[3px] bg-raised">
        <div className="absolute inset-y-0 left-1/2 w-px bg-muted" />
        {recentMs.map((ms, i) => (
          <div
            key={i}
            className="absolute inset-y-[6px] w-[2px]"
            style={{
              left: `${timingX(ms)}%`,
              background: tickColor(ms),
              opacity: 0.3 + 0.7 * ((i + 1) / recentMs.length),
            }}
          />
        ))}
        {meanMs != null && (
          <div
            className="absolute inset-y-0 -ml-[1px] w-[3px] bg-ink"
            style={{ left: `${timingX(meanMs)}%` }}
          />
        )}
      </div>
      <div className="mt-1 flex justify-between text-[0.85em] text-muted">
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
    <div className="relative h-full w-[36px] bg-base/80">
      <TimelineBars stats={stats} />
      <div
        className="absolute -inset-x-[4px] h-[3px] bg-ink"
        style={{ top: `${progress * 100}%` }}
      />
      {stream != null && (
        <div
          className="absolute left-[46px] -mt-[13px] rounded-[3px] bg-base/85 px-2 text-[18px] leading-[28px] font-semibold whitespace-nowrap text-warn"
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
  stepPad,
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
  /** The dance pad, under the score panel. */
  stepPad?: ReactNode;
}) {
  const stats = useMemo(() => chartStatsOf(song, chart), [song, chart]);
  const m = fieldMetrics(viewport.w, viewport.h, numTracks, skin, reverse);
  const full = density === 'full';
  // Field edges in stage pixels.
  const fieldLeft = m.fieldLeft / m.k;
  const fieldRight = m.fieldRight / m.k;
  const stageW = viewport.w / m.k;
  const { uiSize, badStepWord } = useSettings().settings;
  const size = HUD_SIZE[uiSize];
  const judgments = A3_JUDGMENT[badStepWord];
  const columnLeft = Math.min(fieldRight + (full ? 220 : 60), stageW - 340 * size);
  const columnWidth = Math.min(340 * size, stageW - columnLeft - 30);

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
          className={`absolute top-[24px] rounded-[3px] px-2 text-[16px] font-semibold ${danger ? 'bg-[#e01818]' : 'bg-base/85'}`}
          style={{ left: fieldLeft }}
        >
          {danger ? 'Danger' : 'Life'} {Math.round(t.life * 100)}%
        </div>
      )}

      {full && stats && (
        <div className="absolute top-[40px] bottom-[94px]" style={{ left: fieldRight + 34 }}>
          <ChartTimeline stats={stats} elapsed={t.elapsed} />
        </div>
      )}

      <div
        className="absolute top-[36px] bottom-[74px] flex flex-col gap-5"
        style={{ zoom: size, left: columnLeft / size, width: columnWidth / size }}
      >
        <div className="flex flex-none flex-col gap-4 rounded-[6px] bg-base/85 p-5 text-[18px]">
          <div>
            <div className="score flex items-baseline justify-between leading-[0.9]">
              <span className="text-[64px]">
                {percent.toFixed(2)}
                <span className="text-[32px]">%</span>
              </span>
              <span className="text-[52px]" style={{ color: gradeColor(t.score?.grade ?? '') }}>
                {t.score?.grade}
              </span>
            </div>
            <div className="mt-2 text-muted">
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
            <div className="leading-[1.5]">
              {TALLY_ORDER.map((tns) => (
                <div key={tns} className="flex justify-between">
                  <span className="font-semibold" style={{ color: judgments[tns]?.color }}>
                    {judgments[tns]?.label}
                  </span>
                  <span className="font-bold">{t.counts[tns] ?? 0}</span>
                </div>
              ))}
              <div className="mt-1 flex justify-between border-t border-line pt-1">
                <span className="text-muted">Max combo</span>
                <span className="font-bold">{t.maxCombo}</span>
              </div>
            </div>
          )}
        </div>
        {stepPad}
      </div>

      <div
        className="pointer-events-auto absolute inset-x-0 bottom-0 flex h-[54px] items-center gap-4 bg-base/95 px-5 text-[17px] whitespace-nowrap"
        style={{ zoom: size }}
      >
        <div className="absolute inset-x-0 top-0 h-[3px] bg-raised">
          <div className="h-full bg-armed" style={{ width: `${progress * 100}%` }} />
        </div>
        <ChartTag slot={difficultySlot(difficulty)} meter={chart.meter} />
        <span className="truncate text-[20px] font-bold">
          {song.displayFullTitle || 'Untitled'}
        </span>
        <span className="truncate text-muted">{song.artist}</span>
        {musicRate !== 1 && <span className="font-bold text-warn">{musicRate.toFixed(2)}×</span>}
        {note && <span className="font-bold text-warn">{note}</span>}
        <span className="flex-1" />
        {length > 0 && <span className="font-bold">{formatTime(length - t.elapsed)} left</span>}
        <QuitHint />
        <button
          onClick={onFullscreen}
          className="h-[34px] rounded-[4px] border border-line bg-raised px-3 font-semibold hover:border-faint"
        >
          Fullscreen
        </button>
        <span className="w-[64px] text-right text-muted">{fps} fps</span>
      </div>
    </div>
  );
}

/** How a pad player leaves a song. */
export function QuitHint() {
  return (
    <span className="flex items-center gap-2 text-muted">
      <span className="rounded-[3px] border border-faint px-[6px] text-[0.8em] font-bold text-ink">
        SELECT
      </span>
      Hold to quit
    </span>
  );
}
