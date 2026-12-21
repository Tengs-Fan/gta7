// The people as drawn (round 9): limbs that share a ball at each joint with no band to mark it, shoulders drawn inside
// and below the simulation's joints with the hands still where it puts them, a man's and a woman's figure out of one
// batch, sleeves and trouser legs long or short, hair worn five ways, and someone standing idle who is not a post.

import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { BARE_ARM, characterGeometries, DRAWN_SHOULDER, SMOOTH, WOMAN } from '../../src/render/characterGeometry';
import { PAINT } from '../../src/render/characterPaint';
import { CrowdView, SHOULDER_BLEND } from '../../src/render/crowd';
import { SoftwareMaterials } from '../../src/render/softwareMaterials';
import { isWoman } from '../../src/sim/appearance';
import { makeBrain } from '../../src/sim/brains';
import { Character } from '../../src/sim/entities';
import { shoulderSpread, SKELETON, weaponPose } from '../../src/sim/pose';
import type { Sim } from '../../src/sim/sim';
import { makeSim, world } from './helpers';

await vi.hoisted(async () => {
  const m = await import('../support/canvasStub');
  m.installCanvasStubs();
});

interface Part {
  mesh: THREE.InstancedMesh;
  n: number;
  shape?: Float32Array;
  trim?: Float32Array;
  style?: Float32Array;
  parent?: [Float32Array, Float32Array, Float32Array];
}

const parts = (cv: CrowdView): Record<string, Part> => (cv as unknown as { parts: Record<string, Part> }).parts;
const matrixAt = (p: Part, i: number): THREE.Matrix4 => {
  const m = new THREE.Matrix4();
  p.mesh.getMatrixAt(i, m);
  return m;
};
const origin = (m: THREE.Matrix4): THREE.Vector3 => new THREE.Vector3().setFromMatrixPosition(m);
const colourAt = (p: Part, i: number): number => {
  const c = new THREE.Color();
  p.mesh.getColorAt(i, c);
  return c.getHex();
};
const tris = (g: THREE.BufferGeometry): number => (g.getIndex()?.count ?? g.getAttribute('position').count) / 3;

/** The widest a part is (across x or z) among its vertices within `near` of height y. */
function girthAt(g: THREE.BufferGeometry, y: number, near = 0.004): { x: number; z: number } {
  const p = g.getAttribute('position');
  let x = 0;
  let z = 0;
  for (let i = 0; i < p.count; i++) {
    if (Math.abs(p.getY(i) - y) > near) continue;
    x = Math.max(x, Math.abs(p.getX(i)));
    z = Math.max(z, Math.abs(p.getZ(i)));
  }
  return { x, z };
}

function shades(g: THREE.BufferGeometry): { min: number; max: number } {
  const c = g.getAttribute('color');
  let min = Infinity;
  let max = -Infinity;
  for (let i = 0; i < c.count; i++) {
    min = Math.min(min, c.getX(i));
    max = Math.max(max, c.getX(i));
  }
  return { min, max };
}

/** A sim with `n` civilians standing in a row on the beach, nobody else, and their ids. */
function row(n: number, role: 'civilian' | 'cop' | 'swat' | 'gang' = 'civilian'): { sim: Sim; people: Character[] } {
  const sim = makeSim({ world: world() });
  const b = sim.world.layout.bounds;
  const people: Character[] = [];
  for (let i = 0; i < n; i++) {
    const c = sim.spawnCharacter(role, b.beachStartX + 30 + (i % 20) * 1.2, (b.landMinZ + b.landMaxZ) / 2 + Math.floor(i / 20) * 1.2);
    c.brain = null;
    people.push(c);
  }
  return { sim, people };
}

/** Everything one character is drawn in, part by part: the count, and each instance's colour, shape, second colour and style. */
function outfit(c: Character, local = -1, others: Character[] = []): Record<string, unknown> {
  const cv = new CrowdView();
  cv.sync([c, ...others], c.pos.x, c.pos.z, 1 / 60, local);
  const out: Record<string, unknown> = {};
  for (const [k, p] of Object.entries(parts(cv))) {
    const n = p.mesh.count;
    if (!n) continue;
    out[k] = {
      n,
      colours: Array.from({ length: n }, (_, i) => colourAt(p, i)),
      shape: p.shape ? Array.from(p.shape.slice(0, n)) : null,
      trim: p.trim ? Array.from(p.trim.slice(0, n * 3)) : null,
      style: p.style ? Array.from(p.style.slice(0, n * 4)) : null,
    };
  }
  return out;
}

/** One character drawn alone: the parts he put, by name, with their counts. */
function drawn(c: Character, local = -1): Record<string, number> {
  const cv = new CrowdView();
  cv.sync([c], c.pos.x, c.pos.z, 1 / 60, local);
  return Object.fromEntries(Object.entries(parts(cv)).map(([k, p]) => [k, p.mesh.count]));
}

