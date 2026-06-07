// plasma — domain-warped fbm field; bands push the warp around,
// triggers inject bright blooms at slot-hashed positions
void mainImage(out vec4 fragColor, in vec2 uv) {
  vec2 p = ccoord(uv) * 2.2;
  float t = u_time * 0.18;

  vec2 w1 = vec2(fbm(p + vec2(t, -t)), fbm(p + vec2(-t * 1.3, t * 0.7)));
  vec2 w2 = vec2(fbm(p + 3.0 * w1 + vec2(1.7, 9.2)), fbm(p + 3.0 * w1 + vec2(8.3, 2.8)));
  float f = fbm(p + (2.0 + 2.5 * u_bands.y) * w2 + u_seed * 17.0);

  vec3 col = mix(
    hue(0.6 + u_centroid * 0.3 + u_seed) * 0.4,
    hue(0.05 + u_centroid * 0.5 + u_seed),
    smoothstep(0.25, 0.85, f)
  );
  col *= f * (0.3 + u_rms * 2.8 + u_bands.x * 0.8);

  for (int i = 0; i < 8; i++) {
    float env = u_hits[i];
    if (env < 0.003) continue;
    float fi = float(i);
    vec2 c = (vec2(hash12(vec2(fi, u_seed * 100.0)), hash12(vec2(u_seed * 100.0, fi))) - 0.5) * 1.8;
    float d = length(ccoord(uv) * 2.2 - c);
    col += env * hue(fi / 8.0 + 0.3 + u_seed) * smoothstep(0.9 * env + 0.1, 0.0, d) * 1.4;
  }

  col += u_bands.z * 0.15 * vec3(f);
  fragColor = vec4(col, 1.0);
}
