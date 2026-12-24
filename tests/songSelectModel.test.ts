import { describe, expect, it } from 'vitest';
import { loadLibraryFromFiles, type LibraryEntry } from '../src/io/songFiles';
import { Difficulty } from '../src/song/difficulty';
import { favoritesOf, songKey, type Favorites } from '../src/app/favorites';
import type { ChartScore } from '../src/app/scores';
import {
  bpmText,
  buildBestsByMeter,
  buildBestsBySong,
  deriveLevels,
  entryDir,
  entryFromCatalog,
  filterSort,
  isFavorite,
  jumpSection,
  pinnedFavorites,
  sectionOf,
  songHash,
  toggledFavorites,
  copyKeyOf,
  toSongVMs,
  virtualWindow,
  type SongVM,
} from '../src/ui/songSelectModel';

/** A File with a folder path, like a directory pick / dropped folder provides. */
function fileAt(path: string, content: string): File {
  const name = path.slice(path.lastIndexOf('/') + 1);
  const f = new File([content], name);
  Object.defineProperty(f, 'webkitRelativePath', { value: path });
  return f;
}

const ssc = (title: string, bpm: string, meter: number, diff = 'Hard') =>
  `#TITLE:${title};\n#ARTIST:Artist ${title};\n#BPMS:${bpm};\n` +
  `#NOTEDATA:;\n#STEPSTYPE:dance-single;\n#DIFFICULTY:${diff};\n#METER:${meter};\n` +
  `#NOTES:\n0000\n1000\n0000\n0001\n;\n`;

async function loadOne(text: string): Promise<LibraryEntry> {
  const { entries } = await loadLibraryFromFiles([fileAt('Pack/Song/x.ssc', text)]);
  return entries[0];
}

/** A bare SongVM for filter/sort tests — only the fields those functions read. */
function vm(p: Partial<SongVM> & { title: string }): SongVM {
  return {
    entry: {} as LibraryEntry,
    uid: p.uid ?? p.title,
    key: p.key ?? p.title,
    copyKey: p.copyKey ?? `${p.title}/${p.pack ?? ''}`,
    twin: p.twin ?? false,
    title: p.title,
    artist: p.artist ?? '',
    pack: p.pack ?? '',
    bpm: p.bpm ?? '',
    bpmSort: p.bpmSort ?? 0,
    levels: p.levels ?? [null, null, 5, null, null],
    bests: p.bests ?? [null, null, null, null, null],
    plays: p.plays ?? 0,
  };
}

describe('bpmText', () => {
  it('renders a single BPM from the parsed song', async () => {
    const e = await loadOne(ssc('A', '0.000=150.000', 8));
    expect(bpmText(e)).toEqual({ text: '150', sort: 150 });
  });

  it('renders a range when the song changes BPM', async () => {
    const e = await loadOne(ssc('A', '0.000=120.000,16.000=240.000', 8));
    expect(bpmText(e)).toEqual({ text: '120–240', sort: 240 });
  });

  it('uses the catalog display string before the simfile is parsed', () => {
    const e = entryFromCatalog('src1', {
      dir: 'Pack/Song',
      title: 'T',
      artist: 'Ar',
      pack: 'Pack',
      bpm: '90–160',
      levels: [null, null, null, null, 12],
    });
    expect(bpmText(e)).toEqual({ text: '90–160', sort: 160 });
  });
});

describe('deriveLevels', () => {
  it('reads the dance-single meter into its difficulty slot', async () => {
    const e = await loadOne(ssc('A', '0.000=120.000', 7, 'Medium'));
    // Medium is slot 2; others empty.
    expect(deriveLevels(e.song)).toEqual([null, null, 7, null, null]);
  });
});

