// The city as falling bodies meet it: walls, street furniture, and low things to lie over.
import type * as THREE from 'three';
import { makeContact } from '../../core/collision';
import { circleVsBox } from '../../world/colliders';
import type { StaticWorld } from '../../world/staticWorld';
import type { Solid } from './ragdoll';

/** Moves a point out of `world`'s colliders (Solid.push): sideways out of what stands beside it, up onto what is under it. */
export function pushOut(world: StaticWorld): Solid['push'] {
  const hit = makeContact();
  return (p: THREE.Vector3, r: number) => {
    world.grid.query(p.x - r, p.z - r, p.x + r, p.z + r, (c) => {
      if (p.y > c.y1 + r || p.y < c.y0 - r) return;
      if (c.circle) {
        const dx = p.x - c.cx;
        const dz = p.z - c.cz;
        const d = Math.hypot(dx, dz);
        const deep = c.r + r - d;
        if (deep <= 0) return;
        const k = d > 1e-6 ? deep / d : 0;
        p.x += dx * k;
        p.z += dz * k;
        return;
      }
      if (!circleVsBox(p.x, p.z, r, c, hit)) return;
      const up = c.y1 + r - p.y;
      if (up < hit.depth) p.y += up;
      else {
        p.x += hit.nx * hit.depth;
        p.z += hit.nz * hit.depth;
      }
    });
  };
}
