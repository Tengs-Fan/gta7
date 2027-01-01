// The clouds' map: a panorama of the sky's cumulus, or of a rain deck, seen from the camera, marched through a volume of
// cloud a few tiles a frame and laid over the sky dome (sky.ts) at two texture reads a pixel. A cloud needs some two
// hundred reads to look like one (its billows, and the way light goes through them), which no tier can pay at every pixel
// of every frame; clouds change slowly, so the map pays them over a second or two instead. It holds light, not colour:
// how much of the sun, of the sky and of the ground each cloud takes, and how much of it there is, so the dome colours
// it every frame and a sunset does not wait for the next map.
//
// Two finished maps are shown at once, the newer fading in while a third is drawn, and each is read where its clouds now
// stand (`off`), so neither the wind, the camera nor the change of map moves a cloud against the world.

import * as THREE from 'three';
import { BILLOW_SIZE, FIELD_SWAY, SKY_NOISE_SIZE, billowTexture } from './skyNoise';

/** The tiers' maps: size, the tiles a map is drawn in (one a frame), samples through the slab, and samples towards the light. */
export const CLOUD_MAP = {
  high: { width: 4096, height: 768, cols: 16, rows: 8, steps: 64, taps: 5 },
  medium: { width: 2048, height: 512, cols: 16, rows: 8, steps: 44, taps: 4 },
  low: { width: 1536, height: 384, cols: 16, rows: 8, steps: 32, taps: 3 },
} as const;
export type CloudMapTier = keyof typeof CLOUD_MAP;

/** The panorama's rows bunch towards the horizon, where the far clouds are small: row = (elevation / 90 degrees) ^ (1 / this). */
export const MAP_ROW_POW = 1.4;
/** The billows' tiles (m): the cauliflower heads (650 m down to 160), and the crumble on them (180 m down to 45). */
export const BILLOW_TILE = { heads: 2100, crumble: 640 } as const;
/** The clouds end this far out (m), where the haze has four fifths of them. */
const FAR = 60000;

/** Everything a map is drawn from; one map is drawn whole from one of these, however many frames it takes. */
export interface CloudScene {
  /** Game hours since the first day began (skyHours). */
  hours: number;
  /** The camera (m, world), its height over the sea. */
  camX: number;
  camZ: number;
  camY: number;
  /** How far the clouds have drifted (m, world xz) since the game's first day. */
  driftX: number;
  driftZ: number;
  /** The field's frame (unit xz), and its two reads' offsets in tiles (layerOffset), and the billows' (xyz of each). */
  readonly frame: THREE.Vector2;
  readonly offBase: THREE.Vector2;
  readonly offSway: THREE.Vector2;
  readonly offHeads: THREE.Vector3;
  readonly offCrumble: THREE.Vector3;
  /** The field value a cloud starts at, and the slab: its base and thickness (m), and how far it is a flat deck (0..1). */
  threshold: number;
  base: number;
  thick: number;
  flat: number;
  /** Towards the light that falls on the clouds. */
  readonly light: THREE.Vector3;
}

export function newCloudScene(): CloudScene {
  return {
    hours: Number.NaN, camX: 0, camZ: 0, camY: 2, driftX: 0, driftZ: 0,
    frame: new THREE.Vector2(1, 0), offBase: new THREE.Vector2(), offSway: new THREE.Vector2(), offHeads: new THREE.Vector3(), offCrumble: new THREE.Vector3(),
    threshold: 0.6, base: 1500, thick: 1300, flat: 0, light: new THREE.Vector3(0, 1, 0),
  };
}

function copyScene(to: CloudScene, from: CloudScene): void {
  to.hours = from.hours;
  to.camX = from.camX;
  to.camZ = from.camZ;
  to.camY = from.camY;
  to.driftX = from.driftX;
  to.driftZ = from.driftZ;
  to.frame.copy(from.frame);
  to.offBase.copy(from.offBase);
  to.offSway.copy(from.offSway);
  to.offHeads.copy(from.offHeads);
  to.offCrumble.copy(from.offCrumble);
  to.threshold = from.threshold;
  to.base = from.base;
  to.thick = from.thick;
  to.flat = from.flat;
  to.light.copy(from.light);
}

