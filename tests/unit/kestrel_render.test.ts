import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { mountainMesh } from '../../src/render/country/alpine';
import { kestrelCabins } from '../../src/render/country/kestrelCabin';
import { buildKestrelCounter, COUNTER_STEAM } from '../../src/render/country/kestrelCounter';
import { LodgeFire } from '../../src/render/country/kestrelFire';
import { KestrelTracks } from '../../src/render/country/kestrelTracks';
import { kestrelPosterGeometry } from '../../src/render/country/kestrelPoster';
import { buildKestrelLodge } from '../../src/render/country/kestrelLodge';
import type { CountryView } from '../../src/render/country';
import type { Effects } from '../../src/render/effects';
import { RAIN_BOX, Rain } from '../../src/render/rain';
import { buildCoverMap, coverAt } from '../../src/render/rainCover';
import { cabinOrigin, TramCamera } from '../../src/render/tramCamera';
import { KESTREL_BOX, KESTREL_STEP, kestrelGround } from '../../src/world/country/kestrel';
import { mountainSnow } from '../../src/world/country/mountainSnow';
import { TRAM_LENGTH, tramPoint } from '../../src/world/country/kestrelLift';
import { LODGE, SUMMIT } from '../../src/world/country/kestrelRoute';
import { HALL, PLATFORMS, POSTS, POSTER_FRAME, TRACK } from '../../src/world/country/kestrelVenues';
import { localX, localZ } from '../../src/world/frame';
import { makeSim, teleport, world } from './helpers';
import { installCanvasStubs } from '../support/canvasStub';

installCanvasStubs();

