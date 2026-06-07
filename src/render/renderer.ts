/**
 * Layer 4 — Renderer. Reads ONLY the ControlBus.
 *
 * A single fullscreen fragment-shader quad — a live-editable "scene" shader
 * (Shadertoy-style mainImage) composed as header + scene + wrapper. Discrete
 * trigger events reach the scene through the per-sound envelope uniforms
 * (u_hits[8]); each scene decides how hits should look (pulse rings, sector
 * flashes, fringe families, …).
 */
import * as THREE from 'three';
import { MAX_SOUND_SLOTS, type ControlBus } from '../bus/controlBus.ts';
import fullscreenVert from './shaders/fullscreen.vert.glsl?raw';
import shaderHeader from './shaders/header.glsl?raw';
import mainWrapper from './shaders/mainWrapper.glsl?raw';

export interface CompileResult {
  ok: boolean;
  /** error text with line numbers relative to the user's scene source */
  error?: string;
}

// ---------------------------------------------------------------------------
// renderer
// ---------------------------------------------------------------------------

export class BusRenderer {
  readonly canvas: HTMLCanvasElement;
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera: THREE.PerspectiveCamera;
  private quadMaterial: THREE.ShaderMaterial;
  private quadUniforms: Record<string, THREE.IUniform>;

  constructor(container: HTMLElement, initialScene: string) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.canvas = this.renderer.domElement;
    container.appendChild(this.canvas);

    this.camera = new THREE.PerspectiveCamera(55, window.innerWidth / window.innerHeight, 0.1, 50);
    this.camera.position.z = 5;

    // -- layer 1: fullscreen scene quad ------------------------------------
    this.quadUniforms = {
      u_time: { value: 0 },
      u_resolution: { value: new THREE.Vector2(window.innerWidth, window.innerHeight) },
      u_rms: { value: 0 },
      u_bands: { value: new THREE.Vector3() },
      u_centroid: { value: 0 },
      u_hits: { value: new Float32Array(MAX_SOUND_SLOTS) },
      u_energy: { value: 0 },
      u_density: { value: 0 },
      u_seed: { value: 0.5 },
    };
    this.quadMaterial = new THREE.ShaderMaterial({
      vertexShader: fullscreenVert,
      fragmentShader: composeFragment(initialScene),
      uniforms: this.quadUniforms,
      depthWrite: false,
      depthTest: false,
    });
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.quadMaterial);
    quad.frustumCulled = false;
    quad.renderOrder = 0;
    this.scene.add(quad);

    window.addEventListener('resize', this.onResize);
  }

  /** Validate + hot-swap the scene shader. Keeps the old scene on error. */
  setSceneShader(sceneSrc: string): CompileResult {
    const full = composeFragment(sceneSrc);
    const error = validateFragment(this.renderer.getContext(), full, shaderHeader);
    if (error) return { ok: false, error };
    this.quadMaterial.fragmentShader = full;
    this.quadMaterial.needsUpdate = true;
    return { ok: true };
  }

  /** Fixed internal render resolution; null = track the window. */
  private fixedSize: { width: number; height: number } | null = null;

  /**
   * Render at an exact pixel resolution independent of the viewport — the
   * canvas backing buffer becomes e.g. 3840×2160 while CSS letterboxes it
   * into the window (object-fit). Applies to both the live view and what
   * captureStream() records, so exports are true 4K regardless of screen.
   */
  setRenderSize(size: { width: number; height: number } | null): void {
    this.fixedSize = size;
    const style = this.canvas.style;
    if (size) {
      this.renderer.setPixelRatio(1);
      this.renderer.setSize(size.width, size.height, false);
      style.width = '100%';
      style.height = '100%';
      style.objectFit = 'contain';
      this.applySize(size.width, size.height);
    } else {
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
      style.objectFit = '';
      this.onWindowResize();
    }
  }

  private applySize(w: number, h: number): void {
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    (this.quadUniforms.u_resolution.value as THREE.Vector2).set(w, h);
  }

  private onResize = (): void => {
    this.onWindowResize();
  };

  private onWindowResize(): void {
    if (this.fixedSize) return; // pinned to an exact resolution
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.renderer.setSize(w, h);
    this.applySize(w, h);
  }

  render(bus: ControlBus): void {
    // continuous uniforms straight from the bus
    this.quadUniforms.u_time.value = bus.time;
    this.quadUniforms.u_rms.value = bus.rms;
    (this.quadUniforms.u_bands.value as THREE.Vector3).set(bus.bands.low, bus.bands.mid, bus.bands.high);
    this.quadUniforms.u_centroid.value = bus.centroid;
    this.quadUniforms.u_energy.value = bus.energy;
    this.quadUniforms.u_density.value = bus.density;
    this.quadUniforms.u_seed.value = bus.seed;
    const hits = this.quadUniforms.u_hits.value as Float32Array;
    hits.fill(0);
    for (let i = 0; i < bus.envelopes.length && i < MAX_SOUND_SLOTS; i++) hits[i] = bus.envelopes[i];

    this.renderer.render(this.scene, this.camera);
  }
}

// ---------------------------------------------------------------------------
// shader composition + validation
// ---------------------------------------------------------------------------

function composeFragment(sceneSrc: string): string {
  return `${shaderHeader}\n${sceneSrc}\n${mainWrapper}`;
}

/**
 * Compile-checks the fragment source on the live GL context (standalone —
 * three.js compiles lazily and reports errors asynchronously, too late to
 * keep the old scene). Returns null when OK, else an error string with line
 * numbers shifted to be relative to the user's scene source.
 */
function validateFragment(gl: WebGLRenderingContext | WebGL2RenderingContext, source: string, header: string): string | null {
  const shader = gl.createShader(gl.FRAGMENT_SHADER);
  if (!shader) return 'could not create shader';
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  const ok = gl.getShaderParameter(shader, gl.COMPILE_STATUS) as boolean;
  const log = gl.getShaderInfoLog(shader) ?? '';
  gl.deleteShader(shader);
  if (ok) return null;

  const headerLines = header.split('\n').length;
  // GLSL errors look like "ERROR: 0:<line>: message" — shift to scene-relative lines
  return log
    .replace(/\u0000/g, '') // some drivers null-terminate the info log
    .replace(/0:(\d+)/g, (m, line) => {
      const sceneLine = parseInt(line, 10) - headerLines;
      return sceneLine > 0 ? `line ${sceneLine}` : m;
    })
    .trim();
}
