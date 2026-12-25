// Kiln Point's old repair sheds. Daylight falls through sloping roofs onto a row
// of workbenches. At night the individual panes and the lettering stay lit.
import * as THREE from 'three';
import { Rng } from '../../core/rng';
import { CURB_H } from '../../world/constants';
import { WORKSHOPS } from '../../world/country/inlet';
import { tube } from '../city/parks';
import { prism } from '../city/rooftops';
import { GeoBuilder, scaleRgb, type RGB } from '../geo';
import { canvas, noise, toTexture } from '../textures/misc';
import type { CountryView } from './index';
import { Atlas, boxC, face, tri, type V } from './parts';

const FRAME: RGB = [0.042, 0.072, 0.081];
const ZINC: RGB = [0.23, 0.27, 0.26];
const LINTEL: RGB = [0.48, 0.44, 0.35];
const OXIDE: RGB = [0.5, 0.107, 0.041];
const WHITE: RGB = [1, 1, 1];
const ENAMEL: RGB[] = [OXIDE, [0.68, 0.23, 0.045], [0.022, 0.24, 0.26], [0.37, 0.078, 0.087], [0.095, 0.133, 0.22]];
const BRICK: RGB[] = [[0.7, 0.44, 0.32], [0.96, 0.56, 0.39], [0.68, 0.66, 0.56], [0.54, 0.37, 0.31], [0.54, 0.67, 0.7]];
const LETTERS = ['#faaa5b', '#f7da8e', '#77ead4', '#ffb186', '#9fe2fa'];
const SUBTITLE = ['CERAMICS', 'FURNACE 02', 'LETTERPRESS', 'CLAY STUDIO', 'LIVE ROOM', 'BOAT BUILDERS', 'CANVAS', 'SHIP REPAIR', 'PADDLE CLUB'];

function brickSheet(): THREE.Texture {
  const [c, ctx] = canvas(512, 512);
  const rng = new Rng(5336);
  ctx.fillStyle = '#a29688';
  ctx.fillRect(0, 0, 512, 512);
  for (let row = 0; row < 32; row++) {
    const y = 16 * row;
    for (let x = row % 2 ? -16 : 0; x < 512; x += 32) {
      const k = rng.int(150, 227);
      ctx.fillStyle = `rgb(${k},${k - 19},${k - 33})`;
      ctx.fillRect(x, y, 30.5, 14.7);
      ctx.fillStyle = '#fff5dc27';
      ctx.fillRect(x + 1, y, 29.5, 1.8);
      ctx.fillStyle = '#190f0880';
      ctx.fillRect(x, y + 13.1, 30.5, 1.6);
      for (let j = 0; j < 5; j++) ctx.fillRect(x + rng.next() * 27, y + rng.next() * 13, rng.range(0.7, 2), 1);
    }
  }
  noise(ctx, c.width, c.height, rng, 21);
  return toTexture(c);
}

type Band = readonly [number, number];
const uv = ([lo, hi]: Band, repeat = 1) => [0.003, lo + 0.001, repeat - 0.003, lo + 0.001, repeat - 0.003, hi - 0.001, 0.003, hi - 0.001];

