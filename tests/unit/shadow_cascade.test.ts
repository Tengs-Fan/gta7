// The sun's shadow at the close camera (shadowCascade.ts): High's near cascade is the second shadowed directional
// light, after the sun, and the only one the patched loop leaves unlit; Medium and Low have none; both maps stay on
// whole texels as the camera walks and turns; the near cascade follows the player's height; the chunk patch applies
// once and fails loudly if three's chunks change. The stub header is copied from r2_quality.test.ts (vi.mock cannot be
// shared between files).

import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { BLOOM_CEIL, bloomShare, GameRenderer } from '../../src/render/renderer';
import { BLOOM_THRESHOLD } from '../../src/render/lightSprites';
import { cascadeChunks, cascadeInstalled, installCascadeShadows, LAMP_SHADOWS, LampShadows, FAR_AHEAD, FAR_EDGES, NEAR_AHEAD, NEAR_SIZE, NEAR_SPAN, NearCascade, SHADOW_DEPTH, snapToTexels } from '../../src/render/shadowCascade';
import type { Sim } from '../../src/sim/sim';
import { makeSim, world } from './helpers';

vi.hoisted(() => {
  const g = globalThis as Record<string, unknown>;
  const ctx2d = (): unknown => {
    const store: Record<string | symbol, unknown> = {
      getImageData: (_x: number, _y: number, w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }),
      createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }),
      measureText: () => ({ width: 100 }),
      createLinearGradient: () => ({ addColorStop: () => {} }),
      createRadialGradient: () => ({ addColorStop: () => {} }),
    };
    // Every other 2D call is a no-op; property writes are kept.
    return new Proxy(store, {
      get: (o, k) => (k in o ? o[k] : () => {}),
      set: (o, k, v) => {
        o[k] = v;
        return true;
      },
    });
  };
  const canvas = (): Record<string, unknown> => ({
    width: 300,
    height: 150,
    clientWidth: 1280,
    clientHeight: 720,
    style: {},
    getContext: (kind: string) => (kind === '2d' ? ctx2d() : null),
    addEventListener: () => {},
    removeEventListener: () => {},
  });
  g.document ??= { createElement: canvas, createElementNS: canvas };
  g.window ??= { devicePixelRatio: 1, innerWidth: 1280, innerHeight: 720, addEventListener: () => {} };
});

vi.mock('three', async (importOriginal) => {
  const actual = await importOriginal<typeof import('three')>();
  class FakeWebGLRenderer {
    readonly domElement: unknown;
    readonly params: Record<string, unknown>;
    readonly info = { autoReset: true, reset: () => {}, render: { calls: 0, triangles: 0 }, programs: [] as unknown[], memory: { geometries: 0, textures: 0 } };
    readonly shadowPasses: Array<{ lights: unknown[]; shown: boolean[] }> = [];
    /** Set by a test: the groups whose visibility each shadow pass records. */
    watched: Array<{ visible: boolean }> = [];
    readonly shadowMap = { enabled: false, type: 0, render: (lights: unknown[]): void => { this.shadowPasses.push({ lights: [...lights], shown: this.watched.map((g) => g.visible) }); } };
    readonly capabilities = { getMaxAnisotropy: () => 16 };
    readonly xr = { enabled: false };
    readonly coordinateSystem = actual.WebGLCoordinateSystem;
    autoClear = true;
    outputColorSpace = '';
    toneMapping = 0;
    toneMappingExposure = 1;
    pixelRatio = 1;
    effects: unknown[] = [];
    compiles = 0;
    constructor(params: { canvas?: unknown } = {}) {
      this.params = params;
      this.domElement = params.canvas ?? new EventTarget();
    }
    setPixelRatio(r: number): void {
      this.pixelRatio = r;
    }
    setSize(): void {}
    getDrawingBufferSize(v: InstanceType<typeof actual.Vector2>): InstanceType<typeof actual.Vector2> {
      return v.set(1280, 720);
    }
    setOpaqueSort(): void {}
    setEffects(e: unknown[]): void {
      this.effects = e;
    }
    /** Render target bound at each compile() (the HDR warm-up binds a half-float one). */
    compileTargets: unknown[] = [];
    private target: unknown = null;
    setRenderTarget(t: unknown): void {
      this.target = t;
    }
    getRenderTarget(): unknown {
      return this.target;
    }
    /** Compiles of the shadow stand-ins (Effects.shadowProbes: their own scene, the main scene's lights). */
    shadowCompiles = 0;
    compile(_scene?: unknown, _camera?: unknown, targetScene?: unknown): void {
      // (Revised, mission 3 effects: the warm-up also compiles the shadow stand-ins in a scene of their own, with the
      // scene's lights; that compile is counted apart, so each warm-up is still one compile of the scene.)
      if (targetScene) {
        this.shadowCompiles++;
        return;
      }
      this.compiles++;
      this.compileTargets.push(this.target);
    }
    draws = 0;
    render(): void {
      this.draws++;
    }
    dispose(): void {}
    /** A stand-in WebGL context that records deletes (for the stale-delete guard). */
    readonly gl = {
      deleted: [] as unknown[],
      createTexture: (): object => ({}),
      deleteTexture: (o: unknown): void => {
        this.gl.deleted.push(o);
      },
    };
    getContext(): unknown {
      return this.gl;
    }
    getActiveCubeFace(): number {
      return 0;
    }
    getActiveMipmapLevel(): number {
      return 0;
    }
  }
  return { ...actual, WebGLRenderer: FakeWebGLRenderer };
});