describe('the figure', () => {
  const g = characterGeometries();

  it('two limbs meet in one ball: the elbow and the knee are as wide on either side of the joint', () => {
    const elbowUp = girthAt(g.upperArm, -SKELETON.upperArm);
    const elbowDown = girthAt(g.forearm, 0);
    expect(elbowUp.x).toBeGreaterThan(0.03);
    expect(Math.abs(elbowUp.x - elbowDown.x)).toBeLessThan(0.001);
    expect(Math.abs(elbowUp.z - elbowDown.z)).toBeLessThan(0.001);
    const kneeUp = girthAt(g.thigh, -SKELETON.thigh);
    const kneeDown = girthAt(g.shin, 0);
    expect(kneeUp.x).toBeGreaterThan(0.05);
    expect(Math.abs(kneeUp.x - kneeDown.x)).toBeLessThan(0.001);
    expect(Math.abs(kneeUp.z - kneeDown.z)).toBeLessThan(0.001);
    // And each rounds off beyond its joint by about that ball's radius, so a bent joint has no gap.
    for (const [limb, at, r] of [[g.upperArm, -SKELETON.upperArm, elbowUp.x], [g.thigh, -SKELETON.thigh, kneeUp.x]] as const) {
      limb.computeBoundingBox();
      expect(at - limb.boundingBox!.min.y).toBeGreaterThan(r * 0.8);
      expect(at - limb.boundingBox!.min.y).toBeLessThan(r * 1.2);
    }
  });

  it('no joint is marked: arms and thighs are one shade from end to end', () => {
    for (const name of ['upperArm', 'forearm', 'thigh'] as const) {
      const s = shades(g[name]);
      expect(s.min, name).toBeGreaterThan(0.99);
      expect(s.max, name).toBeLessThan(1.01);
    }
    // A hem is the one place cloth is darker: a trouser leg's, a short sleeve's, a pair of shorts'.
    for (const name of ['shin', 'sleeve', 'shortLeg'] as const) expect(shades(g[name]).min, name).toBeLessThan(0.85);
  });

  it('arms taper from the shoulder to the wrist and legs from the hip to the ankle', () => {
    expect(girthAt(g.upperArm, 0).x).toBeGreaterThan(girthAt(g.upperArm, -SKELETON.upperArm).x + 0.005);
    expect(girthAt(g.forearm, 0).x).toBeGreaterThan(girthAt(g.forearm, -SKELETON.forearm).x + 0.01);
    expect(girthAt(g.thigh, 0).z).toBeGreaterThan(girthAt(g.thigh, -SKELETON.thigh).z + 0.02);
    // The calf is behind the shin: its fullest ring sits back from the knee's.
    const p = g.shin.getAttribute('position');
    let back = 0;
    for (let i = 0; i < p.count; i++) if (p.getY(i) < -0.05 && p.getY(i) > -0.25) back = Math.min(back, p.getZ(i));
    expect(-back).toBeGreaterThan(girthAt(g.shin, -SKELETON.shin + 0.012).z + 0.008);
  });

  it('the torso tapers from the shoulders to the waist and slopes from the collar to the arms', () => {
    const shoulders = girthAt(g.torso, 0.535).x;
    const waist = girthAt(g.torso, 0.17).x;
    const collar = girthAt(g.torso, 0.648).x;
    expect(shoulders).toBeGreaterThan(waist + 0.04);
    expect(collar).toBeLessThan(0.08);
    // A shoulder line that falls away from the neck: where the torso is 17 cm out from the spine (the arms start
    // there) its top is 3.5 cm and more under the collar's.
    const p = g.torso.getAttribute('position');
    let top = -Infinity;
    let out = -Infinity;
    for (let i = 0; i < p.count; i++) {
      top = Math.max(top, p.getY(i));
      if (Math.abs(p.getX(i)) >= 0.17) out = Math.max(out, p.getY(i));
    }
    expect(top - out).toBeGreaterThan(0.035);
    expect(top - out).toBeLessThan(0.08);
    // It ends inside the waistband, which is the hips' and wider than it.
    g.torso.computeBoundingBox();
    expect(g.torso.boundingBox!.min.y).toBeGreaterThan(0);
    expect(girthAt(g.hips, 0.094).x).toBeGreaterThan(girthAt(g.torso, 0.06).x + 0.008);
  });

  it("the torso and the hips carry a woman's shape too, vertex for vertex: narrower shoulders and waist, fuller chest and hip", () => {
    for (const name of ['torso', 'hips'] as const) {
      const a = g[name].getAttribute('position');
      const b = g[name].getAttribute('positionB');
      expect(b, name).toBeDefined();
      expect(b.count, name).toBe(a.count);
      expect(g[name].getAttribute('normalB').count, name).toBe(a.count);
    }
    const second = (name: 'torso' | 'hips'): THREE.BufferGeometry => {
      const s = new THREE.BufferGeometry();
      s.setAttribute('position', g[name].getAttribute('positionB'));
      return s;
    };
    const tf = second('torso');
    expect(girthAt(tf, 0.525).x).toBeLessThan(girthAt(g.torso, 0.535).x - 0.015);
    expect(girthAt(tf, 0.17).x).toBeLessThan(girthAt(g.torso, 0.17).x - 0.015);
    expect(girthAt(second('hips'), -0.01).x).toBeGreaterThan(girthAt(g.hips, -0.01).x);
    // The parts that lie on them (the collar, an untucked hem, a hood), the head, the hand (a fist) and the bag (a backpack
    // or a bag at the hip) have one too; no other part has.
    const two = ['torso', 'hips', 'collar', 'hem', 'hood', 'head', 'hand', 'bag'];
    for (const name of two) expect(g[name as keyof typeof g].getAttribute('positionB').count, name).toBe(g[name as keyof typeof g].getAttribute('position').count);
    for (const [name, geo] of Object.entries(g)) if (!two.includes(name)) expect(geo.hasAttribute('positionB'), name).toBe(false);
    // Her jaw is narrower than his.
    const jaw = (attr: 'position' | 'positionB'): number => {
      const q = g.head.getAttribute(attr);
      let x = 0;
      for (let i = 0; i < q.count; i++) if (Math.abs(q.getY(i) - 0.065) < 0.004) x = Math.max(x, Math.abs(q.getX(i)));
      return x;
    };
    expect(jaw('positionB')).toBeLessThan(jaw('position') - 0.005);
  });

  it('every way of wearing hair stays under the roof a rider is fitted to (vehicleView HEAD_TOPS: 0.34 up, 0.14 back)', () => {
    for (const name of ['hair', 'hairSweep', 'hairFull', 'hairLong', 'hairTail'] as const) {
      g[name].computeBoundingBox();
      expect(g[name].boundingBox!.max.y, name).toBeLessThanOrEqual(0.34);
      const p = g[name].getAttribute('position');
      // Above the ears nothing reaches further back than the envelope; a tail and long hair hang below it.
      for (let i = 0; i < p.count; i++) if (p.getY(i) > 0.27) expect(p.getZ(i), name).toBeGreaterThan(-0.141);
    }
  });

  it('the hair covers the head from its hairline up, and a cap covers the hair: neither pokes through the other', () => {
    const mesh = (geo: THREE.BufferGeometry) => new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
    const head = mesh(g.head);
    const ray = new THREE.Raycaster();
    const from = new THREE.Vector3(0, 0.2, -0.005);
    const far = (m: THREE.Mesh, d: THREE.Vector3): number => {
      ray.set(from, d);
      const hits = ray.intersectObject(m);
      return hits.length ? hits[hits.length - 1]!.distance : -Infinity;
    };
    for (const [name, rise] of [['hair', 0.75], ['hairSweep', 0.75], ['hairFull', 0.75], ['hat', 1.0]] as const) {
      const cover = mesh(g[name]);
      for (let a = 0; a < 32; a++) {
        for (const up of [rise, 1.1, 1.35]) {
          const d = new THREE.Vector3(Math.sin((a / 32) * Math.PI * 2) * Math.cos(up), Math.sin(up), Math.cos((a / 32) * Math.PI * 2) * Math.cos(up));
          // Looking out from inside the head, the head's surface comes before the hair's or the cap's.
          expect(far(cover, d), `${name} at ${a}, ${up}`).toBeGreaterThan(far(head, d));
        }
      }
    }
    // The cap of hair stays inside a hat's band, so a hat over it shows none of it through its crown.
    // (The hat's crown is its first part: rings of 13 vertices, the band at the bottom.)
    const hat = g.hat.getAttribute('position');
    const rings: Array<[number, number, number]> = [];
    for (let r = 0; r * 13 + 12 < hat.count && (r === 0 || hat.getY(r * 13) > rings[r - 1]![0]); r++) {
      let w = 0;
      let d = 0;
      for (let i = r * 13; i < r * 13 + 13; i++) { w = Math.max(w, Math.abs(hat.getX(i))); d = Math.max(d, Math.abs(hat.getZ(i))); }
      rings.push([hat.getY(r * 13), w, d]);
    }
    const band = (y: number): [number, number] => {
      let j = 1;
      while (j < rings.length - 1 && rings[j]![0] < y) j++;
      const a = rings[j - 1]!;
      const b = rings[j]!;
      const t = THREE.MathUtils.clamp((y - a[0]) / (b[0] - a[0]), 0, 1);
      return [THREE.MathUtils.lerp(a[1], b[1], t), THREE.MathUtils.lerp(a[2], b[2], t)];
    };
    const hair = g.hair.getAttribute('position');
    for (let i = 0; i < hair.count; i++) {
      const y = hair.getY(i);
      if (y < 0.27) continue;
      const [w, d] = band(Math.min(y, 0.35));
      expect((hair.getX(i) / (w * 0.96)) ** 2 + (hair.getZ(i) / (d * 0.96)) ** 2, `hair vertex ${i} at ${y}`).toBeLessThan(1);
    }
  });

  it("a woman's long hair, worn under a cap in place of the cap of hair, covers the back of her head and her ears", () => {
    const meshOf = (geo: THREE.BufferGeometry, pos: 'position' | 'positionB') => {
      const b = new THREE.BufferGeometry();
      b.setAttribute('position', geo.getAttribute(pos));
      b.setIndex(geo.getIndex());
      return new THREE.Mesh(b, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
    };
    const head = meshOf(g.head, 'positionB');
    const hair = meshOf(g.hairLong, 'position');
    const ray = new THREE.Raycaster();
    const out = (m: THREE.Mesh, o: THREE.Vector3, d: THREE.Vector3): number => {
      ray.set(o, d);
      const hits = ray.intersectObject(m).filter((h) => h.distance < 0.2);
      return Math.max(...hits.map((h) => h.distance));
    };
    // From her ears round to the back of her head, between the ears' height and the cap's band.
    for (const y of [0.15, 0.19, 0.22, 0.245, 0.26]) {
      for (let deg = 90; deg <= 270; deg += 11.25) {
        const a = (deg * Math.PI) / 180;
        const o = new THREE.Vector3(0, y, -0.01);
        const d = new THREE.Vector3(Math.sin(a), 0, Math.cos(a));
        expect(out(hair, o, d) - out(head, o, d), `${y} at ${deg}`).toBeGreaterThan(0.001);
      }
    }
  });

  it("a collar's fold lies on the torso, clear of it, and its points come down onto the chest, in both shapes", () => {
    const ray = new THREE.Raycaster();
    for (const [pa, label] of [['position', 'man'], ['positionB', 'woman']] as const) {
      const b = new THREE.BufferGeometry();
      b.setAttribute('position', g.torso.getAttribute(pa));
      b.setIndex(g.torso.getIndex());
      const torso = new THREE.Mesh(b, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
      const c = g.collar.getAttribute(pa);
      let lowest = Infinity;
      // Five points to a step round the neck: the foot inside the torso, the stand, the fold's top, the fold and its edge.
      for (let i = 0; i < c.count; i++) {
        if (i % 5 < 3) continue;
        const v = new THREE.Vector3().fromBufferAttribute(c, i);
        lowest = Math.min(lowest, v.y);
        // Looking in towards the spine from the point, the torso's surface is at least 1.5 mm further on.
        const d = new THREE.Vector3(-v.x, 0, -v.z).normalize();
        ray.set(v, d);
        const hit = ray.intersectObject(torso)[0];
        expect(hit, `${label} collar ${i}`).toBeDefined();
        expect(hit!.distance, `${label} collar ${i}`).toBeGreaterThan(0.0015);
        // And it is outside: looking out, there is no torso.
        ray.set(v, d.negate());
        expect(ray.intersectObject(torso).length, `${label} collar ${i} inside`).toBe(0);
      }
      expect(lowest, label).toBeLessThan(0.56);
    }
  });

  it('a collar is drawn from outside: its fold and points face away from the neck, its inside towards it, in both shapes', () => {
    const idx = g.collar.getIndex()!;
    for (const pa of ['position', 'positionB'] as const) {
      const c = g.collar.getAttribute(pa);
      const out = Array.from({ length: 5 }, () => 0);
      const [p, q, r] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
      for (let t = 0; t < idx.count; t += 3) {
        const v = [idx.getX(t), idx.getX(t + 1), idx.getX(t + 2)];
        p.fromBufferAttribute(c, v[0]!);
        q.fromBufferAttribute(c, v[1]!);
        r.fromBufferAttribute(c, v[2]!);
        const n = q.clone().sub(p).cross(r.clone().sub(p));
        const mid = p.clone().add(q).add(r).divideScalar(3);
        // Ten triangles a step, two a strip from the inner foot round to the outer edge.
        out[Math.floor((t / 3 % 10) / 2)]! += n.dot(new THREE.Vector3(mid.x, 0, mid.z).normalize());
      }
      // The inner wall, then the fold and its outer edge: the top (1) and the underside (4) face up and down.
      expect(out[0], `${pa} inside`).toBeLessThan(0);
      expect(out[2], `${pa} fold`).toBeGreaterThan(0);
      expect(out[3], `${pa} edge`).toBeGreaterThan(0);
    }
  });

  it('a backpack lies on the back it is worn on, a man\'s or a woman\'s, with no strip of street between', () => {
    let men = 0;
    let women = 0;
    for (let id = 1; id < 600; id++) {
      const c = new Character(id, 'civilian', 0, 0, 0, { skin: 0xc68642, shirt: 0x808080, pants: 0x303030, hair: 0x15110e, hat: 0, height: 1, build: 1 });
      const cv = new CrowdView();
      cv.sync([c], 0, 0, 1 / 60);
      const P = parts(cv);
      if (!P.bag!.mesh.count || P.bag!.shape![0]! > 0.5) continue;
      const [torso, pack] = [new THREE.Matrix4(), new THREE.Matrix4()];
      P.torso!.mesh.getMatrixAt(0, torso);
      P.bag!.mesh.getMatrixAt(0, pack);
      // The pack's front in the torso's frame, against the back's midline over its height.
      const at = torso.clone().invert().multiply(pack);
      const b = g.bag.getAttribute('position');
      let front = -Infinity;
      for (let i = 0; i < b.count; i++) front = Math.max(front, new THREE.Vector3().fromBufferAttribute(b, i).applyMatrix4(at).z);
      const she = P.torso!.shape![0]! > 0.5;
      const q = g.torso.getAttribute(she ? 'positionB' : 'position');
      for (let i = 0; i < q.count; i++) {
        if (Math.abs(q.getX(i)) > 0.02 || q.getZ(i) > 0 || q.getY(i) < 0.28 || q.getY(i) > 0.54) continue;
        expect(q.getZ(i) - front, `id ${id} at ${q.getY(i).toFixed(2)}`).toBeLessThan(0.007);
        expect(q.getZ(i) - front, `id ${id} at ${q.getY(i).toFixed(2)}`).toBeGreaterThan(-0.015);
      }
      if (she) women++;
      else men++;
    }
    expect(men).toBeGreaterThan(5);
    expect(women).toBeGreaterThan(5);
  });

  it("an untucked hem is cut on the torso's own sides, so the two cross along one even line, and clears the belt", () => {
    // The torso and the hem are rings of 15 vertices round (14 sides, the seam twice).
    const angles = (geo: THREE.BufferGeometry, pa: 'position' | 'positionB', ring: number) => {
      const q = geo.getAttribute(pa);
      return Array.from({ length: 15 }, (_, i) => Math.atan2(q.getX(ring * 15 + i), q.getZ(ring * 15 + i)));
    };
    for (const pa of ['position', 'positionB'] as const) {
      // Every ring of the hem has its corners where the torso's are, round its middle.
      const torso = angles(g.torso, pa, 2);
      for (let r = 0; r < 5; r++) {
        const hem = angles(g.hem, pa, r);
        for (let i = 0; i < 15; i++) expect(Math.abs(Math.sin(hem[i]! - torso[i]!)), `${pa} ring ${r} corner ${i}`).toBeLessThan(0.04);
      }
      // Its foot is clear of the belt's band all round.
      const q = g.hem.getAttribute(pa);
      const hips = g.hips.getAttribute(pa);
      let belt = 0;
      for (let i = 0; i < hips.count; i++) if (hips.getY(i) > 0.06 && hips.getY(i) < 0.1) belt = Math.max(belt, Math.hypot(hips.getX(i), hips.getZ(i) * 1.4));
      for (let i = 0; i < 30; i++) expect(Math.hypot(q.getX(i), q.getZ(i) * 1.4), `${pa} hem foot ${i}`).toBeGreaterThan(belt * 0.98);
    }
  });

  it('the head is within the cap and the hair: no higher than their crowns, inside a cap band, under the crown of the hair', () => {
    const p = g.head.getAttribute('position');
    const hair = g.hair.getAttribute('position');
    let crown = 0;
    for (let i = 0; i < hair.count; i++) crown = Math.max(crown, hair.getY(i));
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i);
      expect(y).toBeLessThan(crown);
      // A cap's band is 12.3 cm across and 12.8 cm deep from 26.7 cm up.
      if (y > 0.267) expect((p.getX(i) / 0.123) ** 2 + (p.getZ(i) / 0.128) ** 2).toBeLessThan(1);
    }
  });

  it('every vertex of every part has a normal of length one, in both shapes (one of no length shades as NaN, and the bloom blacks the frame with it)', () => {
    for (const [name, geo] of Object.entries(g)) {
      for (const attr of ['normal', 'normalB'] as const) {
        const n = geo.getAttribute(attr);
        if (!n) continue;
        for (let i = 0; i < n.count; i++) {
          const len = Math.hypot(n.getX(i), n.getY(i), n.getZ(i));
          expect(len, `${name}.${attr} vertex ${i}`).toBeGreaterThan(0.99);
          expect(len, `${name}.${attr} vertex ${i}`).toBeLessThan(1.01);
        }
      }
      const q = geo.getAttribute('position');
      for (let i = 0; i < q.count; i++) expect(Number.isFinite(q.getX(i) + q.getY(i) + q.getZ(i)), `${name}.position vertex ${i}`).toBe(true);
    }
  });

  it('a smooth part has one normal at each place: no seam lights as a crease down a chest, a fly or a face', () => {
    for (const name of SMOOTH) {
      const geo = g[name];
      for (const [pa, na] of [['position', 'normal'], ['positionB', 'normalB']] as const) {
        const p = geo.getAttribute(pa);
        const n = geo.getAttribute(na);
        if (!p) continue;
        const at = new Map<string, number>();
        const a = new THREE.Vector3();
        const b = new THREE.Vector3();
        let worst = 0;
        for (let i = 0; i < p.count; i++) {
          const k = `${Math.round(p.getX(i) * 1e5)},${Math.round(p.getY(i) * 1e5)},${Math.round(p.getZ(i) * 1e5)}`;
          const j = at.get(k);
          if (j === undefined) at.set(k, i);
          else worst = Math.max(worst, a.fromBufferAttribute(n, i).angleTo(b.fromBufferAttribute(n, j)));
        }
        expect(worst, `${name}.${na}`).toBeLessThan(0.01);
      }
    }
  });

  it('a person near costs about what he did: under 3,600 triangles dressed plainly, 4,800 at most (far off he is the far figure: people_far)', () => {
    const t = (name: keyof typeof g): number => tris(g[name]);
    const plain = t('torso') + t('hips') + t('head') + t('face') + t('hair') + t('neck') + 2 * (t('upperArm') + t('forearm') + t('hand') + t('thigh') + t('shin') + t('shoe'));
    // (A hat is worn over the cap of hair, or over long hair instead of it.)
    // (Short sleeves and shorts, a hat or long hair, a collar or a hood, a hem, glasses and a bag: a skirt is worn
    // instead of shorts.)
    const most = plain + 2 * t('sleeve') + Math.max(2 * t('shortLeg'), t('skirt')) + Math.max(t('hairLong'), t('hairTail'), t('hairFull'), t('hairSweep'), t('hat'), t('hat') + t('hairLong') - t('hair')) + Math.max(t('collar'), t('hood')) + t('hem') + t('glasses') + t('bag');
    console.log(`[people] ${plain} triangles dressed plainly, ${most} at most (2,884 before round 9, 3,308 and 3,900 after its first pass, 3,716 after its second)`);
    expect(plain).toBeLessThan(3600);
    // (4,600 until round 10, when a hood, a skirt and a bag joined what one person can wear at most: drawn only on the
    // handful near enough to show them, the rest being far figures of 888.)
    expect(most).toBeLessThanOrEqual(4800);
  });
});

