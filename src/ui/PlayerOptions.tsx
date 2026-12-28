/**
 * The screen between picking a song and playing it: how the arrows look and
 * move, with a live preview of the hardest part. Every setting that can ruin a
 * run is visible, and marked when it's off its default.
 *
 *   ▲▼ pick a setting   ◀▶ change it   START play   SELECT back
 */
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { ChartStats } from '../analysis/chartStats';
import { chartKey, loadScores } from '../app/scores';
import { previewEncoded, previewPositionSeconds, stopPreview } from '../audio/songPreview';
import {
  BG_MODES,
  DEFAULT_PLAY_OPTIONS,
  HUD_DENSITIES,
  NOTE_SKINS,
  PRACTICE_LEAD_SECONDS,
  PRACTICE_TAIL_SECONDS,
  SCROLL_MODES,
  TURNS,
  type PracticeSection,
} from '../game/playOptions';
import { menuRole } from '../input/menuControls';
import { entryUid, songBpmRange } from '../io/songFiles';
import { noteRowToBeat } from '../notes/noteTypes';
import { buildAttractConfig } from '../render/attractConfig';
import { SPACING } from '../render/scroll';
import { difficultyToString } from '../song/difficulty';
import { bestChartsPerSlot, DIFF_SLOT_NAMES, difficultySlot, stepSlot } from './difficultyUi';
import {
  BestPair,
  Button,
  ChartTally,
  DensityGraph,
  DifficultyLadder,
  formatTime,
  Heading,
  Screen,
  TitleBar,
  useChartStats,
  ValueRow,
} from './kit';
import { KeyLegend } from './KeyLegend';
import { NoteFieldPreview } from './NoteFieldPreview';
import { PartyBar } from './PartyBar';
import {
  sentenceCase,
  SKIN_NAMES,
  SPEED_TYPE_NAMES,
  speedLabel,
  speedRange,
  withSpeedType,
} from './playOptionsUi';
import type { PlayRequest } from './playRequest';
import {
  announceSong,
  clearAnnouncedSong,
  dismissRoomError,
  forceStartRoom,
  hostRoom,
  leaveRoom,
  roomState,
  subscribeRoom,
} from './roomStore';
import { useSettings } from './SettingsContext';
import { useGamepadKeys } from './useGamepadKeys';
import { useLeaderboard } from './useLeaderboard';
import { pickOf } from './versusResolve';

const cycle = <T,>(list: readonly T[], cur: T, dir: number): T =>
  list[(list.indexOf(cur) + dir + list.length) % list.length];
