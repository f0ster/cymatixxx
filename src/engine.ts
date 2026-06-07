/**
 * Layer 1 — Engine + editor.
 *
 * Owns the Strudel repl lifecycle through StrudelMirror — the SAME editor
 * component strudel.cc uses (CodeMirror 6 + syntax highlight + the active-
 * event animation driven by an internal Drawer). The non-obvious piece is
 * still the global trigger tap: instead of requiring `.onTrigger()` on every
 * user pattern, we override the repl's `defaultOutput`.
 *
 * Why this works (verified against installed sources):
 * - @strudel/core/cyclist.mjs:63-71 calls the scheduler-level
 *   `onTrigger(hap, deadline, duration, cps, targetTime)` for EVERY hap with
 *   an onset.
 * - @strudel/core/repl.mjs (getTrigger) forwards each hap to `defaultOutput`
 *   (unless a pattern installed a *dominant* per-pattern trigger, which
 *   silences audio too — so tap and audio stay in agreement).
 * - @strudel/codemirror/codemirror.mjs (StrudelMirror) spreads our options
 *   into core `repl()`, so `defaultOutput` lands unmodified.
 *
 * We wrap the real `webaudioOutput` so audio behavior is byte-identical.
 *
 * The prebake replicates @strudel/web's initStrudel() (web.mjs:15-43):
 * initAudioOnFirstClick + miniAllStrings + evalScope(core, mini, tonal,
 * webaudio) + registerSynthSounds, plus the strudel.cc sample maps.
 */
import { StrudelMirror } from '@strudel/codemirror';
import { evalScope, setTime } from '@strudel/core';
import type { Hap } from '@strudel/core';
import { miniAllStrings } from '@strudel/mini';
import { transpiler } from '@strudel/transpiler';
import {
  getAudioContext,
  initAudioOnFirstClick,
  registerSynthSounds,
  samples,
  webaudioOutput,
} from '@strudel/webaudio';

export interface HapTap {
  (hap: Hap, deadline: number, duration: number, cps: number, targetTime: number): void;
}

export interface EngineOptions {
  /** DOM element the CodeMirror editor mounts into */
  root: HTMLElement;
  initialCode: string;
  onHap: HapTap;
  /** scheduler started/stopped */
  onToggle?: (started: boolean) => void;
  /** successful evaluation (use for seeding/persisting the new code) */
  onAfterEval?: () => void;
  onError?: (err: unknown) => void;
}

let editor: StrudelMirror | null = null;

export function initEngine({ root, initialCode, onHap, onToggle, onAfterEval, onError }: EngineOptions): StrudelMirror {
  if (editor) return editor;

  editor = new StrudelMirror({
    root,
    initialCode,
    transpiler,
    autodraw: false,
    bgFill: false, // we style the panel ourselves (translucent over the GL canvas)
    getTime: () => getAudioContext().currentTime,
    defaultOutput: (hap, deadline, duration, cps, t) => {
      try {
        onHap(hap, deadline, duration, cps, t);
      } catch (err) {
        // the tap must never break audio
        console.error('[engine] hap tap error', err);
      }
      return webaudioOutput(hap, deadline, duration, cps, t);
    },
    prebake: async () => {
      initAudioOnFirstClick(); // unlocks the AudioContext on the first gesture
      miniAllStrings();
      const loadModules = evalScope(
        evalScope,
        import('@strudel/core'),
        import('@strudel/mini'),
        import('@strudel/tonal'),
        import('@strudel/webaudio'),
        { hush: () => editor?.repl.stop() },
      );
      await Promise.all([
        loadModules,
        registerSynthSounds(),
        // same default sample maps strudel.cc prebakes — dirt samples plus
        // the drum machines (.bank("tr909") etc.), piano and EmuSP12
        samples('github:tidalcycles/dirt-samples'),
        samples('https://raw.githubusercontent.com/felixroos/dough-samples/main/tidal-drum-machines.json'),
        samples('https://raw.githubusercontent.com/felixroos/dough-samples/main/piano.json'),
        samples('https://raw.githubusercontent.com/felixroos/dough-samples/main/EmuSP12.json'),
      ]);
    },
    onToggle: (started: boolean) => onToggle?.(started),
    afterEval: () => onAfterEval?.(),
    onEvalError: (err: unknown) => onError?.(err),
  });

  // global time source for signals (time, mouse, ...) — initStrudel parity
  setTime(() => editor!.repl.scheduler.now());
  return editor;
}

/** Evaluate the editor's current code and start the scheduler. Must follow a
 *  user gesture so the AudioContext can start. */
export async function play(): Promise<void> {
  if (!editor) throw new Error('initEngine() not called');
  await getAudioContext().resume(); // belt & braces on top of initAudioOnFirstClick
  await editor.evaluate();
}

export function stop(): void {
  editor?.stop();
}

export function getCode(): string {
  return editor?.code ?? '';
}

export function getCps(): number {
  return editor?.repl.scheduler.cps ?? 0.5;
}

export function isStarted(): boolean {
  return editor?.repl.scheduler.started ?? false;
}