describe('entryFromCatalog / entryDir', () => {
  it('builds a file-less entry from a catalog row', () => {
    const e = entryFromCatalog('srcX', {
      dir: 'Cool Pack/My Song',
      title: 'My Song',
      artist: 'Someone',
      pack: 'Cool Pack',
      bpm: '128',
      levels: [1, null, null, null, null],
    });
    expect(e.files).toHaveLength(0);
    expect(e.song.title).toBe('My Song');
    expect(e.song.artist).toBe('Someone');
    expect(e.sourceId).toBe('srcX');
    expect(e.lazyDir).toBe('Cool Pack/My Song');
    expect(e.sourceName).toBe('My Song');
  });

  it('derives the song folder from the first file path', async () => {
    const e = await loadOne(ssc('A', '0.000=120.000', 5));
    expect(entryDir(e)).toBe('Pack/Song');
  });
});

describe('buildBestsBySong', () => {
  const score = (over: Partial<ChartScore>): ChartScore => ({
    percent: 0,
    grade: 'C',
    maxCombo: 0,
    counts: {},
    failed: false,
    plays: 1,
    updated: 0,
    title: 'T',
    artist: 'Ar',
    difficulty: Difficulty.Hard,
    meter: 8,
    history: [],
    ...over,
  });

  it('buckets by song + difficulty slot, keeping the highest percent', () => {
    const m = buildBestsBySong({
      a: score({ percent: 0.8, grade: 'A', difficulty: Difficulty.Hard }),
      b: score({ percent: 0.95, grade: 'S', difficulty: Difficulty.Hard }),
      c: score({ percent: 0.6, grade: 'B', difficulty: Difficulty.Beginner }),
    });
    const slots = m.get(songKey('T', 'Ar'))!;
    expect(slots[3]).toEqual({ percent: 0.95, grade: 'S', failed: false }); // Hard = slot 3, best kept
    expect(slots[0]).toEqual({ percent: 0.6, grade: 'B', failed: false }); // Beginner = slot 0
    expect(slots[2]).toBeNull();
  });
});

describe('toSongVMs', () => {
  it('joins entries with their best scores and play counts', () => {
    const entry = entryFromCatalog('s', {
      dir: 'P/S',
      title: 'Song',
      artist: 'Band',
      pack: 'P',
      bpm: '140',
      levels: [null, null, null, 9, null],
    });
    const key = songKey('Song', 'Band');
    const bests = new Map([[key, [null, null, null, { percent: 0.9, grade: 'A' }, null]]]);
    const vms = toSongVMs([entry], bests, { [key]: 3 });
    expect(vms).toHaveLength(1);
    expect(vms[0].title).toBe('Song');
    expect(vms[0].levels).toEqual([null, null, null, 9, null]); // cached catalog levels
    expect(vms[0].bests[3]).toEqual({ percent: 0.9, grade: 'A' });
    expect(vms[0].plays).toBe(3);
  });

  it('keeps plays from before copies were counted, and counts new ones apart', () => {
    const copy = (pack: string) =>
      entryFromCatalog('s', {
        dir: `${pack}/S`,
        title: 'Song',
        artist: 'Band',
        pack,
        bpm: '140',
        levels: [null, null, null, 9, null],
      });
    const entries = [copy('P'), copy('Q')];
    const key = songKey('Song', 'Band');
    const plays = (counts: Record<string, number>) =>
      toSongVMs(entries, new Map(), counts).map((vm) => vm.plays);
    expect(plays({ [key]: 5 })).toEqual([5, 5]);
    // Two more plays of the first copy: each adds to the name and to the copy.
    expect(plays({ [key]: 7, [copyKeyOf(entries[0])]: 2 })).toEqual([7, 5]);
  });
});

