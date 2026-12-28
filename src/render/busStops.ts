// The bus stops' signs (world/busStops.ts): a flag over the pavement on the lamp post and a timetable in its case under
// it. All of them are one mesh; one whose lamp post goes down goes with it.
import * as THREE from 'three';
import type { BusStop } from '../world/busStops';

/** Half width of the post they are strapped to, and the plates: how far off the post, how wide, from and to what height (m). */
const POST = 0.075;
const FLAG = { off: 0.03, w: 0.46, y0: 2.3, y1: 2.98 };
const CASE = { w: 0.32, y0: 1.12, y1: 1.62 };
const LINES = 5;

/** One sheet: a flag for each line along the top, the timetable below. */
function sheet(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 640;
  c.height = 384;
  const g = c.getContext('2d')!;
  const rows = (x: number, y: number, w: number, n: number, gap: number, seed: number) => {
    for (let r = 0; r < n; r++) for (let k = 0; k < w; k += 9) if ((r * 7 + k * 3 + seed) % 11 < 8) g.fillRect(x + k, y + r * gap, 6, 2.4);
  };
  for (let i = 0; i < LINES; i++) {
    const x = i * 128;
    g.fillStyle = '#f2f1ea';
    g.fillRect(x, 0, 128, 192);
    g.fillStyle = '#17457f';
    g.fillRect(x + 4, 4, 120, 108);
    // A bus from the front.
    g.fillStyle = '#f2f1ea';
    g.beginPath();
    g.roundRect(x + 36, 18, 56, 66, 9);
    g.fill();
    g.fillRect(x + 42, 82, 11, 11);
    g.fillRect(x + 75, 82, 11, 11);
    g.fillRect(x + 29, 34, 5, 18);
    g.fillRect(x + 94, 34, 5, 18);
    g.fillStyle = '#17457f';
    g.fillRect(x + 42, 32, 44, 25);
    g.beginPath();
    g.arc(x + 46, 70, 4.5, 0, 7);
    g.arc(x + 82, 70, 4.5, 0, 7);
    g.fill();
    g.fillStyle = '#17457f';
    g.font = 'bold 46px sans-serif';
    g.textAlign = 'center';
    g.fillText(['12', '27', '4', '31', '8'][i]!, x + 64, 160);
    g.fillStyle = '#5b5f66';
    rows(x + 14, 174, 100, 2, 6, i);
  }
  g.fillStyle = '#26292d';
  g.fillRect(0, 192, 128, 192);
  g.fillStyle = '#eceae2';
  g.fillRect(7, 200, 114, 176);
  g.fillStyle = '#17457f';
  g.fillRect(7, 200, 114, 22);
  g.fillStyle = '#4a4d52';
  rows(14, 230, 100, 20, 7, 3);
  // Plain metal, for backs and straps.
  g.fillStyle = '#6d7175';
  g.fillRect(128, 192, 512, 192);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

type Region = readonly [number, number, number, number];
export interface StopPrint {
  atlas: THREE.CanvasTexture;
  plates: Array<{ flag: Region; map: Region; transfer: { front: Region; back: Region } | null }>;
}

export class BusStopSigns {
  readonly mesh: THREE.Mesh;
  /** By lamp post: its vertices, and their places while they are gone. */
  private readonly of = new Map<number, { from: number; to: number; gone: Float32Array | null }>();

  constructor(stops: readonly BusStop[], print?: StopPrint) {
    const map = print?.atlas ?? sheet();
    const { width, height } = map.image;
    const metal: Region = print ? [1, 577, 3, 579] : [300, 250, 310, 260];
    const pos: number[] = [];
    const normal: number[] = [];
    const uv: number[] = [];
    const index: number[] = [];
    for (const [i, s] of stops.entries()) {
      const art = print?.plates[i];
      const from = pos.length / 3;
      // Out over the pavement, and along the kerb.
      const o = [-Math.sin(s.rot), -Math.cos(s.rot)] as const;
      const a = [Math.cos(s.rot), -Math.sin(s.rot)] as const;
      /** A box: across `u` from u0 to u1, thick along `v` about v0, its two faces showing `r` of the sheet (px). */
      const plate = (u: readonly [number, number], v: readonly [number, number], u0: number, u1: number, v0: number, half: number, y0: number, y1: number, r: readonly [number, number, number, number], back = r) => {
        const quad = (p: ReadonlyArray<readonly [number, number, number]>, n: readonly [number, number, number], [x0, t0, x1, t1]: readonly [number, number, number, number]) => {
          const at = pos.length / 3;
          p.forEach(([du, dv, y], i) => {
            pos.push(s.x + u[0] * du + v[0] * dv, s.y + y, s.z + u[1] * du + v[1] * dv);
            normal.push(...n);
            uv.push((i === 0 || i === 3 ? x0 : x1) / width, 1 - (i < 2 ? t1 : t0) / height);
          });
          // Whichever way round faces along `n`.
          const e = (i: number, j: number) => [0, 1, 2].map((k) => pos[(at + i) * 3 + k]! - pos[(at + j) * 3 + k]!);
          const [p1, p2] = [e(1, 0), e(2, 0)];
          const dot = (p1[1]! * p2[2]! - p1[2]! * p2[1]!) * n[0] + (p1[2]! * p2[0]! - p1[0]! * p2[2]!) * n[1] + (p1[0]! * p2[1]! - p1[1]! * p2[0]!) * n[2];
          index.push(...(dot > 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]).map((k) => at + k));
        };
        const [v1, v2] = [v0 + half, v0 - half];
        // (Each face's left is on the left of whoever looks at it.)
        const right = u[1] * v[0] - u[0] * v[1] < 0;
        const [l, m] = right ? [u0, u1] : [u1, u0];
        quad([[l, v1, y0], [m, v1, y0], [m, v1, y1], [l, v1, y1]], [v[0], 0, v[1]], r);
        quad([[m, v2, y0], [l, v2, y0], [l, v2, y1], [m, v2, y1]], [-v[0], 0, -v[1]], back);
        quad([[u1, v2, y0], [u1, v1, y0], [u1, v1, y1], [u1, v2, y1]], [u[0], 0, u[1]], metal);
        quad([[u0, v2, y0], [u0, v1, y0], [u0, v1, y1], [u0, v2, y1]], [-u[0], 0, -u[1]], metal);
        if (art) {
          quad([[u0, v2, y0], [u1, v2, y0], [u1, v1, y0], [u0, v1, y0]], [0, -1, 0], metal);
          quad([[u0, v2, y1], [u1, v2, y1], [u1, v1, y1], [u0, v1, y1]], [0, 1, 0], metal);
        }
      };
      const line = (s.line - 1) % LINES;
      plate(o, a, POST + FLAG.off, POST + FLAG.off + (art ? 0.64 : FLAG.w), 0, 0.012, FLAG.y0, art ? 3.26 : FLAG.y1, art?.flag ?? [line * 128, 0, line * 128 + 128, 192]);
      for (const y of [FLAG.y0 + 0.08, FLAG.y1 - 0.12]) plate(o, a, -POST - 0.012, POST + FLAG.off, 0, POST + 0.008, y, y + 0.04, metal);
      plate(a, o, -CASE.w / 2, CASE.w / 2, POST + 0.035, 0.03, CASE.y0, CASE.y1, art?.map ?? [0, 192, 128, 384], metal);
      if (art?.transfer) {
        plate(a, o, -1.05, 1.05, 0, POST + 0.025, 3.48, 4, art.transfer.front, art.transfer.back);
      }
      this.of.set(s.prop, { from, to: pos.length / 3, gone: null });
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(index);
    this.mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map, roughness: 0.5, metalness: 0.1 }));
    this.mesh.name = 'bus-stop-signs';
    this.mesh.receiveShadow = true;
  }

  /** The lamp post `prop` has gone down (or is up again). */
  fell(prop: number, down: boolean): void {
    const s = this.of.get(prop);
    if (!s || down === (s.gone !== null)) return;
    const at = this.mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
    const list = at.array as Float32Array;
    if (down) {
      s.gone = list.slice(s.from * 3, s.to * 3);
      list.fill(0, s.from * 3, s.to * 3);
    } else {
      list.set(s.gone!, s.from * 3);
      s.gone = null;
    }
    at.needsUpdate = true;
  }

  restoreAll(): void {
    for (const prop of this.of.keys()) this.fell(prop, false);
  }
}
