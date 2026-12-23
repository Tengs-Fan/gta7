// Turns a model file of named finishes (the boats' and the helicopter's, built by scripts/assets) into geometries that
// draw with the shared palette material (shapeKit.ts): a file holds the left half of each group (`<group>.half`, mirrored
// here) and what stands across the middle (`<group>.whole`), a primitive a finish. Where the file says how open to the
// sky each point is, the palette (or the paint's vertex colour) darkens the closed-in ones.

import * as THREE from 'three';
import { finishU, SHADE_FLOOR, type FinishName } from './shapeKit';

const FINISH: Readonly<Record<string, FinishName>> = { white: 'gelcoat', gap: 'black', mesh: 'black', satin: 'steel', glass: 'window' };

export interface GatherOptions {
  /** Finishes of this file that are named otherwise in the palette. */
  finishes?: Readonly<Record<string, FinishName>>;
  /** What the first texture coordinate says: how open the point is (the default), or a texture's place, kept as it is. */
  uv?: 'open' | 'texture' | 'none';
  /** Whether it is paint: the openness as a vertex colour rather than a palette coordinate. */
  paint?: boolean;
}

/** One group's triangles of the finishes `take` picks, both halves, or null when it has none. */
export function gather(scene: THREE.Object3D, group: string, take: (finish: string) => boolean, o: GatherOptions = {}): THREE.BufferGeometry | null {
  const [pos, nor, uvs, color, index]: [number[], number[], number[], number[], number[]] = [[], [], [], [], []];
  const v = new THREE.Vector3();
  const m = new THREE.Matrix4();
  const turn = new THREE.Matrix3();
  const flip = new THREE.Matrix4().makeScale(-1, 1, 1);
  const mode = o.uv ?? 'open';
  scene.traverse((node) => {
    if (!(node instanceof THREE.Mesh)) return;
    const host = node.name.startsWith(group) ? node.name : (node.parent?.name ?? '');
    const name = (node.material as THREE.Material).name;
    if (!host.startsWith(group) || !take(name)) return;
    const g = node.geometry as THREE.BufferGeometry;
    const [p, n, t, idx] = [g.getAttribute('position'), g.getAttribute('normal'), g.getAttribute('uv') as THREE.BufferAttribute | undefined, g.getIndex()!];
    const u = o.paint ? 0 : finishU(o.finishes?.[name] ?? FINISH[name] ?? (name as FinishName));
    for (const side of host.includes('half') ? [1, -1] : [1]) {
      m.copy(node.matrixWorld);
      if (side < 0) m.premultiply(flip);
      turn.getNormalMatrix(m);
      const base = pos.length / 3;
      for (let i = 0; i < p.count; i++) {
        v.fromBufferAttribute(p, i).applyMatrix4(m);
        pos.push(v.x, v.y, v.z);
        v.fromBufferAttribute(n, i).applyMatrix3(turn).normalize();
        nor.push(v.x, v.y, v.z);
        const open = mode === 'open' && t ? t.getX(i) : 1;
        if (mode === 'texture' && t) uvs.push(t.getX(i), t.getY(i));
        else uvs.push(u, open);
        if (o.paint) {
          const k = SHADE_FLOOR + (1 - SHADE_FLOOR) * open;
          color.push(k, k, k);
        }
      }
      for (let i = 0; i < idx.count; i += 3) index.push(base + idx.getX(i), base + idx.getX(i + (side > 0 ? 1 : 2)), base + idx.getX(i + (side > 0 ? 2 : 1)));
    }
  });
  if (index.length === 0) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  if (o.paint) g.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
  g.setIndex(index);
  g.computeBoundingBox();
  g.computeBoundingSphere();
  return g;
}
