// tunnel — flight through a polar tunnel; speed rides the low band,
// wall texture rides mid/high, triggers strobe the depth rings
void mainImage(out vec4 fragColor, in vec2 uv) {
  vec2 p = ccoord(uv);
  float r = max(length(p), 1e-4);
  float a = atan(p.y, p.x);

  float depth = 0.35 / r + u_time * (1.2 + 2.5 * u_energy);
  float twist = a + depth * (0.15 + 0.25 * u_seed) + u_time * 0.1;

  float walls = ridge(sin(twist * (5.0 + floor(u_seed * 5.0))), 0.5) *
                ridge(sin(depth * 3.0), 0.45 + 0.4 * u_bands.x);
  float tex = fbm(vec2(twist * 2.0, depth * 0.8)) * (0.4 + u_bands.y);

  vec3 col = (walls * 0.8 + tex) * hue(0.55 + u_centroid * 0.35 + depth * 0.02 + u_seed);
  col *= (0.25 + u_rms * 2.6) * smoothstep(0.0, 0.25, r);

  // trigger strobes travel down the tunnel
  for (int i = 0; i < 8; i++) {
    float env = u_hits[i];
    if (env < 0.003) continue;
    float fi = float(i);
    float ring = ridge(sin(depth * 1.5 - fi * 0.8), 0.12 + env * 0.3);
    col += env * ring * hue(fi / 8.0 + 0.5 + u_seed) * 1.2;
  }

  // glowing core
  col += hue(0.08 + u_seed) * u_bands.x * smoothstep(0.3, 0.0, r) * 1.5;
  fragColor = vec4(col, 1.0);
}
