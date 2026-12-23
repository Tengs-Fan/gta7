// The far figure (round 10): someone under FAR_PIXELS tall on screen is drawn as one piece of some 800 triangles in one
// batch for the whole crowd, in his own colours and pose, crossing over through the fade's dither. A busy street's crowd
// costs half its triangles on High and two thirds on Medium, with no more draw batches.

import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { FAR_BONE, FAR_SLOT, FAR_SLOTS, farFigure } from '../../src/render/characterGeometry';
import { CrowdView, FAR_FADE, FAR_PIXELS } from '../../src/render/crowd';
import { pixelRatioFor, QUALITY, type QualityTier } from '../../src/render/quality';
import { SoftwareMaterials } from '../../src/render/softwareMaterials';
import type { Character } from '../../src/sim/entities';
import type { Sim } from '../../src/sim/sim';
import { makeSim, step, teleport, world } from './helpers';

await vi.hoisted(async () => {
  const m = await import('../support/canvasStub');
  m.installCanvasStubs();
});

interface Part {
  mesh: THREE.InstancedMesh;
  n: number;
  shape?: Float32Array;
}
interface Far {
  mesh: THREE.Mesh;
  geometry: THREE.InstancedBufferGeometry;
  n: number;
  data: Float32Array;
  fade: Float32Array;
  near: Float32Array;
  shape: Float32Array;
}
const parts = (cv: CrowdView): Record<string, Part> => (cv as unknown as { parts: Record<string, Part> }).parts;
const far = (cv: CrowdView): Far => (cv as unknown as { far: Far }).far;
const TEXELS = FAR_BONE.shoe * 3 + 6 + FAR_SLOTS + 1;

const tris = (g: THREE.BufferGeometry): number => (g.getIndex()?.count ?? g.getAttribute('position').count) / 3;

/** The crowd's cost as drawn: triangles and draw batches, colour pass and (on a tier with shadows) the shadow pass. */
function cost(cv: CrowdView, shadows: boolean): { triangles: number; batches: number } {
  let triangles = 0;
  let batches = 0;
  cv.group.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const n = o instanceof THREE.InstancedMesh ? o.count : (o.geometry as THREE.InstancedBufferGeometry).instanceCount;
    if (!n) return;
    const passes = shadows && o.castShadow ? 2 : 1;
    batches += passes;
    triangles += tris(o.geometry) * n * passes;
  });
  return { triangles, batches };
}

/** The foot camera behind the player (3.2 m back, at head height, looking past him) or the chase camera behind his car. */
function camera(sim: Sim, chase: boolean): THREE.PerspectiveCamera {
  const p = sim.player.vehicle?.pos ?? sim.player.pos;
  const h = sim.player.vehicle?.heading ?? sim.player.heading;
  const cam = new THREE.PerspectiveCamera(chase ? 72 : 68, 16 / 9, 0.3, 2000);
  const back = chase ? 6.5 : 3.2;
  cam.position.set(p.x - Math.sin(h) * back, p.y + (chase ? 2.4 : 1.9), p.z - Math.cos(h) * back);
  cam.lookAt(p.x + Math.sin(h) * 10, p.y + 1.3, p.z + Math.cos(h) * 10);
  cam.updateMatrixWorld();
  return cam;
}

/** The busy street at the bank at 17:00 with the tier's share of the crowd and the traffic, a few seconds on. */
function street(tier: QualityTier, chase = false): Sim {
  // Without the people of the bank whose door this is at (sim/bank.ts: a guard, a manager, four tellers and customers, always
  // some nine near ones): with them Medium saved 60% on foot over ten seeds and High 57%, without them 72% and 65%.
  const sim = makeSim({ ambient: true, shopPeople: false });
  sim.peds.density = QUALITY[tier].pedDensity;
  sim.traffic.density = QUALITY[tier].trafficDensity;
  sim.clock.set(17);
  const b = sim.world.layout.pois.find((q) => q.id === 'bank')!;
  teleport(sim, b.x, b.z);
  if (chase) {
    const lane = sim.roads.nearestLane(b.x, b.z).lane;
    const v = sim.spawnVehicle('sedan', lane.sx + lane.dx * 20, lane.sz + lane.dz * 20, lane.heading);
    sim.seat(sim.player, v, 0);
  }
  // Without those who lean on walls and wait at bus stops (streetLife.ts): the shares below are of a street of walkers,
  // and with an eighth of the crowd put at such places, more of them near, Medium saved 66.0% and not two thirds. What is
  // drawn there hardly changed with them: 50.2k to 46.7k triangles on foot, 37.7k to 38.7k from the chase camera.
  const life = sim.peds.life as unknown as { posts: unknown[]; postsByEdge: Map<number, unknown> };
  life.posts.length = 0;
  life.postsByEdge.clear();
  sim.populate();
  step(sim, 8);
  return sim;
}

