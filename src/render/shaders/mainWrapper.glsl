// Appended after the scene source: bridges mainImage to gl_FragColor.
void main() {
  vec4 c = vec4(0.0, 0.0, 0.0, 1.0);
  mainImage(c, vUv);
  gl_FragColor = c;
}
