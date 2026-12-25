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

/** Records every hit:log and vision:stats row, plus control rows when mode is 'continuous' (theremin).
 *  A continuous run records no hit rows: hit:log from a theremin run would be a strike metric it must not have. */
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
    offs.push(
      b.on('control', (control) => {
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

/** Mode from the ?predict flag already defined by the contract: ?predict=0 is the off arm, anything else on. */
export function modeFromSearch(search: string): BenchMode {
  return new URLSearchParams(search).get('predict') === '0'
    ? 'predict-off'
    : 'predict-on';
}

/** Entry point for `?bench` (TECH_SPEC A9.6). Not called from anywhere yet: wiring it in src/main.ts is Prince's
 *  change (L7 may not edit that file). Returns a function that stops collecting and downloads the CSV. */
export function startBench(
  ctx: BaseAudioContext & { outputLatency?: number },
  mode?: BenchMode,
): () => void {
  const c = createCollector(
    bus,
    () => ctx.currentTime,
    () => ({
      outputLatency: ctx.outputLatency ?? NaN,
      baseLatency: (ctx as AudioContext).baseLatency ?? NaN,
    }),
    mode ?? modeFromSearch(location.search),
  );
  return () => {
    c.stop();
    const url = URL.createObjectURL(new Blob([c.csv()], { type: 'text/csv' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `bench-${Date.now()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };
}
