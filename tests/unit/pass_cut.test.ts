import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { GeoBuilder } from '../../src/render/geo';
import { landPatch } from '../../src/render/country/land';
import { barePassRock, passBands, passCutGeometry, passRockMaterial, PASS_STONE } from '../../src/render/country/passCut';
import { WetGround } from '../../src/render/wetGround';
import { PASS_Z } from '../../src/world/country';
import { fireRoadLine, FIRE_ROAD_W } from '../../src/world/country/hills';
import { world } from './helpers';

const w = world();
const country = w.layout.country;
const geo = passCutGeometry(country);
const p = geo.getAttribute('position');
const index = geo.index!;

/** Cast through the ground's two triangles at this spot (ground.ts). Its chords can sit above the sim's analytic
 * ground by more than a stone's entire height. Include the real cell boundary through the cut at X = -1536. */
function passCell(far: boolean, minX: number, maxX: number) {
  const builder = new GeoBuilder(false);
  const step = far ? 16 : 2;
  const area = { minX, minZ: 48, maxX, maxZ: 120 };
  for (const band of far ? passBands(area) : [area]) {
    builder.heightGrid(area.minX, band.minZ, area.maxX, band.maxZ, step, (x, z) => w.baseGround(x, z), { kind: 'world', scale: 1 });
  }
  const grid = builder.build();
  const pos = grid.getAttribute('position');
  const stride = 6 * (area.maxX - area.minX) / step;
  const rows: number[] = [];
  for (let i = 0; i < grid.index!.count; i += stride) rows.push(pos.getZ(grid.index!.getX(i)));
  const ray = new THREE.Ray(new THREE.Vector3(), new THREE.Vector3(0, -1, 0));
  const tri = new THREE.Triangle();
  const hit = new THREE.Vector3();
  return (x: number, z: number) => {
    ray.origin.set(x, 25, z);
    const col = Math.min(stride / 6 - 1, Math.floor((x - area.minX) / step));
    const first = stride * rows.findIndex((maxZ) => z < maxZ) + 6 * col;
    for (const i of [first, first + 3]) {
      tri.a.fromBufferAttribute(pos, grid.index!.getX(i));
      tri.b.fromBufferAttribute(pos, grid.index!.getX(i + 1));
      tri.c.fromBufferAttribute(pos, grid.index!.getX(i + 2));
      if (ray.intersectTriangle(tri.a, tri.b, tri.c, false, hit)) return hit.y;
    }
    throw new Error(`No ground under ${x}, ${z}`);
  };
}

describe('Coyote Pass rock cut', () => {
  const ground = passCell(false, -1600, -1344);
  const west = passCell(true, -1600, -1536);
  const east = passCell(true, -1536, -1344);
  const distant = (x: number, z: number) => x < -1536 ? west(x, z) : east(x, z);

  it('joins the near and distant cells through both walls and keeps meadow grass off exposed faces only', () => {
    for (const side of [-1, 1]) {
      for (let d = 16; d <= 34; d += 0.25) {
        const z = PASS_Z + side * d;
        expect(west(-1536, z)).toBeCloseTo(ground(-1536, z), 5);
        expect(east(-1536, z)).toBeCloseTo(ground(-1536, z), 5);
      }
      expect(barePassRock(country, -1475, PASS_Z + side * 24)).toBe(true);
      expect(barePassRock(country, -1475, PASS_Z + side * 17)).toBe(false);
      expect(barePassRock(country, -1475, PASS_Z + side * 31)).toBe(false);
      expect(barePassRock(country, -1590, PASS_Z + side * 24)).toBe(false);
    }
  });

  it('keeps both walls and fallen rock clear of both roads and the face close to the climbable slope', () => {
    const line = fireRoadLine(1).filter((s) => s.z > 40 && s.z < 125);
    let verge = Infinity;
    let fire = Infinity;
    let north = 0;
    let south = 0;
    let talus = 0;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i);
      const z = p.getZ(i);
      const height = p.getY(i) - ground(x, z);
      if (z < PASS_Z) north = Math.max(north, height);
      else south = Math.max(south, height);
      const d = Math.abs(z - PASS_Z);
      if (d < 17.5 && height > 0.04) talus++;
      verge = Math.min(verge, d);
      for (const s of line) fire = Math.min(fire, Math.hypot(s.x - x, s.z - z) - FIRE_ROAD_W / 2);
    }
    expect(verge).toBeGreaterThan(15);
    expect(fire).toBeGreaterThan(2);
    expect(Math.min(north, south)).toBeGreaterThan(0.65);
    expect(Math.max(north, south)).toBeLessThan(1.2);
    expect(talus).toBeGreaterThan(50);
  });

  it('buries all open edges and has no inverted or vertical faces, within one third of the old triangle cost', () => {
    const edges = new Set<number>();
    let area = Infinity;
    for (let i = 0; i < index.count; i += 3) {
      const a = index.getX(i);
      const b = index.getX(i + 1);
      const c = index.getX(i + 2);
      const up = (p.getZ(b) - p.getZ(a)) * (p.getX(c) - p.getX(a)) - (p.getX(b) - p.getX(a)) * (p.getZ(c) - p.getZ(a));
      area = Math.min(area, up);
      for (const [s, t] of [[a, b], [b, c], [c, a]] as const) {
        if (!edges.delete(t * p.count + s)) edges.add(s * p.count + t);
      }
    }
    let highest = -Infinity;
    const v = new THREE.Vector3();
    const end = new THREE.Vector3();
    for (const key of edges) {
      end.fromBufferAttribute(p, key % p.count);
      for (let i = 0; i <= 8; i++) {
        v.fromBufferAttribute(p, Math.floor(key / p.count)).lerp(end, i / 8);
        highest = Math.max(highest, v.y - Math.min(ground(v.x, v.z), distant(v.x, v.z)));
      }
    }
    expect(highest).toBeLessThan(-0.01);
    expect(area).toBeGreaterThan(0);
    expect(index.count / 3).toBeLessThan(75520 / 3);
  });

  it('continues the same bedding onto the ledges using the existing land scan, darkening in rain without pooling', () => {
    const compile = (mat: THREE.Material) => {
      const shader = { ...THREE.ShaderLib.standard, uniforms: {} as Record<string, THREE.IUniform>, defines: {} };
      mat.onBeforeCompile(shader as THREE.WebGLProgramParametersWithUniforms, {} as THREE.WebGLRenderer);
      return shader;
    };
    const scan = { value: new THREE.Texture() };
    const box = { value: new THREE.Vector4() };
    const wet = new WetGround();
    const land = compile(landPatch(new THREE.MeshStandardMaterial(), {
      uLandMap: scan, uLandBox: box, uRowMap: scan, uGroundNoise: scan, uLandScan: scan, uShoreMap: scan, uShoreBox: box,
      uPassWet: wet.uniforms.uWet,
    }, false));
    const ledge = compile(passRockMaterial(wet, scan.value));
    for (const shader of [land, ledge]) {
      expect(shader.uniforms.uLandScan!.value).toBe(scan.value);
      expect(shader.fragmentShader).toContain(PASS_STONE);
      expect(shader.fragmentShader.match(/passStone\(/g)).toHaveLength(2);
    }
    expect(PASS_STONE).not.toContain('uniform sampler');
    expect(ledge.uniforms.uWet).toBe(wet.uniforms.uWet);
    expect(land.uniforms.uPassWet).toBe(ledge.uniforms.uWet);
    expect(ledge.vertexShader).toContain('vWetPos.w = 0.0;');
    expect(ledge.fragmentShader).not.toContain('uBankTex');
  });
});
