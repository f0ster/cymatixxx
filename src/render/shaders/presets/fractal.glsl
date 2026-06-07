// fractal — kaleido taken fractal: the fold is iterated self-similarly
// (IFS), so kaleidoscopes nest inside kaleidoscopes. Each depth layer adds
// its own glow + line web; music bends fold offsets, twist and depth weights.
void mainImage(out vec4 fragColor, in vec2 uv) {
  vec2 p = ccoord(uv) * (1.8 - 0.6 * u_energy);

  // outer mirror symmetry
  float seg = 5.0 + floor(u_seed * 5.0 + u_density * 3.0);
  float a = atan(p.y, p.x);
  float r = length(p);
  a = abs(mod(a, TAU / seg) - TAU / seg * 0.5);
  p = vec2(cos(a), sin(a)) * r;

  vec3 col = vec3(0.0);
  float sc = 1.0;
  float off = 0.42 + 0.12 * u_bands.x + 0.05 * sin(u_time * 0.13);
  float tw = u_time * 0.07 + u_seed * TAU;

  for (int i = 0; i < 9; i++) {
    float fi = float(i);
    p = abs(p) - off / sc;
    p *= rot2(tw + fi * (0.35 + 0.25 * u_bands.y));
    p *= 1.32;
    sc *= 1.32;

    float d = length(p) / sc;
    float lines = ridge(min(abs(p.x), abs(p.y)) / sc, 0.012 + 0.02 * u_bands.z);
    float depthW = 0.5 + 0.5 * sin(fi * 0.8 - u_time * 0.4 + u_centroid * 4.0);

    vec3 h = hue(fi / 9.0 * 0.5 + u_centroid * 0.3 + u_seed + 0.55);
    col += h * lines * depthW * (0.10 + u_rms * 0.55);
    col += h * exp(-d * 9.0) * depthW * (0.05 + u_bands.x * 0.30);

    // triggers light up their own depth layer
    float env = u_hits[i - (i / 8) * 8];
    col += env * h * lines * 0.35;
  }

  col *= smoothstep(2.2, 0.4, length(ccoord(uv)));
  col += u_rms * 0.03;
  fragColor = vec4(col, 1.0);
}
