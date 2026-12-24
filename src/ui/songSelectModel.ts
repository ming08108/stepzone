/**
 * Pure view-model logic for the song-select screen — no React, no DOM, so it is
 * unit-testable in Node. The SongSelect component owns state, effects, and
 * layout; everything here is a deterministic transform over library entries,
 * scores, and stats: building the per-row view models, bucketing best scores by
 * difficulty slot, filtering/sorting the list, and the virtualization window.
 */

import type { ChartScore } from '../app/scores';
import { songKey, type Favorite, type Favorites } from '../app/favorites';
import { chartContentHash } from '../song/chartHash';
import { difficultyToString } from '../song/difficulty';
import { Song } from '../song/song';
import { entryDir, entryUid, songBpmRange, type LibraryEntry } from '../io/songFiles';
import type { CatalogSong } from '../io/localFolder';
import { bestChartsPerSlot, difficultySlot } from './difficultyUi';

export const SORTS = ['title', 'artist', 'pack', 'bpm', 'level', 'best', 'plays'] as const;
export type Sort = (typeof SORTS)[number];

/** Best recorded score per difficulty slot (aligned with the 5 slot names). */
export type SlotBest = { percent: number; grade: string; failed?: boolean } | null;
export type Bests = ReadonlyArray<SlotBest>;

export const NO_BESTS: Bests = [null, null, null, null, null];

export interface SongVM {
  entry: LibraryEntry;
  /** Library-unique identity — React keys and the selection use this. */
  uid: string;
  /** Favorites/stats key (app/favorites songKey) — shared by same-named songs. */
  key: string;
  /** Name plus pack and folder: THIS copy, telling same-named songs apart. */
  copyKey: string;
  /** Another song in the library has the same title and artist. */
  twin: boolean;
  title: string;
  artist: string;
  pack: string;
  bpm: string;
  bpmSort: number;
  levels: Array<number | null>;
  /** Best recorded score per difficulty slot, aligned with levels (app/scores). */
  bests: Bests;
  /** Times a play of this song was started (app/stats). */
  plays: number;
}

export function deriveLevels(song: Song): Array<number | null> {
  return bestChartsPerSlot(song).map((c) => c?.meter ?? null);
}

export function bpmText(entry: LibraryEntry): { text: string; sort: number } {
  // Catalog entries carry a display string until their simfile is parsed.
  if (entry.bpm && entry.song.charts.length === 0) {
    const nums = entry.bpm.split('–').map(Number);
    return { text: entry.bpm, sort: nums[nums.length - 1] || 0 };
  }
  const r = songBpmRange(entry.song);
  if (r.max <= 0) return { text: '—', sort: 0 };
  const lo = Math.round(r.min);
  const hi = Math.round(r.max);
  return { text: lo === hi ? String(hi) : `${lo}–${hi}`, sort: hi };
}

export { entryDir };

/** A lightweight row from a cached catalog — real files load on demand. */
export function entryFromCatalog(sourceId: string, c: CatalogSong): LibraryEntry {
  const song = new Song();
  song.title = c.title;
  song.artist = c.artist;
  return {
    song, // charts empty until the simfile is read (see ensureLoaded)
    files: [],
    sourceName: c.dir.split('/').pop() ?? c.title,
    bannerUrl: null,
    pack: c.pack,
    sourceId,
    bpm: c.bpm,
    levels: c.levels,
    lazyDir: c.dir,
    hash: c.hash,
  };
}

/**
 * Bucket saved scores into best-per-difficulty-slot, keyed by song. Records are
 * keyed by chart content hash; the song/difficulty labels stored on each record
 * say where it displays, so we bucket like the difficulty-chip stack.
 */
export function buildBestsBySong(scores: Record<string, ChartScore>): Map<string, Bests> {
  const m = new Map<string, SlotBest[]>();
  for (const s of Object.values(scores)) {
    const sk = songKey(s.title, s.artist);
    const slot = difficultySlot(difficultyToString(s.difficulty));
    const slots = m.get(sk) ?? [null, null, null, null, null];
    const prev = slots[slot];
    if (!prev || s.percent > prev.percent) {
      slots[slot] = { percent: s.percent, grade: s.grade, failed: s.failed };
    }
    m.set(sk, slots);
  }
  return m;
}

