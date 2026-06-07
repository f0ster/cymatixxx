/**
 * Wiring: engine → extraction → control bus → renderer + OSC emitter.
 * The renderer and emitter read ONLY the bus.
 */
import './style.css';
import { initEngine, play, stop, getCode, getCps, isStarted } from './engine.ts';
import { SpectralTap } from './extraction/spectral.ts';
import { TriggerQueue } from './extraction/triggers.ts';
import { ControlBusState, roundTripsCleanly } from './bus/controlBus.ts';
import { BusRenderer } from './render/renderer.ts';
import { Recorder } from './export/recorder.ts';
import {
  NoopEmitter,
  ConsoleEmitter,
  frameMessage,
  soundsMessage,
  eventMessage,
  type ControlEmitter,
} from './osc/emitter.ts';
import ringsShader from './render/shaders/presets/rings.glsl?raw';
import kaleidoShader from './render/shaders/presets/kaleido.glsl?raw';
import kaleidoringsShader from './render/shaders/presets/kaleidorings.glsl?raw';
import fractalShader from './render/shaders/presets/fractal.glsl?raw';
import moireShader from './render/shaders/presets/moire.glsl?raw';
import tunnelShader from './render/shaders/presets/tunnel.glsl?raw';
import plasmaShader from './render/shaders/presets/plasma.glsl?raw';

const PRESETS: Record<string, string> = {
  kaleido: kaleidoShader,
  kaleidorings: kaleidoringsShader,
  fractal: fractalShader,
  moire: moireShader,
  rings: ringsShader,
  tunnel: tunnelShader,
  plasma: plasmaShader,
};
const DEFAULT_PRESET = 'kaleido';

const DEFAULT_CODE = `stack(
  s("bd*2 [~ bd] sd [~ sd]").gain(0.9),
  s("hh*8").gain("0.4 0.2"),
  note("c2 [eb2 g2] c2 bb1").s("sawtooth").lpf(600).gain(0.5)
)`;

const $ = <T extends HTMLElement>(sel: string) => document.querySelector<T>(sel)!;
const statusEl = $<HTMLPreElement>('#status');
const shaderCodeEl = $<HTMLTextAreaElement>('#shader-code');
const shaderPresetEl = $<HTMLSelectElement>('#shader-preset');
const shaderErrorEl = $<HTMLPreElement>('#shader-error');
const recordBtn = $<HTMLButtonElement>('#record');

const status = (msg: string) => {
  statusEl.textContent = msg;
};

// --- layers -------------------------------------------------------------------
// initial scene: last live-edited shader, else last preset, else default
const initialScene =
  localStorage.getItem('cymatixxx.shader') ??
  PRESETS[localStorage.getItem('cymatixxx.preset') ?? ''] ??
  PRESETS[DEFAULT_PRESET];

const spectral = new SpectralTap();
const triggers = new TriggerQueue();
const busState = new ControlBusState();
const renderer = new BusRenderer($('#gl'), PRESETS[DEFAULT_PRESET]);
// restored scene is applied through validation — a bad saved shader falls
// back to the default preset instead of a black screen
if (initialScene !== PRESETS[DEFAULT_PRESET] && !renderer.setSceneShader(initialScene).ok) {
  localStorage.removeItem('cymatixxx.shader');
}
const recorder = new Recorder(renderer.canvas);

let emitter: ControlEmitter = new NoopEmitter();
let knownSounds = 0;

// the strudel.cc editor (CodeMirror + repl + active-event highlighting);
// audio itself unlocks on the first gesture via initAudioOnFirstClick
const saveCode = () => localStorage.setItem('cymatixxx.code', getCode());
const editor = initEngine({
  root: $('#editor'),
  initialCode: localStorage.getItem('cymatixxx.code') ?? DEFAULT_CODE,
  onHap: (hap, deadline, duration, cps, t) => {
    triggers.push(hap, deadline, duration, cps, t);
  },
  onToggle: (started) => {
    if (!started) {
      triggers.clear();
      busState.reset();
    }
    status(started ? 'playing' : 'stopped');
  },
  onAfterEval: () => {
    busState.setSeedFromCode(getCode());
    saveCode();
  },
  onError: (err) => status(`eval error: ${err instanceof Error ? err.message : err}`),
});
editor.setFontSize(14);
editor.prebaked.then(() => status('engine ready — press play')).catch((err) => status(`engine init failed: ${err}`));

// persist the pattern across reloads (eval also saves; this catches edits)
setInterval(saveCode, 2000);
window.addEventListener('beforeunload', saveCode);

// --- frame loop -----------------------------------------------------------------
let lastTime = performance.now();
let roundTripChecked = false;

// dev aid: live bus + editor inspection from the console / tooling
declare global {
  interface Window {
    __bus: typeof busState.bus;
    __editor: typeof editor;
  }
}
window.__bus = busState.bus;
window.__editor = editor;

