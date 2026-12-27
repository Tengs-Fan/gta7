import * as THREE from 'three';
import { smoothstep } from '../../core/math';
import { valueNoise } from '../../world/country/lakeland';
import { PILOT_BOX, PILOT_STEP, pilotCover, pilotGround } from '../../world/country/pilotRock';
import { buildPilotLanding } from './pilotLanding';
import { withDirtScan } from './dirt';
import { withRockScan } from '../city/rockScan';
import { GeoBuilder } from '../geo';
import type { CountryView } from './index';

// Every material cuts the same lattice on the same edge distances. A trail
// passing from sand to granite shares its last vertices with both neighbours.
export function islandSurfaces() {
  const { minX, minZ, maxX, maxZ } = PILOT_BOX, step = PILOT_STEP;
  const nx = (maxX - minX) / step + 1, nz = (maxZ - minZ) / step + 1;
  const kind = new Uint8Array(nx * nz), distance = new Float32Array(nx * nz);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const x = minX + i * step, z = minZ + j * step, k = i + nx * j;
    const bed = pilotGround(x, z) + 5;
    const { trail, sand, rock } = pilotCover(x, z);
    kind[k] = bed < 0 ? 0 : trail < 0 ? 1 : sand < 0 ? 2 : rock < 0 ? 3 : 4;
    distance[k] = Math.max(0.001, Math.min(Math.abs(trail), Math.abs(sand), Math.abs(rock), Math.abs(bed)));
  }
  const mesh = (n: number, tile: number) => {
    const g = new GeoBuilder();
    g.heightGridWhere(minX, minZ, maxX, maxZ, step, pilotGround, (x, z) => {
      const k = ((z - minZ) * nx + x - minX) / step;
      return kind[k] === n ? -distance[k]! : distance[k]!;
    }, tile, kind);
    return g.build();
  };
  return { path: mesh(1, 3.65), sand: mesh(2, 3), granite: mesh(3, 6), woods: mesh(4, 5) };
}

export function buildPilotRock(view: CountryView): void {
  buildPilotLanding(view);
  const { path, sand, granite, woods } = islandSurfaces();
  const { ground, wet } = view.city;
  const duff = ground.material('grass');
  duff.color.multiply(new THREE.Color(0.48, 0.68, 0.52));
  duff.roughnessMap = null;
  duff.normalScale.multiplyScalar(0.63);
  view.add(woods, ground.patch(wet.patch(duff, true), 'grass'), { name: 'pilot-undergrowth' });
  view.add(sand, ground.patch(ground.material('sand'), 'sand'), { name: 'pilot-cove' });
  const gravel = view.city.surface('dirt');
  gravel.color.setHex(0xaca590);
  view.add(path, withDirtScan(wet.patch(gravel), false, [0.84, 0.91, 0.91, 1.84]), { name: 'pilot-trails' });
  const pos = granite.getAttribute('position'), normals = granite.getAttribute('normal');
  const colors = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const seam = 0.5 + 0.5 * Math.sin(z * 0.26 + x * 0.164 + y * 0.67);
    const lichen = smoothstep(0.55, 0.97, normals.getY(i)) * smoothstep(0, 3, y);
    const wetness = smoothstep(-0.42, 2.3, y + 0.43 * seam);
    const tone = (0.077 + 0.135 * valueNoise(x, z, 7, 32) + 0.038 * seam) * (0.2 + wetness * 0.8);
    colors.set([tone * (0.87 - 0.46 * lichen), tone * (0.94 - 0.31 * lichen), tone * (1 - 0.76 * lichen)], 3 * i);
  }
  granite.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const stone = withRockScan(wet.patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88 })));
  view.add(granite, stone, { name: 'pilot-granite' });
}
