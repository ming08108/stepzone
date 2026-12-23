/**
 * The few seconds before a song: the chart's shape, the score to beat, and the
 * settings you're about to play under — the last chance to notice one left on
 * from yesterday.
 */
import { useEffect, useMemo, useState } from 'react';
import { chartKey, loadScores } from '../app/scores';
import { DEFAULT_PLAY_OPTIONS } from '../game/playOptions';
import type { Settings } from '../app/settings';
import { fetchLeaderboard } from '../net/leaderboard';
import type { LeaderboardResponse } from '../net/protocol';
import { difficultyToString } from '../song/difficulty';
import type { Song } from '../song/song';
import type { Steps } from '../song/steps';
import { DIFF_SLOT_NAMES, difficultySlot } from './difficultyUi';
import { ChartTally, chartStatsOf, DensityGraph, formatTime, Heading, Screen } from './kit';

/** The active settings; everything after the speed is off its default. */
function modsInPlay(s: Settings, rate: number): string[] {
  const d = DEFAULT_PLAY_OPTIONS;
  const mods = [
    s.scrollMode === 'X' ? `Speed ${s.scrollValue}×` : `Speed ${s.scrollMode}${s.scrollValue}`,
  ];
  if (rate !== 1) mods.push(`Music ${rate.toFixed(2)}×`);
  if (s.turn !== d.turn) mods.push(`Turn ${s.turn}`);
  if (s.reverse) mods.push('Reverse scroll');
  if (s.noteSkin !== d.noteSkin) mods.push('Simply Love skin');
  if (s.bgMode !== d.bgMode) mods.push(`Background ${s.bgMode}`);
  return mods;
}

export function LoadingSplash({
  song,
  chart,
  settings,
  rate,
  status,
  progress,
}: {
  song: Song;
  chart: Steps;
  settings: Settings;
  rate: number;
  status: string;
  /** 0..1. */
  progress: number;
}) {
  const stats = useMemo(() => chartStatsOf(song, chart), [song, chart]);
  const best = useMemo(() => loadScores()[chartKey(song, chart)] ?? null, [song, chart]);
  const [board, setBoard] = useState<LeaderboardResponse | null>(null);
  useEffect(() => {
    let alive = true;
    void fetchLeaderboard(chartKey(song, chart), rate, 10).then((b) => {
      if (alive) setBoard(b);
    });
    return () => {
      alive = false;
    };
  }, [song, chart, rate]);
  // The rival just above you: what a small improvement buys.
  const next = best && board?.rows.filter((r) => r.percent > best.percent).pop();
  const slot = difficultySlot(difficultyToString(chart.difficulty));

  return (
    <Screen slot={slot} className="z-[2] justify-center gap-10 px-[110px]">
      <div>
        <div className="heavy inline-block bg-armed px-4 py-2 text-[30px] leading-none text-void">
          {DIFF_SLOT_NAMES[slot]} {chart.meter}
        </div>
        <div className="heavy mt-5 line-clamp-2 text-[84px] leading-[1.15]">
          {song.displayFullTitle || 'Untitled'}
        </div>
        <div className="flex gap-6 text-[28px] text-muted">
          <span>{song.artist}</span>
          {stats && <span>{formatTime(stats.lengthSeconds)}</span>}
        </div>
      </div>

      <div className="flex gap-16">
        <div className="min-w-0 flex-1">
          <Heading right={stats && `peak ${stats.peakNps.toFixed(1)} notes/s`}>Density</Heading>
          <div className="mt-2 mb-3">
            <DensityGraph stats={stats} height={130} />
          </div>
          {stats && <ChartTally stats={stats} />}
        </div>
        <div className="w-[380px] text-[21px] text-muted">
          {best ? 'Score to beat' : 'First time on this chart'}
          {best && (
            <div className="heavy text-[60px] leading-[1.1] text-ink">
              {(best.percent * 100).toFixed(2)}%
            </div>
          )}
          {best && next && (
            <div>
              <span className="font-bold text-ink">
                +{((next.percent - best.percent) * 100).toFixed(2)}
              </span>{' '}
              more passes {next.playerName}
            </div>
          )}
        </div>
      </div>

      <div>
        <div className="mb-3 flex flex-wrap gap-x-8 text-[23px] font-semibold">
          {modsInPlay(settings, rate).map((mod, i) => (
            <span key={mod} className={i > 0 ? 'text-warn' : ''}>
              {mod}
            </span>
          ))}
          <span className="flex-1" />
          <span className="text-muted">{status}</span>
        </div>
        <div className="h-[10px] bg-raised">
          <div
            className="h-full bg-armed transition-[width] duration-300"
            style={{ width: `${progress * 100}%` }}
          />
        </div>
      </div>
    </Screen>
  );
}
