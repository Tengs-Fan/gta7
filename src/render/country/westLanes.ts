// Southbank lanes carry deliveries between the storefronts. The tar, tree
// wells and loading marks all sit flush with the pavement collision plane.
import * as THREE from 'three';
import { Rng } from '../../core/rng';
import { CURB_H } from '../../world/constants';
import { IDENTITY, localX, localZ } from '../../world/frame';
import { LOADING_YARDS } from '../../world/country/southPlaces';
import { WEST_ALLEYS, WEST_BUILDINGS, WEST_STREET_TREES, westFrontage } from '../../world/country/westBlocks';
import { rectRange, setGroundAttribute, type GroundRange } from '../city/surfaces';
import { GeoBuilder, type RGB } from '../geo';
import { canvas, toTexture } from '../textures/misc';
import { sides } from './burrardTowers';
import type { CountryView } from './index';
import { face, type V } from './parts';

const TAR = CURB_H + 0.011;
const UP: V = [0, 1, 0];
const WHITE: RGB = [1, 1, 1];
const WIDTH = 1024, BAND = 312, HEIGHT = BAND * 3 + 208;
const UTILITY = BAND * 3;
type Brush = CanvasRenderingContext2D;

// Three neighbouring walls each carry one panel of the market mural.
function mural(c: Brush, panel: number) {
  const rng = new Rng(9722 + panel);
  const navy = '#102d3b', tide = '#127078', surf = '#87cac0', foam = '#ffebcf', red = '#fa6540', gold = '#ffbb59';
  const path = (color: string, ...p: number[]) => {
    c.fillStyle = color;
    c.beginPath();
    c.moveTo(p[0]!, p[1]!);
    for (let i = 2; i < p.length; i += 2) c.lineTo(p[i]!, p[i + 1]!);
    c.fill();
  };
  const disk = (x: number, y: number, r: number, col: string) => {
    c.fillStyle = col; c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill();
  };
  c.fillStyle = [red, surf, navy][panel]!;
  c.fillRect(0, 0, WIDTH, BAND);
  const x = [723, 292, 668][panel]!;
  disk(x, 151, 127, panel === 0 ? gold : panel === 1 ? red : foam);
  for (let i = 0; i < 21; i++) {
    const y = rng.range(15, 136), u = rng.range(-10, 1012);
    c.fillStyle = panel === 0 ? '#ffcc778c' : '#ffefd480';
    c.fillRect(u, y, rng.range(18, 105), rng.range(1.6, 4.5));
  }
  if (panel === 0) {
    // The line of the Crown. Flat snowfields split like woodcuts.
    for (const [u, top, half] of [[357, 88, 327], [625, 60, 218], [850, 140, 285], [114, 30, 303]] as const) {
      path(navy, u - half, 245, u, top, u + half, 246);
      path(tide, u - half, 245, u, top, u - 41, top + 81, u - 7, top + 73, u + 80, 245);
      path(foam, u - half * 0.56, top + (245 - top) * 0.56, u, top, u + half * 0.43, top + (246 - top) * 0.43,
        u + 18, top + 31, u + 35, top + 58, u - 32, top + 38, u - 70, top + 80, u - 61, top + 49);
    }
  } else if (panel === 1) {
    // The rail viaduct, right down to the last narrow gap over the water.
    for (let u = 55; u < 1050; u += 81) {
      path(navy, u - 62, 215, u, 122, u + 12, 122, u + 74, 215, u + 52, 215, u + 5, 144, u - 42, 215);
    }
    c.fillStyle = navy;
    c.fillRect(0, 112, WIDTH, 15);
    for (let u = 385; u < 1000; u += 129) {
      path(navy, u, 110, u + 23, 72, u + 113, 72, u + 121, 110);
      c.fillStyle = foam; c.fillRect(u + 22, 82, 77, 11);
      c.fillStyle = red; c.fillRect(u + 7, 100, 112, 6);
    }
  } else {
    // Fishing skiffs with their sails up under a moon.
    for (const [u, top, ink] of [[538, 51, red], [225, 104, foam], [858, 62, gold]] as const) {
      path(ink, u - 125, 182, u - 6, top, u - 6, 175);
      path(ink, u + 6, 173, u + 4, top + 24, u + 104, 197);
      path(tide, u - 141, 186, u + 121, 202, u + 87, 236, u - 87, 229);
    }
  }
  // Light through shallow waves, offset from one another between panels.
  for (let j = 0; j < 8; j++) {
    const y = 223 + j * 14;
    c.fillStyle = [navy, tide, surf, gold, navy, surf, tide, navy][j]!;
    c.beginPath();
    c.moveTo(0, y);
    for (let s = 0; s < 1056; s += 8) c.lineTo(s, y + 12 * Math.sin(s * 0.022 + j * 0.61 + panel * 2));
    c.lineTo(1040, BAND); c.lineTo(0, BAND); c.fill();
  }
  for (let i = 0; i < 6; i++) {
    const s = rng.range(50, 975), y = rng.range(24, 79), r = rng.range(9, 31);
    path(panel === 2 ? foam : navy, s - r, y - 8, s - 5, y - 6, s, y, s + 8, y - 4, s + r, y - 5, s, y + 5);
  }
}

