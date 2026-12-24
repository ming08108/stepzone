/** A room's final standings, revealed from last place up to the winner. */
import { useEffect, useRef } from 'react';
import type { RoomPeer } from '../net/roomPeer';
import { gradeColor } from './grades';

const STEP_MS = 550;
const ROW_MS = 450;

/** Finished players by percent, then those still playing, then those who left. */
function ranked(room: RoomPeer) {
  return room.players
    .filter((p) => p.result || p.done || p.snap || p.left || p.id === room.selfId)
    .map((p) => ({
      id: p.id,
      name: p.name,
      result: p.result,
      left: p.left && !p.result,
      percent: p.result?.percent ?? p.snap?.percent ?? 0,
    }))
    .sort(
      (a, b) =>
        Number(a.left) - Number(b.left) ||
        Number(!a.result) - Number(!b.result) ||
        b.percent - a.percent,
    );
}

export function RoomStandings({
  room,
  revealed,
  onRevealed,
}: {
  room: RoomPeer;
  /** The show is over (or was skipped). */
  revealed: boolean;
  onRevealed: () => void;
}) {
  const rows = ranked(room);
  const done = useRef(onRevealed);
  done.current = onRevealed;
  const showMs = rows.length * STEP_MS + ROW_MS;
  useEffect(() => {
    if (revealed) return;
    const t = setTimeout(() => done.current(), showMs);
    return () => clearTimeout(t);
  }, [revealed, showMs]);

  return (
    <div className="flex max-w-[860px] flex-col gap-1">
      <div className="text-[16px] font-bold">Standings</div>
      {rows.map((r, i) => {
        const winner = i === 0 && r.result !== null;
        return (
          <div
            key={r.id}
            className={`flex h-[40px] items-center gap-4 rounded-[4px] px-4 text-[15px] font-semibold ${
              winner ? 'bg-ink text-void' : r.id === room.selfId ? 'bg-raised' : 'bg-panel'
            }`}
            style={{
              animation: revealed
                ? undefined
                : `standingsIn ${ROW_MS}ms ${(rows.length - 1 - i) * STEP_MS}ms cubic-bezier(.2,.9,.25,1) both`,
            }}
          >
            <span className="w-[24px] font-bold">{r.left ? '' : i + 1}</span>
            <span className="min-w-0 flex-1 truncate">
              {r.name}
              {r.id === room.selfId && ' (you)'}
            </span>
            {winner && <span className="font-bold">Winner</span>}
            {r.left ? (
              <span className="font-medium">Disconnected</span>
            ) : r.result ? (
              <span style={{ color: winner ? undefined : gradeColor(r.result.grade) }}>
                {r.result.failed ? 'Failed' : r.result.grade}
              </span>
            ) : (
              <span className="font-medium">Still playing</span>
            )}
            {!r.left && (
              <span className="w-[84px] font-bold text-right">{(r.percent * 100).toFixed(2)}%</span>
            )}
          </div>
        );
      })}
    </div>
  );
}