const HDR = { renderer: '', halfFloat: true };
const W = world();

function canvas(): HTMLCanvasElement {
  return Object.assign(new EventTarget(), { width: 300, height: 150, clientWidth: 1280, clientHeight: 720, style: {}, getContext: () => null }) as unknown as HTMLCanvasElement;
}

function attachPlay(r: GameRenderer, sim: Sim): void {
  r.attach(sim);
  r.cameraCtl.mode = 'play';
  r.cameraCtl.reset(sim);
}

/** The directional lights three would count, in its order: visible, in scene order, shadow casters first (a stable sort). */
function directional(scene: THREE.Scene): THREE.DirectionalLight[] {
  const out: THREE.DirectionalLight[] = [];
  scene.traverseVisible((o) => {
    if (o instanceof THREE.DirectionalLight) out.push(o);
  });
  return out.sort((a, b) => (b.castShadow ? 1 : 0) - (a.castShadow ? 1 : 0));
}

/** A point's texel coordinates in a directional light's shadow map. */
function texelOf(light: THREE.DirectionalLight, p: THREE.Vector3): THREE.Vector2 {
  light.updateMatrixWorld(true);
  light.target.updateMatrixWorld(true);
  const cam = light.shadow.camera as THREE.OrthographicCamera;
  cam.updateProjectionMatrix();
  light.shadow.updateMatrices(light);
  const ndc = p.clone().applyMatrix4(cam.matrixWorldInverse).applyMatrix4(cam.projectionMatrix);
  const size = light.shadow.mapSize;
  return new THREE.Vector2((ndc.x * 0.5 + 0.5) * size.x, (ndc.y * 0.5 + 0.5) * size.y);
}

/** Where a point lands in a directional light's shadow camera, -1..1 across the map. */
function ndcOf(light: THREE.DirectionalLight, p: THREE.Vector3): THREE.Vector3 {
  light.updateMatrixWorld(true);
  light.target.updateMatrixWorld(true);
  const cam = light.shadow.camera as THREE.OrthographicCamera;
  cam.updateProjectionMatrix();
  light.shadow.updateMatrices(light);
  return p.clone().applyMatrix4(cam.matrixWorldInverse).applyMatrix4(cam.projectionMatrix);
}

