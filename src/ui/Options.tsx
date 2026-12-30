/**
 * Settings: sections on the left, the section's controls on the right. The pad
 * moves focus to the nearest control in the direction pressed (useMenuNav), and
 * a section opens as soon as it's focused.
 */
import { useMemo, useState, type ReactNode } from 'react';
import { loadOffsetLog, offsetsRelativeTo, offsetSuggestion } from '../app/offsetLog';
import { UI_SIZES } from '../app/settings';
import { dayKey, loadStats } from '../app/stats';
import {
  BAD_STEP_WORDS,
  BG_MODES,
  HUD_DENSITIES,
  NOTE_SKINS,
  SCROLL_MODES,
  TURNS,
} from '../game/playOptions';
import { getIdentity, setPlayerName } from '../net/identity';
import { HoldNoteScore } from '../notes/noteTypes';
import { DANCER_MODELS } from '../render/dancerModels';
import { ControlsPane, usePads } from './ControlsPane';
import { TimingBar } from './hud/PlayHud';
import { JUDGMENT_TIERS } from './judgmentTiers';
import { Button, Choice, Heading, Screen, TitleBar } from './kit';
import { KeyLegend } from './KeyLegend';
import { PartyBar } from './PartyBar';
import {
  choices,
  SKIN_NAMES,
  SPEED_TYPE_NAMES,
  speedLabel,
  speedRange,
  withSpeedType,
} from './playOptionsUi';
import { useSettings } from './SettingsContext';
import { useMenuNav } from './useMenuNav';

const SECTIONS = ['Gameplay', 'Timing', 'Controls', 'Display', 'Profile'] as const;
type Section = (typeof SECTIONS)[number];
// Comes back to where you were after calibrating, testing input and so on.
let lastSection: Section = 'Gameplay';

/** A titled group of rows. */
function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h2 className="border-b border-line pb-2 text-[16px] font-bold">{title}</h2>
      {children}
    </section>
  );
}

/** One setting: what it is on the left, the control on the right. */
function Row({ label, help, children }: { label: string; help?: string; children?: ReactNode }) {
  return (
    <div className="flex min-h-[48px] items-center gap-8 border-b border-raised py-2">
      <div className="w-[min(330px,36%)] flex-none">
        <div className="font-semibold">{label}</div>
        {help && <Help>{help}</Help>}
      </div>
      <div className="flex min-w-0 flex-1 items-center gap-3">{children}</div>
    </div>
  );
}

const Help = ({ children }: { children: ReactNode }) => (
  <p className="max-w-[560px] text-[13px] leading-[1.4] text-muted">{children}</p>
);

const signed = (ms: number) => `${ms > 0 ? '+' : ''}${ms} ms`;

function Slider({
  label,
  value,
  text,
  onChange,
  ...range
}: {
  label: string;
  value: number;
  /** The value as it reads elsewhere. */
  text: string;
  min: number;
  max: number;
  step?: number;
  onChange: (value: number) => void;
}) {
  return (
    <>
      <input
        type="range"
        aria-label={label}
        {...range}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="min-w-0 flex-1"
      />
      <span className="w-[64px] flex-none text-right font-semibold">{text}</span>
    </>
  );
}

/* ── gameplay ────────────────────────────────────────────────────────────── */