/**
 * Whether the sky jumped between two frames (a clock set, a weather imposed at once, a trip across the county), where
 * the clock's own pace, a weather coming on in six seconds and the fastest aircraft change it a hundredth as much a
 * frame. The maps are then drawn anew within the frame, since fading would show the old sky.
 */
export function sceneJumped(was: CloudScene, now: CloudScene): boolean {
  return (
    !(Math.abs(now.hours - was.hours) < 0.15) ||
    Math.hypot(now.camX - was.camX, now.camZ - was.camZ) > 300 ||
    Math.abs(now.threshold - was.threshold) > 0.03 ||
    Math.abs(now.flat - was.flat) > 0.1
  );
}

/** Height (m) at which a map is held against the world: a third of the way up the slab, among what is seen of the clouds. */
export function cloudHold(s: { base: number; thick: number }): number {
  return s.base + 0.3 * s.thick;
}

const f = (x: number, d = 1): string => x.toFixed(d);

/** GLSL for the dome: a map read where the clouds seen along `d` stood when it was drawn (`off`: xz m, and the camera's height then). */
export const CLOUD_MAP_READ = /* glsl */ `
vec4 cloudMap(sampler2D map, vec3 d, vec3 off) {
  float k = (uCloudHold - uCamY) / d.y;
  vec3 p = vec3(d.x * k + off.x, uCloudHold - off.y, d.z * k + off.z);
  vec2 uv = vec2(atan(p.z, p.x) * 0.15915494, pow(atan(p.y, length(p.xz)) * 0.63661977, ${f(1 / MAP_ROW_POW, 6)}));
  return textureLod(map, uv, 0.0);
}`;

const MAP_VS = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`;

/** The map's fragment shader for a field whose cumulus tile is `tile.base` m across and its sway `tile.sway`, turned by `turn` rad. */
function mapShader(tile: { base: number; sway: number; turn: number; rise: number }): string {
  return /* glsl */ `
uniform sampler2D uNoise;
uniform highp sampler3D uBillows;
uniform vec2 uFrame;
uniform vec2 uOffBase;
uniform vec2 uOffSway;
uniform vec3 uOffHeads;
uniform vec3 uOffCrumble;
uniform float uCamY;
uniform float uThreshold;
uniform float uBase;
uniform float uThick;
uniform float uFlat;
uniform vec3 uLight;
uniform int uSteps;
uniform int uTaps;
uniform float uTexel;
varying vec2 vUv;

const mat2 TURN = mat2(${f(Math.cos(tile.turn), 6)}, ${f(-Math.sin(tile.turn), 6)}, ${f(Math.sin(tile.turn), 6)}, ${f(Math.cos(tile.turn), 6)});

// The cloud round a point (m; xz from the camera in the field's frame, y over the sea): how deep the point lies in it
// (m, negative outside), before the crumble; \`top\` how far up the slab the cloud there stands, \`y\` how far up the point is,
// \`lump\` how heavy a deck hangs there (about -0.5 to 0.5).
// The plan comes from the flat tile and the round heads from the cube, over a base kept flat.
float depthIn(vec3 p, float lod, out float top, out float y, out float lump) {
  vec2 m = textureLod(uNoise, uOffBase + p.xz / ${f(tile.base)}, lod + 2.5).rg;
  float sway = textureLod(uNoise, uOffSway + TURN * p.xz / ${f(tile.sway)}, 0.0).g;
  float e = (m.r + ${f(FIELD_SWAY, 2)} * (sway - 0.5) - uThreshold) / ${f(tile.rise, 3)};
  float grown = clamp(0.4 + 1.3 * (m.g - 0.25), 0.4, 1.0);
  // The sides rise steeply and the crown levels off: a dome, where a height in step with the distance in is a tent.
  float crown = 0.4 * pow(clamp(e / 0.8, 0.0, 1.0), 0.35) + 0.6 * pow(clamp(e / 1.5, 0.0, 1.0), 1.3);
  top = mix(crown * grown, clamp(e * 1.6, 0.0, 1.0) * (0.25 + 0.5 * m.g), uFlat);
  // A deck sags where it is thick, so its underside has relief to take the light by.
  float low = uBase - uFlat * 420.0 * (m.g - 0.35) * clamp(e, 0.0, 1.0);
  y = (p.y - low) / uThick;
  float s = min((top - y) * uThick, e * 700.0);
  float n = textureLod(uBillows, uOffHeads + p / ${f(BILLOW_TILE.heads)}, max(0.0, lod - 1.0)).r;
  lump = (m.g - 0.5) * 0.9 + (n - 0.47);
  // The heads swell above the base, so the crumbling below does not whittle a small cloud to a point.
  s += mix((n - 0.5) * 640.0 * (0.6 + 0.4 * smoothstep(0.0, 0.3, y)) + 90.0 * smoothstep(0.0, 0.12, y), (n - 0.5) * 224.0, uFlat);
  return min(s, (p.y - low) * 1.6);
}