describe('the near shadow cascade (High)', () => {
  it('is the second shadowed directional light on High, after the sun, and absent on Medium and Low', () => {
    const r = new GameRenderer(canvas(), W, { quality: 'high', fov: 68, gpu: HDR });
    expect(cascadeInstalled()).toBe(true);
    let lights = directional(r.scene);
    expect(lights).toEqual([r.env.sun, r.nearCascade.light]);
    expect(lights.every((l) => l.castShadow)).toBe(true);
    expect(r.nearCascade.light.intensity).toBe(0);
    expect(r.stats().shadowMaps).toEqual({ sun: 2048, near: NEAR_SIZE });
    r.setQuality('medium');
    lights = directional(r.scene);
    expect(lights).toEqual([r.env.sun]);
    expect(r.stats().shadowMaps).toEqual({ sun: 1024, near: 0 });
    // Medium's sun map: 6 cm along the light (it was 20 cm, which lifted shoes' shadows off the pavement).
    expect(-r.env.sun.shadow.bias * SHADOW_DEPTH).toBeCloseTo(0.06, 6);
    expect(r.env.sun.shadow.normalBias).toBe(0.08);
    r.setQuality('low');
    expect(directional(r.scene).filter((l) => l.castShadow)).toEqual([]);
    expect(r.stats().shadowMaps).toEqual({ sun: 0, near: 0 });
    r.setQuality('high');
    expect(directional(r.scene)).toEqual([r.env.sun, r.nearCascade.light]);
    r.dispose();
  });

  it('software renderers get no cascade', () => {
    const r = new GameRenderer(canvas(), W, { quality: 'high', fov: 68, gpu: { renderer: 'ANGLE SwiftShader', halfFloat: true } });
    expect(directional(r.scene).filter((l) => l.castShadow)).toEqual([]);
    r.dispose();
  });

  it('holds the player and the ground ahead of him, at his own height, and the sun map runs ahead of the camera', () => {
    const r = new GameRenderer(canvas(), W, { quality: 'high', fov: 68, gpu: HDR });
    const sim = makeSim({ world: W, startHour: 17 });
    attachPlay(r, sim);
    for (const lift of [0, 20]) {
      // Lifted 20 m (a deck, a bridge), the low sun's map would slide 19 m off him if it were placed at the ground's height.
      const p = sim.player.pos;
      p.y += lift;
      for (let k = 0; k < 8; k++) {
        r.cameraCtl.yaw = (k * Math.PI) / 4;
        r.render(1 / 60, false);
        const me = new THREE.Vector3(p.x, p.y + 1, p.z);
        const n = ndcOf(r.nearCascade.light, me);
        expect(Math.max(Math.abs(n.x), Math.abs(n.y)), `the player in the near map (yaw ${k}/8, lifted ${lift} m)`).toBeLessThan(0.6);
        const cam = r.cameraCtl.camera;
        const fwd = cam.getWorldDirection(new THREE.Vector3()).setY(0).normalize();
        const ahead = cam.position.clone().addScaledVector(fwd, 20).setY(p.y);
        const a = ndcOf(r.nearCascade.light, ahead);
        expect(Math.max(Math.abs(a.x), Math.abs(a.y)), 'the ground 20 m ahead in the near map').toBeLessThan(0.78);
        const far = cam.position.clone().addScaledVector(fwd, FAR_AHEAD + 60).setY(p.y);
        const fa = ndcOf(r.env.sun, far);
        expect(Math.max(Math.abs(fa.x), Math.abs(fa.y)), 'the street 105 m ahead in the sun map').toBeLessThan(0.95);
      }
      p.y -= lift;
    }
    r.dispose();
  });

  it('a static point moves by whole texels of the near map as the camera walks and turns', () => {
    const c = new NearCascade();
    const fracErr = (v: number) => Math.abs(v - Math.round(v));
    let worst = 0;
    for (const L of [new THREE.Vector3(0.3, 0.9, 0.2), new THREE.Vector3(-0.8, 0.25, 0.5), new THREE.Vector3(0.1, 0.12, -0.95)]) {
      L.normalize();
      const base = new THREE.Vector3(128, 2, -192);
      const eye = base.clone();
      c.place(base, L, 1, 220, eye);
      const p = new THREE.Vector3(131, 3.5, -188);
      const t0 = texelOf(c.light, p);
      for (let k = 1; k <= 40; k++) {
        // A walk and a turn: the centre swings round the camera by NEAR_AHEAD.
        const yaw = k * 0.37;
        const f = base.clone().add(new THREE.Vector3(Math.sin(k * 1.7) * 3 + Math.sin(yaw) * NEAR_AHEAD, 0, Math.cos(k * 2.3) * 3 + Math.cos(yaw) * NEAR_AHEAD));
        c.place(f, L, 1, 220, eye.copy(base).add(new THREE.Vector3(Math.sin(k * 1.7) * 3, 0, Math.cos(k * 2.3) * 3)));
        const t = texelOf(c.light, p);
        worst = Math.max(worst, fracErr(t.x - t0.x), fracErr(t.y - t0.y));
      }
    }
    expect(worst, 'sub-texel shift of a static point').toBeLessThan(1e-3);
    expect(NEAR_SPAN / NEAR_SIZE).toBeLessThan(0.02);
  });

  it('a look round in place never shifts the sun map by part of a texel, wherever the player stands (the focus swings 45 m)', () => {
    const texel = 150 / 1024;
    const L = new THREE.Vector3(-0.8, 0.25, 0.5).normalize();
    const ex = new THREE.Vector3(L.z, 0, -L.x).normalize();
    const ey = new THREE.Vector3().crossVectors(L, ex);
    const eye = new THREE.Vector3(20, 3, -14);
    const at = (yaw: number) => snapToTexels(new THREE.Vector3(eye.x + Math.sin(yaw) * FAR_AHEAD, 1, eye.z + Math.cos(yaw) * FAR_AHEAD), L, texel, eye, new THREE.Vector3());
    const t0 = at(0);
    let worst = 0;
    for (let yaw = 0.1; yaw < 6.3; yaw += 0.1) {
      const d = at(yaw).sub(t0);
      for (const e of [ex, ey]) {
        const n = d.dot(e) / texel;
        worst = Math.max(worst, Math.abs(n - Math.round(n)));
      }
    }
    expect(worst).toBeLessThan(1e-3);
  });

  it('snapToTexels moves the target by whole texels and keeps it within half a texel of the focus across the light', () => {
    const L = new THREE.Vector3(0.4, 0.5, -0.3).normalize();
    const out = new THREE.Vector3();
    const texel = NEAR_SPAN / NEAR_SIZE;
    for (let k = 0; k < 20; k++) {
      const f = new THREE.Vector3(37.3 * k, 4.2, -11.9 * k);
      snapToTexels(f, L, texel, f, out);
      const d = f.clone().sub(out);
      // What is left is along the light (moving along it changes nothing on the map) plus under a texel across it.
      d.addScaledVector(L, -d.dot(L));
      expect(d.length()).toBeLessThan(texel);
    }
  });
});

