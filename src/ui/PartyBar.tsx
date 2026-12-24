/**
 * Multiplayer, docked above the key legend on every menu: hosting or joining,
 * connecting, and then the roster. It never covers the screen it's on.
 *
 * It reads roomStore directly, so any screen can mount it. When a screen opens
 * it (`open`), it takes the pad and shows its own key legend: capture-phase
 * handlers keep the screen underneath from reacting too.
 */
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { ControlRole } from '../input/controls';
import { menuRole } from '../input/menuControls';
import type { PlayerState } from '../net/roomPeer';
import { CODE_ARROWS, CODE_LENGTH } from '../net/versus';
import { difficultyToString } from '../song/difficulty';
import { difficultyColor } from './difficultyUi';
import { Button } from './kit';
import { KeyLegend, type LegendActions } from './KeyLegend';
import { CodeArrows, PadArrow } from './PadArrow';
import {
  dismissRoomError,
  hostRoom,
  joinRoomByCode,
  leaveRoom,
  roomState,
  roomSuggestions,
  subscribeRoom,
  transferHostTo,
} from './roomStore';

/** Rooms hold eight; the bar fits this many cards. */
const CARDS = 4;
const ARROW: Partial<Record<ControlRole, string>> = { left: 'L', down: 'D', up: 'U', right: 'R' };

/** Auto-join dedupe across StrictMode's dev double-mount. */
const autoJoined = new Set<string>();

function CopyLink({ code }: { code: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <Button
      tabIndex={-1}
      className="h-[24px]! px-3! text-[12px]!"
      onClick={() =>
        void navigator.clipboard?.writeText(`${location.origin}/?join=${code}`).then(
          () => setCopied(true),
          () => {},
        )
      }
    >
      {copied ? 'Copied' : 'Copy link'}
    </Button>
  );
}

function PlayerCard({ p, you, canPromote }: { p: PlayerState; you: boolean; canPromote: boolean }) {
  const difficulty = p.pick && difficultyToString(p.pick.difficulty);
  return (
    <div
      className={`flex min-w-0 flex-1 flex-col justify-center gap-1 border-l-[7px] bg-raised px-4 ${
        p.ready || p.done ? 'border-good' : 'border-line'
      }`}
    >
      <div className="flex items-baseline gap-2">
        <span className="truncate text-[15px] font-bold">{p.name}</span>
        <span className="text-[12px] whitespace-nowrap text-muted">
          {[p.id === 0 && 'host', you && 'you'].filter(Boolean).join(', ')}
        </span>
      </div>
      <div className="flex items-center gap-3 whitespace-nowrap">
        {p.pick && difficulty ? (
          <span className="font-bold" style={{ color: difficultyColor(difficulty) }}>
            {difficulty} {p.pick.meter}
          </span>
        ) : (
          <span className="text-muted">Choosing</span>
        )}
        <span className={p.ready || p.done ? 'font-bold text-good' : 'text-muted'}>
          {p.done ? 'Done' : p.ready ? 'Ready' : 'Not ready'}
        </span>
        {canPromote && p.id !== 0 && !you && (
          <button
            tabIndex={-1}
            onClick={() => transferHostTo(p.id)}
            className="text-[12px] text-muted underline hover:text-ink"
          >
            Make host
          </button>
        )}
      </div>
    </div>
  );
}

