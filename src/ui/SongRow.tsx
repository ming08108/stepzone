/**
 * One row of the song list. All five levels are on every row, in difficulty
 * colours, with the armed one solid — so "what else has an 11?" is a glance
 * down the column, not a trip through every song.
 *
 * Memoised, and handed the song rather than closures over it: moving the cursor
 * re-renders the two rows that changed, not the whole window.
 */
import { memo } from 'react';
import { DIFF_SLOT_COLORS } from './difficultyUi';
import { gradeColor } from './grades';
import { PLATE } from './kit';
import type { SongVM } from './songSelectModel';
import { CLEAR_COLOR, CLEAR_LABEL, clearState } from './songSelectUi';

export const ROW_H = 54;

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
  /** 'on' while the list owns the pad, 'held' while the sidebar does. */
  cursor: 'on' | 'held' | null;
  fav: boolean;
  onPick: (vm: SongVM) => void;
  onPlay: (vm: SongVM) => void;
}) {
  const on = cursor === 'on';
  const best = vm.bests[slot];
  const state = clearState(vm, slot);
  return (
    <div
      data-song={vm.uid}
      onClick={() => onPick(vm)}
      onDoubleClick={() => onPlay(vm)}
      data-song-row
      className={`absolute right-6 left-6 flex cursor-pointer items-center gap-4 pr-4 whitespace-nowrap ${
        on ? PLATE : cursor ? 'bg-raised' : 'hover:bg-panel'
      }`}
      style={{ top, height: ROW_H - 4 }}
    >
      <span
        title={CLEAR_LABEL[state]}
        className="h-full w-[7px] flex-none"
        style={{ background: on ? 'var(--color-void)' : CLEAR_COLOR[state] }}
      />
      <span className="flex min-w-0 flex-1 flex-col justify-center">
        <span className={`truncate text-[22px] leading-[1.15] ${on ? 'heavy' : 'font-semibold'}`}>
          {fav && <span className={on ? '' : 'text-warn'}>★ </span>}
          {vm.title}
        </span>
        <span
          className={`truncate text-[16px] leading-[1.15] ${on ? 'font-semibold' : 'text-muted'}`}
        >
          {vm.artist}
          {vm.twin && vm.pack && <span className={on ? '' : 'text-warn'}> from {vm.pack}</span>}
        </span>
      </span>
      {best && (
        <span
          className="heavy text-[22px]"
          style={{ color: on ? undefined : gradeColor(best.grade) }}
        >
          {best.grade}
        </span>
      )}
      <span
        className={`w-[84px] flex-none text-right text-[17px] ${on ? 'font-semibold' : 'text-muted'}`}
      >
        {vm.bpm}
      </span>
      <span className="flex flex-none gap-[3px]">
        {vm.levels.map((level, i) => {
          const armed = i === slot && level != null;
          return (
            <span
              key={i}
              className={`flex h-[34px] w-[36px] items-center justify-center text-[19px] font-bold ${armed ? 'heavy' : ''}`}
              style={
                armed
                  ? on
                    ? { background: 'var(--color-void)', color: DIFF_SLOT_COLORS[i] }
                    : { background: DIFF_SLOT_COLORS[i], color: 'var(--color-void)' }
                  : { color: on ? undefined : DIFF_SLOT_COLORS[i], opacity: on ? 0.75 : 0.8 }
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
