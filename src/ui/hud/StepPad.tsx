/**
 * The dance pad beside the note field: each panel fills as its note comes in
 * and is full at the moment to step. A white edge shows the panels you're
 * standing on. Drawn at display rate by writing to the SVG directly, so React
 * never re-renders for it.
 */
import { useEffect, useMemo, useRef } from 'react';
import type { GameSession } from '../../game/session';
import { columnAnglesFor } from '../../render/columns';
import { CUE_LEAD_SECONDS, PadCues, padPanels } from './padCues';

/** Panel size and spacing in SVG units; a pad is 3 cells across. */
const PANEL = 96;
const CELL = 102;
const PAD_GAP = 24;
/** Notes after the very next one, so a stream still reads as one step at a time. */
const LATER_OPACITY = 0.35;

export function StepPad({
  sessionRef,
  stepsType,
  numTracks,
  musicRate,
  visualOffsetMs,
  className,
}: {
  sessionRef: React.RefObject<GameSession | null>;
  stepsType: string;
  numTracks: number;
  musicRate: number;
  visualOffsetMs: number;
  className?: string;
}) {
  const panels = useMemo(
    () => padPanels(stepsType, columnAnglesFor(stepsType, numTracks)),
    [stepsType, numTracks],
  );
  const svgRef = useRef<SVGSVGElement>(null);

  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const groups = [...svg.querySelectorAll<SVGGElement>('[data-panel]')];
    const parts = groups.map((g) => ({
      g,
      fill: g.querySelector<SVGRectElement>('[data-fill]')!,
      arrow: g.querySelector<SVGPathElement>('[data-arrow-shape]')!,
      edge: g.querySelector<SVGRectElement>('[data-edge]')!,
    }));
    let session: GameSession | null = null;
    let cues: PadCues | null = null;
    let raf = 0;
    const draw = () => {
      raf = requestAnimationFrame(draw);
      const s = sessionRef.current;
      if (!s) return;
      // A retry or replay is a new session with its own notes.
      if (s !== session || !cues) {
        session = s;
        cues = new PadCues(s.judge.notesByTrack, CUE_LEAD_SECONDS * musicRate);
      }
      const now = cues.at(s.songNow - visualOffsetMs / 1000);
      parts.forEach(({ g, fill, arrow, edge }, track) => {
        const cue = now[track];
        if (!cue) return;
        const strong = cue.next || cue.holding;
        fill.setAttribute('transform', `scale(${cue.fill.toFixed(3)})`);
        fill.setAttribute('opacity', strong ? '1' : `${LATER_OPACITY}`);
        // Dark on a filled panel, light on an empty one.
        arrow.setAttribute('class', strong && cue.fill > 0.6 ? 'fill-void' : 'fill-ink');
        edge.setAttribute('opacity', s.isHeld(track) ? '1' : '0');
        g.dataset.cue = cue.holding ? 'hold' : cue.next ? 'next' : cue.fill > 0 ? 'later' : '';
      });
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [sessionRef, panels, musicRate, visualOffsetMs]);

  if (!panels) return null;
  const pads = 1 + Math.max(...panels.map((p) => p.pad));
  const padW = CELL * 3;
  const width = pads * padW + (pads - 1) * PAD_GAP;
  const half = PANEL / 2;
  return (
    <svg
      ref={svgRef}
      data-step-pad
      className={className}
      viewBox={`0 0 ${width} ${padW}`}
      preserveAspectRatio="xMinYMin meet"
      aria-hidden
    >
      {Array.from({ length: pads }, (_, i) => (
        <rect
          key={i}
          x={i * (padW + PAD_GAP)}
          width={padW}
          height={padW}
          rx={8}
          className="fill-base"
          opacity={0.85}
        />
      ))}
      {panels.map((p, track) => (
        <g
          key={track}
          data-panel={track}
          transform={`translate(${p.pad * (padW + PAD_GAP) + (p.col + 0.5) * CELL} ${(p.row + 0.5) * CELL})`}
        >
          <rect x={-half} y={-half} width={PANEL} height={PANEL} rx={6} className="fill-raised" />
          <rect
            data-fill
            x={-half}
            y={-half}
            width={PANEL}
            height={PANEL}
            rx={6}
            className="fill-armed"
            transform="scale(0)"
          />
          <path
            data-arrow-shape
            d="M0 -30L30 2H12V30H-12V2H-30Z"
            transform={`rotate(${(p.angle * 180) / Math.PI})`}
            className="fill-ink"
          />
          <rect
            data-edge
            x={3 - half}
            y={3 - half}
            width={PANEL - 6}
            height={PANEL - 6}
            rx={4}
            fill="none"
            strokeWidth={6}
            className="stroke-ink"
            opacity={0}
          />
        </g>
      ))}
    </svg>
  );
}
