/**
 * Export — records the WebGL canvas + Strudel's master audio into a .webm.
 *
 * Audio: a MediaStreamAudioDestinationNode is fed from the same master
 * GainNode the spectral tap uses (superdough's output.destinationGain), so
 * the recording hears exactly what the speakers hear. Re-attached per
 * recording in case superdough rebuilt its output chain.
 */
import { getAudioContext, getSuperdoughAudioController } from '@strudel/webaudio';

const MIME_CANDIDATES = [
  // h264/mp4 first where supported (hardware encode — best realtime quality)
  'video/mp4;codecs=avc1.640034,mp4a.40.2',
  'video/mp4',
  'video/webm;codecs=vp9,opus',
  'video/webm;codecs=vp8,opus',
  'video/webm',
];

// realtime canvas capture quality is encoder-bound: spend bits generously —
// ~0.2 bits/pixel/frame at 60 fps, clamped (1080p ≈ 25 Mbps, 4K ≈ 100 Mbps)
const videoBpsFor = (w: number, h: number) => Math.min(120_000_000, Math.max(12_000_000, Math.round(w * h * 60 * 0.2)));
const AUDIO_BPS = 320_000;

export class Recorder {
  private recorder: MediaRecorder | null = null;
  private chunks: Blob[] = [];
  private audioDest: MediaStreamAudioDestinationNode | null = null;
  private tappedNode: GainNode | null = null;

  constructor(private canvas: HTMLCanvasElement) {}

  get recording(): boolean {
    return this.recorder?.state === 'recording';
  }

  start(): void {
    if (this.recording) return;

    const ctx = getAudioContext();
    const dest = getSuperdoughAudioController().output?.destinationGain ?? null;
    if (!this.audioDest || this.audioDest.context !== ctx) {
      this.audioDest = ctx.createMediaStreamDestination();
      this.tappedNode = null;
    }
    if (dest && this.tappedNode !== dest) {
      dest.connect(this.audioDest);
      this.tappedNode = dest;
    }

    const stream = new MediaStream([
      ...this.canvas.captureStream(60).getVideoTracks(),
      ...this.audioDest.stream.getAudioTracks(),
    ]);

    const mimeType = MIME_CANDIDATES.find((m) => MediaRecorder.isTypeSupported(m)) ?? '';
    this.chunks = [];
    this.recorder = new MediaRecorder(stream, {
      mimeType,
      videoBitsPerSecond: videoBpsFor(this.canvas.width, this.canvas.height),
      audioBitsPerSecond: AUDIO_BPS,
    });
    this.recorder.ondataavailable = (e) => {
      if (e.data.size > 0) this.chunks.push(e.data);
    };
    this.recorder.start(1000); // gather chunks every second
  }

  /** Stops and triggers a download. Resolves once the file is handed off. */
  stop(): Promise<void> {
    const rec = this.recorder;
    if (!rec || rec.state !== 'recording') return Promise.resolve();
    return new Promise((resolve) => {
      rec.onstop = () => {
        const blob = new Blob(this.chunks, { type: rec.mimeType || 'video/webm' });
        const ext = rec.mimeType.includes('mp4') ? 'mp4' : 'webm';
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `cymatixxx-${Date.now()}.${ext}`;
        a.click();
        URL.revokeObjectURL(url);
        this.chunks = [];
        resolve();
      };
      rec.stop();
    });
  }
}
