// How the people move (round 9): someone standing about rests on one leg with his feet planted, an arm swings
// forward with the other leg, no knee or elbow bends past its limit or the wrong way at any speed, each person's own
// way of walking is his every time, and a turn is led by the head while a gun stays where the simulation has it. A
// runner rides tall over a bent stance knee, his feet planted, and his swinging foot bent no further than an ankle
// goes.

import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { characterGeometries } from '../../src/render/characterGeometry';
import { CrowdView, runsOff } from '../../src/render/crowd';
import { isWoman } from '../../src/sim/appearance';
import { stepCharacter, type CharacterPhysicsHost } from '../../src/sim/characterPhysics';
import { Character, type Appearance } from '../../src/sim/entities';
import { gaitCycle, gaitHipY, makeGaitCycle, makeTrunk, SKELETON, trunkPose } from '../../src/sim/pose';
import { wrapAngle } from '../../src/core/math';
import type { StaticWorld } from '../../src/world/staticWorld';

await vi.hoisted(async () => {
  const m = await import('../support/canvasStub');
  m.installCanvasStubs();
});

type Part = { mesh: THREE.InstancedMesh; n: number };
const parts = (cv: CrowdView): Record<string, Part> => (cv as unknown as { parts: Record<string, Part> }).parts;
const matrixAt = (p: Part, i: number): THREE.Matrix4 => {
  const m = new THREE.Matrix4();
  p.mesh.getMatrixAt(i, m);
  return m;
};
const origin = (m: THREE.Matrix4): THREE.Vector3 => new THREE.Vector3().setFromMatrixPosition(m);
const axis = (m: THREE.Matrix4): THREE.Vector3 => new THREE.Vector3().setFromMatrixColumn(m, 1).normalize();
const deg = THREE.MathUtils.radToDeg;

const flat: CharacterPhysicsHost = {
  world: { groundHeight: () => 0, slideAt: () => null, bounds: { worldMinX: -1e5, worldMaxX: 1e5, worldMinZ: -1e5, worldMaxZ: 1e5 } } as unknown as StaticWorld,
  onCharacterHitByVehicle: () => {},
  onCharacterLanded: () => {},
  onCharacterSplash: () => {},
};

const LOOK: Appearance = { skin: 0xc68642, shirt: 0x2a2c33, pants: 0x34557f, hair: 0x15110e, hat: 0, height: 1, build: 1 };

/** Ids 1..n: civilians, about half of them women. */
const IDS = Array.from({ length: 40 }, (_, i) => i + 1);

function person(id: number, height = 1, build = 1): Character {
  return new Character(id, 'civilian', 0, 0, 0, { ...LOOK, height, build });
}

/** Heights and builds across those the game gives people (randomAppearance; a riot squad's build is 1.18). */
const HEIGHTS = [0.9, 1, 1.07];
const BUILDS = [0.88, 1, 1.18];

/** (x left, y up, z forward) of a world point relative to a character and its heading. */
function local(c: Character, p: THREE.Vector3): THREE.Vector3 {
  const dx = p.x - c.pos.x;
  const dz = p.z - c.pos.z;
  const h = c.heading;
  return new THREE.Vector3(dx * Math.cos(h) - dz * Math.sin(h), p.y - c.pos.y, dx * Math.sin(h) + dz * Math.cos(h));
}

/** Bottom corners of the shoe box in its own frame. */
const SOLE = [-0.075, 0.075].flatMap((x) => [-0.07, 0.19].map((z) => new THREE.Vector3(x, -0.075, z)));
const soleLow = (m: THREE.Matrix4): number => Math.min(...SOLE.map((p) => p.clone().applyMatrix4(m).y));
/** The shoe's sole as modelled (its rounded outline), in its own frame. */
const OUTLINE = (() => {
  const pos = characterGeometries().shoe.getAttribute('position');
  const out: THREE.Vector3[] = [];
  for (let i = 0; i < pos.count; i++) if (pos.getY(i) < -0.06) out.push(new THREE.Vector3(pos.getX(i), pos.getY(i), pos.getZ(i)));
  return out;
})();
/** How far from the character's centre his shoe's sole reaches. */
const soleFar = (c: Character, m: THREE.Matrix4): number => Math.max(...OUTLINE.map((p) => p.clone().applyMatrix4(m)).map((p) => Math.hypot(p.x - c.pos.x, p.z - c.pos.z)));

/** Each drawn leg and arm of the only character drawn, its joints in his own frame, left first. */
function limbs(cv: CrowdView, c: Character) {
  const p = parts(cv);
  const legs = [0, 1].map((i) => ({
    hip: local(c, origin(matrixAt(p.thigh!, i))),
    knee: local(c, origin(matrixAt(p.shin!, i))),
    ankle: local(c, origin(matrixAt(p.shoe!, i))),
    flex: deg(axis(matrixAt(p.thigh!, i)).angleTo(axis(matrixAt(p.shin!, i)))),
    sole: soleLow(matrixAt(p.shoe!, i)),
  }));
  const arms = [0, 1].map((i) => ({
    shoulder: local(c, origin(matrixAt(p.upperArm!, i))),
    elbow: local(c, origin(matrixAt(p.forearm!, i))),
    hand: local(c, origin(matrixAt(p.hand!, i))),
    flex: deg(axis(matrixAt(p.upperArm!, i)).angleTo(axis(matrixAt(p.forearm!, i)))),
  }));
  if (legs[0]!.hip.x < legs[1]!.hip.x) legs.reverse();
  if (arms[0]!.shoulder.x < arms[1]!.shoulder.x) arms.reverse();
  return { legs, arms };
}

/** Sagittal angle (deg, + forward of straight down) of the direction from a to b. */
const pitch = (a: THREE.Vector3, b: THREE.Vector3): number => deg(Math.atan2(b.z - a.z, a.y - b.y));

/** Walks `c` straight ahead at `speed` on flat ground, calling `sample` every 240 Hz step after 1 s to settle. */
function walk(c: Character, speed: number, seconds: number, sample: (cv: CrowdView) => void, cv = new CrowdView()): void {
  c.moveX = Math.sin(c.heading);
  c.moveZ = Math.cos(c.heading);
  c.moveSpeed = speed;
  const dt = 1 / 240;
  for (let i = 0; i < 240 * (1 + seconds); i++) {
    stepCharacter(c, dt, flat);
    cv.sync([c], c.pos.x, c.pos.z, dt);
    if (i >= 240) sample(cv);
  }
}

describe('fists up after a blow', () => {
  it('stay up while a shove sends him back, and come down as he runs, whichever way he faces', () => {
    for (const heading of [0, 1, 2.5, -2]) {
      const c = person(3);
      c.heading = heading;
      const going = (v: number): boolean => {
        c.vel.x = Math.sin(heading) * v;
        c.vel.z = Math.cos(heading) * v;
        return runsOff(c);
      };
      expect([going(0), going(1.8), going(-3.4), going(5)]).toEqual([false, false, false, true]);
    }
  });
});

