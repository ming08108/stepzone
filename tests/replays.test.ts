/**
 * Replays: the engine guarantee everything rests on — feeding a recorded (t, track, up) log through
 * Judge.step reproduces the exact same judgments (deterministic replay).
 */
import { describe, expect, it } from 'vitest';
import { Judge } from '../src/gameplay/judge';
import { NoteData } from '../src/notes/noteData';
import { TimingData } from '../src/timing/timingData';
import {
  beatToNoteRow,
  NO_KEYSOUND,
  NO_PLAYER,
  TapNoteSubType,
  TapNoteType,
  type TapNote,
} from '../src/notes/noteTypes';
import type { ReplayEvent } from '../src/net/protocol';

// ---- Deterministic replay: recorded events reproduce the same judgments -----

function tap(): TapNote {
  return {
    type: TapNoteType.Tap,
    subType: TapNoteSubType.Invalid,
    durationRows: 0,
    keysoundIndex: NO_KEYSOUND,
    player: NO_PLAYER,
  };
}

/** A tiny 4-panel chart at 60 BPM (beat N == N seconds), including a jump. */
function chartJudge(): Judge {
  const nd = new NoteData(4);
  const taps: Array<[number, number]> = [
    [0, 0],
    [1, 1],
    [2, 2],
    [3, 3],
    [4, 0],
    [4, 1], // a jump on beat 4
  ];
  for (const [beat, track] of taps) nd.setTapNote(track, beatToNoteRow(beat), tap());
  const timing = new TimingData();
  timing.bpms.push({ row: 0, bps: 1 });
  timing.tidy();
  return new Judge(nd, timing);
}

/** Drive a fresh judge with a recorded log the way the session loop does. */
function simulate(events: ReplayEvent[]): Record<number, number> {
  const judge = chartJudge();
  const held = [false, false, false, false];
  let ei = 0;
  for (let t = 0; t <= 6; t += 1 / 60) {
    while (ei < events.length && events[ei].t <= t) {
      const e = events[ei++];
      judge.step(e.track, e.t, e.up);
      held[e.track] = !e.up;
    }
    judge.update(t, held);
  }
  return { ...judge.tapCounts };
}

describe('replay determinism', () => {
  // A perfect run: press exactly on every note time (the jump is two presses).
  const log: ReplayEvent[] = [
    { t: 0, track: 0, up: false },
    { t: 1, track: 1, up: false },
    { t: 2, track: 2, up: false },
    { t: 3, track: 3, up: false },
    { t: 4, track: 0, up: false },
    { t: 4, track: 1, up: false },
  ];

  it('reproduces identical tapCounts when the log is replayed', () => {
    const first = simulate(log);
    const second = simulate(log);
    expect(second).toEqual(first);
    // Sanity: all six notes were hit (no misses).
    const hits = Object.entries(first)
      .filter(([k]) => Number(k) >= 5) // W5..W1
      .reduce((a, [, n]) => a + n, 0);
    expect(hits).toBe(6);
  });
});
