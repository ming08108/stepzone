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
import type { UiSize } from '../app/settings';
import type { Song } from '../song/song';
import type { Steps } from '../song/steps';
import { DIFF_SLOT_COLORS, DIFF_SLOT_NAMES } from './difficultyUi';
import { gradeColor } from './grades';
import { useSettings } from './SettingsContext';

/* ── the screen ──────────────────────────────────────────────────────────── */

const SIZE: Record<UiSize, number> = { small: 0.88, medium: 1, large: 1.25 };

interface Win {
  /** The page, in css px: shrinks as the browser zooms in. */
  w: number;
  h: number;
  /** The window's width, which browser zoom doesn't touch. */
  outerW: number;
}

/**
 * CSS zoom for the menus. They are laid out for 1600×900 and grow with bigger
 * windows; smaller ones keep the text size and give up empty space instead,
 * down to the 960×540 the layouts need.
 *
 * The growth goes by the window rather than the page: a page-based one would
 * shrink exactly as much as the browser's own zoom enlarges, and cancel it.
 */
export function uiZoom({ w, h, outerW }: Win, size: UiSize): number {
  const browserZoom = outerW > 0 ? outerW / w : 1;
  const grown = Math.max(1, Math.min((w * browserZoom) / 1600, (h * browserZoom) / 900));
  return Math.min(3, w / 960, h / 540, grown * SIZE[size]);
}

const windowSize = (): Win => ({ w: innerWidth, h: innerHeight, outerW: outerWidth });

export function useUiZoom(): number {
  const { settings } = useSettings();
  const [win, setWin] = useState(windowSize);
  useEffect(() => {
    const on = () => setWin(windowSize());
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);
  return uiZoom(win, settings.uiSize);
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
  const zoom = useUiZoom();
  return (
    <div
      className={`fixed inset-0 flex flex-col overflow-hidden bg-base font-display text-[14px] text-ink ${className}`}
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
    <div className="flex h-[48px] flex-none items-center gap-3 border-b border-line bg-panel px-4">
      <span className="text-[16px] font-bold">{title}</span>
      <span className="flex-1" />
      {children}
      {onBack && <Button onClick={onBack}>{back}</Button>}
    </div>
  );
}

/* ── buttons and rows ────────────────────────────────────────────────────── */

export function Button({
  primary = false,
  className = '',
  ...props
}: { primary?: boolean } & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      className={`flex h-[32px] flex-none items-center justify-center gap-2 rounded-[4px] border px-3 whitespace-nowrap disabled:opacity-40 ${
        primary
          ? 'border-transparent bg-armed font-bold text-void enabled:hover:brightness-110'
          : 'border-line bg-raised font-semibold enabled:hover:border-faint'
      } ${className}`}
      {...props}
    />
  );
}

/** Pick one of a few: every choice is visible, the current one is lit. */
export function Choice<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: ReadonlyArray<readonly [T, string]>;
  onChange: (value: T) => void;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-1">
      {options.map(([id, text]) => (
        <button
          key={id}
          role="radio"
          aria-checked={id === value}
          onClick={() => onChange(id)}
          className={`h-[30px] rounded-[4px] border px-3 text-[13px] font-semibold ${
            id === value
              ? 'border-muted bg-line text-ink'
              : 'border-line text-muted hover:border-faint hover:text-ink'
          }`}
        >
          {text}
        </button>
      ))}
    </div>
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
      className="flex h-full w-[22px] flex-none items-center justify-center text-faint hover:text-ink"
    >
      <Chevron dir={dir} />
    </button>
  );
  return (
    <div
      ref={rowRef}
      onClick={onActivate ?? (() => onAdjust?.(1))}
      className={`flex h-[32px] flex-none cursor-pointer items-center gap-1 pl-4 ${
        on ? 'cursor-row' : 'hover:bg-raised/60'
      } ${disabled ? 'opacity-45' : ''} ${onAdjust ? 'pr-2' : 'pr-4'}`}
    >
      <span className={`min-w-0 flex-1 truncate ${on ? 'text-ink' : 'text-muted'}`}>{label}</span>
      {onAdjust && stepper(-1)}
      {value !== undefined && (
        <span
          className={`truncate text-center font-semibold ${onAdjust ? 'min-w-[72px]' : ''} ${
            changed ? 'text-warn' : ''
          }`}
        >
          {value}
        </span>
      )}
      {onAdjust && stepper(1)}
    </div>
  );
}