describe('standing about', () => {
  it('he rests on one leg, the other knee bent and that foot forward, both soles flat on the ground inside his collision circle', () => {
    let women = 0;
    for (const id of IDS) {
      for (const [height, build] of HEIGHTS.flatMap((h) => BUILDS.map((b) => [h, b] as const))) {
        const c = person(id, height, build);
        if (height === 1 && build === 1 && isWoman(c)) women++;
        const cv = new CrowdView();
        for (let i = 0; i < 120; i++) cv.sync([c], 0, 0, 1 / 60);
        const { legs } = limbs(cv, c);
        const [straight, bent] = legs[0]!.flex < legs[1]!.flex ? [legs[0]!, legs[1]!] : [legs[1]!, legs[0]!];
        const label = `id ${id} height ${height} build ${build}`;
        expect(straight.flex, label).toBeLessThan(8);
        expect(bent.flex, label).toBeGreaterThan(10);
        expect(bent.flex, label).toBeLessThan(25);
        expect(bent.ankle.z - straight.ankle.z, label).toBeGreaterThan(0.015);
        // The hips over the leg he stands on.
        const mid = (legs[0]!.hip.x + legs[1]!.hip.x) / 2;
        expect(Math.sign(mid), label).toBe(Math.sign(straight.hip.x));
        // Both soles on the ground: none under it, neither lifted.
        const p = parts(cv);
        for (let i = 0; i < 2; i++) {
          const low = soleLow(matrixAt(p.shoe!, i));
          expect(low, label).toBeGreaterThan(-0.005);
          expect(low, label).toBeLessThan(0.01);
          expect(soleFar(c, matrixAt(p.shoe!, i)), label).toBeLessThan(c.radius);
        }
      }
    }
    // Men and women both.
    expect(women).toBeGreaterThan(IDS.length * 0.25);
    expect(women).toBeLessThan(IDS.length * 0.75);
  });

  it('with a gun up his trunk is where the simulation has it, his feet still set as he stands', () => {
    const c = person(4);
    c.inventory.give('pistol', 30);
    c.inventory.current = 'pistol';
    c.aiming = true;
    c.aimYaw = c.heading;
    const cv = new CrowdView();
    for (let i = 0; i < 120; i++) cv.sync([c], 0, 0, 1 / 60);
    const t = trunkPose(c, makeTrunk());
    const torso = origin(matrixAt(parts(cv).torso!, 0));
    expect(torso.distanceTo(new THREE.Vector3(c.pos.x, c.pos.y + t.y, c.pos.z))).toBeLessThan(1e-6);
    const { legs } = limbs(cv, c);
    expect(Math.max(legs[0]!.flex, legs[1]!.flex)).toBeGreaterThan(10);
    expect(Math.min(legs[0]!.sole, legs[1]!.sole)).toBeLessThan(0.01);
  });
});

describe('a gun up pins the trunk', () => {
  it('raising a gun after standing about, the very next frame his trunk is the simulation’s', () => {
    const c = person(6);
    const cv = new CrowdView();
    for (let i = 0; i < 90; i++) cv.sync([c], 0, 0, 1 / 60);
    const rest = origin(matrixAt(parts(cv).torso!, 0));
    // At rest the renderer has moved his hips over the leg he stands on.
    expect(Math.hypot(rest.x - c.pos.x, rest.z - c.pos.z)).toBeGreaterThan(0.03);
    c.inventory.give('pistol', 30);
    c.inventory.current = 'pistol';
    // Drawn and carried lowered, the gun goes with the trunk as drawn; the frame it comes up, the trunk is the sim's.
    for (let i = 0; i < 20; i++) cv.sync([c], 0, 0, 1 / 60);
    c.aiming = true;
    c.aimYaw = c.heading;
    cv.sync([c], 0, 0, 1 / 60);
    const t = trunkPose(c, makeTrunk());
    expect(origin(matrixAt(parts(cv).torso!, 0)).distanceTo(new THREE.Vector3(c.pos.x, c.pos.y + t.y, c.pos.z))).toBeLessThan(1e-6);
  });

  it('a shot leaving a gun he has not raised still leaves from the simulation’s trunk and barrel', () => {
    const c = person(6);
    c.inventory.give('pistol', 30);
    c.inventory.current = 'pistol';
    const cv = new CrowdView();
    for (let i = 0; i < 90; i++) cv.sync([c], 0, 0, 1 / 60);
    c.shotTimer = 0.07;
    cv.sync([c], 0, 0, 1 / 60);
    const t = trunkPose(c, makeTrunk());
    expect(origin(matrixAt(parts(cv).torso!, 0)).distanceTo(new THREE.Vector3(c.pos.x, c.pos.y + t.y, c.pos.z))).toBeLessThan(1e-6);
  });

  it('drawing a gun mid-turn, the upper body does not lurch: the torso turns by under a degree a frame', () => {
    for (const speed of [4.3, 7.4]) {
      const c = person(3);
      const cv = new CrowdView();
      walk(c, speed, 0.25, () => {}, cv);
      const up = () => new THREE.Vector3().setFromMatrixColumn(matrixAt(parts(cv).torso!, 0), 1).normalize();
      const head = () => origin(matrixAt(parts(cv).head!, 0)).sub(c.pos);
      let worst = 0;
      let jump = 0;
      let was: THREE.Vector3 | null = null;
      let headWas: THREE.Vector3 | null = null;
      for (let i = 0; i < 60; i++) {
        if (i === 20) {
          c.inventory.give('pistol', 30);
          c.inventory.current = 'pistol';
        }
        c.heading += 9 / 240;
        c.moveX = Math.sin(c.heading);
        c.moveZ = Math.cos(c.heading);
        stepCharacter(c, 1 / 240, flat);
        cv.sync([c], c.pos.x, c.pos.z, 1 / 240);
        const now = up();
        const h = head();
        if (was && i >= 20) worst = Math.max(worst, deg(now.angleTo(was)));
        if (headWas && i >= 20) jump = Math.max(jump, h.distanceTo(headWas));
        was = now;
        headWas = h;
      }
      expect(worst, `${speed} m/s`).toBeLessThan(1);
      expect(jump, `${speed} m/s`).toBeLessThan(0.03);
    }
  });
});

