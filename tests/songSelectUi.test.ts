/**
 * The song-select presentation vocabulary is deliberately pure (no React, no
 * DOM) — pin the clear-state derivation and the collection model, which drive
 * the row marks and the sidebar counts.
 */
import { describe, expect, it } from 'vitest';
import { applyCollection, clearState, collectionId, collectionRows } from '../src/ui/songSelectUi';
import { favoritesOf } from '../src/app/favorites';
import type { SongVM } from '../src/ui/songSelectModel';

const vm = (over: Partial<SongVM>): SongVM => ({
  entry: {} as SongVM['entry'],
  uid: 'k',
  key: 'k',
  copyKey: 'k',
  twin: false,
  title: 'T',
  artist: 'A',
  pack: 'P',
  bpm: '150',
  bpmSort: 150,
  levels: [1, null, 5, null, 9],
  bests: [null, null, null, null, null],
  plays: 0,
  ...over,
});

describe('clearState', () => {
  it('a stored non-failed best at the slot is cleared', () => {
    const s = vm({ bests: [null, null, { percent: 0.6, grade: 'B', failed: false }, null, null] });
    expect(clearState(s, 2)).toBe('cleared');
  });
  it('a stored FAILED best at the slot is tried, not cleared', () => {
    const s = vm({ bests: [null, null, { percent: 0.9, grade: 'F', failed: true }, null, null] });
    expect(clearState(s, 2)).toBe('tried');
  });
  it('legacy records without the failed field read as cleared', () => {
    const s = vm({ bests: [null, null, { percent: 0.9, grade: 'A' }, null, null] });
    expect(clearState(s, 2)).toBe('cleared');
  });
  it('song-level history without a slot best is tried; no history is never', () => {
    expect(clearState(vm({ plays: 3 }), 2)).toBe('tried');
    expect(clearState(vm({}), 2)).toBe('never');
  });
});

describe('collections', () => {
  const songs = [
    vm({ key: 'a', pack: 'P1' }),
    vm({
      key: 'b',
      pack: 'P2',
      bests: [null, null, { percent: 0.5, grade: 'C', failed: false }, null, null],
    }),
    vm({ key: 'c', pack: '' }),
  ];
  const ctx = {
    favs: favoritesOf([{ name: 'a' }]),
    diff: 2,
  };

  it('every sidebar row counts exactly the songs it opens', () => {
    for (const row of collectionRows(songs, ctx)) {
      expect(applyCollection(songs, row.collection, ctx), row.id).toHaveLength(row.count);
    }
  });

  it('lists the smart collections, then packs A to Z', () => {
    expect(collectionRows(songs, ctx).map((r) => [r.id, r.count])).toEqual([
      ['all', 3],
      ['favorites', 1],
      ['uncleared', 0],
      ['unplayed', 2],
      ['pack:No pack', 1],
      ['pack:P1', 1],
      ['pack:P2', 1],
    ]);
  });

  it('collectionId tells packs from smart collections of the same name', () => {
    expect(collectionId({ kind: 'pack', pack: 'all' })).not.toBe(collectionId({ kind: 'all' }));
  });
});
