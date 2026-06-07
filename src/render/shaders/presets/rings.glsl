// rings — radial waves shaped by band energy, pulse rings per trigger
void mainImage(out vec4 fragColor, in vec2 uv) {
  vec2 p = ccoord(uv);
  float r = length(p);
  float a = atan(p.y, p.x);

  float freq = 9.0 + 26.0 * u_bands.z;
  float warp = sin(a * 6.0 + u_time * 0.7) * 0.12 * u_bands.y;
  float wave = sin((r + warp) * freq - u_time * 2.2);
  float field = ridge(wave, 0.55 + 1.6 * u_bands.x) * (0.25 + u_rms * 2.2);

  vec3 base = hue(0.55 + u_centroid * 0.45 + u_seed * 0.3 + u_time * 0.01);
  vec3 col = field * mix(base, vec3(1.0), 0.15 * u_bands.z);

  col += u_bands.x * 0.55 * hue(0.02 + u_seed) * smoothstep(0.7, 0.0, r);
  col += u_bands.y * 0.30 * hue(0.35 + u_seed) * ridge(r - 0.45, 0.25);
  col += u_bands.z * 0.25 * hue(0.62 + u_seed) * smoothstep(0.4, 1.1, r);

  for (int i = 0; i < 8; i++) {
    float env = u_hits[i];
    if (env < 0.003) continue;
    float fi = float(i);
    float ringR = mix(0.12, 0.95, 1.0 - env) + fi * 0.015;
    float lobes = 1.0 + 0.15 * sin(a * (3.0 + fi) + fi * 1.7);
    float ring = ridge(r - ringR * lobes, 0.035 + 0.05 * env);
    col += ring * env * hue(fi / 8.0 + 0.08 + u_seed) * 1.6;
  }

  col *= smoothstep(1.45, 0.45, r);
  col += u_rms * 0.04;
  fragColor = vec4(col, 1.0);
}