describe('walking and running', () => {
  it.each([1.45, 2.8, 4.3, 7.4])('at %f m/s the arm swings forward with the other leg', (speed) => {
    for (const id of [1, 2, 3, 5, 8, 13]) {
      const c = person(id);
      const seen: Array<[number, number]> = [];
      walk(c, speed, 1, (cv) => {
        const { legs, arms } = limbs(cv, c);
        seen.push([legs[0]!.ankle.z - legs[1]!.ankle.z, arms[1]!.hand.z - arms[0]!.hand.z]);
      });
      // Near the ends of the stride, the hand on the side of the trailing foot is the one in front.
      const most = Math.max(...seen.map(([a]) => Math.abs(a)));
      const ends = seen.filter(([a]) => Math.abs(a) > 0.75 * most);
      expect(ends.length).toBeGreaterThan(20);
      for (const [ahead, hands] of ends) expect(Math.sign(hands), `id ${id}`).toBe(Math.sign(ahead));
    }
  });

  it('no knee or elbow bends past its limit or the wrong way, at any pace, for anyone', () => {
    const worst = { knee: 0, elbow: 0, kneeBack: 0, elbowBack: 0 };
    for (const id of IDS.filter((i) => i % 3 === 1)) {
      for (const speed of [0.5, 1.45, 1.9, 2.8, 4.3, 6.3, 7.4]) {
        const c = person(id, id % 2 ? 1.07 : 0.92);
        walk(c, speed, 0.6, (cv) => {
          const { legs, arms } = limbs(cv, c);
          for (const l of legs) {
            worst.knee = Math.max(worst.knee, l.flex);
            // A knee only folds forward: the shin turns back from the thigh, never ahead of it.
            if (l.flex > 3) worst.kneeBack = Math.max(worst.kneeBack, pitch(l.knee, l.ankle) - pitch(l.hip, l.knee));
          }
          for (const a of arms) {
            worst.elbow = Math.max(worst.elbow, a.flex);
            // An elbow only folds forward.
            if (a.flex > 3) worst.elbowBack = Math.max(worst.elbowBack, pitch(a.shoulder, a.elbow) - pitch(a.elbow, a.hand));
          }
        });
      }
    }
    expect(worst.knee).toBeLessThan(150);
    expect(worst.elbow).toBeLessThan(125);
    expect(worst.kneeBack).toBeLessThan(1);
    expect(worst.elbowBack).toBeLessThan(1);
  });

  it('a sprinter’s hands come up to his chest, never into his face', () => {
    let nearest = Infinity;
    for (const id of IDS) {
      for (const speed of [6.3, 7.4]) {
        const c = person(id);
        walk(c, speed, 0.5, (cv) => {
          const head = origin(matrixAt(parts(cv).head!, 0));
          // The head's middle, above the neck pivot it turns on.
          head.y += 0.12 * c.appearance.height;
          const hands = parts(cv).hand!;
          for (let i = 0; i < 2; i++) nearest = Math.min(nearest, origin(matrixAt(hands, i)).distanceTo(head));
        });
      }
    }
    // (0.35 m at the nearest, over 40 people.)
    expect(nearest).toBeGreaterThan(0.25);
  });

  it('a jogger’s hand goes back past his hip and comes forward to his chest, the elbow bent more in front', () => {
    const c = person(2);
    let back = Infinity;
    let front = -Infinity;
    let flexBack = 0;
    let flexFront = 0;
    walk(c, 4.3, 1, (cv) => {
      const { legs, arms } = limbs(cv, c);
      const hipZ = (legs[0]!.hip.z + legs[1]!.hip.z) / 2;
      for (const a of arms) {
        const z = a.hand.z - hipZ;
        if (z < back) {
          back = z;
          flexBack = a.flex;
        }
        if (z > front) {
          front = z;
          flexFront = a.flex;
        }
      }
    });
    expect(back).toBeLessThan(-0.03);
    expect(front).toBeGreaterThan(0.3);
    expect(flexFront).toBeGreaterThan(flexBack + 25);
  });
});

/** The shoe's sole corners on the ground (within 1 mm), and how far the edge it stands on moves from one frame to the next. */
interface FootMotion {
  /** The most a contact edge on the ground moves in one frame (m), over both feet. */
  edge: number;
  /** Per foot: summed edge motion on the ground (m), and summed motion while its sole is under 5 mm up (m). */
  slid: [number, number];
  low: [number, number];
  /** Per foot: how many times its sole left the ground (rose over 1 cm), and whether both soles were up at once at a walk. */
  lifts: [number, number];
  bothUp: number;
  /** The most a planted foot (the drawn ankle against its target) was out of the leg's reach (m). */
  miss: number;
  /** The lowest sole below the ground (m). */
  sink: number;
}

/** Runs `c` for `frames` frames of 1/fps s (the simulation in 240 Hz steps), `each(f)` before each, measuring its feet. */
function footMotion(c: Character, cv: CrowdView, fps: number, frames: number, each: (f: number) => void = () => {}): FootMotion {
  const dt = 1 / fps;
  const sub = Math.max(1, Math.round(dt * 240));
  const r: FootMotion = { edge: 0, slid: [0, 0], low: [0, 0], lifts: [0, 0], bothUp: 0, miss: 0, sink: 0 };
  let last: THREE.Vector3[][] | null = null;
  const up = [false, false];
  for (let f = 0; f < frames; f++) {
    each(f);
    for (let k = 0; k < sub; k++) stepCharacter(c, dt / sub, flat);
    cv.sync([c], c.pos.x, c.pos.z, dt);
    const corners = [0, 1].map((i) => SOLE.map((q) => q.clone().applyMatrix4(matrixAt(parts(cv).shoe!, i))));
    const feet = (cv as unknown as { lie: Map<number, { feet: Array<{ down: boolean }> }> }).lie.get(c.id)!.feet;
    const legs = (cv as unknown as { gaitOut: { legs: Array<{ foot: THREE.Vector3Like; ankle: THREE.Vector3Like }> } }).gaitOut.legs;
    for (let i = 0; i < 2; i++) {
      const lo = Math.min(...corners[i]!.map((q) => q.y));
      r.sink = Math.min(r.sink, lo);
      if (lo > 0.01 && !up[i]) r.lifts[i]++;
      up[i] = lo > 0.01;
      if (feet[i]!.down) r.miss = Math.max(r.miss, new THREE.Vector3().copy(legs[i]!.ankle).distanceTo(new THREE.Vector3().copy(legs[i]!.foot)));
      if (!last) continue;
      let least = Infinity;
      let near = Infinity;
      for (let k = 0; k < 4; k++) {
        const a = corners[i]![k]!;
        const b = last[i]![k]!;
        const d = Math.hypot(a.x - b.x, a.z - b.z);
        if (a.y < 0.001 && b.y < 0.001) least = Math.min(least, d);
        if (a.y < 0.005 && b.y < 0.005) near = Math.min(near, d);
      }
      if (least < Infinity) {
        r.edge = Math.max(r.edge, least);
        r.slid[i] += least;
      }
      if (near < Infinity) r.low[i] += near;
    }
    if (up[0] && up[1]) r.bothUp++;
    last = corners;
  }
  return r;
}

/** Brings `c` to a steady `speed` straight ahead at `fps` (a gun in hand, aiming, for an aimed pace). */
function settleAt(c: Character, cv: CrowdView, speed: number, fps: number, seconds: number): void {
  c.moveX = Math.sin(c.heading);
  c.moveZ = Math.cos(c.heading);
  c.moveSpeed = speed;
  footMotion(c, cv, fps, Math.round(seconds * fps));
}

