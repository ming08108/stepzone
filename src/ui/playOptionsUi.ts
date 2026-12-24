/** Names and ranges for the play settings, shared by every screen that shows
 *  them: Play options, Settings → Gameplay, and the summary on song select. */
import type { NoteSkin, PlayOptions, ScrollMode } from '../game/playOptions';

export const SPEED_TYPE_NAMES: Record<ScrollMode, string> = {
  C: 'Constant',
  X: 'Multiplier',
  M: 'Max BPM',
};
export const SKIN_NAMES: Record<NoteSkin, string> = { arcade: 'DDR A3', itg: 'Simply Love' };

export const sentenceCase = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

/** [value, name] pairs for a <Choice>. */
export const choices = <T extends string>(
  values: readonly T[],
  names?: Record<T, string>,
): Array<readonly [T, string]> => values.map((v) => [v, names?.[v] ?? sentenceCase(v)] as const);

export const speedRange = (mode: ScrollMode): { min: number; max: number; step: number } =>
  mode === 'X' ? { min: 0.25, max: 8, step: 0.25 } : { min: 50, max: 2000, step: 25 };

export const speedLabel = ({
  scrollMode,
  scrollValue,
}: Pick<PlayOptions, 'scrollMode' | 'scrollValue'>): string =>
  scrollMode === 'X' ? `${scrollValue.toFixed(2)}×` : `${scrollMode}${Math.round(scrollValue)}`;

/** C and M share a scale; X doesn't, so crossing over starts from a sane value. */
export const withSpeedType = (
  s: Pick<PlayOptions, 'scrollMode' | 'scrollValue'>,
  scrollMode: ScrollMode,
): Pick<PlayOptions, 'scrollMode' | 'scrollValue'> => {
  const sameScale = (s.scrollMode === 'X') === (scrollMode === 'X');
  return { scrollMode, scrollValue: sameScale ? s.scrollValue : scrollMode === 'X' ? 2 : 550 };
};
