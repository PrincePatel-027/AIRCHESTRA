import type {
  ControlChange,
  HitLog,
  NoteEvent,
  NoteOff,
  PitchBend,
  VisionStats,
} from '../src/contracts/types';

/** Which arm a run belongs to. 'continuous' is for theremin: no predictor, no hit rows (TECH_SPEC A14.4).
 *  A continuous run records the theremin's note:on, note:off, note:bend and control rows instead
 *  (TECH_SPEC A6.7, INSTRUMENTS A4.6, TEST_MATRIX T-L7-01/T-L7-05). */
export type BenchMode = 'predict-on' | 'predict-off' | 'continuous';

export type LatencyColumns = {
  outputLatency: number; // ctx.outputLatency, seconds (NaN/undefined from the browser becomes an empty cell)
  baseLatency: number; // ctx.baseLatency, seconds. A separate column, never summed with outputLatency.
};

export type BenchRow =
  | {
      rowType: 'hit';
      ctxTime: number;
      mode: BenchMode;
      latency: LatencyColumns;
      hit: HitLog;
    }
  | {
      rowType: 'stats';
      ctxTime: number;
      mode: BenchMode;
      latency: LatencyColumns;
      stats: VisionStats;
    }
  | {
      rowType: 'control';
      ctxTime: number;
      mode: BenchMode;
      latency: LatencyColumns;
      control: ControlChange;
    }
  | {
      rowType: 'note-on';
      ctxTime: number;
      mode: BenchMode;
      latency: LatencyColumns;
      on: NoteEvent;
    }
  | {
      rowType: 'note-off';
      ctxTime: number;
      mode: BenchMode;
      latency: LatencyColumns;
      off: NoteOff;
      instrument: NoteEvent['instrument']; // from the note:on with the same id; NoteOff carries no instrument
    }
  | {
      rowType: 'bend';
      ctxTime: number;
      mode: BenchMode;
      latency: LatencyColumns;
      bend: PitchBend;
    };

export const CSV_COLUMNS = [
  'rowType',
  'ctxTime',
  'mode',
  'outputLatency',
  'baseLatency',
  'instrument',
  'noteId',
  'note',
  'predict',
  'outcome',
  'predictedTime',
  'predictedStart',
  'reactiveTime',
  'confirmedTime',
  'fps',
  'trackMs',
  'timeSource',
  'param',
  'value',
  'eventTime', // the event's own `time` (note:on/off/bend, control): frame time, which hand-loss checks need
  'velocity',
  'semitones',
  'source',
] as const;

type Cell = string | number | boolean | undefined;

function cell(v: Cell): string {
  if (v === undefined) return '';
  if (typeof v === 'number') return Number.isFinite(v) ? String(v) : '';
  const s = String(v);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function rowCells(r: BenchRow): Record<(typeof CSV_COLUMNS)[number], Cell> {
  const base = {
    rowType: r.rowType,
    ctxTime: r.ctxTime,
    mode: r.mode,
    outputLatency: r.latency.outputLatency,
    baseLatency: r.latency.baseLatency,
  };
  const empty = {
    instrument: undefined,
    noteId: undefined,
    note: undefined,
    predict: undefined,
    outcome: undefined,
    predictedTime: undefined,
    predictedStart: undefined,
    reactiveTime: undefined,
    confirmedTime: undefined,
    fps: undefined,
    trackMs: undefined,
    timeSource: undefined,
    param: undefined,
    value: undefined,
    eventTime: undefined,
    velocity: undefined,
    semitones: undefined,
    source: undefined,
  };
  if (r.rowType === 'hit') {
    const h = r.hit;
    return {
      ...empty,
      ...base,
      instrument: h.instrument,
      noteId: h.noteId,
      note: h.note,
      predict: h.predict,
      outcome: h.outcome,
      predictedTime: h.predictedTime,
      predictedStart: h.predictedStart,
      reactiveTime: h.reactiveTime,
      confirmedTime: h.confirmedTime,
    };
  }
  if (r.rowType === 'stats') {
    const s = r.stats;
    return {
      ...empty,
      ...base,
      predict: s.predict,
      fps: s.fps,
      trackMs: s.trackMs,
      timeSource: s.timeSource,
    };
  }
  if (r.rowType === 'note-on') {
    const n = r.on;
    return {
      ...empty,
      ...base,
      instrument: n.instrument,
      noteId: n.id,
      note: n.note,
      eventTime: n.time,
      velocity: n.velocity,
      source: n.source,
    };
  }
  if (r.rowType === 'note-off') {
    return {
      ...empty,
      ...base,
      instrument: r.instrument,
      noteId: r.off.id,
      eventTime: r.off.time,
    };
  }
  if (r.rowType === 'bend') {
    const b = r.bend;
    return {
      ...empty,
      ...base,
      instrument: b.instrument,
      noteId: b.noteId, // empty = every sounding note of the instrument
      semitones: b.semitones,
      eventTime: b.time,
    };
  }
  const c = r.control;
  return {
    ...empty,
    ...base,
    instrument: c.instrument,
    param: c.param,
    value: c.value,
    eventTime: c.time,
  };
}

/** One CSV per run: header, then one line per row, CRLF-free ('\n'), trailing newline. Absent values are empty cells. */
export function toCsv(rows: readonly BenchRow[]): string {
  const lines = [CSV_COLUMNS.join(',')];
  for (const r of rows) {
    const cells = rowCells(r);
    lines.push(CSV_COLUMNS.map((c) => cell(cells[c])).join(','));
  }
  return lines.join('\n') + '\n';
}