describe('planted feet stay where they are planted', () => {
  // The player presses aim at a jog (4.3 to the 2.8 m/s aimed walk), a pedestrian dodges a car from a walk (1.45 to a
  // 5.4 m/s dash), people stop from a jog and a sprint and set off to a walk, a jog and a sprint. The simulation changes
  // speed at 30 m/s2, through the duty factor's fall from 0.55 to 0.36 between 2.8 and 3.3 m/s within a frame or two.
  // (Before the feet were held: a planted foot skidded 20 to 29 cm in the aim, 20 to 26 cm in the dodge, 55 to 72 cm
  // stopping and 22 to 35 cm setting off, up to 23 cm in one frame.)
  const SCENES = [
    ['aim pressed at a jog', 4.3, 2.8, true],
    ['a dodge from a walk', 1.45, 5.4, false],
    ['a stop from 4.3 m/s', 4.3, 0, false],
    ['a stop from 7.4 m/s', 7.4, 0, false],
    ['setting off to a walk', 0, 1.45, false],
    ['setting off to a jog', 0, 4.3, false],
    ['setting off to a sprint', 0, 7.4, false],
  ] as const;
  it.each(SCENES)('through %s a planted foot’s edge on the ground moves under a millimetre a frame, at 30, 60 and 144 Hz', (_name, from, to, aim) => {
    for (const fps of [30, 60, 144]) {
      for (const id of [1, 2, 3]) {
        const c = person(id);
        const cv = new CrowdView();
        if (aim) {
          c.inventory.give('pistol', 30);
          c.inventory.current = 'pistol';
        }
        settleAt(c, cv, from, fps, 1 + id * 0.07);
        const r = footMotion(c, cv, fps, Math.round(fps * 1.2), (f) => {
          if (f === 0) {
            c.moveSpeed = to;
            c.aiming = aim;
            c.aimYaw = c.heading;
          }
        });
        const label = `${fps} Hz, id ${id}`;
        expect(r.edge, label).toBeLessThan(0.001);
        // Nor does a foot creep along just over the ground.
        expect(r.low[0] + r.low[1], label).toBeLessThan(0.01);
        expect(r.miss, label).toBeLessThan(1e-4);
        expect(r.sink, label).toBeGreaterThan(-0.005);
      }
    }
  });

  it('running steadily, no planted foot moves, sinks or is out of the leg’s reach, at a jog and a sprint', () => {
    for (const speed of [4.3, 7.4]) {
      for (const fps of [30, 60, 144]) {
        const c = person(2);
        const cv = new CrowdView();
        settleAt(c, cv, speed, fps, 1);
        const r = footMotion(c, cv, fps, fps * 2);
        const label = `${speed} m/s, ${fps} Hz`;
        expect(r.edge, label).toBeLessThan(0.0005);
        expect(r.miss, label).toBeLessThan(1e-4);
        expect(r.sink, label).toBeGreaterThan(-0.001);
      }
    }
  });

  it.each([0, 0.13, 0.27])('stopping from a walk %f s into a stride, his feet come to his stance one step at a time and never slide', (at) => {
    const c = person(1);
    const cv = new CrowdView();
    walk(c, 1.45, at, () => {}, cv);
    c.moveSpeed = 0;
    const r = footMotion(c, cv, 240, 240);
    // (The foot he stood on slid 15 to 34 cm to where he stands, both feet 0.16 to 0.58 m.)
    expect(r.slid[0] + r.slid[1]).toBeLessThan(0.001);
    expect(r.low[0] + r.low[1]).toBeLessThan(0.005);
    expect(r.bothUp).toBe(0);
    expect(r.lifts[0]).toBeLessThanOrEqual(1);
    expect(r.lifts[1]).toBeLessThanOrEqual(1);
    // Standing, both soles flat on the ground at his stance, inside his collision circle.
    const { legs } = limbs(cv, c);
    for (let i = 0; i < 2; i++) {
      expect(legs[i]!.sole).toBeLessThan(0.002);
      expect(soleFar(c, matrixAt(parts(cv).shoe!, i))).toBeLessThan(c.radius);
    }
  });

  it('stopped from any pace or turned on the spot, his feet end inside his collision circle, the broadest build too', () => {
    for (const build of [1, 1.18]) {
      for (const id of [1, 2, 3, 4]) {
        for (const [speed, turn] of [[1.45, 0], [4.3, 0], [7.4, 0], [0, Math.PI / 2], [0, Math.PI]] as const) {
          const c = person(id, 1, build);
          const cv = new CrowdView();
          settleAt(c, cv, speed, 60, 1 + id * 0.05);
          const h0 = c.heading;
          footMotion(c, cv, 60, 120, () => {
            c.moveSpeed = 0;
            c.heading = c.heading + Math.sign(turn) * Math.min(9 / 60, Math.abs(h0 + turn - c.heading));
          });
          const label = `build ${build}, id ${id}, ${speed} m/s, turned ${turn.toFixed(2)}`;
          for (let i = 0; i < 2; i++) {
            expect(soleFar(c, matrixAt(parts(cv).shoe!, i)), label).toBeLessThan(c.radius);
            expect(soleLow(matrixAt(parts(cv).shoe!, i)), label).toBeLessThan(0.002);
          }
        }
      }
    }
  });

  it('his feet go by his pace and not by the frame: 30, 60 and 120 Hz agree, and a zero-length frame changes nothing', () => {
    // At each rate (the simulation in the same 240 Hz steps) a jogger presses aim; 0.3 s in, his feet are
    // where the other rates have them. (The swing's own gait cycle is eased frame by frame towards the gait's, and a foot
    // lands at the first frame of its stance: at 30 Hz a foot came down 2.3 cm from where it does at 60.)
    const at = (fps: number) => {
      const c = person(3);
      const cv = new CrowdView();
      c.inventory.give('pistol', 30);
      c.inventory.current = 'pistol';
      settleAt(c, cv, 4.3, fps, 1);
      footMotion(c, cv, fps, Math.round(fps * 0.3), (f) => {
        if (f === 0) {
          c.moveSpeed = 2.8;
          c.aiming = true;
          c.aimYaw = c.heading;
        }
      });
      return [0, 1].map((i) => local(c, origin(matrixAt(parts(cv).shoe!, i))));
    };
    const a = at(30);
    const b = at(60);
    const d = at(120);
    for (let i = 0; i < 2; i++) {
      expect(a[i]!.distanceTo(b[i]!)).toBeLessThan(0.03);
      expect(d[i]!.distanceTo(b[i]!)).toBeLessThan(0.03);
    }
    // A zero-length frame mid-stride draws every matrix as it was.
    const c = person(4);
    const cv = new CrowdView();
    settleAt(c, cv, 4.3, 60, 1);
    footMotion(c, cv, 60, 7, (f) => {
      if (f === 0) c.moveSpeed = 0;
    });
    const before = [0, 1].map((i) => matrixAt(parts(cv).shoe!, i).elements.slice());
    cv.sync([c], c.pos.x, c.pos.z, 0);
    for (let i = 0; i < 2; i++) expect(matrixAt(parts(cv).shoe!, i).elements).toEqual(before[i]);
  });

  it('frames as long as the game allows (0.1 s) at a sprint still plant every foot it reaches and sink none', () => {
    const c = person(5);
    const cv = new CrowdView();
    settleAt(c, cv, 7.4, 10, 1);
    const r = footMotion(c, cv, 10, 30);
    expect(r.miss).toBeLessThan(1e-4);
    expect(r.sink).toBeGreaterThan(-0.001);
  });

  it('two people drawn together are each drawn as if alone, one standing and one running', () => {
    const pose = (who: Character[], dt: number, frames: number) => {
      const cv = new CrowdView();
      for (let f = 0; f < frames; f++) {
        for (const c of who) for (let k = 0; k < 4; k++) stepCharacter(c, dt / 4, flat);
        cv.sync(who, 0, 0, dt);
      }
      return cv;
    };
    const shoes = (cv: CrowdView, n: number) => Array.from({ length: n }, (_, i) => matrixAt(parts(cv).shoe!, i).elements);
    const runner = () => {
      const c = person(6);
      c.moveZ = 1;
      c.moveSpeed = 4.3;
      return c;
    };
    const alone = shoes(pose([runner()], 1 / 60, 90), 2);
    const stander = person(7);
    stander.pos.x = 3;
    const together = shoes(pose([runner(), stander], 1 / 60, 90), 4);
    for (let i = 0; i < 2; i++) for (let e = 0; e < 16; e++) expect(together[i]![e]!).toBeCloseTo(alone[i]![e]!, 9);
  });

  it('put elsewhere (a teleport, a correction from the server) his feet are set again under him; a small correction they stand through', () => {
    for (const [jump, phase] of [[0.2, 0], [2, 0], [30, 0], [0, -0.05], [0, -2]] as const) {
      const c = person(2);
      const cv = new CrowdView();
      settleAt(c, cv, 4.3, 60, 1);
      let worst = 0;
      footMotion(c, cv, 60, 40, (f) => {
        if (f === 10) {
          c.pos.x += jump;
          c.animPhase += phase;
        }
      });
      // After it, every planted foot is in reach and none floats more than a frame's travel from under him.
      const r = footMotion(c, cv, 60, 30);
      const label = `${jump} m, ${phase} rad`;
      expect(r.miss, label).toBeLessThan(1e-4);
      for (let i = 0; i < 2; i++) worst = Math.max(worst, Math.hypot(...((p) => [p.x, p.z])(local(c, origin(matrixAt(parts(cv).shoe!, i))))));
      expect(worst, label).toBeLessThan(0.8);
    }
  });

  it('posed again after frames unposed (off screen, he ran on meanwhile), his feet are set under him, not where he left them', () => {
    for (const gap of [2, 5, 40]) {
      const c = person(4);
      const other = person(9);
      other.pos.x = 5;
      const cv = new CrowdView();
      settleAt(c, cv, 4.3, 60, 1);
      // The crowd goes on drawing someone else while he is not posed.
      for (let f = 0; f < gap; f++) {
        for (let k = 0; k < 4; k++) stepCharacter(c, 1 / 240, flat);
        cv.sync([other], 0, 0, 1 / 60);
      }
      const r = footMotion(c, cv, 60, 30);
      const label = `${gap} frames unposed`;
      expect(r.miss, label).toBeLessThan(1e-4);
      expect(r.edge, label).toBeLessThan(0.001);
      for (let i = 0; i < 2; i++) expect(Math.hypot(...((p) => [p.x, p.z])(local(c, origin(matrixAt(parts(cv).shoe!, i))))), label).toBeLessThan(0.8);
    }
  });

  it('the gait phase a client is sent, wrapped into 0 .. 2 pi and corrected by hundredths, is no new stride', () => {
    const c = person(3);
    const cv = new CrowdView();
    settleAt(c, cv, 4.3, 60, 1);
    const r = footMotion(c, cv, 60, 120, (f) => {
      c.animPhase -= Math.floor(c.animPhase / (2 * Math.PI)) * 2 * Math.PI;
      if (f % 7 === 3) c.animPhase -= 0.03;
    });
    expect(r.edge).toBeLessThan(0.001);
    expect(r.miss).toBeLessThan(1e-4);
  });

  it('landing from a jump, standing or running, the feet come down and stay down', () => {
    for (const speed of [0, 4.3, 7.4]) {
      for (const fps of [30, 60, 144]) {
        const c = person(1);
        const cv = new CrowdView();
        settleAt(c, cv, speed, fps, 1);
        const r = footMotion(c, cv, fps, Math.round(fps * 1.4), (f) => {
          if (f === 3) c.wantJump = true;
        });
        const label = `${speed} m/s, ${fps} Hz`;
        expect(r.edge, label).toBeLessThan(0.001);
        // (1.6 cm at most, landing from a sprint at 30 Hz, a toe skimming the ground in the frame it comes down.)
        expect(r.low[0] + r.low[1], label).toBeLessThan(0.02);
      }
    }
  });
});