const clamp = (lo: number, v: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** Fewest measures worth previewing. */
const PREVIEW_MEASURES = 8;

interface Row {
  id: string;
  label: string;
  value?: string;
  changed?: boolean;
  disabled?: boolean;
  /** ◀▶ does one thing rather than stepping a value. */
  once?: boolean;
  /** A long scale: holding ◀▶ keeps stepping. Anything else takes one press each. */
  holds?: boolean;
  adjust: (dir: 1 | -1) => void;
}

/**
 * The hardest passage: the run of near-peak measures around the maximum. Capped
 * to ±8 — on a stamina chart every measure is near the peak, and an uncapped
 * walk would "preview" the entire song.
 */
function hardestPassage(stats: ChartStats | null) {
  const nps = stats?.nps ?? [];
  if (nps.length === 0) return null;
  let peak = 0;
  nps.forEach((bin, i) => {
    if (bin.h > nps[peak].h) peak = i;
  });
  let a = peak;
  let b = peak;
  while (a > Math.max(0, peak - 8) && nps[a - 1].h >= 0.8) a--;
  while (b < Math.min(nps.length - 1, peak + 8) && nps[b + 1].h >= 0.8) b++;
  while (b - a < PREVIEW_MEASURES - 1 && (a > 0 || b < nps.length - 1)) {
    if (a > 0) a--;
    if (b - a < PREVIEW_MEASURES - 1 && b < nps.length - 1) b++;
  }
  return { startSeconds: nps[a].t0, endSeconds: nps[b].t1 };
}

/**
 * How long an arrow is on screen, from the real gameplay geometry: receptors sit
 * at offset × the design scale, while scroll runs at SPACING css px per beat,
 * unscaled — so travel has to be measured in css px of the actual window.
 */
function useScrollFeel(bpm: number): { seconds: number; beats: number } {
  const { settings } = useSettings();
  const [viewport, setViewport] = useState({ w: innerWidth, h: innerHeight });
  useEffect(() => {
    const on = () => setViewport({ w: innerWidth, h: innerHeight });
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);
  const scale = Math.max(0.5, Math.min(viewport.h, viewport.w) / 720);
  const travel = viewport.h - (settings.noteSkin === 'arcade' ? 118 : 78) * scale;
  const beatsAtOne = travel / (SPACING * settings.scrollValue);
  // X multiplies the song's own speed; C and M are a target BPM.
  if (settings.scrollMode === 'X') {
    return { beats: beatsAtOne, seconds: bpm > 0 ? (beatsAtOne * 60) / bpm : 0 };
  }
  return { seconds: beatsAtOne * 60, beats: beatsAtOne * bpm };
}

type Loop = { on: boolean; start: number; end: number };
/** What a trip to the full settings comes back to. */
let parked: {
  song: PlayRequest['song'];
  cursor: string;
  previewAt: 'hardest' | 'start';
  loop: Loop;
} | null = null;

export function PlayerOptions({
  req,
  onStart,
  onSettings,
  onBack,
}: {
  req: PlayRequest;
  onStart: (chart?: PlayRequest['chart'], practice?: PracticeSection | null) => void;
  /** The full settings screen; comes back here, on the same difficulty. */
  onSettings: (chart: PlayRequest['chart']) => void;
  onBack: () => void;
}) {
  const { settings, update } = useSettings();
  const { song } = req;
  const [resume] = useState(() => (parked?.song === song ? parked : null));
  useEffect(() => {
    parked = null;
  }, []);
  const [cursor, setCursor] = useState(resume?.cursor ?? 'diff');
  const [previewAt, setPreviewAt] = useState<'hardest' | 'start'>(resume?.previewAt ?? 'hardest');
  /** Practice loop, in 1-based inclusive measures. */
  const [loop, setLoop] = useState<Loop>(resume?.loop ?? { on: false, start: 1, end: 8 });
  useGamepadKeys();

  /* ── the room, when there is one ──────────────────────────────────────── */

  const vs = useSyncExternalStore(subscribeRoom, roomState);
  const room = vs.k === 'in-room' ? vs.room : null;
  const versus = vs.k !== 'idle';
  const isGuest = room !== null && !room.isHost;
  const selfReady = room?.self?.ready ?? false;
  const present = room?.players.filter((p) => !p.left) ?? [];
  const readyCount = present.filter((p) => p.ready).length;
  const canForceStart =
    !!room?.isHost &&
    selfReady &&
    room.phase === 'lobby' &&
    present.length > readyCount &&
    readyCount >= 2;
  // Guests play at the room's rate; the host's own rate IS the room rate.
  const rate = isGuest ? room.musicRate : settings.musicRate;

  useEffect(() => {
    if (room?.isHost) announceSong(song, settings.musicRate, req.entry);
  }, [room, song, req.entry, settings.musicRate]);
  // Practice looping and a synchronized race are incompatible.
  useEffect(() => {
    if (versus) setLoop((l) => (l.on ? { ...l, on: false } : l));
  }, [versus]);

  /* ── the chart ────────────────────────────────────────────────────────── */

  const charts = useMemo(() => bestChartsPerSlot(song), [song]);
  const slotOf = (chart: PlayRequest['chart']) => {
    const i = charts.indexOf(chart);
    return i >= 0 ? i : difficultySlot(difficultyToString(chart.difficulty));
  };
  const [slot, setSlot] = useState(() => slotOf(req.chart));
  // A room guest gets a new song without remounting.
  useEffect(() => setSlot(slotOf(req.chart)), [req.chart, charts]); // eslint-disable-line react-hooks/exhaustive-deps
  const chart = charts[slot] ?? req.chart;
  const openSettings = () => {
    parked = { song, cursor, previewAt, loop };
    onSettings(chart);
  };

  const [scores] = useState(loadScores);
  const bests = useMemo(
    () => charts.map((c) => (c ? (scores[chartKey(song, c)] ?? null) : null)),
    [charts, scores, song],
  );
  const best = bests[slot];
  const board = useLeaderboard(req.entry ?? null, slot, rate);
  const stats = useChartStats(song, chart);
  const passage = useMemo(() => hardestPassage(stats), [stats]);
  const notes = useMemo(
    () => ({ data: chart.getNoteData(), timing: chart.getTimingData(song.timing) }),
    [song, chart],
  );
  const measures = Math.max(1, Math.ceil(noteRowToBeat(notes.data.lastRow()) / 4));

  // Browsing difficulties shows live on everyone's roster, until ready.
  useEffect(() => {
    if (room && !selfReady) room.sendPick(pickOf(song, chart));
  }, [room, selfReady, song, chart]);
  // Everyone ready: the room asks for the session; hand the chosen chart up.
  const handoff = useRef(() => {});
  handoff.current = () => onStart(chart, null);
  useEffect(() => {
    if (!room) return;
    room.onLoadRequested = () => handoff.current();
    return () => {
      room.onLoadRequested = undefined;
    };
  }, [room]);

  /* ── the preview: the slice the field and the audio both loop ─────────── */

  const loopStart = clamp(1, loop.start, measures);
  const loopEnd = clamp(loopStart, loop.end, measures);
  const practice: PracticeSection | null = loop.on
    ? { startBeat: (loopStart - 1) * 4, endBeat: loopEnd * 4 }
    : null;
  const seconds = (measure: number) => notes.timing.getElapsedTimeFromBeat(measure * 4);
  const previewWindow = practice
    ? { startSeconds: seconds(loopStart - 1), endSeconds: seconds(loopEnd) }
    : previewAt === 'hardest'
      ? passage
      : null;

  useEffect(() => {
    if (!req.encodedAudio) return;
    const start = Math.max(0, (previewWindow?.startSeconds ?? 0) - PRACTICE_LEAD_SECONDS);
    previewEncoded(
      req.entry ? entryUid(req.entry) : song.displayFullTitle || song.musicFile,
      req.encodedAudio,
      song,
      250,
      previewWindow
        ? {
            startSeconds: start,
            lengthSeconds: Math.max(0.5, previewWindow.endSeconds + PRACTICE_TAIL_SECONDS - start),
          }
        : undefined,
      rate,
    );
    return stopPreview;
  }, [req, previewWindow?.startSeconds, previewWindow?.endSeconds, rate]); // eslint-disable-line react-hooks/exhaustive-deps

  const setLoopTo = (start: number, end: number) => setLoop({ on: true, start, end });
  /** Clicking the song map drags whichever loop edge is closer; the first click
   *  starts an eight-measure loop there. */
  const pickMeasure = useCallback(
    (at: number) => {
      const m = clamp(1, Math.floor(notes.timing.getBeatFromElapsedTime(at) / 4) + 1, measures);
      setLoop((l) => {
        if (!l.on) return { on: true, start: m, end: Math.min(measures, m + 7) };
        return Math.abs(m - l.start) <= Math.abs(m - l.end)
          ? { ...l, start: Math.min(m, l.end) }
          : { ...l, end: Math.max(m, l.start) };
      });
    },
    [notes, measures],
  );

  const attract = useMemo(
    () => (settings.bgMode === 'dance' ? buildAttractConfig(song.title, song.timing, chart) : null),
    [settings.bgMode, song, chart],
  );

  /* ── the settings ─────────────────────────────────────────────────────── */

  const d = DEFAULT_PLAY_OPTIONS;
  const speed = settings.scrollValue;
  const range = speedRange(settings.scrollMode);
  const bpm = Math.round(songBpmRange(song).max) || 0;
  const feel = useScrollFeel(bpm);

  const rows: Row[] = [
    {
      id: 'speed',
      label: 'Scroll speed',
      holds: true,
      value: speedLabel(settings),
      adjust: (dir) =>
        update({
          scrollValue: clamp(range.min, +(speed + dir * range.step).toFixed(2), range.max),
        }),
    },
    {
      id: 'speedtype',
      label: 'Speed type',
      value: SPEED_TYPE_NAMES[settings.scrollMode],
      adjust: (dir) =>
        update(withSpeedType(settings, cycle(SCROLL_MODES, settings.scrollMode, dir))),
    },
    {
      id: 'rate',
      label: isGuest ? 'Music rate (set by the host)' : 'Music rate',
      value: `${rate.toFixed(2)}×`,
      changed: rate !== 1,
      disabled: isGuest,
      adjust: (dir) => {
        if (!isGuest) {
          update({ musicRate: clamp(0.5, +(settings.musicRate + dir * 0.05).toFixed(2), 2) });
        }
      },
    },
    {
      id: 'turn',
      label: 'Turn',
      value: sentenceCase(settings.turn),
      changed: settings.turn !== d.turn,
      adjust: (dir) => update({ turn: cycle(TURNS, settings.turn, dir) }),
    },
    {
      id: 'reverse',
      label: 'Scroll direction',
      value: settings.reverse ? 'Reverse' : 'Normal',
      changed: settings.reverse !== d.reverse,
      adjust: () => update({ reverse: !settings.reverse }),
    },
    {
      id: 'skin',
      label: 'Note skin',
      value: SKIN_NAMES[settings.noteSkin],
      changed: settings.noteSkin !== d.noteSkin,
      adjust: (dir) => update({ noteSkin: cycle(NOTE_SKINS, settings.noteSkin, dir) }),
    },
    {
      id: 'background',
      label: 'Background',
      value: sentenceCase(settings.bgMode),
      changed: settings.bgMode !== d.bgMode,
      adjust: (dir) => update({ bgMode: cycle(BG_MODES, settings.bgMode, dir) }),
    },
    {
      id: 'hud',
      label: 'Info on screen',
      // Simply Love draws its own fixed panel.
      disabled: settings.noteSkin !== 'arcade',
      value: sentenceCase(settings.hudDensity),
      changed: settings.hudDensity !== d.hudDensity,
      adjust: (dir) => update({ hudDensity: cycle(HUD_DENSITIES, settings.hudDensity, dir) }),
    },
    {
      id: 'steppad',
      label: 'Step pad',
      // In a race the rival's field is where the pad would go.
      disabled: versus,
      value: settings.stepPad ? 'On' : 'Off',
      changed: settings.stepPad !== d.stepPad,
      adjust: () => update({ stepPad: !settings.stepPad }),
    },
    {
      id: 'preview',
      label: 'Preview',
      value: loop.on ? 'Your loop' : previewAt === 'hardest' ? 'Hardest part' : 'Opening',
      disabled: loop.on,
      adjust: () => setPreviewAt((p) => (p === 'hardest' ? 'start' : 'hardest')),
    },
  ];
  if (!versus) {
    rows.push({
      id: 'practice',
      label: 'Practice loop',
      value: loop.on ? 'On' : 'Off',
      changed: loop.on,
      adjust: () => setLoop((l) => ({ ...l, on: !l.on })),
    });
    if (loop.on) {
      rows.push(
        {
          id: 'loopstart',
          holds: true,
          label: `From measure (${formatTime(seconds(loopStart - 1))})`,
          value: `${loopStart}`,
          adjust: (dir) => setLoopTo(clamp(1, loopStart + dir, loopEnd), loopEnd),
        },
        {
          id: 'loopend',
          holds: true,
          label: `To measure (${formatTime(seconds(loopEnd))})`,
          value: `${loopEnd}`,
          adjust: (dir) => setLoopTo(loopStart, clamp(loopStart, loopEnd + dir, measures)),
        },
      );
    }
  }
  const resetMods = () =>
    update({
      scrollMode: d.scrollMode,
      scrollValue: d.scrollValue,
      turn: d.turn,
      reverse: d.reverse,
      bgMode: d.bgMode,
      noteSkin: d.noteSkin,
      hudDensity: d.hudDensity,
      stepPad: d.stepPad,
      ...(isGuest ? null : { musicRate: d.musicRate }),
    });
  rows.push(
    { id: 'reset', label: 'Reset these settings', once: true, adjust: resetMods },
    {
      id: 'multiplayer',
      label: {
        idle: 'Host a room',
        busy: 'Creating a room',
        error: 'Dismiss room error',
        'in-room': 'Leave room',
      }[vs.k],
      once: true,
      adjust: () => {
        if (vs.k === 'in-room') leaveRoom();
        else if (vs.k === 'error') dismissRoomError();
        else if (vs.k === 'idle') void hostRoom();
      },
    },
  );

  // In a room, leaving this screen would leave the others waiting.
  if (!versus) {
    rows.push({
      id: 'settings',
      label: 'All settings',
      once: true,
      adjust: openSettings,
    });
  }

  // A row can vanish under the cursor (loop off, a room forming).
  const ids = ['diff', ...rows.map((r) => r.id)];
  const at = ids.includes(cursor) ? cursor : 'practice';
  const row = rows.find((r) => r.id === at);
  const cursorRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    cursorRef.current?.scrollIntoView({ block: 'nearest' });
  }, [at]);

  /* ── start, back, keys ────────────────────────────────────────────────── */

  const go = () => {
    if (!versus) onStart(chart, practice);
    else if (room && !selfReady && room.phase === 'lobby' && room.song) {
      room.ready(pickOf(song, chart));
    } else if (canForceStart) forceStartRoom();
  };
  const back = () => {
    if (versus && !room?.isHost) {
      leaveRoom();
      return;
    }
    if (room) clearAnnouncedSong();
    onBack();
  };

  const onKey = (e: KeyboardEvent) => {
    if (e.defaultPrevented) return;
    switch (menuRole(e)) {
      case 'up':
      case 'down': {
        const i = ids.indexOf(at) + (menuRole(e) === 'up' ? -1 : 1);
        if (!e.repeat || ids[i]) setCursor(ids[(i + ids.length) % ids.length]);
        break;
      }
      case 'left':
      case 'right': {
        const dir = menuRole(e) === 'right' ? 1 : -1;
        if (e.repeat && !row?.holds) break;
        if (row) row.adjust(dir);
        else if (!selfReady) setSlot(stepSlot(charts, slot, dir));
        break;
      }
      case 'confirm':
        if (e.repeat) break;
        if (at === 'reset' || at === 'settings') row?.adjust(1);
        else go();
        break;
      case 'back':
        if (!e.repeat) back();
        break;
      default:
        return;
    }
    e.preventDefault();
  };
  const onKeyRef = useRef(onKey);
  onKeyRef.current = onKey;
  useEffect(() => {
    const listener = (e: KeyboardEvent) => onKeyRef.current(e);
    window.addEventListener('keydown', listener);
    return () => window.removeEventListener('keydown', listener);
  }, []);

  /* ── view ─────────────────────────────────────────────────────────────── */

  let startLabel = loop.on ? 'Start practice' : 'Start';
  if (room) {
    startLabel = canForceStart ? 'Start now' : selfReady ? 'Waiting for players' : 'Ready';
  } else if (versus) startLabel = 'Waiting';
  const startDisabled = versus && (!room?.song || (selfReady && !canForceStart));

  let status: string | undefined;
  if (room?.phase === 'lobby') {
    if (canForceStart) status = 'Waiting for players. Press START to begin without them.';
    else if (selfReady) status = 'Waiting for everyone to get ready.';
    else if (present.length < 2) status = 'Waiting for players. Share the code or the link.';
    else status = 'Pick a difficulty, then press START when you’re ready.';
  }

  return (
    <Screen slot={slot}>
      <TitleBar title="Play options" back="Back to songs" onBack={back}>
        {!versus && <Button onClick={openSettings}>All settings</Button>}
      </TitleBar>
      <div className="flex min-h-0 flex-1">
        <div className="flex w-[min(340px,30%)] flex-none flex-col border-r border-line bg-panel py-3">
          <div
            className={`mx-4 mb-3 flex-none rounded-[4px] ${at === 'diff' ? 'outline-2 outline-offset-3 outline-ink' : ''}`}
          >
            <DifficultyLadder
              levels={charts.map((c) => c?.meter ?? null)}
              grades={bests.map((b) => b?.grade ?? null)}
              slot={slot}
              locked={selfReady}
              onPick={(i) => {
                setCursor('diff');
                setSlot(i);
              }}
            />
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto [scrollbar-width:none]">
            {rows.map((r) => (
              <div key={r.id} ref={r.id === at ? cursorRef : undefined}>
                <ValueRow
                  label={r.label}
                  value={r.value}
                  changed={r.changed}
                  disabled={r.disabled}
                  on={r.id === at}
                  onAdjust={r.once ? undefined : r.adjust}
                  onActivate={() => {
                    setCursor(r.id);
                    r.adjust(1);
                  }}
                />
                {r.id === 'speed' && (
                  <div className="px-4 pt-1 pb-3 text-[13px] text-muted">
                    <input
                      type="range"
                      tabIndex={-1}
                      aria-label="Scroll speed"
                      {...range}
                      value={speed}
                      onChange={(e) => update({ scrollValue: Number(e.target.value) })}
                      className="block w-full"
                    />
                    {feel.seconds > 0 && (
                      <>
                        Arrows are on screen for{' '}
                        <span className="font-semibold text-ink">{feel.seconds.toFixed(1)} s</span>,
                        or{' '}
                        <span className="font-semibold text-ink">
                          {feel.beats.toFixed(1)} beats
                        </span>
                      </>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>

        <div className="flex min-w-0 flex-1 flex-col">
          <div className="min-h-0 flex-1">
            <NoteFieldPreview
              noteData={notes.data}
              timing={notes.timing}
              stepsType={chart.stepsType}
              scrollMode={settings.scrollMode}
              scrollValue={speed}
              noteSkin={settings.noteSkin}
              reverse={settings.reverse}
              loopWindow={previewWindow}
              clock={previewPositionSeconds}
              hud
              meta={{
                title: song.displayFullTitle || 'Untitled',
                subtitle: song.artist,
                difficulty: `${DIFF_SLOT_NAMES[slot]} ${chart.meter}`,
              }}
              background={
                settings.bgMode === 'off' || settings.bgMode === 'dance'
                  ? null
                  : (req.backgroundFile ?? null)
              }
              bgDim={settings.bgMode === 'full' || settings.bgMode === 'dance' ? 0.25 : 0.6}
              mediaRate={rate}
              attract={attract}
            />
          </div>
          <div className="flex-none border-t border-line px-4 py-3">
            <Heading right={versus ? undefined : 'Click to practice a section'}>
              {practice
                ? `Practicing measures ${loopStart} to ${loopEnd}`
                : previewWindow
                  ? 'Previewing the hardest part'
                  : 'Previewing the opening'}
            </Heading>
            <div className="mt-2">
              <DensityGraph
                stats={stats}
                height={60}
                window={previewWindow}
                position={previewPositionSeconds}
                onPick={versus ? undefined : pickMeasure}
              />
            </div>
          </div>
        </div>

        <div className="flex w-[min(300px,24%)] flex-none flex-col gap-4 border-l border-line bg-panel p-4">
          <div>
            <div className="line-clamp-3 text-[19px] leading-[1.2] font-bold">
              {song.displayFullTitle || 'Untitled'}
            </div>
            <div className="truncate text-muted">{song.artist}</div>
            <div className="flex gap-3 text-[13px] text-muted">
              {bpm > 0 && <span>{bpm} BPM</span>}
              {stats && <span>{formatTime(stats.lengthSeconds)}</span>}
              {stats && <span>peak {stats.peakNps.toFixed(1)} notes/s</span>}
            </div>
          </div>
          <BestPair
            best={best}
            world={typeof board === 'string' ? null : (board.rows[0] ?? null)}
            rate={rate}
          />
          {stats && <ChartTally stats={stats} />}
          <span className="flex-1" />
          <Button
            primary
            tabIndex={-1}
            onClick={go}
            disabled={startDisabled}
            className="h-[36px]! text-[15px]"
          >
            {startLabel}
          </Button>
        </div>
      </div>

      <PartyBar status={status} />
      <KeyLegend
        actions={{
          updown: 'Setting',
          leftright: row?.once ? row.label : 'Change',
          start: at === 'reset' ? 'Reset' : at === 'settings' ? 'Open settings' : startLabel,
          select: room?.isHost ? 'Back (room stays open)' : versus ? 'Leave room' : 'Back to songs',
        }}
      />
    </Screen>
  );
}