/**
 * Best scores for same-named songs, which buildBestsBySong lumps together: the
 * record's meter tells an old-pack 8 from a remake's 11. Keyed by
 * `songKey␟slot␟meter`.
 */
export function buildBestsByMeter(scores: Record<string, ChartScore>): Map<string, SlotBest> {
  const m = new Map<string, SlotBest>();
  for (const s of Object.values(scores)) {
    const slot = difficultySlot(difficultyToString(s.difficulty));
    const k = `${songKey(s.title, s.artist)}␟${slot}␟${s.meter}`;
    const prev = m.get(k);
    if (!prev || s.percent > prev.percent) {
      m.set(k, { percent: s.percent, grade: s.grade, failed: s.failed });
    }
  }
  return m;
}

/** Play-count key for a library copy (see SongVM.copyKey). */
export const copyKeyOf = (e: LibraryEntry): string => entryFacts(e).copyKey;

/** The part of a row that depends only on its entry. */
type EntryFacts = Omit<SongVM, 'twin' | 'bests' | 'plays'>;

// Entries are immutable (a lazy load swaps in a new object), so their facts are
// computed once. Opening one catalog row re-commits the whole library; without
// this every cursor settle re-derived BPMs and levels for thousands of songs.
const factsCache = new WeakMap<LibraryEntry, EntryFacts>();

function entryFacts(e: LibraryEntry): EntryFacts {
  const hit = factsCache.get(e);
  if (hit) return hit;
  const b = bpmText(e);
  const title = e.song.displayFullTitle || e.sourceName;
  const key = songKey(title, e.song.artist);
  const pack = e.pack ?? '';
  const folder = (e.lazyDir || entryDir(e)).split('/').pop() || e.sourceName;
  const facts: EntryFacts = {
    entry: e,
    uid: entryUid(e),
    key,
    copyKey: `${key}␟${pack}␟${folder}`,
    title,
    artist: e.song.artist,
    pack,
    bpm: b.text,
    bpmSort: b.sort,
    // Catalog rows carry cached levels until their simfile is parsed.
    levels: e.levels && e.song.charts.length === 0 ? e.levels : deriveLevels(e.song),
  };
  factsCache.set(e, facts);
  return facts;
}

/**
 * Build the per-row view models from library entries + scores/plays. The same
 * song folder reached through two overlapping sources (a Songs folder plus one
 * of its packs) is listed once.
 */
export function toSongVMs(
  entries: readonly LibraryEntry[],
  bestsBySong: Map<string, Bests>,
  songPlays: Record<string, number>,
  bestsByMeter?: Map<string, SlotBest>,
): SongVM[] {
  const seen = new Map<string, string | undefined>();
  const count = new Map<string, number>();
  const copyPlays = new Map<string, number>();
  const facts: EntryFacts[] = [];
  const own = (f: EntryFacts) => songPlays[f.copyKey] ?? 0;
  for (const e of entries) {
    const f = entryFacts(e);
    const print = `${f.copyKey}␟${f.bpm}␟${f.levels.join()}`;
    if (seen.has(print) && seen.get(print) !== e.sourceId) continue;
    seen.set(print, e.sourceId);
    count.set(f.key, (count.get(f.key) ?? 0) + 1);
    copyPlays.set(f.key, (copyPlays.get(f.key) ?? 0) + own(f));
    facts.push(f);
  }
  return facts.map((f) => {
    const twin = (count.get(f.key) ?? 0) > 1;
    return {
      ...f,
      twin,
      bests:
        twin && bestsByMeter
          ? f.levels.map((lv, i) =>
              lv == null ? null : (bestsByMeter.get(`${f.key}␟${i}␟${lv}`) ?? null),
            )
          : (bestsBySong.get(f.key) ?? NO_BESTS),
      // A play counts for the name and for the copy, so what the copies don't
      // account for dates from before copies were counted: credit it to each.
      plays: twin
        ? own(f) + Math.max(0, (songPlays[f.key] ?? 0) - (copyPlays.get(f.key) ?? 0))
        : (songPlays[f.key] ?? 0),
    };
  });
}