describe('filterSort', () => {
  const base = {
    search: '',
    minLv: 1,
    maxLv: 20,
    sort: 'title' as const,
    diff: 2,
  };
  const rows = [
    vm({ title: 'Beta', artist: 'Zed', pack: 'PackB', levels: [null, null, 4, null, null] }),
    vm({ title: 'Alpha', artist: 'Yan', pack: 'PackA', levels: [null, null, 9, null, null] }),
    vm({ title: 'Gamma', artist: 'Xam', pack: '', levels: [null, null, 15, null, null] }),
  ];

  it('sorts by title A–Z', () => {
    expect(filterSort(rows, base).map((s) => s.title)).toEqual(['Alpha', 'Beta', 'Gamma']);
  });

  it('groups by pack with pack-less entries last', () => {
    const out = filterSort(rows, { ...base, sort: 'pack' });
    expect(out.map((s) => s.title)).toEqual(['Alpha', 'Beta', 'Gamma']); // PackA, PackB, then packless
  });

  it('filters by search across title/artist/pack', () => {
    expect(filterSort(rows, { ...base, search: 'zed' }).map((s) => s.title)).toEqual(['Beta']);
    expect(filterSort(rows, { ...base, search: 'packa' }).map((s) => s.title)).toEqual(['Alpha']);
  });

  it('filters by the level range at any slot', () => {
    expect(filterSort(rows, { ...base, minLv: 10 }).map((s) => s.title)).toEqual(['Gamma']);
  });

  it('sorts by level at the selected difficulty', () => {
    const out = filterSort(rows, { ...base, sort: 'level', diff: 2 });
    expect(out.map((s) => s.levels[2])).toEqual([4, 9, 15]);
  });
});

describe('virtualWindow', () => {
  it('centers the selection away from the ends', () => {
    const w = virtualWindow(100, 440, 50, 44);
    // 50 rows above the selection, centered: off pulls the strip up.
    expect(w.off).toBeLessThan(0);
    expect(w.first).toBeLessThan(50);
    expect(w.last).toBeGreaterThan(50);
  });

  it('clamps at the top (no negative offset)', () => {
    const w = virtualWindow(100, 440, 0, 44);
    expect(w.off).toBe(0);
    expect(w.first).toBe(0);
  });

  it('never cuts the first row, and shows the last one whole', () => {
    for (let sel = 0; sel < 100; sel++) {
      const { off } = virtualWindow(100, 450, sel, 44);
      expect(Math.abs(off % 44)).toBe(0);
      expect(sel * 44 + off).toBeGreaterThanOrEqual(0);
      expect((sel + 1) * 44 + off).toBeLessThanOrEqual(450);
    }
  });

  it('does not scroll when everything fits', () => {
    const w = virtualWindow(3, 440, 1, 44);
    expect(w.off).toBe(0);
    expect(w.first).toBe(0);
    expect(w.last).toBe(3);
  });
});

describe('songs with the same name', () => {
  const copy = (pack: string, level: number, sourceId = 's') =>
    entryFromCatalog(sourceId, {
      dir: `${pack}/Twin`,
      title: 'Twin',
      artist: 'Band',
      pack,
      bpm: '140',
      levels: [null, null, null, level, null],
    });
  const score = (meter: number, percent: number): ChartScore => ({
    percent,
    grade: 'A',
    maxCombo: 0,
    counts: {},
    failed: false,
    plays: 1,
    updated: 0,
    title: 'Twin',
    artist: 'Band',
    difficulty: Difficulty.Hard,
    meter,
    history: [],
  });

  it('get separate identities', () => {
    const vms = toSongVMs([copy('Old', 8), copy('New', 11)], new Map(), {});
    expect(vms.map((s) => s.twin)).toEqual([true, true]);
    expect(new Set(vms.map((s) => s.uid)).size).toBe(2);
    expect(new Set(vms.map((s) => s.copyKey)).size).toBe(2);
  });

  it('show their own best, told apart by level', () => {
    const scores = { a: score(8, 0.99), b: score(11, 0.7) };
    const vms = toSongVMs(
      [copy('Old', 8), copy('New', 11)],
      buildBestsBySong(scores),
      {},
      buildBestsByMeter(scores),
    );
    expect(vms.map((s) => s.bests[3]?.percent)).toEqual([0.99, 0.7]);
  });

  it('list one folder once when two sources overlap', () => {
    const same = [copy('Old', 8, 'songs'), copy('Old', 8, 'pack')];
    expect(toSongVMs(same, new Map(), {})).toHaveLength(1);
  });
});

