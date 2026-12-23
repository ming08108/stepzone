/**
 * Room codes are six pad arrows. `dir` is the code letter (L/D/U/R); the
 * accessible label and `data-arrow` carry it for screen readers and tests.
 */
import { Arrow } from './kit';

const DIR: Record<string, 'left' | 'down' | 'up' | 'right'> = {
  L: 'left',
  D: 'down',
  U: 'up',
  R: 'right',
};

export function PadArrow({ dir, size = 22 }: { dir: string; size?: number }) {
  return (
    <span data-arrow={dir} role="img" aria-label={DIR[dir]}>
      <Arrow dir={DIR[dir] ?? 'up'} size={size} />
    </span>
  );
}

export function CodeArrows({ code, size, gap }: { code: string; size: number; gap: number }) {
  return (
    <span className="inline-flex items-center" style={{ gap }}>
      {[...code].map((d, i) => (
        <PadArrow key={i} dir={d} size={size} />
      ))}
    </span>
  );
}