describe('the feet pass each other', () => {
  /** How deep two soles, as rectangles on the ground, overlap (m); 0 apart. */
  const overlap = (a: THREE.Vector3[], b: THREE.Vector3[]): number => {
    const ring = [0, 1, 3, 2];
    let least = Infinity;
    for (const poly of [a, b]) {
      for (let k = 0; k < 4; k++) {
        const p = poly[ring[k]!]!;
        const q = poly[ring[(k + 1) % 4]!]!;
        const n = new THREE.Vector2(-(q.z - p.z), q.x - p.x).normalize();
        const pa = a.map((v) => v.x * n.x + v.z * n.y);
        const pb = b.map((v) => v.x * n.x + v.z * n.y);
        const o = Math.min(Math.max(...pa), Math.max(...pb)) - Math.max(Math.min(...pa), Math.min(...pb));
        if (o <= 0) return 0;
        least = Math.min(least, o);
      }
    }
    return least;
  };
  const towards = (a: number, b: number, step: number) => a + Math.sign(wrapAngle(b - a)) * Math.min(step, Math.abs(wrapAngle(b - a)));
  it.each([
    ['turning on the spot half round', 0, (_f: number, c: Character) => (c.heading = towards(c.heading, Math.PI - 0.01, 9 / 60))],
    ['turning on the spot a quarter and back', 0, (f: number, c: Character) => (c.heading = towards(c.heading, f < 40 ? Math.PI / 2 : 0, 9 / 60))],
    ['walking round a corner', 1.45, (_f: number, c: Character) => {
      c.heading = towards(c.heading, Math.PI / 2, 9 / 60);
      c.moveX = Math.sin(c.heading);
      c.moveZ = Math.cos(c.heading);
    }],
  ] as const)('%s, the broadest build’s soles near the ground never pass through each other', (_name, speed, each) => {
    let worst = 0;
    for (const id of [1, 2, 3, 4, 5]) {
      const c = person(id, 1, 1.18);
      const cv = new CrowdView();
      settleAt(c, cv, speed, 60, 1 + id * 0.08);
      for (let f = 0; f < 90; f++) {
        each(f, c);
        for (let k = 0; k < 4; k++) stepCharacter(c, 1 / 240, flat);
        cv.sync([c], c.pos.x, c.pos.z, 1 / 60);
        const [a, b] = [0, 1].map((i) => SOLE.map((q) => q.clone().applyMatrix4(matrixAt(parts(cv).shoe!, i))));
        if (Math.max(...a!.map((q) => q.y), ...b!.map((q) => q.y)) < 0.12) worst = Math.max(worst, overlap(a!, b!));
      }
    }
    // (Held where they came down as the hips turned over them, they overlapped by up to 15 cm.)
    expect(worst).toBeLessThan(0.012);
  });
});

