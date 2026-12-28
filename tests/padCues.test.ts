/**
 * The on-screen step pad: panels sit where the arrows point, fill as the note
 * comes in, and point only at notes still to be stepped on. Charts run at 60
 * BPM, so beat N lands at N seconds.
 */
import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '../src/app/settings';
import { Judge } from '../src/gameplay/judge';
import { NoteData } from '../src/notes/noteData';
import {
  beatToNoteRow,
  makeHoldHead,
  makeMine,
  makeTap,
  TapNoteSubType,
} from '../src/notes/noteTypes';
import { columnAnglesFor } from '../src/render/columns';
import { TimingData } from '../src/timing/timingData';
import { PadCues, padPanels } from '../src/ui/hud/padCues';

const UP = [false, false, false, false];

function judgeOf(fill: (nd: NoteData) => void): Judge {
  const timing = new TimingData();
  timing.bpms = [{ row: 0, bps: 1 }];
  timing.tidy();
  const nd = new NoteData(4);
  fill(nd);
  return new Judge(nd, timing);
}

const at = (type: string, n: number) =>
  padPanels(type, columnAnglesFor(type, n))?.map((p) => [p.pad, p.col, p.row]);

describe('padPanels', () => {
  it('puts left, down, up and right on their sides of the pad', () => {
    expect(at('dance-single', 4)).toEqual([
      [0, 0, 1],
      [0, 1, 2],
      [0, 1, 0],
      [0, 2, 1],
    ]);
  });

  it('uses the corners for solo and a second pad for doubles', () => {
    expect(at('dance-solo', 6)?.[1]).toEqual([0, 0, 0]);
    expect(at('dance-solo', 6)?.[4]).toEqual([0, 2, 0]);
    expect(at('dance-double', 8)?.map((p) => p[0])).toEqual([0, 0, 0, 0, 1, 1, 1, 1]);
  });

  it('has no pad for pump', () => {
    expect(at('pump-single', 5)).toBeUndefined();
  });
});

describe('PadCues', () => {
  it('fills a panel until its note is due, and marks both panels of a jump as next', () => {
    const j = judgeOf((nd) => {
      nd.setTapNote(0, beatToNoteRow(2), makeTap());
      nd.setTapNote(3, beatToNoteRow(2), makeTap());
      nd.setTapNote(1, beatToNoteRow(2.25), makeTap());
    });
    const cues = new PadCues(j.notesByTrack, 0.5);
    expect(cues.at(1).every((c) => c.fill === 0 && !c.next)).toBe(true);
    const near = cues.at(1.8);
    expect(near[0].fill).toBeCloseTo(0.6);
    expect(near.map((c) => c.next)).toEqual([true, false, false, true]);
    expect(near[1].fill).toBeCloseTo(0.1);
    expect(cues.at(2)[0].fill).toBe(1);
  });

  it('moves on once a note is hit early or missed', () => {
    const j = judgeOf((nd) => {
      nd.setTapNote(0, beatToNoteRow(1), makeTap());
      nd.setTapNote(1, beatToNoteRow(1.25), makeTap());
    });
    const cues = new PadCues(j.notesByTrack, 0.5);
    j.step(0, 0.98, false);
    expect(cues.at(0.98).map((c) => c.next)).toEqual([false, true, false, false]);
    j.update(2, UP);
    expect(cues.at(2).some((c) => c.next)).toBe(false);
  });

  it('stays lit through a hold, and never points at a mine', () => {
    const hold = makeHoldHead(TapNoteSubType.Hold);
    hold.durationRows = beatToNoteRow(2);
    const j = judgeOf((nd) => {
      nd.setTapNote(2, beatToNoteRow(1), hold);
      nd.setTapNote(0, beatToNoteRow(1.2), makeMine());
    });
    const cues = new PadCues(j.notesByTrack, 0.5);
    j.step(2, 1, false);
    j.update(1.1, [false, false, true, false]);
    const c = cues.at(1.1);
    expect(c[2]).toEqual({ fill: 1, next: false, holding: true });
    expect(c[0].fill).toBe(0);
    j.update(3.2, UP);
    expect(cues.at(3.2)[2].holding).toBe(false);
  });

  it('starts over when a practice loop jumps back', () => {
    const j = judgeOf((nd) => nd.setTapNote(0, beatToNoteRow(1), makeTap()));
    const cues = new PadCues(j.notesByTrack, 0.5);
    j.step(0, 1, false);
    expect(cues.at(1.2)[0].fill).toBe(0);
    j.reset();
    expect(cues.at(0.75)[0].fill).toBeCloseTo(0.5);
  });
});

it('the step pad is on unless you turn it off', () => {
  expect(DEFAULT_SETTINGS.stepPad).toBe(true);
});
