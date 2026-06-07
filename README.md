# cymatixxx

Browser-native reactive visual engine driven by [Strudel](https://strudel.cc).
Strudel runs in-process; a continuous spectral signal and discrete pattern
events are normalized into one serializable **control bus**, which drives
GLSL/THREE.js visuals — and is designed to later stream over OSC to a native
renderer (nannou/wgpu, Unreal nDisplay) without touching the visual code.

## Run

```sh
# Node 22 (fnm use 22 / nvm use 22), pnpm
pnpm install
pnpm dev        # open the printed URL
```

Type a Strudel pattern, press **▶ play** (audio needs a user gesture;
`ctrl/cmd+enter` evaluates, `ctrl+.` stops — same keys as strudel.cc). The
pattern editor IS the strudel.cc editor (`@strudel/codemirror`): syntax
highlighting, and the source spans of active events flash in real time as
they sound. Prebaked sample maps match strudel.cc: dirt-samples plus the
drum machines (`.bank("tr909")` etc.), piano and EmuSP12. The pattern
persists in localStorage across reloads.

- **● rec** records the canvas + master audio via MediaRecorder and
  downloads an `.mp4`/`.webm` (h264 hardware encode preferred, 40 Mbps).
- **scene shader** section: a Shadertoy-style live editor — pick a preset
  (`kaleido`, `kaleidorings`, `fractal`, `moire`, `rings`, `tunnel`,
  `plasma`), edit GLSL, apply with `ctrl+enter`. Compile errors show
  scene-relative line numbers and the previous scene keeps running.
- **bus → console** dumps the current control bus as JSON and verifies it
  round-trips through `JSON.parse(JSON.stringify(...))` unchanged.
- **OSC** checkbox streams the OSC message schema to the console (the stub
  backend — see below).
- **◳ / esc** hides the UI; the pattern and shader sections also fold
  individually (state remembered).

## Architecture

```
StrudelMirror (strudel.cc editor ──┬─ continuous: AnalyserNode on master output ──┐
 + repl, @strudel/codemirror)      └─ discrete:  global defaultOutput hap tap ────┤
                                                                                  ▼
                                                                       ControlBus (JSON-safe)
                                                                                  │
                                                         ┌────────────────────────┤
                                                         ▼                        ▼
                                              THREE.js renderer            ControlEmitter (OSC seam)
                                              (reads ONLY the bus)         noop / console today,
                                                                           websocket→OSC later
```

| layer | file | notes |
|---|---|---|
| engine + editor | `src/engine.ts` | `StrudelMirror` (the strudel.cc editor: CodeMirror 6, repl, active-event highlighting); prebake replicates `@strudel/web` |
| spectral tap | `src/extraction/spectral.ts` | own AnalyserNode on superdough's master `destinationGain` |
| trigger tap | `src/extraction/triggers.ts` | global `defaultOutput` wrap; onset-aligned event queue |
| bus | `src/bus/controlBus.ts` | the only thing the renderer reads |
| renderer | `src/render/renderer.ts` + `src/render/shaders/*.glsl` | fullscreen live-editable scene shader |
| OSC seam | `src/osc/emitter.ts` | `ControlMessage` schema + `ControlEmitter` interface |
| export | `src/export/recorder.ts` | MediaRecorder canvas+audio capture |

### How the Strudel taps work (resolved from installed sources)

- **Spectral (continuous).** Strudel's own `scope()`/`fscope()` analysers
  (`superdough` `analysers[id]`) only receive signal from patterns that call
  `.analyze(id)` — per-voice effect sends. For a pattern-agnostic tap we
  attach our own `AnalyserNode` to
  `getSuperdoughAudioController().output.destinationGain`, the master
  GainNode every voice passes through (`superdough/superdoughoutput.mjs`).
  Identity is re-checked per frame because `output.reset()` can recreate it.
- **Triggers (discrete).** The scheduler calls
  `onTrigger(hap, deadline, duration, cps, targetTime)` for every onset hap
  (`@strudel/core/cyclist.mjs`), forwarding to the repl's `defaultOutput`
  (`@strudel/core/repl.mjs` `getTrigger`). `StrudelMirror` spreads our
  options into core `repl()`, so passing `defaultOutput` installs a global
  tap that wraps the real `webaudioOutput` — every hap is captured with no
  `.onTrigger()` needed on user patterns. Events are held until the audio
  clock reaches their onset so visuals align with sound.
- **Editor animation.** The active-event flash in the code is strudel.cc's
  own mechanism (`@strudel/codemirror` `highlightMiniLocations` driven by an
  internal `Drawer`) — not ours; it comes free with `StrudelMirror`.

## Control bus schema

One typed struct (`src/bus/controlBus.ts`), JSON-serializable, updated per
frame; trigger events feed per-sound envelopes (instant attack, exponential
decay, τ = 220 ms):

```jsonc
{
  "version": 1,
  "time": 12.34,          // seconds, render clock
  "frame": 740,
  "cps": 0.5,             // cycles per second from the scheduler
  "playing": true,

  "rms": 0.14,            // 0..1, RMS of normalized spectrum
  "bands": { "low": 0.71, "mid": 0.36, "high": 0.04 },  // <250 Hz / 250–2k / 2k–nyquist
  "centroid": 0.18,       // spectral centroid / nyquist

  "energy": 0.12,         // rms smoothed over ~4 s (slow morphing)
  "density": 0.4,         // trigger rate, leaky integrator, ~1.0 at 10 ev/s
  "seed": 0.9649,         // per-pattern seed (hash of evaluated code)

  "sounds": ["bd", "hh", "sawtooth", "sd"],  // slot table, order of first appearance, ≤ 8
  "envelopes": [0.05, 0.10, 0.08, 0.15],     // per-sound decaying envelope, parallel to sounds

  "events": [             // discrete events that fired THIS frame, onset-aligned
    {
      "time": 57.342,     // absolute AudioContext time
      "deadline": 0.1,
      "duration": 0.5,
      "cps": 0.5,
      "sound": "sawtooth",
      "note": "c2",
      "pitch": 0.283,     // midi/127 when derivable, else null
      "gain": 0.5,
      "pan": null,
      "params": { "lpf": 600 },  // all other serializable hap params
      "locations": [ { "start": 120, "end": 124 } ]  // source spans into the evaluated code
    }
  ]
}
```

## OSC message schema (stub)

`src/osc/emitter.ts` defines `ControlMessage { address, args }` mirroring the
bus, plus a `ControlEmitter` interface with no-op and console backends. A
future `WebSocketOscEmitter` (browser → ws bridge → UDP OSC) drops in without
touching bus or renderer.

```
/cymatix/frame   f×9 f×8             time, rms, low, mid, high, centroid,
                                     energy, density, seed, env0..env7
/cymatix/sounds  s×N (N ≤ 8)         slot table, sent when it changes
/cymatix/event   f s i f f f f       time, sound, slot, pitch (-1 if null),
                                     gain, pan (0 if null), duration
```

## Renderer

A single fullscreen scene shader, live-editable. A scene implements
`void mainImage(out vec4 fragColor, in vec2 uv)` (Shadertoy-style); it is
composed as `header.glsl` (uniforms + helpers: `ccoord`, `hue`, `ridge`,
`rot2`, `fbm`, `hitsum`) + scene + `mainWrapper.glsl`, validated on the
live GL context before hot-swap. Presets: `kaleido`, `kaleidorings`,
`fractal`, `moire`, `rings`, `tunnel`, `plasma`
(`src/render/shaders/presets/`).

Discrete trigger events reach scenes through the per-sound envelope
uniforms (`u_hits[8]`); each scene decides how hits look (pulse rings,
sector flashes, fringe families, …).

Scene uniforms: `u_time, u_resolution, u_rms, u_bands (vec3), u_centroid,
u_hits[8], u_energy, u_density, u_seed`. Shaders live in separate `.glsl`
files, imported via Vite `?raw`.

## Export

**● rec** muxes `canvas.captureStream(60)` with a
`MediaStreamAudioDestinationNode` fed by the same master gain as the
analyser, through MediaRecorder (h264 mp4 where supported, else vp9 webm;
~0.2 bits/pixel/frame ≈ 25 Mbps at 1080p, 100 Mbps at 4K; 320 kbps audio).

The **resolution selector** pins the WebGL backing buffer to an exact size
independent of the window — CSS letterboxes the live view and the recording
captures the full-resolution buffer, so 4K export works on any screen.
Landscape (720p–4K), portrait/social (9:16 1080×1920 and 4K 2160×3840,
4:5 1080×1350, 1:1 1080×1080). "fit window" tracks the viewport at
devicePixelRatio.

Realtime capture is still encoder-bound; for pristine offline output a
future path could render frame-by-frame through WebCodecs while Strudel
renders audio offline (`renderPatternAudio` exists in @strudel/webaudio).

## License

**AGPL-3.0.** This project embeds `@strudel/*` and `superdough`, which are
licensed AGPL-3.0-or-later; distributing or hosting this app (including as a
network service) requires releasing the complete source under AGPL-3.0.
