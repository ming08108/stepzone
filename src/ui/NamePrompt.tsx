/**
 * Asks once for the name shown on leaderboards and to rivals. Everyone already
 * has a generated one, so a pad player just presses START.
 */
import { useEffect, useRef, useState } from 'react';
import { menuRole } from '../input/menuControls';
import { getIdentity, markNamePrompted, setPlayerName } from '../net/identity';
import { Button } from './kit';
import { Dialog } from './SongFolders';

export function NamePrompt({ onDone }: { onDone: () => void }) {
  const [name, setName] = useState(() => getIdentity().name);
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => inputRef.current?.select(), []);

  const finish = (save: boolean) => {
    if (save && name.trim()) setPlayerName(name);
    markNamePrompted();
    onDone();
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.repeat) return;
    // Letters bound to pad roles must still type while the field has focus.
    const typing = e.target === inputRef.current;
    const enter = e.key === 'Enter' || (!typing && menuRole(e) === 'confirm');
    const escape = e.key === 'Escape' || (!typing && menuRole(e) === 'back');
    if (!enter && !escape) return;
    e.preventDefault();
    finish(enter);
  };
  const onKeyRef = useRef(onKey);
  onKeyRef.current = onKey;
  useEffect(() => {
    const listener = (e: KeyboardEvent) => onKeyRef.current(e);
    window.addEventListener('keydown', listener);
    return () => window.removeEventListener('keydown', listener);
  }, []);

  return (
    <Dialog label="Welcome to Stepzone">
      <label className="flex flex-col gap-2 text-[20px] text-muted">
        This is your name on leaderboards. Keep it or type your own.
        <input
          ref={inputRef}
          type="text"
          autoFocus
          maxLength={24}
          value={name}
          onChange={(e) => setName(e.target.value)}
          className="h-[64px] bg-raised px-5 text-[30px] font-bold text-ink"
        />
      </label>
      <Button primary className="h-[60px]! self-start px-10!" onClick={() => finish(true)}>
        Let’s go
      </Button>
      <div className="text-muted">You can change it later in Settings, under Profile.</div>
    </Dialog>
  );
}
