// Round 9's art pass on the bikes, the boats and the weapons: what the simulation and the riders' code hang off the
// models stays where it was (the guns' muzzle, grip and stock on WEAPON_POINTS, the off hand under the forend; the bikes'
// seats, bars, grips, pegs and lamps; the boats' hull, waterline, seats and helm), and each kind keeps to its triangle
// budget (each gun and each bike or boat within 2% of the triangles it has now; the art pass itself had been allowed 40%
// over the counts before it).

import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { bikeModel, headFrame, TREAD } from '../../src/render/bikeModels';
import { boatModel, mooredBoatGeometry } from '../../src/render/boatModels';
import { makeTwoBone, solveTwoBone } from '../../src/render/gait';
import { partsOf, triangles } from '../../src/render/shapeKit';
import { ThrowView } from '../../src/render/throwView';
import { GUN_IDS, gunModel, gunParts, heldModel, HELD_IDS, pickupModel } from '../../src/render/weaponModels';
import { hipSpread, SKELETON, WEAPON_POINTS } from '../../src/sim/pose';
import type { VehicleKind } from '../../src/sim/specs';

await vi.hoisted(async () => {
  const m = await import('../support/canvasStub');
  m.installCanvasStubs();
});

type P3 = [number, number, number];
const v = (p: { x: number; y: number; z: number }): P3 => [p.x, p.y, p.z];
const near = (got: P3, want: P3, tol: number, label: string) => {
  for (let i = 0; i < 3; i++) expect(Math.abs(got[i]! - want[i]!), `${label}[${i}] ${got} vs ${want}`).toBeLessThanOrEqual(tol);
};

