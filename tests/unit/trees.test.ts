// The map's trees (render/trees): three broad-leaved and four conifer individuals, each grown in full, in a lighter model and as a picture;
// where each stands, what shows it from where, what the camera is told of its crown, and the one shader they share.
import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { PINE_REACH } from '../../src/render/occluderFade';
import { foliagePoints, foliageSpheres, PropsView } from '../../src/render/props';
import { HARDWARE_CHUNK_SIZE } from '../../src/render/spatial';
import { BROADLEAF_KINDS, broadleafTreeGeometry } from '../../src/render/trees/broadleaves';
import { PART } from '../../src/render/trees/build';
import { CONIFER_KINDS, coniferGeometry } from '../../src/render/trees/conifers';
import { broadleafStature, coniferStature, type Forest } from '../../src/render/trees/forest';
import { windMaxDisplacement, WIND_AMP_MAX } from '../../src/render/wind';
import { world } from './helpers';

await vi.hoisted(async () => {
  const m = await import('../support/canvasStub');
  m.installCanvasStubs();
});

const W = world();
const props = new PropsView(W, HARDWARE_CHUNK_SIZE);
const forest = (props as unknown as { forest: Forest }).forest;
const tris = (g: THREE.BufferGeometry) => g.index!.count / 3;
const models = [
  ...BROADLEAF_KINDS.map((k) => ({ k, near: broadleafTreeGeometry(k), mid: broadleafTreeGeometry(k, true), leafy: true })),
  ...CONIFER_KINDS.map((k) => ({ k, near: coniferGeometry(k), mid: coniferGeometry(k, true), leafy: false })),
];
const each = (g: THREE.BufferGeometry, f: (x: number, y: number, z: number, part: number, i: number) => void) => {
  const p = g.getAttribute('position'), a = g.getAttribute('aPart');
  for (let i = 0; i < p.count; i++) f(p.getX(i), p.getY(i), p.getZ(i), a.getX(i), i);
};

describe('the trees\' models', () => {
  it('are seven individuals, each of a height and breadth of its own, within their triangles', () => {
    const sizes = models.map(({ k, near, mid, leafy }) => {
      let [h, r] = [0, 0];
      each(near, (x, y, z) => { h = Math.max(h, y); r = Math.max(r, Math.hypot(x, z)); });
      console.log(`[trees] ${k}: ${h.toFixed(1)} m tall, ${(2 * r).toFixed(1)} m across, ${tris(near)} triangles near, ${tris(mid)} in the middle`);
      expect(tris(near), k).toBeLessThanOrEqual(leafy ? 4600 : 2600);
      expect(tris(mid), k).toBeLessThanOrEqual(leafy ? 900 : 620);
      return `${h.toFixed(0)} ${r.toFixed(1)}`;
    });
    expect(new Set(sizes).size).toBe(models.length);
  });

  it('light every vertex by a unit normal and root every trunk in the ground, inside its collider where it comes out of it', () => {
    for (const { k, near, mid } of models) for (const g of [near, mid]) {
      const n = g.getAttribute('normal');
      let low = 0;
      each(g, (x, y, z, part, i) => {
        if (Math.abs(Math.hypot(n.getX(i), n.getY(i), n.getZ(i)) - 1) > 1e-3) throw new Error(`${k}: normal ${i}`);
        if (part !== PART.bark && part !== PART.midBark) return;
        low = Math.min(low, y);
        if (y > -0.01 && y < 0.5 && Math.hypot(x, z) > 0.42) throw new Error(`${k}: bark ${Math.hypot(x, z).toFixed(2)} m out at ${y.toFixed(2)} m`);
      });
      expect(low, k).toBeLessThan(-0.3);
    }
  });

  it('fill a broad-leaved crown: looked through from the side, no more than a quarter of it is without a leaf\'s card', () => {
    for (const { k, near, mid, leafy } of models) {
      if (!leafy) continue;
      for (const [g, most] of [[near, 0.25], [mid, 0.35]] as const) {
        // Its outline by rows of a grid of 0.25 m: the cells between a row's outermost cards that no card covers.
        const size = 0.25, rows = new Map<number, Set<number>>();
        const p = g.getAttribute('position'), a = g.getAttribute('aPart'), idx = g.index!;
        const tri = [new THREE.Vector2(), new THREE.Vector2(), new THREE.Vector2()] as const;
        for (let t = 0; t < idx.count; t += 3) {
          const v = [idx.getX(t), idx.getX(t + 1), idx.getX(t + 2)];
          if (a.getX(v[0]!) !== PART.leaf && a.getX(v[0]!) !== PART.midLeaf) continue;
          v.forEach((i, q) => tri[q]!.set(p.getX(i), p.getY(i)));
          const area = tri[1].clone().sub(tri[0]).cross(tri[2].clone().sub(tri[0]));
          if (Math.abs(area) < 1e-6) continue;
          const [x0, x1, y0, y1] = [Math.min(...tri.map((q) => q.x)), Math.max(...tri.map((q) => q.x)), Math.min(...tri.map((q) => q.y)), Math.max(...tri.map((q) => q.y))];
          for (let j = Math.ceil(y0 / size); j * size <= y1; j++) for (let i = Math.ceil(x0 / size); i * size <= x1; i++) {
            const at = new THREE.Vector2(i * size, j * size);
            const s = [0, 1, 2].map((q) => tri[(q + 1) % 3]!.clone().sub(tri[q]!).cross(at.clone().sub(tri[q]!)) * Math.sign(area));
            if (s.every((w) => w >= 0)) (rows.get(j) ?? rows.set(j, new Set()).get(j)!).add(i);
          }
        }
        let [all, open] = [0, 0];
        for (const row of rows.values()) {
          const wide = Math.max(...row) - Math.min(...row) + 1;
          all += wide;
          open += wide - row.size;
        }
        console.log(`[trees] ${k}: ${((100 * open) / all).toFixed(0)} % of the crown without a card`);
        expect(open / all, k).toBeLessThan(most);
      }
    }
  });
});

