// The furniture of the second city's pavements (world/country/streetFurniture.ts) and the ironwork let into them: grates round
// the street trees, gullies by the kerb and the lids of the cellars and cables. The pieces are instanced, one draw a
// kind, and only those near the camera are in the batch: there are two thousand of them and a few dozen in sight.
import * as THREE from 'three';
import { CURB_H } from '../../world/constants';
import { DOWNTOWN_WALKS } from '../../world/country/downtown';
import type { Piece } from '../../world/country/streetFurniture';
import { inSecondCity, WEST_SIDES } from '../../world/country/westCity';
import { lineLength, pointsOn } from '../../world/outline';
import { plate, stormDrain, treeGrate } from '../city/roads';
import { bar, benchGeometry, binGeometry, box, cyl, ModelBuilder } from '../furniture';
import { GeoBuilder } from '../geo';
import type { CountryView } from './index';

const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const STEEL = 0x3b3e42;
const TYRE = 0x17181a;

/** A town bicycle along x, its wheels on y 0, leaning a little on the hoop beside it. */
function bicycle(b: ModelBuilder, x: number, z: number, lean: number, paint: number): void {
  const m = new THREE.Matrix4().makeRotationX(lean).setPosition(x, 0, z);
  const put = (part: string, g: THREE.BufferGeometry, color: number, shade = 1) => b.add(part, g.applyMatrix4(m), color, shade);
  for (const w of [-0.52, 0.52]) {
    put('tyre', new THREE.TorusGeometry(0.33, 0.02, 4, 18).translate(w, 0.35, 0), TYRE);
    put('rim', new THREE.TorusGeometry(0.3, 0.008, 3, 18).translate(w, 0.35, 0), 0xa9adb0);
    for (let k = 0; k < 4; k++) put('spoke', box(0.6, 0.005, 0.005).rotateZ((k * Math.PI) / 4).translate(w, 0.35, 0), 0x8a8d90);
  }
  const [crank, seat, head, hub, fork] = [v(-0.08, 0.3, 0), v(-0.22, 0.82, 0), v(0.34, 0.8, 0), v(-0.52, 0.35, 0), v(0.52, 0.35, 0)];
  for (const [p, q] of [[crank, seat], [crank, head], [seat.clone().lerp(crank, 0.14), v(0.33, 0.86, 0)], [hub, crank], [hub, seat.clone().lerp(crank, 0.2)], [fork, v(0.32, 0.96, 0)]] as const) put('frame', bar(p, q, 0.016, 5), paint);
  put('saddle', box(0.25, 0.05, 0.13, -0.24, 0.89, 0), 0x2b211b);
  put('bars', bar(v(0.27, 1.0, -0.26), v(0.27, 1.0, 0.26), 0.012, 5), 0x8d9194);
  put('bars', bar(v(0.32, 0.96, 0), v(0.27, 1.0, 0), 0.014, 5), 0x8d9194);
  put('chainset', cyl(0.085, 0.085, 0.02, 10).rotateX(Math.PI / 2).translate(-0.08, 0.3, 0.03), 0x55585b);
}

/** Two bent steel hoops with a bolted foot each, and the bicycles locked to them. */
function rackGeometry(bikes: readonly number[]): THREE.BufferGeometry {
  const b = new ModelBuilder();
  for (const x of [-0.55, 0.55]) {
    const hoop = [v(x - 0.3, 0, 0), v(x - 0.3, 0.68, 0), v(x - 0.18, 0.82, 0), v(x + 0.18, 0.82, 0), v(x + 0.3, 0.68, 0), v(x + 0.3, 0, 0)];
    for (let i = 1; i < hoop.length; i++) b.add('hoop', bar(hoop[i - 1]!, hoop[i]!, 0.025, 7), 0x7d8286);
    for (const f of [-0.3, 0.3]) b.add('foot', cyl(0.07, 0.07, 0.012, 10, x + f, 0, 0), 0x6b6f73);
  }
  bikes.forEach((paint, i) => bicycle(b, i ? -0.24 : 0.28, i ? -0.14 : 0.14, i ? 0.07 : -0.07, paint));
  return b.build('rack');
}

