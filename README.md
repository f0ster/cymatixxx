# cymatixxx

Live-code audio in [Strudel](https://strudel.cc), get reactive GLSL visuals.
Runs entirely in the browser: the strudel.cc editor + audio engine, feature
extraction into one serializable control bus, and a live-editable fragment
shader driven by it.

## Run

```sh
# Node 22, pnpm
pnpm install
pnpm dev
```

Press **▶ play** (`ctrl+enter` in the editor; `ctrl+.` stops). Sample maps
match strudel.cc — dirt-samples, drum machines (`.bank("tr909")`), piano,
EmuSP12. Pattern, shader and resolution persist across reloads.

- **● rec** — record canvas + audio to `.mp4`/`.webm` (h264 where supported,
  ~25 Mbps at 1080p / 100 Mbps at 4K)
- **resolution** — pins the render buffer (720p–4K, portrait/social sizes);
  applies to view *and* export, independent of window size
- **scene shader** — pick a preset, edit GLSL, `ctrl+enter` to apply; compile
  errors show scene-relative lines and keep the old scene running
- **bus → console** — dump the control bus as JSON
- **esc** — hide the UI

## How it works

```
StrudelMirror (strudel.cc editor + repl)
  ├─ continuous: AnalyserNode on the master output ─┐
  └─ discrete:   defaultOutput hap tap ─────────────┤
                                                    ▼
                                       ControlBus (JSON-serializable)
                                         ├─ THREE.js fullscreen scene shader
                                         └─ OSC emitter stub
```

The renderer reads **only the bus**, so a native renderer (wgpu/nannou,
Unreal) can replace it later by consuming the same messages over OSC —
`src/osc/emitter.ts` defines the address schema; only console/no-op
backends exist today.

Strudel integration notes (resolved from sources, not guessed):

- **Spectral tap** — own AnalyserNode on
  `getSuperdoughAudioController().output.destinationGain` (the master gain;
  strudel's `.analyze(id)` analysers are per-pattern, not global). Node
  identity is re-checked per frame since `reset()` recreates it.
- **Trigger tap** — a `defaultOutput` wrapper around `webaudioOutput`; the
  scheduler calls it for every onset hap, so no `.onTrigger()` is needed in
  patterns. Events are queued until their audio onset so visuals align with
  sound.
- The code-flash animation is strudel's own (`@strudel/codemirror`).

## Control bus

Updated per frame; trigger events feed per-sound envelopes (instant attack,
exponential decay τ=220 ms):

```jsonc
{
  "time": 12.34, "frame": 740, "cps": 0.5, "playing": true,
  "rms": 0.14,
  "bands": { "low": 0.71, "mid": 0.36, "high": 0.04 },   // <250 / 250–2k / 2k+ Hz
  "centroid": 0.18,        // spectral centroid / nyquist
  "energy": 0.12,          // rms smoothed ~4 s
  "density": 0.4,          // trigger rate, ~1.0 at 10 ev/s
  "seed": 0.96,            // hash of evaluated code
  "sounds": ["bd", "hh"],  // slot table, ≤ 8
  "envelopes": [0.05, 0.1],
  "events": [{ "sound": "hh", "pitch": 0.28, "gain": 0.5, "duration": 0.5,
               "locations": [{ "start": 120, "end": 124 }], "...": "..." }]
}
```

## Scenes

A scene implements `void mainImage(out vec4 fragColor, in vec2 uv)`
(Shadertoy-style) and gets composed with a shared header (uniforms +
helpers) — validated on the live GL context before hot-swap. Triggers reach
scenes via the `u_hits[8]` envelopes; each scene decides what a hit looks
like.

Uniforms: `u_time u_resolution u_rms u_bands u_centroid u_hits[8] u_energy
u_density u_seed`. Presets in `src/render/shaders/presets/`:
`kaleido` (default), `kaleidorings`, `fractal`, `moire`, `rings`, `tunnel`,
`plasma`.

## License

AGPL-3.0 — required by the embedded strudel/superdough packages.
