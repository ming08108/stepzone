/**
 * Manage where songs come from. Works from the pad except for adding a folder:
 * browsers only open the folder picker for a real click or key press.
 */
import { useEffect, useState, type ReactNode } from 'react';
import { subscribeBgConvert, type BgConvertStatus } from '../io/bgVideo';
import { supportsFolderPicker } from '../io/localFolder';
import { clearVideoCache, videoCacheStats } from '../io/videoCache';
import { Button } from './kit';
import { forgetSource, rescanSource, toggleSource, type LibraryState } from './libraryStore';
import { useMenuNav } from './useMenuNav';

/** Dims the screen and owns the pad (useMenuNav stays inside a dialog). */
export function Dialog({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="absolute inset-0 z-40 flex items-center justify-center bg-void/80">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={label}
        className="flex max-h-[88%] w-[574px] flex-col gap-4 overflow-y-auto bg-panel p-5"
      >
        <div className="font-bold text-[20px] leading-none">{label}</div>
        {children}
      </div>
    </div>
  );
}

export function SongFolders({
  library,
  error,
  onAdd,
  onImport,
  onClose,
}: {
  library: LibraryState;
  error: string;
  /** Pick a folder to remember. */
  onAdd: () => void;
  /** Pick a folder for this visit only. */
  onImport: () => void;
  onClose: () => void;
}) {
  useMenuNav(onClose);
  const [forgetting, setForgetting] = useState('');
  const [cache, setCache] = useState<{ bytes: number; count: number } | null>(null);
  const [convert, setConvert] = useState<BgConvertStatus | null>(null);
  useEffect(() => subscribeBgConvert(setConvert), []);
  const refreshCache = () => void videoCacheStats().then(setCache);
  useEffect(refreshCache, [convert]);

  return (
    <Dialog label="Song folders">
      {error && (
        <div role="alert" className="text-[14px] text-warn">
          {error}
        </div>
      )}
      <div className="text-[14px] text-muted">
        {library.loading?.msg ??
          'Add your Songs folder or a single pack. You can also drop one anywhere on the song list.'}
      </div>
      {library.sources.map((s) => {
        const count = library.entries.filter((e) => e.sourceId === s.id).length;
        return (
          <div key={s.id} className="flex items-center gap-3 bg-raised/50 py-2 pr-2 pl-4">
            <div className={`min-w-0 flex-1 ${s.enabled ? '' : 'opacity-50'}`}>
              <div className="truncate text-[15px] font-bold">{s.name}</div>
              <div className="text-[13px] text-muted">
                {!s.enabled
                  ? 'Hidden'
                  : s.permission === 'prompt'
                    ? 'Needs permission again'
                    : `${count.toLocaleString()} songs`}
              </div>
            </div>
            <Button onClick={() => void toggleSource(s)}>{s.enabled ? 'Hide' : 'Show'}</Button>
            <Button disabled={!s.enabled} onClick={() => void rescanSource(s)}>
              Rescan
            </Button>
            <Button
              onBlur={() => setForgetting('')}
              onClick={() => (forgetting === s.id ? void forgetSource(s) : setForgetting(s.id))}
            >
              {forgetting === s.id ? 'Press again to forget' : 'Forget'}
            </Button>
          </div>
        );
      })}
      <div className="flex flex-wrap gap-3">
        <Button primary onClick={onAdd}>
          Add a folder
        </Button>
        {supportsFolderPicker() && <Button onClick={onImport}>Load for this visit only</Button>}
        {cache && cache.count > 0 && (
          <Button onClick={() => void clearVideoCache().then(refreshCache)}>
            Clear converted videos ({(cache.bytes / 1048576).toFixed(0)} MB)
          </Button>
        )}
        <span className="flex-1" />
        {/* With folders listed, a second START must not hide the first one. */}
        <Button data-nav-start={library.sources.length > 0 ? '' : undefined} onClick={onClose}>
          Done
        </Button>
      </div>
      <div className="text-[13px] text-muted">
        Adding a folder needs a mouse or keyboard; browsers don’t allow it from a pad.
      </div>
    </Dialog>
  );
}
