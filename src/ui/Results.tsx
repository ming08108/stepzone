/**
 * The results: how it went, where the points went, and how that compares. The
 * three actions are ordinary buttons walked by useMenuNav, so a pad, keyboard
 * and mouse all press the same thing.
 */
import { useEffect, useMemo, useState } from 'react';
import { chartKey, type ChartScore } from '../app/scores';
import { tapDancePoints } from '../gameplay/scoring';
import { getIdentity } from '../net/identity';
import { fetchLeaderboard } from '../net/leaderboard';
import type { LeaderboardResponse } from '../net/protocol';
import type { RoomPeer } from '../net/roomPeer';
import { HoldNoteScore, TapNoteScore } from '../notes/noteTypes';
import { difficultyToString } from '../song/difficulty';
import type { Song } from '../song/song';
import type { Steps } from '../song/steps';
import { DIFF_SLOT_NAMES, difficultySlot } from './difficultyUi';
import { gradeColor } from './grades';
import { TimingBar } from './hud/PlayHud';
import { JUDGMENT_TIERS } from './judgmentTiers';
import { Button, Heading, Screen } from './kit';
import { KeyLegend } from './KeyLegend';
import { RoomStandings } from './RoomStandings';
import { useSettings } from './SettingsContext';
import { useMenuNav } from './useMenuNav';

export interface Result {
  percent: number;
  grade: string;
  maxCombo: number;
  failed: boolean;
  counts: Record<number, number>;
  holdCounts: Record<number, number>;
  best: ChartScore | null;
  isNewRecord: boolean;
  offsets: number[];
  /** This run used a keyboard for notes, so it was held back from the board. */
  keyboardBlocked: boolean;
  /** These results are from watching a replay, not a fresh play. */
  isReplay: boolean;
}

interface Leak {
  label: string;
  color: string;
  count: number;
  /** Percentage points this cost. */
  lost: number;
}

/**
 * Where the missing percent went. Judgments cost their distance from a perfect
 * hit; dropped holds forfeit their 3 points, mines take 2, and after failing the
 * score freezes while notes keep passing — the remainder. Together the rows add
 * up to exactly 100 minus the score.
 */
function breakdown(result: Result): { leaks: Leak[]; taps: number } {
  const count = (tns: TapNoteScore) => result.counts[tns] ?? 0;
  const holds = (hns: HoldNoteScore) => result.holdCounts[hns] ?? 0;
  const perfect = tapDancePoints(TapNoteScore.W1);
  const taps = JUDGMENT_TIERS.reduce((n, [tns]) => n + count(tns), 0);
  const dropped = holds(HoldNoteScore.LetGo) + holds(HoldNoteScore.Missed);
  const possible = taps * perfect + (dropped + holds(HoldNoteScore.Held)) * 3;
  const cost = (points: number) => (possible > 0 ? (points / possible) * 100 : 0);

  const leaks: Leak[] = JUDGMENT_TIERS.map(([tns, label, color]) => ({
    label,
    color,
    count: count(tns),
    lost: cost(count(tns) * (perfect - tapDancePoints(tns))),
  }));
  const mines = count(TapNoteScore.HitMine);
  if (dropped > 0) {
    leaks.push({
      label: 'Dropped holds',
      color: 'var(--color-ink)',
      count: dropped,
      lost: cost(dropped * 3),
    });
  }
  if (mines > 0) {
    leaks.push({
      label: 'Mines hit',
      color: 'var(--color-ink)',
      count: mines,
      lost: cost(mines * 2),
    });
  }
  const rest = 100 - result.percent * 100 - leaks.reduce((sum, l) => sum + l.lost, 0);
  if (result.failed && rest > 0.05) {
    leaks.push({ label: 'After failing', color: 'var(--color-muted)', count: 0, lost: rest });
  }
  return { leaks, taps };
}

