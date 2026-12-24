// The attractions' props (world/attractions.ts) as models: corn rows of alpha-tested cross-cards, pumpkins, headstones
// in six shapes (and the epitaph stones' own) with what is cut in them. Each is one non-indexed geometry with a
// vertex colour per part (furniture.ts ModelBuilder), its origin at its foot; PropsView instances them.

import * as THREE from 'three';
import { Rng } from '../core/rng';
import { box, cyl, flipped, ModelBuilder } from './furniture';
import { canvas, toTexture } from './textures/misc';

/** A corn wall segment's length (m) along its local x, as attractions.ts lays them, and the stalks' height. */
export const CORN_LEN = 2;
export const CORN_H = 2.6;

/**
 * A 2 m corn segment: ten stalks in two staggered rows, each two cards crossed at right angles and drawn from both
 * sides (the leaf material is single-sided, which keeps it on the trees' program). The texture's alpha cuts them out.
 */
export function cornGeometry(): THREE.BufferGeometry {
  const b = new ModelBuilder();
  const rng = new Rng(1952);
  for (let k = 0; k < 10; k++) {
    const x = -CORN_LEN / 2 + 0.1 + (k / 9) * (CORN_LEN - 0.2) + rng.range(-0.06, 0.06);
    const z = (k % 2 ? 0.14 : -0.14) + rng.range(-0.05, 0.05);
    const h = CORN_H * rng.range(0.9, 1.04);
    const w = 0.85 * rng.range(0.9, 1.1);
    const turn = rng.range(0, Math.PI);
    for (const a of [turn, turn + Math.PI / 2]) {
      const card = new THREE.PlaneGeometry(w, h).translate(0, h / 2, 0).rotateY(a).translate(x, 0, z);
      const shade = rng.range(0.85, 1.05);
      b.add('stalk', card.clone(), 0xffffff, shade);
      b.add('stalk', flipped(card), 0xffffff, shade * 0.88);
    }
  }
  return b.build('corn');
}

let cornTex: THREE.CanvasTexture | null = null;

