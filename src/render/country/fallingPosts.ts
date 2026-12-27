// Keep the posts in their road's existing batches. Only a moving post writes
// to the buffers, and only its own ranges, including the printed sign film.
import * as THREE from 'three';
import type { Vehicle } from '../../sim/entities';
import type { StaticWorld } from '../../world/staticWorld';

export type PostRange = [prop: number, firstVertex: number, endVertex: number];
type Piece = { position: THREE.BufferAttribute; normal: THREE.BufferAttribute; start: number; end: number };
type Original = Piece & { points: Float32Array; normals: Float32Array };

function dirty(piece: Piece): void {
  for (const a of [piece.position, piece.normal]) {
    a.addUpdateRange(piece.start, piece.end - piece.start);
    a.needsUpdate = true;
  }
}

export class FallingPosts {
  private readonly pieces = new Map<number, Piece[]>();
  private readonly down = new Map<number, Original[]>();

  bind(geo: THREE.BufferGeometry, ranges: PostRange[], reach: number): void {
    if (!ranges.length) return;
    // StaticVisibility caches bounds on insertion. Include a fall over either side.
    if (!geo.boundingSphere) geo.computeBoundingSphere();
    if (!geo.boundingBox) geo.computeBoundingBox();
    geo.boundingSphere!.radius += reach;
    geo.boundingBox!.expandByScalar(reach);
    const position = geo.getAttribute('position') as THREE.BufferAttribute;
    const normal = geo.getAttribute('normal') as THREE.BufferAttribute;
    for (const [id, first, end] of ranges) {
      const parts = this.pieces.get(id) ?? [];
      parts.push({ position, normal, start: first * 3, end: end * 3 });
      this.pieces.set(id, parts);
    }
  }

  restore(index: number): void {
    const parts = this.down.get(index);
    if (!parts) return;
    for (const p of parts) {
      p.position.array.set(p.points, p.start);
      p.normal.array.set(p.normals, p.start);
      dirty(p);
    }
    this.down.delete(index);
  }

  restoreAll(): void {
    for (const index of this.down.keys()) this.restore(index);
  }

  fall(world: StaticWorld, index: number, dirX: number, dirZ: number, start: number, vehicles?: readonly Vehicle[]): ((time: number) => boolean) | undefined {
    const pieces = this.pieces.get(index);
    if (!pieces || this.down.has(index)) return;
    const parts = pieces.map(p => ({
      ...p, points: (p.position.array as Float32Array).slice(p.start, p.end),
      normals: (p.normal.array as Float32Array).slice(p.start, p.end),
    }));
    this.down.set(index, parts);

    const p = world.layout.props[index]!;
    const length = Math.hypot(dirX, dirZ);
    const dx = length ? dirX / length : -Math.sin(p.rot);
    const dz = length ? dirZ / length : -Math.cos(p.rot);
    // The event carries direction only. Under the vehicle's path the bumper
    // folds the post ahead of the wheels. A glancing hit leaves it free to tumble.
    const over = vehicles?.find(v => {
      const x = p.x - v.pos.x, z = p.z - v.pos.z;
      return !v.removed && Math.abs(p.y - v.pos.y) < 1.5 && Math.abs(x * dx + z * dz) < v.halfL + 0.35 &&
        Math.abs(x * dz - z * dx) < v.halfW + 0.07 && v.vel.x * dx + v.vel.z * dz > 1;
    });
    const axis = new THREE.Vector3(dz, 0, -dx);
    // Follow the terrain along the pole and across the panel. A side swipe
    // twists the panel onto its nearer face, instead of balancing on its edge.
    const ground = (s: number, side = 0) => world.groundHeight(p.x + dx * s + dz * side, p.z + dz * s - dx * side);
    const slide = p.w ? Math.max(0, 0.65 - Math.abs(ground(p.h + 0.65) - p.y)) : 0.82;
    const foot = p.w ? 0.2 : 0; // the buried length of the steel support
    const rise = ground(slide + p.h) - ground(slide - foot);
    const angle = Math.PI / 2 - Math.atan2(rise, p.h + foot);
    const twist = p.w ? Math.atan(Math.tan(Math.atan2(dx, dz) - p.rot)) : 0;
    const mid = slide + p.h - p.w / 2;
    const roll = p.w ? Math.atan2(ground(mid, p.w / 2) - ground(mid, -p.w / 2), p.w) : 0;
    const along = new THREE.Vector3(dx * (p.h + foot), rise, dz * (p.h + foot)).normalize();
    const origin = new THREE.Matrix4().makeTranslation(-p.x, -p.y, -p.z);
    const pose = new THREE.Matrix4(), rotation = new THREE.Matrix4(), normals = new THREE.Matrix3();
    const point = new THREE.Vector3();
    function turn(t: number, bounce: number): void {
      pose.makeRotationAxis(along, roll * t)
        .multiply(rotation.makeRotationAxis(axis, angle * t - bounce))
        .multiply(rotation.makeRotationY(twist * t)).multiply(origin);
      normals.setFromMatrix4(pose);
    }
    // Test the actual corners once on contact. Pole, back, face and tabs
    // land as one rigid unit even if the verge is banked.
    turn(1, 0);
    let restY = -Infinity;
    for (const { points } of parts) for (let i = 0; i < points.length; i += 3) {
      point.fromArray(points, i).applyMatrix4(pose);
      restY = Math.max(restY, world.groundHeight(p.x + dx * slide + point.x, p.z + dz * slide + point.z) - point.y);
    }

    const free = 0.28 + 0.105 * p.h;
    const duration = over ? Math.min(free, (0.65 + 0.4 * p.h) / over.speed) : free;
    const animate = (time: number) => {
      const u = Math.max(0, (time - start) / duration);
      const t = Math.min(1, u);
      const bounce = !over && u > 1 && u < 1.32 ? Math.sin((u - 1) * Math.PI / 0.32) : 0;
      const travel = t * (2 - t);
      turn(over ? travel : t * (0.72 + 0.28 * t), 0.085 * bounce);
      const y = p.y + (restY - p.y) * travel + (over ? 0 : 0.14 * Math.sin(t * Math.PI) + 0.025 * bounce);
      for (const part of parts) {
        for (let i = 0; i < part.points.length; i += 3) {
          point.fromArray(part.points, i).applyMatrix4(pose);
          part.position.setXYZ((part.start + i) / 3, p.x + dx * slide * travel + point.x, y + point.y, p.z + dz * slide * travel + point.z);
          point.fromArray(part.normals, i).applyMatrix3(normals).toArray(part.normal.array, part.start + i);
        }
        dirty(part);
      }
      return u >= (over ? 1 : 1.32);
    };
    if (length) return animate;
    // Snapshots carry only the ID, so show the resting pose without replaying an impact.
    animate(start + 2);
    return undefined;
  }
}