describe('the figure in the crowd', () => {
  it('standing, nothing pokes through: the hands hang clear of the thighs, the right hand is the left mirrored', () => {
    const { people } = row(40);
    for (const c of people) {
      const cv = new CrowdView();
      for (let i = 0; i < 30; i++) cv.sync([c], c.pos.x, c.pos.z, 1 / 60);
      const p = parts(cv);
      const g2 = characterGeometries();
      for (const k of [0, 1]) {
        const hand = matrixAt(p.hand!, k);
        // Its mirror: the left hand's frame turns the right way, the right hand's is mirrored across.
        expect(Math.sign(hand.determinant())).toBe(k === 0 ? 1 : -1);
        const thigh = matrixAt(p.thigh!, k);
        const top = origin(thigh);
        const axis = new THREE.Vector3(0, -1, 0).transformDirection(thigh);
        // Every vertex of the hand is outside the thigh (a tube 9 cm round its axis at most, scaled by his girth).
        const girth = new THREE.Vector3().setFromMatrixColumn(thigh, 0).length();
        const q = g2.hand.getAttribute('position');
        const v = new THREE.Vector3();
        let nearest = Infinity;
        for (let i = 0; i < q.count; i++) {
          v.fromBufferAttribute(q, i).applyMatrix4(hand).sub(top);
          const along = v.dot(axis);
          nearest = Math.min(nearest, v.addScaledVector(axis, -along).length());
        }
        expect(nearest, `${c.id} hand ${k}`).toBeGreaterThan(0.085 * girth);
      }
    }
    // Each per-instance buffer uploads the instances drawn: one person's two hands, not the 480 the batch holds.
    {
      const cv = new CrowdView();
      cv.sync([people[0]!], people[0]!.pos.x, people[0]!.pos.z, 1 / 60);
      const h = parts(cv).hand!.mesh;
      expect(h.instanceMatrix.updateRanges).toEqual([{ start: 0, count: 2 * 16 }]);
      expect((h.geometry.getAttribute('instanceFade') as THREE.BufferAttribute).updateRanges).toEqual([{ start: 0, count: 2 }]);
      expect((parts(cv).torso!.mesh.geometry.getAttribute('instanceStyle') as THREE.BufferAttribute).updateRanges).toEqual([{ start: 0, count: 4 }]);
    }
  });

  it('the arms are drawn from inside and below the joints the simulation aims from, and a hand still holds the gun where it is', () => {
    const { sim, people } = row(1, 'swat');
    const c = people[0]!;
    c.heading = 0;
    const cv = new CrowdView();
    cv.sync([c], c.pos.x, c.pos.z, 1 / 60);
    const a = c.appearance;
    const sh = [0, 1].map((i) => origin(matrixAt(parts(cv).upperArm!, i)));
    const spread = Math.abs(sh[0]!.x - sh[1]!.x) / 2;
    expect(spread).toBeCloseTo(DRAWN_SHOULDER.x * a.build + DRAWN_SHOULDER.pad, 4);
    expect(spread).toBeLessThan(shoulderSpread(a.build) - 0.04);
    expect(sh[0]!.y - c.pos.y).toBeCloseTo((SKELETON.hipY + SKELETON.shoulderY - DRAWN_SHOULDER.drop) * a.height, 2);
    // Armed and aiming: the right hand is on the grip the simulation's pose gives, as before.
    c.inventory.give('pistol', 30);
    c.inventory.current = 'pistol';
    c.aiming = true;
    c.aimYaw = 0;
    c.aimPitch = 0;
    for (let i = 0; i < 20; i++) cv.sync([c], c.pos.x, c.pos.z, 1 / 60);
    const w = weaponPose(c);
    const hands = [0, 1].map((i) => origin(matrixAt(parts(cv).hand!, i)));
    const nearest = Math.min(...hands.map((h) => h.distanceTo(new THREE.Vector3(w.hand.x, w.hand.y, w.hand.z))));
    expect(nearest).toBeLessThan(0.06);
    void sim;
  });

  it('what someone wears is his by his id: the same each time he is drawn, a town of men and women, sleeves and legs long and short', () => {
    const { people } = row(400);
    let women = 0;
    let bare = 0;
    let shorts = 0;
    const hair: Record<string, number> = { hairSweep: 0, hairLong: 0, hairTail: 0, hairFull: 0 };
    let skirts = 0;
    let hoods = 0;
    let bags = 0;
    let ties = 0;
    for (const c of people) {
      const d = drawn(c);
      // Colour for colour and style for style, whoever is the local player.
      const look = outfit(c);
      expect(outfit(c)).toEqual(look);
      expect(outfit(c, people[0] === c ? people[1]!.id : people[0]!.id)).toEqual(look);
      // One body: a torso, hips, a head and a face, two of every limb, a cap of hair or a hat.
      expect([d.torso, d.hips, d.head, d.face, d.neck]).toEqual([1, 1, 1, 1, 1]);
      expect([d.upperArm, d.forearm, d.hand, d.thigh, d.shin, d.shoe]).toEqual([2, 2, 2, 2, 2, 2]);
      // The cap of hair, or long hair, under a hat too.
      expect(d.hair! + (d.hat ? d.hairLong! : 0)).toBe(1);
      expect([0, 1]).toContain(d.hat);
      expect([0, 2]).toContain(d.sleeve);
      expect([0, 2]).toContain(d.shortLeg);
      if (d.sleeve) bare++;
      if (d.shortLeg) shorts++;
      for (const k of Object.keys(hair)) hair[k]! += d[k]!;
      const cv = new CrowdView();
      cv.sync([c], c.pos.x, c.pos.z, 1 / 60);
      // A woman's figure for a woman (sim/appearance.ts isWoman, which her voice follows too), torso and hips alike.
      const shape = parts(cv).torso!.shape![0]!;
      expect(shape).toBe(isWoman(c) ? 1 : 0);
      expect(parts(cv).hips!.shape![0]).toBe(shape);
      if (shape === 1) {
        women++;
        // Her shoulders are drawn narrower.
        const sh = [0, 1].map((i) => origin(matrixAt(parts(cv).upperArm!, i)));
        expect(sh[0]!.distanceTo(sh[1]!) / 2).toBeCloseTo((DRAWN_SHOULDER.x * c.appearance.build + DRAWN_SHOULDER.pad) * WOMAN.shoulders, 4);
      }
      // Short sleeves: a bare arm (the skin's colour, drawn slimmer) under a sleeve of the shirt's; no jacket over them.
      const arm = parts(cv).upperArm!;
      if (d.sleeve) {
        expect(colourAt(arm, 0)).toBe(c.appearance.skin);
        expect(colourAt(parts(cv).sleeve!, 0)).toBe(c.appearance.shirt);
        expect(new THREE.Vector3().setFromMatrixColumn(matrixAt(arm, 0), 0).length()).toBeCloseTo(BARE_ARM * (shape === 1 ? WOMAN.arm : 1), 4);
        // No jacket (top 4) over short sleeves.
        expect(parts(cv).torso!.style![0]).not.toBe(4);
      } else expect(colourAt(arm, 0)).toBe(c.appearance.shirt);
      // A collar goes with a shirt or a jacket, and a hem worn over the belt has the top's colour and its woman's shape.
      expect(d.collar).toBe([2, 4].includes(parts(cv).torso!.style![0]!) ? 1 : 0);
      if (d.hem) {
        expect(colourAt(parts(cv).hem!, 0)).toBe(c.appearance.shirt);
        expect(parts(cv).hem!.shape![0]).toBe(shape);
      }
      // The top of each arm is held to its shoulder: a frame at the arm's own joint, whatever his build or hers.
      for (const i of [0, 1]) expect(new THREE.Vector3(arm.parent![0][i * 4 + 3], arm.parent![1][i * 4 + 3], arm.parent![2][i * 4 + 3]).distanceTo(origin(matrixAt(arm, i)))).toBeLessThan(1e-6);
      // Bare legs under shorts or a skirt; a skirt is a woman's, in the trousers' colour or (a dress) the top's.
      if (d.skirt) {
        expect(isWoman(c)).toBe(true);
        expect([c.appearance.pants, c.appearance.shirt]).toContain(colourAt(parts(cv).skirt!, 0));
        expect(colourAt(parts(cv).hips!, 0)).toBe(colourAt(parts(cv).skirt!, 0));
        skirts++;
      }
      if (d.shortLeg || d.skirt) expect(colourAt(parts(cv).shin!, 0)).toBe(c.appearance.skin);
      else expect(colourAt(parts(cv).shin!, 0)).toBe(c.appearance.pants);
      if (d.hood) hoods++;
      if (d.bag) bags++;
      if (parts(cv).torso!.style![2]) ties++;
    }
    console.log(`[people] of 400 civilians: ${women} women, ${bare} in short sleeves, ${shorts} in shorts, ${skirts} in skirts or dresses, ${hoods} hoodies, ${ties} suits, ${bags} bags or backpacks; hair ${JSON.stringify(hair)}`);
    for (const [what, n] of [['skirts', skirts], ['hoods', hoods], ['bags', bags], ['ties', ties]] as const) {
      expect(n, what).toBeGreaterThan(10);
      expect(n, what).toBeLessThan(80);
    }
    expect(women).toBeGreaterThan(150);
    expect(women).toBeLessThan(250);
    expect(bare).toBeGreaterThan(170);
    expect(bare).toBeLessThan(270);
    expect(shorts).toBeGreaterThan(60);
    expect(shorts).toBeLessThan(140);
    for (const k of Object.keys(hair)) expect(hair[k], k).toBeGreaterThan(15);
  });

  it('the player and the law are covered: his jacket and jeans, their uniforms with trousers, a riot squad in long sleeves', () => {
    const sim = makeSim({ world: world() });
    const me = drawn(sim.player, sim.player.id);
    // A room sees each player as he sees himself: his jacket, jeans, stubble and cropped hair, on his screen and on
    // another player's.
    expect(outfit(sim.player, -1)).toEqual(outfit(sim.player, sim.player.id));
    const other = sim.spawnCharacter('player', sim.player.pos.x + 3, sim.player.pos.z);
    expect(outfit(sim.player, other.id)).toEqual(outfit(sim.player, sim.player.id));
    expect([me.sleeve, me.shortLeg, me.collar, me.hem]).toEqual([0, 0, 1, 1]);
    const cv = new CrowdView();
    cv.sync([sim.player], sim.player.pos.x, sim.player.pos.z, 1 / 60, sim.player.id);
    expect(parts(cv).torso!.shape![0]).toBe(0);
    {
      // His jacket (top 4) is zipped over the pale shirt; his jeans are stitched and belted.
      const p = parts(cv);
      expect(Array.from(p.torso!.style!.slice(0, 2))).toEqual([4, 1]);
      expect(Array.from(p.hips!.style!.slice(0, 2))).toEqual([1, 1]);
    }
    // His belt shows under his jacket from the camera behind him: the jacket's hem ends above the belt's top (the
    // hips' band from 6.8 to 9.4 cm over the hip joints, drawn up to 9.8).
    {
      const p = parts(cv);
      const hem = matrixAt(p.hem!, 0);
      const torso = matrixAt(p.torso!, 0);
      const g = characterGeometries().hem;
      g.computeBoundingBox();
      const bottom = new THREE.Vector3(0, g.boundingBox!.min.y, 0).applyMatrix4(hem);
      const pelvis = origin(torso);
      expect((bottom.y - pelvis.y) / sim.player.appearance.height).toBeGreaterThan(0.098);
    }
    // Faces are drawn at their own width, by id: from 0.95 to 1.05 of the head, a woman's a twentieth narrower.
    {
      const widths = row(200).people.map((c) => {
        const v = new CrowdView();
        v.sync([c], c.pos.x, c.pos.z, 1 / 60);
        const m = matrixAt(parts(v).head!, 0);
        return { w: new THREE.Vector3().setFromMatrixColumn(m, 0).length() / new THREE.Vector3().setFromMatrixColumn(m, 1).length(), she: isWoman(c) };
      });
      for (const { w, she } of widths) {
        expect(w).toBeGreaterThanOrEqual((she ? 0.95 : 1) * 0.95 - 1e-6);
        expect(w).toBeLessThanOrEqual((she ? 0.95 : 1) * 1.05 + 1e-6);
      }
      const men = widths.filter((x) => !x.she).map((x) => x.w);
      expect(Math.max(...men) - Math.min(...men)).toBeGreaterThan(0.07);
    }
    for (const c of row(120, 'cop').people) {
      const d = drawn(c);
      // Man or woman, an officer wears the badge.
      expect([d.shortLeg, d.badge]).toEqual([0, 1]);
    }
    for (const c of row(60, 'swat').people) {
      const d = drawn(c);
      expect([d.sleeve, d.shortLeg]).toEqual([0, 0]);
      expect(isWoman(c)).toBe(false);
    }
    // A quarter of the police and of a gang are women; a mission's people ("he" in every line about them) are men.
    const share = (role: 'cop' | 'gang' | 'mission' | 'civilian'): number => Array.from({ length: 2000 }, (_, id) => isWoman({ role, id })).filter(Boolean).length / 2000;
    expect(share('civilian')).toBeGreaterThan(0.46);
    expect(share('civilian')).toBeLessThan(0.54);
    expect(share('cop')).toBeGreaterThan(0.21);
    expect(share('cop')).toBeLessThan(0.29);
    expect(share('gang')).toBeGreaterThan(0.21);
    expect(share('gang')).toBeLessThan(0.29);
    expect(share('mission')).toBe(0);
    expect(isWoman(sim.player)).toBe(false);
  });

  it('the top of an arm stays in its shoulder, and an elbow and a knee bend as one surface, in every pose: hanging, walking, aiming, hailing a cab, on the phone, cowering, knocked down, dead, seated at the wheel', () => {
    const geo = characterGeometries();
    const { sim, people: row9 } = row(9);
    const people = row9.slice(0, 5);
    const [stand, walk, pistol, rifle, hail] = people as [Character, Character, Character, Character, Character];
    // And a phone at the ear, hands clasped on the head (cowering), knocked down and lying dead.
    const [phone, cower, knocked, dead] = row9.slice(5) as [Character, Character, Character, Character];
    phone.phoneTimer = 5;
    cower.brain = makeBrain('cower');
    knocked.state = 'knocked';
    dead.state = 'dead';
    people.push(phone, cower, knocked, dead);
    walk.speed = 1.6;
    walk.vel.x = Math.sin(walk.heading) * 1.6;
    walk.vel.z = Math.cos(walk.heading) * 1.6;
    for (const [c, gun] of [[pistol, 'pistol'], [rifle, 'rifle']] as const) {
      c.inventory.give(gun, 30);
      c.inventory.current = gun;
      c.aiming = true;
      c.aimYaw = c.heading;
      c.aimPitch = 0.4;
    }
    hail.hailTimer = 5;
    const car = sim.spawnVehicle('sedan', stand.pos.x + 20, stand.pos.z, 0);
    const driver = sim.spawnCharacter('civilian', car.pos.x, car.pos.z);
    sim.seat(driver, car, 0);
    for (const c of [...people, driver]) {
      const cv = new CrowdView();
      for (let i = 0; i < 40; i++) {
        if (c === walk) c.animPhase += 0.12;
        cv.sync([c], c.pos.x, c.pos.z, 1 / 60);
      }
      const arm = parts(cv).upperArm!;
      const torso = matrixAt(parts(cv).torso!, 0);
      const up = new THREE.Vector3(0, 1, 0).transformDirection(torso);
      const q = geo.upperArm.getAttribute('position');
      for (const k of [0, 1]) {
        const m = matrixAt(arm, k);
        const joint = origin(m);
        const p = new THREE.Matrix4().set(
          arm.parent![0][k * 4]!, arm.parent![0][k * 4 + 1]!, arm.parent![0][k * 4 + 2]!, arm.parent![0][k * 4 + 3]!,
          arm.parent![1][k * 4]!, arm.parent![1][k * 4 + 1]!, arm.parent![1][k * 4 + 2]!, arm.parent![1][k * 4 + 3]!,
          arm.parent![2][k * 4]!, arm.parent![2][k * 4 + 1]!, arm.parent![2][k * 4 + 2]!, arm.parent![2][k * 4 + 3]!,
          0, 0, 0, 1);
        let top = -Infinity;
        for (let i = 0; i < q.count; i++) {
          const y = q.getY(i);
          const t = THREE.MathUtils.clamp((y - SHOULDER_BLEND[0]) / (SHOULDER_BLEND[1] - SHOULDER_BLEND[0]), 0, 1);
          const w = t * t * (3 - 2 * t);
          const b = m.clone();
          for (let e = 0; e < 16; e++) b.elements[e] = m.elements[e]! + (p.elements[e]! - m.elements[e]!) * w;
          // The blend of the two frames never folds to nothing (a normal would divide by it).
          for (let col = 0; col < 3; col++) expect(new THREE.Vector3().setFromMatrixColumn(b, col).length(), `${c.id} ${k}`).toBeGreaterThan(0.3);
          if (y >= 0) top = Math.max(top, new THREE.Vector3(q.getX(i), y, q.getZ(i)).applyMatrix4(b).sub(joint).dot(up));
        }
        // The arm's ball rises no further over its joint than the shoulder's round (a hanging arm's is 4.2 cm; one raised
        // over the head lifts it a centimetre or so, as a shoulder does).
        expect(top, `${c.id} arm ${k}`).toBeLessThan(0.06 * c.appearance.height);
      }
      // A forearm's and a shin's tops are held to the upper arm's or the thigh's end, at their own joint, and bend from
      // it without folding.
      for (const [name, above, length] of [['forearm', 'upperArm', SKELETON.upperArm], ['shin', 'thigh', SKELETON.thigh]] as const) {
        const limb = parts(cv)[name]!;
        for (let k = 0; k < limb.mesh.count; k++) {
          const rows = limb.parent!;
          const p = new THREE.Matrix4().set(
            rows[0][k * 4]!, rows[0][k * 4 + 1]!, rows[0][k * 4 + 2]!, rows[0][k * 4 + 3]!,
            rows[1][k * 4]!, rows[1][k * 4 + 1]!, rows[1][k * 4 + 2]!, rows[1][k * 4 + 3]!,
            rows[2][k * 4]!, rows[2][k * 4 + 1]!, rows[2][k * 4 + 2]!, rows[2][k * 4 + 3]!,
            0, 0, 0, 1);
          const m = matrixAt(limb, k);
          expect(origin(p).distanceTo(origin(m)), `${c.id} ${name} ${k}`).toBeLessThan(0.01);
          // Turned to the limb above's end (as far as a hundred degrees, twist and all: JOINT_FOLD), never away from it.
          const end = matrixAt(parts(cv)[above]!, k).multiply(new THREE.Matrix4().makeTranslation(0, -length, 0));
          const turn = (x: THREE.Matrix4) => new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().extractRotation(x));
          const own = turn(m).angleTo(turn(end));
          expect(turn(p).angleTo(turn(end)), `${c.id} ${name} ${k}`).toBeLessThanOrEqual(Math.max(0, own - (100 * Math.PI) / 180) + 1e-3);
          const half = m.clone();
          for (let e = 0; e < 16; e++) half.elements[e] = (m.elements[e]! + p.elements[e]!) / 2;
          for (let col = 0; col < 3; col++) expect(new THREE.Vector3().setFromMatrixColumn(half, col).length(), `${c.id} ${name} ${k}`).toBeGreaterThan(0.3);
        }
      }
    }
  });

  it('a hand closes round what it holds and is open otherwise: a gun, the wheel, a bat, a phone; hanging, in a lap', () => {
    const geo = characterGeometries().hand;
    // The fist is the hand's second shape: the fingers rolled up into the palm, nothing below the knuckles' roll.
    const box = (a: string) => new THREE.Box3().setFromBufferAttribute(geo.getAttribute(a) as THREE.BufferAttribute);
    expect(box('positionB').min.y).toBeGreaterThan(box('position').min.y + 0.03);
    const hands = (c: Character): number[] => {
      const cv = new CrowdView();
      for (let i = 0; i < 20; i++) cv.sync([c], c.pos.x, c.pos.z, 1 / 60);
      const h = parts(cv).hand!;
      // [left, right]: the right hand is the mirrored one.
      const out = [0, 0];
      for (let k = 0; k < h.mesh.count; k++) out[matrixAt(h, k).determinant() < 0 ? 1 : 0] = h.shape![k]!;
      return out;
    };
    const { sim, people } = row(4);
    const [idle, pistol, rifle, bat] = people as [Character, Character, Character, Character];
    expect(hands(idle)).toEqual([0, 0]);
    for (const [c, w] of [[pistol, 'pistol'], [rifle, 'rifle'], [bat, 'bat']] as const) {
      c.inventory.give(w, 30);
      c.inventory.current = w;
      if (w !== 'bat') {
        c.aiming = true;
        c.aimYaw = c.heading;
      }
    }
    expect(hands(pistol)[1]).toBe(1);
    expect(hands(rifle)).toEqual([1, 1]);
    expect(hands(bat)).toEqual([0, 1]);
    const car = sim.spawnVehicle('sedan', idle.pos.x + 20, idle.pos.z, 0);
    const driver = sim.spawnCharacter('civilian', car.pos.x, car.pos.z);
    sim.seat(driver, car, 0);
    const rider = sim.spawnCharacter('civilian', car.pos.x, car.pos.z);
    sim.seat(rider, car, 1);
    expect(hands(driver)).toEqual([1, 1]);
    expect(hands(rider)).toEqual([0, 0]);
  });

  it('most glasses are clear lenses in frames, and a few more people wear sunglasses by day only', () => {
    const { people } = row(400);
    const count = (night: number) => {
      let clear = 0;
      let sun = 0;
      for (const c of people) {
        const cv = new CrowdView();
        cv.night = night;
        cv.sync([c], c.pos.x, c.pos.z, 1 / 60);
        const p = parts(cv).glasses!;
        if (!p.mesh.count) continue;
        if (p.style![0] === 1) sun++;
        else clear++;
      }
      return { clear, sun };
    };
    const day = count(0);
    const night = count(1);
    console.log(`[people] of 400: ${day.clear} in glasses, ${day.sun} in sunglasses by day`);
    expect(day.clear).toBeGreaterThan(day.sun * 1.3);
    expect(day.clear + day.sun).toBeGreaterThan(80);
    expect(day.clear + day.sun).toBeLessThan(150);
    expect(night.sun).toBe(0);
    expect(night.clear).toBe(day.clear);
    // The lenses are the part's trimMask; clear ones are not drawn.
    const g = characterGeometries().glasses;
    expect(Array.from(g.getAttribute('trimMask').array as Float32Array).some((k) => k === 1)).toBe(true);
    expect(PAINT.glasses).toContain('discard');
  });

  it("a woman's narrower shoulders still reach the gun: an officer's hand is on the pistol's grip and on the rifle's, aimed", () => {
    const she = row(200, 'cop').people.find((c) => isWoman(c))!;
    expect(she).toBeDefined();
    she.heading = 0.4;
    for (const weapon of ['pistol', 'rifle'] as const) {
      she.inventory.give(weapon, 30);
      she.inventory.current = weapon;
      she.aiming = true;
      she.aimYaw = 0.4;
      she.aimPitch = 0;
      const cv = new CrowdView();
      for (let i = 0; i < 20; i++) cv.sync([she], she.pos.x, she.pos.z, 1 / 60);
      expect(parts(cv).torso!.shape![0]).toBe(1);
      const w = weaponPose(she);
      const hands = [0, 1].map((i) => origin(matrixAt(parts(cv).hand!, i)));
      const grip = new THREE.Vector3(w.hand.x, w.hand.y, w.hand.z);
      expect(Math.min(...hands.map((h) => h.distanceTo(grip))), weapon).toBeLessThan(0.06);
      // And a rifle's fore-end is in the other hand.
      if (weapon === 'rifle') {
        const fore = new THREE.Vector3(w.offHand.x, w.offHand.y, w.offHand.z);
        expect(Math.min(...hands.map((h) => h.distanceTo(fore)))).toBeLessThan(0.06);
      }
    }
  });

  it('the shaders take the two shapes and the edge light: every line the crowd adds to three\'s lands', () => {
    const cv = new CrowdView();
    const compile = (mat: THREE.Material, lib: { vertexShader: string; fragmentShader: string }) => {
      const shader = { vertexShader: lib.vertexShader, fragmentShader: lib.fragmentShader, uniforms: {} };
      (mat.onBeforeCompile as (s: unknown, r: unknown) => void)(shader, null);
      return shader;
    };
    const torso = parts(cv).torso!.mesh;
    const arm = parts(cv).upperArm!.mesh;
    const shaped = compile(torso.material as THREE.Material, THREE.ShaderLib.standard);
    expect(shaped.vertexShader).toContain('attribute float instanceShape;');
    expect(shaped.vertexShader).toContain('transformed = mix( transformed, positionB, instanceShape );');
    expect(shaped.vertexShader).toContain('objectNormal = mix( objectNormal, normalB, instanceShape );');
    expect(shaped.vertexShader).toContain('vInstanceFade = instanceFade;');
    expect(shaped.fragmentShader).toContain('float nap = ');
    // A part with one shape has the fade and the edge light and no blend.
    const plain = compile(arm.material as THREE.Material, THREE.ShaderLib.standard);
    expect(plain.vertexShader).not.toContain('instanceShape');
    expect(plain.vertexShader).toContain('vInstanceFade = instanceFade;');
    expect(plain.fragmentShader).toContain('float nap = ');
    // Their shadows: the same blend, so a woman's shadow is her own shape.
    const depth = compile(torso.customDepthMaterial as THREE.Material, THREE.ShaderLib.depth);
    expect(depth.vertexShader).toContain('transformed = mix( transformed, positionB, instanceShape );');
    expect(compile(arm.customDepthMaterial as THREE.Material, THREE.ShaderLib.depth).vertexShader).not.toContain('instanceShape');
    // Every painted part's paint lands, on the Standard program and on the software tier's: its own Lambert materials
    // (SoftwareMaterials, which run their patch and then the crowd's).
    const soft = new CrowdView();
    new SoftwareMaterials().apply(soft.group);
    for (const [name, p] of Object.entries(parts(cv))) {
      if (!p.trim) continue;
      const softMat = parts(soft)[name]!.mesh.material as THREE.Material;
      expect(softMat).toBeInstanceOf(THREE.MeshLambertMaterial);
      for (const sh of [compile(p.mesh.material as THREE.Material, THREE.ShaderLib.standard), compile(softMat, THREE.ShaderLib.lambert)]) {
        expect(sh.vertexShader, name).toContain('vObj = transformed;');
        expect(sh.fragmentShader, name).toContain('diffuseColor.rgb = col;');
        expect(sh.fragmentShader, name).toContain('float pxFill(');
      }
    }
    // At night every Standard part takes the light bounced up off the street round it (nightBounce): the lights it
    // adds up pass through RE_Direct, which also sums what reaches the figure; the software tier has none of it.
    for (const [name, p] of Object.entries(parts(cv))) {
      const fs = compile(p.mesh.material as THREE.Material, THREE.ShaderLib.physical).fragmentShader;
      expect(fs, name).toContain('crowdLight += light.color;');
      expect(fs, name).toContain('reflectedLight.indirectDiffuse += crowdNight * crowdLight');
      expect(fs.indexOf('vec3 crowdLight'), name).toBeLessThan(fs.indexOf('#include <lights_fragment_begin>'));
      expect(compile(parts(soft)[name]!.mesh.material as THREE.Material, THREE.ShaderLib.lambert).fragmentShader, name).not.toContain('crowdLight');
    }
    // On the software tier the hands take the sun on the face towards it only: lit in the vertices, a double-sided
    // surface takes it on either face, and a hand's back was lit through from the palm.
    const softHand = compile(parts(soft).hand!.mesh.material as THREE.Material, THREE.ShaderLib.lambert);
    expect(softHand.vertexShader).toContain('vSoftLight =');
    expect(softHand.vertexShader).not.toContain('abs(softSun)');
    expect(compile(parts(soft).torso!.mesh.material as THREE.Material, THREE.ShaderLib.lambert).vertexShader).toContain('abs(softSun)');
    // No angle is taken of a point on an axis: GLSL leaves atan(0, 0) undefined (Mesa divides 0 by 0), and the crown
    // vertices of a cap (0, 0.36, 0) and of swept hair (0, 0.335, 0) sit exactly there.
    for (const glsl of Object.values(PAINT)) expect(glsl!.match(/(?<!px)atan\(/g), glsl).toBeNull();
    // And the hair's strands fade by how fine they are on an angle that does not wrap at the back of the head.
    expect(PAINT.hair).toContain('min( fwidth( pxAtan( p.x, p.z ) ), fwidth( pxAtan( -p.x, -p.z ) ) )');
    expect(PAINT.hair).not.toContain('fwidth( strands )');
    // The hands, drawn from both sides: a mirrored (right) hand's faces count as its front.
    const hand = compile(parts(cv).hand!.mesh.material as THREE.Material, THREE.ShaderLib.standard);
    expect(hand.fragmentShader).toContain('float faceDirection = ( gl_FrontFacing ? 1.0 : - 1.0 ) * vMirror;');
    expect(hand.vertexShader).toContain('vMirror = sign( determinant( mat3( instanceMatrix ) ) );');
    // Two programs, not one: three keys a program on the text of its patch, or on the key a painted part names.
    const key = (m: THREE.Material) => m.customProgramCacheKey();
    expect(key(torso.material as THREE.Material)).not.toBe(key(arm.material as THREE.Material));
    expect(key(parts(cv).hips!.mesh.material as THREE.Material)).not.toBe(key(torso.material as THREE.Material));
  });

  it('someone standing idle breathes and looks about, to his own time, with his feet where they were; with a gun up he is still', () => {
    const { people } = row(2);
    const [a, b] = people as [Character, Character];
    const cv = new CrowdView();
    const sample = () => {
      cv.sync([a, b], a.pos.x, a.pos.z, 1 / 60);
      const p = parts(cv);
      const fwd = (i: number) => new THREE.Vector3(0, 0, 1).transformDirection(matrixAt(p.head!, i));
      return { head: [fwd(0), fwd(1)], shoe: origin(matrixAt(p.shoe!, 0)), chest: new THREE.Vector3(0, 1, 0).transformDirection(matrixAt(p.torso!, 0)) };
    };
    const first = sample();
    let turned = 0;
    let apart = 0;
    let breath = 0;
    for (let i = 0; i < 60 * 30; i++) {
      const s = sample();
      turned = Math.max(turned, s.head[0]!.angleTo(first.head[0]!));
      apart = Math.max(apart, Math.abs(s.head[0]!.angleTo(first.head[0]!) - s.head[1]!.angleTo(first.head[1]!)));
      breath = Math.max(breath, s.chest.angleTo(first.chest));
      expect(s.shoe.distanceTo(first.shoe)).toBeLessThan(1e-6);
    }
    expect(turned).toBeGreaterThan(0.15);
    expect(turned).toBeLessThan(0.7);
    expect(apart).toBeGreaterThan(0.05);
    expect(breath).toBeGreaterThan(0.005);
    expect(breath).toBeLessThan(0.05);
    // Setting off, his head does not snap round: it eases back to his way over half a second.
    {
      const { people: walkers } = row(1);
      const w = walkers[0]!;
      const view = new CrowdView();
      /** Which way the head faces in the chest's own frame: the glance, apart from whatever the walk does to the chest. */
      const head = () => {
        view.sync([w], w.pos.x, w.pos.z, 1 / 60);
        const q = parts(view);
        const chest = new THREE.Matrix4().extractRotation(matrixAt(q.torso!, 0)).invert();
        return new THREE.Vector3(0, 0, 1).transformDirection(matrixAt(q.head!, 0)).transformDirection(chest);
      };
      const ahead = new THREE.Vector3(0, 0, 1);
      // Stand until he is looking well to one side.
      let was = head();
      for (let i = 0; i < 60 * 60 && Math.abs(was.x) < 0.2; i++) was = head();
      expect(Math.abs(was.x)).toBeGreaterThanOrEqual(0.2);
      // Then walk: no frame turns the head by more than a couple of degrees.
      w.speed = 1.4;
      w.vel.x = Math.sin(w.heading) * 1.4;
      w.vel.z = Math.cos(w.heading) * 1.4;
      // (His head's turn to the side, apart from the nod the walk's lean gives it.)
      const yaw = (d: THREE.Vector3) => Math.atan2(d.x, d.z);
      let worst = 0;
      for (let i = 0; i < 90; i++) {
        const now = head();
        worst = Math.max(worst, Math.abs(yaw(now) - yaw(was)));
        was = now;
      }
      expect(worst).toBeLessThan(0.03);
      // And he ends up looking where he is going.
      expect(Math.abs(was.x)).toBeLessThan(0.03);
      void ahead;
    }
    // Aiming, the head is on the sights and the chest does not sway.
    a.inventory.give('pistol', 30);
    a.inventory.current = 'pistol';
    a.aiming = true;
    a.aimYaw = a.heading;
    for (let i = 0; i < 30; i++) sample();
    const held = sample();
    for (let i = 0; i < 120; i++) {
      const s = sample();
      expect(s.head[0]!.angleTo(held.head[0]!)).toBeLessThan(1e-6);
      expect(s.chest.angleTo(held.chest)).toBeLessThan(1e-6);
    }
  });
});