describe('guns: the sockets the simulation shoots and holds from', () => {
  /** The stock socket before the pass (the butt's centre); the muzzle and grip sit on WEAPON_POINTS themselves. */
  const STOCK: Record<string, P3> = {
    pistol: [0, 0, -0.01],
    smg: [0, -0.01, -0.05],
    shotgun: [0, -0.0356, -0.245],
    rifle: [0, -0.0302, -0.25],
    rocket: [0, 0.08, 0.2],
    sniper: [0, -0.0291, -0.27],
  };

  it.each(GUN_IDS)('%s: muzzle and grip on WEAPON_POINTS and the butt where it was, to 1 mm', (id) => {
    const m = gunModel(id);
    const pts = WEAPON_POINTS[id];
    near(v(m.sockets.muzzle), v(pts.tip), 0.001, `${id} muzzle`);
    near(v(m.sockets.grip), v(pts.grip), 0.001, `${id} grip`);
    near(v(m.sockets.stock), STOCK[id]!, 0.001, `${id} stock`);
    expect(m.sockets.axis.angleTo(new THREE.Vector3(0, 0, 1))).toBeLessThan(1e-6);
  });

  /** Every triangle of a non-indexed geometry, with its linear vertex colour. */
  const coloured = (g: THREE.BufferGeometry): Array<{ tri: THREE.Triangle; color: THREE.Color }> => {
    const p = g.getAttribute('position');
    const c = g.getAttribute('color');
    const out: Array<{ tri: THREE.Triangle; color: THREE.Color }> = [];
    for (let i = 0; i + 2 < p.count; i += 3) {
      out.push({
        tri: new THREE.Triangle(new THREE.Vector3().fromBufferAttribute(p, i), new THREE.Vector3().fromBufferAttribute(p, i + 1), new THREE.Vector3().fromBufferAttribute(p, i + 2)),
        color: new THREE.Color(c.getX(i), c.getY(i), c.getZ(i)),
      });
    }
    return out;
  };

  /** The nearest surface of the gun along a ray from `from` (either face), or null: its distance and colour. */
  const cast = (all: ReturnType<typeof coloured>, from: P3, dir: P3): { d: number; color: THREE.Color } | null => {
    const ray = new THREE.Ray(new THREE.Vector3(...from), new THREE.Vector3(...dir).normalize());
    const at = new THREE.Vector3();
    let best: { d: number; color: THREE.Color } | null = null;
    for (const { tri, color } of all) {
      if (!ray.intersectTriangle(tri.a, tri.b, tri.c, false, at)) continue;
      const d = at.distanceTo(ray.origin);
      if (d > 1e-6 && (!best || d < best.d)) best = { d, color };
    }
    return best;
  };

  const BORE_COLOUR = new THREE.Color(0x050505);
  const isBore = (c: THREE.Color): boolean => Math.abs(c.r - BORE_COLOUR.r) < 1e-4 && Math.abs(c.g - BORE_COLOUR.g) < 1e-4 && Math.abs(c.b - BORE_COLOUR.b) < 1e-4;

  it.each(GUN_IDS)('%s: the muzzle socket is the middle of the geometry\'s foremost face, shots leave clear of every surface, and a ray back down the bore meets only the bore until its floor', (id) => {
    const m = gunModel(id);
    const all = coloured(m.geometry);
    const mz = m.sockets.muzzle;
    // The foremost vertices of the whole geometry form the muzzle's face round the socket.
    const front = all.flatMap(({ tri }) => [tri.a, tri.b, tri.c]);
    const zMax = Math.max(...front.map((q) => q.z));
    expect(Math.abs(zMax - mz.z), `${id} foremost vertex ${zMax} vs the muzzle socket ${mz.z}`).toBeLessThan(0.001);
    const face = front.filter((q) => q.z > zMax - 1e-4);
    const c = face.reduce((a, q) => a.add(q), new THREE.Vector3()).divideScalar(face.length);
    expect(Math.hypot(c.x - mz.x, c.y - mz.y), `${id} the face's middle`).toBeLessThan(0.001);
    // Forward from the socket: nothing. Backward: the bore's wall and floor (the bore colour), the floor 1 to 40 cm in.
    expect(cast(all, v(mz), [0, 0, 1]), `${id} something ahead of the muzzle`).toBeNull();
    const back = cast(all, [mz.x, mz.y, mz.z - 1e-4], [0, 0, -1])!;
    expect(isBore(back.color), `${id} the first surface down the bore is not the bore's`).toBe(true);
    expect(back.d).toBeGreaterThan(0.004);
    expect(back.d).toBeLessThan(0.4);
  });

  it.each(GUN_IDS)('%s: the bore measured on the geometry (its dark wall) runs along +z, as the socket axis and the simulation\'s aim say', (id) => {
    const m = gunModel(id);
    const p = m.geometry.getAttribute('position');
    const col = m.geometry.getAttribute('color');
    const wall: THREE.Vector3[] = [];
    for (let i = 0; i < p.count; i++) if (isBore(new THREE.Color(col.getX(i), col.getY(i), col.getZ(i)))) wall.push(new THREE.Vector3().fromBufferAttribute(p, i));
    expect(wall.length, `${id} has a bore`).toBeGreaterThan(8);
    const z0 = Math.min(...wall.map((q) => q.z));
    const z1 = Math.max(...wall.map((q) => q.z));
    const centroid = (zs: number): THREE.Vector3 => {
      const at = wall.filter((q) => Math.abs(q.z - zs) < 1e-4);
      return at.reduce((a, q) => a.add(q), new THREE.Vector3()).divideScalar(at.length);
    };
    // The bore's own axis, from its rear end's middle to its front end's middle, not the socket's.
    const axis = centroid(z1).sub(centroid(z0)).normalize();
    expect(axis.angleTo(new THREE.Vector3(0, 0, 1)), `${id} bore axis ${axis.toArray()}`).toBeLessThan(1e-3);
    expect(axis.angleTo(m.sockets.axis)).toBeLessThan(1e-3);
    // The simulation shoots along the model's +z from the tip: the bore's front is at that tip.
    const tip = WEAPON_POINTS[id].tip;
    expect(Math.hypot(centroid(z1).x - tip.x, centroid(z1).y - tip.y)).toBeLessThan(0.001);
  });

  it.each(GUN_IDS)('%s: the hand\'s grip point lies inside the grip, surfaces 8 to 35 mm either side of it and within 8 cm above and below', (id) => {
    const m = gunModel(id);
    const all = coloured(m.geometry);
    const g = v(m.sockets.grip);
    for (const dir of [[1, 0, 0], [-1, 0, 0]] as P3[]) {
      const hit = cast(all, g, dir);
      expect(hit, `${id} grip, towards ${dir}`).not.toBeNull();
      expect(hit!.d, `${id} grip ${dir}`).toBeGreaterThan(0.008);
      expect(hit!.d).toBeLessThan(0.035);
    }
    for (const dir of [[0, 1, 0], [0, -1, 0]] as P3[]) {
      const hit = cast(all, g, dir);
      expect(hit, `${id} grip, towards ${dir}`).not.toBeNull();
      expect(hit!.d, `${id} grip ${dir}`).toBeLessThan(0.08);
    }
  });

  const trianglesOf = (g0: THREE.BufferGeometry): THREE.Triangle[] => {
    const g = g0.index ? g0.toNonIndexed() : g0;
    const p = g.getAttribute('position');
    const out: THREE.Triangle[] = [];
    for (let i = 0; i + 2 < p.count; i += 3) out.push(new THREE.Triangle(new THREE.Vector3().fromBufferAttribute(p, i), new THREE.Vector3().fromBufferAttribute(p, i + 1), new THREE.Vector3().fromBufferAttribute(p, i + 2)));
    return out;
  };

  it.each(GUN_IDS)('%s: the grip\'s top meets the gun (no air gap over the hand) and a trigger lies a finger\'s reach ahead of the hand', (id) => {
    const parts = gunParts(id).map((p) => ({ ...p, tris: trianglesOf(p.geometry) }));
    const grip = parts.filter((p) => p.role === 'grip');
    expect(grip.length).toBe(1);
    const verts = grip[0]!.tris.flatMap((t) => [t.a, t.b, t.c]);
    const top = Math.max(...verts.map((q) => q.y));
    // The grip's uppermost points are inside another part or touch it within 2 mm.
    const ray = new THREE.Ray(new THREE.Vector3(), RAY);
    const at = new THREE.Vector3();
    for (const q of verts.filter((q) => q.y > top - 0.003)) {
      let least = Infinity;
      for (const other of parts) {
        if (other === grip[0]) continue;
        let d = Infinity;
        let crossings = 0;
        ray.origin.copy(q);
        for (const t of other.tris) {
          t.closestPointToPoint(q, closest);
          d = Math.min(d, closest.distanceTo(q));
          if (ray.intersectTriangle(t.a, t.b, t.c, false, at)) crossings++;
        }
        least = Math.min(least, crossings % 2 === 1 ? -d : d);
      }
      expect(least, `${id}: the grip's top at ${q.toArray().map((x) => x.toFixed(3))} is ${(least * 1000).toFixed(1)} mm clear of the rest`).toBeLessThanOrEqual(0.002);
    }
    // Ahead of the hand (at the height of a finger on the trigger, 2 and 3.5 cm over its centre) the first surface is 2 to 10 cm away.
    const all = coloured(gunModel(id).geometry);
    const g = v(gunModel(id).sockets.grip);
    for (const up of [0.02, 0.035]) {
      const hit = cast(all, [g[0], g[1] + up, g[2]], [0, 0, 1]);
      expect(hit, `${id} nothing ahead of the hand at ${up} up`).not.toBeNull();
      expect(hit!.d, `${id} the trigger or its guard ${(hit!.d * 100).toFixed(1)} cm ahead at ${up} up`).toBeGreaterThan(0.02);
      expect(hit!.d).toBeLessThan(0.1);
    }
  });

  it.each(GUN_IDS)('%s: the stock socket sits on the butt: the rearmost surface on its line (the launcher\'s: inside its tube)', (id) => {
    const m = gunModel(id);
    const all = coloured(m.geometry);
    const st = v(m.sockets.stock);
    if (id === 'rocket') {
      // The tube's centre: its wall 6 to 9 cm off in every direction across the tube.
      for (const dir of [[0, 1, 0], [0, -1, 0], [1, 0, 0], [-1, 0, 0]] as P3[]) {
        const hit = cast(all, st, dir)!;
        expect(hit.d, `${id} tube wall ${dir}`).toBeGreaterThan(0.06);
        expect(hit.d).toBeLessThan(0.1);
      }
      return;
    }
    // Off the butt's rear face by a hair: nothing behind it on that line, the butt's material just ahead of it.
    expect(cast(all, [st[0], st[1], st[2] - 1e-3], [0, 0, -1]), `${id} something behind the butt`).toBeNull();
    const ahead = cast(all, [st[0], st[1], st[2] - 1e-3], [0, 0, 1])!;
    expect(ahead.d).toBeLessThan(0.06);
  });

  it('rocket: the off hand (WEAPON_POINTS fore) wraps the foregrip round its centre', () => {
    near(v(gunModel('rocket').sockets.fore!), v(WEAPON_POINTS.rocket.fore), 0.01, 'rocket foregrip');
  });

  it.each(GUN_IDS.filter((id) => id !== 'pistol' && id !== 'rocket'))('%s: the off hand (WEAPON_POINTS fore) holds the gun from just under it', (id) => {
    // The gun's underside where the off hand is: the lowest point where its surface crosses the plane through the
    // hand's z, within 3 cm of the centreline. The hand's centre sits 0-4 cm under it (a hand is about 4 cm thick), so
    // the fingers neither float under nor sink into the forend.
    const pts = WEAPON_POINTS[id];
    const p = gunModel(id).geometry.getAttribute('position');
    const z = pts.fore.z;
    let low = Infinity;
    for (let i = 0; i + 2 < p.count; i += 3) {
      for (let e = 0; e < 3; e++) {
        const a = i + e;
        const b = i + ((e + 1) % 3);
        const za = p.getZ(a);
        const zb = p.getZ(b);
        if ((za - z) * (zb - z) > 0 || za === zb) continue;
        const f = (z - za) / (zb - za);
        const x = p.getX(a) + f * (p.getX(b) - p.getX(a));
        if (Math.abs(x) > 0.03) continue;
        low = Math.min(low, p.getY(a) + f * (p.getY(b) - p.getY(a)));
      }
    }
    const gap = low - pts.fore.y;
    expect(gap, `${id} forend underside ${low.toFixed(3)} over the hand at ${pts.fore.y}`).toBeGreaterThanOrEqual(-0.005);
    expect(gap).toBeLessThanOrEqual(0.04);
  });

  /** Each gun's triangles now: 600 at most for any, each within 2% of its own count. */
  const GUN_TRIANGLES: Record<(typeof GUN_IDS)[number], number> = { pistol: 510, smg: 580, shotgun: 568, rifle: 600, rocket: 548, sniper: 594 };

  it.each(GUN_IDS)('%s: within 2%% of its triangles now (at most 600), in at least three tones', (id) => {
    const m = gunModel(id);
    expect(m.triangles).toBeLessThanOrEqual(600);
    expect(m.triangles).toBeLessThanOrEqual(Math.floor(GUN_TRIANGLES[id] * 1.02));
    expect(m.triangles).toBeGreaterThanOrEqual(Math.floor(GUN_TRIANGLES[id] * 0.9));
    const c = m.geometry.getAttribute('color');
    const tones = new Set<string>();
    for (let i = 0; i < c.count; i++) tones.add(`${c.getX(i).toFixed(3)},${c.getY(i).toFixed(3)},${c.getZ(i).toFixed(3)}`);
    expect(tones.size).toBeGreaterThanOrEqual(3);
  });

  /** Real lengths (m) of what each is modelled as, along +y from its butt or base to its tip. */
  const HELD_LENGTH: Record<(typeof HELD_IDS)[number], [number, number]> = { bat: [0.75, 0.9], knife: [0.24, 0.32], grenade: [0.09, 0.15], molotov: [0.25, 0.3] };

  it.each(HELD_IDS)('the held %s is modelled (vertex colours, 60-400 triangles) at its real length, along +y out of the fist', (id) => {
    const g = heldModel(id);
    expect(g.hasAttribute('color')).toBe(true);
    const n = g.getAttribute('position').count / 3;
    expect(n).toBeGreaterThanOrEqual(60);
    expect(n).toBeLessThanOrEqual(400);
    g.computeBoundingBox();
    const [lo, hi] = HELD_LENGTH[id];
    const len = g.boundingBox!.max.y - g.boundingBox!.min.y;
    expect(len, `${id} length ${len}`).toBeGreaterThanOrEqual(lo);
    expect(len).toBeLessThanOrEqual(hi);
    // It stands out of the fist: its butt or base at or behind the hand (by at most 10 cm), three quarters of it beyond,
    // and, a bat or a knife, long and thin.
    expect(g.boundingBox!.min.y).toBeLessThanOrEqual(0.001);
    expect(g.boundingBox!.min.y).toBeGreaterThanOrEqual(-0.1);
    expect(g.boundingBox!.max.y).toBeGreaterThanOrEqual(0.75 * len);
    const wide = Math.max(g.boundingBox!.max.x - g.boundingBox!.min.x, g.boundingBox!.max.z - g.boundingBox!.min.z);
    expect(wide).toBeLessThanOrEqual(len);
    if (id === 'bat' || id === 'knife') expect(wide).toBeLessThan(len / 3);
  });

  it.each(HELD_IDS)('the held %s has a handle round the fist: at the hand\'s height its outline is a closed loop 2 to 9 cm across round the origin, which a fist can close on', (id) => {
    const p = heldModel(id).getAttribute('position');
    for (const y of [0, 0.015]) {
      // Where the surface crosses the plane at height y: the loop the hand's fingers close on.
      const loop: Array<[number, number]> = [];
      for (let i = 0; i + 2 < p.count; i += 3) {
        for (let e = 0; e < 3; e++) {
          const a = i + e;
          const b = i + ((e + 1) % 3);
          const ya = p.getY(a);
          const yb = p.getY(b);
          if ((ya - y) * (yb - y) > 0 || ya === yb) continue;
          const f = (y - ya) / (yb - ya);
          loop.push([p.getX(a) + f * (p.getX(b) - p.getX(a)), p.getZ(a) + f * (p.getZ(b) - p.getZ(a))]);
        }
      }
      expect(loop.length, `${id} has material at y ${y}`).toBeGreaterThan(8);
      const xs = loop.map((q) => q[0]);
      const zs = loop.map((q) => q[1]);
      // The origin (the hand's centre) lies inside the loop, with surface on every side of it...
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        expect(loop.some(([x, z]) => (x * dx + z * dz) > 0.005 && Math.abs(x * dz) + Math.abs(z * dx) < 0.03), `${id} y ${y}: nothing at (${dx}, ${dz}) of the hand`).toBe(true);
      }
      // ... the loop is a fist's size (a bat's handle 3 cm across, a knife's 2.2 by 2.8, a bottle's 7 cm) ...
      const across = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...zs) - Math.min(...zs));
      expect(across, `${id} y ${y} across ${across}`).toBeGreaterThanOrEqual(0.02);
      expect(across).toBeLessThanOrEqual(0.09);
      // ... and its middle is the hand's, within 6 mm.
      expect(Math.hypot((Math.max(...xs) + Math.min(...xs)) / 2, (Math.max(...zs) + Math.min(...zs)) / 2), `${id} y ${y} off the hand's centre`).toBeLessThan(0.006);
    }
  });

  /** A model's longest side (m) as it is built. */
  const ownLength = (id: (typeof GUN_IDS)[number] | (typeof HELD_IDS)[number]): number => {
    const g = ((GUN_IDS as readonly string[]).includes(id) ? gunModel(id as (typeof GUN_IDS)[number]).geometry : heldModel(id as (typeof HELD_IDS)[number])).clone();
    g.computeBoundingBox();
    return Math.max(...g.boundingBox!.getSize(new THREE.Vector3()).toArray());
  };

  // pickupModel grows a model to 0.7 m, by at most 3.5 times, and never shrinks one (markers.ts then draws each weapon at
  // the length of its own kind, so what is pinned here is the model, not what is seen).
  it.each([...GUN_IDS, ...HELD_IDS])('the %s pickup is its own model, centred, grown to 0.7 m by at most 3.5 times and never shrunk', (id) => {
    const g = pickupModel(id)!;
    g.computeBoundingBox();
    const size = g.boundingBox!.getSize(new THREE.Vector3());
    const c = g.boundingBox!.getCenter(new THREE.Vector3());
    const own = ownLength(id);
    expect(Math.max(size.x, size.y, size.z)).toBeCloseTo(Math.max(own, Math.min(0.7, own * 3.5)), 5);
    expect(c.length()).toBeLessThan(1e-6);
    expect(pickupModel('fists')).toBeNull();
  });
});

