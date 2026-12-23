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
    <div className="flex flex-col gap-2">
      <div className="heavy text-[34px]">Standings</div>
      {rows.map((r, i) => {
        const winner = i === 0 && r.result !== null;
        return (
          <div
            key={r.id}
            className={`flex h-[68px] items-center gap-5 px-5 text-[25px] font-bold ${
              winner ? 'bg-ink text-void' : r.id === room.selfId ? 'bg-line' : 'bg-raised'
            }`}
            style={{
              animation: revealed
                ? undefined
                : `standingsIn ${ROW_MS}ms ${(rows.length - 1 - i) * STEP_MS}ms cubic-bezier(.2,.9,.25,1) both`,
            }}
          >
            <span className="heavy w-[34px] text-[32px]">{r.left ? '' : i + 1}</span>
            <span className="min-w-0 flex-1 truncate">
              {r.name}
              {r.id === room.selfId && ' (you)'}
            </span>
            {winner && <span className="heavy">Winner</span>}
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
              <span className="heavy w-[120px] text-right">{(r.percent * 100).toFixed(2)}%</span>
            )}
          </div>
        );
      })}
    </div>
  );
}
