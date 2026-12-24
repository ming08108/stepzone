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
import { gradeColor } from './grades';
import { SKIN_NAMES, speedLabel } from './playOptionsUi';
import { useSettings } from './SettingsContext';
import type { SongVM } from './songSelectModel';
import { artGradient } from './songSelectUi';
import { useLeaderboard } from './useLeaderboard';

const RANKS_SHOWN = 8;

export function SongInspector({
  vm,
  slot,
  scores,
  startLabel,
  fav,
  onFavorite,
  onPickSlot,
  onStart,
}: {
  vm: SongVM | null;
  /** The difficulty START would play. */
  slot: number;
  scores: Record<string, ChartScore>;
  /** Replaces "Start" when START means something else (a room guest). */
  startLabel?: string;
  fav: boolean;
  onFavorite: () => void;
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
    <div className="flex w-[min(340px,26.6%)] flex-none flex-col border-l border-line bg-panel">
      <div
        className="h-[106px] flex-none bg-cover bg-center"
        style={{ backgroundImage: art ? `url(${art})` : artGradient(vm?.title ?? '') }}
      />
      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-hidden px-4 pt-3 pb-4">
        <div className="flex items-start gap-2">
          <div className="min-w-0 flex-1">
            <div className="line-clamp-2 text-[19px] leading-[1.2] font-bold">
              {vm?.title ?? 'No song selected'}
            </div>
            <div className="truncate text-muted">{vm?.artist}</div>
            <div className="flex gap-3 truncate text-[13px] text-muted">
              {vm?.bpm && <span>{vm.bpm} BPM</span>}
              {stats && <span>{formatTime(stats.lengthSeconds)}</span>}
              {vm?.pack && <span className="truncate">{vm.pack}</span>}
            </div>
          </div>
          <button
            tabIndex={-1}
            disabled={!vm}
            aria-label={fav ? 'Remove favorite' : 'Favorite'}
            onClick={onFavorite}
            className={`px-1 text-[18px] leading-none ${fav ? 'text-warn' : 'text-faint hover:text-ink'}`}
          >
            {fav ? '★' : '☆'}
          </button>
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
          <div className="mt-1">
            <DensityGraph stats={stats} />
          </div>
          {stats && (
            <div className="mt-1">
              <ChartTally stats={stats} />
            </div>
          )}
        </div>

        <div className="min-h-0 overflow-hidden">
          <Heading
            right={
              typeof board !== 'string' && board.total > 0
                ? `${board.total} ${board.total === 1 ? 'player' : 'players'}`
                : undefined
            }
          >
            Ranks
          </Heading>
          {ranks.length === 0 && (
            <div className="text-[13px] text-muted">
              {board === 'offline' ? 'Offline' : board === 'loading' ? '' : 'No scores yet'}
            </div>
          )}
          {ranks.map((r) => (
            <div
              key={r.playerId}
              className={`flex gap-2 leading-[1.6] ${r.playerId === me ? 'font-bold text-armed' : ''}`}
            >
              <span className="w-[28px] text-muted">#{r.rank}</span>
              <span className="min-w-0 flex-1 truncate">{r.playerName}</span>
              <span className="w-[32px]" style={{ color: gradeColor(r.grade) }}>
                {r.grade}
              </span>
              <span className="font-semibold">{(r.percent * 100).toFixed(2)}%</span>
            </div>
          ))}
        </div>
      </div>
      <div className="flex-none border-t border-line p-4">
        <div className="mb-3 flex justify-between text-[13px] text-muted">
          {[
            ['Speed', speedLabel(settings)],
            ['Rate', `${settings.musicRate.toFixed(2)}×`],
            ['Skin', SKIN_NAMES[settings.noteSkin]],
          ].map(([name, value]) => (
            <span key={name}>
              {name} <span className="font-semibold text-ink">{value}</span>
            </span>
          ))}
        </div>
        <Button
          primary
          tabIndex={-1}
          onClick={onStart}
          disabled={level == null}
          className="h-[36px]! w-full text-[15px]"
        >
          {startLabel ??
            (level == null ? 'No chart to play' : `Start ${DIFF_SLOT_NAMES[slot]} ${level}`)}
        </Button>
      </div>
    </div>
  );
}
