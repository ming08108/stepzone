/**
 * What the on-screen step pad shows: where each column's panel sits, and how
 * close its next note is. Pure, so it is unit-tested; StepPad draws it.
 */
import type { ActiveNote } from '../../gameplay/judge';
import { TapNoteScore, TapNoteType } from '../../notes/noteTypes';

/** How long before a note its panel starts to fill, in real seconds. */
export const CUE_LEAD_SECONDS = 0.6;

/** A panel's place on a 3×3 pad; `pad` is 1 for the second pad in doubles. */
export interface PadPanel {
  col: number;
  row: number;
  /** Radians, 0 = up, as in render/columns.ts. */
  angle: number;
  pad: number;
}

/**
 * Panels from the arrow directions: each arrow sits on the side it points at.
 * A direction that comes round again starts the second pad. Null for pump, whose
 * middle panel has no direction of its own.
 */
export function padPanels(stepsType: string, angles: readonly number[]): PadPanel[] | null {
  if (stepsType.startsWith('pump')) return null;
  const seen = new Map<string, number>();
  return angles.map((angle) => {
    const col = 1 + Math.round(Math.sin(angle));
    const row = 1 - Math.round(Math.cos(angle));
    const pad = seen.get(`${col},${row}`) ?? 0;
    seen.set(`${col},${row}`, pad + 1);
    return { col, row, angle, pad };
  });
}

export interface PanelCue {
  /** 0 = nothing coming, 1 = step now. */
  fill: number;
  /** Part of the very next step (both panels of a jump), so drawn strongest. */
  next: boolean;
  /** A hold or roll is running: keep the foot here. */
  holding: boolean;
}

const isStep = (n: ActiveNote): boolean =>
  n.judgable && (n.note.type === TapNoteType.Tap || n.note.type === TapNoteType.HoldHead);

/** Reads the cues frame by frame, keeping its place in each column. */
export class PadCues {
  private readonly cursor: number[];
  private lastNow = -Infinity;
  private readonly cues: PanelCue[];

  constructor(
    private readonly notesByTrack: readonly (readonly ActiveNote[])[],
    /** Lead in song seconds (real lead × music rate). */
    private readonly lead: number = CUE_LEAD_SECONDS,
  ) {
    this.cursor = notesByTrack.map(() => 0);
    this.cues = notesByTrack.map(() => ({ fill: 0, next: false, holding: false }));
  }

  /** The cues at song time `now`. The returned array is reused every call. */
  at(now: number): readonly PanelCue[] {
    // A practice loop jumped back: its notes are waiting to be hit again.
    if (now < this.lastNow - 0.1) this.cursor.fill(0);
    this.lastNow = now;

    let nextRow = Infinity;
    const rows = this.notesByTrack.map((notes, track) => {
      const cue = this.cues[track];
      cue.fill = 0;
      cue.next = false;
      cue.holding = false;
      let i = this.cursor[track];
      while (i < notes.length) {
        const n = notes[i];
        if (isStep(n)) {
          if (n.tns === TapNoteScore.None) break;
          if (n.holdInitiated && !n.holdResolved && now < n.tailTime) {
            cue.holding = true;
            break;
          }
        }
        i++;
      }
      this.cursor[track] = i;
      if (cue.holding) {
        cue.fill = 1;
        return Infinity;
      }
      const n = notes[i];
      if (!n || n.time - now >= this.lead) return Infinity;
      cue.fill = Math.min(1, 1 - (n.time - now) / this.lead);
      nextRow = Math.min(nextRow, n.row);
      return n.row;
    });
    if (nextRow < Infinity) rows.forEach((r, t) => (this.cues[t].next = r === nextRow));
    return this.cues;
  }
}
