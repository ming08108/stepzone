/**
 * Song select: options and collections on the left, the songs, and the chart
 * you're about to play on the right.
 *
 *   ▲▼      move (hold to run; hold longer to jump letter by letter)
 *   ◀▶      difficulty — or the value, on a sidebar option
 *   START   play — or do what the sidebar row says
 *   SELECT  swap between the songs and the sidebar
 *
 * Typing in the search box and adding folders want a keyboard or mouse;
 * everything else here is reachable from those six inputs.
 *
 * Filtering, sorting and windowing are pure functions in songSelectModel; the
 * library itself is libraryStore.
 */
import {
  type DragEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { loadFavorites, saveFavorites } from '../app/favorites';
import { loadScores } from '../app/scores';
import { loadStats } from '../app/stats';
import { prefetchSong, previewCached, previewSong, stopPreview } from '../audio/songPreview';
import { menuRole } from '../input/menuControls';
import { resolveBackground } from '../io/bgVideo';
import { readSongAudio } from '../io/songFiles';
import { shouldPromptForName } from '../net/identity';
import { isRoomCode } from '../net/versus';
import { buildChartSeed, type ChartSeed } from './devSeed';
import { bestChartsPerSlot, nearestSlot, stepSlot } from './difficultyUi';
import { Button, Screen } from './kit';
import { KeyLegend, type LegendActions } from './KeyLegend';
import {
  addDropped,
  addFiles,
  addFolderFromPicker,
  ensureLoaded,
  finishRestore,
  initLibrary,
  libraryState,
  packArtUrl,
  refreshSources,
  requestPackArt,
  subscribeLibrary,
} from './libraryStore';
import { NamePrompt } from './NamePrompt';
import { PartyBar } from './PartyBar';
import type { PlayRequest } from './playRequest';
import { announceBrowsing, roomBrowsing, roomState, subscribeRoom, suggestSong } from './roomStore';
import { SongFolders } from './SongFolders';
import { SongInspector } from './SongInspector';
import { ROW_H, SongRow, SongTableHeader } from './SongRow';
import {
  buildBestsByMeter,
  buildBestsBySong,
  filterSort,
  isFavorite,
  jumpSection,
  sectionOf,
  SORTS,
  pinnedFavorites,
  toggledFavorites,
  toSongVMs,
  virtualWindow,
  type SongVM,
  type Sort,
} from './songSelectModel';
import {
  applyCollection,
  collectionId,
  collectionLabel,
  collectionRows,
  type Collection,
  type CollectionRow,
} from './songSelectUi';
import { SongSidebar, type OptionRow } from './SongSidebar';
import { TABS, TopBar, type Tab } from './TopBar';
import { useGamepadKeys } from './useGamepadKeys';

/** Let the cursor rest this long before reading a song's folder. */
const SETTLE_MS = 140;
/** Held this long, the list starts jumping by section instead of by row. */
const SECTION_JUMP_AFTER_MS = 2200;
const SECTION_JUMP_GAP_MS = 170;

const SORT_LABELS: Record<Sort, string> = {
  title: 'Title',
  artist: 'Artist',
  pack: 'Pack',
  bpm: 'BPM',
  level: 'Level',
  best: 'Best score',
  plays: 'Most played',
};

// A ?join=CODE share link, consumed ONCE at module level: StrictMode's dev
// double-mount re-runs state initializers after the URL param is stripped, so
// the consumed value must outlive the component instance.
let consumedJoinCode: string | null | undefined;
function consumeJoinCode(): string | undefined {
  if (consumedJoinCode === undefined) {
    const code = new URLSearchParams(location.search).get('join');
    consumedJoinCode = code && isRoomCode(code) ? code : null;
    if (consumedJoinCode) history.replaceState(null, '', location.pathname);
  }
  return consumedJoinCode ?? undefined;
}

interface View {
  sort: Sort;
  search: string;
  minLv: number;
  /** Infinity = no cap; shown as the library's highest level. */
  maxLv: number;
  collection: Collection;
  /** The difficulty you want; songs without it arm the nearest one they have. */
  diff: number;
  /** The song under the cursor, by identity: sorting, filtering and library
   *  loads move the row, never the selection. `index` is where it was, for when
   *  the song leaves the list. */
  sel: { uid: string | null; index: number };
  /** Who owns the pad. */
  pane: 'list' | 'side' | 'top';
  /** Sidebar cursor (row id). */
  side: string;
  /** Top bar cursor. */
  tab: Tab;
}

const TOP = { uid: null, index: 0 };
const NO_FILTERS = { sort: 'title', search: '', minLv: 1, maxLv: Infinity } as const;

// Kept across remounts, so coming back from a song lands exactly where you left.
let savedView: View = {
  ...NO_FILTERS,
  collection: { kind: 'all' },
  diff: 2,
  sel: TOP,
  pane: 'list',
  side: 'all',
  tab: 'settings',
};
/** Where you were in each collection, so browsing packs doesn't lose your place. */
const savedSel = new Map<string, View['sel']>();

export function SongSelect({
  open,
  onPlay,
  onOptions,
}: {
  /** Arrive with this tab's panel open (picked from another screen). */
  open?: Tab;
  onPlay: (r: PlayRequest) => void;
  onOptions: () => void;
}) {
  const library = useSyncExternalStore(subscribeLibrary, libraryState);
  const { entries, sources, loading, restored } = library;
  const vsRoom = useSyncExternalStore(subscribeRoom, roomState);
  const room = vsRoom.k === 'in-room' ? vsRoom.room : null;
  const isGuest = room !== null && !room.isHost;
  const isHost = room !== null && room.isHost;

  const [view, setView] = useState(savedView);
  savedView = view;
  const { sort, search, minLv, maxLv, collection, diff, pane } = view;
  const update = useCallback((patch: Partial<View>) => setView((v) => ({ ...v, ...patch })), []);

  const [favs, setFavs] = useState(loadFavorites);
  const [dragging, setDragging] = useState(false);
  const [folderError, setFolderError] = useState('');
  const [foldersOpen, setFoldersOpen] = useState(open === 'folders');
  const [suggested, setSuggested] = useState<string | null>(null);
  /** The section just jumped to, shown large for a moment. */
  const [jumpedTo, setJumpedTo] = useState<string | null>(null);
  const [joinCode] = useState(consumeJoinCode);
  // Summoned: idle, the bar shows Host / Join; otherwise START and SELECT act
  // on the room instead of the songs.
  const [partyOpen, setPartyOpen] = useState(
    () => open === 'party' || (joinCode !== undefined && roomState().k === 'idle'),
  );
  const [namePromptOpen, setNamePromptOpen] = useState(
    () => shouldPromptForName() && joinCode === undefined,
  );

  const searchRef = useRef<HTMLInputElement>(null);
  const folderRef = useRef<HTMLInputElement>(null);

  useGamepadKeys();
  useEffect(() => {
    initLibrary();
    void refreshSources();
    if (folderRef.current) folderRef.current.webkitdirectory = true;
    return stopPreview;
  }, []);

  // The bar closes itself once a room comes up — leaving it later must land you
  // back on the songs, not in the Host / Join entry with the pad captured.
  const roomKind = useRef(vsRoom.k);
  useEffect(() => {
    if (roomKind.current === 'idle' && vsRoom.k !== 'idle') setPartyOpen(false);
    roomKind.current = vsRoom.k;
  }, [vsRoom.k]);

  /* ── the list ─────────────────────────────────────────────────────────── */

  const [records] = useState(() => {
    const scores = loadScores();
    return {
      scores,
      plays: loadStats().songPlays,
      bySong: buildBestsBySong(scores),
      byMeter: buildBestsByMeter(scores),
    };
  });
  const songs = useMemo(
    () => toSongVMs(entries, records.bySong, records.plays, records.byMeter),
    [entries, records],
  );
  // Wait for every folder: until then a favorite saved by name alone could be
  // tied to the wrong one of two songs.
  const settled =
    restored && !loading && !sources.some((s) => s.enabled && s.permission !== 'granted');
  useEffect(() => {
    const next = settled ? pinnedFavorites(songs, favs) : favs;
    if (next === favs) return;
    saveFavorites(next);
    setFavs(next);
  }, [settled, songs, favs]);
  const topLevel = useMemo(
    () => songs.reduce((m, s) => Math.max(m, ...s.levels.map((l) => l ?? 0)), 20),
    [songs],
  );
  const levelCap = Math.min(maxLv, topLevel);

  // Only these sorts read the difficulty; don't re-sort thousands of songs on
  // ◀▶ for the ones that don't.
  const sortDiff = sort === 'level' || sort === 'best' ? diff : 0;
  const filtered = useMemo(
    () => filterSort(songs, { search, minLv, maxLv: levelCap, sort, diff: sortDiff }),
    [songs, search, minLv, levelCap, sort, sortDiff],
  );
  const collections = useMemo(
    () => collectionRows(filtered, { favs, diff }),
    [filtered, favs, diff],
  );
  const shown = useMemo(
    () => applyCollection(filtered, collection, { favs, diff }),
    [filtered, collection, favs, diff],
  );

  // A pack that filtering emptied falls back to all songs rather than showing
  // an unexplained blank list.
  useEffect(() => {
    if (shown.length === 0 && filtered.length > 0 && collection.kind === 'pack') {
      update({ collection: { kind: 'all' }, sel: TOP, side: 'all' });
    }
  }, [shown.length, filtered.length, collection, update]);

  const found = view.sel.uid ? shown.findIndex((s) => s.uid === view.sel.uid) : -1;
  const sel = found >= 0 ? found : Math.max(0, Math.min(view.sel.index, shown.length - 1));
  const song: SongVM | null = shown[sel] ?? null;
  const slot = song ? nearestSlot(song.levels, diff) : diff;

  const select = (index: number, patch?: Partial<View>) =>
    update({ sel: { uid: shown[index]?.uid ?? null, index }, ...patch });

  /* ── previews, prefetch, pack art ─────────────────────────────────────── */

  useEffect(() => {
    if (!song) {
      stopPreview();
      return;
    }
    let alive = true;
    const settle = setTimeout(() => {
      void ensureLoaded(song.entry).then((e) => {
        if (alive) previewSong(e, previewCached(e) ? 0 : 300);
      });
    }, SETTLE_MS);
    return () => {
      alive = false;
      clearTimeout(settle);
    };
  }, [song?.entry]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    let alive = true;
    const t = setTimeout(() => {
      void (async () => {
        for (const offset of [1, -1, 2, -2]) {
          const next = shown[sel + offset];
          if (!alive) return;
          if (!next) continue;
          const e = await ensureLoaded(next.entry);
          if (alive) prefetchSong(e);
        }
      })();
    }, 350);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [sel, shown]);

  // Pack banners, one folder at a time; the store remembers what it has found.
  useEffect(() => {
    let alive = true;
    void (async () => {
      const seen = new Set<string>();
      for (const { pack, entry } of filtered) {
        const { sourceId, lazyDir } = entry;
        if (!pack || seen.has(pack) || packArtUrl(pack) !== undefined) continue;
        if (!sourceId || !lazyDir?.includes('/')) continue;
        seen.add(pack);
        await requestPackArt(pack, sourceId, lazyDir.slice(0, lazyDir.lastIndexOf('/')));
        if (!alive) return;
      }
    })();
    return () => {
      alive = false;
    };
  }, [filtered]);

  useEffect(() => {
    if (isHost && room?.phase === 'lobby' && song) announceBrowsing(song.title, song.artist);
  }, [isHost, room?.phase, song]);

  // Lets the browser tests seed a leaderboard for the armed chart.
  useEffect(() => {
    if (!import.meta.env.DEV) return;
    const w = window as unknown as { __seedChartData?: () => Promise<ChartSeed | null> };
    w.__seedChartData = async () => {
      if (!song) return null;
      const loaded = await ensureLoaded(song.entry);
      const chart = bestChartsPerSlot(loaded.song)[slot];
      return chart ? buildChartSeed(loaded.song, chart) : null;
    };
    return () => {
      delete w.__seedChartData;
    };
  }, [song, slot]);

  /* ── actions ──────────────────────────────────────────────────────────── */

  const starting = useRef(false);
  const start = async (vm: SongVM | null) => {
    if (!vm || starting.current) return;
    if (isGuest) {
      suggestSong(vm.title, vm.artist);
      setSuggested(vm.title);
      return;
    }
    starting.current = true;
    try {
      const entry = await ensureLoaded(vm.entry);
      const charts = bestChartsPerSlot(entry.song);
      const chart = charts[nearestSlot(charts, diff)];
      if (!chart) return;
      const [encodedAudio, backgroundFile] = await Promise.all([
        readSongAudio(entry),
        resolveBackground(entry),
      ]);
      onPlay({ song: entry.song, chart, encodedAudio, backgroundFile, entry });
    } finally {
      starting.current = false;
    }
  };

  useEffect(() => {
    if (!suggested) return;
    const t = setTimeout(() => setSuggested(null), 2200);
    return () => clearTimeout(t);
  }, [suggested]);
  useEffect(() => {
    if (!jumpedTo) return;
    const t = setTimeout(() => setJumpedTo(null), 650);
    return () => clearTimeout(t);
  }, [jumpedTo, sel]);

  const toggleFavorite = () => {
    if (!song) return;
    const next = toggledFavorites(songs, song, favs);
    saveFavorites(next);
    setFavs(next);
  };

  const jump = (dir: 1 | -1, patch?: Partial<View>) => {
    if (shown.length === 0) return;
    const to = jumpSection(shown, sel, dir, sort, slot);
    setJumpedTo(sectionOf(shown[to], sort, slot));
    select(to, patch);
  };

  const showCollection = (row: CollectionRow, patch?: Partial<View>) => {
    if (row.id !== collectionId(collection)) {
      savedSel.set(collectionId(collection), { uid: song?.uid ?? null, index: sel });
    }
    update({
      collection: row.collection,
      sel: row.id === collectionId(collection) ? view.sel : (savedSel.get(row.id) ?? TOP),
      side: row.id,
      ...patch,
    });
  };

  const openFolders = (error = '') => {
    setFolderError(error);
    setFoldersOpen(true);
  };

  const fav = song !== null && isFavorite(song, favs);
  const options: OptionRow[] = [
    {
      id: 'sort',
      label: 'Sort by',
      value: SORT_LABELS[sort],
      adjust: (dir) =>
        update({ sort: SORTS[(SORTS.indexOf(sort) + dir + SORTS.length) % SORTS.length] }),
    },
    {
      id: 'minlv',
      label: 'Lowest level',
      value: minLv,
      changed: minLv > 1,
      adjust: (dir) => update({ minLv: Math.max(1, Math.min(levelCap, minLv + dir)) }),
      activate: () => update({ minLv: 1 }),
      verb: 'Remove limit',
    },
    {
      id: 'maxlv',
      label: 'Highest level',
      value: levelCap,
      changed: levelCap < topLevel,
      adjust: (dir) => {
        const next = Math.max(minLv, Math.min(topLevel, levelCap + dir));
        update({ maxLv: next >= topLevel ? Infinity : next });
      },
      activate: () => update({ maxLv: Infinity }),
      verb: 'Remove limit',
    },
    {
      id: 'jump',
      label: sort === 'title' || sort === 'artist' ? 'Jump to letter' : 'Jump to',
      value: song ? sectionOf(song, sort, slot) : '–',
      adjust: jump,
      activate: () => update({ pane: 'list' }),
      verb: 'Go to songs',
    },
    {
      id: 'random',
      label: 'Random song',
      activate: () => {
        const step = 1 + Math.floor(Math.random() * (shown.length - 1));
        if (shown.length > 1) select((sel + step) % shown.length, { pane: 'list' });
      },
      verb: 'Pick one',
    },
    {
      id: 'favorite',
      label: fav ? 'Remove favorite' : 'Favorite this song',
      disabled: !song,
      activate: toggleFavorite,
      verb: 'Toggle favorite',
    },
  ];

  const openTab = (tab: Tab) => {
    update({ pane: 'list', tab });
    if (tab === 'party') setPartyOpen(true);
    else if (tab === 'folders') openFolders();
    else if (tab === 'settings') onOptions();
  };

  const runOption = (row: OptionRow) => (row.activate ?? (() => row.adjust?.(1)))();

  /* ── keyboard / pad ───────────────────────────────────────────────────── */

  const sideIds = [...options, ...collections].map((r) => r.id);
  const sideRow = options.find((o) => o.id === view.side);

  const moveSide = (dir: 1 | -1, repeat: boolean) => {
    const n = sideIds.length;
    const i = sideIds.indexOf(view.side) + dir;
    // The menu bar sits between the last row and the first.
    if (i < 0 || i >= n) {
      if (!repeat) update({ pane: 'top', tab: 'settings' });
      return;
    }
    const target = collections.find((c) => c.id === sideIds[i]);
    if (target) showCollection(target);
    else update({ side: sideIds[i] });
  };

  const held = useRef({ since: 0, jumpedAt: 0 });
  const moveList = (dir: 1 | -1, repeat: boolean) => {
    const n = shown.length;
    if (n === 0) return;
    const now = performance.now();
    if (!repeat) held.current = { since: now, jumpedAt: 0 };
    if (repeat && now - held.current.since > SECTION_JUMP_AFTER_MS) {
      if (now - held.current.jumpedAt < SECTION_JUMP_GAP_MS) return;
      held.current.jumpedAt = now;
      // Stop at the ends rather than lapping the library.
      const to = jumpSection(shown, sel, dir, sort, slot);
      if (dir > 0 ? to > sel : to < sel) jump(dir);
      return;
    }
    const next = sel + dir;
    if (next >= 0 && next < n) select(next);
    else if (!repeat) select((next + n) % n);
  };

  const onKey = (e: KeyboardEvent) => {
    if (e.defaultPrevented || partyOpen || vsRoom.k === 'busy' || namePromptOpen || foldersOpen) {
      return;
    }
    if ((e.target as HTMLElement | null)?.tagName === 'INPUT') {
      // Search owns typing, including letters bound to pad roles.
      if (e.key === 'Escape' || e.key === 'Enter' || e.key === 'ArrowDown') {
        e.preventDefault();
        searchRef.current?.blur();
        update({ pane: 'list' });
      }
      return;
    }
    const listOwns = pane === 'list';
    const role = menuRole(e);
    if (pane === 'top' && role) {
      e.preventDefault();
      const i = TABS.findIndex(([id]) => id === view.tab);
      if (role === 'left' || role === 'right') {
        const next = TABS[i + (role === 'right' ? 1 : -1)];
        if (next) update({ tab: next[0] });
      } else if (e.repeat) return;
      else if (role === 'confirm') openTab(view.tab);
      else if (role === 'down') update({ pane: 'side', side: options[0].id });
      else if (role === 'back') update({ pane: 'list' });
      return;
    }
    switch (role) {
      case 'up':
      case 'down':
        (listOwns ? moveList : moveSide)(role === 'down' ? 1 : -1, e.repeat);
        break;
      case 'left':
      case 'right': {
        const dir = role === 'right' ? 1 : -1;
        if (listOwns) {
          if (song) update({ diff: stepSlot(song.levels, slot, dir) });
        } else if (sideRow) sideRow.adjust?.(dir);
        else if (!e.repeat) update(dir > 0 ? { pane: 'list' } : { side: options[0].id });
        break;
      }
      case 'confirm':
        if (e.repeat) break;
        if (listOwns) void start(song);
        else if (sideRow) runOption(sideRow);
        else update({ pane: 'list' });
        break;
      case 'back':
        if (e.repeat) break;
        // Open on the collection you're in; the filters and the top bar are above.
        update(listOwns ? { pane: 'side', side: collectionId(collection) } : { pane: 'list' });
        break;
      default:
        if (e.ctrlKey || e.metaKey || e.altKey) return;
        if (e.key === 'PageDown') jump(1);
        else if (e.key === 'PageUp') jump(-1);
        else if (e.key === 'Home') select(0);
        else if (e.key === 'End') select(Math.max(0, shown.length - 1));
        else if (e.key.toLowerCase() === 's' && !e.repeat) toggleFavorite();
        else return;
    }
    e.preventDefault();
  };
  const onKeyRef = useRef(onKey);
  onKeyRef.current = onKey;
  useEffect(() => {
    const listener = (e: KeyboardEvent) => onKeyRef.current(e);
    window.addEventListener('keydown', listener);
    return () => window.removeEventListener('keydown', listener);
  }, []);

  // Remembered folders need one real key press or click to regain permission;
  // any key will do, but events bridged from a pad don't count to the browser.
  const locked = sources.filter((s) => s.enabled && s.permission === 'prompt').map((s) => s.name);
  const restoring = useRef(false);
  const restore = () => {
    if (restoring.current) return;
    restoring.current = true;
    void finishRestore().finally(() => (restoring.current = false));
  };
  useEffect(() => {
    if (locked.length === 0) return;
    const listener = (e: KeyboardEvent) => {
      if (e.isTrusted && e.key !== 'Escape') restore();
    };
    window.addEventListener('keydown', listener, true);
    return () => window.removeEventListener('keydown', listener, true);
  }, [locked.length]);

  /* ── view ─────────────────────────────────────────────────────────────── */

  const listRef = useRef<HTMLDivElement>(null);
  const [viewH, setViewH] = useState(700);
  useEffect(() => {
    const el = listRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setViewH(el.clientHeight));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const { off, first, last } = virtualWindow(shown.length, viewH, sel, ROW_H);

  // Rows get one stable handler each, so moving the cursor leaves them alone.
  const rowActions = useRef({ select, start });
  rowActions.current = { select, start };
  const indexOf = useRef(shown);
  indexOf.current = shown;
  const pickRow = useCallback(
    (vm: SongVM) => rowActions.current.select(indexOf.current.indexOf(vm), { pane: 'list' }),
    [],
  );
  const playRow = useCallback((vm: SongVM) => void rowActions.current.start(vm), []);

  const wheel = useRef(0);
  const filtersActive = search !== '' || minLv > 1 || levelCap < topLevel;

  const legend: LegendActions =
    pane === 'top'
      ? {
          updown: 'Down to the sidebar',
          leftright: 'Move',
          start: `Open ${TABS.find(([id]) => id === view.tab)?.[1].toLowerCase()}`,
          select: 'Back to songs',
        }
      : pane === 'side'
        ? {
            updown: 'Move, menu bar at the top',
            leftright: sideRow ? sideRow.adjust && 'Change' : 'Filters or songs',
            start: sideRow ? (sideRow.verb ?? 'Change') : 'Show songs',
            select: 'Back to songs',
          }
        : {
            updown: 'Song',
            leftright: 'Difficulty',
            start: isGuest ? 'Suggest to host' : 'Play',
            select: 'Packs, sort, settings',
          };

  let note: string | undefined;
  if (isGuest) {
    const browsing = roomBrowsing()?.title;
    if (suggested) note = `Suggested “${suggested}”`;
    else if (room.phase === 'playing') note = 'A song is in progress. You join the next one.';
    else if (room.song) note = 'The host picked a song. Get ready!';
    else note = browsing ? `The host is looking at ${browsing}` : 'The host picks the song';
  }

  return (
    <Screen
      slot={slot}
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(e: DragEvent) => {
        e.preventDefault();
        setDragging(false);
        addDropped(e.dataTransfer).catch((err: unknown) =>
          openFolders(err instanceof Error ? err.message : 'The browser could not read that drop.'),
        );
      }}
    >
      <TopBar
        at="songs"
        cursor={pane === 'top' ? view.tab : null}
        badge={room ? { party: 'in a room' } : undefined}
        onPick={openTab}
      >
        <input
          ref={searchRef}
          type="search"
          value={search}
          onChange={(e) => update({ search: e.target.value, sel: TOP })}
          placeholder={`Search ${songs.length.toLocaleString()} songs, artists and packs`}
          className="h-[32px] w-[308px] rounded-[4px] border border-line bg-base px-3 outline-none placeholder:text-faint focus:border-faint"
        />
      </TopBar>

      {locked.length > 0 && (
        <button onClick={restore} className="h-[36px] flex-none bg-warn font-bold text-void">
          Reload {locked.join(', ')}: click here or press any key, then allow access
        </button>
      )}

      <input
        ref={folderRef}
        type="file"
        multiple
        className="hidden"
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          e.target.value = '';
          setFoldersOpen(false);
          void addFiles(files);
        }}
      />

      <div className="flex min-h-0 flex-1">
        <SongSidebar
          options={options}
          collections={collections}
          cursor={view.side}
          focused={pane === 'side'}
          active={collectionId(collection)}
          packArt={packArtUrl}
          onOption={(row) => {
            update({ side: row.id });
            runOption(row);
          }}
          onCollection={(row) => showCollection(row, { pane: 'side' })}
        />

        <div className="@container flex min-w-0 flex-1 flex-col">
          <div className="flex h-[40px] flex-none items-center gap-3 px-4">
            <span className="truncate text-[15px] font-bold">{collectionLabel(collection)}</span>
            <span className="whitespace-nowrap text-muted">
              {shown.length.toLocaleString()} {shown.length === 1 ? 'song' : 'songs'}
            </span>
            <span className="flex-1" />
            {(minLv > 1 || levelCap < topLevel) && (
              <span className="whitespace-nowrap text-warn">
                Levels {minLv} to {levelCap}
              </span>
            )}
            {filtersActive && (
              <Button className="h-[26px]!" onClick={() => update(NO_FILTERS)}>
                Clear filters
              </Button>
            )}
          </div>
          <SongTableHeader
            sort={sort}
            slot={sort === 'level' ? diff : slot}
            onSort={(next) => update({ sort: next })}
            onLevel={(i) => update({ diff: i, sort: 'level' })}
          />
          <div
            ref={listRef}
            className="relative min-h-0 flex-1 overflow-hidden"
            onWheel={(e) => {
              wheel.current += e.deltaY;
              if (Math.abs(wheel.current) < 30) return;
              const next = sel + Math.sign(wheel.current);
              wheel.current = 0;
              if (next >= 0 && next < shown.length) select(next);
            }}
          >
            <div className="absolute inset-x-0 top-0" style={{ transform: `translateY(${off}px)` }}>
              {shown.slice(first, last).map((s, k) => (
                <SongRow
                  key={s.uid}
                  vm={s}
                  top={(first + k) * ROW_H}
                  slot={nearestSlot(s.levels, diff)}
                  cursor={first + k !== sel ? null : pane === 'list' ? 'on' : 'held'}
                  fav={isFavorite(s, favs)}
                  onPick={pickRow}
                  onPlay={playRow}
                />
              ))}
            </div>

            {shown.length === 0 && !loading && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 text-[15px] text-muted">
                {filtersActive ? (
                  <>
                    No songs match your search and level range.
                    <Button onClick={() => update(NO_FILTERS)}>Clear filters</Button>
                  </>
                ) : collection.kind === 'favorites' ? (
                  'No favorites yet. Press SELECT on a song and choose “Favorite this song”.'
                ) : (
                  `Nothing in ${collectionLabel(collection)}.`
                )}
              </div>
            )}
            {jumpedTo && (
              <div className="pointer-events-none font-bold absolute top-1/2 left-1/2 max-w-[80%] -translate-1/2 truncate bg-void/90 rounded-[6px] px-8 py-4 text-[56px] leading-none">
                {jumpedTo}
              </div>
            )}
            {(dragging || loading) && (
              <div className="pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-center gap-4 bg-base/90">
                <span className="text-[17px] font-bold">
                  {loading ? loading.msg : 'Drop a song folder or pack'}
                </span>
                {loading?.frac != null && (
                  <div className="h-[4px] w-[320px] bg-raised">
                    <div className="h-full bg-ink" style={{ width: `${loading.frac * 100}%` }} />
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        <SongInspector
          vm={song}
          slot={slot}
          scores={records.scores}
          startLabel={isGuest ? 'Suggest to host' : undefined}
          fav={fav}
          onFavorite={toggleFavorite}
          onPickSlot={(i) => update({ diff: i })}
          onStart={() => void start(song)}
        />
      </div>

      <PartyBar
        open={partyOpen}
        onClose={() => setPartyOpen(false)}
        joinCode={joinCode}
        status={
          isHost && room.phase === 'lobby'
            ? "You're the host: pick a song and everyone follows."
            : undefined
        }
      />
      {!partyOpen && (
        <KeyLegend
          actions={legend}
          note={note}
          extras={note ? undefined : [{ key: 'S', act: 'Favorite' }]}
        />
      )}

      {foldersOpen && (
        <SongFolders
          library={library}
          error={folderError}
          onAdd={() =>
            void addFolderFromPicker().then((picked) => !picked && folderRef.current?.click())
          }
          onImport={() => folderRef.current?.click()}
          onClose={() => setFoldersOpen(false)}
        />
      )}
      {namePromptOpen && <NamePrompt onDone={() => setNamePromptOpen(false)} />}
    </Screen>
  );
}