function GameplayPane() {
  const { settings, update } = useSettings();
  return (
    <Group title="Gameplay">
      <Row label="Scroll speed" help="How fast the arrows travel.">
        <Slider
          label="Scroll speed"
          {...speedRange(settings.scrollMode)}
          value={settings.scrollValue}
          text={speedLabel(settings)}
          onChange={(scrollValue) => update({ scrollValue })}
        />
      </Row>
      <Row
        label="Speed type"
        help="Constant ignores tempo changes. Multiplier follows the song. Max BPM follows it from a speed you choose."
      >
        <Choice
          label="Speed type"
          value={settings.scrollMode}
          options={choices(SCROLL_MODES, SPEED_TYPE_NAMES)}
          onChange={(mode) => update(withSpeedType(settings, mode))}
        />
      </Row>
      <Row label="Music rate" help="Slower to practice, faster for a challenge.">
        <Slider
          label="Music rate"
          min={0.5}
          max={2}
          step={0.05}
          value={settings.musicRate}
          text={`${settings.musicRate.toFixed(2)}×`}
          onChange={(musicRate) => update({ musicRate })}
        />
      </Row>
      <Row label="Turn" help="Swaps the arrows around for a fresh take on a chart.">
        <Choice
          label="Turn"
          value={settings.turn}
          options={choices(TURNS)}
          onChange={(turn) => update({ turn })}
        />
      </Row>
      <Row label="Scroll direction">
        <Choice
          label="Scroll direction"
          value={settings.reverse ? 'down' : 'up'}
          options={[
            ['up', 'Normal'],
            ['down', 'Reverse'],
          ]}
          onChange={(v) => update({ reverse: v === 'down' })}
        />
      </Row>
      <Row label="Note skin">
        <Choice
          label="Note skin"
          value={settings.noteSkin}
          options={choices(NOTE_SKINS, SKIN_NAMES)}
          onChange={(noteSkin) => update({ noteSkin })}
        />
      </Row>
      <Row label="Background">
        <Choice
          label="Background"
          value={settings.bgMode}
          options={choices(BG_MODES)}
          onChange={(bgMode) => update({ bgMode })}
        />
      </Row>
      <Row
        label="Info on screen"
        help="Lean hides the chart timeline and judgment counts. DDR A3 skin only."
      >
        <Choice
          label="Info on screen"
          value={settings.hudDensity}
          options={choices(HUD_DENSITIES)}
          onChange={(hudDensity) => update({ hudDensity })}
        />
      </Row>
      <Row
        label="Step pad"
        help="A dance pad beside the arrows. Panels fill up as it gets time to step on them. Not shown in multiplayer."
      >
        <Choice
          label="Step pad"
          value={settings.stepPad ? 'on' : 'off'}
          options={[
            ['on', 'On'],
            ['off', 'Off'],
          ]}
          onChange={(v) => update({ stepPad: v === 'on' })}
        />
      </Row>
      <Row
        label="Bad step word"
        help="What the game says when your timing is way off. DDR A3 skin only."
      >
        <Choice
          label="Bad step word"
          value={settings.badStepWord}
          options={choices(BAD_STEP_WORDS)}
          onChange={(badStepWord) => update({ badStepWord })}
        />
      </Row>
    </Group>
  );
}

/* ── timing ──────────────────────────────────────────────────────────────── */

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

  const offset = { min: -150, max: 150 };

  return (
    <Group title="Timing">
      <Row
        label="Audio offset"
        help="For when you hit in time with the music but get judged early or late. Negative judges earlier."
      >
        <Slider
          label="Audio offset"
          {...offset}
          value={settings.audioOffsetMs}
          text={signed(settings.audioOffsetMs)}
          onChange={(audioOffsetMs) => update({ audioOffsetMs })}
        />
      </Row>
      <Row label="Calibrate" help="Tap along to a beat and the game measures the audio offset.">
        <Button onClick={onCalibrate}>Calibrate</Button>
      </Row>
      <Row
        label="Visual offset"
        help="Moves the arrows, never the judgment. For when they look out of step with what you hear."
      >
        <Slider
          label="Visual offset"
          {...offset}
          value={settings.visualOffsetMs}
          text={signed(settings.visualOffsetMs)}
          onChange={(visualOffsetMs) => update({ visualOffsetMs })}
        />
      </Row>
      <Row
        label="Your recent timing"
        help={
          errors.length === 0
            ? 'Finish a few songs and your timing shows up here.'
            : suggestion
              ? `You hit consistently ${suggestion.meanMs > 0 ? 'late' : 'early'}. An audio offset of ${signed(suggestion.suggestMs)} would center you.`
              : errors.length >= 12 && mean !== null && Math.abs(mean) <= 5
                ? 'You’re centered. Nothing to change.'
                : 'Play a little more for a reliable reading.'
        }
      >
        {errors.length > 0 && (
          <div className="flex-1">
            <TimingBar recentMs={errors.slice(-60)} meanMs={mean} />
          </div>
        )}
        {suggestion && (
          <Button onClick={() => update({ audioOffsetMs: suggestion.suggestMs })}>
            Use {signed(suggestion.suggestMs)}
          </Button>
        )}
      </Row>
    </Group>
  );
}

/* ── display ─────────────────────────────────────────────────────────────── */

