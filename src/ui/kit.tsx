/**
 * The parts every menu screen is built from. Anything that appears on two
 * screens — the difficulty ladder, a chart's density, "your best / world" —
 * lives here once, so the screens agree on what a thing looks like.
 */
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type CSSProperties,
  type ReactNode,
} from 'react';
import { computeChartStats, type ChartStats } from '../analysis/chartStats';
import type { Song } from '../song/song';
import type { Steps } from '../song/steps';
import { DIFF_SLOT_COLORS, DIFF_SLOT_NAMES } from './difficultyUi';
import { gradeColor } from './grades';

/* ── the screen ──────────────────────────────────────────────────────────── */

// Menus are drawn for a 1600×900 stage and scaled to the window, so a TV across
// the room gets bigger text rather than more empty space.
const uiScale = () =>
  Math.max(0.7, Math.min(3, window.innerWidth / 1600, window.innerHeight / 900));

function useUiScale(): number {
  const [scale, setScale] = useState(uiScale);
  useEffect(() => {
    const on = () => setScale(uiScale());
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);
  return scale;
}

export function Screen({
  slot,
  className = '',
  style,
  children,
  ...rest
}: {
  /** The armed difficulty slot; its colour becomes the screen's accent. */
  slot?: number;
  className?: string;
  style?: CSSProperties;
  children: ReactNode;
} & Omit<React.HTMLAttributes<HTMLDivElement>, 'slot'>) {
  const zoom = useUiScale();
  return (
    <div
      className={`fixed inset-0 flex flex-col overflow-hidden bg-base font-display text-[18px] text-ink ${className}`}
      style={
        {
          zoom,
          ...(slot === undefined ? null : { '--armed': DIFF_SLOT_COLORS[slot] }),
          ...style,
        } as CSSProperties
      }
      {...rest}
    >
      {children}
    </div>
  );
}

export function Logo() {
  return <span className="heavy text-[32px] leading-none tracking-[-0.01em]">Stepzone</span>;
}

/** The title bar of a sub-screen: what it is, and the way out for a mouse. */
export function TitleBar({
  title,
  onBack,
  back = 'Back',
  children,
}: {
  title: string;
  onBack?: () => void;
  back?: string;
  children?: ReactNode;
}) {
  return (
    <div className="flex h-[76px] flex-none items-center gap-6 bg-panel px-8">
      <span className="heavy text-[34px] leading-none">{title}</span>
      <span className="flex-1" />
      {children}
      {onBack && <Button onClick={onBack}>{back}</Button>}
    </div>
  );
}

/* ── buttons and rows ────────────────────────────────────────────────────── */

/** The cursor: a solid plate in the armed colour. */
export const PLATE = 'bg-armed text-void';

export function Button({
  primary = false,
  className = '',
  ...props
}: { primary?: boolean } & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      className={`flex h-[48px] flex-none items-center justify-center gap-2 px-5 font-bold whitespace-nowrap disabled:opacity-40 ${
        primary ? 'heavy bg-armed text-[22px] text-void' : 'bg-raised text-[18px] hover:bg-line'
      } ${className}`}
      {...props}
    />
  );
}

/**
 * One line of a settings list: a label and its value, with steppers when ◀▶
 * changes it. The steppers are real buttons, so a mouse uses the same row.
 */
export function ValueRow({
  label,
  value,
  on,
  changed = false,
  disabled = false,
  onAdjust,
  onActivate,
  rowRef,
}: {
  label: ReactNode;
  value?: ReactNode;
  /** The pad cursor is here. */
  on: boolean;
  /** Off its default — worth noticing before you start a song. */
  changed?: boolean;
  disabled?: boolean;
  onAdjust?: (dir: 1 | -1) => void;
  onActivate?: () => void;
  rowRef?: React.Ref<HTMLDivElement>;
}) {
  const stepper = (dir: 1 | -1) => (
    <button
      tabIndex={-1}
      aria-label={dir < 0 ? 'Previous' : 'Next'}
      onClick={(e) => {
        e.stopPropagation();
        onAdjust?.(dir);
      }}
      className="flex h-full w-[30px] flex-none items-center justify-center opacity-70 hover:opacity-100"
    >
      <Arrow dir={dir < 0 ? 'left' : 'right'} size={15} />
    </button>
  );
  return (
    <div
      ref={rowRef}
      onClick={onActivate ?? (() => onAdjust?.(1))}
      className={`flex h-[44px] flex-none cursor-pointer items-center gap-2 pl-4 text-[19px] ${
        on ? PLATE : 'hover:bg-raised'
      } ${disabled ? 'opacity-50' : ''} ${onAdjust ? 'pr-1' : 'pr-4'}`}
    >
      <span className={`min-w-0 flex-1 truncate ${on ? 'font-bold' : ''}`}>{label}</span>
      {onAdjust && stepper(-1)}
      {value !== undefined && (
        <span
          className={`truncate text-center font-bold ${onAdjust ? 'min-w-[88px]' : ''} ${
            changed && !on ? 'text-warn' : ''
          }`}
        >
          {value}
        </span>
      )}
      {onAdjust && stepper(1)}
    </div>
  );
}

