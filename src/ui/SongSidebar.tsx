/**
 * The sidebar: how the table is sorted and filtered, then what it shows — your
 * lists and your packs. One ▲▼ column for the pad.
 */
import { useEffect, useRef, type ReactNode } from 'react';
import { ValueRow } from './kit';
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

  const heading = (text: string) => (
    <div className="px-4 pt-4 pb-1 text-[12px] font-semibold text-muted">{text}</div>
  );
  const smart = collections.filter((c) => c.collection.kind !== 'pack');
  const packs = collections.filter((c) => c.collection.kind === 'pack');
  const list = (rows: readonly CollectionRow[]) =>
    rows.map((row) => {
      const on = focused && row.id === cursor;
      const showing = row.id === active;
      const { collection } = row;
      const art = collection.kind === 'pack' ? packArt(collection.pack) : undefined;
      return (
        <button
          key={row.id}
          tabIndex={-1}
          ref={row.id === cursor ? cursorRef : undefined}
          onClick={() => onCollection(row)}
          className={`flex h-[32px] w-full flex-none items-center gap-2 px-4 text-left ${
            on ? 'cursor-row' : showing ? 'bg-raised' : 'hover:bg-raised/60'
          } ${on || showing ? '' : 'text-muted'}`}
        >
          {collection.kind === 'pack' && (
            <span
              className="h-[18px] w-[34px] flex-none rounded-[2px] bg-cover bg-center"
              style={{ backgroundImage: art ? `url(${art})` : artGradient(collection.pack) }}
            />
          )}
          <span className="min-w-0 flex-1 truncate">{collectionLabel(collection)}</span>
          <span className="text-[13px] text-muted">{row.count.toLocaleString()}</span>
        </button>
      );
    });

  return (
    <div className="flex w-[232px] flex-none flex-col overflow-y-auto border-r border-line bg-panel pb-3 [scrollbar-width:none]">
      {heading('Sort and filter')}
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
      {heading('Lists')}
      {list(smart)}
      {packs.length > 0 && heading('Packs')}
      {list(packs)}
    </div>
  );
}