/** One corn plant on a transparent card: stem, arching leaves, a cob or two and the tassel. */
export function cornTexture(): THREE.Texture {
  if (cornTex) return cornTex;
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 384;
  const ctx = c.getContext('2d')!;
  const rng = new Rng(77);
  ctx.clearRect(0, 0, 128, 384);
  // The stem.
  ctx.strokeStyle = '#7d8f3a';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(64, 384);
  ctx.lineTo(62, 40);
  ctx.stroke();
  // Leaves: long blades arching out and down from the stem, both sides, paler near the top.
  for (let i = 0; i < 9; i++) {
    const y = 360 - i * 36 + rng.range(-8, 8);
    const side = i % 2 ? 1 : -1;
    const g = 110 + i * 9;
    ctx.strokeStyle = `rgb(${70 + i * 6},${g},${40 + i * 3})`;
    ctx.lineWidth = rng.range(7, 10);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(63, y);
    ctx.quadraticCurveTo(63 + side * 40, y - 46, 63 + side * rng.range(52, 62), y + rng.range(-6, 20));
    ctx.stroke();
  }
  // Cobs in their husks.
  for (const [y, side] of [[210, 1], [250, -1]] as const) {
    ctx.fillStyle = '#c9c46a';
    ctx.beginPath();
    ctx.ellipse(63 + side * 10, y, 7, 22, side * 0.35, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#a7b04c';
    ctx.beginPath();
    ctx.ellipse(63 + side * 8, y + 6, 6, 18, side * 0.35, 0, Math.PI * 2);
    ctx.fill();
  }
  // The tassel.
  ctx.strokeStyle = '#d8b75a';
  ctx.lineWidth = 3;
  for (let i = 0; i < 7; i++) {
    ctx.beginPath();
    ctx.moveTo(62, 44);
    ctx.lineTo(62 + rng.range(-22, 22), rng.range(4, 26));
    ctx.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  cornTex = t;
  return t;
}

/** A ribbed pumpkin, wider than tall, with its stem; the instance colour picks its orange. */
export function pumpkinGeometry(): THREE.BufferGeometry {
  const body = new THREE.SphereGeometry(0.45, 18, 10);
  const p = body.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const z = p.getZ(i);
    // Ten ribs: the surface sinks between them.
    const k = 1 - 0.07 * (0.5 - 0.5 * Math.cos(Math.atan2(z, x) * 10));
    p.setXYZ(i, x * k, p.getY(i) * 0.7 + 0.31, z * k);
  }
  body.computeVertexNormals();
  const b = new ModelBuilder();
  b.add('body', body, 0xffffff);
  b.add('stem', cyl(0.035, 0.05, 0.14, 6, 0, 0.6, 0).rotateZ(0.15), 0x4f5a26);
  return b.build('pumpkin');
}

/** Headstone shapes: tablets with a round, a pointed and a shouldered head, a low slant, a cross, an obelisk; the epitaph stones have their own, the last. */
export const HEADSTONE_SHAPES = 7;

/** Inscriptions: this many names, then the epitaphs (headstoneLetters). */
export const HEADSTONE_NAMES = 8;
const LETTER_COLS = 4;
const LETTER_ROWS = 5;

/** A tablet of outline `head` over straight sides, w m wide, its arrises worn round, from y0 up; its face is lettered. */
function tablet(b: ModelBuilder, w: number, y0: number, side: number, thick: number, head: (s: THREE.Shape, h: number) => void, stone: number): void {
  const h = w / 2;
  const s = new THREE.Shape();
  s.moveTo(-h, y0);
  s.lineTo(h, y0);
  s.lineTo(h, side);
  head(s, h);
  s.lineTo(-h, y0);
  const bevel = 0.014;
  const g = new THREE.ExtrudeGeometry(s, { depth: thick - 2 * bevel, bevelEnabled: true, bevelSize: 0, bevelOffset: -bevel, bevelThickness: bevel, bevelSegments: 1, curveSegments: 5 });
  g.translate(0, 0, -thick / 2 + bevel);
  const top = new THREE.Box3().setFromBufferAttribute(g.getAttribute('position') as THREE.BufferAttribute).max.y;
  const [pos, nrm, uv] = [g.getAttribute('position'), g.getAttribute('normal'), g.getAttribute('uv')];
  // The lettered field: a square on the face, under the head.
  const [low, size] = [y0 + (top - y0) * 0.24, Math.min(w * 0.94, (top - y0) * 0.74)];
  for (let i = 0; i < pos.count; i++) {
    if (nrm.getZ(i) > 0.9) uv.setXY(i, pos.getX(i) / size + 0.5, (pos.getY(i) - low) / size);
    else uv.setXY(i, -9.5, -9.5);
  }
  b.add('slab', g, stone);
}

const unlettered = (g: THREE.BufferGeometry): THREE.BufferGeometry => {
  const uv = g.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) uv.setXY(i, -9.5, -9.5);
  return g;
};

