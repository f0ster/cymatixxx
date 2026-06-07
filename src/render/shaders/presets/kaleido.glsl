// kaleido — mirror-fold kaleidoscope; segment count breathes with density,
// fold detail with centroid, triggers flash sectors
void mainImage(out vec4 fragColor, in vec2 uv) {
  vec2 p = ccoord(uv) * (1.6 - 0.5 * u_energy);
  float seg = 3.0 + floor(u_density * 6.0 + u_seed * 4.0);

  float a = atan(p.y, p.x);
  float r = length(p);
  a = mod(a, TAU / seg);
  a = abs(a - TAU / seg * 0.5);
  p = vec2(cos(a), sin(a)) * r;

  vec2 q = p;
  for (int i = 0; i < 4; i++) {
    q = abs(q) - 0.18 - 0.1 * u_bands.x;
    q *= rot2(u_time * 0.15 + u_centroid * 2.0 + u_seed * TAU);
    q *= 1.18 + 0.2 * u_bands.y;
  }

  float d = length(q);
  float field = ridge(sin(d * 14.0 - u_time * 2.0), 0.4 + u_bands.x) * (0.3 + u_rms * 2.4);

  vec3 col = field * hue(0.5 + u_centroid * 0.4 + d * 0.25 + u_seed);
  col += hitsum() * 0.35 * hue(a / TAU + u_seed + 0.6) * smoothstep(0.9, 0.1, r);

  for (int i = 0; i < 8; i++) {
    float env = u_hits[i];
    if (env < 0.003) continue;
    float fi = float(i);
    float sector = ridge(sin(a * seg + fi * 1.9), 0.25);
    col += env * sector * hue(fi / 8.0 + u_seed) * 0.9 * smoothstep(1.2, 0.2, r);
  }

  col *= smoothstep(1.6, 0.5, r);
  fragColor = vec4(col, 1.0);
}
