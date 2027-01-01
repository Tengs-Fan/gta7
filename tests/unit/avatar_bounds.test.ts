// Use the actual skinned meshes and rigs, without loading their images or creating a WebGL context.
import { readdirSync, readFileSync } from 'node:fs';
import { NodeIO } from '@gltf-transform/core';
import { EXTMeshoptCompression, EXTTextureWebP } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import MOVES from '../../src/assets/people/moves.json';
import { CAST } from '../../src/render/avatars';
import { loadAssetsFromDisk, unloadAssets } from '../../src/render/assets/testing';
import { BikeView } from '../../src/render/bikeView';
import { CrowdView } from '../../src/render/crowd';
import { JEANS_EDGE } from '../../src/render/people/cloth';
import type { RawMoves } from '../../src/render/people/motions';
import { ARMS, FINGERS_AT, HEAD, JAW_AT, LEGS, makeRig, N, PELVIS, PER_HAND, SOFT_AT, type RestBone } from '../../src/render/people/rig';
import { ShaderQueue } from '../../src/render/shaderQueue';
import { playerAppearance } from '../../src/sim/appearance';
import { SWIM_FLOAT, SWIM_SPEED } from '../../src/sim/characterPhysics';
import { Character, Vehicle } from '../../src/sim/entities';
import { SWIM_DEPTH, WATER_Y } from '../../src/world/constants';

await vi.hoisted(async () => (await import('../support/canvasStub')).installCanvasStubs());

const root = 'src/assets/people/';
const io = new NodeIO().registerExtensions([EXTMeshoptCompression, EXTTextureWebP]).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
async function model(file: string) {
  await MeshoptDecoder.ready;
  return (await io.readBinary(readFileSync(root + file))).getRoot();
}

async function dressed(name: string = CAST.swat[0]) {
  const cv = new CrowdView();
  cv.bindGround(() => 0);
  cv.avatars.setMotions(MOVES as RawMoves);
  const body = await model(name + '.glb');
  const group = new THREE.Group();
  group.userData.rest = body.listScenes()[0]!.getExtras().rest;
  for (const node of body.listNodes()) {
    const p = node.getMesh()?.listPrimitives()[0];
    if (!p) continue;
    const g = new THREE.BufferGeometry();
    g.setIndex(new THREE.BufferAttribute(p.getIndices()!.getArray()!, 1));
    for (const [id, attr] of Object.entries({ position: 'POSITION', normal: 'NORMAL', uv: 'TEXCOORD_0', _weight: '_WEIGHT', _bone: '_BONE' })) {
      const a = p.getAttribute(attr)!;
      g.setAttribute(id, new THREE.BufferAttribute(a.getArray()!, a.getElementSize(), a.getNormalized()));
    }
    const mesh = new THREE.Mesh(g, new THREE.MeshStandardMaterial());
    mesh.name = node.getName();
    group.add(mesh);
  }
  cv.avatars.add(name, group);
  return cv;
}

const actor = (id = 7, x = 80) => new Character(id, 'swat', x, 0, 45, { ...playerAppearance(0, 'Lee'), height: 1.07 });
const dt = 1 / 60;
const camera = new THREE.PerspectiveCamera(68, 16 / 9, 0.05, 180);
camera.position.set(80, 1, 59);
camera.updateMatrixWorld();
const eye = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
function beam(x: number): THREE.Frustum {
  const light = new THREE.OrthographicCamera(-0.1, 0.1, 5, -5, 1, 50);
  light.position.set(x, 0, 60);
  light.updateMatrixWorld();
  return new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(light.projectionMatrix, light.matrixWorldInverse));
}

