/**
 * Layer 2b — Discrete event extraction.
 *
 * Receives every hap from the engine's global defaultOutput tap (see
 * engine.ts for why that captures everything), normalizes it into a
 * JSON-serializable TriggerEvent, and holds it until its audio deadline so
 * visuals fire when the sound actually plays, not when it is scheduled
 * (the scheduler runs ~a lookahead window ahead of the audio clock).
 */
import { noteToMidi } from '@strudel/core';
import type { Hap } from '@strudel/core';
import { getAudioContext } from '@strudel/webaudio';

/** JSON-serializable primitive subset we keep from hap params. */
export type ParamValue = number | string | boolean | null;

export interface TriggerEvent {
  /** absolute AudioContext time (s) the hap sounds */
  time: number;
  /** seconds between scheduling and onset, as given by the scheduler */
  deadline: number;
  /** event duration in seconds */
  duration: number;
  cps: number;
  /** sound/sample name (`s`), falling back to synth default */
  sound: string;
  /** raw note value if present (string like "c3" or midi number) */
  note: string | number | null;
  /** normalized pitch 0..1 (midi/127) when derivable, else null */
  pitch: number | null;
  gain: number;
  pan: number | null;
  /** every other serializable param present on the hap value */
  params: Record<string, ParamValue>;
  /**
   * character-offset ranges into the evaluated source code, as attached by
   * the mini-notation parser / transpiler (`withLoc` in core/pattern.mjs);
   * used for editor beat-glow highlighting
   */
  locations: { start: number; end: number }[];
}

const CORE_KEYS = new Set(['s', 'note', 'n', 'gain', 'pan']);

function toPitch(note: unknown, n: unknown): number | null {
  let midi: number | null = null;
  if (typeof note === 'number') midi = note;
  else if (typeof note === 'string') {
    try {
      midi = noteToMidi(note);
    } catch {
      midi = null;
    }
  } else if (typeof n === 'number') {
    midi = 36 + (n % 48); // sample index → arbitrary but stable pitch
  }
  return midi == null ? null : Math.min(1, Math.max(0, midi / 127));
}

export function hapToEvent(hap: Hap, deadline: number, duration: number, cps: number, t: number): TriggerEvent | null {
  // Mirror hap2value's expectation without calling ensureObjectValue(),
  // which throws on primitive values (core/hap.mjs:164-172). A primitive
  // here would have failed audio output anyway; skip it.
  const value = hap.value;
  if (typeof value !== 'object' || value === null) return null;

  const params: Record<string, ParamValue> = {};
  for (const [k, v] of Object.entries(value)) {
    if (CORE_KEYS.has(k)) continue;
    if (v === null || typeof v === 'number' || typeof v === 'string' || typeof v === 'boolean') {
      params[k] = v;
    }
  }

  const note = typeof value.note === 'number' || typeof value.note === 'string' ? value.note : null;

  // normalize hap.context.locations — entries are {start, end} where the
  // bounds are character offsets (numbers) per core/pattern.mjs withLoc
  const locations: { start: number; end: number }[] = [];
  const rawLocs = hap.context?.locations;
  if (Array.isArray(rawLocs)) {
    for (const loc of rawLocs) {
      const start = typeof loc?.start === 'number' ? loc.start : loc?.start?.offset;
      const end = typeof loc?.end === 'number' ? loc.end : loc?.end?.offset;
      if (typeof start === 'number' && typeof end === 'number' && end > start) {
        locations.push({ start, end });
      }
    }
  }

  return {
    time: t,
    deadline,
    duration,
    cps,
    sound: typeof value.s === 'string' ? value.s : 'synth',
    note,
    pitch: toPitch(value.note, value.n),
    gain: typeof value.gain === 'number' ? value.gain : 1,
    pan: typeof value.pan === 'number' ? value.pan : null,
    params,
    locations,
  };
}

/** Queue that releases events once the audio clock reaches their onset. */
export class TriggerQueue {
  private pending: TriggerEvent[] = [];

  push(hap: Hap, deadline: number, duration: number, cps: number, t: number): void {
    const event = hapToEvent(hap, deadline, duration, cps, t);
    if (event) this.pending.push(event);
  }

  /** Events whose onset time has arrived (within `slop` seconds early). */
  drainDue(slop = 0.012): TriggerEvent[] {
    if (this.pending.length === 0) return [];
    let now: number;
    try {
      now = getAudioContext().currentTime;
    } catch {
      return [];
    }
    const due: TriggerEvent[] = [];
    this.pending = this.pending.filter((e) => {
      if (e.time <= now + slop) {
        due.push(e);
        return false;
      }
      return true;
    });
    return due;
  }

  clear(): void {
    this.pending = [];
  }
}