describe('the standing trees', () => {
  const of = (kind: string) => W.layout.props.flatMap((p, i) => (p.kind === kind ? [i] : []));

  it('are the layout\'s, each once, where it has them, mixed and of many heights', () => {
    for (const [stand, kind, stature, kinds] of [[forest.stands[0]!, 'pine', coniferStature, 4], [forest.stands[1]!, 'tree', broadleafStature, 3]] as const) {
      const indices = stand.cells.flatMap((c) => c.mesh.userData.propIndices as number[]);
      expect([...indices].sort((a, b) => a - b)).toEqual(of(kind));
      const m = new THREE.Matrix4();
      for (const { mesh } of stand.cells) (mesh.userData.propIndices as number[]).forEach((pi, i) => {
        mesh.getMatrixAt(i, m);
        const q = W.layout.props[pi]!;
        if (Math.hypot(m.elements[12]! - q.x, m.elements[13]! - q.y, m.elements[14]! - q.z) > 1e-3) throw new Error(`${kind} ${pi}`);
      });
      const statures = indices.map((i) => stature(W.layout.props[i]!));
      for (let k = 0; k < kinds; k++) expect(statures.filter((s) => s.kind === k).length / statures.length, `${kind} ${k}`).toBeGreaterThan(0.08);
      const tall = statures.map((s, i) => s.tall * W.layout.props[indices[i]!]!.scale);
      expect(Math.max(...tall) / Math.min(...tall)).toBeGreaterThan(1.3);
    }
  });

  it('show their models round the camera and a picture beyond, nothing of them drawn twice or not at all', () => {
    for (const stand of forest.stands) {
      const pi = (stand.cells[0]!.mesh.userData.propIndices as number[])[0]!;
      const q = W.layout.props[pi]!;
      const level = (d: number, zoom = 1) => { forest.update(new THREE.Vector3(q.x + d, q.y, q.z), zoom); return stand.levelOf(pi); };
      forest.setTier('high', true);
      expect([level(4), level(60), level(400)]).toEqual(['near', 'mid', 'picture']);
      // Through a scope a tree is as near as it looks.
      expect(level(130)).toBe('picture');
      expect(level(130, 1.5)).toBe('mid');
      forest.setTier('software', false);
      expect([level(4), level(60)]).toEqual(['mid', 'picture']);
      for (const p of stand.pools) expect(p.mesh.count).toBeLessThanOrEqual(p.mesh.instanceMatrix.count);
    }
    forest.setTier('high', true);
  });

  it('move their model as they fall', () => {
    const stand = forest.stands[1]!;
    const { mesh } = stand.cells[0]!;
    const q = W.layout.props[(mesh.userData.propIndices as number[])[0]!]!;
    const eye = new THREE.Vector3(q.x + 5, q.y, q.z);
    forest.update(eye, 1);
    const was = new THREE.Matrix4();
    mesh.getMatrixAt(0, was);
    mesh.setMatrixAt(0, was.clone().multiply(new THREE.Matrix4().makeRotationX(1)));
    mesh.instanceMatrix.needsUpdate = true;
    forest.update(eye, 1);
    const shown = stand.pools.flatMap(({ mesh: p }) => Array.from({ length: p.count }, (_, i) => { const m = new THREE.Matrix4(); p.getMatrixAt(i, m); return m; })).filter((m) => Math.hypot(m.elements[12]! - q.x, m.elements[14]! - q.z) < 1e-3);
    expect(shown.length).toBeGreaterThan(0);
    for (const m of shown) expect(m.elements[5]! / was.elements[5]!).toBeCloseTo(Math.cos(1), 4);
    mesh.setMatrixAt(0, was);
    mesh.instanceMatrix.needsUpdate = true;
    forest.update(eye, 1);
  });

  it('tell the camera of every leaf: inside a ball in any storm, and each corner a point', () => {
    const trees = of('tree');
    for (const pi of [trees[0]!, trees[trees.length >> 1]!, trees.at(-1)!]) {
      const q = W.layout.props[pi]!;
      const cell = forest.stands[1]!.cells.find((c) => (c.mesh.userData.propIndices as number[]).includes(pi))!;
      const i = (cell.mesh.userData.propIndices as number[]).indexOf(pi);
      const m = new THREE.Matrix4();
      cell.mesh.getMatrixAt(i, m);
      const balls = foliageSpheres(q), points = foliagePoints(q);
      const v = new THREE.Vector3();
      let [n, out, far] = [0, 0, 0];
      each(broadleafTreeGeometry(BROADLEAF_KINDS[cell.kinds[i]!]!), (x, y, z, part) => {
        if (part !== PART.leaf) return;
        v.set(x, y, z).applyMatrix4(m);
        const push = windMaxDisplacement(v.y - q.y, WIND_AMP_MAX);
        if (!balls.some((b) => Math.hypot(v.x - b.x, v.y - b.y, v.z - b.z) + push <= b.r)) out++;
        if (n++ % 40 === 0) {
          let near = Infinity;
          for (let j = 0; j < points.length; j += 3) near = Math.min(near, Math.hypot(v.x - points[j]!, v.y - points[j + 1]!, v.z - points[j + 2]!));
          far = Math.max(far, near);
        }
      });
      expect(n).toBeGreaterThan(1000);
      expect(out, `of ${n} corners outside the balls`).toBe(0);
      expect(far).toBeLessThan(1e-3);
    }
  });

  it('leave the boughs a camera looks through within the reach of its dissolve, the widest a little over it', () => {
    let wide = 0;
    each(coniferGeometry('young'), (x, y, z, part) => { if (part === PART.leaf && y > 1.6 && y < 2.4) wide = Math.max(wide, Math.hypot(x, z)); });
    expect(wide).toBeGreaterThan(1);
    expect(wide).toBeLessThanOrEqual(PINE_REACH + 0.7);
  });

  it('are drawn by one program, of the wind, the camera\'s dissolve and three ways to draw a tree, within sixteen textures', () => {
    const materials = new Set(forest.stands.flatMap((s) => [...s.cells.map((c) => c.mesh.material), ...s.pools.map((p) => p.mesh.material)]) as THREE.MeshStandardMaterial[]);
    expect(materials.size).toBe(2);
    expect(new Set([...materials].map((m) => m.customProgramCacheKey())).size).toBe(1);
    for (const mat of materials) {
      const lib = THREE.ShaderLib.physical;
      const shader = { uniforms: {} as Record<string, THREE.IUniform>, vertexShader: lib.vertexShader, fragmentShader: lib.fragmentShader } as unknown as THREE.WebGLProgramParametersWithUniforms;
      mat.onBeforeCompile(shader, {} as THREE.WebGLRenderer);
      for (const s of ['windOffset( world', 'occSegSeg( uOccCam', 'treeShape( treeFrame']) expect(shader.vertexShader).toContain(s);
      for (const s of ['treeBayer( gl_FragCoord.xy )', 'uTreeThrough']) expect(shader.fragmentShader).toContain(s);
      expect(mat.transparent).toBe(false);
      expect(mat.depthWrite).toBe(true);
    }
  });
});
