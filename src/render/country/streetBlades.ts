// Cross-street names on the signal poles, above the near red and below the
// arm. Use the road graph so the signs agree with both the HUD and the map.
import * as THREE from 'three';
import { QUAY } from '../../world/country/harbour';
import { INLET_BOX } from '../../world/country/inlet';
import { WEST_BOX } from '../../world/country/westCity';
import { rectContains, type Prop } from '../../world/layout';
import type { Dir, RoadNetwork } from '../../world/roads';
import type { StaticWorld } from '../../world/staticWorld';
import { canvas, toTexture } from '../textures/misc';

export function crossStreet(roads: RoadNetwork, pole: Prop) {
  const { x, z } = roads.nodes[pole.node]!;
  if (!rectContains(QUAY, x, z) && !rectContains(INLET_BOX, x, z) && !rectContains(WEST_BOX, x, z)) return;
  const street = roads.laneFrom(pole.node, ((pole.dir + 1) % 4) as Dir, 0) ?? roads.laneFrom(pole.node, ((pole.dir + 3) % 4) as Dir, 0);
  if (!street) return;
  return { name: street.line.name, district: z === 16 ? 'inlet' : z >= WEST_BOX.minZ ? 'south' : 'cedar' };
}

const W = 432, H = 96, COLS = 3;

function paint(c: CanvasRenderingContext2D, name: string, district: string): void {
  const old = district === 'inlet', south = district === 'south';
  const white = old ? '#fff0ca' : '#fffef2', line = old ? '#e4ab54' : '#e8f8ef';
  const bg = old ? '#472f2b' : south ? '#035c70' : '#00643f';
  c.fillStyle = bg;
  c.fillRect(0, 0, W, H);
  c.strokeStyle = line;
  c.lineWidth = 3;
  c.beginPath();
  c.roundRect(6, 6, W - 12, H - 12, 10);
  c.stroke();
  c.fillStyle = white;
  if (old) {
    // The brass clock above Salt & Pine.
    c.fillStyle = line;
    c.fillRect(36, 51, 19, 26);
    c.fillRect(30, 75, 31, 4);
    c.fillRect(43, 13, 5, 10);
    c.beginPath();
    c.arc(45.5, 37, 19, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = bg;
    c.fillRect(43, 24, 5, 15);
    c.fillRect(44, 35, 11, 5);
    c.fillRect(40, 56, 11, 14);
  } else {
    // Twin peaks, or the two sails of a boat, above three bands of water.
    c.beginPath();
    if (south) {
      c.moveTo(45, 14); c.lineTo(45, 56); c.lineTo(18, 56); c.closePath();
      c.moveTo(50, 26); c.lineTo(50, 56); c.lineTo(75, 56); c.closePath();
    } else {
      c.moveTo(15, 57); c.lineTo(33, 23); c.lineTo(41, 36); c.lineTo(54, 15);
      c.lineTo(76, 57); c.lineTo(56, 39); c.lineTo(52, 45); c.lineTo(47, 38);
      c.lineTo(38, 55); c.lineTo(32, 44); c.closePath();
    }
    c.fill();
    for (const h of [61, 68, 75]) c.fillRect(16 + h - 61, h, 60 - (h - 61) * 2, 4);
  }
  c.fillStyle = white;
  const split = name.lastIndexOf(' ');
  const main = name.slice(0, split), type = name.slice(split + 1).replace('Crescent', 'Cres').replace('Esplanade', 'Esp');
  c.font = old ? 'bold 60px Georgia,serif' : 'bold 61px Arial,sans-serif';
  c.textBaseline = 'alphabetic';
  const w = Math.min(335 - type.length * 21, c.measureText(main).width);
  const left = 86 + (327 - w - type.length * 21) * 0.5;
  c.fillText(main, left, 69, w);
  c.font = 'bold 36px Arial,sans-serif';
  c.fillText(type, left + w + 8, 67, type.length * 21);
}

export function streetBlades(world: StaticWorld, signs: number[]) {
  const index = new Map<string, number>();
  const names: Array<{ name: string; district: string }> = [];
  const poles: number[] = [], offsets: number[] = [];
  for (const id of signs) {
    const sign = crossStreet(world.roads, world.layout.props[id]!);
    if (!sign) continue;
    const key = sign.district + sign.name;
    if (!index.has(key)) {
      index.set(key, names.length);
      names.push(sign);
    }
    poles.push(id);
    const tile = index.get(key)!;
    offsets.push(tile % COLS, Math.floor(tile / COLS));
  }
  if (!poles.length) return;
  const rows = Math.ceil(names.length / COLS);
  const [sheet, c] = canvas(COLS * W, rows * H);
  names.forEach(({ name, district }, i) => {
    c.save();
    c.translate(i % COLS * W, Math.floor(i / COLS) * H);
    paint(c, name, district);
    c.restore();
  });
  const map = toTexture(sheet, true, false);
  const mat = new THREE.MeshLambertMaterial({ map, emissiveMap: map, emissive: 0xcccccc, emissiveIntensity: 0.38 });
  const geo = new THREE.BoxGeometry(3.24, 0.72, 0.079).translate(-0.73, 5.82, 0.154);
  geo.name = 'west-street-blade';
  const normal = geo.getAttribute('normal'), uv = geo.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) {
    if (!normal.getZ(i)) uv.setXY(i, 0, 0);
    uv.setXY(i, (2 + uv.getX(i) * (W - 4)) / W, (2 + uv.getY(i) * (H - 4)) / H);
  }
  // One atlas across all districts. The prop batch copies aBlade with each
  // pole when it splits into cells, including through impacts and repairs.
  geo.setAttribute('aBlade', new THREE.InstancedBufferAttribute(Float32Array.from(offsets), 2));
  mat.customProgramCacheKey = () => 'west-street-blade-' + rows;
  mat.onBeforeCompile = shader => {
    shader.vertexShader = 'attribute vec2 aBlade;\n' + shader.vertexShader.replace('#include <uv_vertex>', `#include <uv_vertex>
      vMapUv = (vMapUv + vec2(aBlade.x, ${rows - 1}.0 - aBlade.y)) / vec2(${COLS}.0, ${rows}.0);
      vEmissiveMapUv = vMapUv;`);
  };
  return { geo, mat, poles };
}