export function PartyBar({
  open = false,
  onClose,
  joinCode,
  status,
}: {
  /** Take the pad, and show Host / Join when there's no room yet. */
  open?: boolean;
  onClose?: () => void;
  /** Room code from a ?join= share link — joined on mount. */
  joinCode?: string;
  /** One line from the screen about what the room is waiting for. */
  status?: string;
}) {
  const vs = useSyncExternalStore(subscribeRoom, roomState);
  const [joining, setJoining] = useState(false);
  /** 0 = host, 1 = join. */
  const [choice, setChoice] = useState(0);
  const [code, setCode] = useState('');
  const [confirmLeave, setConfirmLeave] = useState(false);

  useEffect(() => {
    if (joinCode && !autoJoined.has(joinCode)) {
      autoJoined.add(joinCode);
      void joinRoomByCode(joinCode);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (!open) setConfirmLeave(false);
  }, [open]);
  useEffect(() => {
    if (!confirmLeave) return;
    const t = setTimeout(() => setConfirmLeave(false), 2500);
    return () => clearTimeout(t);
  }, [confirmLeave]);

  const typeArrow = (arrow: string) => {
    const next = code + arrow;
    if (next.length < CODE_LENGTH) setCode(next);
    else {
      setCode('');
      setJoining(false);
      void joinRoomByCode(next);
    }
  };
  const choose = (which: number) => {
    if (which === 0) void hostRoom();
    else setJoining(true);
  };

  const onKey = (e: KeyboardEvent) => {
    if ((e.target as HTMLElement | null)?.tagName === 'INPUT') return;
    const role = menuRole(e);
    if (!role) return;
    e.preventDefault();
    e.stopPropagation();
    // Every press here counts — a held arrow must not type a room code.
    if (e.repeat) return;
    const arrow = ARROW[role];
    const now = roomState();
    if (now.k === 'idle') {
      if (joining) {
        if (arrow) typeArrow(arrow);
        else if (role === 'back') {
          // SELECT undoes an arrow at a time, then leaves the code entry.
          if (code) setCode(code.slice(0, -1));
          else setJoining(false);
        }
      } else if (role === 'left' || role === 'right') setChoice(1 - choice);
      else if (role === 'confirm') choose(choice);
      else if (role === 'back') onClose?.();
    } else if (role === 'back') onClose?.();
    else if (role === 'confirm') {
      if (now.k === 'busy') leaveRoom();
      else if (now.k === 'error') dismissRoomError();
      else if (!confirmLeave) setConfirmLeave(true);
      else {
        leaveRoom();
        onClose?.();
      }
    }
  };
  const onKeyRef = useRef(onKey);
  onKeyRef.current = onKey;
  useEffect(() => {
    if (!open) return;
    const listener = (e: KeyboardEvent) => onKeyRef.current(e);
    window.addEventListener('keydown', listener, true);
    return () => window.removeEventListener('keydown', listener, true);
  }, [open]);

  if (vs.k === 'idle' && !open) return null;

  let body;
  let legend: LegendActions = { select: 'Close' };
  if (vs.k === 'idle') {
    legend = joining
      ? { updown: 'Type', leftright: 'Type', select: code ? 'Undo' : 'Back' }
      : { leftright: 'Host or join', start: 'Confirm', select: 'Close' };
    body = joining ? (
      <>
        <Title sub="SELECT undoes the last arrow">Enter room code</Title>
        <div className="flex flex-1 items-center gap-3">
          {code && <CodeArrows code={code} size={30} gap={10} />}
          {Array.from({ length: CODE_LENGTH - code.length }, (_, i) => (
            <span key={i} className="mx-[14px] h-[10px] w-[10px] rounded-full bg-line" />
          ))}
        </div>
        {CODE_ARROWS.map((a) => (
          <Button key={a} tabIndex={-1} onClick={() => typeArrow(a)}>
            <PadArrow dir={a} size={22} />
          </Button>
        ))}
      </>
    ) : (
      <>
        <Title sub="A room lasts as long as you like">Play together</Title>
        {[
          ['Host a room', 'You get a code and a link to share'],
          ['Join with a code', 'Step the six arrows on the host’s screen'],
        ].map(([label, hint], i) => (
          <button
            key={label}
            tabIndex={-1}
            onClick={() => choose(i)}
            className={`flex h-[48px] flex-1 flex-col justify-center rounded-[4px] px-4 text-left ${
              choice === i ? 'cursor-row' : 'bg-raised hover:bg-line'
            }`}
          >
            <span className="text-[15px] leading-tight font-bold">{label}</span>
            <span className="text-[13px] text-muted">{hint}</span>
          </button>
        ))}
        <Button tabIndex={-1} onClick={onClose}>
          Close
        </Button>
      </>
    );
  } else if (vs.k !== 'in-room') {
    legend = { start: vs.k === 'error' ? 'Dismiss' : 'Cancel', select: 'Close' };
    body = (
      <>
        <Title>{vs.k === 'busy' ? 'Connecting' : 'That didn’t work'}</Title>
        <span className={`flex-1 text-[15px] ${vs.k === 'error' ? 'text-warn' : 'text-muted'}`}>
          {vs.message}
        </span>
        <Button tabIndex={-1} onClick={vs.k === 'error' ? dismissRoomError : leaveRoom}>
          {vs.k === 'error' ? 'Dismiss' : 'Cancel'}
        </Button>
      </>
    );
  } else {
    const { room, follow } = vs;
    legend = { start: confirmLeave ? 'Leave the room' : 'Leave room', select: 'Close' };
    const here = room.players.filter((p) => !p.left);
    // Always include yourself, even as the eighth to join.
    const self = here.findIndex((p) => p.id === room.selfId);
    const cards = here.slice(0, CARDS);
    if (self >= CARDS) cards[CARDS - 1] = here[self];
    body = (
      <>
        <div className="flex flex-none flex-col gap-1.5">
          <CodeArrows code={room.code} size={20} gap={6} />
          <CopyLink code={room.code} />
        </div>
        <div className="flex h-[48px] min-w-0 flex-1 gap-2">
          {cards.map((p) => (
            <PlayerCard
              key={p.id}
              p={p}
              you={p.id === room.selfId}
              canPromote={room.isHost && room.phase === 'lobby'}
            />
          ))}
          {here.length > cards.length && (
            <span className="self-center font-bold">+{here.length - cards.length}</span>
          )}
        </div>
        <div className="flex w-[231px] flex-none flex-col gap-1 leading-snug">
          {follow.k === 'error' ? (
            <span className="text-warn">
              Couldn’t get the song: {follow.message} You’ll rejoin on the next pick.
            </span>
          ) : follow.k === 'resolving' ? (
            <>
              <span className="text-warn">{follow.message}</span>
              {follow.progress !== undefined && (
                <div className="h-[8px] bg-raised">
                  <div
                    className="h-full bg-warn"
                    style={{ width: `${Math.min(1, follow.progress) * 100}%` }}
                  />
                </div>
              )}
            </>
          ) : (
            <>
              {status && <span className="font-semibold text-warn">{status}</span>}
              {roomSuggestions()
                .slice(0, status ? 1 : 3)
                .map((s) => (
                  <span key={s.id} className="truncate text-muted">
                    {s.name} wants <span className="text-ink">{s.title}</span>
                  </span>
                ))}
            </>
          )}
        </div>
        <Button tabIndex={-1} primary={confirmLeave} onClick={leaveRoom}>
          {confirmLeave ? 'START again to leave' : 'Leave room'}
        </Button>
      </>
    );
  }

  return (
    <>
      <div className="flex h-[68px] flex-none items-center gap-4 border-t border-line bg-panel px-4">
        {body}
      </div>
      {open && <KeyLegend actions={legend} />}
    </>
  );
}

function Title({ children, sub }: { children: string; sub?: string }) {
  return (
    <div className="w-[189px] flex-none">
      <div className="text-[15px] leading-tight font-bold">{children}</div>
      {sub && <div className="text-[13px] text-muted">{sub}</div>}
    </div>
  );
}