function frame(now: number): void {
  const dt = Math.min(0.1, (now - lastTime) / 1000);
  lastTime = now;

  const spectralFrame = spectral.read();
  const events = triggers.drainDue();
  const bus = busState.update(dt, spectralFrame, events, getCps(), isStarted());

  renderer.render(bus);

  // OSC seam: serializable messages mirroring the bus
  if (bus.sounds.length !== knownSounds) {
    knownSounds = bus.sounds.length;
    emitter.send(soundsMessage(bus));
  }
  emitter.send(frameMessage(bus));
  for (const e of bus.events) {
    emitter.send(eventMessage(e, bus.sounds.indexOf(e.sound)));
  }

  // acceptance: log first real audio frame + JSON round-trip proof
  if (!roundTripChecked && bus.rms > 0.01) {
    roundTripChecked = true;
    const clean = roundTripsCleanly(bus);
    console.log(`[bus] JSON round-trip clean: ${clean}`, JSON.parse(JSON.stringify(bus)));
    if (!clean) console.error('[bus] round-trip FAILED — non-serializable data leaked into the bus');
  }

  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// --- pattern controls ------------------------------------------------------------
// (ctrl+enter / ctrl+. inside the editor evaluate/stop natively)
$('#play').addEventListener('click', async () => {
  try {
    status('starting…');
    await play(); // seed + persistence happen in onAfterEval
  } catch (err) {
    status(`eval error: ${err instanceof Error ? err.message : err}`);
  }
});

$('#stop').addEventListener('click', () => {
  stop(); // bus cleanup + status happen in onToggle
});

$('#dump').addEventListener('click', () => {
  const bus = busState.bus;
  const json = JSON.stringify(bus, null, 2);
  const clean = roundTripsCleanly(bus);
  console.log(`[bus] dump (round-trip clean: ${clean})\n${json}`);
  status(`bus dumped to console — round-trip clean: ${clean}\nrms=${bus.rms.toFixed(3)} sounds=[${bus.sounds.join(', ')}]`);
});

$('#osc-log').addEventListener('change', (e) => {
  const on = (e.target as HTMLInputElement).checked;
  emitter.close();
  emitter = on ? new ConsoleEmitter(120) : new NoopEmitter();
  emitter.open();
});

// --- render resolution (view + export) ---------------------------------------------
const resolutionEl = $<HTMLSelectElement>('#resolution');
const applyResolution = () => {
  const v = resolutionEl.value;
  if (v === 'fit') {
    renderer.setRenderSize(null);
  } else {
    const [w, h] = v.split('x').map(Number);
    renderer.setRenderSize({ width: w, height: h });
  }
  localStorage.setItem('cymatixxx.resolution', v);
};
resolutionEl.value = localStorage.getItem('cymatixxx.resolution') ?? 'fit';
if (!resolutionEl.value) resolutionEl.value = 'fit'; // unknown stored value
applyResolution();
resolutionEl.addEventListener('change', applyResolution);

// --- export -----------------------------------------------------------------------
recordBtn.addEventListener('click', async () => {
  if (recorder.recording) {
    await recorder.stop();
    recordBtn.classList.remove('recording');
    recordBtn.textContent = '● rec';
    status('recording saved (.webm download)');
  } else {
    try {
      recorder.start();
      recordBtn.classList.add('recording');
      recordBtn.textContent = '◼ save';
      status('recording…');
    } catch (err) {
      status(`recording failed: ${err instanceof Error ? err.message : err}`);
    }
  }
});

// --- shader editor ------------------------------------------------------------------
for (const name of Object.keys(PRESETS)) {
  const opt = document.createElement('option');
  opt.value = name;
  opt.textContent = name;
  shaderPresetEl.appendChild(opt);
}

// restore last scene (preset choice + any live edits); default: kaleido
const savedPreset = localStorage.getItem('cymatixxx.preset');
const savedShader = localStorage.getItem('cymatixxx.shader');
shaderPresetEl.value = savedPreset && PRESETS[savedPreset] ? savedPreset : DEFAULT_PRESET;
shaderCodeEl.value = savedShader ?? PRESETS[shaderPresetEl.value];
shaderCodeEl.addEventListener('input', () => localStorage.setItem('cymatixxx.shader', shaderCodeEl.value));

function applyShader(): void {
  const result = renderer.setSceneShader(shaderCodeEl.value);
  if (result.ok) {
    shaderErrorEl.hidden = true;
    status('scene shader applied');
  } else {
    shaderErrorEl.hidden = false;
    shaderErrorEl.textContent = result.error ?? 'unknown shader error';
    status('shader error — previous scene kept');
  }
}

shaderPresetEl.addEventListener('change', () => {
  shaderCodeEl.value = PRESETS[shaderPresetEl.value];
  localStorage.setItem('cymatixxx.preset', shaderPresetEl.value);
  localStorage.removeItem('cymatixxx.shader'); // preset switch discards live edits
  applyShader();
});

$('#shader-apply').addEventListener('click', applyShader);
shaderCodeEl.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
    e.preventDefault();
    applyShader();
  }
});

// --- UI visibility --------------------------------------------------------------------
// panel sections (pattern editor / shader) remember their fold state
for (const id of ['editor-section', 'shader-section']) {
  const el = $<HTMLDetailsElement>(`#${id}`);
  const key = `cymatixxx.open.${id}`;
  const saved = localStorage.getItem(key);
  if (saved !== null) el.open = saved === '1';
  el.addEventListener('toggle', () => localStorage.setItem(key, el.open ? '1' : '0'));
}

const toggleUi = () => document.body.classList.toggle('ui-hidden');
$('#toggle-ui').addEventListener('click', toggleUi);
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') toggleUi();
});