/** A headstone of `shape`, its face to +z, inside its collider's 0.7 x 0.25 x 1.1 m. It is white but for the epitaph stones: the instance has the stone's colour. */
export function headstoneGeometry(shape: number): THREE.BufferGeometry {
  const b = new ModelBuilder();
  const stone = 0xffffff;
  const block = (part: string, w: number, h: number, d: number, y: number, shade = 1, color = stone) => b.add(part, unlettered(box(w, h, d, 0, y + h / 2, 0)), color, shade);
  switch (shape) {
    case 0:
      block('base', 0.68, 0.11, 0.25, 0, 0.85);
      tablet(b, 0.56, 0.1, 0.72, 0.1, (s, h) => s.absarc(0, 0.72, h, 0, Math.PI, false), stone);
      break;
    case 1:
      block('base', 0.62, 0.09, 0.24, 0, 0.85);
      tablet(b, 0.5, 0.08, 0.68, 0.11, (s, h) => {
        s.quadraticCurveTo(h * 0.95, 0.9, 0, 1.06);
        s.quadraticCurveTo(-h * 0.95, 0.9, -h, 0.68);
      }, stone);
      break;
    case 2:
      // Shoulders and a low round head: the commonest of the old ones, set straight in the ground.
      tablet(b, 0.6, -0.05, 0.62, 0.09, (s, h) => {
        s.quadraticCurveTo(h, 0.7, h * 0.72, 0.7);
        s.absarc(0, 0.66, h * 0.72, 0.18, Math.PI - 0.18, false);
        s.lineTo(-h * 0.72, 0.7);
        s.quadraticCurveTo(-h, 0.7, -h, 0.62);
      }, stone);
      break;
    case 3: {
      // A low die with a slanted face on a wide base.
      block('base', 0.7, 0.13, 0.25, 0, 0.85);
      tablet(b, 0.62, 0.12, 0.6, 0.17, (s, h) => {
        s.quadraticCurveTo(h * 0.5, 0.68, 0, 0.68);
        s.quadraticCurveTo(-h * 0.5, 0.68, -h, 0.6);
      }, stone);
      break;
    }
    case 4:
      block('step', 0.68, 0.12, 0.25, 0, 0.85);
      block('step', 0.5, 0.12, 0.21, 0.12, 0.92);
      block('post', 0.13, 0.84, 0.1, 0.24);
      block('arm', 0.5, 0.12, 0.098, 0.76);
      for (const [x, y] of [[-0.25, 0.82], [0.25, 0.82], [0, 1.07]] as const) b.add('bud', unlettered(new THREE.CylinderGeometry(0.075, 0.075, 0.1, 8).rotateX(Math.PI / 2).translate(x, y, 0)), stone);
      break;
    case 5:
      block('base', 0.5, 0.12, 0.25, 0, 0.85);
      block('die', 0.34, 0.26, 0.21, 0.12, 0.95);
      block('cap', 0.4, 0.04, 0.24, 0.38);
      b.add('shaft', unlettered(cyl(0.085, 0.125, 0.58, 4, 0, 0.42, 0).rotateY(Math.PI / 4)), stone);
      b.add('tip', unlettered(new THREE.ConeGeometry(0.085, 0.1, 4).rotateY(Math.PI / 4).translate(0, 1.05, 0)), stone);
      break;
    default:
      // An epitaph stone: polished dark granite on a rough plinth, broad enough to read.
      block('plinth', 0.7, 0.14, 0.25, 0, 1, 0x6d6e6c);
      tablet(b, 0.66, 0.14, 0.88, 0.13, (s, h) => {
        s.quadraticCurveTo(h * 0.5, 1.04, 0, 1.04);
        s.quadraticCurveTo(-h * 0.5, 1.04, -h, 0.88);
      }, 0x2b2d31);
      break;
  }
  return b.build(`headstone-${shape}`);
}

/** Names of nobody: the families of an old seaside town. */
const NAMES: ReadonlyArray<readonly [string, string, string]> = [
  ['ADA MAE COLLIER', '1871 - 1938', 'AT REST'],
  ['CAPT. ELIAS THORNE', '1849 - 1917', 'HOME FROM THE SEA'],
  ['ROSA DELUCA', '1890 - 1966', 'BELOVED MOTHER'],
  ['JOHN P. WHITLOCK', '1902 - 1944', 'GONE BUT NOT FORGOTTEN'],
  ['HARRIET & AMOS BELL', '1868 - 1931', 'TOGETHER'],
  ['THOMAS J. ORTEGA', '1911 - 1979', 'A GOOD NEIGHBOR'],
  ['LITTLE MAY', '1903 - 1908', 'OUR LAMB'],
  ['WALTER H. PRUITT', '1880 - 1952', 'ASLEEP'],
];