describe('crowd submission', () => {
  it('keeps foot-weighted cuffs on the jeans side of the player atlas in every LOD', async () => {
    const player = await model(CAST.player[0] + '.glb');
    for (const mesh of player.listMeshes()) {
      const part = mesh.listPrimitives()[0]!;
      const uv = part.getAttribute('TEXCOORD_0')!, bones = part.getAttribute('_BONE')!;
      const cuff: number[] = [], shoes: number[] = [];
      for (let i = 0; i < uv.getCount(); i++) {
        const joint = bones.getElement(i, [])[0]!;
        if (!LEGS.some(k => joint === k + 2 || joint === k + 3)) continue;
        // The jeans chart is in the upper half. The sneakers are on either side of the jacket.
        const v = uv.getElement(i, [])[1]!;
        (v < 0.5 ? cuff : shoes).push(v * 1024);
      }
      expect(cuff.length).toBeGreaterThan(0);
      expect(shoes.length).toBeGreaterThan(0);
      expect(Math.max(...cuff)).toBeLessThan(JEANS_EDGE);
      expect(Math.min(...shoes)).toBeGreaterThan(JEANS_EDGE);
    }
  });

  it('accounts for every vertex influence, including the finger chains and face', async () => {
    for (const file of readdirSync(root).filter(f => f.endsWith('.glb'))) {
      const body = await model(file);
      const rig = makeRig(body.listScenes()[0]!.getExtras().rest as RestBone[]);
      // Sum each finger's links back to its wrist. Face pivots move with the head.
      const influence = rig.restP.map((_, i) => {
        const soft = i >= SOFT_AT && i < FINGERS_AT;
        const pivot = soft ? (i === SOFT_AT + 1 ? JAW_AT : HEAD) : i;
        const joint = i < N ? i : i < FINGERS_AT ? HEAD : ARMS[Math.floor((i - FINGERS_AT) / PER_HAND)]! + 2;
        let reach = soft ? 0.1 : 0;
        for (let b = pivot; b !== joint; b = rig.parent[b]!) reach += rig.offset[b]!.length();
        return { reach, at: rig.restP[pivot]! };
      });
      let farthest = 0;
      for (const mesh of body.listMeshes()) {
        const p = mesh.listPrimitives()[0]!;
        const positions = p.getAttribute('POSITION')!.getArray()!;
        const bones = p.getAttribute('_BONE')!.getArray()!;
        const weights = p.getAttribute('_WEIGHT')!.getArray()!;
        const v = new THREE.Vector3();
        for (let j = 0; j < weights.length; j++) {
          if (!weights[j]) continue;
          const { reach, at } = influence[bones[j]!]!;
          farthest = Math.max(farthest, v.fromArray(positions, (j >> 2) * 3).distanceTo(at) + reach);
        }
      }
      expect(farthest * 1.07, file).toBeLessThan(1);
    }
  });

  it('keeps the full batch at the edge of a light, then lets the first actor walk out of it', async () => {
    const cv = await dressed();
    const a = actor(1, 73);
    const b = actor(2, 87);
    cv.view(camera, 1080, 0);
    cv.sync([a, b], 80, 59, dt);
    const bodies = cv.avatars.group.children.filter(m => m.visible);
    expect(bodies).toHaveLength(1);
    const drawn = bodies[0] as THREE.Mesh;
    expect((drawn.geometry as THREE.InstancedBufferGeometry).instanceCount).toBe(2);
    expect(drawn.frustumCulled).toBe(true);
    for (const x of [72, 88]) expect(drawn.intersectsFrustum(beam(x))).toBe(true);
    expect(drawn.intersectsFrustum(beam(50))).toBe(false);
    cv.sync([b], 80, 59, dt);
    expect(drawn.intersectsFrustum(beam(73))).toBe(false);
    expect(drawn.intersectsFrustum(beam(87))).toBe(true);
  });

  it('prepares the person in view before resuming play after a graphics switch', async () => {
    const cv = await dressed();
    cv.view(camera, 1080, 0);
    cv.sync([actor()], 80, 59, dt);
    const scene = new THREE.Scene().add(cv.group);
    const queue = new ShaderQueue({} as THREE.WebGLRenderer, scene, camera, true);
    queue.add(cv.avatars.group);
    // The camera at x=80 sees the posed person and misses the origin.
    expect(queue.seenFirst()).toBe(1);
  });

  it.each([30, 60, 120])('keeps the 15 Hz wing mirror stride and gaze in time at %i Hz without posing between captures', async fps => {
    const cv = await dressed();
    const reference = await dressed();
    const away = camera.clone();
    away.rotateY(Math.PI);
    cv.view(away, 1080, 0);
    reference.view(camera, 1080, 0);
    const c = actor();
    const friend = actor(8, 82);
    friend.pos.z = 49;
    c.speed = c.vel.z = 1.4;
    let last = 0;
    // Look back directly between two mirror updates, after the walker has turned to a friend and back.
    const turn = fps + Math.floor(fps / 30);
    for (let frame = 0; frame <= turn; frame++) {
      c.pos.z = 45 + c.speed * frame / fps;
      c.regard = frame >= fps / 4 && frame < fps * 3 / 4 ? friend : null;
      cv.rear = frame % (fps / 15) === 0 ? eye : null;
      if (frame === turn) cv.view(camera, 1080, 0);
      cv.sync([c], 80, 59, frame ? 1 / fps : 0);
      if (!cv.rear && frame !== turn) {
        expect(cv.avatars.jointsOf(c)).toBeUndefined();
        continue;
      }
      reference.sync([c], 80, 59, (frame - last) / fps);
      last = frame;
      expect(cv.fadeOf(c)).toBeCloseTo(reference.fadeOf(c)!, 6);
      expect(cv.avatars.stridePhaseOf(c)).toBeCloseTo(reference.avatars.stridePhaseOf(c)!, 6);
      const head = cv.avatars.jointsOf(c)![HEAD]!;
      expect(head.distanceTo(reference.avatars.jointsOf(c)![HEAD]!)).toBeLessThan(1e-5);
    }
  });

  it('does not advance an old mirror pose by the whole time the driver looked away', async () => {
    const cv = await dressed();
    const away = camera.clone();
    away.rotateY(Math.PI);
    cv.view(away, 1080, 0);
    const c = actor();
    c.speed = c.vel.z = 1.4;
    const sample = () => {
      cv.rear = eye;
      cv.sync([c], 80, 59, dt);
      cv.rear = null;
      return cv.avatars.stridePhaseOf(c)!;
    };
    const start = sample();
    const first = sample();
    for (let i = 0; i < 24; i++) cv.sync([c], 80, 59, dt);
    expect(sample() - first).toBeCloseTo(first - start, 6);
  });

  it.each([30, 60, 120])('steps down onto the Citybus tread without crossing the saloon floor at %i Hz', async fps => {
    await loadAssetsFromDisk({ filter: e => e.id === 'veh.car.bus' });
    try {
      const cv = await dressed();
      const bus = new Vehicle(1, 'bus', 0, 0, 0, 0, 0xb03a2e);
      const c = actor(7, -1.8);
      c.pos.z = 4.76;
      c.heading = -Math.PI / 2;
      // StreetLife gives each alighting passenger a quarter second in seat 1.
      Object.assign(c, { state: 'inVehicle', vehicle: bus, seat: 1 });
      const frame = () => cv.sync([c], -4.48, 4.15, 1 / fps);
      for (let i = 0; i < fps / 4; i++) frame();
      Object.assign(c, { state: 'normal', vehicle: null, seat: 0 });
      let overFloor = Infinity, onTread = false;
      for (let i = 0; i < 1.28 * fps; i++) {
        frame();
        const pose = cv.avatars.jointsOf(c)!;
        // (Either foot may go first.)
        for (const l of LEGS) {
          const ankle = pose[l + 2]!;
          const toe = pose[l + 3]!;
          if (toe.x >= -1.26) overFloor = Math.min(overFloor, toe.y);
          if (ankle.x < -1.28 && ankle.x > -1.49 && Math.abs(ankle.y - 0.34) < 0.03) onTread = true;
        }
      }
      // 44 cm floor and 25 cm tread. The toe is at the sole and the ankle about 9 cm above.
      expect(overFloor).toBeGreaterThan(0.41);
      expect(overFloor).toBeLessThan(0.5);
      expect(onTread).toBe(true);
    } finally {
      unloadAssets();
    }
  });

  it.each([30, 60, 120])('brings trailing feet under a swimmer without pulling his head under on the bank at %i Hz', async hz => {
    const cv = await dressed(CAST.player[0]);
    // The landing starts a metre underwater. The swimmer's feet still kick
    // over the deeper bed behind him when the simulation switches to walking.
    const ground = (_x: number, z: number) => WATER_Y - SWIM_DEPTH + 0.01 + 0.54 * (z - 45);
    cv.bindGround(ground);
    cv.view(camera, 1080, 0);
    const c = new Character(1, 'player', 80, WATER_Y - SWIM_FLOAT, 45, playerAppearance(0, 'Kai'));
    const frame = () => {
      cv.sync([c], 80, 59, 1 / hz, c.id);
      return cv.avatars.jointsOf(c)!.map(p => p.clone());
    };
    c.state = 'swimming';
    c.vel.z = c.speed = SWIM_SPEED;
    for (let i = 0; i < hz; i++) {
      c.pos.z = 45 - SWIM_SPEED * (1 - i / hz);
      frame();
    }
    const swimming = cv.avatars.jointsOf(c)!.map(p => p.clone());
    c.state = 'normal';
    c.onGround = true;
    c.pos.z = 45;
    // At higher refresh rates the first tick still has the swimmer's base Y.
    if (hz === 30) c.pos.y = ground(80, 45);
    let pose = frame();
    for (const i of [HEAD, PELVIS, ...LEGS.map(b => b + 2)]) {
      expect(pose[i]!.distanceTo(swimming[i]!)).toBeLessThan(0.025);
    }
    let contact = Infinity;
    for (let i = 0; i < hz / 2; i++) {
      c.speed = c.vel.z = Math.min(6, c.speed + 14 / hz);
      c.pos.z += c.speed / hz;
      c.pos.y = ground(80, c.pos.z);
      const prev = pose;
      pose = frame();
      expect(pose[HEAD]!.y - prev[HEAD]!.y).toBeGreaterThan(-2 / hz);
      for (const leg of LEGS) {
        const toe = pose[leg + 3]!;
        contact = Math.min(contact, toe.y - ground(toe.x, toe.z));
      }
    }
    expect(pose[HEAD]!.y).toBeGreaterThan(WATER_Y + 1);
    expect(contact).toBeGreaterThan(-0.08);
    expect(contact).toBeLessThan(0.1);
  });

  it.each(['swimming', 'dead', 'inVehicle'] as const)('follows the actual %s pose across tiers', async state => {
    const cv = await dressed();
    const c = actor();
    c.state = state;
    if (state === 'inVehicle') {
      const v = new Vehicle(1, 'sportbike', 80, 0, 45, 0, 0xdd4400);
      v.driver = c;
      c.vehicle = v;
      c.seat = 0;
      v.vel.z = 15;
      v.lean = 0.75;
      const bike = new BikeView(v.kind);
      bike.bind(v);
      bike.sync(v, dt, 0, 0);
    } else if (state === 'swimming') c.speed = c.vel.z = 2;
    for (const tier of ['high', 'medium', 'low'] as const) {
      cv.view(camera, tier === 'high' ? 1080 : 600, 0, tier);
      for (let i = 0; i < 35; i++) cv.sync([c], 80, 59, dt);
      const [body] = cv.avatars.group.children.filter(o => o.visible);
      expect(body!.intersectsFrustum(eye)).toBe(true);
      expect(body!.intersectsFrustum(beam(-30))).toBe(false);
      const joints = cv.avatars.jointsOf(c)!;
      for (const sign of [-1, 1]) {
        const edge = Math.max(...joints.map(p => sign * p.x));
        expect(body!.intersectsFrustum(beam(sign * (edge + 1)))).toBe(true);
      }
    }
  });

  it('shows the fallback meshes whenever their instances return', () => {
    const cv = new CrowdView();
    cv.view(camera, 1080, 0);
    const near = actor(1);
    const far = actor(2);
    far.pos.z = -57;
    for (const people of [[near, far], [], [near, far]]) {
      cv.sync(people, 80, 59, dt);
      const shown = people.length > 0;
      expect(cv.group.getObjectByName('character-far')!.visible).toBe(shown);
      const parts = cv.group.children.filter(o => o instanceof THREE.InstancedMesh);
      expect(parts.some(m => m.visible)).toBe(shown);
      for (const m of parts) expect(m.visible).toBe(m.count > 0);
    }
  });
});