/** Three newspaper boxes on one rail, each its own enamel gone dull, with a window and a price plate. */
function papersGeometry(): THREE.BufferGeometry {
  const b = new ModelBuilder();
  [0x3c4a56, 0x6b3a33, 0x48564c].forEach((paint, i) => {
    const x = (i - 1) * 0.48;
    const top = i === 1 ? 1.12 : 1.04;
    b.add('leg', box(0.07, 0.34, 0.07, x, 0.17, 0), STEEL);
    b.add('box', box(0.43, top - 0.34, 0.4, x, (top + 0.34) / 2, 0), paint);
    b.add('hood', box(0.45, 0.03, 0.43, x, top + 0.012, 0), paint, 0.8);
    b.add('window', box(0.34, 0.3, 0.012, x, top - 0.24, 0.203), 0x0e1113);
    b.add('paper', box(0.29, 0.24, 0.012, x, top - 0.25, 0.206), 0xb9b4a6);
    b.add('print', box(0.25, 0.04, 0.012, x, top - 0.17, 0.209), 0x33322f);
    b.add('handle', box(0.2, 0.025, 0.03, x, top - 0.43, 0.215), 0x9da0a2);
  });
  b.add('rail', box(1.44, 0.05, 0.3, 0, 0.03, 0), STEEL);
  return b.build('papers');
}

/** A trough of boards in a steel frame, filled with soil to a hand under its rim. What grows in it is cedarGardens'. */
function planterGeometry(): THREE.BufferGeometry {
  const b = new ModelBuilder();
  const wood = 0x6f5a45;
  for (let k = 0; k < 4; k++) {
    const y = 0.11 + k * 0.125;
    const tone = [0.92, 1.05, 0.97, 1.1][k]!;
    for (const s of [-1, 1]) {
      b.add('board', box(2.14, 0.115, 0.03, 0, y, s * 0.35), wood, tone);
      b.add('board', box(0.03, 0.115, 0.68, s * 1.06, y, 0), wood, tone * 0.94);
    }
  }
  for (const x of [-1.07, 1.07]) for (const z of [-0.36, 0.36]) b.add('post', box(0.06, 0.58, 0.05, x, 0.29, z), STEEL);
  for (const s of [-1, 1]) {
    b.add('rim', box(2.2, 0.03, 0.07, 0, 0.58, s * 0.355), STEEL, 1.1);
    b.add('rim', box(0.07, 0.03, 0.66, s * 1.07, 0.58, 0), STEEL, 1.1);
  }
  b.add('soil', box(2.1, 0.02, 0.68, 0, 0.49, 0), 0x2a2019);
  return b.build('planter');
}

/** A round cafe table of zinc on an iron foot, a folding chair at each side with slats of wood. */
function tableGeometry(parasol: boolean): THREE.BufferGeometry {
  const b = new ModelBuilder();
  if (parasol) {
    // Eight gores of sun-bleached canvas with a valance, on a pole through the table and a stone foot.
    b.add('pole', cyl(0.022, 0.022, 2.5, 8, 0, 0.02, 0), 0x8a6a4a);
    b.add('weight', cyl(0.27, 0.3, 0.09, 14, 0, 0.02, 0), 0x77746d);
    b.add('canvas', cyl(0.04, 1.42, 0.46, 8, 0, 2.08, 0, true), 0xc4b79c);
    b.add('lining', cyl(0.03, 1.4, 0.45, 8, 0, 2.07, 0, true).scale(-1, 1, 1), 0x8d8470);
    b.add('valance', cyl(1.42, 1.4, 0.13, 8, 0, 1.95, 0, true), 0xb4a78d);
    b.add('cap', cyl(0.02, 0.05, 0.07, 8, 0, 2.53, 0), 0x8a6a4a);
  }
  b.add('top', cyl(0.34, 0.34, 0.025, 18, 0, 0.72, 0), 0x8f9394);
  b.add('rim', cyl(0.35, 0.35, 0.012, 18, 0, 0.728, 0, true), 0x5b5e60);
  b.add('stem', cyl(0.025, 0.03, 0.7, 8, 0, 0.02, 0), STEEL);
  b.add('foot', cyl(0.2, 0.22, 0.025, 14, 0, 0, 0), STEEL);
  b.add('cup', cyl(0.035, 0.026, 0.07, 9, 0.1, 0.745, 0.08), 0xd8d3c8);
  for (const s of [-1, 1]) {
    for (let k = 0; k < 4; k++) b.add('slat', box(0.075, 0.018, 0.4, s * (0.6 + k * 0.095), 0.455, 0), 0x8a6a4a, 0.9 + (k % 3) * 0.08);
    for (let k = 0; k < 2; k++) b.add('slat', box(0.018, 0.085, 0.4, s * (0.975 + k * 0.02), 0.7 + k * 0.12, 0), 0x8a6a4a, 1 - k * 0.07);
    for (const z of [-0.19, 0.19]) {
      b.add('leg', bar(v(s * 0.56, 0, z), v(s * 0.92, 0.455, z), 0.012, 5), STEEL);
      b.add('leg', bar(v(s * 0.93, 0, z), v(s * 0.62, 0.455, z), 0.012, 5), STEEL);
      b.add('leg', bar(v(s * 0.92, 0.44, z), v(s * 1.0, 0.88, z), 0.012, 5), STEEL);
    }
  }
  return b.build('cafe-table');
}

