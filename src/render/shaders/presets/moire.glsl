// moire — real moiré interference with a golden-geometry focal pair.
//
// Two FINE concentric ring systems (carrier ~F cycles/unit) whose centers
// are separated by a small breathing distance e — the "aperture". The
// visible structure is the BEAT between them: cos((d1-d2)·F) — a family of
// hyperbolic fringes fanning out of the two foci, exactly the pattern a
// physical moving kaleidoscope throws. The focal axis precesses by the
// GOLDEN ANGLE so the fan never repeats its orientation.
//   low band / kicks → aperture e (fringes zoom and snap)
//   mid band         → carrier rotation drift (fringes sweep)
//   high band        → carrier fineness (visible shimmer)
#define GA 2.39996322972865332
#define PHI 1.61803398874989485

void mainImage(out vec4 fragColor, in vec2 uv) {
  vec2 p = ccoord(uv) * (1.7 - 0.5 * u_energy);

  // kaleido fold so the fringe fan mirrors like a scope
  float seg = 4.0 + 2.0 * floor(u_seed * 3.0);
  float a0 = atan(p.y, p.x);
  float r0 = length(p);
  float a = abs(mod(a0, TAU / seg) - TAU / seg * 0.5);
  p = vec2(cos(a), sin(a)) * r0;

  // golden focal pair: axis precesses by the golden angle over time
  float axis = floor(u_time * 0.21) * GA + fract(u_time * 0.21) * 0.35 + u_seed * TAU;
  float e = 0.05 + 0.16 * (0.5 + 0.5 * sin(u_time * 0.27)) + 0.10 * u_bands.x + 0.05 * hitsum();
  vec2 c1 = vec2(cos(axis), sin(axis)) * e * 0.5;
  vec2 c2 = -c1;

  float d1 = length(p - c1);
  float d2 = length(p - c2);

  // carrier fineness; the BEAT term is alias-free, the carriers are faded
  // out as their on-screen period approaches pixel size
  float F = (32.0 + 55.0 * u_bands.z) * TAU;
  float beat = cos((d1 - d2) * F * 0.5);             // hyperbolic fringe fan
  float zoneB = cos((d1 + d2) * F * 0.5 * 0.08);     // slow elliptic envelope
  float px = (1.7 - 0.5 * u_energy) * 2.0 / u_resolution.y;     // world units per pixel
  float carrierVis = clamp(1.0 - F * px * 1.6, 0.0, 1.0);
  float carrier = sin(d1 * F) * sin(d2 * F) * carrierVis;

  // squaring twice narrows the bright fringes → more dark space, less busy
  float fringes = beat * beat;
  fringes *= fringes;
  float field = fringes * (0.45 + 0.55 * zoneB) + carrier * 0.10;

  // color: fringe order drives a slow golden hue spiral
  float order = (d1 - d2) * F * 0.5 / TAU;          // signed fringe index
  vec3 colA = hue(0.6 + u_centroid * 0.3 + u_seed + order * 0.013);
  vec3 colB = hue(0.6 + u_centroid * 0.3 + u_seed + 0.5 / PHI);
  vec3 col = mix(colB, colA, fringes) * max(field, 0.0) * (0.4 + u_rms * 2.2);

  // the two foci glow — the "focal point pattern"
  float foci = exp(-d1 * d1 * 90.0) + exp(-d2 * d2 * 90.0);
  col += hue(0.07 + u_seed) * foci * (0.5 + u_bands.x * 1.6);

  // per-sound: each slot adds a faint third ring system at a golden offset,
  // creating its own transient fringe family while its envelope is hot
  for (int i = 0; i < 8; i++) {
    float env = u_hits[i];
    if (env < 0.004) continue;
    vec2 c3 = vec2(cos(GA * float(i + 1) + u_seed * TAU), sin(GA * float(i + 1) + u_seed * TAU)) * e;
    float b3 = cos((length(p - c3) - d1) * F * 0.5);
    col += env * hue(float(i) / 8.0 + u_seed + 0.2) * b3 * b3 * 0.45;
  }

  col *= smoothstep(2.0, 0.45, r0);
  fragColor = vec4(col, 1.0);
}
