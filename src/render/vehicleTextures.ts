// Procedural canvas textures for vehicles: cracked and shattered window glass.

import * as THREE from 'three';
import { Rng } from '../core/rng';

/** The window tint (sRGB), shared with the intact glass material's colour. */
export const GLASS_TINT = 0x0d1112;

/** Where each finish of the authored cars (carBodies) lies in the fittings atlas. */
export const FINISH_UV: Readonly<Record<string, readonly [number, number]>> = {
  plastic: [0.422, 0.078],
  pocket: [0.422, 0.078],
  black: [0.078, 0.078],
  gap: [0.578, 0.422],
  under: [0.578, 0.422],
  mesh: [0.578, 0.422],
  chrome: [0.922, 0.422],
  satin: [0.75, 0.25],
  mirror: [0.75, 0.75],
  cloth: [0.078, 0.422],
  dash: [0.422, 0.422],
  carpet: [0.422, 0.422],
  // (The working vehicles' stripes and lamps.)
  red: [0.25, 0.078],
  white: [0.25, 0.422],
  lime: [0.578, 0.078],
  blue: [0.922, 0.078],
  amber: [0.75, 0.422],
  // (The motorbikes' own, and their tyres'.)
  rubber: [0.25, 0.25],
  gold: [0.75, 0.922],
  alloy: [0.75, 0.578],
  graphite: [0.578, 0.75],
  engine: [0.922, 0.75],
  // (Under a loose bonnet: dull cast aluminium, pale enough to show in the shade there.)
  casting: [0.75, 0.078],
  leather: [0.078, 0.25],
  tan: [0.422, 0.25],
  steel: [0.578, 0.25],
  titan: [0.922, 0.25],
};

/** A shared atlas gives rubber, polished trim, plates and mirrors their own physically based surface response. */
export function exteriorTextures(): { color: THREE.Texture; surface: THREE.Texture } {
  const size = 512;
  const [c, ctx] = canvas(size);
  const [m, mat] = canvas(size);
  const cells = [
    { color: '#13191d', roughness: 0.86, metalness: 0.02 },
    { color: '#a2abb1', roughness: 0.27, metalness: 0.88 },
    { color: '#f1ead3', roughness: 0.43, metalness: 0.12 },
    { color: '#8dabb4', roughness: 0.10, metalness: 0.95 },
  ];
  for (let i = 0; i < cells.length; i++) {
    const cell = cells[i]!;
    const x = (i % 2) * 256;
    const y = (1 - Math.floor(i / 2)) * 256;
    ctx.fillStyle = cell.color;
    ctx.fillRect(x, y, 256, 256);
    // Three reads roughness from green and metalness from blue, in linear space.
    mat.fillStyle = `rgb(255,${Math.round(cell.roughness * 255)},${Math.round(cell.metalness * 255)})`;
    mat.fillRect(x, y, 256, 256);
  }
  // The interior's seat cloth and dashboard plastic in the rubber cell's top corners (vehicleView CLOTH_UV, DASH_UV),
  // clear of its middle where the rubber trim samples it.
  for (const [x, color, roughness, metalness] of [[40, '#4b4741', 0.95, 0], [216, '#1d2022', 0.62, 0.04]] as const) {
    ctx.fillStyle = color;
    ctx.fillRect(x - 24, 296 - 24, 48, 48);
    mat.fillStyle = `rgb(255,${Math.round(roughness * 255)},${Math.round(metalness * 255)})`;
    mat.fillRect(x - 24, 296 - 24, 48, 48);
  }
  // The authored cars' finishes (FINISH_UV): moulded plastic and gloss black in the rubber cell's lower corners, the dark of
  // shut lines and grilles and bright chrome in the metal cell's upper ones.
  for (const [x, y, color, roughness, metalness] of [[216, 472, '#1c1e20', 0.6, 0], [40, 472, '#08090a', 0.07, 0], [296, 296, '#020202', 0.95, 0], [472, 296, '#dfe2e4', 0.09, 1],
    [128, 472, '#a51212', 0.3, 0], [128, 296, '#eff1ee', 0.3, 0], [296, 472, '#a9c21a', 0.3, 0], [472, 472, '#173f8c', 0.3, 0], [384, 472, '#94979a', 0.6, 0], [384, 296, '#c9871a', 0.25, 0]] as const) {
    ctx.fillStyle = color;
    ctx.fillRect(x - 24, y - 24, 48, 48);
    mat.fillStyle = `rgb(255,${Math.round(roughness * 255)},${Math.round(metalness * 255)})`;
    mat.fillRect(x - 24, y - 24, 48, 48);
  }
  // The motorbikes' finishes between them, clear of the cells' middles: gold and cast alloy, graphite and the engine's
  // black casting, seat leathers, bare and heat-blued steel.
  for (const [x, y, color, roughness, metalness] of [[384, 40, '#b8892e', 0.3, 1], [384, 216, '#8d9296', 0.45, 0.9], [296, 128, '#46494d', 0.42, 0.8], [472, 128, '#26282b', 0.55, 0.55],
    [40, 384, '#17181a', 0.62, 0], [216, 384, '#5a3a22', 0.6, 0], [296, 384, '#b9b6b0', 0.22, 1], [472, 384, '#8f7a66', 0.3, 1]] as const) {
    ctx.fillStyle = color;
    ctx.fillRect(x - 20, y - 20, 40, 40);
    mat.fillStyle = `rgb(255,${Math.round(roughness * 255)},${Math.round(metalness * 255)})`;
    mat.fillRect(x - 20, y - 20, 40, 40);
  }
  // The lenses' colours in the mirror cell's corners (vehicleModels LENS_UV), clear of its middle where the mirrors
  // sample it: what the software tier's plain stand-ins show of a lens (the hardware tiers shade lenses themselves).
  for (const [x, y, color] of [[296, 40, '#c9d0d6'], [472, 40, '#9a0c0c'], [296, 216, '#d9862a'], [472, 216, '#e8eaec']] as const) {
    ctx.fillStyle = color;
    ctx.fillRect(x - 20, y - 20, 40, 40);
  }
  // Registration enamel; even at the chase-camera distance the dark type and warm inset give the car scale.
  ctx.strokeStyle = '#34454a';
  ctx.lineWidth = 5;
  ctx.strokeRect(17, 17, 222, 222);
  ctx.fillStyle = '#a64936';
  ctx.textAlign = 'center';
  ctx.font = 'bold 27px sans-serif';
  ctx.fillText('SAINT-AZUR', 128, 64);
  ctx.fillStyle = '#182e3a';
  ctx.font = 'bold 65px monospace';
  ctx.fillText('SA 86', 128, 162);
  ctx.font = '18px sans-serif';
  ctx.fillText('SUNSHINE STATE', 128, 211);
  for (const x of [29, 227]) {
    ctx.fillStyle = '#7f8988';
    ctx.beginPath();
    ctx.arc(x, 31, 5, 0, Math.PI * 2);
    ctx.fill();
  }
  const color = new THREE.CanvasTexture(c);
  color.colorSpace = THREE.SRGBColorSpace;
  color.anisotropy = 4;
  const surface = new THREE.CanvasTexture(m);
  surface.anisotropy = 4;
  return { color, surface };
}