const TURN = { up: 0, right: 90, down: 180, left: 270 } as const;

/** One arrow of the pad. */
export function Arrow({ dir, size = 16 }: { dir: keyof typeof TURN; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path
        transform={`rotate(${TURN[dir]} 12 12)`}
        d="M12 2 L22 12.5 L16.5 12.5 L16.5 21 L7.5 21 L7.5 12.5 L2 12.5 Z"
      />
    </svg>
  );
}

export function Heading({ children, right }: { children: ReactNode; right?: ReactNode }) {
  return (
    <div className="flex items-baseline gap-3">
      <span className="flex-1 text-[17px] font-semibold text-muted">{children}</span>
      {right !== undefined && <span className="text-[17px] text-muted">{right}</span>}
    </div>
  );
}

/* ── chart facts ─────────────────────────────────────────────────────────── */

/** Chart stats, computed once the cursor rests: the StepParity solver is heavy
 *  and must not run for charts you scroll past. */
export function useChartStats(song: Song | null, chart: Steps | null): ChartStats | null {
  const [settled, setSettled] = useState<{ song: Song; chart: Steps } | null>(null);
  useEffect(() => {
    if (!song || !chart) return;
    const id = setTimeout(() => setSettled({ song, chart }), 130);
    return () => clearTimeout(id);
  }, [song, chart]);
  const stats = useMemo(
    () => (settled ? chartStatsOf(settled.song, settled.chart) : null),
    [settled],
  );
  return settled?.chart === chart ? stats : null;
}

export function chartStatsOf(song: Song, chart: Steps): ChartStats | null {
  try {
    return computeChartStats(
      chart.getNoteData(),
      chart.getTimingData(song.timing),
      chart.stepsType,
    );
  } catch {
    return null;
  }
}