/* ── favorites ───────────────────────────────────────────────────────────── */

// Hashing a song's charts costs more than parsing it, so it happens once per
// entry and only for songs that share a name with a favorite.
const hashCache = new WeakMap<LibraryEntry, string>();

/** Identity of a song's charts; null while its simfile hasn't been read. */
export function songHash(e: LibraryEntry): string | null {
  if (e.song.charts.length === 0) return e.hash ?? null;
  let hash = hashCache.get(e);
  if (hash === undefined) {
    hash = e.song.charts
      .map((c) => chartContentHash(e.song, c))
      .sort()
      .join('');
    hashCache.set(e, hash);
  }
  return hash;
}

function matches(f: Favorite, vm: SongVM): boolean {
  if (!f.copy && !f.hash) return true;
  const hash = f.hash && songHash(vm.entry);
  return hash ? hash === f.hash : f.copy === vm.copyKey;
}

const favoriteOf = (vm: SongVM): Favorite => ({
  name: vm.key,
  copy: vm.copyKey,
  hash: songHash(vm.entry) ?? undefined,
});

export function isFavorite(vm: SongVM, favs: Favorites): boolean {
  return favs.get(vm.key)?.some((f) => matches(f, vm)) ?? false;
}

/**
 * Flip one song's favorite. An old favorite that only recorded a name covers
 * every song called that; removing it from one keeps it on the others.
 */
export function toggledFavorites(songs: readonly SongVM[], vm: SongVM, favs: Favorites): Favorites {
  const list = favs.get(vm.key) ?? [];
  const next = new Map(favs);
  if (!isFavorite(vm, favs)) return next.set(vm.key, [...list, favoriteOf(vm)]);
  const byName = list.some((f) => !f.copy && !f.hash);
  const others = byName ? songs.filter((s) => s.key === vm.key && s !== vm).map(favoriteOf) : [];
  const rest = [...list, ...others].filter((f) => !matches(f, vm));
  if (rest.length > 0) next.set(vm.key, rest);
  else next.delete(vm.key);
  return next;
}

/**
 * Tie favorites to their charts as soon as the library allows: a name-only one
 * when a single song has that name, and any whose simfile has since been read.
 * Returns `favs` itself when there is nothing to do.
 */
export function pinnedFavorites(songs: readonly SongVM[], favs: Favorites): Favorites {
  const open = new Set<string>();
  for (const [name, list] of favs) if (list.some((f) => !f.hash)) open.add(name);
  if (open.size === 0) return favs;
  const rows = new Map<string, SongVM[]>();
  for (const s of songs) if (open.has(s.key)) rows.set(s.key, [...(rows.get(s.key) ?? []), s]);
  let next: Map<string, readonly Favorite[]> | null = null;
  for (const [name, vms] of rows) {
    let changed = false;
    const list = favs.get(name)!.map((f) => {
      if (f.hash) return f;
      const vm = f.copy ? vms.find((s) => s.copyKey === f.copy) : vms.length === 1 ? vms[0] : null;
      if (!vm || (f.copy && !songHash(vm.entry))) return f;
      changed = true;
      return favoriteOf(vm);
    });
    if (changed) (next ??= new Map(favs)).set(name, list);
  }
  return next ?? favs;
}

/* ── sections (letter / level / pack jumps) ──────────────────────────────── */

/** The heading a row falls under for the active sort — what a jump lands on. */
export function sectionOf(vm: SongVM, sort: Sort, diff: number): string {
  const initial = (t: string) => {
    const c = t.trim().charAt(0).toUpperCase();
    return /[A-Z]/.test(c) ? c : /\p{L}/u.test(c) ? 'あ' : '#';
  };
  switch (sort) {
    case 'artist':
      return initial(vm.artist);
    case 'pack':
      return vm.pack || 'No pack';
    case 'bpm':
      return vm.bpmSort > 0 ? `${Math.floor(vm.bpmSort / 10) * 10}` : '—';
    case 'level':
      return `${vm.levels[diff] ?? '—'}`;
    case 'best':
      return vm.bests[diff]?.grade ?? 'No score';
    case 'plays':
      return vm.plays > 0 ? 'Played' : 'Not played';
    default:
      return initial(vm.title);
  }
}