describe('favorites', () => {
  const vms = (entries: LibraryEntry[]) => toSongVMs(entries, new Map(), {});
  const none = favoritesOf([]);
  /** A simfile already read from `folder`; `meter` 11 has different steps. */
  const read = async (folder: string, meter: number): Promise<LibraryEntry> => {
    const text = ssc('Twin', '0=140', meter);
    const steps = meter === 11 ? text.replace('1000', '1001') : text;
    return (await loadLibraryFromFiles([fileAt(`${folder}/Twin/x.ssc`, steps)])).entries[0];
  };
  /** The same song as a catalog row whose simfile hasn't been read. */
  const unread = (pack: string, hash?: string) =>
    entryFromCatalog('s', {
      dir: `${pack}/Twin`,
      title: 'Twin',
      artist: 'Artist Twin',
      pack,
      hash,
    });
  const stars = (rows: SongVM[], favs: Favorites) => rows.map((s) => isFavorite(s, favs));

  it('mark one of two songs with the same name', async () => {
    const rows = vms([await read('Old', 8), await read('New', 11)]);
    const favs = toggledFavorites(rows, rows[0], none);
    expect(stars(rows, favs)).toEqual([true, false]);
    expect(toggledFavorites(rows, rows[0], favs).size).toBe(0);
  });

  it('stay on one song when another with its name is added later', async () => {
    const old = await read('Old', 8);
    const favs = toggledFavorites(vms([old]), vms([old])[0], none);
    expect(stars(vms([old, await read('New', 11), unread('Third')]), favs)).toEqual([
      true,
      false,
      false,
    ]);
  });

  it('follow the charts to another folder', async () => {
    const [before] = vms([await read('Old', 8)]);
    const favs = toggledFavorites([before], before, none);
    const moved = await read('Renamed', 8);
    expect(stars(vms([moved, unread('Cached', songHash(moved)!)]), favs)).toEqual([true, true]);
  });

  it('go by folder until the simfile is read, then by charts', async () => {
    const rows = vms([unread('Old'), unread('New')]);
    const favs = toggledFavorites(rows, rows[0], none);
    expect(stars(rows, favs)).toEqual([true, false]);
    expect(pinnedFavorites(rows, favs)).toBe(favs);
    const opened = vms([await read('Old', 8), unread('New')]);
    const pinned = pinnedFavorites(opened, favs);
    expect(pinned.get(opened[0].key)![0].hash).toBe(songHash(opened[0].entry));
    expect(stars(opened, pinned)).toEqual([true, false]);
    expect(pinnedFavorites(opened, pinned)).toBe(pinned);
  });

  it('saved by name alone settle on the only song with that name', async () => {
    const old = await read('Old', 8);
    const [only] = vms([old]);
    const pinned = pinnedFavorites([only], favoritesOf([{ name: only.key }]));
    expect(stars(vms([old, await read('New', 11)]), pinned)).toEqual([true, false]);
  });

  it('saved by name alone cover every copy until removed from one', () => {
    const rows = vms([unread('Old'), unread('New')]);
    const byName = favoritesOf([{ name: rows[0].key }]);
    expect(pinnedFavorites(rows, byName)).toBe(byName);
    expect(stars(rows, byName)).toEqual([true, true]);
    expect(stars(rows, toggledFavorites(rows, rows[0], byName))).toEqual([false, true]);
  });
});

describe('sections', () => {
  const rows = ['Alpha', 'Apple', 'Beta', 'Gamma', 'Glow'].map((title) => vm({ title }));
  const jump = (from: number, dir: 1 | -1) => jumpSection(rows, from, dir, 'title', 2);

  it('jump forward to the next letter and wrap', () => {
    expect([jump(0, 1), jump(2, 1), jump(4, 1)]).toEqual([2, 3, 0]);
  });

  it('jump back to the start of this letter first, then the previous one', () => {
    expect([jump(4, -1), jump(3, -1), jump(2, -1), jump(0, -1)]).toEqual([3, 2, 0, 3]);
  });

  it('follow the active sort', () => {
    const s = vm({ title: '3y3s', pack: 'Mix', bpmSort: 174 });
    expect(sectionOf(s, 'title', 2)).toBe('#');
    expect(sectionOf(s, 'bpm', 2)).toBe('170');
    expect(sectionOf(s, 'level', 2)).toBe('5');
    expect(sectionOf(s, 'pack', 2)).toBe('Mix');
  });
});
