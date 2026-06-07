// kaleidorings — kaleido's mirror-fold geometry crossed with rings' radial
// waves and per-trigger pulse rings. Airier than kaleido: fewer fold
// iterations, more dark space, the rings breathe through the folded field.
void mainImage(out vec4 fragColor, in vec2 uv) {
  vec2 p0 = ccoord(uv);
  float r = length(p0);
  float a0 = atan(p0.y, p0.x);

  // kaleido fold
  float seg = 5.0 + floor(u_seed * 4.0 + u_density * 3.0);
  float a = abs(mod(a0, TAU / seg) - TAU / seg * 0.5);
  vec2 p = vec2(cos(a), sin(a)) * r * (1.5 - 0.4 * u_energy);

  // light iterated fold (2 passes — structure without density)
  vec2 q = p;
  for (int i = 0; i < 2; i++) {
    q = abs(q) - 0.22 - 0.08 * u_bands.x;
    q *= rot2(u_time * 0.12 + u_centroid * 1.5 + u_seed * TAU);
    q *= 1.15 + 0.15 * u_bands.y;
  }
  float d = length(q);
  float folded = ridge(sin(d * 10.0 - u_time * 1.6), 0.45 + 0.9 * u_bands.x) * (0.25 + u_rms * 2.0);

  // rings' breathing radial waves, running through the folded space
  float freq = 8.0 + 18.0 * u_bands.z;
  float warp = sin(a * seg + u_time * 0.7) * 0.10 * u_bands.y;
  float wave = ridge(sin((r + warp) * freq - u_time * 2.2), 0.5 + 1.4 * u_bands.x) * (0.2 + u_rms * 1.8);

  vec3 base = hue(0.55 + u_centroid * 0.4 + u_seed * 0.3 + u_time * 0.008);
  vec3 col = folded * base;
  col += wave * hue(0.55 + u_centroid * 0.4 + u_seed * 0.3 + 0.35) * 0.55;

  // glow core from rings
  col += u_bands.x * 0.45 * hue(0.04 + u_seed) * smoothstep(0.55, 0.0, r);

  // the keeper: per-sound expanding pulse rings, mirrored by the fold
  for (int i = 0; i < 8; i++) {
    float env = u_hits[i];
    if (env < 0.003) continue;
    float fi = float(i);
    float ringR = mix(0.10, 1.0, 1.0 - env) + fi * 0.012;
    float lobes = 1.0 + 0.12 * sin(a * (seg + fi) + fi * 1.7);
    float ring = ridge(r - ringR * lobes, 0.03 + 0.05 * env);
    col += ring * env * hue(fi / 8.0 + u_seed + 0.08) * 1.5;
  }

  col *= smoothstep(1.5, 0.45, r);
  col += u_rms * 0.03;
  fragColor = vec4(col, 1.0);
}
