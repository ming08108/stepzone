/**
 * Song select's vocabulary: whether you've cleared a chart, and the collections
 * the sidebar lists. Pure, so it unit-tests in Node next to songSelectModel.
 */
import type { Favorites } from '../app/favorites';
import { isFavorite, type SongVM } from './songSelectModel';

export type ClearState = 'cleared' | 'tried' | 'never';

export const CLEAR_COLOR: Record<ClearState, string> = {
  cleared: 'var(--color-good)',
  tried: 'var(--color-warn)',
  never: 'var(--color-line)',
};

export const CLEAR_LABEL: Record<ClearState, string> = {
  cleared: 'Cleared',
  tried: 'Not cleared yet',
  never: 'Never played',
};

/**
 * A stored best only exists for a finished play, so a best at the slot means
 * "cleared" UNLESS the record says the play failed out. `failed` is optional
 * on purpose: records written before the field existed have no value, and an
 * old record is far more likely to be a clear than a fail.
 */
export function clearState(vm: SongVM, diff: number): ClearState {
  const best = vm.bests[diff];
  if (best) return best.failed === true ? 'tried' : 'cleared';
  if (vm.plays > 0 || vm.bests.some((b) => b != null)) return 'tried';
  return 'never';
}

/* ── collections ─────────────────────────────────────────────────────────── */

type SmartKind = 'all' | 'favorites' | 'uncleared' | 'unplayed';
export type Collection = { kind: SmartKind } | { kind: 'pack'; pack: string };

const SMART_LABELS: Record<SmartKind, string> = {
  all: 'All songs',
  favorites: 'Favorites',
  uncleared: 'Not cleared',
  unplayed: 'Never played',
};

export const collectionLabel = (c: Collection): string =>
  c.kind === 'pack' ? c.pack : SMART_LABELS[c.kind];

/** Stable identity of a collection — sidebar row id and saved-position key. */
export const collectionId = (c: Collection): string =>
  c.kind === 'pack' ? `pack:${c.pack}` : c.kind;

const packOf = (s: SongVM): string => s.pack || 'No pack';

interface Ctx {
  favs: Favorites;
  diff: number;
}

function inCollection(s: SongVM, c: Collection, ctx: Ctx): boolean {
  switch (c.kind) {
    case 'all':
      return true;
    case 'pack':
      return packOf(s) === c.pack;
    case 'favorites':
      return isFavorite(s, ctx.favs);
    case 'uncleared':
      return clearState(s, ctx.diff) === 'tried';
    case 'unplayed':
      return clearState(s, ctx.diff) === 'never';
  }
}

/**
 * Narrow an already-filtered song list to a collection. Separate from
 * filterSort so search, level range and sort apply inside every collection.
 */
export const applyCollection = (songs: readonly SongVM[], c: Collection, ctx: Ctx): SongVM[] =>
  songs.filter((s) => inCollection(s, c, ctx));

export interface CollectionRow {
  id: string;
  collection: Collection;
  count: number;
}

/** Everything the sidebar can filter by, with counts: smart ones, then packs A→Z. */
export function collectionRows(songs: readonly SongVM[], ctx: Ctx): CollectionRow[] {
  const smart = (Object.keys(SMART_LABELS) as SmartKind[]).map((kind) => ({ kind }));
  const smartCounts = smart.map((c) => songs.filter((s) => inCollection(s, c, ctx)).length);
  const packs = new Map<string, number>();
  for (const s of songs) packs.set(packOf(s), (packs.get(packOf(s)) ?? 0) + 1);
  const row = (collection: Collection, count: number): CollectionRow => ({
    id: collectionId(collection),
    collection,
    count,
  });
  return [
    ...smart.map((c, i) => row(c, smartCounts[i])),
    ...[...packs]
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([pack, count]) => row({ kind: 'pack', pack }, count)),
  ];
}

/** A deterministic gradient for a pack or song that ships no art. */
export function artGradient(seed: string): string {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (Math.imul(h, 31) + seed.charCodeAt(i)) >>> 0;
  const a = h % 360;
  return `linear-gradient(120deg, hsl(${a} 55% 42%), hsl(${(a + 50) % 360} 60% 22%))`;
}
