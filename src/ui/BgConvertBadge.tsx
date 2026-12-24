/**
 * Small fixed badge (bottom-right, every screen) while a legacy background
 * video is being converted (io/bgVideo.ts) — the work runs in ffmpeg's worker
 * while the user is typically mid-song, so without this the only sign of life
 * was the video "appearing" a play later. Non-interactive by design.
 */
import { useEffect, useState } from 'react';
import { useUiZoom } from './kit';
import { subscribeBgConvert, type BgConvertStatus } from '../io/bgVideo';

export function BgConvertBadge() {
  const [status, setStatus] = useState<BgConvertStatus | null>(null);
  const zoom = useUiZoom();
  useEffect(() => subscribeBgConvert(setStatus), []);
  if (!status) return null;
  return (
    <div
      className="pointer-events-none fixed right-3 bottom-[92px] z-50 max-w-[294px] truncate bg-raised px-4 py-2 font-display text-[12px] text-ink"
      style={{ zoom }}
    >
      Converting background video {Math.round(status.progress * 100)}%: {status.name}
      {status.remaining > 1 && ` (${status.remaining - 1} more)`}
    </div>
  );
}
