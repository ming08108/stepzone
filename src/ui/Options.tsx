/**
 * Settings: sections on the left, the section's controls on the right. The pad
 * moves focus to the nearest control in the direction pressed (useMenuNav), and
 * a section opens as soon as it's focused.
 */
import { useMemo, useState, type ReactNode } from 'react';
import { loadOffsetLog, offsetsRelativeTo, offsetSuggestion } from '../app/offsetLog';
import { dayKey, loadStats } from '../app/stats';
import { getIdentity, setPlayerName } from '../net/identity';
import { HoldNoteScore } from '../notes/noteTypes';
import { DANCER_MODELS } from '../render/dancerModels';
import { ControlsPane, usePads } from './ControlsPane';
import { TimingBar } from './hud/PlayHud';
import { JUDGMENT_TIERS } from './judgmentTiers';
import { Button, Heading, PLATE, Screen, TitleBar } from './kit';
import { KeyLegend } from './KeyLegend';
import { PartyBar } from './PartyBar';
import { useSettings } from './SettingsContext';
import { useMenuNav } from './useMenuNav';

const SECTIONS = ['Timing', 'Controls', 'Display', 'Profile'] as const;
type Section = (typeof SECTIONS)[number];

function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3 bg-panel px-6 py-5">
      <div className="text-[24px] leading-none font-bold">{title}</div>
      {children}
    </section>
  );
}

const Help = ({ children }: { children: ReactNode }) => (
  <p className="max-w-[640px] leading-[1.4] text-muted">{children}</p>
);

const signed = (ms: number) => `${ms > 0 ? '+' : ''}${ms} ms`;

/* ── timing ──────────────────────────────────────────────────────────────── */

function OffsetSlider({
  title,
  value,
  onChange,
  children,
}: {
  title: string;
  value: number;
  onChange: (ms: number) => void;
  children: ReactNode;
}) {
  return (
    <Block title={title}>
      <div className="flex items-center gap-6">
        <input
          type="range"
          aria-label={title}
          min={-150}
          max={150}
          value={value}
          onChange={(e) => onChange(Number(e.target.value))}
          className="flex-1 accent-ink"
        />
        <span className="heavy w-[140px] text-right text-[32px] leading-none">{signed(value)}</span>
      </div>
      <Help>{children}</Help>
    </Block>
  );
}

function TimingPane({ onCalibrate }: { onCalibrate: () => void }) {
  const { settings, update } = useSettings();
  const [log] = useState(loadOffsetLog);
  // Plays are stamped with the offset they were measured under; re-express the
  // errors at the current one so the bar and the suggestion follow the slider.
  const errors = useMemo(
    () => offsetsRelativeTo(settings.audioOffsetMs, log),
    [settings.audioOffsetMs, log],
  );
  const suggestion = offsetSuggestion(settings.audioOffsetMs, log);
  const mean = errors.length ? errors.reduce((a, b) => a + b, 0) / errors.length : null;

  return (
    <>
      <OffsetSlider
        title="Audio offset"
        value={settings.audioOffsetMs}
        onChange={(audioOffsetMs) => update({ audioOffsetMs })}
      >
        Change this if you hit in time with the music but get judged early or late. Negative judges
        earlier.
      </OffsetSlider>
      <Block title="Set it for me">
        <Help>Tap along to a beat and the game measures the offset.</Help>
        <Button primary className="self-start" onClick={onCalibrate}>
          Calibrate
        </Button>
      </Block>
      <OffsetSlider
        title="Visual offset"
        value={settings.visualOffsetMs}
        onChange={(visualOffsetMs) => update({ visualOffsetMs })}
      >
        Moves the arrows only, never the judgment. Change it if they look out of step with what you
        hear.
      </OffsetSlider>
      <Block title="Your recent timing">
        {errors.length === 0 ? (
          <Help>Finish a few songs and your timing shows up here, with advice if it drifts.</Help>
        ) : (
          <>
            <TimingBar recentMs={errors.slice(-60)} meanMs={mean} />
            {suggestion ? (
              <div className="flex items-center gap-6">
                <Help>
                  You hit consistently {suggestion.meanMs > 0 ? 'late' : 'early'}. An audio offset
                  of {signed(suggestion.suggestMs)} would center you.
                </Help>
                <Button onClick={() => update({ audioOffsetMs: suggestion.suggestMs })}>
                  Use {signed(suggestion.suggestMs)}
                </Button>
              </div>
            ) : (
              <Help>
                {errors.length >= 12 && mean !== null && Math.abs(mean) <= 5
                  ? 'You’re centered. Nothing to change.'
                  : 'Play a little more for a reliable reading.'}
              </Help>
            )}
          </>
        )}
      </Block>
    </>
  );
}

/* ── display ─────────────────────────────────────────────────────────────── */

function DisplayPane({ onBenchmark }: { onBenchmark: () => void }) {
  const { settings, update } = useSettings();
  return (
    <>
      <Block title="Dancer">
        <Help>Who dances when the background is set to Dance.</Help>
        <div className="flex flex-wrap gap-3">
          {DANCER_MODELS.map((m) => (
            <Button
              key={m.id}
              primary={settings.dancerModel === m.id}
              onClick={() => update({ dancerModel: m.id })}
            >
              {m.label}
            </Button>
          ))}
        </div>
      </Block>
      <Block title="Performance test">
        <Help>Measures how smoothly this device draws the arrows. Takes about 40 seconds.</Help>
        <Button className="self-start" onClick={onBenchmark}>
          Run the test
        </Button>
      </Block>
    </>
  );
}