describe('the cascade chunk patch', () => {
  installCascadeShadows();
  const pars = THREE.ShaderChunk.shadowmap_pars_fragment;
  const begin = THREE.ShaderChunk.lights_fragment_begin;

  it("is in three's chunks once, and patching again changes nothing", () => {
    expect(pars.split('float gta7CascadeShadow(').length - 1).toBe(1);
    expect(begin.split('gta7CascadeShadow(').length - 1).toBe(1);
    expect(cascadeChunks(pars, begin)).toEqual({ pars, begin });
  });

  it('shades the sun (light 0) by the blend and skips the cascade light (light 1) in the directional loop only', () => {
    const dir = begin.slice(begin.indexOf('#if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )'));
    const loop = dir.slice(0, dir.indexOf('#pragma unroll_loop_end'));
    expect(loop).toContain('UNROLLED_LOOP_INDEX == 0');
    expect(loop).toContain('gta7CascadeShadow( directionalLightShadow.shadowIntensity, gta7Past )');
    expect(loop).toMatch(/#if !\( .*UNROLLED_LOOP_INDEX == 1 \)\s*RE_Direct\(/);
    // The other loops (point, spot) keep three's own.
    const spot = begin.slice(begin.indexOf('#if ( NUM_SPOT_LIGHTS > 0 )'), begin.indexOf('#if ( NUM_SUN_LIGHTS > 0 )'));
    expect(spot).not.toContain('gta7');
  });

  it('a far edge lets no light past what stands nearer than its own blocker: one filter, over all that is past half the least far distance', () => {
    const far = pars.slice(pars.indexOf('vec2 gta7Far('), pars.indexOf('float gta7Shadow('));
    // A filter lifted past 14 m where a tap met a roof 30 m off let the sun through a house 10 m off, dot by dot.
    const filters = [...far.matchAll(/gta7Lit\( directionalShadowMap\[ 0 \], c, dz, r, ([\d.]+), \d+/g)];
    expect(filters.length).toBe(1);
    expect(far.match(/gta7Lit\(/g)!.length).toBe(1);
    const least = Math.min(...FAR_EDGES.map((e) => e[0]));
    expect(Number(filters[0]![1]) * SHADOW_DEPTH).toBeCloseTo(least / 2, 2);
  });

  it("throws when three's chunks no longer have the lines it patches", () => {
    const fresh = (s: string) => s.replace(/\n#if defined\( USE_SHADOWMAP \) && defined\( SHADOWMAP_TYPE_PCF \) && NUM_DIR_LIGHT_SHADOWS > 1\n\/\/ gta7-cascade[\s\S]*$/, '');
    expect(() => cascadeChunks(fresh(pars), 'nothing to patch')).toThrow(/lights_fragment_begin/);
  });
});

describe('the street lamps\' shadows (High, at night)', () => {
  function lamps(): THREE.SpotLight[] {
    return Array.from({ length: 6 }, (_, i) => {
      const l = new THREE.SpotLight(0xffd09a, 55, 22, 1.12, 0.75, 2);
      l.position.set(i * 12, 6.3, 0);
      l.target.position.set(i * 12, 0, 0);
      return l;
    });
  }

  it('puts the lamps lighting the player most on the shadowed lights, each lamp kept whole', () => {
    const ls = lamps();
    const sh = new LampShadows(ls);
    sh.setEnabled(true);
    expect(ls.map((l) => l.castShadow)).toEqual([true, true, false, false, false, false]);
    const before = ls.map((l) => ({ p: l.position.clone(), t: l.target.position.clone(), i: l.intensity }));
    sh.update(new THREE.Vector3(49, 1, 2));
    // The lamps at 48 and 60 m (the 5th and 6th) now light from the first two lights; every lamp is still drawn once.
    expect(ls[0]!.position.x).toBe(48);
    expect(ls[1]!.position.x).toBe(60);
    expect(ls.map((l) => l.position.x).sort((a, b) => a - b)).toEqual(before.map((b) => b.p.x));
    for (const l of ls) expect(l.target.position.x).toBe(l.position.x);
    // No map is drawn while the lamps are dark, once each has one (a shadowed light without a map fails every draw).
    for (const l of ls) l.intensity = 0;
    sh.update(new THREE.Vector3(0, 1, 0));
    expect(ls.slice(0, LAMP_SHADOWS).every((l) => l.shadow.autoUpdate)).toBe(true);
    for (const l of ls.slice(0, LAMP_SHADOWS)) (l.shadow as { map: unknown }).map = {};
    sh.update(new THREE.Vector3(0, 1, 0));
    expect(ls.slice(0, LAMP_SHADOWS).every((l) => !l.shadow.autoUpdate)).toBe(true);
    for (const l of ls.slice(0, LAMP_SHADOWS)) (l.shadow as { map: unknown }).map = null;
    sh.setEnabled(false);
    expect(ls.every((l) => !l.castShadow)).toBe(true);
  });

  it('a shadow fades in with its lamp\'s lead, so lamps change places without a pop', () => {
    const ls = [0, 1, 2, 3].map(() => new THREE.SpotLight(0xffffff, 55));
    const sh = new LampShadows(ls);
    sh.setEnabled(true);
    // Lamps every 25 m along a street; the player walks past them. The shadow each lamp throws, whatever light carries it.
    const strength = (x: number) => {
      ls.forEach((l, i) => {
        l.position.set(i * 25, 6, 0);
        l.intensity = 55;
      });
      sh.update(new THREE.Vector3(x, 1, 2));
      return [0, 1, 2, 3].map((i) => {
        const at = ls.findIndex((l) => l.position.x === i * 25);
        return at < LAMP_SHADOWS ? ls[at]!.shadow.intensity : 0;
      });
    };
    let last = strength(0);
    let worst = 0;
    for (let x = 0.05; x <= 75; x += 0.05) {
      const now = strength(x);
      now.forEach((v, i) => { worst = Math.max(worst, Math.abs(v - last[i]!)); });
      last = now;
    }
    expect(worst).toBeLessThan(0.05);
    expect(Math.max(...strength(25))).toBe(1);
  });

  it('draws people and vehicles alone into them, and everything into the sun\'s maps', () => {
    const r = new GameRenderer(canvas(), W, { quality: 'high', fov: 68, gpu: HDR });
    const gl = r.renderer as unknown as { shadowPasses: Array<{ lights: unknown[]; shown: boolean[] }>; watched: Array<{ visible: boolean }>; shadowMap: { render(l: unknown[], s: unknown, c: unknown): void } };
    gl.watched = [r.city.group, r.props.group, r.country.group, r.crowd.group, r.vehicleParts.group];
    const lamps = r.streetLighting.group.children.filter((o): o is THREE.SpotLight => o instanceof THREE.SpotLight && o.castShadow);
    gl.shadowPasses.length = 0;
    gl.shadowMap.render([r.env.sun, r.nearCascade.light, ...lamps], r.scene, r.cameraCtl.camera);
    expect(gl.shadowPasses.map((p) => p.lights)).toEqual([[r.env.sun, r.nearCascade.light], lamps]);
    expect(gl.shadowPasses[0]!.shown).toEqual([true, true, true, true, true]);
    expect(gl.shadowPasses[1]!.shown).toEqual([false, false, false, true, true]);
    expect(gl.watched.map((g) => g.visible)).toEqual([true, true, true, true, true]);
    r.dispose();
  });

  it('only High casts them', () => {
    const r = new GameRenderer(canvas(), W, { quality: 'high', fov: 68, gpu: HDR });
    const spots = () => r.streetLighting.group.children.filter((o): o is THREE.SpotLight => o instanceof THREE.SpotLight);
    expect(spots().filter((l) => l.castShadow)).toHaveLength(LAMP_SHADOWS);
    r.setQuality('medium');
    expect(spots().filter((l) => l.castShadow)).toHaveLength(0);
    r.dispose();
  });
});

describe('the bloom\'s high pass', () => {
  it('sends only the light over the threshold, eased in, and nothing under it', () => {
    expect(bloomShare(1)).toBe(0);
    expect(bloomShare(BLOOM_THRESHOLD - 1)).toBe(0);
    // A shop window just over the threshold sent all of its light before; now a small part.
    expect(bloomShare(2.8) * 2.8).toBeLessThan(0.4);
    // A lamp's lens keeps most of it, and the share never falls as the light grows.
    expect(bloomShare(10)).toBeGreaterThan(0.7);
    let last = 0;
    for (let v = 0; v <= BLOOM_CEIL; v += 0.01) {
      const out = bloomShare(v) * v;
      expect(out).toBeGreaterThanOrEqual(last - 1e-9);
      last = out;
    }
  });
});