describe('feet on uneven ground', () => {
  const ground = (step: number, slope: number) => (_x: number, z: number) => (z > 3 ? step : 0) + slope * z;
  const host = (g: (x: number, z: number) => number): CharacterPhysicsHost => ({ ...flat, world: { ...flat.world, groundHeight: g } as unknown as StaticWorld });
  it.each([
    ['off a kerb', -0.15, 0],
    ['up onto a kerb', 0.15, 0],
    ['up a 20% slope', 0, 0.2],
    ['down a 20% slope', 0, -0.2],
  ] as const)('walking %s, a planted foot stands on the ground under it, never in it, and does not slide', (_name, step, slope) => {
    const g = ground(step, slope);
    const h = host(g);
    for (const id of [1, 2, 3]) {
      const c = person(id);
      const cv = new CrowdView();
      cv.bindGround(g);
      c.moveZ = 1;
      c.moveSpeed = 1.45;
      let worstSink = 0;
      let slid = 0;
      let last: THREE.Vector3[][] | null = null;
      for (let f = 0; f < 240; f++) {
        for (let k = 0; k < 4; k++) stepCharacter(c, 1 / 240, h);
        cv.sync([c], c.pos.x, c.pos.z, 1 / 60);
        const corners = [0, 1].map((i) => SOLE.map((q) => q.clone().applyMatrix4(matrixAt(parts(cv).shoe!, i))));
        for (let i = 0; i < 2; i++) {
          const over = corners[i]!.map((q) => q.y - g(q.x, q.z));
          worstSink = Math.min(worstSink, ...over);
          if (!last) continue;
          let least = Infinity;
          for (let k = 0; k < 4; k++) {
            const was = last[i]![k]!;
            if (over[k]! < 0.001 && was.y - g(was.x, was.z) < 0.001) least = Math.min(least, Math.hypot(corners[i]![k]!.x - was.x, corners[i]![k]!.z - was.z));
          }
          if (least < Infinity) slid += least;
        }
        last = corners;
      }
      // (Drawn on the ground under his hips, a foot sank 13 to 15 cm into a kerb and 7 cm into a slope, and slid 13 to
      // 36 cm along it.)
      expect(worstSink, `id ${id}`).toBeGreaterThan(-0.025);
      expect(slid, `id ${id}`).toBeLessThan(0.01);
    }
  });
});

describe('feet over ground he is not standing on', () => {
  it.each([0, 4.3])('jumping at %f m/s his legs tuck as he rises and never pop, with the ground under him bound', (speed) => {
    for (const bound of [true, false]) {
      const c = person(1);
      const cv = new CrowdView();
      if (bound) cv.bindGround(() => 0);
      if (speed) {
        c.moveZ = 1;
        c.moveSpeed = speed;
      }
      let apex = 0;
      let tucked = 0;
      let jump = 0;
      let last: number[] | null = null;
      for (let f = 0; f < 180; f++) {
        if (f === 60) c.wantJump = true;
        for (let k = 0; k < 4; k++) stepCharacter(c, 1 / 240, flat);
        cv.sync([c], c.pos.x, c.pos.z, 1 / 60);
        const lift = [0, 1].map((i) => origin(matrixAt(parts(cv).shoe!, i)).y - c.pos.y);
        if (c.pos.y > apex) {
          apex = c.pos.y;
          tucked = Math.min(...lift);
        }
        // (How far a shoe moves in his frame between two frames of the jump: 18 to 30 cm where the tuck popped in.)
        if (last && !c.onGround) for (let i = 0; i < 2; i++) jump = Math.max(jump, Math.abs(lift[i]! - last[i]!));
        last = lift;
      }
      expect(apex).toBeGreaterThan(0.8);
      expect(tucked, `bound ${bound}`).toBeGreaterThan(0.25);
      expect(jump, `bound ${bound}`).toBeLessThan(0.09);
    }
  });

  it.each([0.6, 1, 2, 2.6])('pushing against a face %f m high he keeps his feet on the ground before it', (face) => {
    const g = (_x: number, z: number): number => (z > 3 ? face : 0);
    const host: CharacterPhysicsHost = { ...flat, world: { ...flat.world, groundHeight: g } as unknown as StaticWorld };
    for (const speed of [1.45, 4.3]) {
      const c = person(1);
      const cv = new CrowdView();
      cv.bindGround(g);
      c.moveZ = 1;
      c.moveSpeed = speed;
      let knee = -Infinity;
      for (let f = 0; f < 360; f++) {
        // Walks away again at the end: nothing of the wall stays in his legs.
        if (f === 260) c.moveZ = -1;
        for (let k = 0; k < 4; k++) stepCharacter(c, 1 / 240, host);
        cv.sync([c], c.pos.x, c.pos.z, 1 / 60);
        for (const name of ['thigh', 'shin', 'shoe']) for (let i = 0; i < 2; i++) {
          for (const e of matrixAt(parts(cv)[name]!, i).elements) if (!Number.isFinite(e)) expect.fail(`${name} at frame ${f}, ${speed} m/s`);
        }
        const l = limbs(cv, c);
        for (const leg of l.legs) knee = Math.max(knee, leg.knee.y - leg.hip.y);
      }
      expect(c.pos.y).toBe(0);
      expect(knee, `${speed} m/s`).toBeLessThan(0);
    }
  });

  it('beside the edge of a pier no foot reaches for the bottom', () => {
    const g = (x: number): number => (x > 0.05 ? -8 : 0);
    const host: CharacterPhysicsHost = { ...flat, world: { ...flat.world, groundHeight: () => 0 } as unknown as StaticWorld };
    const c = person(1);
    const cv = new CrowdView();
    cv.bindGround(g);
    c.moveZ = 1;
    c.moveSpeed = 1.45;
    let low = Infinity;
    for (let f = 0; f < 200; f++) {
      for (let k = 0; k < 4; k++) stepCharacter(c, 1 / 240, host);
      cv.sync([c], c.pos.x, c.pos.z, 1 / 60);
      for (let i = 0; i < 2; i++) low = Math.min(low, soleLow(matrixAt(parts(cv).shoe!, i)));
    }
    expect(low).toBeGreaterThan(-0.01);
  });
});