describe('bikes: where the riders sit, hold and stand, and the lamps', () => {
  const PINS: Record<string, { dims: number[]; seats: Array<{ hip: P3; recline: number; hands: P3[]; feet: P3[] }>; handsOnBars: P3[]; grips: P3[]; pegs: P3[]; seatTop: number[]; head: number[][]; tail: number[]; tris: number }> = {
    sportbike: {
      dims: [0.31, -0.7, 0.72, 0.98, 0.5, 0.3173, 0.7052],
      seats: [
        { hip: [0, 1.06, -0.24], recline: -0.6, hands: [[0.29, 1.1001, 0.3998], [-0.29, 1.1001, 0.3998]], feet: [[0.21, 0.44, -0.16], [-0.21, 0.44, -0.16]] },
        { hip: [0, 1.14, -0.56], recline: -0.25, hands: [[0.17, 1.2, -0.3], [-0.17, 1.2, -0.3]], feet: [[0.21, 0.5, -0.46], [-0.21, 0.5, -0.46]] },
      ],
      handsOnBars: [[0.29, 0.1454, -0.0577], [-0.29, 0.1454, -0.0577]],
      grips: [[0.29, 0.1695, -0.0643], [-0.29, 0.1695, -0.0643]],
      pegs: [[0.21, 0.44, -0.16], [-0.21, 0.44, -0.16]],
      seatTop: [1.05, 1.125],
      // (Revised: in the blunter nose of the full fairing.)
      head: [[-0.066, 0.868, 0.892, 0.085, 0.045, 0.03, -0.7, 1], [0.066, 0.868, 0.892, 0.085, 0.045, 0.03, 0.7, 1]],
      tail: [0, 1.03, -0.88, 0.08, 0.035, 0.02],
      tris: 7784,
    },
    scooter: {
      dims: [0.22, -0.6, 0.62, 0.92, 0.48, 0.1974, 0.7139],
      seats: [
        { hip: [0, 0.86, -0.1], recline: 0.05, hands: [[0.2693, 1.0897, 0.3], [-0.2693, 1.0897, 0.3]], feet: [[0.13, 0.311, 0.18], [-0.13, 0.311, 0.18]] },
        { hip: [0, 0.9, -0.55], recline: 0.1, hands: [[0.18, 1.07, -0.24], [-0.18, 1.07, -0.24]], feet: [[0.3, 0.4, -0.32], [-0.3, 0.4, -0.32]] },
      ],
      handsOnBars: [[0.2693, 0.2017, -0.1433], [-0.2693, 0.2017, -0.1433]],
      grips: [[0.27, 0.2214, -0.1587], [-0.27, 0.2214, -0.1587]],
      pegs: [[0.13, 0.311, 0.18], [-0.13, 0.311, 0.18]],
      seatTop: [0.85, 0.885],
      head: [[0, 0.1053, 0.1108, 0.15, 0.06, 0.03, 0, 1]],
      tail: [0, 0.67, -0.89, 0.13, 0.04, 0.02],
      tris: 5244,
    },
  };

  it.each(Object.keys(PINS))('%s: wheels, steering head, seats, hands, grips, pegs and lamps where they were', (kind) => {
    const m = bikeModel(kind as VehicleKind);
    const p = PINS[kind]!;
    const tol = 1e-4;
    [m.wheelR, m.rearZ, m.frontZ, m.headY, m.headZ, m.rake, m.forkLen].forEach((x, i) => expect(Math.abs(x - p.dims[i]!)).toBeLessThanOrEqual(tol));
    m.seats.forEach((s, i) => {
      const w = p.seats[i]!;
      near(v(s.hip), w.hip, tol, `${kind} seat ${i} hip`);
      expect(s.recline).toBe(w.recline);
      s.hands.forEach((h, j) => near(v(h), w.hands[j]!, tol, `${kind} seat ${i} hand ${j}`));
      s.feet.forEach((f, j) => near(v(f), w.feet[j]!, tol, `${kind} seat ${i} foot ${j}`));
    });
    m.handsOnBars.forEach((h, i) => near(v(h), p.handsOnBars[i]!, tol, `${kind} hand on bar ${i}`));
    m.grips.forEach((h, i) => near(v(h), p.grips[i]!, tol, `${kind} grip ${i}`));
    m.pegs.forEach((h, i) => near(v(h), p.pegs[i]!, tol, `${kind} peg ${i}`));
    expect(m.seatTop).toEqual(p.seatTop);
    expect(m.headLamps.length).toBe(p.head.length);
    m.headLamps.forEach((l, i) => {
      const w = p.head[i]!;
      near(v(l.at), [w[0]!, w[1]!, w[2]!], tol, `${kind} head lamp ${i}`);
      near(v(l.size), [w[3]!, w[4]!, w[5]!], tol, `${kind} head lamp ${i} size`);
    });
    near(v(m.tailLamp.at), [p.tail[0]!, p.tail[1]!, p.tail[2]!], tol, `${kind} tail lamp`);
  });

  /** Each bike's triangles now (the pass took the sport bike from 7,784 to 8,580 and the scooter from 5,244 to 5,372; the silencer's longer sweep added 32; the sport bike's side fairings
   * and the scooter's trim took them to 9,328 and 5,920). */
  const NOW: Record<string, number> = { sportbike: 9328, scooter: 5920 };

  it.each(Object.keys(PINS))('%s: within 2%% of the triangles it has now', (kind) => {
    const m = bikeModel(kind as VehicleKind);
    const total = triangles(m.painted) + triangles(m.frame) + triangles(m.steer) + 2 * triangles(m.tyre) + triangles(m.frontRim) + triangles(m.rearRim);
    console.log(`[r9] ${kind}: ${PINS[kind]!.tris} -> ${total} triangles (painted ${triangles(m.painted)}, frame ${triangles(m.frame)}, steer ${triangles(m.steer)}, tyre ${triangles(m.tyre)} x2, rims ${triangles(m.frontRim)}/${triangles(m.rearRim)}), shadow proxy ${triangles(m.shadow)}`);
    expect(total).toBeLessThanOrEqual(Math.floor(NOW[kind]! * 1.02));
    expect(total).toBeGreaterThanOrEqual(Math.floor(NOW[kind]! * 0.9));
  });
});