function canvas(size: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  if (!ctx) throw new Error('2D canvas unavailable');
  return [c, ctx];
}

/** A jagged crack from (x, y) heading `a`, `len` pixels long, possibly forking. */
function crack(ctx: CanvasRenderingContext2D, rng: Rng, x: number, y: number, a: number, len: number, width: number, depth: number): void {
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.moveTo(x, y);
  let px = x;
  let py = y;
  let left = len;
  while (left > 0) {
    const step = Math.min(left, rng.range(6, 16));
    a += rng.range(-0.35, 0.35);
    px += Math.cos(a) * step;
    py += Math.sin(a) * step;
    ctx.lineTo(px, py);
    left -= step;
    if (depth > 0 && rng.chance(0.12)) {
      ctx.stroke();
      crack(ctx, rng, px, py, a + rng.range(0.5, 1.1) * (rng.chance(0.5) ? 1 : -1), left * rng.range(0.3, 0.6), Math.max(0.6, width * 0.7), depth - 1);
      ctx.lineWidth = width;
      ctx.beginPath();
      ctx.moveTo(px, py);
    }
  }
  ctx.stroke();
}

/**
 * Tiling window glass with cracks: the tint where the glass is whole and pale lines where it broke. `heavy` is a
 * shattered pane: dense spider webs with concentric rings and a frosted haze. The material's opacity applies on top.
 */
export function crackedGlassTexture(heavy: boolean): THREE.Texture {
  const S = 256;
  const [c, ctx] = canvas(S);
  const rng = new Rng(heavy ? 913 : 377);
  const tint = `#${GLASS_TINT.toString(16).padStart(6, '0')}`;
  ctx.fillStyle = tint;
  ctx.fillRect(0, 0, S, S);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const webs = heavy ? 4 : 2;
  for (let w = 0; w < webs; w++) {
    const cx = rng.range(0.15, 0.85) * S;
    const cy = rng.range(0.15, 0.85) * S;
    const rays = heavy ? rng.int(9, 13) : rng.int(5, 8);
    ctx.strokeStyle = heavy ? 'rgba(214,226,236,0.95)' : 'rgba(196,212,226,0.9)';
    for (let k = 0; k < rays; k++) {
      const a = (k / rays) * Math.PI * 2 + rng.range(-0.25, 0.25);
      crack(ctx, rng, cx, cy, a, rng.range(heavy ? 70 : 40, heavy ? 150 : 110), heavy ? 1.6 : 1.2, heavy ? 2 : 1);
    }
    // Concentric breaks around the point of impact.
    const rings = heavy ? 3 : 1;
    for (let r = 0; r < rings; r++) {
      const rad = rng.range(8, 18) * (r + 1);
      ctx.lineWidth = heavy ? 1.2 : 0.9;
      ctx.beginPath();
      for (let k = 0; k <= 14; k++) {
        const a = (k / 14) * Math.PI * 2;
        const rr = rad * rng.range(0.8, 1.2);
        if (k === 0) ctx.moveTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr);
        else ctx.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr);
      }
      ctx.stroke();
    }
    if (heavy) {
      // Pulverised glass around the impact turns milky.
      const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, 34);
      g.addColorStop(0, 'rgba(205,218,230,0.55)');
      g.addColorStop(1, 'rgba(205,218,230,0)');
      ctx.fillStyle = g;
      ctx.fillRect(cx - 34, cy - 34, 68, 68);
    }
  }
  // Long stray cracks across the pane.
  ctx.strokeStyle = 'rgba(190,206,220,0.8)';
  for (let k = 0; k < (heavy ? 6 : 3); k++) crack(ctx, rng, rng.range(0, S), rng.range(0, S), rng.range(0, Math.PI * 2), rng.range(60, 160), 0.9, 1);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.RepeatWrapping;
  // Glass uvs are in metres: one crack pattern every 1.2 m.
  t.repeat.set(1 / 1.2, 1 / 1.2);
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}
