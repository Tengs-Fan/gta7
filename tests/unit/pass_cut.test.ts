import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { neutralInput } from '../../src/sim/input';
import { Sim } from '../../src/sim/sim';
import { rescueOf, VAN } from '../../src/sim/missions/fourOClock';
import { GeoBuilder } from '../../src/render/geo';
import type { CountryView } from '../../src/render/country';
import { landPatch } from '../../src/render/country/land';
import { barePassRock, passBands, passCutGeometry, passRockMaterial, PASS_STONE, serviceClearing, serviceTrack } from '../../src/render/country/passCut';
import { buildPassWatch } from '../../src/render/country/passWatch';
import { WetGround } from '../../src/render/wetGround';
import { PASS_Z } from '../../src/world/country';
import { fireRoadLine, FIRE_ROAD_W } from '../../src/world/country/hills';
import { CUTOFF, GENERATOR, MAST } from '../../src/world/country/passWatch';
import { installCanvasStubs } from '../support/canvasStub';
import { world } from './helpers';

const w = world();
const country = w.layout.country;
const geo = passCutGeometry(country, true);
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

  it('has shallow shelves and steep risers on both sides of the cut', () => {
    // Weight by area and exclude the verge. Small, flat chips there would
    // otherwise score as shelves even with a completely rounded bank.
    const north = { total: 0, shelf: 0, riser: 0 };
    const south = { total: 0, shelf: 0, riser: 0 };
    const tri = new THREE.Triangle();
    const centre = new THREE.Vector3();
    const normal = new THREE.Vector3();
    const shallow = Math.cos(THREE.MathUtils.degToRad(15));
    const steep = Math.cos(THREE.MathUtils.degToRad(70));
    for (let i = 0; i < index.count; i += 3) {
      tri.a.fromBufferAttribute(p, index.getX(i));
      tri.b.fromBufferAttribute(p, index.getX(i + 1));
      tri.c.fromBufferAttribute(p, index.getX(i + 2));
      const { x, y, z } = tri.getMidpoint(centre);
      if (Math.abs(ground(x, z + 0.5) - ground(x, z - 0.5)) < 0.5 || y - ground(x, z) < 0.04) continue;
      const side = z < PASS_Z ? north : south;
      const area = tri.getArea();
      const up = tri.getNormal(normal).y;
      side.total += area;
      if (up > shallow) side.shelf += area;
      if (up < steep) side.riser += area;
    }
    for (const side of [north, south]) {
      expect(side.shelf).toBeGreaterThan(side.total * 0.12);
      expect(side.riser).toBeGreaterThan(side.total * 0.25);
    }
  });

  it('buries all open edges and has no inverted or vertical faces, within the existing outcrop budget', () => {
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
    expect(index.count / 3).toBeLessThanOrEqual(19552);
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

/** Mount just the three parts of the rig, using the same animator and mission state as the full view. */
function rig() {
  installCanvasStubs();
  const moving = new THREE.Group();
  const group = new THREE.Group();
  const update = buildPassWatch({
    world: w, city: { kitTextures: [] }, moving,
    add(geometry: THREE.BufferGeometry, material: THREE.Material) { group.add(new THREE.Mesh(geometry, material)); },
  } as unknown as CountryView);
  const body = group.children[0] as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  const head = moving.getObjectByName('pass-lamp') as THREE.Mesh;
  const lever = moving.getObjectByName('pass-switch') as THREE.Mesh;
  const shader = { ...THREE.ShaderLib.standard, uniforms: {} as Record<string, THREE.IUniform>, defines: {} };
  body.material.onBeforeCompile(shader as THREE.WebGLProgramParametersWithUniforms, {} as THREE.WebGLRenderer);
  const lights = shader.uniforms.uWorkLight!.value as THREE.Vector4;
  return { body, head, lever, lights, update };
}

describe('Coyote Pass maintenance light', () => {
  it('fits one static batch and two moving parts on the same small sheet, with the switch reachable from the road', () => {
    const { body, head, lever } = rig();
    const { material } = body;
    expect(head.material).toBe(material);
    expect(lever.material).toBe(material);
    expect(material.map!.image).toMatchObject({ width: 512, height: 512 });
    const tris = [body, head, lever].reduce((n, m) => n + m.geometry.index!.count / 3, 0);
    expect(tris).toBeLessThan(5000);
    expect(lever.position.z).toBeLessThan(GENERATOR.z);
    expect(Math.hypot(CUTOFF.x - lever.position.x, CUTOFF.z - lever.position.z)).toBeLessThan(1.3);
    for (let z = 34; z <= CUTOFF.z; z += 0.2) expect(w.isFree(CUTOFF.x, z, 0.4)).toBe(true);
    expect(head.position.y).toBeCloseTo(w.groundHeight(MAST.x, MAST.z) + MAST.height, 5);
  });

  it('keeps the path above the actual outcrops and the treads against the ground to the road verge', () => {
    const { body } = rig();
    const near = passCell(false, -1536, -1344);
    const far = passCell(true, -1536, -1344);
    const raw = new THREE.Mesh(passCutGeometry(country));
    const rock = new THREE.Mesh(geo);
    const ray = new THREE.Raycaster(new THREE.Vector3(), new THREE.Vector3(0, -1, 0));
    const height = (m: THREE.Mesh) => ray.intersectObject(m)[0]?.point.y ?? -Infinity;
    let old = 0, above = 0, clearance = Infinity, nearFar = 0;
    for (let z = 48; z <= 72; z += 0.125) {
      for (const dx of [-0.67, 0, 0.67]) {
        const x = serviceTrack(z) + dx;
        ray.ray.origin.set(x, 24, z);
        const ground = near(x, z);
        const farGround = far(x, z);
        const track = height(body);
        old = Math.max(old, height(raw) - ground);
        above = Math.max(above, track - ground);
        clearance = Math.min(clearance, track - Math.max(ground, farGround, height(rock)));
        nearFar = Math.max(nearFar, Math.abs(ground - farGround));
        expect(serviceClearing(x, z)).toBe(true);
      }
    }
    expect(old).toBeGreaterThan(0.5);
    expect(above).toBeLessThan(0.12);
    expect(clearance).toBeGreaterThan(0.01);
    expect(nearFar).toBeLessThan(0.008);
    expect(serviceClearing(MAST.x, MAST.z)).toBe(true);
    expect(serviceClearing(MAST.x + 15, 63)).toBe(false);
    expect(serviceClearing(GENERATOR.x, 79)).toBe(false);
  });

  it.each(['dark', 'alert'])('aims down the actual moving beam and reacts to a %s outcome', (state) => {
    const { head, lever, lights, update } = rig();
    const sim = new Sim({ world: w, ambient: false, police: false, startHour: 19.75 });
    Object.assign(sim.player.pos, CUTOFF, { y: w.groundHeight(CUTOFF.x, CUTOFF.z) });
    const tick = (interact = false) => {
      sim.update(1 / 60, { ...neutralInput(), interact });
      update(1, sim.time, sim, sim.player.pos);
    };
    tick();
    expect(lights.y).toBeGreaterThan(1);
    expect(lights.w).toBe(0);
    expect(sim.missions.start('four_oclock', { retrying: true, resume: 1 })).toBe(true);
    const m = sim.missions.active!;
    const direction = new THREE.Vector3(), aim = new THREE.Vector3();
    let min = Infinity, max = -Infinity;
    for (let i = 0; i < 540; i++) {
      tick();
      if (!m.lamp) continue;
      min = Math.min(min, head.rotation.y);
      max = Math.max(max, head.rotation.y);
      aim.set(m.lamp.atX, m.lamp.atY!, m.lamp.atZ).sub(head.position).normalize();
      expect(head.getWorldDirection(direction).dot(aim)).toBeCloseTo(1, 6);
    }
    expect(min).toBeLessThan(-0.6);
    expect(max).toBeGreaterThan(0.6);
    expect(lights.y).toBe(0);
    expect(lights.z).toBeGreaterThan(1);
    expect(lights.w).toBeGreaterThan(1);
    expect(sim.interactions.prompt()).toMatch(/cut the power/i);
    const raised = lever.rotation.x;
    if (state === 'alert') sim.player.shotTimer = 0.6;
    tick(state === 'dark');
    expect(rescueOf(m)?.state).toBe(state);
    expect(lights.w).toBe(0);
    expect(lights.z).toBe(0);
    if (state === 'dark') expect(lever.rotation.x).toBeLessThan(raised);
    for (let i = 0; i < 20; i++) tick();
    expect(lever.rotation.x).toBe(state === 'dark' ? -raised : raised);
    expect(lights.y > 0).toBe(state === 'alert');
    if (state === 'dark') {
      // Walk the painted route under normal player control. In particular, rounded gravel bends
      // must not guide the player through the generator's box or into a fall over the steep lip.
      const p = sim.player.pos;
      const until = sim.time + 24;
      const walk = (x: number, z: number) => {
        while (sim.time < until && Math.hypot(x - p.x, z - p.z) > 0.44) {
          sim.update(1 / 60, { ...neutralInput(), moveZ: 1, cameraYaw: Math.atan2(x - p.x, z - p.z) });
        }
        expect(Math.hypot(x - p.x, z - p.z)).toBeLessThan(0.45);
      };
      for (const z of [CUTOFF.z, 46, 53, 60, 66, 76]) walk(serviceTrack(z), z);
      walk(VAN.x + 4, VAN.z + 1.7);
      walk(VAN.x + 1, VAN.z + 1.7);
      sim.update(1 / 60, { ...neutralInput(), enterExit: true });
      for (let i = 0; i < 75; i++) tick();
      expect(sim.player.vehicle).toBe(rescueOf(m)!.van);
      expect(sim.player.health).toBe(100);
      expect(lever.rotation.x).toBe(-raised);
    }
    update(1, sim.time, null, sim.player.pos);
    expect(lever.rotation.x).toBe(raised);
    expect(lights.y).toBeGreaterThan(1);
    expect(lights.w).toBe(0);
  });
});