/** One part of a model's merged frame as triangles, with its box (to skip far parts quickly). */
interface SolidPart {
  name: string;
  tris: THREE.Triangle[];
  box: THREE.Box3;
}

function solidParts(g: THREE.BufferGeometry): SolidPart[] {
  const p = g.getAttribute('position');
  return partsOf(g).map((r) => {
    const tris: THREE.Triangle[] = [];
    const box = new THREE.Box3();
    for (let t = r.start; t < r.start + r.count; t++) {
      const tri = new THREE.Triangle(new THREE.Vector3().fromBufferAttribute(p, t * 3), new THREE.Vector3().fromBufferAttribute(p, t * 3 + 1), new THREE.Vector3().fromBufferAttribute(p, t * 3 + 2));
      tris.push(tri);
      box.expandByPoint(tri.a).expandByPoint(tri.b).expandByPoint(tri.c);
    }
    return { name: r.name, tris, box };
  });
}

const RAY = new THREE.Vector3(0.577, 0.0123, 0.8165).normalize();
const closest = new THREE.Vector3();
const hit = new THREE.Vector3();

/** Distance from `q` to a closed part's surface, negative inside it (a ray's crossings, odd inside), or +Infinity beyond `reach` of its box. */
function signedDistance(part: SolidPart, q: THREE.Vector3, reach: number): number {
  if (part.box.distanceToPoint(q) > reach) return Infinity;
  let d = Infinity;
  const ray = new THREE.Ray(q, RAY);
  let crossings = 0;
  for (const t of part.tris) {
    t.closestPointToPoint(q, closest);
    d = Math.min(d, closest.distanceTo(q));
    if (ray.intersectTriangle(t.a, t.b, t.c, false, hit)) crossings++;
  }
  return crossings % 2 === 1 ? -d : d;
}

describe('bikes: every rider and pillion keeps shins, soles and pegs clear of the frame and the bodywork', () => {
  /** The trouser leg's half width, 5.3 cm at the ankle to 6.4 cm at the knee (characterGeometry's shin), and the shoe's half width. */
  const shinR = (k: number) => 0.053 + 0.011 * k;
  const SHOE_HALF = 0.04;
  const CLEAR = 0.01;
  const ik = makeTwoBone();

  /** The pegs and the floor a foot stands on: the sole rests on its own, which the shoe may touch. */
  const standsOn = (name: string): boolean => /^(pegL|pegR|pillionPegL|pillionPegR|floorMat|floorBase)$/.test(name);

  /**
   * The least clearance (m, signed: negative inside) over every build (0.88 to 1.18) and height (0.9 to 1.08) of the
   * whole shin (to the knee) and of the sole (heel to toe, across the shoe), for each seat's legs against each part but
   * the one underfoot, as `<seat> <side> <part> shin|sole`.
   */
  const clearances = (kind: 'sportbike' | 'scooter'): Map<string, number> => {
    const m = bikeModel(kind);
    const parts = [...solidParts(m.frame), ...solidParts(m.painted)];
    const least = new Map<string, number>();
    const note = (key: string, d: number) => least.set(key, Math.min(least.get(key) ?? Infinity, d));
    for (const build of [0.88, 1, 1.18]) {
      for (const height of [0.9, 1, 1.08]) {
        m.seats.forEach((seat, si) => {
          for (const sd of [1, -1]) {
            const f = seat.feet[sd > 0 ? 0 : 1];
            const hip = new THREE.Vector3(seat.hip.x + sd * hipSpread(build), seat.hip.y, seat.hip.z);
            const ankle0 = new THREE.Vector3(f.x, f.y + SKELETON.ankleY * height, f.z);
            // The pole crowd.riding gives the knee: forward and out to the leg's side.
            solveTwoBone(hip.x, hip.y, hip.z, ankle0.x, ankle0.y, ankle0.z, SKELETON.thigh * height, SKELETON.shin * height, sd * 0.35, 0, 1, ik);
            const knee = new THREE.Vector3(ik.mx, ik.my, ik.mz);
            const ankle = new THREE.Vector3(ik.ex, ik.ey, ik.ez);
            for (const part of parts) {
              if (standsOn(part.name)) continue;
              const key = `seat ${si} ${sd > 0 ? 'left' : 'right'} ${part.name}`;
              for (let k = 0; k <= 20; k++) note(`${key} shin`, signedDistance(part, ankle.clone().lerp(knee, k / 20), shinR(k / 20) + CLEAR + 0.05) - shinR(k / 20));
              const soleY = ankle.y - SKELETON.ankleY * height;
              for (let k = 0; k <= 8; k++) {
                for (const dx of [-SHOE_HALF, 0, SHOE_HALF]) {
                  const z = ankle.z - SKELETON.heel * height + ((SKELETON.heel + SKELETON.toe) * height * k) / 8;
                  note(`${key} sole`, signedDistance(part, new THREE.Vector3(ankle.x + dx, soleY, z), CLEAR + 0.05));
                }
              }
            }
          }
        });
      }
    }
    return least;
  };

  /**
   * What is measured and left as it is, with the least clearance (m) it keeps: the sport bike driver's shin lies 1.7 mm
   * off the spars where his knees grip them (the smallest rider, hips narrowest), and the scooter driver's toes reach
   * 24 mm into the leg shield (found, not fixed: his feet are published (`seats`) and the shield is the scooter's body,
   * both outside this round's brief).
   */
  const LEFT: Record<string, Record<string, number>> = {
    sportbike: {
      'seat 0 left sparL shin': 0.001,
      'seat 0 right sparR shin': 0.001,
    },
    scooter: {
      'seat 0 left legShield sole': -0.025,
      'seat 0 right legShield sole': -0.025,
    },
  };

  it.each(['sportbike', 'scooter'] as const)('%s: every shin and sole is a centimetre or more clear of every part but the one underfoot, but for the ones left as they are', (kind) => {
    const bad: string[] = [];
    for (const [key, d] of clearances(kind)) {
      const floor = LEFT[kind]![key] ?? CLEAR;
      if (d < floor) bad.push(`${key}: ${(d * 1000).toFixed(1)} mm (needs ${(floor * 1000).toFixed(1)})`);
    }
    expect(bad, bad.join('\n')).toEqual([]);
  });

  it.each(['sportbike', 'scooter'] as const)('%s: the ones left as they are are as measured: nothing is exempt that now clears by a centimetre', (kind) => {
    const all = clearances(kind);
    for (const key of Object.keys(LEFT[kind]!)) expect(all.get(key)!, key).toBeLessThan(CLEAR);
  });

  it.each(['sportbike', 'scooter'] as const)('%s: each peg, beyond its first 3 cm where it is mounted, is a centimetre clear of every other part', (kind) => {
    const m = bikeModel(kind);
    const parts = [...solidParts(m.frame), ...solidParts(m.painted)];
    const bad: string[] = [];
    for (const peg of parts.filter((p) => /^(pegL|pegR|pillionPegL|pillionPegR)$/.test(p.name))) {
      // Its root is the vertex end nearest the bike's centre line; the outer vertices lie further than 3 cm from it.
      const verts = peg.tris.flatMap((t) => [t.a, t.b, t.c]);
      const root = verts.reduce((a, b) => (Math.abs(b.x) < Math.abs(a.x) ? b : a));
      const outer = verts.filter((q) => q.distanceTo(root) > 0.03);
      for (const part of parts) {
        if (part === peg) continue;
        for (const q of outer) {
          const d = signedDistance(part, q, CLEAR);
          if (d < CLEAR) bad.push(`${peg.name} against ${part.name}: ${(d * 1000).toFixed(0)} mm at ${q.toArray().map((x) => x.toFixed(2))}`);
        }
      }
    }
    expect(bad, bad.slice(0, 12).join('\n')).toEqual([]);
  });
});

