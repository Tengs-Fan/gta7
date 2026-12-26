// The docks' chain-link fence, a length of it as world/dockFence.ts sets them up: posts and rails, the wire, barbed wire on arms
// leaning out over the street (local +z), the gate's leaf swung back against it, and the port's notice.

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { FENCE } from '../../world/dockFence';
import { box, ModelBuilder } from '../furniture';
import { canvas, toTexture } from '../textures/misc';

const RAIL_Y = 2.12;
const LEAF_Z = -0.17;
const ROWS = 4;
/** Of the wire's sheet, how much is mesh; over it run the three barbed strands. */
const MESH_V = 0.8;

/** A tube from a to b. */
function tube(a: readonly [number, number, number], b: readonly [number, number, number], r: number, sides = 6): THREE.BufferGeometry {
  const [p, q] = [new THREE.Vector3(...a), new THREE.Vector3(...b)];
  const d = q.clone().sub(p);
  const g = new THREE.CylinderGeometry(r, r, d.length(), sides, 1, true);
  return g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize())).translate((p.x + q.x) / 2, (p.y + q.y) / 2, (p.z + q.z) / 2);
}

/** Posts, rails and arms; with the gate's leaf behind it. */
export function chainFrameGeometry(gate: boolean): THREE.BufferGeometry {
  const b = new ModelBuilder();
  const h = FENCE.run / 2;
  const steel = 0x9a9c98;
  for (const x of [-h, h]) {
    const end = gate ? 0.055 : 0.038;
    b.add('post', tube([x, 0, 0], [x, RAIL_Y + 0.06, 0], end, 8), steel);
    b.add('foot', box(0.3, 0.05, 0.3, x, 0.02, 0), 0x8d877b);
    b.add('arm', tube([x, RAIL_Y + 0.04, 0], [x, FENCE.h, 0.3], 0.018, 5), steel, 0.85);
  }
  b.add('rail', tube([-h, RAIL_Y, 0], [h, RAIL_Y, 0], 0.024), steel);
  b.add('wire', tube([-h, 0.08, 0], [h, 0.08, 0], 0.006, 4), steel, 0.7);
  if (gate) {
    const [x0, x1, y0, y1] = [-h + 0.05, h - 0.05, 0.14, RAIL_Y - 0.05];
    const paint = 0x5c6a62;
    for (const x of [x0, 0, x1]) b.add('leaf', tube([x, y0, LEAF_Z], [x, y1, LEAF_Z], 0.028), paint);
    for (const y of [y0, 1.05, y1]) b.add('leaf', tube([x0, y, LEAF_Z], [x1, y, LEAF_Z], 0.028), paint);
    b.add('brace', tube([x0, y0, LEAF_Z], [0, 1.05, LEAF_Z], 0.018, 5), paint).add('brace', tube([x1, y0, LEAF_Z], [0, 1.05, LEAF_Z], 0.018, 5), paint);
    b.add('wheel', new THREE.CylinderGeometry(0.08, 0.08, 0.04, 10).rotateX(Math.PI / 2).translate(x1 - 0.1, 0.08, LEAF_Z), 0x24211f);
  }
  return b.build(gate ? 'chain-gate' : 'chain-frame');
}

/** The wire: four rows of the sheet's mesh, and its strands up the arms. */
export function chainWireGeometry(gate: boolean): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const w = FENCE.run;
  const sheet = (y0: number, y1: number, z0: number, z1: number, v0: number, v1: number) => {
    const g = new THREE.PlaneGeometry(w, 1).toNonIndexed();
    const p = g.getAttribute('position');
    const uv = g.getAttribute('uv');
    for (let i = 0; i < p.count; i++) {
      const t = p.getY(i) + 0.5;
      p.setXYZ(i, p.getX(i), y0 + (y1 - y0) * t, z0 + (z1 - z0) * t);
      uv.setXY(i, uv.getX(i) * 6, v0 + (v1 - v0) * t);
    }
    g.computeVertexNormals();
    parts.push(g);
  };
  for (const z of gate ? [0, LEAF_Z] : [0]) for (let k = 0; k < ROWS; k++) sheet(0.06 + ((RAIL_Y - 0.06) * k) / ROWS, 0.06 + ((RAIL_Y - 0.06) * (k + 1)) / ROWS, z, z, 0.001, MESH_V - 0.001);
  sheet(RAIL_Y + 0.06, FENCE.h + 0.01, 0.02, 0.3, MESH_V + 0.012, 1);
  const g = mergeGeometries(parts, false)!;
  g.name = gate ? 'chain-wire-gate' : 'chain-wire';
  return g;
}