function laneSheet(): THREE.Texture {
  const [sheet, c] = canvas(WIDTH, HEIGHT);
  const rng = new Rng(16515);
  for (let k = 0; k < 3; k++) {
    c.save(); c.translate(0, k * BAND);
    c.beginPath(); c.rect(0, 0, WIDTH, BAND); c.clip();
    mural(c, k);
    // The blockwork and the little runs of paint go over the design.
    for (let v = 0; v < BAND; v += 14) {
      c.fillStyle = 'rgba(43,30,26,0.23)'; c.fillRect(0, v, WIDTH, 1.5);
      for (let x = (v % 28 ? 31 : 0); x < WIDTH; x += 62) c.fillRect(x, v, 1, 14);
    }
    for (let i = 0; i < 670; i++) {
      c.fillStyle = i % 2 ? '#faf1db20' : '#0b192b22';
      c.fillRect(rng.range(0, WIDTH), rng.range(0, BAND), rng.range(0.5, 3), rng.range(0.5, 18));
    }
    c.restore();
  }
  c.translate(0, UTILITY);
  // Cast tree surround, drain, two different lids and a well-worn stripe.
  c.fillStyle = '#343639'; c.fillRect(0, 0, WIDTH, 208);
  c.fillStyle = '#66503b'; c.fillRect(13, 13, 182, 182);
  for (let k = 0; k < 780; k++) {
    c.fillStyle = rng.pick(['#987348', '#795633', '#57412b', '#433024']);
    c.fillRect(rng.range(14, 189), rng.range(14, 189), rng.range(2, 6), rng.range(1, 8));
  }
  c.strokeStyle = '#7d7761'; c.lineWidth = 2; c.strokeRect(9, 9, 190, 190);
  c.fillStyle = '#796954'; c.fillRect(220, 7, 172, 194);
  for (let x = 229; x < 390; x += 18) {
    c.fillStyle = '#1c201e'; c.fillRect(x, 17, 11, 174);
    c.fillStyle = '#948369'; c.fillRect(x + 11, 17, 2, 174);
  }
  c.fillStyle = '#665846'; c.fillRect(226, 99, 160, 9);
  for (const x of [506, 714]) {
    c.fillStyle = '#636364'; c.fillRect(x - 94, 10, 188, 188);
    c.beginPath(); c.arc(x, 104, 87, 0, Math.PI * 2);
    c.fillStyle = '#373638'; c.fill(); c.stroke();
    c.save(); c.clip();
    c.fillStyle = '#5e5650';
    for (let u = -90; u <= 90; u += 18) {
      for (let v = 18; v < 212; v += 17) c.fillRect(x + u, v, x === 506 ? 12 : 6, 8);
    }
    c.fillStyle = '#343438'; c.fillRect(x - 86, 82, 172, 44);
    c.textAlign = 'center'; c.fillStyle = '#c6b59d'; c.font = '27px Anton, sans-serif';
    c.fillText(x === 506 ? 'SOUTHBANK' : 'HYDRO', x, 115, 147);
    c.restore();
  }
  c.fillStyle = '#d8a043'; c.fillRect(826, 0, 198, 208);
  for (let k = 0; k < 290; k++) {
    c.fillStyle = '#4839237a';
    c.fillRect(rng.range(826, 1024), rng.range(0, 208), rng.range(1, 6), rng.range(1, 13));
  }
  return toTexture(sheet, true, false);
}


