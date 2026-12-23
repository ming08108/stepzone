/**
 * The generic judgment-tier display vocabulary (skin-neutral ITG wording +
 * the results palette). ONE copy: the results breakdown and the settings
 * lifetime tallies must never drift apart. (The in-play HUD deliberately uses
 * the active skin's own wording, A3_JUDGMENT.)
 */
import { TapNoteScore } from '../notes/noteTypes';

export const JUDGMENT_TIERS: ReadonlyArray<readonly [TapNoteScore, string, string]> = [
  [TapNoteScore.W1, 'Fantastic', '#38f0ff'],
  [TapNoteScore.W2, 'Excellent', '#ffd23d'],
  [TapNoteScore.W3, 'Great', '#59f07f'],
  [TapNoteScore.W4, 'Decent', '#c86bff'],
  [TapNoteScore.W5, 'Way off', '#ff9d3d'],
  [TapNoteScore.Miss, 'Miss', '#ff5d47'],
];