describe('getting up', () => {
  it.each([4.3, 7.4])('knocked down at %f m/s, he gets up onto both feet set as he stands, not into the stride he fell in', (speed) => {
    for (const id of [1, 2, 3]) {
      const c = person(id);
      const cv = new CrowdView();
      const frame = () => {
        for (let k = 0; k < 4; k++) stepCharacter(c, 1 / 240, flat);
        cv.sync([c], c.pos.x, c.pos.z, 1 / 60);
      };
      c.moveZ = 1;
      c.moveSpeed = speed;
      for (let f = 0; f < 60 + id * 7; f++) frame();
      c.state = 'knocked';
      c.moveSpeed = 0;
      for (let f = 0; f < 108; f++) frame();
      c.state = 'normal';
      const lie = () => (cv as unknown as { lie: Map<number, { lie: number }> }).lie.get(c.id)!.lie;
      while (lie() > 0.001) frame();
      // From the first frame he is up: both soles down, the feet a standing step apart, and neither moves.
      // (He came up 32 to 42 cm apart in the stride he fell in, one foot 7 to 8 cm up, and stepped it in over a third of
      // a second.)
      let last: THREE.Vector3[] | null = null;
      for (let f = 0; f < 30; f++) {
        const { legs } = limbs(cv, c);
        const label = `id ${id} frame ${f}`;
        for (const l of legs) expect(l.sole, label).toBeLessThan(0.005);
        expect(Math.abs(legs[0]!.ankle.z - legs[1]!.ankle.z), label).toBeLessThan(0.12);
        const now = [0, 1].map((i) => origin(matrixAt(parts(cv).shoe!, i)));
        if (last) for (let i = 0; i < 2; i++) expect(now[i]!.distanceTo(last[i]!), label).toBeLessThan(0.001);
        last = now;
        frame();
      }
    }
  });
});

describe('everyone his own way', () => {
  /** The arm swing (m of hand travel along the walk) and the hands' height at mid-swing, walking at 1.45 m/s. */
  function swing(id: number): { travel: number; drawn: number[] } {
    const c = person(id);
    let lo = Infinity;
    let hi = -Infinity;
    const drawn: number[] = [];
    walk(c, 1.45, 1, (cv) => {
      const { arms } = limbs(cv, c);
      lo = Math.min(lo, arms[0]!.hand.z);
      hi = Math.max(hi, arms[0]!.hand.z);
      drawn.push(...matrixAt(parts(cv).forearm!, 0).elements);
    });
    return { travel: hi - lo, drawn };
  }

  it('the same person walks the same way every time, and people differ', () => {
    const a = swing(7);
    const b = swing(7);
    expect(b.drawn).toEqual(a.drawn);
    const travels = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((id) => swing(id).travel);
    expect(Math.max(...travels) - Math.min(...travels)).toBeGreaterThan(0.06);
  });
});

describe('turning', () => {
  it('the head leads a turn, the chest follows it ahead of the hips and he leans into it; with a gun the chest is the simulation’s', () => {
    const turn = (armed: boolean, speed = 1.45, aimedUp = false) => {
      const c = person(3);
      if (armed) {
        c.inventory.give('pistol', 30);
        c.inventory.current = 'pistol';
      }
      // A gun up: aimed along the way he goes.
      const up = () => {
        if (!aimedUp) return;
        c.aiming = true;
        c.aimYaw = c.heading;
      };
      const cv = new CrowdView();
      let head = 0;
      let chest = 0;
      let bank = 0;
      walk(c, speed, 0.25, () => {}, cv);
      // Turning left at 9 rad/s, as a walker steers round a corner.
      for (let i = 0; i < 24; i++) {
        c.heading += 9 / 240;
        c.moveX = Math.sin(c.heading);
        c.moveZ = Math.cos(c.heading);
        up();
        stepCharacter(c, 1 / 240, flat);
        cv.sync([c], c.pos.x, c.pos.z, 1 / 240);
      }
      const p = parts(cv);
      const yaw = (m: THREE.Matrix4) => {
        const f = new THREE.Vector3(0, 0, 1).transformDirection(m);
        return Math.atan2(f.x, f.z);
      };
      head = yaw(matrixAt(p.head!, 0)) - c.heading;
      bank = local(c, new THREE.Vector3().setFromMatrixColumn(matrixAt(p.torso!, 0), 1).add(c.pos)).x;
      chest = yaw(matrixAt(p.torso!, 0)) - trunkPose(c, makeTrunk()).chestYaw;
      return { head, chest, bank };
    };
    const free = turn(false);
    expect(free.head).toBeGreaterThan(0.2);
    expect(free.chest).toBeGreaterThan(0.08);
    expect(free.head).toBeGreaterThan(free.chest);
    // Moving, he leans into the turn (his chest tips to his left, the way he turns); faster, further.
    expect(free.bank).toBeGreaterThan(0.01);
    expect(turn(false, 4.3).bank).toBeGreaterThan(free.bank);
    // A gun carried lowered turns with him as he does unarmed; a gun up holds the chest where the simulation has it.
    const lowered = turn(true);
    expect(lowered.head).toBeGreaterThan(0.2);
    expect(lowered.chest).toBeGreaterThan(0.08);
    const raised = turn(true, 1.45, true);
    expect(Math.abs(raised.chest)).toBeLessThan(1e-6);
    expect(Math.abs(raised.bank)).toBeLessThan(0.02);
  });

  /** His head's turn relative to his hips (rad), as drawn. */
  const headTurn = (cv: CrowdView, c: Character): number => {
    const f = new THREE.Vector3(0, 0, 1).transformDirection(matrixAt(parts(cv).head!, 0));
    return Math.atan2(f.x, f.z) - c.heading;
  };

  it('a heading changed while he lies, swims or the game is paused is no turn when he is up again', () => {
    for (const away of ['knocked', 'swimming', 'paused'] as const) {
      const c = person(5);
      const cv = new CrowdView();
      for (let i = 0; i < 30; i++) cv.sync([c], 0, 0, 1 / 60);
      const still = headTurn(cv, c);
      if (away === 'paused') {
        c.heading += 2;
        cv.sync([c], 0, 0, 0);
      } else {
        c.state = away;
        for (let i = 0; i < 30; i++) {
          c.heading += 0.05;
          cv.sync([c], 0, 0, 1 / 60);
        }
        c.state = 'normal';
      }
      // Up again, every frame drawn upright (from lying the body comes up over a few) his head faces where his hips do. (The glance of someone
      // standing about moves a little in between.)
      let worst = 0;
      for (let i = 0; i < 30; i++) {
        cv.sync([c], 0, 0, 1 / 60);
        const f = new THREE.Vector3(0, 0, 1).transformDirection(matrixAt(parts(cv).head!, 0));
        if (Math.abs(f.y) < 0.2) worst = Math.max(worst, Math.abs(wrapAngle(headTurn(cv, c) - still)));
      }
      expect(worst, away).toBeLessThan(0.05);
    }
  });

  it('lowering a gun mid-turn and putting it away, the lean comes back over a few frames, not in one', () => {
    const c = person(3);
    c.inventory.give('pistol', 30);
    c.inventory.current = 'pistol';
    c.aiming = true;
    const cv = new CrowdView();
    walk(c, 4.3, 0.25, () => {
      c.aimYaw = c.heading;
    }, cv);
    const bank = () => local(c, new THREE.Vector3().setFromMatrixColumn(matrixAt(parts(cv).torso!, 0), 1).add(c.pos)).x;
    let worst = 0;
    let was = NaN;
    for (let i = 0; i < 60; i++) {
      if (i === 10) {
        c.aiming = false;
        c.inventory.current = 'fists';
      }
      c.aimYaw = c.heading;
      c.heading += 9 / 240;
      c.moveX = Math.sin(c.heading);
      c.moveZ = Math.cos(c.heading);
      stepCharacter(c, 1 / 240, flat);
      cv.sync([c], c.pos.x, c.pos.z, 1 / 240);
      const now = bank();
      if (i > 10) worst = Math.max(worst, Math.abs(now - was));
      was = now;
    }
    expect(was).toBeGreaterThan(0.05);
    expect(worst).toBeLessThan(0.01);
  });
});