function detail(g: GeoBuilder) {
  const plate = (a: number, b: number, x: number, z: number, w: number, d: number, y: number, slant = 0) => {
    const u = a / WIDTH, s = b / WIDTH, l = 7 / HEIGHT, h = 201 / HEIGHT;
    g.quad(x - w, y, z + d + slant, x + w, y, z + d - slant,
      x + w, y, z - d - slant, x - w, y, z - d + slant, [u, l, s, l, s, h, u, h]);
  };
  for (const { x, z } of WEST_STREET_TREES) plate(2, 206, x, z, 0.64, 0.64, CURB_H + 0.009);
  g.stand(IDENTITY);
  for (const [k, r] of WEST_ALLEYS.entries()) {
    const east = r.maxX - r.minX > r.maxZ - r.minZ;
    const long = east ? r.maxX - r.minX : r.maxZ - r.minZ, short = east ? r.maxZ - r.minZ : r.maxX - r.minX;
    const x = (r.minX + r.maxX) / 2, z = (r.minZ + r.maxZ) / 2;
    const y = TAR + 0.007;
    for (const end of [-1, 1]) {
      const at = (u: number, d: number): [number, number] => east ? [x + end * u, z + end * d] : [x - end * d, z + end * u];
      const far = long / 2;
      plate(212, 400, ...at(far - 1.5, 0.24), 0.28, 0.35, y);
      plate(212, 400, ...at(far - 1.5, -0.48), 0.28, 0.35, y);
      const start = end < 0 ? 406 : 614;
      plate(start, start + 200, ...at(far * 0.49, (k % 3 - 1) * 0.45), 0.4, 0.4, y);
      // Faded jamb markings at the two ends, with a short hatched apron.
      const edge = short / 2 - 0.38;
      for (const side of [-1, 1]) {
        plate(836, 1016, ...at(far - 2.3, side * edge), east ? 2.2 : 0.055, east ? 0.055 : 2.2, y);
        for (let i = 0; i < 3; i++) {
          const [a, b] = at(far - 0.77 - i * 0.8, side * (edge + 0.52));
          plate(836, 1016, a, b, east ? 0.06 : 0.4, east ? 0.4 : 0.072, y, east ? 0 : side * 0.25);
        }
      }
    }
    g.stand(r.frame);
  }
  // From the market towards Blue Hour. The three long walls separated by
  // the drainpipes turn the view to the mountains, then the docks and sea.
  const route = westFrontage('mural', 'W').slice(0, 3);
  for (const [i, b] of route.entries()) {
    const s = sides(b)[1]!;
    const p = (u: number, y: number): V => {
      const [x, z] = s.at(u, 0.013);
      return [x, y, z];
    };
    const a = 1 - ((i + 1) * BAND - 3) / HEIGHT, h = 1 - (i * BAND + 3) / HEIGHT;
    face(g, p(0, 0.56), p(s.len, 0.56), p(s.len, 4.74), p(0, 4.74), [1, 0, 0], WHITE,
      [0.003, a, 0.997, a, 0.997, h, 0.003, h]);
  }
}

/** Occlusion tight under shop windows fading to nothing across the walk.
 * The same curve underneath each rear wall grounds its service door. */
function footing(view: CountryView): void {
  const [strip, c] = canvas(2, 64);
  for (let i = 0; i < 64; i++) {
    c.fillStyle = 'rgba(21,19,20,' + (i / 63) ** 2.6 + ')';
    c.fillRect(0, i, 2, 1);
  }
  const map = toTexture(strip, true, false);
  view.city.kitTextures.push(map);
  const g = new GeoBuilder();
  for (const b of WEST_BUILDINGS) {
    const front = ['S', 'E', 'N', 'W'].indexOf(b.front);
    for (const [i, s] of sides(b).entries()) {
      const rear = i === (front + 2) % 4;
      if (i !== front && !rear && ['S', 'E', 'N', 'W'][i] !== b.corner) continue;
      const y = (rear ? TAR : CURB_H) + 0.002;
      const d = rear ? 1.65 : 1.08;
      const p = (u: number, v: number): V => {
        const [x, z] = s.at(u, v);
        return [x, y, z];
      };
      face(g, p(0, 0), p(s.len, 0), p(s.len, d), p(0, d), UP, WHITE);
    }
    g.stand(b.frame);
  }
  const shade = new THREE.MeshBasicMaterial({ map, transparent: true, opacity: 0.53, depthWrite: false, polygonOffset: true,
    polygonOffsetFactor: -1 });
  view.add(g.build(), shade, { name: 'southbank-footings', split: false, receive: false });
}

export function buildWestLanes(view: CountryView): void {
  const g = new GeoBuilder(), ground = view.city.ground;
  const ranges = WEST_ALLEYS.map((r): GroundRange => {
    const east = r.maxX - r.minX > r.maxZ - r.minZ;
    const u = east ? 0 : 1.45, v = east ? 1.45 : 0;
    const rect = [r.minX - u, r.minZ - v, r.maxX + u, r.maxZ + v] as const;
    const start = g.vertexCount;
    g.flat(...rect, TAR, { kind: 'world', scale: ground.tile('lot') });
    g.stand(r.frame);
    const range = rectRange(start, g.vertexCount, rect);
    if (r.frame === IDENTITY) return range;
    return { ...range, fill: (x, y, z, out) => range.fill(localX(r.frame, x, z), y, localZ(r.frame, x, z), out) };
  });
  for (const r of LOADING_YARDS) {
    const start = g.vertexCount;
    const rect = [r.minX, r.minZ, r.maxX, r.maxZ] as const;
    g.flat(...rect, TAR, { kind: 'world', scale: ground.tile('lot') });
    ranges.push(rectRange(start, g.vertexCount, rect));
  }
  const wet = view.city.wet;
  const asphalt = ground.patch(wet.patch(ground.material('lot')), 'lot');
  view.add(setGroundAttribute(g.build(), ranges), asphalt, { name: 'southbank-lanes', split: false });
  const map = laneSheet();
  view.city.kitTextures.push(map);
  const paint = new GeoBuilder();
  detail(paint);
  view.add(paint.build(), wet.patch(new THREE.MeshStandardMaterial({ map, roughness: 0.84 })), { name: 'southbank-paint', split: false });
  footing(view);
}