/** What is cut in the stones: a mask, the names in its first two rows and the epitaphs after them. */
export function headstoneLetters(epitaphs: readonly string[]): THREE.Texture {
  const cell = 256;
  const [c, ctx] = canvas(LETTER_COLS * cell, LETTER_ROWS * cell);
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.fillStyle = ctx.strokeStyle = '#fff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const line = (text: string, x: number, y: number, px: number, wide = 214): void => {
    ctx.font = `700 ${px}px Georgia, "Times New Roman", serif`;
    ctx.fillText(text, x, y, wide);
  };
  NAMES.forEach(([name, years, words], i) => {
    const [x, y] = [(i % LETTER_COLS) * cell + cell / 2, Math.floor(i / LETTER_COLS) * cell];
    // A cross or a wreath at the head.
    ctx.lineWidth = 5;
    ctx.beginPath();
    if (i % 2) {
      ctx.moveTo(x, y + 16);
      ctx.lineTo(x, y + 62);
      ctx.moveTo(x - 15, y + 31);
      ctx.lineTo(x + 15, y + 31);
    } else ctx.arc(x, y + 38, 20, 0.6, 5.7);
    ctx.stroke();
    line('IN MEMORY OF', x, y + 84, 17);
    line(name, x, y + 118, 29);
    line(years, x, y + 158, 25);
    ctx.fillRect(x - 50, y + 180, 100, 2.5);
    line(words, x, y + 204, 18);
  });
  epitaphs.slice(0, LETTER_COLS * LETTER_ROWS - HEADSTONE_NAMES).forEach((text, i) => {
    const k = HEADSTONE_NAMES + i;
    const [x, y] = [(k % LETTER_COLS) * cell + cell / 2, Math.floor(k / LETTER_COLS) * cell];
    // As few letters to a line as lets the stone hold it all.
    const lines: string[] = [];
    const room = text.length > 44 ? 15 : 12;
    for (const word of text.split(' ')) {
      const last = lines.length - 1;
      if (last >= 0 && lines[last]!.length + 1 + word.length <= room) lines[last] += ` ${word}`;
      else lines.push(word);
    }
    const px = Math.min(34, 210 / lines.length);
    lines.forEach((l, j) => line(l, x, y + cell / 2 + (j - (lines.length - 1) / 2) * px * 1.16, px));
  });
  return toTexture(c, false, false);
}

/** Cuts the letters of each instance's cell (`aCell`) into its face: dark and lit from above in stone, `gilt` pale in polished granite. */
export function lettered(mat: THREE.MeshStandardMaterial, letters: THREE.Texture, gilt: boolean): THREE.MeshStandardMaterial {
  const prev = mat.onBeforeCompile.bind(mat);
  const key = mat.customProgramCacheKey.bind(mat);
  mat.onBeforeCompile = (shader, renderer) => {
    prev(shader, renderer);
    shader.uniforms.uLetters = { value: letters };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aCell;\nflat varying float vCell;\nvarying vec2 vFace;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvCell = aCell;\nvFace = uv;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nflat varying float vCell;\nvarying vec2 vFace;\nuniform sampler2D uLetters;')
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
{
  vec2 grid = vec2( ${LETTER_COLS.toFixed(1)}, ${LETTER_ROWS.toFixed(1)} );
  float cell = floor( vCell + 0.5 );
  vec2 at = vec2( mod( cell, grid.x ), grid.y - 1.0 - floor( cell / grid.x + 0.01 ) );
  vec2 inside = step( vec2( 0.0 ), vFace ) * step( vFace, vec2( 1.0 ) );
  vec2 q = clamp( vFace, 0.012, 0.988 );
  vec2 dx = dFdx( vFace ) / grid;
  vec2 dy = dFdy( vFace ) / grid;
  float cut = inside.x * inside.y * textureGrad( uLetters, ( at + q ) / grid, dx, dy ).r;
  float above = inside.x * inside.y * textureGrad( uLetters, ( at + q + vec2( 0.0, 0.012 ) ) / grid, dx, dy ).r;
${gilt ? '  diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.52, 0.5, 0.45 ), cut * 0.9 );\n  roughnessFactor = mix( roughnessFactor, 0.8, cut );' : '  diffuseColor.rgb *= 1.0 - 0.62 * cut + 0.35 * clamp( above - cut, 0.0, 1.0 );'}
}`);
  };
  mat.customProgramCacheKey = () => `${key()}|gta7-letters-${gilt}`;
  return mat;
}
