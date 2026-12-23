/**
 * The right pane: the one chart you are about to play, in the order you need it
 * — what it is, which difficulty is armed, how you've done, how hard it is, and
 * the button.
 */
import { useMemo } from 'react';
import { chartKey, type ChartScore } from '../app/scores';
import { getIdentity } from '../net/identity';
import { bestChartsPerSlot, DIFF_SLOT_NAMES } from './difficultyUi';
import {
  BestPair,
  Button,
  ChartTally,
  DensityGraph,
  DifficultyLadder,
  formatTime,
  Heading,
  useChartStats,
} from './kit';
import { useSettings } from './SettingsContext';
import type { SongVM } from './songSelectModel';
import { artGradient } from './songSelectUi';
import { useLeaderboard } from './useLeaderboard';

const RANKS_SHOWN = 4;

export function SongInspector({
  vm,
  slot,
  scores,
  startLabel,
  onPickSlot,
  onStart,
}: {
  vm: SongVM | null;
  /** The difficulty START would play. */
  slot: number;
  scores: Record<string, ChartScore>;
  /** Replaces "Start" when START means something else (a room guest). */
  startLabel?: string;
  onPickSlot: (slot: number) => void;
  onStart: () => void;
}) {
  const entry = vm?.entry ?? null;
  const song = entry?.song ?? null;
  const chart = useMemo(
    () => (song ? (bestChartsPerSlot(song)[slot] ?? null) : null),
    [song, slot],
  );
  const stats = useChartStats(song, chart);
  const board = useLeaderboard(entry, slot);
  const { settings } = useSettings();

  // The list's bests go by name and level; once the chart is parsed its own
  // record is exact. (Settled stats gate the hash so scrolling never pays it.)
  const best = useMemo(
    () => (stats && song && chart && scores[chartKey(song, chart)]) || vm?.bests[slot] || null,
    [stats, song, chart, scores, vm, slot],
  );

  const me = getIdentity().playerId;
  const rows = typeof board === 'string' ? [] : board.rows;
  const mine = rows.find((r) => r.playerId === me);
  const ranks = rows.slice(0, RANKS_SHOWN);
  if (mine && !ranks.includes(mine)) ranks[RANKS_SHOWN - 1] = mine;

  const level = vm?.levels[slot];
  const art = entry?.bannerUrl;

  return (
    <div className="flex w-[430px] flex-none flex-col bg-panel">
      <div
        className="h-[150px] flex-none bg-cover bg-center"
        style={{ backgroundImage: art ? `url(${art})` : artGradient(vm?.title ?? '') }}
      />
      <div className="flex min-h-0 flex-1 flex-col gap-[14px] overflow-hidden px-6 pt-4 pb-5">
        <div>
          <div className="heavy line-clamp-2 text-[32px] leading-[1.08]">
            {vm?.title ?? 'No song selected'}
          </div>
          <div className="truncate text-[19px] text-muted">{vm?.artist}</div>
          <div className="flex gap-4 truncate text-[17px] text-muted">
            {vm?.bpm && <span>{vm.bpm} BPM</span>}
            {stats && <span>{formatTime(stats.lengthSeconds)}</span>}
            {vm?.pack && <span className="truncate">{vm.pack}</span>}
          </div>
        </div>

        <DifficultyLadder
          levels={vm?.levels ?? [null, null, null, null, null]}
          slot={slot}
          onPick={onPickSlot}
        />

        <BestPair best={best} world={rows[0] ?? null} rate={settings.musicRate} />

        <div>
          <Heading right={stats ? `peak ${stats.peakNps.toFixed(1)} notes/s` : undefined}>
            Density
          </Heading>
          <DensityGraph stats={stats} />
          {stats && (
            <div className="mt-2">
              <ChartTally stats={stats} />
            </div>
          )}
        </div>

        {ranks.length > 1 && typeof board !== 'string' && (
          <div className="min-h-0 overflow-hidden">
            <Heading right={`${board.total} ${board.total === 1 ? 'player' : 'players'}`}>
              Ranks
            </Heading>
            {ranks.map((r) => (
              <div
                key={r.playerId}
                className={`flex gap-3 text-[18px] leading-[1.5] ${r.playerId === me ? 'font-bold text-armed' : ''}`}
              >
                <span className="w-[34px]">#{r.rank}</span>
                <span className="min-w-0 flex-1 truncate">{r.playerName}</span>
                <span className="font-bold">{(r.percent * 100).toFixed(2)}%</span>
              </div>
            ))}
          </div>
        )}
      </div>
      <Button
        primary
        tabIndex={-1}
        onClick={onStart}
        disabled={level == null}
        className="mx-6 mb-6 h-[64px]! text-[27px]!"
      >
        {startLabel ??
          (level == null ? 'No chart to play' : `Start ${DIFF_SLOT_NAMES[slot]} ${level}`)}
      </Button>
    </div>
  );
}
