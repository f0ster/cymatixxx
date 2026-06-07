/**
 * Layer 2a — Continuous signal extraction.
 *
 * Strudel's own scope/spectrum visuals read per-pattern analysers
 * (superdough `analysers[id]` / `getAnalyzerData`), which only receive signal
 * when a pattern calls `.analyze(id)` — each voice adds an effect send
 * (superdough/superdough.mjs:967-971). That is NOT global.
 *
 * For a pattern-agnostic tap we attach our own AnalyserNode to the master
 * output instead: `getSuperdoughAudioController().output.destinationGain`
 * is the final GainNode every orbit/voice passes through before
 * `audioContext.destination` (superdough/superdoughoutput.mjs:146-148).
 *
 * `output.reset()` can recreate that GainNode, so we re-check identity every
 * frame and re-attach when it changes.
 */
import { getAudioContext, getSuperdoughAudioController } from '@strudel/webaudio';

export interface SpectralFrame {
  /** root-mean-square of normalized spectrum magnitudes, 0..1 */
  rms: number;
  /** mean magnitude per band, 0..1 — low <250 Hz, mid 250–2k, high 2k–nyquist */
  bands: { low: number; mid: number; high: number };
  /** spectral centroid normalized by nyquist, 0..1 */
  centroid: number;
}

const SILENT: SpectralFrame = { rms: 0, bands: { low: 0, mid: 0, high: 0 }, centroid: 0 };

export class SpectralTap {
  private analyser: AnalyserNode | null = null;
  private tappedNode: GainNode | null = null;
  private freqData: Uint8Array<ArrayBuffer> = new Uint8Array(0);
  private readonly fftSize: number;
  private readonly smoothing: number;

  constructor({ fftSize = 2048, smoothing = 0.75 } = {}) {
    this.fftSize = fftSize;
    this.smoothing = smoothing;
  }

  /** Idempotent; call every frame. Returns false until audio exists. */
  private ensureAttached(): boolean {
    let dest: GainNode | null;
    let ctx: AudioContext;
    try {
      ctx = getAudioContext();
      dest = getSuperdoughAudioController().output?.destinationGain ?? null;
    } catch {
      return false; // audio not initialized yet
    }
    if (!dest) return false;

    if (!this.analyser || this.analyser.context !== ctx) {
      this.analyser = ctx.createAnalyser();
      this.analyser.fftSize = this.fftSize;
      this.analyser.smoothingTimeConstant = this.smoothing;
      this.freqData = new Uint8Array(this.analyser.frequencyBinCount);
      this.tappedNode = null;
    }
    if (this.tappedNode !== dest) {
      dest.connect(this.analyser); // tap only — analyser has no output connection
      this.tappedNode = dest;
    }
    return true;
  }

  /** Read the current spectrum and derive scalar features. Call once per rAF. */
  read(): SpectralFrame {
    if (!this.ensureAttached() || !this.analyser) return SILENT;

    this.analyser.getByteFrequencyData(this.freqData);

    const n = this.freqData.length;
    const sampleRate = this.analyser.context.sampleRate;
    const nyquist = sampleRate / 2;
    const hzPerBin = nyquist / n;
    const lowMax = Math.min(n, Math.ceil(250 / hzPerBin));
    const midMax = Math.min(n, Math.ceil(2000 / hzPerBin));

    let sumSq = 0;
    let lowSum = 0;
    let midSum = 0;
    let highSum = 0;
    let magSum = 0;
    let weightedSum = 0;

    for (let i = 0; i < n; i++) {
      const m = this.freqData[i] / 255;
      sumSq += m * m;
      magSum += m;
      weightedSum += m * i;
      if (i < lowMax) lowSum += m;
      else if (i < midMax) midSum += m;
      else highSum += m;
    }

    return {
      rms: Math.sqrt(sumSq / n),
      bands: {
        low: lowMax > 0 ? lowSum / lowMax : 0,
        mid: midMax > lowMax ? midSum / (midMax - lowMax) : 0,
        high: n > midMax ? highSum / (n - midMax) : 0,
      },
      centroid: magSum > 0 ? weightedSum / magSum / n : 0,
    };
  }
}
