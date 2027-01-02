import { describe, expect, it } from 'vitest';

import type {
  ControlChange,
  HitLog,
  NoteEvent,
  NoteOff,
  PitchBend,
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
      time: 4.97,
    };
    emit('hit:log', hit);
    emit('control', ctl);
    expect(c.rows().map((r) => r.rowType)).toEqual(['control']);
    const cells = c.csv().split('\n')[1]!.split(',');
    expect(cells[CSV_COLUMNS.indexOf('param')]).toBe('volume');
    expect(cells[CSV_COLUMNS.indexOf('mode')]).toBe('continuous');
    expect(cells[CSV_COLUMNS.indexOf('eventTime')]).toBe('4.97');
  });

  // T-L7-01 / T-L7-05: pitch (note:on + bends), volume (control) and hand loss (note:off time) must reach the CSV.
  it('continuous runs record theremin note:on, note:bend and note:off with their event times', () => {
    const { b, emit } = fakeBus();
    let t = 20;
    const c = createCollector(b, () => t++, latency, 'continuous');
    const on: NoteEvent = {
      id: 'th1',
      instrument: 'theremin',
      note: 60,
      velocity: 0.8,
      time: 19.9,
      source: 'gesture',
    };
    const bend: PitchBend = {
      instrument: 'theremin',
      noteId: 'th1',
      semitones: -3.25,
      time: 19.933,
    };
    const off: NoteOff = { id: 'th1', time: 20.1 };
    emit('note:on', on);
    emit('note:bend', bend);
    emit('note:off', off);
    expect(c.rows().map((r) => r.rowType)).toEqual([
      'note-on',
      'bend',
      'note-off',
    ]);
    const lines = c.csv().trimEnd().split('\n').slice(1);
    const at = (line: string, name: (typeof CSV_COLUMNS)[number]) =>
      line.split(',')[CSV_COLUMNS.indexOf(name)];
    expect(at(lines[0]!, 'noteId')).toBe('th1');
    expect(at(lines[0]!, 'note')).toBe('60');
    expect(at(lines[0]!, 'velocity')).toBe('0.8');
    expect(at(lines[0]!, 'source')).toBe('gesture');
    expect(at(lines[0]!, 'eventTime')).toBe('19.9');
    expect(at(lines[1]!, 'semitones')).toBe('-3.25');
    expect(at(lines[1]!, 'noteId')).toBe('th1');
    expect(at(lines[1]!, 'eventTime')).toBe('19.933');
    expect(at(lines[2]!, 'rowType')).toBe('note-off');
    expect(at(lines[2]!, 'instrument')).toBe('theremin');
    expect(at(lines[2]!, 'eventTime')).toBe('20.1');
    for (const l of lines) {
      expect(at(l, 'outcome')).toBe(''); // no strike metric on a continuous row
      expect(at(l, 'predictedTime')).toBe('');
    }
  });

  it('continuous runs keep only theremin events: other instruments and offs with no theremin on are dropped', () => {
    const { b, emit } = fakeBus();
    const c = createCollector(b, () => 1, latency, 'continuous');
    emit('note:on', {
      id: 'k1',
      instrument: 'keys',
      note: 64,
      velocity: 1,
      time: 1,
      source: 'loop',
    } satisfies NoteEvent);
    emit('note:off', { id: 'k1', time: 1.2 } satisfies NoteOff); // off for a keys note
    emit('note:off', { id: 'never-on', time: 1.3 } satisfies NoteOff); // off with no on
    emit('note:bend', {
      instrument: 'sitar',
      noteId: 's1',
      semitones: 1,
      time: 1,
    } satisfies PitchBend);
    emit('control', {
      instrument: 'keys',
      param: 'volume',
      value: 0.5,
      time: 1,
    } satisfies ControlChange);
    expect(c.rows()).toHaveLength(0);
  });

  it('continuous runs keep an orphan theremin bend (no note:on) and a bend with no noteId, and one off per on', () => {
    const { b, emit } = fakeBus();
    const c = createCollector(b, () => 1, latency, 'continuous');
    emit('note:bend', {
      instrument: 'theremin',
      noteId: 'ghost',
      semitones: 2,
      time: 1,
    } satisfies PitchBend);
    emit('note:bend', {
      instrument: 'theremin',
      semitones: 1.5,
      time: 1.01,
    } satisfies PitchBend);
    emit('note:on', {
      id: 'th2',
      instrument: 'theremin',
      note: 60,
      velocity: 0.8,
      time: 1.02,
      source: 'gesture',
    } satisfies NoteEvent);
    emit('note:off', { id: 'th2', time: 1.5 } satisfies NoteOff);
    emit('note:off', { id: 'th2', time: 1.6 } satisfies NoteOff); // repeated off
    expect(c.rows().map((r) => r.rowType)).toEqual([
      'bend',
      'bend',
      'note-on',
      'note-off',
    ]);
    const second = c.csv().split('\n')[2]!.split(',');
    expect(second[CSV_COLUMNS.indexOf('noteId')]).toBe(''); // every sounding note
    expect(second[CSV_COLUMNS.indexOf('semitones')]).toBe('1.5');
  });

  it('discrete runs ignore note:on, note:off, note:bend and control', () => {
    const { b, emit } = fakeBus();
    const c = createCollector(b, () => 1, latency, 'predict-on');
    emit('note:on', {
      id: 'th1',
      instrument: 'theremin',
      note: 60,
      velocity: 0.8,
      time: 1,
      source: 'gesture',
    } satisfies NoteEvent);
    emit('note:off', { id: 'th1', time: 2 } satisfies NoteOff);
    emit('control', {
      instrument: 'theremin',
      param: 'volume',
      value: 0.5,
      time: 1,
    } satisfies ControlChange);
    expect(c.rows()).toHaveLength(0);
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

  it('?bench=continuous selects the continuous (theremin) run, whatever ?predict says', () => {
    expect(modeFromSearch('?bench=continuous')).toBe('continuous');
    expect(modeFromSearch('?bench=continuous&predict=0')).toBe('continuous');
    expect(modeFromSearch('?predict=1&bench=continuous')).toBe('continuous');
    expect(modeFromSearch('?bench=on')).toBe('predict-on');
  });
});
