/**
 * The bar across the top of Songs and Settings: where you are, and everywhere
 * else you can go. Always visible, so nothing important lives behind a button
 * you have to know about.
 */
import type { ReactNode } from 'react';

export const TABS = [
  ['songs', 'Songs'],
  ['party', 'Multiplayer'],
  ['folders', 'Song folders'],
  ['settings', 'Settings'],
] as const;
export type Tab = (typeof TABS)[number][0];

const ICON: Record<Tab, ReactNode> = {
  songs: (
    <>
      <path d="M6 12.5V3l7.5-1.5V11" />
      <circle cx="4" cy="12.5" r="2" />
      <circle cx="11.5" cy="11" r="2" />
    </>
  ),
  party: (
    <>
      <circle cx="6" cy="5" r="2.5" />
      <path d="M1.5 13.5c0-2.8 1.8-4.5 4.5-4.5s4.5 1.7 4.5 4.5M10.5 2.7a2.5 2.5 0 0 1 0 4.6M12 9.4c1.6.6 2.5 2 2.5 4.1" />
    </>
  ),
  folders: <path d="M1.5 12.5v-9h4.5l1.5 2h7v7z" />,
  settings: (
    <path d="M1.5 4h7M12.5 4h2M1.5 8h2M7.5 8h7M1.5 12h6M11.5 12h3M8.5 4a2 2 0 1 0 4 0a2 2 0 1 0-4 0M3.5 8a2 2 0 1 0 4 0a2 2 0 1 0-4 0M7.5 12a2 2 0 1 0 4 0a2 2 0 1 0-4 0" />
  ),
};

export function TopBar({
  at,
  cursor = null,
  badge,
  onPick,
  children,
}: {
  at: Tab;
  /** The tab the pad is on, when the bar has the pad. */
  cursor?: Tab | null;
  /** A short state next to a tab, e.g. "in a room". */
  badge?: Partial<Record<Tab, string>>;
  onPick: (tab: Tab) => void;
  children?: ReactNode;
}) {
  return (
    <div
      data-nav-bar
      className="flex h-[48px] flex-none items-stretch border-b border-line bg-panel"
    >
      <div className="score flex w-[232px] items-center px-4 text-[21px] tracking-[-0.01em]">
        Stepzone
      </div>
      <nav className="flex">
        {TABS.map(([id, label]) => (
          <button
            key={id}
            tabIndex={-1}
            // A mouse click must not leave a focus ring behind once the pad takes over.
            onMouseDown={(e) => e.preventDefault()}
            aria-current={id === at ? 'page' : undefined}
            onClick={() => onPick(id)}
            className={`relative flex items-center gap-2 px-4 font-semibold ${
              id === cursor ? 'cursor-row' : id === at ? '' : 'text-muted hover:text-ink'
            }`}
          >
            <svg
              width="16"
              height="16"
              viewBox="0 0 16 16"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.4"
              aria-hidden
            >
              {ICON[id]}
            </svg>
            {label}
            {badge?.[id] && <span className="text-[13px] text-good">{badge[id]}</span>}
            {id === at && <span className="absolute inset-x-3 bottom-0 h-[2px] bg-accent" />}
          </button>
        ))}
      </nav>
      <span className="flex-1" />
      <div className="flex items-center gap-4 pr-4">{children}</div>
    </div>
  );
}