function Chevron({ dir }: { dir: 1 | -1 }) {
  return (
    <svg width="8" height="12" viewBox="0 0 8 12" fill="none" stroke="currentColor" aria-hidden>
      <path d={dir < 0 ? 'M6.5 1.5 2 6l4.5 4.5' : 'M1.5 1.5 6 6l-4.5 4.5'} strokeWidth="1.8" />
    </svg>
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
      <span className="flex-1 text-[13px] font-semibold">{children}</span>
      {right !== undefined && <span className="text-[13px] text-muted">{right}</span>}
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
  height = 48,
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
  const from = win ? x(win.startSeconds) : 0;
  const to = win ? Math.max(from + 0.1, x(win.endSeconds)) : 0;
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
      className={`relative w-full bg-base ${onPick ? 'cursor-pointer' : ''}`}
      style={{ height }}
      onClick={(e) => {
        const box = e.currentTarget.getBoundingClientRect();
        onPick?.(t0 + ((e.clientX - box.left) / box.width) * span);
      }}
    >
      {bins.length > 0 && (
        <svg
          className="absolute inset-0 h-full w-full"
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
        >
          <path d={path} className="fill-faint" />
          {win && (
            <svg
              x={from}
              width={to - from}
              height="100"
              viewBox={`${from} 0 ${to - from} 100`}
              preserveAspectRatio="none"
            >
              <path d={path} className="fill-armed" />
            </svg>
          )}
        </svg>
      )}
      {win && bins.length > 0 && (
        <div
          className="absolute inset-y-0 border-x border-ink"
          style={{ left: `${from}%`, width: `${to - from}%` }}
        />
      )}
      {position && (
        <div ref={playhead} className="absolute inset-y-0 w-[2px] bg-ink" style={{ opacity: 0 }} />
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
    <div className="flex flex-wrap gap-x-3 text-[13px] leading-[1.5] text-muted">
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

/** "Hard 16", as it appears beside a title. */
export function ChartTag({ slot, meter }: { slot: number; meter: number }) {
  return (
    <span className="flex-none rounded-[3px] bg-armed px-[0.5em] py-[0.25em] leading-none font-bold text-void">
      {DIFF_SLOT_NAMES[slot]} {meter}
    </span>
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
    <div className="flex gap-1">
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
            className={`flex h-[52px] flex-1 flex-col items-center justify-center gap-[5px] rounded-[4px] border leading-none ${
              on ? '' : 'border-line enabled:hover:border-faint'
            }`}
            style={
              on ? { background: color, borderColor: color, color: 'var(--color-void)' } : { color }
            }
          >
            <span
              className={`text-[20px] font-bold ${level == null ? 'text-faint opacity-60' : ''}`}
            >
              {level ?? '–'}
            </span>
            <span
              className={`text-[12px] ${on ? 'font-semibold' : level == null ? 'text-faint opacity-60' : 'text-muted'}`}
            >
              {name}
              {grades?.[i] && <span className="font-bold"> {grades[i]}</span>}
            </span>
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
      <div className="text-[13px] text-muted">{label}</div>
      <div className="flex items-baseline gap-2">
        <span className="text-[20px] leading-[1.25] font-bold">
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
          <span className="font-bold" style={{ color: gradeColor(best.grade) }}>
            {best.grade}
          </span>
        ),
      )}
      {cell(
        rate === 1 ? 'World best' : `World best at ${rate.toFixed(2)}×`,
        world?.percent ?? null,
        world && <span className="truncate text-[13px] text-muted">{world.playerName}</span>,
      )}
    </div>
  );
}