export function formatTime(seconds: number): string {
  const s = Number.isFinite(seconds) ? Math.max(0, Math.floor(seconds)) : 0;
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** Notes per second across the song. It can also mark a window of it, follow a
 *  playing position, and report clicks as song seconds. */
export function DensityGraph({
  stats,
  height = 56,
  window: win,
  position,
  onPick,
}: {
  stats: ChartStats | null;
  height?: number;
  window?: { startSeconds: number; endSeconds: number } | null;
  position?: () => number | null;
  onPick?: (seconds: number) => void;
}) {
  const playhead = useRef<HTMLDivElement>(null);
  const bins = stats?.nps ?? [];
  const t0 = bins[0]?.t0 ?? 0;
  const span = Math.max(0.001, (bins[bins.length - 1]?.t1 ?? 1) - t0);
  const x = (t: number) => Math.max(0, Math.min(100, ((t - t0) / span) * 100));
  const path = useMemo(
    () =>
      bins.reduce((d, b) => {
        const y = (100 - b.h * 96).toFixed(1);
        return `${d}L${x(b.t0).toFixed(2)} ${y}L${x(b.t1).toFixed(2)} ${y}`;
      }, 'M0 100') + 'L100 100Z',
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [stats],
  );
  // Moved outside React: the playhead runs at frame rate.
  useEffect(() => {
    if (!position) return;
    let raf = 0;
    const tick = () => {
      const seconds = position();
      const el = playhead.current;
      if (el) {
        el.style.opacity = seconds === null ? '0' : '1';
        if (seconds !== null) el.style.left = `${x(seconds)}%`;
      }
      raf = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(raf);
  }, [position, stats]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div
      className={`relative w-full bg-raised/60 ${onPick ? 'cursor-pointer' : ''}`}
      style={{ height }}
      onClick={(e) => {
        const box = e.currentTarget.getBoundingClientRect();
        onPick?.(t0 + ((e.clientX - box.left) / box.width) * span);
      }}
    >
      {bins.length > 0 && (
        <svg
          className="absolute inset-0 h-full w-full text-armed"
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
        >
          <path d={path} fill="currentColor" />
        </svg>
      )}
      {win && bins.length > 0 && (
        <div
          className="absolute -inset-y-1 border-x-[3px] border-ink bg-ink/20"
          style={{ left: `${x(win.startSeconds)}%`, right: `${100 - x(win.endSeconds)}%` }}
        />
      )}
      {position && (
        <div ref={playhead} className="absolute inset-y-0 w-[3px] bg-ink" style={{ opacity: 0 }} />
      )}
    </div>
  );
}

/** What the chart is made of — only the things it actually has. */
export function ChartTally({ stats }: { stats: ChartStats }) {
  const parts: Array<[number, string]> = [
    [stats.steps, 'steps'],
    [stats.jumps, 'jumps'],
    [stats.hands, 'hands'],
    [stats.holds, 'holds'],
    [stats.mines, 'mines'],
    [stats.tech?.crossovers ?? 0, 'crossovers'],
    [stats.tech?.footswitches ?? 0, 'footswitches'],
    [stats.tech?.sideswitches ?? 0, 'sideswitches'],
    [stats.tech?.jacks ?? 0, 'jacks'],
    [stats.tech?.brackets ?? 0, 'brackets'],
  ];
  return (
    <div className="flex flex-wrap gap-x-4 text-[17px] leading-[1.45] text-muted">
      {parts
        .filter(([n]) => n > 0)
        .map(([n, label]) => (
          <span key={label} className="whitespace-nowrap">
            <span className="font-bold text-ink">{n}</span>{' '}
            {n === 1 ? label.replace(/(ch)es$|s$/, '$1') : label}
          </span>
        ))}
    </div>
  );
}

/** The five difficulties side by side: what ◀▶ moves through. */
export function DifficultyLadder({
  levels,
  slot,
  grades,
  locked = false,
  onPick,
}: {
  levels: ReadonlyArray<number | null>;
  slot: number;
  /** Your grade per slot, shown under the name when given. */
  grades?: ReadonlyArray<string | null>;
  locked?: boolean;
  onPick: (slot: number) => void;
}) {
  return (
    <div className="flex gap-[6px]">
      {DIFF_SLOT_NAMES.map((name, i) => {
        const level = levels[i];
        const on = i === slot && level != null;
        const color = DIFF_SLOT_COLORS[i];
        return (
          <button
            key={name}
            tabIndex={-1}
            disabled={level == null || locked}
            onClick={() => onPick(i)}
            className="flex h-[84px] flex-1 flex-col items-center justify-center gap-[5px] leading-none"
            style={
              on
                ? { background: color, color: 'var(--color-void)', flexGrow: 1.25 }
                : { color, boxShadow: `inset 0 4px ${color}`, background: 'var(--color-raised)' }
            }
          >
            <span
              className={`heavy ${on ? 'text-[38px]' : 'text-[28px]'} ${level == null ? 'opacity-30' : ''}`}
            >
              {level ?? '–'}
            </span>
            <span className={`text-[15px] font-semibold ${level == null ? 'opacity-40' : ''}`}>
              {name}
            </span>
            {grades?.[i] && <span className="text-[15px] font-bold">{grades[i]}</span>}
          </button>
        );
      })}
    </div>
  );
}

/** Your best beside the world's. */
export function BestPair({
  best,
  world,
  rate = 1,
}: {
  best: { percent: number; grade: string } | null;
  world: { percent: number; playerName: string } | null;
  rate?: number;
}) {
  const cell = (label: string, percent: number | null, note?: ReactNode) => (
    <div className="min-w-0 flex-1">
      <div className="text-[17px] font-semibold text-muted">{label}</div>
      <div className="flex items-baseline gap-2">
        <span className="heavy text-[30px] leading-[1.15]">
          {percent === null ? (
            <span className="text-faint">–</span>
          ) : (
            `${(percent * 100).toFixed(2)}%`
          )}
        </span>
        {note}
      </div>
    </div>
  );
  return (
    <div className="flex gap-4">
      {cell(
        'Your best',
        best?.percent ?? null,
        best && (
          <span className="heavy text-[24px]" style={{ color: gradeColor(best.grade) }}>
            {best.grade}
          </span>
        ),
      )}
      {cell(
        rate === 1 ? 'World best' : `World best at ${rate.toFixed(2)}×`,
        world?.percent ?? null,
        world && <span className="truncate text-[17px] text-muted">{world.playerName}</span>,
      )}
    </div>
  );
}