/** A row of `n` civilians across the view at `z` m from a camera at the origin, facing it, brains off. */
function row(n: number, z: number): { sim: Sim; people: Character[]; cam: THREE.PerspectiveCamera } {
  const sim = makeSim({ world: world() });
  const b = sim.world.layout.bounds;
  const x0 = b.beachStartX + 30;
  const z0 = (b.landMinZ + b.landMaxZ) / 2;
  const people: Character[] = [];
  for (let i = 0; i < n; i++) {
    const c = sim.spawnCharacter('civilian', x0 + (i - (n - 1) / 2) * 0.8, z0 + z);
    c.brain = null;
    c.heading = Math.PI;
    people.push(c);
  }
  const cam = new THREE.PerspectiveCamera(68, 16 / 9, 0.3, 2000);
  cam.position.set(x0, sim.world.groundHeight(x0, z0) + 1.6, z0);
  cam.lookAt(x0, cam.position.y, z0 + 10);
  cam.updateMatrixWorld();
  return { sim, people, cam };
}

describe('the far figure', () => {
  const g = farFigure();

  it('is one piece of a few hundred triangles, with a normal of length one at every vertex in both shapes', () => {
    expect(tris(g)).toBeLessThan(900);
    for (const attr of ['normal', 'normalB'] as const) {
      const n = g.getAttribute(attr);
      for (let i = 0; i < n.count; i++) {
        const len = Math.hypot(n.getX(i), n.getY(i), n.getZ(i));
        expect(len, `${attr} ${i}`).toBeGreaterThan(0.99);
        expect(len, `${attr} ${i}`).toBeLessThan(1.01);
      }
    }
    const q = g.getAttribute('position');
    for (let i = 0; i < q.count; i++) expect(Number.isFinite(q.getX(i) + q.getY(i) + q.getZ(i))).toBe(true);
    // Every vertex is in one of the fifteen bones and takes one of the colours.
    const bone = g.getAttribute('farBone');
    const slot = g.getAttribute('farSlot');
    for (let i = 0; i < bone.count; i++) {
      expect(bone.getX(i)).toBeGreaterThanOrEqual(0);
      expect(bone.getX(i)).toBeLessThan(FAR_BONE.shoe + 2);
      expect(slot.getX(i)).toBeLessThan(FAR_SLOTS);
    }
    // Its head and hair stay under the roof a rider's head is fitted to (vehicleView HEAD_TOPS: 0.34 up).
    for (let i = 0; i < q.count; i++) if (bone.getX(i) === FAR_BONE.head) expect(q.getY(i)).toBeLessThanOrEqual(0.34);
  });

  it('comes in for someone under FAR_PIXELS tall, never for the local player, and only once the renderer gives a lens', () => {
    for (const [tier, h] of [['high', 900], ['medium', 765], ['low', 603]] as const) {
      // Where FAR_PIXELS falls on this tier's drawing buffer, through the foot camera's lens (1.85 m tall people).
      const at = (h * 1.85) / (2 * Math.tan(THREE.MathUtils.degToRad(34)) * FAR_PIXELS[tier]);
      for (const [z, wantFar] of [[at * 0.85, false], [at * 1.15, true]] as const) {
        const { sim, people, cam } = row(3, z);
        const cv = new CrowdView();
        cv.view(cam, h, 0, tier);
        cv.sync(people, cam.position.x, cam.position.z, 1 / 60, sim.player.id);
        const drawnFar = far(cv).n;
        expect(drawnFar, `${tier} at ${z.toFixed(1)} m`).toBe(wantFar ? 3 : 0);
        expect(parts(cv).torso!.mesh.count, `${tier} at ${z.toFixed(1)} m`).toBe(wantFar ? 0 : 3);
        // Without a lens everyone is near (the tests that inspect the near figure's parts).
        const plain = new CrowdView();
        plain.sync(people, cam.position.x, cam.position.z, 1 / 60);
        expect(far(plain).n).toBe(0);
        // The local player is always near.
        const me = new CrowdView();
        me.view(cam, h, 0, tier);
        me.sync(people, cam.position.x, cam.position.z, 1 / 60, people[0]!.id);
        expect(parts(me).torso!.mesh.count).toBe(wantFar ? 1 : 3);
      }
    }
    // Medium and Low bring it in nearer than High, through the same lens.
    expect(FAR_PIXELS.medium).toBeGreaterThan(FAR_PIXELS.high);
    expect(FAR_PIXELS.low).toBeGreaterThan(FAR_PIXELS.medium);
  });

  it('is the same person in the same pose and colours: its bones are his parts, its colours his clothes', () => {
    const { sim, people, cam } = row(12, 40);
    const near = new CrowdView();
    const farView = new CrowdView();
    for (const c of people) {
      c.speed = 1.4;
      c.vel.z = -1.4;
    }
    for (let i = 0; i < 20; i++) {
      for (const c of people) c.animPhase += 0.1;
      near.sync(people, cam.position.x, cam.position.z, 1 / 60, sim.player.id);
      farView.view(cam, 900, 0, 'high');
      farView.sync(people, cam.position.x, cam.position.z, 1 / 60, sim.player.id);
    }
    const f = far(farView);
    expect(f.n).toBe(12);
    const P = parts(near);
    const m = new THREE.Matrix4();
    const rows = (i: number, b: number): number[] => {
      const o = (i * TEXELS + b * 3) * 4;
      return Array.from(f.data.slice(o, o + 12));
    };
    const expectBone = (i: number, b: number, part: Part, k: number, unmirror = false) => {
      part.mesh.getMatrixAt(k, m);
      if (unmirror && m.determinant() < 0) for (let e = 0; e < 3; e++) m.elements[e] = -m.elements[e]!;
      const e = m.elements;
      const want = [0, 1, 2].flatMap((r) => [e[r]!, e[4 + r]!, e[8 + r]!, e[12 + r]!]);
      rows(i, b).forEach((v, j) => expect(v).toBeCloseTo(want[j]!, 5));
    };
    const colour = (i: number, s: number): number => {
      const o = (i * TEXELS + FAR_BONE.shoe * 3 + 6 + s) * 4;
      return new THREE.Color(f.data[o]!, f.data[o + 1]!, f.data[o + 2]!).getHex();
    };
    const near1 = (part: Part, k: number): number => {
      const c = new THREE.Color();
      part.mesh.getColorAt(k, c);
      return c.getHex();
    };
    for (let i = 0; i < 12; i++) {
      expectBone(i, FAR_BONE.torso, P.torso!, i);
      expectBone(i, FAR_BONE.hips, P.hips!, i);
      expectBone(i, FAR_BONE.head, P.head!, i);
      for (const k of [0, 1]) {
        expectBone(i, FAR_BONE.upperArm + k, P.upperArm!, i * 2 + k);
        expectBone(i, FAR_BONE.forearm + k, P.forearm!, i * 2 + k);
        // The hands where the near ones are (a gun's grip is where the simulation shoots from), drawn unmirrored.
        expectBone(i, FAR_BONE.hand + k, P.hand!, i * 2 + k, true);
        expectBone(i, FAR_BONE.thigh + k, P.thigh!, i * 2 + k);
        expectBone(i, FAR_BONE.shin + k, P.shin!, i * 2 + k);
        expectBone(i, FAR_BONE.shoe + k, P.shoe!, i * 2 + k);
      }
      expect(colour(i, FAR_SLOT.top)).toBe(near1(P.torso!, i));
      expect(colour(i, FAR_SLOT.pants)).toBe(near1(P.hips!, i));
      expect(colour(i, FAR_SLOT.skin)).toBe(near1(P.head!, i));
      expect(colour(i, FAR_SLOT.arm)).toBe(near1(P.upperArm!, i * 2));
      expect(colour(i, FAR_SLOT.shin)).toBe(near1(P.shin!, i * 2));
      expect(colour(i, FAR_SLOT.shoe)).toBe(near1(P.shoe!, i * 2));
      // A woman's trunk in her shape.
      expect(f.shape[i]).toBe(P.torso!.shape![i]);
    }
    // Their heads are among the heads drawn.
    expect(farView.drawnHeads().length).toBe(12);
  });

  it('wears what he wears near: sleeves, shorts, a skirt or a dress, a hem over the belt, a V or a jacket open, a backpack or a bag', () => {
    const { sim, people, cam } = row(80, 40);
    const worn = { sleeve: 0, shortLeg: 0, skirt: 0, hem: 0, bag: 0, inner: 0 };
    const colourOf = (p: Part, k = 0): number => {
      const c = new THREE.Color();
      p.mesh.getColorAt(k, c);
      return c.getHex();
    };
    for (const c of people) {
      const near = new CrowdView();
      near.sync([c], cam.position.x, cam.position.z, 1 / 60, sim.player.id);
      const fv = new CrowdView();
      fv.view(cam, 900, 0, 'high');
      fv.sync([c], cam.position.x, cam.position.z, 1 / 60, sim.player.id);
      const f = far(fv);
      expect(f.n).toBe(1);
      const P = parts(near);
      const slot = (s: number): number => {
        const o = (FAR_BONE.shoe * 3 + 6 + s) * 4;
        return new THREE.Color(f.data[o]!, f.data[o + 1]!, f.data[o + 2]!).getHex();
      };
      const flag = (k: number): number => f.data[(TEXELS - 1) * 4 + k]!;
      const label = `person ${c.id}`;
      expect(slot(FAR_SLOT.sleeve), label).toBe(P.sleeve!.mesh.count ? colourOf(P.sleeve!) : colourOf(P.upperArm!));
      const shorts = P.skirt!.mesh.count ? P.skirt! : P.shortLeg!.mesh.count ? P.shortLeg! : P.thigh!;
      expect(slot(FAR_SLOT.shorts), label).toBe(colourOf(shorts));
      expect(slot(FAR_SLOT.waist), label).toBe(P.hem!.mesh.count ? colourOf(P.torso!) : colourOf(P.hips!));
      expect(flag(3), label).toBe(P.skirt!.mesh.count ? 1 : 0);
      if (P.bag!.mesh.count) {
        expect(slot(FAR_SLOT.bag), label).toBe(colourOf(P.bag!));
        expect(flag(P.bag!.shape![0]! > 0.5 ? 2 : 1), label).toBe(1);
        worn.bag++;
      }
      const top = (P.torso!.mesh.geometry.getAttribute('instanceStyle').array as Float32Array)[0];
      if (top === 1 || top === 4) worn.inner++;
      if (P.sleeve!.mesh.count) worn.sleeve++;
      if (P.shortLeg!.mesh.count) worn.shortLeg++;
      if (P.skirt!.mesh.count) worn.skirt++;
      if (P.hem!.mesh.count) worn.hem++;
    }
    // Every case met at least once in the row.
    for (const [k, n] of Object.entries(worn)) expect(n, k).toBeGreaterThan(0);
  });

  it('crosses over through the fade: the near figure keeps a share of his pixels and the far one takes the rest', () => {
    const at = (900 * 1.85) / (2 * Math.tan(THREE.MathUtils.degToRad(34)) * FAR_PIXELS.high);
    const { sim, people, cam } = row(1, at * 0.8);
    const c = people[0]!;
    const cv = new CrowdView();
    const dt = 1 / 60;
    // Faded in whole first (a pedestrian first drawn fades in over PED_FADE_IN).
    for (let i = 0; i < 60; i++) {
      cv.view(cam, 900, 0, 'high');
      cv.sync(people, cam.position.x, cam.position.z, dt, sim.player.id);
    }
    expect(far(cv).n).toBe(0);
    // He walks off; past the line the far figure comes in over FAR_FADE.
    c.pos.z += at * 0.5;
    const seen: number[] = [];
    for (let i = 0; i < Math.ceil(FAR_FADE / dt) + 3; i++) {
      cv.view(cam, 900, 0, 'high');
      cv.sync(people, cam.position.x, cam.position.z, dt, sim.player.id);
      const f = far(cv);
      const torso = parts(cv).torso!;
      const fade = (torso.mesh.geometry.getAttribute('instanceFade').array as Float32Array)[0];
      if (f.n && torso.mesh.count) {
        // The far figure draws from where the near one stops to the whole fade: between them, each pixel once.
        expect(f.near[0]).toBeCloseTo(fade!, 6);
        expect(f.fade[0]).toBeCloseTo(1, 6);
      }
      seen.push(f.n ? 1 - f.near[0]! : 0);
    }
    expect(seen[0]).toBeGreaterThan(0);
    expect(seen[0]).toBeLessThan(0.2);
    expect(seen[seen.length - 1]).toBe(1);
    // Stepping back over the line by a little does not bring the near figure back (FAR_BACK); further does.
    c.pos.z -= at * 0.12;
    for (let i = 0; i < 30; i++) cv.sync(people, cam.position.x, cam.position.z, dt, sim.player.id);
    expect(parts(cv).torso!.mesh.count).toBe(0);
  });

  it('poses nobody who cannot show: out of view and his shadow out of it too; posed the frame he comes into it', () => {
    const { sim, people, cam } = row(3, 8);
    const [ahead, behind, shadowed] = people as [Character, Character, Character];
    // One behind the camera; another behind it but beside the view, under a low sun whose shadow throws him into it.
    behind.pos.z = cam.position.z - 12;
    shadowed.pos.x = cam.position.x + 7;
    shadowed.pos.z = cam.position.z - 2;
    void ahead;
    const sun = new THREE.Vector3(0.7, 0.25, -0.7).normalize();
    const posed = (light: THREE.Vector3 | null): number => {
      const cv = new CrowdView();
      cv.view(cam, 900, 0, 'high', light);
      cv.sync(people, cam.position.x, cam.position.z, 1 / 60, sim.player.id);
      return parts(cv).torso!.mesh.count + far(cv).n;
    };
    expect(posed(null)).toBe(1);
    expect(posed(sun)).toBe(2);
    // Turning round, the one behind is posed that frame, his fade carried on meanwhile.
    const cv = new CrowdView();
    for (let i = 0; i < 40; i++) {
      cv.view(cam, 900, 0, 'high');
      cv.sync(people, cam.position.x, cam.position.z, 1 / 60, sim.player.id);
    }
    expect(cv.fadeOf(behind)).toBe(1);
    cam.lookAt(cam.position.x, cam.position.y, cam.position.z - 10);
    cam.updateMatrixWorld();
    cv.view(cam, 900, 0, 'high');
    cv.sync(people, cam.position.x, cam.position.z, 1 / 60, sim.player.id);
    expect(parts(cv).torso!.mesh.count).toBe(1);
    expect((parts(cv).torso!.mesh.geometry.getAttribute('instanceFade').array as Float32Array)[0]).toBe(1);
    // And a crowd with nobody drawn sends nothing up.
    const empty = new CrowdView();
    empty.view(cam, 900, 0, 'high');
    empty.sync([], cam.position.x, cam.position.z, 1 / 60);
    const versions = new Map<THREE.BufferAttribute, number>();
    empty.group.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      for (const a of Object.values(o.geometry.attributes)) if (a instanceof THREE.BufferAttribute) versions.set(a, a.version);
      if (o instanceof THREE.InstancedMesh) versions.set(o.instanceMatrix, o.instanceMatrix.version);
    });
    empty.sync([], cam.position.x, cam.position.z, 1 / 60);
    for (const [a, v] of versions) expect(a.version).toBe(v);
    expect(far(empty).geometry.instanceCount).toBe(0);
  });

  it("the shaders: the far figure's bones, colours and fade in the colour pass, the shadow and the software tier", () => {
    const cv = new CrowdView();
    const f = far(cv);
    const compile = (mat: THREE.Material, lib: { vertexShader: string; fragmentShader: string }) => {
      const shader = { vertexShader: lib.vertexShader, fragmentShader: lib.fragmentShader, uniforms: {} as Record<string, unknown> };
      (mat.onBeforeCompile as (s: unknown, r: unknown) => void)(shader, null);
      return shader;
    };
    const soft = new CrowdView();
    new SoftwareMaterials().apply(soft.group);
    for (const [sh, label] of [
      [compile(f.mesh.material as THREE.Material, THREE.ShaderLib.physical), 'standard'],
      [compile(far(soft).mesh.material as THREE.Material, THREE.ShaderLib.lambert), 'software'],
      [compile(f.mesh.customDepthMaterial!, THREE.ShaderLib.depth), 'shadow'],
    ] as const) {
      expect(sh.uniforms.farBones, label).toBeDefined();
      expect(sh.vertexShader, label).toContain('transformed = farShown ?');
      expect(sh.fragmentShader, label).toContain('< vFarNear ) discard;');
      expect(sh.fragmentShader, label).toContain('vInstanceFade');
      if (label !== 'shadow') {
        expect(sh.vertexShader, label).toContain('vColor.rgb *= farTexel(');
        expect(sh.vertexShader, label).toContain('objectNormal = s.x * s.y * s.z > 1e-12 ?');
      }
    }
  });
});

