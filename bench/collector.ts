import { bus } from '../src/contracts/bus';
import {
  toCsv,
  type BenchMode,
  type BenchRow,
  type LatencyColumns,
} from './csv';

/** The only bus surface the collector needs; `bus` satisfies it, tests pass a fake. */
export type BenchBus = Pick<typeof bus, 'on'>;

export type Collector = {
  rows(): readonly BenchRow[];
  csv(): string;
  stop(): void;
};

/** Records every vision:stats row. A discrete run (predict-on/off) adds every hit:log row.
 *  A continuous run (theremin) adds the theremin's note:on, note:off, note:bend and control rows, each with its own
 *  event time, and records no hit rows: hit:log in a theremin run would be a strike metric it must not have.
 *  Only theremin events are kept: note:off carries no instrument, so an off is kept only when its id matches a
 *  theremin note:on seen in this run (an off for any other note, e.g. loop playback, is not this run's data).
 *  A bend is kept whenever its instrument is theremin, even with no matching note:on, so an orphan bend stays visible. */
export function createCollector(
  b: BenchBus,
  now: () => number,
  latency: () => LatencyColumns,
  mode: BenchMode,
): Collector {
  const rows: BenchRow[] = [];
  const offs = [
    b.on('vision:stats', (stats) => {
      rows.push({
        rowType: 'stats',
        ctxTime: now(),
        mode,
        latency: latency(),
        stats,
      });
    }),
  ];
  if (mode === 'continuous') {
    const sounding = new Set<string>(); // theremin note ids with a note:on and no note:off yet
    offs.push(
      b.on('note:on', (on) => {
        if (on.instrument !== 'theremin') return;
        sounding.add(on.id);
        rows.push({
          rowType: 'note-on',
          ctxTime: now(),
          mode,
          latency: latency(),
          on,
        });
      }),
      b.on('note:off', (off) => {
        if (!sounding.delete(off.id)) return;
        rows.push({
          rowType: 'note-off',
          ctxTime: now(),
          mode,
          latency: latency(),
          off,
          instrument: 'theremin',
        });
      }),
      b.on('note:bend', (bend) => {
        if (bend.instrument !== 'theremin') return;
        rows.push({
          rowType: 'bend',
          ctxTime: now(),
          mode,
          latency: latency(),
          bend,
        });
      }),
      b.on('control', (control) => {
        if (control.instrument !== 'theremin') return;
        rows.push({
          rowType: 'control',
          ctxTime: now(),
          mode,
          latency: latency(),
          control,
        });
      }),
    );
  } else {
    offs.push(
      b.on('hit:log', (hit) => {
        rows.push({
          rowType: 'hit',
          ctxTime: now(),
          mode,
          latency: latency(),
          hit,
        });
      }),
    );
  }
  return {
    rows: () => rows,
    csv: () => toCsv(rows),
    stop: () => offs.forEach((off) => off()),
  };
}

/** Mode from the run's URL. `?bench=continuous` is the theremin run (explicit run metadata, set by whoever starts the
 *  run; the theremin has no predictor, so it wins over ?predict). Otherwise the ?predict flag already defined by the
 *  contract: ?predict=0 is the off arm, anything else on. */
export function modeFromSearch(search: string): BenchMode {
  const q = new URLSearchParams(search);
  if (q.get('bench') === 'continuous') return 'continuous';
  return q.get('predict') === '0' ? 'predict-off' : 'predict-on';
}

/** Starts collecting for `?bench` (TECH_SPEC A9.6). bench/index.ts wraps it in the contracted startBench(ctx).
 *  Returns a function that stops collecting and downloads the CSV. */
export function startCapture(
  ctx: BaseAudioContext & { outputLatency?: number },
  mode?: BenchMode,
): () => void {
  const runMode = mode ?? modeFromSearch(location.search);
  const c = createCollector(
    bus,
    () => ctx.currentTime,
    () => ({
      outputLatency: ctx.outputLatency ?? NaN,
      baseLatency: (ctx as AudioContext).baseLatency ?? NaN,
    }),
    runMode,
  );
  return () => {
    c.stop();
    const url = URL.createObjectURL(new Blob([c.csv()], { type: 'text/csv' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `bench-${runMode}-${Date.now()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };
}
