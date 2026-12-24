/**
 * The song table: its header and one row. All five levels are on every row in
 * difficulty colours, so "what else has an 11?" is a glance down the column,
 * not a trip through every song.
 *
 * Rows are memoised, and handed the song rather than closures over it: moving
 * the cursor re-renders the two rows that changed, not the whole window.
 */
import { memo } from 'react';
import { DIFF_SLOT_COLORS, DIFF_SLOT_NAMES } from './difficultyUi';
import { gradeColor } from './grades';
import type { Sort, SongVM } from './songSelectModel';
import { CLEAR_COLOR, CLEAR_LABEL, clearState } from './songSelectUi';

export const ROW_H = 34;

// Header and rows share one grid: the artist, then plays and percentages, show
// as the room for them does.
const COLUMNS =
  'grid items-center gap-x-3 px-4 whitespace-nowrap grid-cols-[8px_minmax(0,1fr)_62px_40px_140px] @min-[560px]:grid-cols-[8px_minmax(0,5fr)_minmax(0,3fr)_62px_40px_140px] @min-[860px]:grid-cols-[8px_minmax(0,5fr)_minmax(0,3fr)_62px_96px_40px_150px]';
const MEDIUM = 'hidden @min-[560px]:block';
const WIDE = 'hidden @min-[860px]:block';

export function SongTableHeader({
  sort,
  slot,
  onSort,
  onLevel,
}: {
  sort: Sort;
  slot: number;
  onSort: (sort: Sort) => void;
  /** Arm a difficulty and sort by its level. */
  onLevel: (slot: number) => void;
}) {
  const column = (id: Sort, label: string, className = '') => (
    <button
      tabIndex={-1}
      onClick={() => onSort(id)}
      className={`truncate ${sort === id ? 'text-ink' : 'hover:text-ink'} ${className}`}
    >
      {label}
      {sort === id && <span className="ml-1 text-[9px]">▼</span>}
    </button>
  );
  return (
    <div
      className={`${COLUMNS} h-[28px] flex-none border-b border-line text-[12px] font-semibold text-muted`}
    >
      <span />
      {column('title', 'Title', 'text-left')}
      {column('artist', 'Artist', `text-left ${MEDIUM}`)}
      {column('bpm', 'BPM', 'text-right')}
      {column('best', 'Best', 'text-left')}
      {column('plays', 'Plays', `text-right ${WIDE}`)}
      <span className="grid grid-cols-5">
        {DIFF_SLOT_NAMES.map((name, i) => (
          <button
            key={name}
            tabIndex={-1}
            title={`Sort by ${name} level`}
            onClick={() => onLevel(i)}
            className="text-center"
            style={{ color: DIFF_SLOT_COLORS[i], opacity: i === slot ? 1 : 0.6 }}
          >
            {name === 'Expert' ? 'X' : name[0]}
            {sort === 'level' && i === slot && <span className="ml-[2px] text-[9px]">▼</span>}
          </button>
        ))}
      </span>
    </div>
  );
}

export const SongRow = memo(function SongRow({
  vm,
  top,
  slot,
  cursor,
  fav,
  onPick,
  onPlay,
}: {
  vm: SongVM;
  top: number;
  /** The armed difficulty. */
  slot: number;
  /** 'on' while the list owns the pad, 'held' while something else does. */
  cursor: 'on' | 'held' | null;
  fav: boolean;
  onPick: (vm: SongVM) => void;
  onPlay: (vm: SongVM) => void;
}) {
  const best = vm.bests[slot];
  const state = clearState(vm, slot);
  return (
    <div
      data-song={vm.uid}
      data-song-row={cursor ?? ''}
      onClick={() => onPick(vm)}
      onDoubleClick={() => onPlay(vm)}
      className={`absolute inset-x-0 cursor-pointer border-b border-raised/50 ${COLUMNS} ${
        cursor === 'on' ? 'cursor-row' : cursor ? 'bg-raised' : 'hover:bg-panel'
      }`}
      style={{ top, height: ROW_H }}
    >
      {state === 'never' ? (
        <span />
      ) : (
        <span
          title={CLEAR_LABEL[state]}
          className="h-[8px] w-[8px] rounded-full"
          style={{ background: CLEAR_COLOR[state] }}
        />
      )}
      <span className="flex min-w-0 items-baseline gap-2">
        <span className="truncate text-[15px] font-semibold">{vm.title}</span>
        {fav && <span className="text-[12px] text-warn">★</span>}
        {vm.twin && vm.pack && (
          <span className="max-w-[45%] flex-none truncate text-[12px] text-warn">{vm.pack}</span>
        )}
      </span>
      <span className={`truncate text-muted ${MEDIUM}`}>{vm.artist}</span>
      <span className="text-right text-muted">{vm.bpm}</span>
      <span className="flex gap-2">
        {best && (
          <>
            <span className="w-[28px] font-bold" style={{ color: gradeColor(best.grade) }}>
              {best.grade}
            </span>
            <span className={WIDE}>{(best.percent * 100).toFixed(2)}</span>
          </>
        )}
      </span>
      <span className={`text-right text-muted ${WIDE}`}>{vm.plays || ''}</span>
      <span className="grid grid-cols-5 text-center">
        {vm.levels.map((level, i) => {
          const armed = i === slot && level != null;
          const color = DIFF_SLOT_COLORS[i];
          return (
            <span
              key={i}
              className={`rounded-[3px] leading-[22px] ${armed ? 'font-bold' : ''}`}
              style={
                armed && cursor
                  ? { background: color, color: 'var(--color-void)' }
                  : { color, opacity: armed ? 1 : 0.6 }
              }
            >
              {level}
            </span>
          );
        })}
      </span>
    </div>
  );
});
