/**
 * The bar across the top of song select: search, and a button for each thing
 * that isn't picking a song. Always visible, so nothing important hides behind
 * a key you have to know about.
 */
import { Button } from './kit';
import type { ReactNode } from 'react';

export const MENU = [
  ['party', 'Multiplayer'],
  ['folders', 'Song folders'],
  ['settings', 'Settings'],
] as const;
export type MenuItem = (typeof MENU)[number][0];

const ICON: Record<MenuItem, ReactNode> = {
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
  cursor = null,
  badge,
  onPick,
  children,
}: {
  /** The button the pad is on, when the bar has the pad. */
  cursor?: MenuItem | null;
  /** A short state next to a button, e.g. "In a room". */
  badge?: Partial<Record<MenuItem, string>>;
  onPick: (item: MenuItem) => void;
  children?: ReactNode;
}) {
  return (
    <div className="flex h-[48px] flex-none items-center gap-2 border-b border-line bg-panel px-4">
      <div className="score w-[min(216px,18%)] text-[21px] tracking-[-0.01em]">Stepzone</div>
      {children}
      <span className="flex-1" />
      {MENU.map(([id, label]) => (
        <Button
          key={id}
          tabIndex={-1}
          // A mouse click must not leave a focus ring behind once the pad takes over.
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => onPick(id)}
          className={id === cursor ? 'cursor-row' : ''}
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
        </Button>
      ))}
    </div>
  );
}
