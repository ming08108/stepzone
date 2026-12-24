/** Favorited songs, persisted to localStorage (todo #11). */

import { isRecord, loadJson, saveJson } from './storage';

const STORAGE_KEY = 'notefield.favorites.v2';
/** v1 held plain strings: a song name, or name + pack + folder for a twin. */
const V1_KEY = 'notefield.favorites.v1';
const SEP = '␟';

/** A stable-ish key for a song (title + artist). */
export function songKey(title: string, artist: string): string {
  return `${title}${SEP}${artist}`;
}

/**
 * One favorited song. `hash` (of its charts) is what identifies it: another
 * song that merely shares the name is a different favorite. `copy` (name, pack
 * and folder) stands in while a row's simfile hasn't been read. Neither is set
 * on favorites from v1 that only recorded a name; those match every copy until
 * they can be pinned to one.
 */
export interface Favorite {
  /** songKey of the song. */
  name: string;
  copy?: string;
  hash?: string;
}

/** By song name, so checking a row costs one lookup. */
export type Favorites = ReadonlyMap<string, readonly Favorite[]>;

export function favoritesOf(list: Iterable<Favorite>): Favorites {
  const m = new Map<string, Favorite[]>();
  for (const f of list) {
    const same = m.get(f.name);
    if (same) same.push(f);
    else m.set(f.name, [f]);
  }
  return m;
}

function fromV1(key: string): Favorite {
  const parts = key.split(SEP);
  const name = parts.slice(0, 2).join(SEP);
  return parts.length > 2 ? { name, copy: key } : { name };
}

const optional = (v: unknown): string | undefined => (typeof v === 'string' ? v : undefined);

export function loadFavorites(): Favorites {
  const saved = loadJson<unknown>(STORAGE_KEY);
  if (Array.isArray(saved)) {
    return favoritesOf(
      saved.flatMap((f): Favorite[] =>
        isRecord(f) && typeof f.name === 'string'
          ? [{ name: f.name, copy: optional(f.copy), hash: optional(f.hash) }]
          : [],
      ),
    );
  }
  const v1 = loadJson<unknown>(V1_KEY);
  return favoritesOf(
    Array.isArray(v1) ? v1.filter((v): v is string => typeof v === 'string').map(fromV1) : [],
  );
}

export function saveFavorites(favs: Favorites): void {
  saveJson(STORAGE_KEY, [...favs.values()].flat());
}
