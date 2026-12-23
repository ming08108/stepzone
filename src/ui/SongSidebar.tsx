/**
 * The sidebar: everything that isn't a song, in one ▲▼ column. Options sit
 * above the collections, so a pad player reaches sort, favourites, multiplayer
 * and settings the same way they reach a pack.
 */
import { useEffect, useRef, type ReactNode } from 'react';
import { PLATE, ValueRow } from './kit';
import { artGradient, collectionLabel, type CollectionRow } from './songSelectUi';

export interface OptionRow {
  id: string;
  label: ReactNode;
  value?: ReactNode;
  changed?: boolean;
  disabled?: boolean;
  /** ◀▶. */
  adjust?: (dir: 1 | -1) => void;
  /** START; rows without it leave START to `adjust`. */
  activate?: () => void;
  /** What START does, for the legend. */
  verb?: string;
}

export function SongSidebar({
  options,
  collections,
  cursor,
  focused,
  active,
  packArt,
  onOption,
  onCollection,
}: {
  options: readonly OptionRow[];
  collections: readonly CollectionRow[];
  /** Row id the pad cursor is on. */
  cursor: string;
  focused: boolean;
  /** Id of the collection the list is showing. */
  active: string;
  packArt: (pack: string) => string | null | undefined;
  onOption: (row: OptionRow) => void;
  onCollection: (row: CollectionRow) => void;
}) {
  const cursorRef = useRef<HTMLDivElement & HTMLButtonElement>(null);
  useEffect(() => {
    cursorRef.current?.scrollIntoView({ block: 'nearest' });
  }, [cursor, focused]);

  return (
    <div className="flex w-[330px] flex-none flex-col overflow-y-auto bg-panel py-3 [scrollbar-width:none]">
      {options.map((row) => (
        <ValueRow
          key={row.id}
          rowRef={row.id === cursor ? cursorRef : undefined}
          label={row.label}
          value={row.value}
          changed={row.changed}
          disabled={row.disabled}
          on={focused && row.id === cursor}
          onAdjust={row.adjust}
          onActivate={() => onOption(row)}
        />
      ))}
      <div className="mt-3 flex flex-col border-t-2 border-line pt-3">
        {collections.map((row) => {
          const on = focused && row.id === cursor;
          const { collection } = row;
          const art = collection.kind === 'pack' ? packArt(collection.pack) : undefined;
          return (
            <button
              key={row.id}
              tabIndex={-1}
              ref={row.id === cursor ? cursorRef : undefined}
              onClick={() => onCollection(row)}
              className={`flex h-[46px] flex-none items-center gap-3 px-4 text-left text-[19px] ${
                on
                  ? `${PLATE} font-bold`
                  : row.id === active
                    ? 'bg-raised font-bold'
                    : 'hover:bg-raised'
              }`}
            >
              {collection.kind === 'pack' && (
                <span
                  className="h-[28px] w-[52px] flex-none bg-cover bg-center"
                  style={{
                    backgroundImage: art ? `url(${art})` : artGradient(collection.pack),
                  }}
                />
              )}
              <span className="min-w-0 flex-1 truncate">{collectionLabel(collection)}</span>
              <span className={on ? '' : 'text-muted'}>{row.count.toLocaleString()}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
