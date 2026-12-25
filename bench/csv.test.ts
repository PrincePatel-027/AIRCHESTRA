import { describe, expect, it } from 'vitest';

import type {
  ControlChange,
  HitLog,
  VisionStats,
} from '../src/contracts/types';
import { createCollector, modeFromSearch, type BenchBus } from './collector';
import { CSV_COLUMNS, toCsv } from './csv';

// Fake bus: stands in for the L1 stub. This checks the CSV writer's own logic, not L1 behaviour.
function fakeBus() {
  const hs = new Map<string, ((e: never) => void)[]>();
  const b = {
    on(k: string, fn: (e: never) => void) {
      hs.set(k, [...(hs.get(k) ?? []), fn]);
      return () =>
        hs.set(
          k,
          (hs.get(k) ?? []).filter((f) => f !== fn),
        );
    },
  } as unknown as BenchBus;
  const emit = (k: string, e: unknown) =>
    (hs.get(k) ?? []).forEach((f) => f(e as never));
  return { b, emit };
}

const hit: HitLog = {
  noteId: 'n1',
  instrument: 'tabla',
  note: 60,
  predict: true,
  predictedTime: 1.25,
  predictedStart: 1.3,
  reactiveTime: 1.31,
  confirmedTime: 1.28,
  outcome: 'hit',
};
const stats: VisionStats = {
  fps: 30,
  trackMs: 8.5,
  timeSource: 'captureTime',
  predict: true,
};
const latency = () => ({ outputLatency: 0.02, baseLatency: 0.01 });

describe('bench CSV', () => {
  it('writes hit and stats rows with separate outputLatency and baseLatency columns', () => {
    const { b, emit } = fakeBus();
    let t = 10;
    const c = createCollector(b, () => t++, latency, 'predict-on');
    emit('hit:log', hit);
    emit('vision:stats', stats);
    const lines = c.csv().trimEnd().split('\n');
    const col = (name: (typeof CSV_COLUMNS)[number]) =>
      CSV_COLUMNS.indexOf(name);
    expect(lines[0]).toBe(CSV_COLUMNS.join(','));
    expect(lines).toHaveLength(3);
    const h = lines[1]!.split(',');
    expect(h[col('rowType')]).toBe('hit');
    expect(h[col('mode')]).toBe('predict-on');
    expect(h[col('outputLatency')]).toBe('0.02');
    expect(h[col('baseLatency')]).toBe('0.01');
    expect(h[col('predictedStart')]).toBe('1.3');
    expect(h[col('outcome')]).toBe('hit');
    const s = lines[2]!.split(',');
    expect(s[col('rowType')]).toBe('stats');
    expect(s[col('fps')]).toBe('30');
    expect(s[col('outcome')]).toBe(''); // no hit fields on a stats row
  });

  it('leaves absent optional fields (ghost rows) and NaN latencies empty, never 0', () => {
    const ghost: HitLog = {
      instrument: 'keys',
      note: 60,
      predict: true,
      predictedTime: 2,
      predictedStart: 2,
      outcome: 'ghost',
    };
    const csv = toCsv([
      {
        rowType: 'hit',
        ctxTime: 1,
        mode: 'predict-on',
        latency: { outputLatency: NaN, baseLatency: 0.01 },
        hit: ghost,
      },
    ]);
    const cells = csv.split('\n')[1]!.split(',');
    expect(cells[CSV_COLUMNS.indexOf('outputLatency')]).toBe('');
    expect(cells[CSV_COLUMNS.indexOf('reactiveTime')]).toBe('');
    expect(cells[CSV_COLUMNS.indexOf('confirmedTime')]).toBe('');
  });

  it('continuous (theremin) runs record control rows and ignore hit:log', () => {
    const { b, emit } = fakeBus();
    const c = createCollector(b, () => 5, latency, 'continuous');
    const ctl: ControlChange = {
      instrument: 'theremin',
      param: 'volume',
      value: 0.4,
      time: 5,
    };
    emit('hit:log', hit);
    emit('control', ctl);
    expect(c.rows().map((r) => r.rowType)).toEqual(['control']);
    const cells = c.csv().split('\n')[1]!.split(',');
    expect(cells[CSV_COLUMNS.indexOf('param')]).toBe('volume');
    expect(cells[CSV_COLUMNS.indexOf('mode')]).toBe('continuous');
  });

  it('stop() detaches the listeners', () => {
    const { b, emit } = fakeBus();
    const c = createCollector(b, () => 1, latency, 'predict-off');
    c.stop();
    emit('hit:log', hit);
    expect(c.rows()).toHaveLength(0);
  });

  it('quotes cells containing commas', () => {
    const odd = { ...hit, noteId: 'a,"b"' };
    const csv = toCsv([
      {
        rowType: 'hit',
        ctxTime: 1,
        mode: 'predict-off',
        latency: latency(),
        hit: odd,
      },
    ]);
    expect(csv).toContain('"a,""b"""');
  });

  it('reads the arm from the ?predict flag', () => {
    expect(modeFromSearch('?bench&predict=0')).toBe('predict-off');
    expect(modeFromSearch('?bench')).toBe('predict-on');
  });
});