void main() {
  float az = vUv.x * 6.2831853;
  float el = pow(vUv.y, ${f(MAP_ROW_POW, 2)}) * 1.5707963;
  vec3 d = vec3(cos(el) * cos(az), sin(el), cos(el) * sin(az));
  gl_FragColor = vec4(0.0);
  if (d.y < 0.012) return;
  // The ray and the light in the field's frame.
  vec3 r = vec3(dot(d.xz, uFrame), d.y, dot(d.xz, vec2(-uFrame.y, uFrame.x)));
  vec3 L = vec3(dot(uLight.xz, uFrame), uLight.y, dot(uLight.xz, vec2(-uFrame.y, uFrame.x)));
  float t = (uBase - 280.0 * uFlat - uCamY) / d.y;
  float end = min((uBase + uThick * 1.08 - uCamY) / d.y, ${f(FAR)});
  if (t >= end) return;
  float ds = (end - t) / float(uSteps);
  float through = 1.0;
  vec3 sum = vec3(0.0);
  float tWas = t;
  float sWas = -1.0;
  bool inside = false;
  for (int i = 0; i < 160; i++) {
    if (t > end || through < 0.02) break;
    vec3 p = vec3(0.0, uCamY, 0.0) + r * t;
    float lod = max(0.0, log2(t * uTexel * ${f(SKY_NOISE_SIZE / tile.base, 6)}));
    float top;
    float y;
    float lump;
    float s = depthIn(p, lod, top, y, lump);
    if (s < -40.0) {
      inside = false;
      tWas = t;
      sWas = s;
      // Clear air: on by a share of the way to the nearest cloud.
      t += clamp(-s * 0.6, max(14.0, t * uTexel), ds * 2.0);
      continue;
    }
    float crumble = textureLod(uBillows, uOffCrumble + p / ${f(BILLOW_TILE.crumble)}, max(0.0, log2(t * uTexel * ${f(BILLOW_SIZE / BILLOW_TILE.crumble, 6)}))).r;
    s -= (0.62 - crumble) * 170.0 * mix(0.35, 1.0, smoothstep(0.0, 0.25, y)) * (1.0 - 0.5 * uFlat);
    if (s > 0.0 && !inside) {
      // The first step into a cloud goes back to its skin: where a step happens to land inside would show as grain.
      inside = true;
      t = mix(tWas, t, sWas / (sWas - s));
      continue;
    }
    tWas = t;
    sWas = min(s, -0.01);
    // Fine steps through the cloud's skin, longer ones once little of what lies behind shows.
    float step = max(14.0, t * uTexel * 0.8) * (1.0 + 3.0 * (1.0 - through));
    if (s > 0.0) {
      // Vapour thins out towards its skin over a good hundred metres, and thinner still in rags: an edge one can see through.
      float dens = smoothstep(0.0, mix(210.0, 90.0, uFlat), s);
      dens *= mix(0.35 + 0.65 * smoothstep(0.34, 0.6, crumble), 1.0, max(uFlat, dens));
      float a = 1.0 - exp(-dens * step * 0.021);
      // Towards the light: the cloud the light has crossed to get here.
      float tau = dens * 20.0;
      float reach = 0.0;
      float hop = 45.0;
      for (int k = 0; k < 5; k++) {
        if (k >= uTaps) break;
        reach += hop;
        float t1;
        float y1;
        float l1;
        float s1 = depthIn(p + L * reach, lod, t1, y1, l1);
        tau += smoothstep(-20.0, 90.0, s1) * hop;
        hop *= 1.9;
      }
      // Light scattered many times goes deeper than light scattered once: three falls of it.
      float sun = 0.62 * exp(-tau * 0.022) + 0.28 * exp(-tau * 0.006) + 0.1 * exp(-tau * 0.0018);
      float over = max(top - y, 0.0) * uThick;
      float sky = 0.18 + 0.82 * exp(-over / 420.0 - (0.5 - min(crumble, 0.5)) * 0.6);
      // A deck is lit through: light where it is thin, dark where it hangs heavy.
      sky = mix(sky, clamp(0.5 - 1.5 * lump, 0.08, 1.2) * (0.85 + 0.3 * crumble), uFlat);
      float ground = exp(-max(y, 0.0) * uThick / 380.0);
      sum += through * a * vec3(sun, min(sky, 1.0), ground);
      through *= 1.0 - a;
    }
    t += step;
  }
  float a = (1.0 - through) / 0.98;
  gl_FragColor = vec4(sum, min(a, 1.0));
}`;
}

/** The maps, what each was drawn from, and the drawing of the next. */
export class CloudMap {
  /** The dome's uniforms: the two maps shown, how far the second has faded in, and each one's place (see CLOUD_MAP_READ). */
  readonly uniforms = {
    uCloudA: { value: null as THREE.Texture | null },
    uCloudB: { value: null as THREE.Texture | null },
    uCloudFade: { value: 0 },
    uCloudOffA: { value: new THREE.Vector3() },
    uCloudOffB: { value: new THREE.Vector3() },
  };
  /** Whole maps drawn at once, in one frame: at the start, after a jump, a change of tier or a context restore. */
  redraws = 0;
  private tier: CloudMapTier = 'high';
  private targets: THREE.WebGLRenderTarget[] = [];
  /** The scene each target was drawn from. */
  private readonly scenes = [newCloudScene(), newCloudScene(), newCloudScene()];
  /** The sky a frame ago (see sceneJumped). */
  private readonly last = newCloudScene();
  /** Tiles drawn of the map in progress (targets[2]). */
  private tile = 0;
  private stale = true;
  private readonly noise3 = billowTexture();
  private readonly mat: THREE.ShaderMaterial;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.Camera();
  private readonly quad: THREE.Mesh;

  constructor(
    private readonly renderer: THREE.WebGLRenderer,
    noise: THREE.Texture,
    tile: { base: number; sway: number; turn: number; rise: number },
  ) {
    const s = this.scenes[2]!;
    this.mat = new THREE.ShaderMaterial({
      vertexShader: MAP_VS,
      fragmentShader: mapShader(tile),
      depthTest: false,
      depthWrite: false,
      blending: THREE.NoBlending,
      uniforms: {
        uNoise: { value: noise },
        uBillows: { value: this.noise3 },
        // The scene of the map in progress: these vectors are its own.
        uFrame: { value: s.frame },
        uOffBase: { value: s.offBase },
        uOffSway: { value: s.offSway },
        uOffHeads: { value: s.offHeads },
        uOffCrumble: { value: s.offCrumble },
        uLight: { value: s.light },
        uCamY: { value: 2 },
        uThreshold: { value: 0.6 },
        uBase: { value: 1500 },
        uThick: { value: 1300 },
        uFlat: { value: 0 },
        uSteps: { value: 64 },
        uTaps: { value: 5 },
        uTexel: { value: 0.0015 },
      },
    });
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.mat);
    this.quad.frustumCulled = false;
    this.scene.add(this.quad);
  }

  /** What the newer of the two maps shown was drawn from. */
  get drawnFrom(): Readonly<CloudScene> {
    return this.scenes[1]!;
  }

  setTier(tier: CloudMapTier): void {
    if (tier === this.tier && this.targets.length > 0) return;
    this.tier = tier;
    this.free();
  }

  /** The maps' pixels are gone (a lost WebGL context): the next update draws them again. */
  invalidate(): void {
    this.stale = true;
  }

  /** Draws the next tile of the map in progress for the sky as it is now, and places the two shown over it. */
  update(now: CloudScene): void {
    const t = CLOUD_MAP[this.tier];
    if (this.targets.length === 0) {
      for (let i = 0; i < 3; i++) {
        const target = new THREE.WebGLRenderTarget(t.width, t.height, { depthBuffer: false, magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.ClampToEdgeWrapping });
        target.texture.name = `sky-clouds-${i}`;
        target.scissorTest = true;
        this.targets.push(target);
      }
      this.stale = true;
    }
    const jumped = sceneJumped(this.last, now);
    copyScene(this.last, now);
    if (this.stale || jumped) {
      this.stale = false;
      this.redraws++;
      this.tile = 0;
      this.begin(now);
      this.draw(0, 0, t.width, t.height);
      this.turnOver();
      // Both maps shown are the new one.
      copyScene(this.scenes[0]!, this.scenes[1]!);
      this.uniforms.uCloudA.value = this.targets[1]!.texture;
    } else {
      if (this.tile === 0) this.begin(now);
      const w = t.width / t.cols;
      const h = t.height / t.rows;
      this.draw((this.tile % t.cols) * w, Math.floor(this.tile / t.cols) * h, w, h);
      this.tile++;
      if (this.tile === t.cols * t.rows) {
        this.tile = 0;
        this.turnOver();
      }
    }
    this.uniforms.uCloudFade.value = this.tile / (t.cols * t.rows);
    this.place(this.uniforms.uCloudOffA.value, this.scenes[0]!, now);
    this.place(this.uniforms.uCloudOffB.value, this.scenes[1]!, now);
  }

  /** From the camera now to the camera a map was drawn from, less how far the clouds have drifted since (m, xz); and that camera's height. */
  private place(out: THREE.Vector3, was: CloudScene, now: CloudScene): void {
    out.set(now.camX - was.camX - (now.driftX - was.driftX), was.camY, now.camZ - was.camZ - (now.driftZ - was.driftZ));
  }

  private begin(now: CloudScene): void {
    const t = CLOUD_MAP[this.tier];
    const s = this.scenes[2]!;
    copyScene(s, now);
    const u = this.mat.uniforms;
    // The third scene changes hands at each turn-over, and its vectors with it.
    u.uFrame!.value = s.frame;
    u.uOffBase!.value = s.offBase;
    u.uOffSway!.value = s.offSway;
    u.uOffHeads!.value = s.offHeads;
    u.uOffCrumble!.value = s.offCrumble;
    u.uLight!.value = s.light;
    u.uCamY!.value = s.camY;
    u.uThreshold!.value = s.threshold;
    u.uBase!.value = s.base;
    u.uThick!.value = s.thick;
    u.uFlat!.value = s.flat;
    u.uSteps!.value = t.steps;
    u.uTaps!.value = t.taps;
    u.uTexel!.value = (2 * Math.PI) / t.width;
  }

  private draw(x: number, y: number, w: number, h: number): void {
    const target = this.targets[2]!;
    target.scissor.set(x, y, w, h);
    const before = this.renderer.getRenderTarget();
    this.renderer.setRenderTarget(target);
    this.renderer.render(this.scene, this.camera);
    this.renderer.setRenderTarget(before);
  }

  /** The finished map becomes the newer of the two shown, the older's target the next to draw in. */
  private turnOver(): void {
    this.targets.push(this.targets.shift()!);
    this.scenes.push(this.scenes.shift()!);
    this.uniforms.uCloudA.value = this.targets[0]!.texture;
    this.uniforms.uCloudB.value = this.targets[1]!.texture;
  }

  private free(): void {
    for (const t of this.targets) t.dispose();
    this.targets = [];
    this.tile = 0;
  }

  dispose(): void {
    this.free();
    this.noise3.dispose();
    this.mat.dispose();
    this.quad.geometry.dispose();
  }
}
