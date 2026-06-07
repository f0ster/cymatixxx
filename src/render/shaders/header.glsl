// Shared header prepended to every scene shader. Scenes implement:
//   void mainImage(out vec4 fragColor, in vec2 uv)   // uv in 0..1
//
// Control-bus uniforms:
//   u_time      seconds          u_rms       overall loudness 0..1
//   u_bands     low/mid/high     u_centroid  spectral brightness 0..1
//   u_hits[8]   per-sound trigger envelopes (attack 1 → exp decay 0)
//   u_energy    rms smoothed ~4s u_density   trigger rate 0..1
//   u_seed      per-pattern random seed 0..1
precision highp float;

varying vec2 vUv;

uniform float u_time;
uniform vec2 u_resolution;
uniform float u_rms;
uniform vec3 u_bands;
uniform float u_centroid;
uniform float u_hits[8];
uniform float u_energy;
uniform float u_density;
uniform float u_seed;

#define TAU 6.28318530718

// aspect-corrected centered coordinates, y in -0.5..0.5
vec2 ccoord(vec2 uv) {
  return (uv - 0.5) * vec2(u_resolution.x / u_resolution.y, 1.0);
}

vec3 hue(float h) {
  return clamp(abs(mod(h * 6.0 + vec3(0.0, 4.0, 2.0), 6.0) - 3.0) - 1.0, 0.0, 1.0);
}

float ridge(float x, float w) {
  return smoothstep(w, 0.0, abs(x));
}

mat2 rot2(float a) {
  float c = cos(a), s = sin(a);
  return mat2(c, -s, s, c);
}

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash12(i), hash12(i + vec2(1, 0)), f.x),
    mix(hash12(i + vec2(0, 1)), hash12(i + vec2(1, 1)), f.x),
    f.y
  );
}

float fbm(vec2 p) {
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 5; i++) {
    v += a * vnoise(p);
    p = rot2(1.7) * p * 2.03;
    a *= 0.5;
  }
  return v;
}

// summed trigger excitation
float hitsum() {
  float s = 0.0;
  for (int i = 0; i < 8; i++) s += u_hits[i];
  return s;
}