// The mullions also cut the glow pass. Draw the shop behind them just once for
// each trade, into small atlas bands shared by all the windows down the block.
function windows(atlas: Atlas, kind: 'pottery' | 'glass' | 'roof'): Band {
  return atlas.band(480, ctx => {
    const rng = new Rng(29);
    const lit = ctx.canvas.width < 1024;
    const cold = kind === 'roof';
    const bg = ctx.createLinearGradient(0, 0, 0, 480);
    bg.addColorStop(0, cold ? '#41636f' : '#342e2b');
    bg.addColorStop(0.28, cold ? '#83959b' : '#a77950');
    bg.addColorStop(0.8, cold ? '#4e6872' : '#78533d');
    bg.addColorStop(1, '#252e34');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 1024, 480);
    if (!cold) {
      for (const x of [220, 765]) {
        ctx.fillStyle = '#261e19';
        ctx.fillRect(x - 3, 0, 6, 84);
        const glow = ctx.createRadialGradient(x, 103, 0, x, 123, 207);
        glow.addColorStop(0, '#ffebc2');
        glow.addColorStop(1, '#ffc36800');
        ctx.fillStyle = glow;
        ctx.fillRect(x - 216, 0, 432, 368);
        ctx.fillStyle = '#fff4df';
        ctx.fillRect(x - 49, 87, 98, 12);
        ctx.fillStyle = '#3a3734';
        ctx.beginPath();
        ctx.moveTo(x - 67, 88);
        ctx.lineTo(x - 22, 56);
        ctx.lineTo(x + 22, 56);
        ctx.lineTo(x + 67, 88);
        ctx.fill();
      }
      for (const y of [225, 364]) {
        ctx.fillStyle = '#2e2521';
        ctx.fillRect(0, y, 1024, 13);
        for (let x = 26; x < 1030; x += rng.int(53, 92)) {
          const w = rng.int(14, 27);
          const top = y - rng.int(47, 108);
          const glass = kind === 'glass';
          const glaze = ctx.createLinearGradient(x - w, top, x + w, top);
          glaze.addColorStop(0, '#231e20');
          glaze.addColorStop(0.34, rng.pick(glass ? ['#389697', '#517a88', '#e0b158'] : ['#b45e46', '#dbc092', '#8f7255']));
          glaze.addColorStop(1, '#473434');
          ctx.fillStyle = glaze;
          ctx.beginPath();
          const neck = w * (glass ? 0.28 : 0.64);
          ctx.moveTo(x - neck, top);
          ctx.lineTo(x + neck, top);
          for (const sign of [1, -1]) {
            if (sign > 0) ctx.bezierCurveTo(x + neck * 0.45, y - 36, x + w * 1.5, y - 41, x + w * 0.8, y);
            else {
              ctx.lineTo(x - w * 0.8, y);
              ctx.bezierCurveTo(x - w * 1.5, y - 41, x - neck * 0.45, y - 36, x - neck, top);
            }
          }
          ctx.fill();
          ctx.fillStyle = '#f3d6ac75';
          ctx.fillRect(x - neck, top, neck * 2, 4);
        }
      }
    }
    // Glass catches the sky in broken patches. The inside lights stop at the frame.
    const cols = cold ? 12 : 6, rows = cold ? 4 : 3;
    const w = 1024 / cols, h = 480 / rows;
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
      ctx.fillStyle = lit ? 'rgba(5,8,12,' + rng.range(cold ? 0.68 : 0.19, 0.91) + ')' : 'rgba(141,186,209,' + rng.range(0.04, 0.27) + ')';
      ctx.fillRect(i * w, j * h, w, h);
      ctx.strokeStyle = lit ? '#000000' : '#172227';
      ctx.lineWidth = cold ? 11 : 8;
      ctx.strokeRect(i * w, j * h, w, h);
      ctx.fillStyle = lit ? '#000' : '#405056';
      ctx.fillRect(i * w, j * h + h - 5, w, 3);
    }
  }, true);
}

function rollingDoor(atlas: Atlas): Band {
  return atlas.band(768, ctx => {
    ctx.fillStyle = '#b6bdbd';
    ctx.fillRect(0, 0, 1024, 768);
    const rng = new Rng(90);
    for (let y = 0; y < 768; y += 16) {
      ctx.fillStyle = '#545a60';
      ctx.fillRect(0, y, 1024, 3);
      ctx.fillStyle = '#f2efe5';
      ctx.fillRect(0, y + 3, 1024, 2);
    }
    for (let i = 0; i < 560; i++) {
      ctx.fillStyle = rng.chance(0.45) ? '#452a2010' : '#4a272118';
      const y = rng.next() ** 0.45 * 768;
      ctx.fillRect(rng.next() * 1024, y, rng.range(0.8, 13), rng.next() * 162);
    }
    for (let j = 0; j < 4; j++) {
      const x = 68 + j * 234;
      ctx.fillStyle = '#342d30';
      ctx.fillRect(x, 225, 180, 76);
      ctx.fillStyle = '#4e6369';
      ctx.fillRect(x + 6, 231, 168, 47);
      ctx.fillStyle = '#93a3a3';
      ctx.fillRect(x + 6, 231, 168, 13);
    }
    for (const x of [0, 972]) {
      ctx.fillStyle = '#413d36';
      ctx.fillRect(x, 0, 52, 768);
      for (let y = 10; y < 768; y += 63) {
        ctx.fillStyle = '#b59b69';
        ctx.beginPath();
        ctx.moveTo(x, y); ctx.lineTo(x + 52, y - 24);
        ctx.lineTo(x + 52, y + 7); ctx.lineTo(x, y + 31); ctx.fill();
      }
    }
  });
}