describe('bikes: the front mudguard clears the fairing and the headers, and the link pipe ends in the silencer', () => {
  it('the sport bike\'s mudguard is 5 mm or more off the fairing and every header at five steering angles (full lock either way)', () => {
    const m = bikeModel('sportbike');
    const guard = solidParts(m.steer).find((p) => p.name === 'mudguard')!;
    const targets = [...solidParts(m.painted).filter((p) => /^(fairing|sideL|sideR)$/.test(p.name)), ...solidParts(m.frame).filter((p) => /^header/.test(p.name))];
    expect(targets.length).toBe(7);
    const H = headFrame(m.headY, m.headZ, m.rake);
    const bad: string[] = [];
    for (const angle of [-0.55, -0.275, 0, 0.275, 0.55]) {
      const to = H.clone().multiply(new THREE.Matrix4().makeRotationY(angle));
      for (const t of guard.tris) {
        for (const [a, b] of [[t.a, t.b], [t.b, t.c], [t.c, t.a]] as const) {
          const q = a.clone().add(b).multiplyScalar(0.5).applyMatrix4(to);
          for (const part of targets) {
            const d = signedDistance(part, q, 0.005);
            if (d < 0.005) bad.push(`${part.name} at steering ${angle}: ${(d * 1000).toFixed(1)} mm`);
          }
        }
      }
    }
    expect([...new Set(bad)], [...new Set(bad)].slice(0, 10).join('\n')).toEqual([]);
  });

  it('the link pipe\'s far end is inside the silencer: its end cap lies wholly within it', () => {
    const m = bikeModel('sportbike');
    const parts = solidParts(m.frame);
    const pipe = parts.find((p) => p.name === 'linkPipe')!;
    const silencer = parts.find((p) => p.name === 'silencer')!;
    const verts = pipe.tris.flatMap((t) => [t.a, t.b, t.c]);
    const rearmost = Math.min(...verts.map((q) => q.z));
    const ends = verts.filter((q) => q.z < rearmost + 0.003);
    expect(ends.length).toBeGreaterThanOrEqual(5);
    for (const q of ends) expect(signedDistance(silencer, q, 1), `pipe vertex ${q.toArray().map((x) => x.toFixed(3))}`).toBeLessThan(0);
  });
});

