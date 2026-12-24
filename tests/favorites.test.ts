import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { favoritesOf, loadFavorites, saveFavorites } from '../src/app/favorites';

describe('favorites storage', () => {
  let store: Map<string, string>;
  beforeEach(() => {
    store = new Map();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('round-trips', () => {
    const favs = favoritesOf([
      { name: 'A␟x', copy: 'A␟x␟P␟A', hash: 'h1' },
      { name: 'A␟x', copy: 'A␟x␟Q␟A', hash: 'h2' },
    ]);
    saveFavorites(favs);
    expect(loadFavorites()).toEqual(favs);
  });

  it('carries over favorites saved as plain strings, leaving the originals', () => {
    const v1 = JSON.stringify(['A␟x', 'B␟y␟Pack␟Folder', 7]);
    store.set('notefield.favorites.v1', v1);
    expect([...loadFavorites().values()].flat()).toEqual([
      { name: 'A␟x' },
      { name: 'B␟y', copy: 'B␟y␟Pack␟Folder' },
    ]);
    saveFavorites(loadFavorites());
    expect(store.get('notefield.favorites.v1')).toBe(v1);
    expect(loadFavorites().size).toBe(2);
  });
});