function DisplayPane({ onBenchmark }: { onBenchmark: () => void }) {
  const { settings, update } = useSettings();
  return (
    <Group title="Display">
      <Row label="Interface size" help="Large is meant for a TV across the room.">
        <Choice
          label="Interface size"
          value={settings.uiSize}
          options={choices(UI_SIZES)}
          onChange={(uiSize) => update({ uiSize })}
        />
      </Row>
      <Row label="Dancer" help="Who dances when the background is set to Dance.">
        <Choice
          label="Dancer"
          value={settings.dancerModel}
          options={DANCER_MODELS.map((m) => [m.id, m.label] as const)}
          onChange={(dancerModel) => update({ dancerModel })}
        />
      </Row>
      <Row
        label="Performance test"
        help="Measures how smoothly this device draws the arrows. Takes about 40 seconds."
      >
        <Button onClick={onBenchmark}>Run the test</Button>
      </Row>
    </Group>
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

  const totals = [
    ['Steps', stats.steps.toLocaleString()],
    ['Play time', playTime(stats.playTimeSeconds)],
    ['Songs cleared', stats.songsCompleted.toLocaleString()],
    ['Songs failed', stats.songsFailed.toLocaleString()],
    ['Best combo', stats.bestCombo.toLocaleString()],
    ['Holds held', `${held.toLocaleString()} of ${(held + dropped).toLocaleString()}`],
  ];

  return (
    <>
      <Group title="Profile">
        <Row label="Name" help="Shown on leaderboards from your next play.">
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
            className="h-[32px] w-[280px] rounded-[4px] border border-line bg-panel px-3 font-semibold"
          />
        </Row>
      </Group>
      <Group title="So far">
        <div className="grid grid-cols-2 gap-x-12 py-2">
          <div>
            {totals.map(([label, value]) => (
              <div key={label} className="flex justify-between leading-[1.8]">
                <span className="text-muted">{label}</span>
                <span className="font-semibold">{value}</span>
              </div>
            ))}
          </div>
          <div>
            {JUDGMENT_TIERS.map(([tns, label, color]) => (
              <div key={tns} className="flex justify-between leading-[1.8]">
                <span style={{ color }}>{label}</span>
                <span className="font-semibold">{(stats.taps[tns] ?? 0).toLocaleString()}</span>
              </div>
            ))}
          </div>
        </div>
      </Group>
      <div>
        <Heading right={`${days[13].steps.toLocaleString()} today`}>Steps, last two weeks</Heading>
        <div className="mt-2 flex h-[56px] items-end gap-1">
          {days.map((d) => (
            <div
              key={d.key}
              title={`${d.key}: ${d.steps.toLocaleString()} steps`}
              className={`flex-1 ${d.steps > 0 ? 'bg-muted' : 'bg-raised'}`}
              style={{ height: `${Math.max(4, (d.steps / busiest) * 100)}%` }}
            />
          ))}
        </div>
      </div>
    </>
  );
}

/* ── the screen ──────────────────────────────────────────────────────────── */

export function Options({
  backTo,
  onBack,
  onCalibrate,
  onBenchmark,
  onInputTest,
}: {
  /** What SELECT does, in words. */
  backTo: string;
  onBack: () => void;
  onCalibrate: () => void;
  onBenchmark: () => void;
  onInputTest: () => void;
}) {
  const [section, setSection] = useState(lastSection);
  lastSection = section;
  const pads = usePads();
  useMenuNav(onBack);

  return (
    <Screen>
      <TitleBar title="Settings" back={backTo} onBack={onBack} />
      <div className="flex min-h-0 flex-1">
        <div
          data-nav-group
          className="flex w-[min(232px,20%)] flex-none flex-col border-r border-line bg-panel py-3"
        >
          {SECTIONS.map((s) => (
            <button
              key={s}
              data-nav-start={s === section ? '' : undefined}
              onFocus={() => setSection(s)}
              onClick={() => setSection(s)}
              className={`flex h-[36px] items-center px-4 text-left font-semibold outline-offset-[-2px]! ${
                s === section ? 'bg-raised' : 'text-muted hover:text-ink'
              }`}
            >
              <span className="flex-1">{s}</span>
              {s === 'Controls' && pads.length > 0 && (
                <span className="text-[13px] text-good">
                  {pads.length} {pads.length === 1 ? 'pad' : 'pads'}
                </span>
              )}
            </button>
          ))}
        </div>
        <div className="min-w-0 flex-1 overflow-y-auto px-8 py-6">
          <div className="flex max-w-[860px] flex-col gap-6">
            {section === 'Gameplay' && <GameplayPane />}
            {section === 'Timing' && <TimingPane onCalibrate={onCalibrate} />}
            {section === 'Controls' && <ControlsPane pads={pads} onInputTest={onInputTest} />}
            {section === 'Display' && <DisplayPane onBenchmark={onBenchmark} />}
            {section === 'Profile' && <ProfilePane />}
          </div>
        </div>
      </div>
      <PartyBar />
      <KeyLegend
        actions={{ updown: 'Move', leftright: 'Move or adjust', start: 'Select', select: backTo }}
      />
    </Screen>
  );
}
