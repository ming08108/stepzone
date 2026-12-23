/** Names and running scores under the fields in a race. */
import type { ReactNode } from 'react';

export interface Racer {
  id: number;
  name: string;
  /** Of the whole chart, 0..1, so two racers compare directly. */
  percent: number;
}

/**
 * Laid out like the fields above it: you have the left half and the rivals
 * share the right (gpuNoteField's layout). `children` sits at the end of yours.
 */
export function RaceBar({
  you,
  rivals,
  children,
}: {
  you: Racer;
  rivals: Racer[];
  children: ReactNode;
}) {
  return (
    <div className="absolute inset-x-0 bottom-0 z-[3] grid h-[56px] auto-cols-[minmax(0,1fr)] grid-flow-col bg-base/90 text-[17px]">
      <div className="flex items-center gap-5 px-4">
        <Score racer={you} />
        <span className="flex-1" />
        {children}
      </div>
      {rivals.length > 0 && (
        <div className="grid auto-cols-[minmax(0,1fr)] grid-flow-col">
          {rivals.map((r) => (
            <div key={r.id} className="flex items-center bg-raised/60 px-4">
              <Score racer={r} />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function Score({ racer }: { racer: Racer }) {
  return (
    <div className="flex min-w-0 items-baseline gap-3 text-[22px]">
      <span className="truncate font-bold">{racer.name}</span>
      <span className="heavy shrink-0">{(racer.percent * 100).toFixed(2)}%</span>
    </div>
  );
}