/** Eight diamonds across half a metre, and over them three strands with their barbs. */
function wireTexture(): THREE.Texture {
  const [c, ctx] = canvas(512, 640);
  ctx.clearRect(0, 0, 512, 640);
  ctx.lineCap = 'round';
  const step = 64;
  for (const [style, width, off] of [['#4c4d4a', 6, 1.5], ['#b9bbb6', 3.4, 0]] as const) {
    ctx.strokeStyle = style;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.save();
    ctx.rect(0, 128, 512, 512);
    ctx.clip();
    ctx.beginPath();
    for (let k = -9; k < 18; k++) {
      ctx.moveTo(k * step + off, 128);
      ctx.lineTo(k * step + 512 + off, 640);
      ctx.moveTo(k * step + off, 640);
      ctx.lineTo(k * step + 512 + off, 128);
    }
    ctx.stroke();
    ctx.restore();
    ctx.beginPath();
    for (const y of [14, 56, 98]) {
      ctx.moveTo(-8, y + off);
      ctx.lineTo(520, y + off);
      for (const x of [70, 198, 326, 454]) {
        ctx.moveTo(x - 6, y - 13);
        ctx.lineTo(x + 6, y + 13);
        ctx.moveTo(x + 7, y - 12);
        ctx.lineTo(x - 5, y + 12);
      }
    }
    ctx.stroke();
  }
  const t = toTexture(c, true, true);
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.ClampToEdgeWrapping;
  t.anisotropy = 4;
  return t;
}

export const chainFrameMaterial = (): THREE.MeshStandardMaterial => new THREE.MeshStandardMaterial({ name: 'chain-frame', color: 0xffffff, vertexColors: true, roughness: 0.55, metalness: 0.35 });

/** Blended, so that far off the wire thins to a veil instead of breaking up. */
export const chainWireMaterial = (): THREE.MeshStandardMaterial => new THREE.MeshStandardMaterial({
  name: 'chain-wire', map: wireTexture(), transparent: true, depthWrite: false,
  side: THREE.DoubleSide, forceSinglePass: true, roughness: 0.5, metalness: 0.3,
});

/** The port's notice on the wire, facing the street. */
export function noticeGeometry(): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(0.9, 0.6, 0.012).translate(0.2, 1.45, 0.03);
  const uv = g.getAttribute('uv');
  const n = g.getAttribute('normal');
  for (let i = 0; i < uv.count; i++) if (n.getZ(i) < 0.5) uv.setXY(i, 0.02, 0.5);
  g.name = 'chain-notice';
  return g;
}

export function noticeMaterial(): THREE.MeshStandardMaterial {
  const [c, ctx] = canvas(384, 256);
  ctx.fillStyle = '#d9d6cb';
  ctx.fillRect(0, 0, 384, 256);
  ctx.fillStyle = '#a3261c';
  ctx.fillRect(14, 12, 356, 74);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#eae7dc';
  ctx.font = '700 58px Arial, Helvetica, sans-serif';
  ctx.fillText('KEEP OUT', 192, 51, 330);
  ctx.fillStyle = '#26241f';
  ctx.font = '700 32px Arial, Helvetica, sans-serif';
  ctx.fillText('PORT OF SAINT-AZUR', 192, 122, 340);
  ctx.font = '400 24px Arial, Helvetica, sans-serif';
  ctx.fillText('Authorised vehicles only', 192, 164, 340);
  ctx.fillText('Hard hats beyond this point', 192, 198, 340);
  // Rust from the bolts, dust along the foot.
  for (const x of [22, 362]) {
    const run = ctx.createLinearGradient(0, 14, 0, 150);
    run.addColorStop(0, 'rgba(96,48,20,0.75)');
    run.addColorStop(1, 'rgba(96,48,20,0)');
    ctx.fillStyle = run;
    ctx.fillRect(x - 5, 14, 10, 136);
  }
  const dust = ctx.createLinearGradient(0, 200, 0, 256);
  dust.addColorStop(0, 'rgba(90,76,56,0)');
  dust.addColorStop(1, 'rgba(90,76,56,0.6)');
  ctx.fillStyle = dust;
  ctx.fillRect(0, 200, 384, 56);
  const map = toTexture(c, true, false);
  map.anisotropy = 4;
  return new THREE.MeshStandardMaterial({ name: 'chain-notice', map, roughness: 0.6, metalness: 0.1 });
}
