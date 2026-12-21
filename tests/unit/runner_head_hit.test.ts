// A running man's head is hit where it is drawn. The run's forward lean carries the drawn head of a sprinter (7.4 m/s)
// 0.2 m ahead of his axis and up to 1.62 m high, out of the standing head cylinder (0.16 m round his axis) and over the
// body cylinder (up to 0.86 of his height): a level round through his face from the side hit nothing. The head
// cylinder leans out with him beyond a walk; standing and walking, it is where it always was.

import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { CrowdView } from '../../src/render/crowd';
import type { Character } from '../../src/sim/entities';
import type { Sim } from '../../src/sim/sim';
import { makeSim } from './helpers';

// The canvas and document CrowdView's textures are drawn on, as camera_wall.test.ts fakes them.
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

/** An open stretch of road, nothing breakable or a tree in the way of the rays. */
function openSpot(sim: Sim): { x: number; z: number } {
  for (const pr of sim.world.grid.colliders) if (pr.breakable || pr.tag === 'tree') pr.broken = true;
  for (const lane of sim.roads.lanes) {
    if (lane.length < 60) continue;
    const x = lane.sx + lane.dx * lane.length * 0.5;
    const z = lane.sz + lane.dz * lane.length * 0.5;
    let open = true;
    for (let a = -7; a <= 7 && open; a++) for (let b = -7; b <= 7 && open; b++) open = sim.world.isFree(x + a, z + b, 0.5);
    if (open) return { x, z };
  }
  throw new Error('no open spot');
}

/** A civilian at (x, z) heading +z at `speed` on the ground, at fraction `u` of his gait cycle. */
function runner(sim: Sim, x: number, z: number, speed: number, u: number): Character {
  const c = sim.spawnCharacter('civilian', x, z);
  c.appearance = { ...c.appearance, height: 1, build: 1 };
  c.height = 1.8;
  c.heading = 0;
  c.vel.x = 0;
  c.vel.z = speed;
  c.speed = speed;
  c.onGround = true;
  c.animPhase = u * Math.PI * 2;
  return c;
}

/** The centre of `c`'s drawn head (as camera_wall.test.ts takes it), drawn alone. */
function drawnHead(crowd: CrowdView, c: Character): THREE.Vector3 {
  crowd.sync([c], c.pos.x, c.pos.z - 6, 1 / 60);
  const m = new THREE.Matrix4();
  (crowd as unknown as { parts: Record<string, { mesh: THREE.InstancedMesh }> }).parts.head!.mesh.getMatrixAt(0, m);
  return new THREE.Vector3(0, 0.15, 0).applyMatrix4(m);
}

describe('a round through the drawn head', () => {
  it('hits a runner at 5.4, 6.4 and 7.4 m/s from the side and from ahead, through every moment of his stride', () => {
    const sim = makeSim({ startHour: 12 });
    const at = openSpot(sim);
    const rows: string[] = [];
    for (const speed of [5.4, 6.4, 7.4]) {
      for (let k = 0; k < 8; k++) {
        const c = runner(sim, at.x, at.z, speed, k / 8);
        const head = drawnHead(new CrowdView(), c);
        const side = sim.combat.castRay(head.x + 5, head.y, head.z, -1, 0, 0, 10, null);
        const ahead = sim.combat.castRay(head.x, head.y, head.z + 5, 0, 0, -1, 10, null);
        rows.push(`${speed} m/s u=${(k / 8).toFixed(3)}: head ${(head.z - c.pos.z).toFixed(3)} m ahead, ${(head.y - c.pos.y).toFixed(3)} m up; side ${side.character === c ? side.zone : 'miss'}, ahead ${ahead.character === c ? ahead.zone : 'miss'}`);
        expect(side.character, rows.at(-1)).toBe(c);
        expect(ahead.character, rows.at(-1)).toBe(c);
        sim.removeCharacter(c);
      }
    }
    console.log(`[runner head]\n${rows.join('\n')}`);
  });

  it('leaves the head cylinder where it was for someone standing or walking', () => {
    const sim = makeSim({ startHour: 12 });
    const at = openSpot(sim);
    for (const speed of [0, 1.45]) {
      for (let k = 0; k < 4; k++) {
        const c = runner(sim, at.x, at.z, speed, k / 4);
        // Level rays across the head band, 0.155 m and 0.165 m to either side of his axis (the cylinder is 0.16 m round).
        const y = c.pos.y + 0.93 * c.height;
        for (const off of [-0.155, 0.155]) {
          const r = sim.combat.castRay(c.pos.x + 5, y, c.pos.z + off, -1, 0, 0, 10, null);
          expect(r.character === c && r.zone, `${speed} m/s, ${off} m`).toBe('head');
          const f = sim.combat.castRay(c.pos.x + off, y, c.pos.z + 5, 0, 0, -1, 10, null);
          expect(f.character === c && f.zone, `${speed} m/s, ${off} m from ahead`).toBe('head');
        }
        for (const off of [-0.165, 0.165]) {
          expect(sim.combat.castRay(c.pos.x + 5, y, c.pos.z + off, -1, 0, 0, 10, null).character, `${speed} m/s, ${off} m`).toBeNull();
          expect(sim.combat.castRay(c.pos.x + off, y, c.pos.z + 5, 0, 0, -1, 10, null).character, `${speed} m/s, ${off} m from ahead`).toBeNull();
        }
        sim.removeCharacter(c);
      }
    }
  });
});