/** A raised bed of cast stone with a wooden seat let into each of its long sides. */
function bedGeometry(): THREE.BufferGeometry {
  const b = new ModelBuilder();
  const stone = 0x8e8b84;
  for (const s of [-1, 1]) {
    b.add('wall', box(5.0, 0.5, 0.16, 0, 0.25, s * 0.86), stone);
    b.add('wall', box(0.16, 0.5, 1.56, s * 2.42, 0.25, 0), stone, 0.95);
    b.add('coping', box(5.08, 0.06, 0.24, 0, 0.53, s * 0.86), stone, 1.12);
    b.add('coping', box(0.24, 0.06, 1.48, s * 2.42, 0.53, 0), stone, 1.12);
    b.add('plinth', box(5.04, 0.05, 0.05, 0, 0.025, s * 0.95), stone, 0.6);
    // The seat on its brackets, clear of the wall.
    for (let k = 0; k < 4; k++) b.add('slat', box(3.6, 0.035, 0.095, 0, 0.445, s * (1.03 + k * 0.107)), 0x80664b, [0.95, 1.08, 0.9, 1.02][k]!);
    for (const x of [-1.5, 0, 1.5]) {
      b.add('bracket', box(0.05, 0.05, 0.42, x, 0.4, s * 1.18), STEEL);
      b.add('bracket', box(0.05, 0.4, 0.05, x, 0.2, s * 1.34), STEEL);
    }
  }
  b.add('soil', box(4.7, 0.02, 1.56, 0, 0.46, 0), 0x2a2019);
  return b.build('raised-bed');
}

/** What a parasol's canvas was dyed before the sun got at it: left raw, sage or brick. */
const CANVAS = [new THREE.Color(1, 1, 1), new THREE.Color(0.5, 0.62, 0.52), new THREE.Color(0.72, 0.42, 0.34)];
/** How far (m) the pieces are drawn on each tier. */
const REACH = { high: 190, medium: 120, low: 70, software: 40 } as const;