/** Index of the next section's first row; backwards goes to the current
 *  section's first row, then the previous one's. Wraps at the ends. */
export function jumpSection(
  rows: readonly SongVM[],
  from: number,
  dir: 1 | -1,
  sort: Sort,
  diff: number,
): number {
  const n = rows.length;
  if (n === 0) return 0;
  const at = (i: number) => sectionOf(rows[i], sort, diff);
  const cur = at(Math.min(from, n - 1));
  if (dir === 1) {
    for (let i = from + 1; i < n; i++) if (at(i) !== cur) return i;
    return 0;
  }
  let i = from;
  if (i === 0 || at(i - 1) !== cur) i = i === 0 ? n - 1 : i - 1;
  const target = at(i);
  while (i > 0 && at(i - 1) === target) i--;
  return i;
}

export interface FilterSortOpts {
  search: string;
  minLv: number;
  maxLv: number;
  sort: Sort;
  /** Selected difficulty slot — drives level/best sort keys. */
  diff: number;
}

/** Filter by search and level range, then sort by the active column. */
export function filterSort(songs: readonly SongVM[], o: FilterSortOpts): SongVM[] {
  const q = o.search.trim().toLowerCase();
  const rows = songs.filter(
    (s) =>
      (!q ||
        s.title.toLowerCase().includes(q) ||
        s.artist.toLowerCase().includes(q) ||
        s.pack.toLowerCase().includes(q)) &&
      s.levels.some((lv) => lv != null && lv >= o.minLv && lv <= o.maxLv),
  );
  const key: (s: SongVM) => string | number =
    o.sort === 'artist'
      ? (s) => s.artist.toLowerCase()
      : o.sort === 'pack'
        ? // Group by pack (pack-less entries last), titles A–Z inside a pack.
          // (\uffff sorts packless after every pack; \u0000 separates the keys)
          (s) => `${s.pack ? s.pack.toLowerCase() : '\uffff'}\u0000${s.title.toLowerCase()}`
        : o.sort === 'bpm'
          ? (s) => s.bpmSort
          : o.sort === 'level'
            ? (s) => s.levels[o.diff] ?? 99
            : o.sort === 'best'
              ? // Highest score at the selected difficulty first;
                // never-played songs sort last.
                (s) => -(s.bests[o.diff]?.percent ?? -1)
              : o.sort === 'plays'
                ? (s) => -s.plays // most played first
                : (s) => s.title.toLowerCase();
  // Keys are built once per row (not per comparison); equal keys fall back to
  // title then pack, so same-named songs always list in the same order.
  return rows
    .map((s) => ({ s, k: key(s), t: s.title.toLowerCase() }))
    .sort((x, y) => cmp(x.k, y.k) || cmp(x.t, y.t) || cmp(x.s.pack, y.s.pack))
    .map((x) => x.s);
}

const cmp = <T extends string | number>(a: T, b: T): number => (a < b ? -1 : a > b ? 1 : 0);

export interface VirtualWindow {
  /** Pixel offset of the row strip: centers the selection, clamps at the ends,
   *  and always starts on a whole row. */
  off: number;
  /** First/last row indices to render (with a small overscan). */
  first: number;
  last: number;
}

/** Virtualized list window: center the selection, clamp at the ends. */
export function virtualWindow(
  total: number,
  viewH: number,
  sel: number,
  rowH: number,
): VirtualWindow {
  const most = Math.max(0, total - Math.floor(viewH / rowH));
  const top = Math.max(0, Math.min(most, Math.round(sel + 0.5 - viewH / rowH / 2)));
  const off = top === 0 ? 0 : -top * rowH;
  const first = Math.max(0, top - 4);
  const last = Math.min(total, Math.ceil((-off + viewH) / rowH) + 4);
  return { off, first, last };
}