export function Results({
  song,
  chart,
  result,
  pbPercent,
  rate,
  isPractice,
  room,
  onContinue,
  onRetry,
  onWatchReplay,
}: {
  song: Song;
  chart: Steps;
  result: Result;
  /** Your stored best BEFORE this run (0..1), or null. */
  pbPercent: number | null;
  rate: number;
  isPractice: boolean;
  /** The race this was, if it was one. */
  room: RoomPeer | null;
  onContinue: () => void;
  onRetry: () => void;
  onWatchReplay: () => void;
}) {
  const { settings } = useSettings();
  const [revealed, setRevealed] = useState(room === null);
  useMenuNav(onContinue);

  const percent = result.percent * 100;
  const { leaks, taps } = useMemo(() => breakdown(result), [result]);
  const worst = leaks.reduce((a, b) => (b.lost > a.lost ? b : a));

  const caveat = result.isReplay
    ? 'This was a replay, so nothing was recorded.'
    : isPractice
      ? 'Practice runs aren’t saved.'
      : result.keyboardBlocked
        ? 'Keyboard plays aren’t sent to the leaderboard.'
        : rate !== 1
          ? `Played at ${rate.toFixed(2)}×, so your best at normal speed is unchanged.`
          : null;
  const comparable = !result.isReplay && !isPractice && rate === 1;
  const delta = comparable && pbPercent !== null ? percent - pbPercent * 100 : null;

  const [board, setBoard] = useState<LeaderboardResponse | null>(null);
  useEffect(() => {
    if (room) return;
    let alive = true;
    // Let this run's own submission land before reading the board.
    const t = setTimeout(() => {
      void fetchLeaderboard(chartKey(song, chart), rate, 10).then((b) => {
        if (alive) setBoard(b);
      });
    }, 600);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [song, chart, rate, room]);
  const me = getIdentity().playerId;

  const recentMs = result.offsets.slice(-60).map((o) => o * 1000);
  const meanMs = recentMs.length ? recentMs.reduce((a, b) => a + b, 0) / recentMs.length : null;
  const attempts = result.best?.history?.slice(-8) ?? [];
  const low = Math.min(...attempts) - 0.01;
  const high = Math.max(...attempts);
  const slot = difficultySlot(difficultyToString(chart.difficulty));

  return (
    <Screen slot={slot} className="z-[2]">
      <div className="flex h-[84px] flex-none items-center gap-5 bg-panel px-10">
        <span className="heavy bg-armed px-3 py-1.5 text-[23px] leading-none text-void">
          {DIFF_SLOT_NAMES[slot]} {chart.meter}
        </span>
        <span className="heavy truncate text-[32px]">{song.displayFullTitle || 'Untitled'}</span>
        <span className="truncate text-[21px] text-muted">{song.artist}</span>
      </div>

      <div className="flex min-h-0 flex-1 gap-14 overflow-hidden px-10 pt-9">
        <div className="flex w-[430px] flex-none flex-col gap-6">
          <div>
            <div
              className="heavy text-[160px] leading-[0.82]"
              style={{
                color: gradeColor(result.grade),
                animation: 'slamIn 420ms cubic-bezier(.2,.9,.3,1) both',
              }}
            >
              {result.grade}
            </div>
            <div className="heavy mt-6 text-[72px] leading-[0.9]">{percent.toFixed(2)}%</div>
            <div className="mt-3 text-[23px] text-muted">
              <span className={`font-bold ${result.failed ? 'text-accent' : 'text-good'}`}>
                {result.failed ? 'Failed' : 'Cleared'}
              </span>
              {delta !== null && (
                <>
                  ,{' '}
                  <span className={`font-bold ${delta >= 0 ? 'text-good' : 'text-warn'}`}>
                    {delta >= 0 ? '+' : ''}
                    {delta.toFixed(2)}
                  </span>{' '}
                  against your best
                </>
              )}
              {comparable && pbPercent === null && ', your first score here'}
            </div>
            {result.isNewRecord && !result.failed && (
              <div className="heavy mt-3 inline-block bg-armed px-3 py-1 text-[25px] text-void">
                New record
              </div>
            )}
          </div>
          {caveat && <div className="text-[20px] text-warn">{caveat}</div>}
          <div>
            <Heading>Timing</Heading>
            <div className="mt-2">
              <TimingBar recentMs={recentMs} meanMs={meanMs} />
            </div>
            {meanMs !== null && Math.abs(meanMs) > 5 && (
              <div className="mt-2 text-[18px] text-muted">
                An audio offset of {Math.round(settings.audioOffsetMs - meanMs)} ms would center it.
              </div>
            )}
          </div>
        </div>

        <div className="min-w-0 flex-1">
          {room ? (
            <RoomStandings room={room} revealed={revealed} onRevealed={() => setRevealed(true)} />
          ) : (
            <>
              <Heading>Where the points went</Heading>
              <div className="mt-3 mb-4 flex h-[18px] gap-[3px]">
                {leaks.map(
                  (l) =>
                    l.count > 0 && (
                      <div key={l.label} style={{ flex: l.count, background: l.color }} />
                    ),
                )}
              </div>
              <div className="text-[24px] leading-[1.75]">
                {leaks.map((l) => (
                  <div key={l.label} className="flex">
                    <span className="flex-1 font-semibold" style={{ color: l.color }}>
                      {l.label}
                    </span>
                    <span className="w-[110px] text-right font-bold">{l.count || ''}</span>
                    <span className="w-[140px] text-right text-muted">
                      {l.lost > 0.004 ? `−${l.lost.toFixed(2)}%` : ''}
                    </span>
                  </div>
                ))}
                <div className="mt-2 flex border-t-2 border-line pt-1">
                  <span className="flex-1 text-muted">Max combo</span>
                  <span className="w-[110px] text-right font-bold">{result.maxCombo}</span>
                  <span className="w-[140px] text-right text-muted">of {taps}</span>
                </div>
              </div>
              {worst.lost > 0.05 && worst.count > 0 && (
                <div className="mt-4 text-[20px] text-muted">
                  Most of what you lost was{' '}
                  <span className="font-bold text-ink">
                    {worst.count} {worst.label.toLowerCase()}
                  </span>
                  , costing {worst.lost.toFixed(2)}%.
                </div>
              )}
            </>
          )}
        </div>

        {!room && (
          <div className="flex w-[400px] flex-none flex-col gap-8">
            {attempts.length > 1 && (
              <div>
                <Heading>Your last {attempts.length} plays</Heading>
                <div className="mt-3 flex h-[130px] items-end gap-2">
                  {attempts.map((a, i) => (
                    <div
                      key={i}
                      className="flex h-full flex-1 flex-col justify-end text-center text-[16px] font-bold"
                    >
                      {(a * 100).toFixed(1)}
                      <div
                        className={i === attempts.length - 1 ? 'bg-armed' : 'bg-line'}
                        style={{ height: `${10 + ((a - low) / (high - low)) * 70}%` }}
                      />
                    </div>
                  ))}
                </div>
              </div>
            )}
            {board && board.rows.length > 0 && (
              <div>
                <Heading right={`${board.total} ${board.total === 1 ? 'player' : 'players'}`}>
                  Leaderboard
                </Heading>
                <div className="mt-2 text-[21px]">
                  {board.rows.slice(0, 8).map((r) => (
                    <div
                      key={r.playerId}
                      className={`flex gap-3 px-3 py-1 ${r.playerId === me ? 'bg-armed font-bold text-void' : ''}`}
                    >
                      <span className="w-[40px]">#{r.rank}</span>
                      <span className="min-w-0 flex-1 truncate">{r.playerName}</span>
                      <span className="font-bold">{(r.percent * 100).toFixed(2)}%</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      <div className="flex flex-none gap-4 px-10 py-6">
        <Button
          primary
          className="h-[60px]! min-w-[230px] text-[25px]!"
          onClick={() => (revealed ? onContinue() : setRevealed(true))}
        >
          {revealed ? 'Continue' : 'Skip'}
        </Button>
        {!room && (
          <Button className="h-[60px]! min-w-[170px] text-[22px]!" onClick={onRetry}>
            Play again
          </Button>
        )}
        {!room && !result.isReplay && (
          <Button className="h-[60px]! min-w-[170px] text-[22px]!" onClick={onWatchReplay}>
            Watch replay
          </Button>
        )}
      </div>
      <KeyLegend
        actions={{
          leftright: room ? null : 'Choose',
          start: room ? (revealed ? 'Continue' : 'Skip') : 'Confirm',
          select: 'Back to songs',
        }}
      />
    </Screen>
  );
}