describe('bikes: the seats, grips, pegs and hands the riders use are measured on the geometry', () => {
  /** Distance from a point to the surface of one part (unsigned). */
  const surfaceDistance = (part: SolidPart, q: THREE.Vector3): number => {
    let d = Infinity;
    for (const t of part.tris) {
      t.closestPointToPoint(q, closest);
      d = Math.min(d, closest.distanceTo(q));
    }
    return d;
  };

  it.each(['sportbike', 'scooter'] as const)('%s: straight down from each seat\'s hips the first surface is the seat\'s, at the published seat top and at most 3 cm under the hips', (kind) => {
    const m = bikeModel(kind);
    const parts = solidParts(m.frame).filter((p) => /^(seat|pillionPad)$/.test(p.name));
    m.seats.forEach((seat, i) => {
      const ray = new THREE.Ray(new THREE.Vector3(seat.hip.x, seat.hip.y + 0.5, seat.hip.z), new THREE.Vector3(0, -1, 0));
      let best: { y: number; name: string } | null = null;
      const at = new THREE.Vector3();
      for (const p of parts) for (const t of p.tris) if (ray.intersectTriangle(t.a, t.b, t.c, false, at) && (!best || at.y > best.y)) best = { y: at.y, name: p.name };
      expect(best, `${kind} seat ${i}: nothing under the hips`).not.toBeNull();
      expect(Math.abs(best!.y - m.seatTop[i]!), `${kind} seat ${i} seat top ${best!.y} (${best!.name}) vs published ${m.seatTop[i]}`).toBeLessThan(0.0015);
      const gap = seat.hip.y - best!.y;
      expect(gap, `${kind} seat ${i} hips ${gap} over the seat`).toBeGreaterThanOrEqual(0);
      expect(gap).toBeLessThanOrEqual(0.03);
    });
  });

  it.each(['sportbike', 'scooter'] as const)('%s: every sole rests on a peg or the floorboard: the nearest part to each foot point is one, within 1.5 cm', (kind) => {
    const m = bikeModel(kind);
    const parts = solidParts(m.frame);
    m.seats.forEach((seat, i) => {
      seat.feet.forEach((f, j) => {
        const q = new THREE.Vector3(f.x, f.y, f.z);
        const ranked = parts.map((p) => ({ name: p.name, d: surfaceDistance(p, q) })).sort((a, b) => a.d - b.d);
        expect(ranked[0]!.name, `${kind} seat ${i} foot ${j} rests on ${ranked[0]!.name}, ${(ranked[0]!.d * 1000).toFixed(1)} mm`).toMatch(/peg|floor/i);
        expect(ranked[0]!.d).toBeLessThanOrEqual(0.015);
      });
    });
    m.pegs.forEach((f, j) => {
      const near = parts.map((p) => ({ name: p.name, d: surfaceDistance(p, f) })).sort((a, b) => a.d - b.d)[0]!;
      expect(near.name, `${kind} published peg ${j}`).toMatch(/peg|floor/i);
      expect(near.d).toBeLessThanOrEqual(0.015);
    });
  });

  it.each(['sportbike', 'scooter'] as const)('%s: each published grip point lies on its grip\'s axis, between its ends, within 2 mm', (kind) => {
    const m = bikeModel(kind);
    for (const [i, side] of [[0, 'L'], [1, 'R']] as const) {
      const grip = solidParts(m.steer).find((p) => p.name === `grip${side}`)!;
      // The rod's two end caps: the vertices within 4 mm (the caps' tilt) of its extreme x; their middles are the axis's ends.
      const verts = grip.tris.flatMap((t) => [t.a, t.b, t.c]);
      const xs = verts.map((q) => q.x);
      const end = (x: number) => {
        const at = verts.filter((q) => Math.abs(q.x - x) < 0.004);
        return at.reduce((a, q) => a.add(q), new THREE.Vector3()).divideScalar(at.length);
      };
      const axis = new THREE.Line3(end(Math.min(...xs)), end(Math.max(...xs)));
      const onAxis = axis.closestPointToPoint(m.grips[i]!, false, new THREE.Vector3());
      expect(onAxis.distanceTo(m.grips[i]!), `${kind} grip ${side} ${(onAxis.distanceTo(m.grips[i]!) * 1000).toFixed(1)} mm off its axis`).toBeLessThan(0.002);
      expect(axis.closestPointToPoint(m.grips[i]!, true, new THREE.Vector3()).distanceTo(onAxis)).toBeLessThan(1e-6);
    }
  });

  it.each(['sportbike', 'scooter'] as const)('%s: the pillion\'s hands are on the driver\'s waist (12 to 26 cm off his spine) and the arms reach them at every build and height', (kind) => {
    const m = bikeModel(kind);
    const [driver, pillion] = m.seats;
    // The driver's spine: up from his hips along his lean.
    const up = (r: number) => new THREE.Vector3(0, Math.cos(r), -Math.sin(r));
    const spine = new THREE.Line3(new THREE.Vector3(driver!.hip.x, driver!.hip.y, driver!.hip.z), new THREE.Vector3(driver!.hip.x, driver!.hip.y, driver!.hip.z).addScaledVector(up(driver!.recline), 0.2));
    const ik = makeTwoBone();
    for (const h of pillion!.hands) {
      const off = spine.closestPointToPoint(new THREE.Vector3(h.x, h.y, h.z), false, new THREE.Vector3()).distanceTo(new THREE.Vector3(h.x, h.y, h.z));
      expect(off, `${kind} pillion hand ${off} off the driver's spine`).toBeGreaterThanOrEqual(0.12);
      expect(off).toBeLessThanOrEqual(0.26);
    }
    for (const build of [0.88, 1, 1.18]) {
      for (const height of [0.9, 1, 1.08]) {
        pillion!.hands.forEach((h, j) => {
          const sd = j === 0 ? 1 : -1;
          const shoulder = new THREE.Vector3(sd * (SKELETON.shoulderX * build + SKELETON.shoulderPad), 0, 0);
          shoulder.add(up(pillion!.recline).multiplyScalar(SKELETON.shoulderY * height)).add(new THREE.Vector3(pillion!.hip.x, pillion!.hip.y, pillion!.hip.z));
          solveTwoBone(shoulder.x, shoulder.y, shoulder.z, h.x, h.y, h.z, SKELETON.upperArm * height, (SKELETON.forearm + SKELETON.hand) * height, 0, -1, 0, ik);
          expect(ik.reached, `${kind} pillion hand ${j} out of reach at build ${build} height ${height} (shoulder ${shoulder.toArray().map((x) => x.toFixed(2))}, hand ${h.x},${h.y},${h.z})`).toBe(true);
        });
      }
    }
  });
});

describe('bikes: the hugger and the mudguards clear the tyre', () => {
  /** Radial distance from a wheel's axle to the nearest point of a part (vertices and edge midpoints) over the tyre's width: the tyre's crown lugs stand at wheelR. */
  const nearestToTyre = (g: THREE.BufferGeometry, part: string, to: THREE.Matrix4, axle: THREE.Vector3, halfWidth: number): number => {
    const p = solidParts(g).find((q) => q.name === part)!;
    let least = Infinity;
    const q = new THREE.Vector3();
    for (const t of p.tris) {
      for (const [a, b] of [[t.a, t.b], [t.b, t.c], [t.c, t.a], [t.a, t.a]] as const) {
        q.copy(a).add(b).multiplyScalar(0.5).applyMatrix4(to);
        if (Math.abs(q.x) <= halfWidth) least = Math.min(least, Math.hypot(q.y - axle.y, q.z - axle.z));
      }
    }
    return least;
  };

  it.each(['sportbike', 'scooter'] as const)('%s: the rear hugger (if it has one) and the front mudguard are 5 mm or more off the tyre\'s crown', (kind) => {
    const m = bikeModel(kind);
    const gaps: Record<string, number> = {};
    const rear = new THREE.Vector3(0, m.wheelR, m.rearZ);
    const front = new THREE.Vector3(0, m.wheelR, m.frontZ);
    if (partsOf(m.frame).some((r) => r.name === 'hugger')) gaps.hugger = nearestToTyre(m.frame, 'hugger', new THREE.Matrix4(), rear, m.rearTyreScale * TREAD.halfWidth) - m.wheelR;
    gaps.mudguard = nearestToTyre(m.steer, 'mudguard', headFrame(m.headY, m.headZ, m.rake), front, m.frontTyreScale * TREAD.halfWidth) - m.wheelR;
    for (const [name, gap] of Object.entries(gaps)) expect(gap, `${kind} ${name} ${(gap * 1000).toFixed(1)} mm off the lugs`).toBeGreaterThanOrEqual(0.005);
  });
});

describe('a thrown molotov: its flame burns on its rag', () => {
  /** The tip of the modelled rag in a geometry's own frame: its topmost vertex (the bottle's mouth is 4.5 cm lower). */
  const ragTip = (g: THREE.BufferGeometry): THREE.Vector3 => {
    const p = g.getAttribute('position');
    let best = 0;
    for (let i = 1; i < p.count; i++) if (p.getY(i) > p.getY(best)) best = i;
    return new THREE.Vector3(p.getX(best), p.getY(best), p.getZ(best));
  };

  it('the flame is within 2 cm of the rag\'s tip, tumbling or lying, at every age', () => {
    const view = new ThrowView();
    const molotovCount = heldModel('molotov').getAttribute('position').count;
    const mesh = view.group.children.find((o) => (o as THREE.InstancedMesh).isInstancedMesh && (o as THREE.InstancedMesh).geometry.getAttribute('position').count === molotovCount) as THREE.InstancedMesh;
    // The rag's tip on the geometry the mesh draws, and below, carried by the matrix the mesh draws it with.
    const tip = ragTip(mesh.geometry);
    const flames: THREE.Vector3[] = [];
    const fx = { groundFire: (x: number, y: number, z: number) => flames.push(new THREE.Vector3(x, y, z)) };
    const matrix = new THREE.Matrix4();
    let farthestFromOld = 0;
    for (const resting of [false, true]) {
      for (let age = 0; age < 2; age += 0.13) {
        flames.length = 0;
        const t = { id: 3, weapon: 'molotov', removed: false, resting, inWater: false, age, pos: { x: 10, y: 2, z: -4 } };
        const state = { combat: { throws: { list: [t] } }, characters: [], roadblocks: { strips: [] } };
        view.sync(state as never, { inventory: { current: 'fists' }, aimZoom: false } as never, { x: 0, y: 0, z: 1 }, fx as never, 0.016, 0, new THREE.Vector3());
        mesh.getMatrixAt(0, matrix);
        const want = tip.clone().applyMatrix4(matrix);
        expect(flames.length).toBe(1);
        expect(flames[0]!.distanceTo(want), `age ${age.toFixed(2)} resting ${resting}`).toBeLessThan(0.02);
        farthestFromOld = Math.max(farthestFromOld, Math.hypot(flames[0]!.x - t.pos.x, flames[0]!.y - (t.pos.y + 0.1), flames[0]!.z - t.pos.z));
      }
    }
    // The old flame (0.1 m straight above the bottle's centre) was up to 0.2 m from the tumbling rag.
    expect(farthestFromOld).toBeGreaterThan(0.1);
  });
});