describe('Mount Kestrel rendering', () => {
  it('turns the same shower to snow above the hairpins and shelters the lodge and both platforms', () => {
    expect(mountainSnow(0, 170, 0)).toBe(0);
    expect(mountainSnow(-3456, 12, -656)).toBe(0);
    expect(mountainSnow(-3456, 116, -760)).toBeCloseTo(0.5);
    expect(mountainSnow(LODGE.x, LODGE.y, LODGE.z)).toBe(1);
    const cover = buildCoverMap(world());
    for (const stop of PLATFORMS) expect(coverAt(cover, stop.board.x, stop.board.z)).toBeGreaterThan(stop.y + 7);
    expect(coverAt(cover, LODGE.x, LODGE.z)).toBeGreaterThan(LODGE.y + 6);
    const rain = new Rain(cover);
    const camera = new THREE.Vector3(LODGE.x, LODGE.y + 1.5, LODGE.z);
    const frame = (dt: number, shower: number, snow: number) => rain.update(dt, camera, shower, { x: 4, z: 0 }, new THREE.Color(1, 1, 1), 0.0008, snow);
    rain.setCount(1600);
    const seeds = rain.mesh.geometry.getAttribute('aSeed') as THREE.InstancedBufferAttribute;
    const version = seeds.version;
    for (let i = 0; i < 60; i++) frame(1 / 60, 1, 1);
    const drift = rain.uniforms.uDrift!.value as THREE.Vector4;
    expect(RAIN_BOX.y - drift.y).toBeCloseTo(1.37);
    expect(drift.x).toBeGreaterThan(0);
    expect(drift.z).toBe(0);
    const freeze = drift.clone();
    frame(0, 1, 1);
    expect(drift).toEqual(freeze);
    expect(rain.drops).toBe(1600);
    frame(1 / 60, 1, 0);
    expect(rain.uniforms.uSnow!.value).toBe(0);
    expect(seeds.version).toBe(version);
    frame(1 / 60, 0, 1);
    expect(rain.drops).toBe(0);
    rain.dispose();
  });

  it('plants the drawn soles on snow, holds them in a photo, and clears the trail as fresh snow falls', () => {
    const tracks = new KestrelTracks();
    const sim = makeSim({ world: world(), police: false });
    const p = sim.player;
    teleport(sim, SUMMIT.x, SUMMIT.z);
    p.onGround = true;
    p.heading = 0;
    p.speed = 1.6;
    let phase = 0.25;
    const camera = new THREE.Vector3(SUMMIT.x, SUMMIT.y + 2, SUMMIT.z - 3);
    const feet = {
      stridePhaseOf: () => phase,
      feetOf: (_c: typeof p, out: THREE.Vector4) => {
        out.set(p.pos.x + 0.11, p.pos.z + 0.27, p.pos.x - 0.11, p.pos.z - 0.23);
        return true;
      },
    };
    const frame = (dt: number, snow = 0, scope = false) => tracks.sync(dt, camera, p, feet, snow, scope);
    const g = tracks.mesh.geometry;
    frame(0.12);
    expect(tracks.mesh.visible).toBe(false);
    phase = 0.65;
    frame(0.12);
    const stride = g.drawRange.count;
    expect(stride).toBeGreaterThan(0);
    const pos = g.getAttribute('position');
    const check = (start: number, right: boolean) => {
      let center = 0;
      for (let i = start; i < start + stride; i++) {
        const k = g.getIndex()!.getX(i);
        const x = pos.getX(k), z = pos.getZ(k);
        center += x;
        expect(pos.getY(k) - kestrelGround(x, z)).toBeCloseTo(0.007, 3);
      }
      expect(center / stride - SUMMIT.x).toBeCloseTo(right ? -0.11 : 0.11, 2);
    };
    check(0, true);
    phase = 0.07;
    p.pos.z += 0.74;
    frame(0.12);
    expect(g.drawRange.count).toBe(2 * stride);
    check(stride, false);
    for (let i = 0; i < 240; i++) frame(0);
    phase = 0.6;
    frame(0.12, 0, true);
    expect(g.drawRange.count).toBe(2 * stride);
    teleport(sim, LODGE.x, LODGE.z);
    p.onGround = true;
    p.speed = 1.6;
    frame(0.12);
    phase = 0.1;
    frame(0.12);
    expect(g.drawRange.count).toBe(2 * stride);
    frame(20, 1);
    expect(tracks.mesh.visible).toBe(false);
    expect(g.drawRange.count).toBe(0);
  });

  it('shares physical samples across detail levels, with no downward faces or invalid shading data', () => {
    const { minX, maxX, minZ, maxZ } = KESTREL_BOX;
    for (const step of [KESTREL_STEP, KESTREL_STEP * 4]) {
      const g = mountainMesh(step, 12);
      const p = g.getAttribute('position');
      const width = (maxX - minX) / step + 1;
      expect(p.count).toBe(width * ((maxZ - minZ) / step + 1));
      for (const a of Object.values(g.attributes)) {
        expect(a.count).toBe(p.count);
        expect(a.array.every(Number.isFinite)).toBe(true);
      }
      let worst = 0, minSky = 1, maxSky = 0;
      const light = g.getAttribute('aShoulder');
      for (let i = 0; i < p.count; i++) {
        const y = kestrelGround(p.getX(i), p.getZ(i));
        worst = Math.max(worst, Math.abs(y - p.getY(i)));
        minSky = Math.min(minSky, light.getY(i));
        maxSky = Math.max(maxSky, light.getY(i));
      }
      expect(worst).toBeLessThan(0.00001);
      expect(minSky).toBeGreaterThan(0);
      expect(maxSky).toBe(1);
      const idx = g.getIndex()!.array;
      let area = Infinity;
      for (let i = 0; i < idx.length; i += 3) {
        const a = idx[i]!, b = idx[i + 1]!, c = idx[i + 2]!;
        area = Math.min(area, (p.getZ(b) - p.getZ(a)) * (p.getX(c) - p.getX(a)) - (p.getX(b) - p.getX(a)) * (p.getZ(c) - p.getZ(a)));
      }
      expect(area).toBe(step * step);
      g.dispose();
    }
  });

  it('fits the printed race board to the stone base without blocking the bike or the driveway', () => {
    const y = PLATFORMS[0]!.y;
    const { body, art } = kestrelPosterGeometry(POSTER_FRAME, y);
    let width = 0, depth = 0;
    for (const g of [body, art]) {
      const pos = g.getAttribute('position');
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i), z = pos.getZ(i);
        width = Math.max(width, Math.abs(localX(POSTER_FRAME, x, z)));
        depth = Math.max(depth, Math.abs(localZ(POSTER_FRAME, x, z)));
      }
      g.computeBoundingBox();
      expect(g.boundingBox!.max.y).toBeLessThan(y + 3.16);
    }
    expect(width).toBeCloseTo(2.3, 2);
    expect(depth).toBeCloseTo(0.47, 2);
    expect(body.boundingBox!.min.y).toBeLessThanOrEqual(y);
    expect(world().isFree(POSTER_FRAME.x, POSTER_FRAME.z, 0.45, true)).toBe(false);
    expect(world().isFree(-3469.2, -660, 0.8, true)).toBe(true);
  });

  it('shares the cabin finish but moves both pairs of doors in each car', () => {
    const cars = kestrelCabins();
    const matrix = new THREE.Matrix4();
    for (const part of ['hull', 'interior', 'windows', 'carriage', 'lights', 'doors', 'door-linings', 'door-windows']) {
      const a = cars.up.getObjectByName('kestrel-' + part) as THREE.Mesh;
      const b = cars.down.getObjectByName('kestrel-' + part) as THREE.Mesh;
      expect(a).not.toBe(b);
      expect(a.geometry).toBe(b.geometry);
      expect(a.material).toBe(b.material);
      expect(a.geometry.getAttribute('position').array.every(Number.isFinite)).toBe(true);
    }
    for (const k of [1, 0.5, 0]) {
      cars.doors(k);
      for (const side of [cars.up, cars.down]) for (const part of ['doors', 'door-linings', 'door-windows']) {
        const mesh = side.getObjectByName('kestrel-' + part) as THREE.InstancedMesh;
        for (let i = 0; i < 2; i++) {
          mesh.getMatrixAt(i, matrix);
          expect(matrix.elements[14]).toBeCloseTo((i ? -1 : 1) * k * 0.68);
        }
      }
    }
    const lamp = (cars.up.getObjectByName('kestrel-lights') as THREE.Mesh).material as THREE.MeshStandardMaterial;
    const day = lamp.emissiveIntensity;
    cars.night(1);
    expect(lamp.emissiveIntensity).toBeGreaterThan(day);
  });

  it('keeps the exterior camera above the cut and away from posts on either side, even with the stick held', () => {
    const tram = new TramCamera(), camera = new THREE.PerspectiveCamera(60, 16 / 9);
    const body = new THREE.Object3D();
    let ground = Infinity, post = Infinity, error = 0;
    const point = new THREE.Vector3(), subject = new THREE.Vector3();
    for (const from of [0, 1]) for (const up of [-1, 1]) {
      for (const dx of [-1, 0, 1]) for (const dy of [-1, 0, 1]) {
        tram.reset();
        tram.next();
        tram.look(dx, dy);
        for (let i = 0; i <= 500; i++) {
          const t = i / 500;
          const u = from ? 1 - t : t;
          const side = from ? -up : up;
          const rail = tramPoint(u, TRACK * side);
          cabinOrigin(body, u, side);
          error = Math.max(error, Math.hypot(rail.x - body.position.x, rail.y - body.position.y - 7, rail.z - body.position.z));
          tram.update(camera, { from, t }, false, up);
          // Check the whole sight line. A camera outside the station can still look straight into a post.
          subject.copy(body.position);
          subject.y += 1.5;
          for (let j = 0; j <= 12; j++) {
            const { x, y, z } = point.lerpVectors(camera.position, subject, j / 12);
            ground = Math.min(ground, y - kestrelGround(x, z));
            if (Math.min(u, 1 - u) * TRAM_LENGTH > 20) continue;
            for (const { frame } of PLATFORMS) {
              const a = Math.abs(localX(frame, x, z)) - POSTS.x;
              const b = Math.abs(localZ(frame, x, z)) - POSTS.z;
              post = Math.min(post, Math.max(Math.abs(a), Math.abs(b)) - POSTS.half);
            }
          }
        }
      }
    }
    expect(error).toBeLessThan(0.00001);
    expect(ground).toBeGreaterThan(0.32);
    expect(post).toBeGreaterThan(0.32);
  });

  it('owns its art, places steam above the slab, and returns the shared fire lamp when the viewer leaves', () => {
    const textures: THREE.Texture[] = [];
    const parts = new Map<string, THREE.BufferGeometry>();
    const roofs: number[][] = [];
    const view = {
      city: { kitTextures: textures, overhangs: { add: (...args: number[]) => roofs.push(args) }, wet: { uniforms: { uPuddleTex: { value: null } } } },
      add: (g: THREE.BufferGeometry, _mat: THREE.Material, opts: { name: string }) => parts.set(opts.name, g),
    } as unknown as CountryView;
    buildKestrelLodge(view, LODGE.x, LODGE.z, LODGE.y)(1);
    buildKestrelCounter(view)(1);
    const hearth = new LodgeFire(view);
    expect(roofs).toContainEqual([LODGE.x - 5, LODGE.z - 7.6, LODGE.x + 5, LODGE.z + 9.1, LODGE.y + 4.43]);
    expect(new Set(textures).size).toBe(3);
    expect(parts.has('kestrel-fire')).toBe(true);
    for (const [, mesh] of parts) {
      expect(mesh.getAttribute('position').array.every(Number.isFinite)).toBe(true);
      mesh.computeBoundingBox();
      expect(mesh.boundingBox!.min.y).toBeGreaterThan(LODGE.y - 2);
    }
    const steam: number[][] = [], powers: number[] = [];
    const effects = {
      fireLight: (_x: number, _y: number, _z: number, power: number) => { powers.push(power); return true; },
      vapour: (x: number, y: number, z: number, _dt: number, smoke: boolean) => {
        if (!smoke) steam.push([localX(HALL, x, z), y - LODGE.y, localZ(HALL, x, z)]);
      },
    } as unknown as Effects;
    hearth.sync(effects, 1 / 60, LODGE, 2, false);
    expect(steam.length).toBe(COUNTER_STEAM.length);
    for (const [x, y, z] of steam) {
      expect(x).toBeLessThan(-2.48);
      expect(y).toBeGreaterThan(1.13);
      expect(Math.abs(z!)).toBeLessThan(3);
    }
    hearth.sync(effects, 1 / 60, { x: 0, y: 0, z: 0 }, 3, false);
    expect(powers).toEqual([expect.any(Number), 0]);
    hearth.sync(effects, 1 / 60, LODGE, 4, false);
    hearth.sync(effects, 1 / 60, LODGE, 5, true);
    expect(powers).toHaveLength(3);
    expect(powers[2]).toBeGreaterThan(0);
  });
});
