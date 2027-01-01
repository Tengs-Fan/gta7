// What the trees' models are put together from: cards off the sprays' sheets, bent along the branch they are, and barked tubes.
import * as THREE from 'three';

export type P3 = readonly [number, number, number];

/** What a vertex belongs to (aPart): bark or leaves of the near model, the flat picture, bark or leaves of the middle one. */
export const PART = { bark: 0, leaf: 1, picture: 2, midBark: 3, midLeaf: 4 } as const;

/** A rectangle of a sheet, v up: [u0, v0, u1, v1]. */
export type Tile = readonly [number, number, number, number];
/** The tile of a sheet of `W` by `H` px whose top left corner is (x, y) from the sheet's own. */
export const tileOf = (W: number, H: number, x: number, y: number, w: number, h: number): Tile => [x / W, 1 - (y + h) / H, (x + w) / W, 1 - y / H];

const v = (p: P3) => new THREE.Vector3(p[0], p[1], p[2]);

export class TreeBuilder {
  private readonly pos: number[] = [];
  private readonly nrm: number[] = [];
  private readonly uv: number[] = [];
  private readonly col: number[] = [];
  private readonly part: number[] = [];
  private readonly idx: number[] = [];

  constructor(private readonly mid: boolean) {}

  /** Vertices so far. */
  get count(): number {
    return this.part.length;
  }

  /** The ball round the vertices from `from` on. */
  ball(from: number): { readonly at: P3; readonly r: number } {
    const box = new THREE.Box3();
    const p = new THREE.Vector3();
    for (let i = from; i < this.count; i++) box.expandByPoint(p.fromArray(this.pos, 3 * i));
    const c = box.getCenter(new THREE.Vector3());
    let r = 0;
    for (let i = from; i < this.count; i++) r = Math.max(r, p.fromArray(this.pos, 3 * i).distanceTo(c));
    return { at: [c.x, c.y, c.z], r };
  }

  vertex(p: THREE.Vector3, n: THREE.Vector3, u: number, w: number, c: readonly number[], leaf: boolean): number {
    this.pos.push(p.x, p.y, p.z);
    const l = n.length() || 1;
    this.nrm.push(n.x / l, n.y / l, n.z / l);
    this.uv.push(u, w);
    this.col.push(c[0]!, c[1]!, c[2]!);
    this.part.push(leaf ? (this.mid ? PART.midLeaf : PART.leaf) : this.mid ? PART.midBark : PART.bark);
    return this.part.length - 1;
  }

  /**
   * A strip of a tile along `path`, its points at the shares `at` of the tile's length (along u); at each point the card runs across from `a`
   * to `b` (offsets from the point). `light` gives a corner its normal and its colour.
   */
  strip(path: readonly THREE.Vector3[], at: readonly number[], across: readonly (readonly [THREE.Vector3, THREE.Vector3])[], [u0, v0, u1, v1]: Tile, va: number, vb: number, upright: boolean, light: (p: THREE.Vector3) => { n: THREE.Vector3; c: readonly number[] }): void {
    let last: [number, number] | null = null;
    path.forEach((p, i) => {
      const pair = across[i]!.map((o, k) => {
        const q = p.clone().add(o);
        const { n, c } = light(q);
        const s = k ? vb : va;
        // Across the tile for a bough lying along u, up it for a spray standing on its foot.
        return upright ? this.vertex(q, n, u0 + (u1 - u0) * s, v0 + (v1 - v0) * at[i]!, c, true) : this.vertex(q, n, u0 + (u1 - u0) * at[i]!, v0 + (v1 - v0) * s, c, true);
      }) as [number, number];
      if (last) this.idx.push(last[0], pair[0], last[1], last[1], pair[0], pair[1]);
      last = pair;
    });
  }

  /**
   * A barked tube through `path`, its radius `r(share along, angle)`, `sides` round. The bark is laid round it there and back, so it has no
   * seam, over `bark` (u from, u to) of the sheet, one height of the sheet to `metres` of trunk.
   */
  tube(path: readonly P3[], stations: readonly number[], sides: number, r: (t: number, a: number) => number, bark: readonly [number, number], metres: number, shade: (t: number, p: THREE.Vector3) => number): void {
    const curve = path.length > 2 ? new THREE.CatmullRomCurve3(path.map(v), false, 'centripetal') : new THREE.LineCurve3(v(path[0]!), v(path[1]!));
    const long = curve.getLength();
    const d0 = curve.getTangentAt(0);
    const side = new THREE.Vector3().crossVectors(d0, Math.abs(d0.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0)).normalize();
    let ring: number[] | null = null;
    for (const t of stations) {
      const p = curve.getPointAt(t);
      const d = curve.getTangentAt(t).normalize();
      side.addScaledVector(d, -side.dot(d)).normalize();
      const bin = new THREE.Vector3().crossVectors(d, side);
      const k = shade(t, p);
      const next: number[] = [];
      for (let j = 0; j <= sides; j++) {
        const a = (j / sides) * Math.PI * 2;
        const n = side.clone().multiplyScalar(Math.cos(a)).addScaledVector(bin, Math.sin(a));
        const f = j / sides;
        const q = p.clone().addScaledVector(n, r(t, a));
        next.push(this.vertex(q, n, bark[0] + (bark[1] - bark[0]) * (f < 0.5 ? f * 2 : 2 - f * 2), (t * long + path[0]![1]) / metres, [k, k, k], false));
      }
      if (ring) for (let j = 0; j < sides; j++) this.idx.push(ring[j]!, ring[j + 1]!, next[j]!, ring[j + 1]!, next[j + 1]!, next[j]!);
      ring = next;
    }
  }

  build(name: string): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nrm, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('aPart', new THREE.Float32BufferAttribute(this.part, 1));
    g.setIndex(this.idx);
    g.name = name;
    g.computeBoundingBox();
    g.computeBoundingSphere();
    return g;
  }
}

/** The crown of an individual as its flat pictures hold it: how far out it reaches from its axis, and from and to what height. */
export interface Extent { readonly r: number; readonly y0: number; readonly y1: number }

export function extentOf(g: THREE.BufferGeometry): Extent {
  const p = g.getAttribute('position');
  let r = 0, y0 = Infinity, y1 = -Infinity;
  for (let i = 0; i < p.count; i++) {
    r = Math.max(r, Math.hypot(p.getX(i), p.getZ(i)));
    y0 = Math.min(y0, p.getY(i));
    y1 = Math.max(y1, p.getY(i));
  }
  return { r, y0, y1 };
}