describe('the thrown-things view uploads only what is drawn', () => {
  const idle = { combat: { throws: { list: [] } }, characters: [], roadblocks: { strips: [] } };
  const me = { inventory: { current: 'fists' }, aimZoom: false } as never;
  const fx = { groundFire: () => undefined } as never;
  const meshes = (view: ThrowView): THREE.InstancedMesh[] => view.group.children.filter((o) => (o as THREE.InstancedMesh).isInstancedMesh && !(o as THREE.InstancedMesh).name.includes('dots')) as THREE.InstancedMesh[];

  it('an idle view flags no buffer for upload, frame after frame', () => {
    const view = new ThrowView();
    for (let f = 0; f < 3; f++) {
      for (const m of view.group.children) if ((m as THREE.InstancedMesh).isInstancedMesh) (m as THREE.InstancedMesh).instanceMatrix.version = 0;
      view.sync(idle as never, me, { x: 0, y: 0, z: 1 }, fx, 0.016, 0, new THREE.Vector3());
      for (const m of view.group.children) if ((m as THREE.InstancedMesh).isInstancedMesh) expect((m as THREE.InstancedMesh).instanceMatrix.version, `${m.name} flagged`).toBe(0);
    }
  });

  it('with one molotov in the air only its matrix is flagged: one range of 16 floats', () => {
    const view = new ThrowView();
    const t = { id: 3, weapon: 'molotov', removed: false, resting: false, inWater: false, age: 0.3, pos: { x: 1, y: 2, z: 3 } };
    view.sync({ ...idle, combat: { throws: { list: [t] } } } as never, me, { x: 0, y: 0, z: 1 }, fx, 0.016, 0, new THREE.Vector3());
    const flagged = meshes(view).filter((m) => m.instanceMatrix.version > 0);
    expect(flagged.length).toBe(1);
    expect(flagged[0]!.instanceMatrix.updateRanges).toEqual([{ start: 0, count: 16 }]);
  });
});

describe('boats: hull, waterline, seats and helm where they were', () => {
  const PINS: Record<string, { hull: Record<string, number>; dims: number[]; waterline: number[]; seats: Array<{ hip: P3; recline: number; hands: P3[]; feet: P3[] }>; helm: P3[]; bow: P3; stern: P3; tris: number }> = {
    speedboat: {
      hull: { length: 6.4, beam: 2.24, draft: 0.45, deadrise: 0.3141592653589793, sheerAft: 0.78, sheerBow: 0.95, chine: 0.84, shoulder: 0.42, entry: 1.8, keelRise: 0.55, transom: 0.9 },
      dims: [6.4, 2.3, 0.78, 0.15, -0.45, 0.585],
      waterline: [64, 8.5985, 12.9693, 0.9743, -3.2, 2.1915],
      seats: [
        { hip: [0.45, 0.6, -0.34], recline: 0.05, hands: [[0.6145, 0.9905, 0.1225], [0.2855, 0.9905, 0.1225]], feet: [[0.57, 0.15, 0.02], [0.33, 0.15, 0.02]] },
        { hip: [-0.45, 0.6, -0.34], recline: 0.15, hands: [[-0.2, 0.86, -0.05], [-0.72, 0.86, -0.12]], feet: [[-0.33, 0.15, 0.02], [-0.57, 0.15, 0.02]] },
        { hip: [0.4, 0.6, -2.6], recline: 0.2, hands: [[0.6, 0.7, -2.45], [0.2, 0.7, -2.45]], feet: [[0.5, 0.15, -2.15], [0.3, 0.15, -2.15]] },
        { hip: [-0.4, 0.6, -2.6], recline: 0.2, hands: [[-0.2, 0.7, -2.45], [-0.6, 0.7, -2.45]], feet: [[-0.3, 0.15, -2.15], [-0.5, 0.15, -2.15]] },
      ],
      helm: [[0.62, 1, 0.1], [0.28, 1, 0.1]],
      bow: [0, 1.057, 2.752],
      stern: [0.62, 1.35, -3.08],
      tris: 5575,
    },
    dinghy: {
      hull: { length: 3.8, beam: 1.2, draft: 0.3, deadrise: 0.2792526803190927, sheerAft: 0.2, sheerBow: 0.32, chine: 0.8, shoulder: 0.45, entry: 1.4, keelRise: 0.5, transom: 0.92 },
      dims: [3.8, 1.7, 0.42, 0.05, -0.3, 0.395],
      waterline: [56, 2.9101, 7.897, 0.5428, -1.9, 1.4353],
      seats: [
        { hip: [0, 0.41, -0.95], recline: 0.05, hands: [[0.2323, 0.5762, -1.2019], [-0.28, 0.405, -0.95]], feet: [[0.15, 0.05, -0.5], [-0.15, 0.05, -0.5]] },
        { hip: [0, 0.41, 0.2], recline: 0.1, hands: [[0.42, 0.47, 0.25], [-0.42, 0.47, 0.25]], feet: [[0.15, 0.05, 0.65], [-0.15, 0.05, 0.65]] },
      ],
      helm: [[0.235, 0.598, -1.19]],
      bow: [0, 0.51, 1.72],
      stern: [-0.3, 0.88, -1.85],
      tris: 5831,
    },
  };

  it.each(Object.keys(PINS))('the %s keeps its hull, its waterline outline (what the wakes, foam and shelter read), seats, helm and lamps', (kind) => {
    const m = boatModel(kind as VehicleKind);
    const p = PINS[kind]!;
    for (const [k, x] of Object.entries(p.hull)) expect(Math.abs((m.hull as unknown as Record<string, number>)[k]! - x), k).toBeLessThan(1e-9);
    [m.length, m.width, m.gunwale, m.floor, m.keel, m.seatTop].forEach((x, i) => expect(x).toBe(p.dims[i]));
    const w = m.waterline;
    let area = 0;
    let per = 0;
    for (let i = 0; i < w.length; i++) {
      const a = w[i]!;
      const b = w[(i + 1) % w.length]!;
      area += a.x * b.y - b.x * a.y;
      per += a.distanceTo(b);
    }
    const sig = [w.length, area / 2, per, Math.max(...w.map((q) => q.x)), Math.min(...w.map((q) => q.y)), Math.max(...w.map((q) => q.y))];
    sig.forEach((x, i) => expect(Math.abs(x - p.waterline[i]!), `waterline ${i}`).toBeLessThanOrEqual(1e-4));
    const tol = 1e-4;
    m.seats.forEach((s, i) => {
      const q = p.seats[i]!;
      near(v(s.hip), q.hip, tol, `${kind} seat ${i} hip`);
      expect(s.recline).toBe(q.recline);
      s.hands.forEach((h, j) => near(v(h), q.hands[j]!, tol, `${kind} seat ${i} hand ${j}`));
      s.feet.forEach((f, j) => near(v(f), q.feet[j]!, tol, `${kind} seat ${i} foot ${j}`));
    });
    m.helm.points.forEach((h, i) => near(v(h), p.helm[i]!, tol, `${kind} helm ${i}`));
    near(v(m.bowLamp.at), p.bow, tol, `${kind} bow lamp`);
    near(v(m.sternLamp.at), p.stern, tol, `${kind} stern lamp`);
  });

  /** Each boat's triangles now (the pass took the speedboat from 5,575 to 5,967 and the moored cruiser from 3,147 to 3,447; the boot stripe's rows through the chine added 100 and 142). */
  const NOW: Record<string, number> = { speedboat: 6067, dinghy: 5831, cruiser: 3589 };

  it.each(Object.keys(PINS))('the %s: within 2%% of the triangles it has now', (kind) => {
    const m = boatModel(kind as VehicleKind);
    const total = triangles(m.painted) + triangles(m.fittings) + (m.glass ? triangles(m.glass) : 0);
    console.log(`[r9] ${kind}: ${PINS[kind]!.tris} -> ${total} triangles (painted ${triangles(m.painted)}, fittings ${triangles(m.fittings)}, glass ${m.glass ? triangles(m.glass) : 0}), shadow proxy ${triangles(m.shadow)}`);
    expect(total).toBeLessThanOrEqual(Math.floor(NOW[kind]! * 1.02));
    expect(total).toBeGreaterThanOrEqual(Math.floor(NOW[kind]! * 0.9));
  });

  it('the moored cruiser: within 2% of the triangles it has now', () => {
    const g = mooredBoatGeometry();
    const total = triangles(g.painted) + triangles(g.fittings);
    console.log(`[r9] moored cruiser: 3147 -> ${total} triangles`);
    expect(total).toBeLessThanOrEqual(Math.floor(NOW.cruiser! * 1.02));
    expect(total).toBeGreaterThanOrEqual(Math.floor(NOW.cruiser! * 0.9));
  });
});

