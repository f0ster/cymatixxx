/**
 * Layer 5 — OSC seam (stub).
 *
 * ControlMessage mirrors the control bus 1:1 in an OSC-friendly shape:
 * an address plus a flat, typed argument list. A future backend
 * (WebSocketOscEmitter → ws bridge → liblo/nannou_osc/Unreal OSC plugin)
 * implements ControlEmitter and drops in via setEmitter() without touching
 * the bus or the renderer.
 *
 * Message schema (documented in README as well):
 *
 *   /cymatix/frame  — once per render frame
 *     args: [ time:f, rms:f, low:f, mid:f, high:f, centroid:f,
 *             energy:f, density:f, seed:f,
 *             env0:f .. env7:f ]                       (17 floats)
 *
 *   /cymatix/sounds — whenever the slot table changes
 *     args: [ sound0:s .. soundN:s ]                   (N ≤ 8 strings)
 *
 *   /cymatix/event  — once per trigger, at onset
 *     args: [ time:f, sound:s, slot:i, pitch:f(-1 if null), gain:f,
 *             pan:f(0 if null), duration:f ]
 */
import { MAX_SOUND_SLOTS, type ControlBus } from '../bus/controlBus.ts';
import type { TriggerEvent } from '../extraction/triggers.ts';

export type OscArg = number | string;

export interface ControlMessage {
  address: '/cymatix/frame' | '/cymatix/sounds' | '/cymatix/event';
  args: OscArg[];
}

export interface ControlEmitter {
  open(): void | Promise<void>;
  send(msg: ControlMessage): void;
  close(): void | Promise<void>;
}

export function frameMessage(bus: ControlBus): ControlMessage {
  const envs = new Array<number>(MAX_SOUND_SLOTS).fill(0);
  for (let i = 0; i < bus.envelopes.length; i++) envs[i] = bus.envelopes[i];
  return {
    address: '/cymatix/frame',
    args: [
      bus.time,
      bus.rms,
      bus.bands.low,
      bus.bands.mid,
      bus.bands.high,
      bus.centroid,
      bus.energy,
      bus.density,
      bus.seed,
      ...envs,
    ],
  };
}

export function soundsMessage(bus: ControlBus): ControlMessage {
  return { address: '/cymatix/sounds', args: [...bus.sounds] };
}

export function eventMessage(e: TriggerEvent, slot: number): ControlMessage {
  return {
    address: '/cymatix/event',
    args: [e.time, e.sound, slot, e.pitch ?? -1, e.gain, e.pan ?? 0, e.duration],
  };
}

/** Default backend: does nothing. */
export class NoopEmitter implements ControlEmitter {
  open(): void {}
  send(): void {}
  close(): void {}
}

/** Debug backend: logs messages, frame messages throttled. */
export class ConsoleEmitter implements ControlEmitter {
  private framesUntilLog = 0;
  constructor(private frameLogInterval = 60) {}
  open(): void {
    console.log('[osc] console emitter open');
  }
  send(msg: ControlMessage): void {
    if (msg.address === '/cymatix/frame') {
      if (this.framesUntilLog-- > 0) return;
      this.framesUntilLog = this.frameLogInterval;
    }
    console.log(`[osc] ${msg.address}`, msg.args.map((a) => (typeof a === 'number' ? +a.toFixed(4) : a)));
  }
  close(): void {
    console.log('[osc] console emitter closed');
  }
}

// Future drop-in, intentionally unimplemented:
// export class WebSocketOscEmitter implements ControlEmitter {
//   constructor(private url: string) {}
//   open()  { /* this.ws = new WebSocket(this.url) */ }
//   send(m) { /* this.ws.send(encodeOsc(m.address, m.args)) — args order is the wire schema above */ }
//   close() { /* this.ws.close() */ }
// }
