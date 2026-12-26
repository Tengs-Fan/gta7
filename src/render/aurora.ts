// Upright sheets of light above the northern horizon. Project a view ray
// along the tilted field lines to get its bearing and rise per unit range.
// The same large folds in the sky also tint the reflection on open water.
const FIELD = /* glsl */ `
uniform vec2 uAurora;

vec3 auroraField(vec3 d) {
  vec2 p = d.xz - vec2(-0.085, 0.17) * d.y;
  float az = atan(p.x, -p.y);
  float rise = d.y / max(0.01, length(p));
  float edge = smoothstep(0.025, 0.19, d.y) * (1.0 - smoothstep(0.89, 1.61, abs(az)));
  return vec3(az, rise, edge * (1.0 - smoothstep(-0.02, 0.12, d.z)) * uAurora.x);
}

// The intersection of a sightline with the sheet, in units of the green
// lower edge's height. Keep the folds for the rays that rise out of them.
vec3 auroraFold(vec2 view, float off, float t, float range, vec2 detail) {
  float q = view.x + off;
  float curl = sin(4.6 * q - 0.054 * t + 1.8 * detail.y);
  float fold = sin(9.2 * q + 0.063 * t + curl * 1.75 + detail.x * 1.8);
  float depth = 0.98 + 0.226 * curl + 0.152 * fold + 0.21 * detail.y + 0.5 * (1.0 - cos(view.x));
  return vec3(curl, fold, range * depth * view.y - 1.0);
}
`;

export const AURORA_SKY = /* glsl */ `
${FIELD}

vec3 curtain(vec2 view, float off, float t, float range, float lod) {
  float q = view.x + off;
  vec2 noise = textureLod(uSkyNoise, vec2(q * 0.195 + t * 0.003, off - t * 0.001), 1.25).rg;
  vec3 f = auroraFold(view, off, t, range, noise - 0.5);
  float z = f.z;

  // Two scales of rays follow the folds. Only the finer ripples need
  // softening in a small viewport or when seen in a mirror.
  float x = q + 0.071 * f.x + 0.038 * f.y;
  vec4 beam = textureLod(uSkyNoise, vec2(4.32 * x + 0.016 * t, t * 0.017 + off + 0.008 * z), lod);
  vec2 bands = textureLod(uSkyNoise, vec2(1.09 * x - 0.009 * t, off + 0.02 * z + t * 0.0032), 0.8).gb;
  float streak = mix(beam.a, beam.r, 0.22);
  float brightness = 0.10 + 1.64 * smoothstep(0.25, 0.846, bands.x) * (0.45 + 0.86 * noise.g);
  float rays = (0.6 + streak) * (0.35 + 0.64 * streak + 0.29 * bands.y);

  // The lower rim cuts off sharply. Above it, fine shafts trail away
  // through turquoise into a much fainter wash of violet.
  float column = smoothstep(-0.128, 0.015, z) * exp(-max(0.0, z) * (2.3 + 1.8 * noise.r));
  float top = smoothstep(0.06, 0.82, z);
  vec3 glow = mix(vec3(0.118, 0.99, 0.456), vec3(0.06, 0.68, 0.89), top) * column;
  glow += vec3(0.044, 0.20, 0.083) * exp(-abs(z) * 14.0);
  glow += vec3(0.53, 0.076, 0.55) * (top + 0.027) * exp(-abs(z - 0.3) * 1.8);
  return glow * rays * brightness;
}

vec3 northernLights(vec3 d, float pix) {
  vec3 field = auroraField(d);
  float lod = log2(max(1.0, pix * 1000.0));
  float t = uAurora.y;
  vec3 light = curtain(field.xy, 0.32, t, 2.63, lod)
             + curtain(field.xy, 2.6, t * 0.91, 4.22, lod) * 0.48
             + curtain(field.xy, 5.14, t * 0.76, 1.64, lod) * 0.42;
  return light * 0.135 * field.z;
}
`;

// Ripples blur the fine rays away. Only the two lower arcs reach grazing
// water at appreciable strength. This costs no additional texture units.
export const AURORA_REFLECTION = /* glsl */ `
${FIELD}

vec3 auroraReflection(vec3 d) {
  if (uAurora.x <= 0.0 || d.y <= 0.025 || d.z >= 0.12) return vec3(0.0);
  vec3 field = auroraField(d);
  float a = auroraFold(field.xy, 0.32, uAurora.y, 2.63, vec2(0.0)).z;
  float b = auroraFold(field.xy, 2.6, uAurora.y * 0.91, 4.22, vec2(0.0)).z;
  float arc = exp(-abs(a - 0.06) * 3.3) + 0.48 * exp(-abs(b - 0.06) * 3.3);
  return (vec3(0.008, 0.063, 0.036) * arc + vec3(0.009, 0.002, 0.016) * exp(-abs(a - 0.74) * 1.7)) * field.z;
}
`;