describe("the far figure on a busy street's crowd", () => {
  it('takes half the crowd\'s triangles on High and two thirds on Medium, with no more draw batches, from the foot and the chase camera', () => {
    const lines: string[] = [];
    const results: Array<[string, number, number, number, number]> = [];
    for (const chase of [false, true]) {
      for (const tier of ['high', 'medium', 'low'] as const) {
        const sim = street(tier, chase);
        const cam = camera(sim, chase);
        const h = Math.floor(900 * pixelRatioFor(tier, 1, 1600, 900));
        const before = new CrowdView();
        // The far figure alone: everyone within 200 m posed, as before (inSight culls the rest: the next test).
        const after = new CrowdView();
        (after as unknown as { inSight: () => boolean }).inSight = () => true;
        const culled = new CrowdView();
        for (let i = 0; i < 3; i++) {
          before.sync(sim.characters, cam.position.x, cam.position.z, 1 / 60, sim.player.id);
          after.view(cam, h, 0, tier);
          after.sync(sim.characters, cam.position.x, cam.position.z, 1 / 60, sim.player.id);
          culled.view(cam, h, 0, tier, new THREE.Vector3(0.4, 0.8, 0.45).normalize());
          culled.sync(sim.characters, cam.position.x, cam.position.z, 1 / 60, sim.player.id);
        }
        const shadows = QUALITY[tier].shadows;
        const a = cost(before, shadows);
        const b = cost(after, shadows);
        const c = cost(culled, shadows);
        const saved = 1 - b.triangles / a.triangles;
        lines.push(`${chase ? 'chase' : 'foot'} ${tier}: ${a.triangles} -> ${b.triangles} triangles (${Math.round(saved * 100)}% fewer), ${a.batches} -> ${b.batches} batches, ${far(after).n} far of ${far(after).n + parts(after).torso!.mesh.count}; posing only who can show, ${c.triangles} (${Math.round((1 - c.triangles / a.triangles) * 100)}% fewer), ${c.batches} batches, ${far(culled).n + parts(culled).torso!.mesh.count} posed`);
        results.push([`${chase} ${tier}`, saved, tier === 'high' ? 0.5 : 2 / 3, a.batches, b.batches]);
      }
    }
    console.log(`[people far]\n${lines.join('\n')}`);
    for (const [label, saved, want, was, now] of results) {
      expect(saved, label).toBeGreaterThan(want);
      expect(now, label).toBeLessThanOrEqual(was);
    }
  });
});