describe('boats: the stripes stand proud of the skin they are laid on', () => {
  const tris = (g: THREE.BufferGeometry, name?: string): THREE.Triangle[] => (name ? solidParts(g).find((p) => p.name === name)!.tris : solidParts(g).flatMap((p) => p.tris));

  /** Rays from each stripe's vertices, edge midpoints and centre back down its normal to the skin: the least height it stands proud (m). */
  const leastProud = (stripe: THREE.Triangle[], skin: THREE.Triangle[]): { least: number; most: number; samples: number } => {
    let least = Infinity;
    let most = -Infinity;
    let samples = 0;
    const n = new THREE.Vector3();
    const at = new THREE.Vector3();
    for (const t of stripe) {
      t.getNormal(n);
      if (n.lengthSq() < 0.5) continue;
      const pts = [t.a, t.b, t.c, t.a.clone().add(t.b).multiplyScalar(0.5), t.b.clone().add(t.c).multiplyScalar(0.5), t.c.clone().add(t.a).multiplyScalar(0.5), t.getMidpoint(new THREE.Vector3())];
      for (const q of pts) {
        const ray = new THREE.Ray(q.clone().addScaledVector(n, 0.1), n.clone().negate());
        let best = Infinity;
        for (const u of skin) if (ray.intersectTriangle(u.a, u.b, u.c, false, at)) best = Math.min(best, at.distanceTo(ray.origin));
        expect(Number.isFinite(best), 'a stripe sample with no skin under it').toBe(true);
        least = Math.min(least, best - 0.1);
        most = Math.max(most, best - 0.1);
        samples++;
      }
    }
    return { least, most, samples };
  };

  it('the speedboat: the sheer and boot stripes stand at least 0.5 mm off the skin at every sample, over the chine as well', () => {
    const m = boatModel('speedboat');
    const skin = [...tris(m.painted), ...tris(m.fittings, 'bottom')];
    for (const name of ['sheerStripe', 'bootStripe']) {
      const r = leastProud(tris(m.fittings, name), skin);
      expect(r.samples, name).toBeGreaterThan(500);
      expect(r.least, `${name} least height off the skin, ${(r.least * 1000).toFixed(1)} mm`).toBeGreaterThanOrEqual(0.0005);
      expect(r.most, `${name} most height off the skin, ${(r.most * 1000).toFixed(1)} mm`).toBeLessThanOrEqual(0.015);
    }
  });

  it('the moored cruiser: the same', () => {
    const c = mooredBoatGeometry();
    const skin = [...tris(c.painted), ...tris(c.fittings, 'bottom')];
    for (const name of ['sheerStripe', 'bootStripe']) {
      const r = leastProud(tris(c.fittings, name), skin);
      expect(r.samples, name).toBeGreaterThan(500);
      expect(r.least, `${name} least height off the skin, ${(r.least * 1000).toFixed(1)} mm`).toBeGreaterThanOrEqual(0.0005);
      expect(r.most, `${name} most height off the skin, ${(r.most * 1000).toFixed(1)} mm`).toBeLessThanOrEqual(0.015);
    }
  });

  /** Vertices lying within 2 mm of the inside of a triangle's edge they are not on: where two runs of quads meet with a gap. */
  const crackVertices = (g: THREE.BufferGeometry, name: string): string[] => {
    const all = tris(g, name);
    const key = (q: THREE.Vector3) => `${q.x.toFixed(5)},${q.y.toFixed(5)},${q.z.toFixed(5)}`;
    const verts = new Map<string, THREE.Vector3>();
    for (const t of all) for (const q of [t.a, t.b, t.c]) verts.set(key(q), q);
    const found: string[] = [];
    const line = new THREE.Line3();
    const at = new THREE.Vector3();
    for (const t of all) {
      for (const [a, b] of [[t.a, t.b], [t.b, t.c], [t.c, t.a]] as const) {
        line.set(a, b);
        for (const q of verts.values()) {
          if (q.distanceTo(a) < 1e-5 || q.distanceTo(b) < 1e-5) continue;
          const f = line.closestPointToPointParameter(q, true);
          if (f <= 0.02 || f >= 0.98) continue;
          if (line.at(f, at).distanceTo(q) < 0.002) found.push(`${name}: ${key(q)} on an edge, ${(at.distanceTo(q) * 1000).toFixed(2)} mm off`);
        }
      }
    }
    return found;
  };

  it('the stripes have no cracks: no vertex lies within 2 mm of the inside of another triangle\'s edge', () => {
    const m = boatModel('speedboat');
    const c = mooredBoatGeometry();
    for (const [g, name] of [[m.fittings, 'bootStripe'], [c.fittings, 'bootStripe'], [m.fittings, 'sheerStripe'], [c.fittings, 'sheerStripe']] as const) {
      expect(crackVertices(g, name), name).toEqual([]);
    }
  });
});

/** Every vertex normal of unit length and finite: a normal of no length shades as NaN, which the bloom spreads over the frame. */
function badNormals(g: THREE.BufferGeometry): number {
  const n = g.getAttribute('normal');
  let bad = 0;
  for (let i = 0; i < n.count; i++) {
    const l = Math.hypot(n.getX(i), n.getY(i), n.getZ(i));
    if (!Number.isFinite(l) || Math.abs(l - 1) > 1e-3) bad++;
  }
  return bad;
}

describe('every new mesh has sound normals', () => {
  it.each([...GUN_IDS, ...HELD_IDS])('the %s, held and as a pickup', (id) => {
    const held = (GUN_IDS as readonly string[]).includes(id) ? gunModel(id as (typeof GUN_IDS)[number]).geometry : heldModel(id as (typeof HELD_IDS)[number]);
    expect(badNormals(held)).toBe(0);
    expect(badNormals(pickupModel(id)!)).toBe(0);
  });

  it.each(['sportbike', 'scooter'] as const)('the %s', (kind) => {
    const m = bikeModel(kind);
    for (const [name, g] of Object.entries({ painted: m.painted, frame: m.frame, steer: m.steer, tyre: m.tyre, frontRim: m.frontRim, rearRim: m.rearRim, shadow: m.shadow })) expect(badNormals(g), name).toBe(0);
  });

  it.each(['speedboat', 'dinghy'] as const)('the %s and the moored cruiser', (kind) => {
    const m = boatModel(kind);
    for (const [name, g] of Object.entries({ painted: m.painted, fittings: m.fittings, glass: m.glass, shadow: m.shadow })) if (g) expect(badNormals(g), name).toBe(0);
    const c = mooredBoatGeometry();
    expect(badNormals(c.painted)).toBe(0);
    expect(badNormals(c.fittings)).toBe(0);
  });
});