/** Instanced batches of `pieces` that hold those within reach of the camera, taken up again as it moves on. */
export function buildStreetPieces(view: CountryView, pieces: readonly Piece[]): (x: number, z: number, tier: keyof typeof REACH) => void {
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.78, metalness: 0.05 });
  // Every third rack stands empty.
  const sorts: Array<[string, THREE.BufferGeometry, (p: Piece) => boolean]> = [
    ['bench', benchGeometry(), (p) => p.kind === 'bench'], ['bin', binGeometry(), (p) => p.kind === 'bin'], ['papers', papersGeometry(), (p) => p.kind === 'papers'],
    ['planter', planterGeometry(), (p) => p.kind === 'planter'], ['table', tableGeometry(false), (p) => p.kind === 'table'],
    ['parasol', tableGeometry(true), (p) => p.kind === 'parasol'], ['bed', bedGeometry(), (p) => p.kind === 'bed'],
    ['bikes', rackGeometry([0x2f4f4a, 0x6b6f72]), (p) => p.kind === 'rack' && p.hash >= 0.55], ['bike', rackGeometry([0x74322a]), (p) => p.kind === 'rack' && p.hash >= 0.3 && p.hash < 0.55],
    ['rack', rackGeometry([]), (p) => p.kind === 'rack' && p.hash < 0.3],
  ];
  const turn = new THREE.Quaternion();
  const up = v(0, 1, 0);
  const one = v(1, 1, 1);
  const batches = sorts.map(([name, geo, mine]) => {
    const list = pieces.filter(mine);
    const mesh = new THREE.InstancedMesh(geo, mat, Math.max(1, list.length));
    mesh.name = `west-${name}`;
    mesh.castShadow = mesh.receiveShadow = true;
    // (Its instances are always round the camera.)
    mesh.frustumCulled = false;
    mesh.count = 0;
    const tint = new THREE.Color();
    const at = list.map((p) => ({ x: p.x, z: p.z, m: new THREE.Matrix4().compose(v(p.x, CURB_H, p.z), turn.setFromAxisAngle(up, p.rot), one), k: 0.82 + 0.3 * p.hash, cloth: p.kind === 'parasol' ? CANVAS[Math.floor(p.hash * CANVAS.length)]! : null }));
    mesh.setColorAt(0, tint.setScalar(1));
    view.group.add(mesh);
    return { mesh, at, tint };
  });
  let [lastX, lastZ, lastReach] = [Infinity, Infinity, 0];
  return (x, z, tier) => {
    const reach = REACH[tier];
    if (reach === lastReach && Math.hypot(x - lastX, z - lastZ) < 12) return;
    [lastX, lastZ, lastReach] = [x, z, reach];
    for (const { mesh, at, tint } of batches) {
      let n = 0;
      for (const p of at) {
        if (Math.abs(p.x - x) > reach || Math.abs(p.z - z) > reach) continue;
        mesh.setMatrixAt(n, p.m);
        mesh.setColorAt(n++, p.cloth ?? tint.setScalar(p.k));
      }
      mesh.count = n;
      mesh.visible = n > 0;
      mesh.instanceMatrix.needsUpdate = mesh.instanceColor!.needsUpdate = true;
    }
  };
}

/** Grates round the street trees, a gully by the kerb every 30 m or so, and lids in the pavement. */
export function buildPavementIron(view: CountryView): void {
  const g = new GeoBuilder(true);
  const sides = [...DOWNTOWN_WALKS, ...WEST_SIDES.map((s) => s.path)].map((path) => ({ at: pointsOn(path), length: lineLength(path) }));
  const { world } = view;
  for (const { at, length } of sides) {
    for (let d = 11; d < length - 8; d += 15) {
      const p = at(d);
      const s = world.isOnRoad(p.x - p.dz * 4, p.z + p.dx * 4) ? -1 : 1;
      const out = (a: number) => ({ x: p.x - p.dz * s * a, z: p.z + p.dx * s * a });
      const dir = { x: p.dx, z: p.dz };
      const odd = Math.round(d / 15) % 2 === 1;
      const gully = out(-2.72);
      if (odd && world.isOnRoad(gully.x, gully.z)) stormDrain(g, { ...gully, dir });
      const lid = out(odd ? 0.85 : -1.1);
      if (world.isOnRoad(lid.x, lid.z) || world.groundHeight(lid.x, lid.z) !== CURB_H) continue;
      const [a, c] = odd ? [0.45, 0.32] : [0.3, 0.3];
      const y = CURB_H + 0.006;
      plate(g, lid, dir, -a, a, -c, c, y, [0.02, 0.02, 0.021]);
      plate(g, lid, dir, -a + 0.02, a - 0.02, -c + 0.02, c - 0.02, y + 0.002, [0.085, 0.083, 0.079]);
      for (let k = -3; k <= 3; k++) plate(g, lid, dir, (k * a) / 4 - 0.008, (k * a) / 4 + 0.008, -c + 0.05, c - 0.05, y + 0.004, [0.045, 0.044, 0.043]);
    }
  }
  // Each tree's grate lies along the street nearest to it.
  for (const t of world.layout.props) {
    if (t.kind !== 'tree' || !inSecondCity(t.x, t.z) || world.groundHeight(t.x, t.z) !== CURB_H) continue;
    for (const { at, length } of sides) {
      let best: { d: number; x: number; z: number } | null = null;
      for (let d = 0; d < length; d += 3) {
        const p = at(d);
        const off = Math.hypot(p.x - t.x, p.z - t.z);
        if (off < 2.4 && (!best || off < best.d)) best = { d: off, x: p.dx, z: p.dz };
      }
      if (!best) continue;
      treeGrate(g, { x: t.x, z: t.z, dir: best }, CURB_H);
      break;
    }
  }
  view.add(g.build(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0.35, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }), { name: 'cedar-ironwork' });
}