/* ── profile ─────────────────────────────────────────────────────────────── */

function playTime(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  if (minutes < 1) return `${Math.floor(seconds)}s`;
  return minutes < 60 ? `${minutes}m` : `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
}

function ProfilePane() {
  const [name, setName] = useState(() => getIdentity().name);
  const [stats] = useState(loadStats);
  const days = useMemo(() => {
    const today = new Date();
    return Array.from({ length: 14 }, (_, i) => {
      const d = new Date(today);
      d.setDate(today.getDate() - 13 + i);
      return { key: dayKey(d), steps: stats.dailySteps[dayKey(d)] ?? 0 };
    });
  }, [stats]);
  const busiest = Math.max(1, ...days.map((d) => d.steps));
  const held = stats.holds[HoldNoteScore.Held] ?? 0;
  const dropped =
    (stats.holds[HoldNoteScore.LetGo] ?? 0) + (stats.holds[HoldNoteScore.Missed] ?? 0);

  return (
    <>
      <Block title="Name">
        <input
          type="text"
          maxLength={24}
          value={name}
          aria-label="Name"
          onChange={(e) => {
            setName(e.target.value);
            setPlayerName(e.target.value);
          }}
          onBlur={() => setName(getIdentity().name)}
          className="h-[48px] w-[360px] bg-raised px-4 text-[22px] font-bold"
        />
        <Help>Shown on leaderboards from your next play.</Help>
      </Block>
      <Block title="So far">
        <div className="flex flex-wrap gap-x-12 gap-y-4">
          {[
            ['Steps', stats.steps.toLocaleString()],
            ['Play time', playTime(stats.playTimeSeconds)],
            ['Songs cleared', stats.songsCompleted.toLocaleString()],
            ['Songs failed', stats.songsFailed.toLocaleString()],
            ['Best combo', stats.bestCombo.toLocaleString()],
            ['Holds held', `${held.toLocaleString()} of ${(held + dropped).toLocaleString()}`],
          ].map(([label, value]) => (
            <div key={label}>
              <div className="text-muted">{label}</div>
              <div className="heavy text-[32px] leading-none">{value}</div>
            </div>
          ))}
        </div>
        <div className="flex flex-wrap gap-x-6 gap-y-1">
          {JUDGMENT_TIERS.map(([tns, label, color]) => (
            <span key={tns}>
              <span style={{ color }}>{label}</span>{' '}
              <span className="font-bold">{(stats.taps[tns] ?? 0).toLocaleString()}</span>
            </span>
          ))}
        </div>
        <Heading right={`${days[13].steps.toLocaleString()} today`}>Steps, last two weeks</Heading>
        <div className="flex h-[70px] items-end gap-1">
          {days.map((d) => (
            <div
              key={d.key}
              title={`${d.key}: ${d.steps.toLocaleString()} steps`}
              className={`flex-1 ${d.steps > 0 ? 'bg-ink' : 'bg-raised'}`}
              style={{ height: `${Math.max(4, (d.steps / busiest) * 100)}%` }}
            />
          ))}
        </div>
      </Block>
    </>
  );
}

/* ── the screen ──────────────────────────────────────────────────────────── */

export function Options({
  onBack,
  onCalibrate,
  onBenchmark,
  onInputTest,
}: {
  onBack: () => void;
  onCalibrate: () => void;
  onBenchmark: () => void;
  onInputTest: () => void;
}) {
  const [section, setSection] = useState<Section>('Timing');
  const pads = usePads();
  useMenuNav(onBack);

  return (
    <Screen>
      <TitleBar title="Settings" back="Back to songs" onBack={onBack} />
      <div className="flex min-h-0 flex-1">
        <div data-nav-group className="flex w-[330px] flex-none flex-col bg-panel py-3">
          {SECTIONS.map((s) => (
            <button
              key={s}
              data-nav-start={s === section ? '' : undefined}
              onFocus={() => setSection(s)}
              onClick={() => setSection(s)}
              className={`flex h-[56px] items-center px-6 text-left text-[23px] outline-offset-[-4px]! ${
                s === section ? `${PLATE} heavy` : 'hover:bg-raised'
              }`}
            >
              <span className="flex-1">{s}</span>
              {s === 'Controls' && pads.length > 0 && (
                <span className="text-[17px]">
                  {pads.length} {pads.length === 1 ? 'pad' : 'pads'}
                </span>
              )}
            </button>
          ))}
        </div>
        <div className="min-w-0 flex-1 overflow-y-auto p-6">
          <div className="flex max-w-[1080px] flex-col gap-4">
            {section === 'Timing' && <TimingPane onCalibrate={onCalibrate} />}
            {section === 'Controls' && <ControlsPane pads={pads} onInputTest={onInputTest} />}
            {section === 'Display' && <DisplayPane onBenchmark={onBenchmark} />}
            {section === 'Profile' && <ProfilePane />}
          </div>
        </div>
      </div>
      <PartyBar />
      <KeyLegend
        actions={{ updown: 'Move', leftright: 'Move or adjust', start: 'Select', select: 'Back' }}
      />
    </Screen>
  );
}