describe('running tall', () => {
  /** Up (+y) along the shoe's sole and forward along it, and the angle (deg) a foot is bent up from square to the shin. */
  const dorsi = (cv: CrowdView, i: number): number => {
    const p = parts(cv);
    const up = origin(matrixAt(p.shin!, i)).sub(origin(matrixAt(p.shoe!, i))).normalize();
    return 90 - deg(up.angleTo(new THREE.Vector3().setFromMatrixColumn(matrixAt(p.shoe!, i), 2).normalize()));
  };

  /** Drawn hips and head (relative to standing), the knee of a foot planted under the hips, flight and slipping. */
  function run(speed: number, height: number) {
    const stand = person(1, height);
    stand.inventory.give('pistol', 30);
    stand.inventory.current = 'pistol';
    const still = new CrowdView();
    for (let i = 0; i < 60; i++) still.sync([stand], 0, 0, 1 / 60);
    const head = origin(matrixAt(parts(still).head!, 0)).y;
    const c = person(1, height);
    const r = { hipLo: Infinity, hipHi: -Infinity, headDrop: 0, knee: [] as number[], air: 0, n: 0, slip: 0, slipN: 0, swingDorsi: 0 };
    const last: Array<THREE.Vector3[] | null> = [null, null];
    walk(c, speed, 2, (cv) => {
      const p = parts(cv);
      const hip = origin(matrixAt(p.torso!, 0)).y - c.pos.y;
      r.hipLo = Math.min(r.hipLo, hip);
      r.hipHi = Math.max(r.hipHi, hip);
      r.headDrop = Math.max(r.headDrop, head - origin(matrixAt(p.head!, 0)).y);
      const { legs } = limbs(cv, c);
      r.n++;
      if (Math.min(legs[0]!.sole, legs[1]!.sole) > 0.01) r.air++;
      for (const l of legs) if (l.sole < 0.01 && Math.abs(l.ankle.z) < 0.03 * height) r.knee.push(l.flex);
      for (let i = 0; i < 2; i++) {
        const m = matrixAt(p.shoe!, i);
        const corners = SOLE.map((q) => q.clone().applyMatrix4(m));
        // A planted foot rolls about the edge on the ground, which stays put.
        const was = last[i];
        if (was && soleLow(m) < 0.01) {
          let least = Infinity;
          for (let k = 0; k < 4; k++) if (corners[k]!.y < 0.006 && was[k]!.y < 0.006) least = Math.min(least, Math.hypot(corners[k]!.x - was[k]!.x, corners[k]!.z - was[k]!.z) * 240);
          if (least < Infinity) {
            r.slip = Math.max(r.slip, least);
            r.slipN++;
          }
        }
        last[i] = corners;
        if (soleLow(m) > 0.03) r.swingDorsi = Math.max(r.swingDorsi, dorsi(cv, i));
      }
    });
    return r;
  }

  it.each([
    // speed, stance knee at height 1 (deg), and across heights 0.92 to 1.07
    [4.3, [38, 46], [36, 50]],
    [7.4, [45, 56], [45, 58]],
  ] as const)('at %f m/s his hips ride near standing height over a stance knee bent %j degrees, his feet planted', (speed, kneeOne, kneeAll) => {
    for (const height of [0.92, 1, 1.07]) {
      const r = run(speed, height);
      const label = `height ${height}`;
      const top = SKELETON.hipY * height;
      // (A 0.88 m stance at 4.3 m/s and 0.96 m at 7.4 sank the hips to 0.85 of standing and the head 11 to 15 cm, the
      // stance knee bent 69 and 77 degrees.)
      expect(r.hipLo / top, label).toBeGreaterThan(0.91);
      expect(r.hipHi / top, label).toBeLessThanOrEqual(1.0001);
      expect(r.headDrop, label).toBeLessThan(0.085);
      expect(r.knee.length, label).toBeGreaterThan(10);
      const knee = Math.max(...r.knee);
      const [lo, hi] = height === 1 ? kneeOne : kneeAll;
      expect(knee, label).toBeGreaterThan(lo);
      expect(knee, label).toBeLessThan(hi);
      // The edge a planted foot stands or rolls on moves by under a millimetre a frame.
      expect(r.slipN, label).toBeGreaterThan(100);
      expect(r.slip, label).toBeLessThan(0.25);
    }
  });

  it('a sprinter is off the ground half the time, a jogger a third', () => {
    // (Before the stance was shortened, 38 and 18 per cent.)
    expect(run(7.4, 1).air / run(7.4, 1).n).toBeGreaterThan(0.45);
    expect(run(4.3, 1).air / run(4.3, 1).n).toBeGreaterThan(0.3);
  });

  it('breaking into a run, the hips neither drop nor jump', () => {
    const g = makeGaitCycle();
    const curve = (v: number) => {
      gaitCycle(v, 0, 1, 1, g);
      return Array.from({ length: 100 }, (_, k) => gaitHipY(g, k / 100));
    };
    const mean = (ys: number[]) => ys.reduce((a, y) => a + y, 0) / ys.length;
    let prev = curve(1.4);
    for (let v = 1.45; v <= 7.4 + 1e-9; v += 0.05) {
      const now = curve(v);
      // Through every speed between a walk and a sprint, never lower than 0.91 of standing, and little different from
      // a speed 0.05 m/s away at the same moment of the stride.
      expect(Math.min(...now) / SKELETON.hipY, `${v} m/s`).toBeGreaterThan(0.91);
      for (let k = 0; k < 100; k++) expect(Math.abs(now[k]! - prev[k]!), `${v} m/s`).toBeLessThan(0.025);
      prev = now;
    }
    // From a walk to a jog (the player's step from 1.45 to 4.3 m/s within a tenth of a second) the hips keep their
    // height and change only the shape of their rise and fall. (A 7.8 cm drop in the mean, 12.8 cm at one moment.)
    const walking = curve(1.45);
    const jogging = curve(4.3);
    expect(Math.abs(mean(jogging) - mean(walking))).toBeLessThan(0.02);
    expect(Math.max(...walking.map((y, k) => Math.abs(y - jogging[k]!)))).toBeLessThan(0.06);
  });

  it('a swinging foot is bent up no further than an ankle goes, 20 degrees, all through the swing', () => {
    // (Carried level through the swing, it was bent up 62 degrees at a jog and 86 at a sprint as the heel kicked up;
    // with the bound eased in over the first and last 30% of the swing, 23 to 25 degrees at a jog and 31 to 35 at a
    // sprint.)
    for (const height of [0.92, 1.07]) {
      for (const speed of [1.45, 2.8, 4.3, 5.4, 7.4]) expect(run(speed, height).swingDorsi, `${speed} m/s, height ${height}`).toBeLessThan(20.5);
    }
  });
});
