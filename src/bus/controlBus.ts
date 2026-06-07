/**
 * Layer 3 — Control bus.
 *
 * The single typed, JSON-serializable struct the renderer (and the OSC
 * emitter) read from. Continuous fields are overwritten every frame from the
 * spectral tap; discrete trigger events feed per-sound envelopes with an
 * instant attack and exponential decay, so hits become smooth uniforms.
 *
 * Serializability contract: only numbers, strings, booleans, null, plain
 * objects and arrays — `JSON.parse(JSON.stringify(bus))` must deep-equal
 * the bus (see roundTripsCleanly).
 */
import type { SpectralFrame } from '../extraction/spectral.ts';
import type { TriggerEvent } from '../extraction/triggers.ts';

export const MAX_SOUND_SLOTS = 8;

export interface ControlBus {
  version: 1;
  /** seconds since bus creation (render clock) */
  time: number;
  frame: number;
  cps: number;
  playing: boolean;

  // continuous — updated every frame from the analyser
  rms: number;
  bands: { low: number; mid: number; high: number };
  centroid: number;

  // slow features — for long-term visual morphing
  /** rms smoothed over ~4 s, 0..1 */
  energy: number;
  /** trigger events per second, smoothed, normalized by /10 and clamped 0..1 */
  density: number;
  /** session/pattern seed 0..1 (hash of last evaluated code) */
  seed: number;

  /** sound names, in order of first appearance; index = envelope slot */
  sounds: string[];
  /** per-sound decaying envelope, parallel to `sounds`, 0..1 */
  envelopes: number[];

  /** discrete events that fired THIS frame (already onset-aligned) */
  events: TriggerEvent[];
}

export interface BusOptions {
  /** exponential decay time constant in seconds */
  decayTau?: number;
}

export class ControlBusState {
  readonly bus: ControlBus;
  private readonly tau: number;
  private slotIndex = new Map<string, number>();

  constructor({ decayTau = 0.22 }: BusOptions = {}) {
    this.tau = decayTau;
    this.bus = {
      version: 1,
      time: 0,
      frame: 0,
      cps: 0.5,
      playing: false,
      rms: 0,
      bands: { low: 0, mid: 0, high: 0 },
      centroid: 0,
      energy: 0,
      density: 0,
      seed: 0.5,
      sounds: [],
      envelopes: [],
      events: [],
    };
  }

  private slotFor(sound: string): number {
    let slot = this.slotIndex.get(sound);
    if (slot === undefined) {
      if (this.bus.sounds.length >= MAX_SOUND_SLOTS) {
        // overflow sounds share the last slot rather than being dropped
        slot = MAX_SOUND_SLOTS - 1;
      } else {
        slot = this.bus.sounds.length;
        this.bus.sounds.push(sound);
        this.bus.envelopes.push(0);
      }
      this.slotIndex.set(sound, slot);
    }
    return slot;
  }

  update(dt: number, spectral: SpectralFrame, events: TriggerEvent[], cps: number, playing: boolean): ControlBus {
    const bus = this.bus;
    bus.time += dt;
    bus.frame += 1;
    bus.cps = cps;
    bus.playing = playing;

    bus.rms = spectral.rms;
    bus.bands.low = spectral.bands.low;
    bus.bands.mid = spectral.bands.mid;
    bus.bands.high = spectral.bands.high;
    bus.centroid = spectral.centroid;

    // slow features
    // energy: one-pole smoothed rms (~4 s)
    bus.energy += (bus.rms - bus.energy) * (1 - Math.exp(-dt / 4));
    // density: leaky integrator of event impulses, τ=1.5 s, weighted so a
    // steady 10 events/s ≈ 1.0 (rate · weight · τ = 10 · 1/15 · 1.5)
    bus.density = Math.min(1, bus.density * Math.exp(-dt / 1.5) + events.length / 15);

    // exponential decay
    const decay = Math.exp(-dt / this.tau);
    for (let i = 0; i < bus.envelopes.length; i++) {
      bus.envelopes[i] *= decay;
      if (bus.envelopes[i] < 1e-4) bus.envelopes[i] = 0;
    }

    // attack on trigger
    for (const e of events) {
      const slot = this.slotFor(e.sound);
      bus.envelopes[slot] = Math.max(bus.envelopes[slot], Math.min(1, e.gain));
    }

    bus.events = events;
    return bus;
  }

  reset(): void {
    this.bus.envelopes.fill(0);
    this.bus.events = [];
    this.bus.playing = false;
    this.bus.density = 0;
  }

  /** Re-seed visuals per evaluated pattern (deterministic code hash → 0..1). */
  setSeedFromCode(code: string): void {
    let h = 2166136261;
    for (let i = 0; i < code.length; i++) {
      h = Math.imul(h ^ code.charCodeAt(i), 16777619);
    }
    this.bus.seed = (h >>> 0) / 0xffffffff;
  }
}

/** Acceptance check: bus must survive JSON serialization unchanged. */
export function roundTripsCleanly(bus: ControlBus): boolean {
  const json = JSON.stringify(bus);
  return JSON.stringify(JSON.parse(json)) === json;
}
