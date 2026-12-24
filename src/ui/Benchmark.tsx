/**
 * The performance test (Settings → Display): runs bench/runner.ts on a
 * full-window canvas and reports frame times. `?bench=auto` starts it straight
 * away, for automated runs.
 */
import { useEffect, useRef, useState } from 'react';
import {
  BENCH_SCENARIOS,
  runBenchmark,
  type BenchProgress,
  type BenchResult,
  type ScenarioResult,
} from '../bench/runner';
import { Button, Screen } from './kit';
import { useMenuNav } from './useMenuNav';

type Phase = 'idle' | 'running' | 'done' | 'error';

function fmt(n: number, digits = 1): string {
  return Number.isFinite(n) ? n.toFixed(digits) : '—';
}

/** How many of this scenario's frames fit one display-refresh interval, by the
 *  binding per-frame cost: real GPU time where measured, else the CPU draw. */
function headroom(s: ScenarioResult, refreshMs: number): number {
  const cost = s.gpuMs ? Math.max(s.gpuMs.avg, s.drawCpuMs.avg) : s.drawCpuMs.avg;
  return cost > 0 ? refreshMs / cost : 0;
}

const COLUMNS = ['', 'FPS', 'Frame p95', 'Missed', 'GPU', 'GPU p95', 'CPU', 'Headroom'];

function ResultsTable({ result }: { result: BenchResult }) {
  const refreshMs = 1000 / result.refreshHz;
  return (
    <table className="w-full text-[14px]">
      <thead>
        <tr className="text-right text-muted">
          {COLUMNS.map((c) => (
            <th key={c} className="px-2 py-1 font-medium">
              {c}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {result.scenarios.map((s) => (
          <tr key={s.id} className="border-t border-line text-right">
            <td className="px-2 py-1.5 text-left">
              {s.label}
              {s.skipped && <span className="text-warn"> (skipped: {s.skipped})</span>}
            </td>
            {!s.skipped &&
              [
                fmt(s.fps, 0),
                `${fmt(s.frameMs.p95)} ms`,
                `${fmt(s.missedPct)}%`,
                s.gpuMs ? `${fmt(s.gpuMs.avg, 2)} ms` : '–',
                s.gpuMs ? `${fmt(s.gpuMs.p95, 2)} ms` : '–',
                `${fmt(s.drawCpuMs.avg, 2)} ms`,
                `${fmt(headroom(s, refreshMs), 0)}×`,
              ].map((cell, i) => (
                <td
                  key={i}
                  className={`px-2 font-bold ${i === 2 && s.missedPct > 2 ? 'text-warn' : ''}`}
                >
                  {cell}
                </td>
              ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function Benchmark({ onBack }: { onBack: () => void }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const [phase, setPhase] = useState<Phase>('idle');
  const [progress, setProgress] = useState<BenchProgress | null>(null);
  const [result, setResult] = useState<BenchResult | null>(null);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  useMenuNav(onBack);

  const run = async () => {
    const container = containerRef.current;
    if (!container || phase === 'running') return;
    abortRef.current?.abort();
    const abort = new AbortController();
    abortRef.current = abort;
    setPhase('running');
    setResult(null);
    setProgress(null);
    setError('');
    try {
      // ?only=<substring> narrows the suite; ?secs=<n> overrides the measured
      // window per scenario (a longer window gives a stabler p99/max tail).
      const params = new URLSearchParams(location.search);
      const only = params.get('only');
      const secs = Number(params.get('secs'));
      let scenarios = only ? BENCH_SCENARIOS.filter((s) => s.id.includes(only)) : BENCH_SCENARIOS;
      if (Number.isFinite(secs) && secs > 0)
        scenarios = scenarios.map((s) => ({ ...s, seconds: secs }));
      const r = await runBenchmark({
        container,
        signal: abort.signal,
        onProgress: setProgress,
        scenarios,
      });
      setResult(r);
      setPhase('done');
      // Automation + easy sharing: full results on the console and window.
      (window as unknown as { __benchResult?: BenchResult }).__benchResult = r;
      console.log('[bench]', JSON.stringify(r));
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      setError(err instanceof Error ? err.message : String(err));
      setPhase('error');
    }
  };

  // Cancel a live run when the screen unmounts; ?bench=auto starts one.
  const runRef = useRef(run);
  runRef.current = run;
  useEffect(() => {
    if (new URLSearchParams(location.search).get('bench') === 'auto') void runRef.current();
    return () => abortRef.current?.abort();
  }, []);

  const copy = async () => {
    if (!result) return;
    try {
      await navigator.clipboard.writeText(JSON.stringify(result, null, 2));
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard unavailable (permissions) — the console has the same JSON.
    }
  };

  return (
    <>
      {/* The runner creates its canvases in here, at the window's real size. */}
      <div ref={containerRef} className="fixed inset-0 bg-void" />

      {phase === 'running' ? (
        // Opaque and a fixed size, so updating the text never repaints the field.
        <div className="fixed top-4 right-4 w-[210px] bg-panel p-4 font-display text-[14px] text-ink">
          <div className="text-muted">
            Test {(progress?.scenarioIndex ?? 0) + 1} of {progress?.scenarioCount ?? '–'}
          </div>
          <div className="truncate font-bold">{progress?.label ?? 'Getting ready'}</div>
          <div className="font-bold text-[19px]">{fmt(progress?.liveFps ?? 0, 0)} fps</div>
          <Button
            className="mt-3 w-full"
            onClick={() => {
              abortRef.current?.abort();
              setPhase('idle');
            }}
          >
            Cancel
          </Button>
        </div>
      ) : (
        <Screen className="items-center justify-center">
          <div className="flex max-h-full w-[756px] flex-col gap-4 overflow-y-auto bg-panel p-6">
            <div className="font-bold text-[22px] leading-none">Performance test</div>
            {phase === 'idle' && (
              <p className="max-w-[448px] text-[14px] text-muted">
                Plays a few very busy charts full screen and measures how smoothly this device draws
                them. Takes about 40 seconds.
              </p>
            )}
            {phase === 'error' && <p className="text-[14px] text-warn">The test failed: {error}</p>}
            {phase === 'done' && result && (
              <>
                <div className="text-muted">
                  {result.device.webglRenderer ?? 'Unknown GPU'}, {fmt(result.refreshHz, 0)} Hz,{' '}
                  {result.view.width}×{result.view.height} at {result.view.dpr}×
                </div>
                <ResultsTable result={result} />
                <p className="text-muted">
                  Headroom is how many of these frames would fit into one refresh of your display.
                </p>
              </>
            )}
            <div className="flex gap-3">
              <Button primary onClick={() => void run()}>
                {phase === 'done' ? 'Run again' : 'Start'}
              </Button>
              {phase === 'done' && (
                <Button onClick={() => void copy()}>{copied ? 'Copied' : 'Copy as JSON'}</Button>
              )}
              <Button onClick={onBack}>Back to settings</Button>
            </div>
          </div>
        </Screen>
      )}
    </>
  );
}
