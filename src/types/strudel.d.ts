/**
 * Minimal type shims for the strudel packages (no types are published).
 *
 * Declarations mirror the REAL exports found in the installed sources:
 * - @strudel/codemirror/codemirror.mjs           (StrudelMirror)
 * - @strudel/core/repl.mjs + util.mjs            (repl options, noteToMidi, evalScope, setTime)
 * - @strudel/webaudio/webaudio.mjs               (webaudioOutput, initAudioOnFirstClick, registerSynthSounds)
 * - superdough (re-exported by @strudel/webaudio) (getAudioContext, getSuperdoughAudioController, samples)
 * - @strudel/transpiler                          (transpiler)
 * - @strudel/mini                                (miniAllStrings)
 */

declare module '@strudel/core' {
  /** A Strudel hap (event) as delivered to scheduler outputs. */
  export interface Hap {
    value: Record<string, unknown>;
    duration: number;
    whole?: { begin: { valueOf(): number }; end: { valueOf(): number } };
    part: { begin: { valueOf(): number }; end: { valueOf(): number } };
    context: Record<string, unknown>;
    hasOnset(): boolean;
  }

  /**
   * Scheduler output signature (core/repl.mjs getTrigger -> defaultOutput):
   * (hap, deadline, durationSeconds, cps, targetTimeAbsolute)
   */
  export type SchedulerOutput = (
    hap: Hap,
    deadline: number,
    duration: number,
    cps: number,
    t: number,
  ) => Promise<unknown> | unknown;

  export interface ReplInstance {
    scheduler: { now(): number; cps: number; started: boolean };
    evaluate(code: string, autoplay?: boolean): Promise<unknown>;
    stop(): void;
    start(): void;
    setCps(cps: number): void;
    setCode?(code: string): void;
  }

  export function noteToMidi(note: string, defaultOctave?: number): number;
  /** Adds modules/objects to the pattern evaluation scope. */
  export function evalScope(...args: unknown[]): Promise<unknown>;
  /** Sets the global time source used by signals (time, mouse, ...). */
  export function setTime(getTime: () => number): void;
}

declare module '@strudel/webaudio' {
  import type { SchedulerOutput } from '@strudel/core';

  export const webaudioOutput: SchedulerOutput;
  export function initAudioOnFirstClick(options?: Record<string, unknown>): Promise<unknown>;
  export function registerSynthSounds(): Promise<unknown>;

  // re-exported from superdough
  export function getAudioContext(): AudioContext;
  export function getSuperdoughAudioController(): {
    audioContext: AudioContext;
    output: {
      channelMerger: ChannelMergerNode | null;
      destinationGain: GainNode | null;
    };
  };
  export function samples(
    sampleMap: string | Record<string, unknown>,
    baseUrl?: string,
    options?: Record<string, unknown>,
  ): Promise<unknown>;
}

declare module '@strudel/transpiler' {
  export const transpiler: (code: string, options?: Record<string, unknown>) => unknown;
}

declare module '@strudel/tonal';

declare module '@strudel/mini' {
  /** Makes bare strings parse as mini-notation (strudel.cc behavior). */
  export function miniAllStrings(): void;
}

declare module '@strudel/codemirror' {
  import type { ReplInstance, SchedulerOutput } from '@strudel/core';

  export interface StrudelMirrorOptions {
    root: HTMLElement;
    initialCode?: string;
    defaultOutput: SchedulerOutput;
    getTime: () => number;
    transpiler: unknown;
    prebake: () => Promise<unknown>;
    /** [pastSeconds, futureSeconds] window for the draw/highlight query */
    drawTime?: [number, number];
    autodraw?: boolean;
    /** paint the root with the theme --background color (default true) */
    bgFill?: boolean;
    solo?: boolean;
    onToggle?: (started: boolean) => void;
    afterEval?: (options: Record<string, unknown>) => void;
    onEvalError?: (err: unknown) => void;
    [key: string]: unknown;
  }

  /** The strudel.cc editor: CodeMirror 6 + repl + event highlighting. */
  export class StrudelMirror {
    constructor(options: StrudelMirrorOptions);
    /** current editor document */
    code: string;
    repl: ReplInstance;
    /** resolves when prebake() finished */
    prebaked: Promise<unknown>;
    evaluate(autostart?: boolean): Promise<void>;
    stop(): Promise<void>;
    toggle(): Promise<void>;
    setCode(code: string): void;
    setFontSize(px: number): void;
    setFontFamily(family: string): void;
    setTheme(theme: string): void;
    setLineNumbersDisplayed(enabled: boolean): void;
    updateSettings(settings: Record<string, unknown>): void;
  }
}