export function buildWorkshops(view: CountryView): void {
  const stone = new GeoBuilder(true), metal = new GeoBuilder(true), glass = new GeoBuilder(true);
  const atlas = new Atlas(4096);
  const panels = [windows(atlas, 'pottery'), windows(atlas, 'glass')];
  const sky = windows(atlas, 'roof');
  const door = rollingDoor(atlas);
  const shop = WORKSHOPS.map((b, i) => atlas.band(192, ctx => {
    const lit = ctx.canvas.width < 1024;
    const tint = LETTERS[i % LETTERS.length]!;
    ctx.fillStyle = lit ? '#030303' : '#19272a';
    ctx.fillRect(0, 0, 1024, 192);
    ctx.strokeStyle = tint;
    ctx.lineWidth = 5;
    ctx.strokeRect(9, 9, 1006, 174);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = '115px Anton, Impact, sans-serif';
    ctx.fillStyle = tint;
    ctx.fillText(b.name, 36, 101, 658);
    ctx.fillRect(740, 30, 4, 132);
    ctx.textAlign = 'center';
    ctx.font = '700 64px Rajdhani, sans-serif';
    ctx.fillText('Nº 0' + (i + 1), 878, 69);
    ctx.fillStyle = '#fae7c9';
    ctx.font = '700 34px Rajdhani, sans-serif';
    ctx.fillText(SUBTITLE[i]!, 878, 131, 212);
  }, true));
  const steel = (ax: number, ay: number, az: number, bx: number, by: number, bz: number, c = FRAME) =>
    boxC(metal, ax, ay, az, bx, by, bz, c, true);

  WORKSHOPS.forEach((b, id) => {
    const { minX: l, maxX: r, minZ: n, maxZ: s, height: h, bays } = b;
    const pitch = (r - l) / bays;
    const paint = ENAMEL[id % ENAMEL.length]!;
    const brick = BRICK[id % BRICK.length]!;
    const top = h + 2;
    const sign = b.south ? 1 : -1;
    const front = sign > 0 ? s : n;
    const room = panels[id % panels.length]!;
    const rng = new Rng(7911 + id);
    // Weathered brick shell and cast stone water table.
    stone.box(l, 0, n, r, h, s, { top: false, color: brick, uv: { kind: 'world', scale: 4 } });
    boxC(metal, l - 0.09, 0, n - 0.09, r + 0.09, 0.57, s + 0.09, ZINC);
    steel(l - 0.24, h - 0.32, n - 0.24, r + 0.24, h + 0.04, s + 0.24, FRAME);
    const pitchColour = scaleRgb(ZINC, rng.range(0.54, 1.08));
    for (let j = 0; j < bays; j++) {
      const a = l + j * pitch;
      const b = a + pitch;
      const crest = b - 1.4;
      // The tall sides of the saw teeth face east over Keel Street.
      face(metal, [a, h, n], [crest, top, n], [crest, top, s], [a, h, s], [0, 1, 0], pitchColour);
      face(glass, [b, h, s], [b, h, n], [crest, top, n], [crest, top, s], [1, 1, 0], WHITE, uv(sky, Math.round((s - n) / 6)));
      steel(crest - 0.16, top - 0.03, n - 0.2, crest + 0.16, top + 0.13, s + 0.2, LINTEL);
      for (const [z, dir] of [[n, -1], [s, 1]] as const) {
        tri(metal, [a, h, z], [crest, top, z], [b, h, z], [0, 0, dir], pitchColour);
        tube(metal, [a, h, z], [crest, top, z], 0.13, 0.13, 4, paint);
      }
      for (let z = n + 1; z < s; z += 3.6) {
        tube(metal, [a, h + 0.025, z], [crest, top + 0.025, z], 0.04, 0.04, 4, FRAME);
        tube(metal, [crest, top + 0.03, z], [b, h + 0.03, z], 0.07, 0.07, 4, FRAME);
      }
    }
    for (const z of [n, s]) {
      const d = z === s ? 1 : -1;
      const at = (x: number, y: number, off: number): V => [x, y, z + d * off];
      const panel = (x: number, w: number, lo: number, hi: number, band: Band, c = WHITE, off = 0.118) => {
        const a = x - d * w / 2, b = x + d * w / 2;
        face(glass, at(a, lo, off), at(b, lo, off), at(b, hi, off), at(a, hi, off), [0, 0, d], c, uv(band));
      };
      for (let j = 0; j <= bays; j++) {
        const x = l + j * pitch;
        const postX = Math.max(l + 0.23, Math.min(r - 0.23, x));
        steel(postX - 0.21, 0.16, z - 0.22, postX + 0.21, h, z + 0.22, paint);
        if (!j) continue;
        const cx = x - pitch / 2;
        const loading = (j === 1 && z === front) || (j === bays && z !== front);
        if (loading) {
          const w = Math.min(7.2, pitch - 1.8);
          panel(cx, w, CURB_H, 4.55, door, id % 2 ? [0.62, 0.7, 0.74] : [0.6, 0.51, 0.43]);
          steel(cx - w / 2 - 0.23, 4.54, z - 0.25, cx + w / 2 + 0.23, 4.9, z + 0.25, ZINC);
        } else {
          const width = pitch * 0.374;
          for (const j of [-1, 1]) {
            const x = cx + j * pitch * 0.216;
            panel(x, width, 1.12, 4.29, room);
            steel(x - width / 2 - 0.12, 1.01, z - 0.23, x + width / 2 + 0.12, 1.17, z + 0.23, LINTEL);
            steel(x - width / 2 - 0.12, 4.26, z - 0.22, x + width / 2 + 0.12, 4.5, z + 0.22, ZINC);
          }
        }
        if (h > 8.1) panel(cx, pitch - 1.8, h - 2.6, h - 0.82, sky);
        if (z === front) {
          steel(cx - pitch * 0.43, 4.94, Math.min(z, z + d * 1.95), cx + pitch * 0.43, 5.15, Math.max(z, z + d * 1.95), paint);
          for (const t of [-0.39, 0.39]) {
            const x = cx + t * pitch;
            tube(metal, at(x, 5.06, 1.78), at(x, 6.35, 0.06), 0.06, 0.06, 6, ZINC);
          }
        }
      }
      if (z !== front) continue;
      const x = (l + r) / 2;
      const w = Math.min(14.4, (r - l) * 0.39);
      const y = h - 0.83;
      steel(x - w / 2 - 0.07, y, z - 0.43, x + w / 2 + 0.07, y + w * 0.1875, z + 0.43, FRAME);
      panel(x, w, y, y + w * 0.1875, shop[id]!, WHITE, 0.46);
      view.city.overhangs.add(l, Math.min(z, z + d * 1.95), r, Math.max(z, z + d * 1.95), 4.94);
    }
    for (const x of [l, r]) {
      const d = x === r ? 1 : -1;
      const count = Math.max(3, Math.round((s - n) / 7.5));
      const width = (s - n) / count;
      for (let i = 0; i < count; i++) {
        const z = n + width * (i + 0.5);
        const a = z + width * d * 0.36, b = z - width * d * 0.36;
        const x0 = x + 0.064 * d;
        const y = h - 3.9;
        face(glass, [x0, y, a], [x0, y, b], [x0, h - 1, b], [x0, h - 1, a], [d, 0, 0], WHITE, uv(sky));
        steel(x - 0.14, y - 0.15, Math.min(a, b), x + 0.14, y, Math.max(a, b), LINTEL);
        const p = z - width * 0.5 + 0.12;
        steel(x - 0.14, 0.21, p - 0.12, x + 0.14, h, p + 0.12, FRAME);
      }
      // Old vents, small ducts and caps set back from the wall.
      const px = x - 3.9 * d;
      for (let i = 0; i < 3; i++) {
        const z = n + 3.6 + 2.8 * i;
        const height = top + rng.range(0.9, 3.2);
        prism(metal, px, z, 0.41, 0.34, h, height, 8, ZINC);
        prism(metal, px, z, 0.46, 0.46, height - 0.42, height - 0.28, 8, FRAME);
        prism(metal, px, z, 0.58, 0.38, height + 0.05, height + 0.22, 8, paint);
      }
    }
  });

  const brick = brickSheet();
  const panelsMap = atlas.texture(), glow = atlas.texture(true);
  panelsMap.wrapS = glow.wrapS = THREE.RepeatWrapping;
  view.city.kitTextures.push(brick, panelsMap);
  const windowsMat = new THREE.MeshStandardMaterial({ map: panelsMap, emissiveMap: glow, emissive: 0xffedce, vertexColors: true, roughness: 0.48, emissiveIntensity: 0 });
  view.city.materials.facadeWalls.push(windowsMat);
  view.add(stone.build(), new THREE.MeshStandardMaterial({ map: brick, vertexColors: true, roughness: 0.91 }), { name: 'kiln-brick', split: false, shadow: true });
  view.add(metal.build(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.67, metalness: 0.28 }), { name: 'kiln-iron', shadow: true });
  view.add(glass.build(), windowsMat, { name: 'kiln-windows', split: false });
}
