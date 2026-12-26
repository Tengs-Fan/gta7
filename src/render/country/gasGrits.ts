// The drive-through repair bay at Gas & Grits. The forecourt stencil and the pressed-metal crowns over both
// entrances share a spanner die. Both signs and the canopy go in Dry Creek's batch, the stencil in the road paint.

import * as THREE from 'three';
import { Rng } from '../../core/rng';
import { SERVICE_PAD } from '../../world/country/gasGrits';
import type { TownAnchors } from '../../world/country/places';
import { bar, box, cyl, ModelBuilder } from '../furniture';
import { GeoBuilder, type RGB } from '../geo';
import { block, sweep } from '../shapeKit';
import type { Camera, CountryView } from './index';
import { DIRT_Y, type PlacePieces, type PlacesKit } from './kit';
import { boxC, face, tri, type V } from './parts';

type Point = readonly [number, number];
type Ctx = CanvasRenderingContext2D;
const WHITE: RGB = [1, 1, 1];
const STEEL: RGB = [0.09, 0.125, 0.14];
const UP: V = [0, 1, 0];
const { minX, maxX, minZ, maxZ } = SERVICE_PAD;
const CX = (minX + maxX) / 2;
const CZ = (minZ + maxZ) / 2;

// Unit-radius stamp, clockwise from the open jaw to the ring end. The hexagonal socket knocks out the middle.
function diagonal(shape: Point[]): Point[] {
  return shape.map(([x, y]) => [(x - y) * Math.SQRT1_2, (x + y) * Math.SQRT1_2]);
}
const TOOL = diagonal([
  [-0.16, -0.76], [-0.16, -0.51], [0, -0.41], [0.16, -0.51], [0.16, -0.76],
  [0.29, -0.65], [0.34, -0.48], [0.28, -0.32], [0.12, -0.21], [0.105, 0.39],
  [0.21, 0.47], [0.24, 0.61], [0.16, 0.76], [0, 0.81], [-0.16, 0.76], [-0.24, 0.61],
  [-0.21, 0.47], [-0.105, 0.39], [-0.12, -0.21], [-0.28, -0.32], [-0.34, -0.48], [-0.29, -0.65],
]);
const EYE = diagonal([[0, 0.48], [0.1, 0.54], [0.1, 0.66], [0, 0.72], [-0.1, 0.66], [-0.1, 0.54]]);
const vectors = (points: Point[]) => points.map(([u, v]) => new THREE.Vector2(u, v));

function spanner(g: GeoBuilder, stamp: (point: Point) => V, normal: V): void {
  const points = [...TOOL, ...EYE].map(stamp);
  for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(vectors(TOOL), [vectors(EYE)])) {
    tri(g, points[a], points[b], points[c], normal, WHITE);
  }
}

/** In the highway's worn yellow paint, with its depth bias over the gravel's own offset. The outside of the
 * dashed box is the stop test. Both ends open, with paired chevrons visible out from under the canopy. */
export function serviceMarkings(g: GeoBuilder): void {
  const y = DIRT_Y + 0.004;
  const bar = (x0: number, z0: number, x1: number, z1: number) => g.flat(x0, z0, x1, z1, y, { kind: 'unit' });
  const stroke = 0.24;
  const dash = (maxZ - minZ - 4 * 0.40) / 5;
  for (const s of [-1, 1]) {
    const x = s < 0 ? minX : maxX - stroke;
    for (let i = 0; i < 5; i++) {
      const z = minZ + i * (dash + 0.40);
      bar(x, z, x + stroke, z + dash);
    }
    const edge = s < 0 ? minZ : maxZ;
    const z = s < 0 ? minZ : maxZ - stroke;
    bar(minX + stroke, z, minX + 1.46, z + stroke);
    bar(maxX - 1.46, z, maxX - stroke, z + stroke);
    for (const step of [0.45, 2.15]) for (const d of [-1, 1]) {
      const tip = edge + s * step;
      const wing = CX + d * 1.76;
      face(g, [CX, y, tip], [wing, y, tip + s * 1.1], [wing, y, tip + s * 1.64], [CX, y, tip + s * 0.54], UP, WHITE);
    }
  }

  const stamp = ([u, v]: Point): V => [CX + 2.06 * u, y, CZ + 2.58 * v];
  spanner(g, stamp, UP);
  // Four gaps in the rim for the stencil bridges.
  const rim = (i: number, r: number) => stamp([r * Math.cos(i * Math.PI / 16), r * Math.sin(i * Math.PI / 16)]);
  for (let i = 0; i < 32; i++) if (i % 8 !== 0) face(g, rim(i, 1), rim(i + 1, 1), rim(i + 1, 0.915), rim(i, 0.915), UP, WHITE);
}

/** Soft falloff under the two pairs of fluorescent strips. Multiply the ground's own colour by the extra light,
 * keeping the stencil, shadows and grain on wet nights. One local draw, no light sources or texture samples. */
export function serviceSpill(view: Pick<CountryView, 'add'>): (night: number, camera: Camera) => void {
  const floor = new THREE.PlaneGeometry(32, 22, 24, 16).rotateX(-Math.PI / 2);
  const pos = floor.getAttribute('position');
  const rgb = new THREE.BufferAttribute(new Float32Array(pos.count * 3), 3);
  const fall = (distance: number) => Math.max(0, 1 - distance * distance) ** 2;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    const k = (fall((x + 5.7) / 9.5) + fall((x - 5.7) / 9.5)) * fall(Math.max(0, Math.abs(z) - 2.8) / 8.2);
    rgb.setXYZ(i, k, 0.97 * k, 0.82 * k);
  }
  floor.setAttribute('color', rgb);
  floor.translate(CX, DIRT_Y + 0.022, CZ);
  const light = new THREE.MeshBasicMaterial({
    visible: false, vertexColors: true, transparent: true, depthWrite: false, fog: false, toneMapped: false,
    blending: THREE.CustomBlending, blendSrc: THREE.DstColorFactor, blendDst: THREE.OneFactor,
    blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
  });
  view.add(floor, light, { name: 'dry-creek-spill', receive: false, split: false });
  return (night, camera) => {
    const distance2 = (camera.x - CX) ** 2 + (camera.z - CZ) ** 2;
    const k = night * (1 - THREE.MathUtils.smoothstep(distance2, 46 ** 2, 105 ** 2));
    light.visible = k > 0.001;
    light.color.setScalar(2.35 * k);
  };
}

/** The whole dispenser, both hoses and the dial faces included, belongs to the one breakable pump instance.
 * Origin at ground level, standing on the 16 cm island. The working faces point along local ±z. */
export function pumpGeometry(): THREE.BufferGeometry {
  const b = new ModelBuilder();
  const enamel = 0xc5261e, chrome = 0xb8b9af, rubber = 0x19191b, navy = 0x102735, cream = 0xffedd0;
  const dial = (r: number, depth: number, segments = 20) => cyl(r, r, depth, segments).rotateX(Math.PI / 2).translate(0, 1.47, -depth / 2);
  b.add('plinth', box(0.79, 0.23, 0.60, 0, 0.115), 0x444542);
  b.add('step', box(0.73, 0.08, 0.54, 0, 0.27), 0x94201a);
  b.add('cabinet', box(0.65, 0.79, 0.45, 0, 0.69), enamel);
  b.add('seam', box(0.596, 0.64, 0.46, 0, 0.671), 0x75221d);
  b.add('door', box(0.576, 0.62, 0.474, 0, 0.671), 0xdb3121);
  for (const y of [0.435, 0.475, 0.515]) b.add('louvre', box(0.38, 0.014, 0.486, 0, y), 0x68201b);
  b.add('head', block(0.75, 0.87, 0.49, 0, 1.45, 0, 4.6, 20), enamel);
  b.add('band', box(0.72, 0.055, 0.51, 0, 1.056), chrome);
  b.add('porcelain', block(0.665, 0.712, 0.512, 0, 1.452, 0, 4.5, 20), cream);
  b.add('rim', dial(0.203, 0.535), 0x89877b);
  b.add('display', dial(0.181, 0.551), navy);
  b.add('hub', dial(0.022, 0.57, 8), chrome);
  b.add('register', box(0.30, 0.09, 0.524, 0, 1.188), navy);
  const marks = new GeoBuilder(false), pointer = new GeoBuilder(false), wings = new GeoBuilder(false), ink = new GeoBuilder(false);
  for (const s of [-1, 1]) {
    const normal: V = [0, 0, s];
    const xy = (x: number, y: number, z: number): V => [x * s, y, z * s];
    const tick = (a: number, r: number) => xy(Math.sin(a) * r, 1.47 + Math.cos(a) * r, 0.278);
    for (let i = -5; i <= 5; i++) {
      const a = i * 0.43, r = i % 2 === 0 ? 0.139 : 0.115;
      face(marks, tick(a - 0.05, r), tick(a + 0.05, r), tick(a + 0.05, 0.16), tick(a - 0.05, 0.16), normal, WHITE);
    }
    tri(pointer, xy(-0.009, 1.455, 0.28), xy(0.009, 1.485, 0.28), xy(-0.117, 1.407, 0.28), normal, WHITE);
    // Five mechanical rollers, reset to zero.
    for (let i = -2; i <= 2; i++) {
      const x = 0.053 * i;
      const rect = (g: GeoBuilder, w: number, h: number, z: number) => face(g,
        xy(x - w, 1.188 - h, z), xy(x + w, 1.188 - h, z), xy(x + w, 1.188 + h, z), xy(x - w, 1.188 + h, z), normal, WHITE);
      rect(marks, 0.022, 0.031, 0.264);
      rect(ink, 0.013, 0.022, 0.266);
      rect(marks, 0.006, 0.014, 0.268);
    }
    spanner(marks, ([u, v]) => xy(-0.065 + u * 0.171, 0.754 - v * 0.171, 0.24), normal);
    for (const d of [-1, 1]) for (let i = 0; i < 3; i++) {
      const x = d * (0.31 - i * 0.027), y = 1.523 - 0.046 * i;
      face(wings, xy(0.215 * d, y, 0.259), xy(x, y + 0.017, 0.259), xy(x - 0.014 * d, y - 0.012, 0.259), xy(0.215 * d, y - 0.021, 0.259), normal, WHITE);
    }
    // Slits in both side covers, above the hose coupling.
    for (const y of [1.395, 1.45, 1.505, 1.56]) {
      face(ink, xy(0.376, y, -0.136), xy(0.376, y, 0.136), xy(0.376, y + 0.017, 0.136), xy(0.376, y + 0.017, -0.136), [s, 0, 0], WHITE);
    }
    const at = (x: number, y: number, z: number) => new THREE.Vector3(...xy(x, y, z));
    b.add('holster', box(0.132, 0.17, 0.054, s * 0.215, 0.906, s * 0.25), rubber);
    b.add('nozzle', bar(at(0.20, 0.617, 0.325), at(0.214, 0.838, 0.281), 0.033, 7), 0xe7971d);
    b.add('spout', bar(at(0.213, 0.827, 0.285), at(0.217, 0.928, 0.245), 0.038, 7), chrome);
    b.add('guard', sweep([at(0.20, 0.668, 0.32), at(0.127, 0.7, 0.307), at(0.128, 0.8, 0.286), at(0.216, 0.84, 0.276)], 0.011, 5, { segments: 5, caps: false }), rubber);
    b.add('coupling', bar(at(0.331, 1.265, 0), at(0.364, 1.183, 0), 0.037, 7), chrome);
    b.add('hose', sweep([at(0.35, 1.23, 0), at(0.364, 1.18, 0), at(0.371, 0.72, 0.02), at(0.366, 0.439, 0.141),
      at(0.30, 0.351, 0.312), at(0.214, 0.42, 0.338), at(0.20, 0.638, 0.321)], 0.018, 5, { segments: 22, caps: false }), rubber);
  }
  b.add('marks', marks.build(), cream);
  b.add('ink', ink.build(), navy);
  b.add('needle', pointer.build(), 0xff8237);
  b.add('wings', wings.build(), enamel);
  return b.build('pump');
}

const INK = '#123048';
const IVORY = '#fff4cf';
const GOLD = '#ffbf31';
const RED = '#be2421';
const BADGE_X = 760;
const BADGE_Y = 104;

function label(ctx: Ctx, word: string, x: number, y: number, w: number, h: number, glow: boolean): void {
  ctx.save();
  ctx.font = '400 96px Anton, Impact, "Arial Black", sans-serif';
  ctx.textAlign = 'center';
  const text = ctx.measureText(word);
  ctx.translate(x, y);
  ctx.scale(w / text.width, h / (text.actualBoundingBoxAscent + text.actualBoundingBoxDescent));
  const baseline = (text.actualBoundingBoxAscent - text.actualBoundingBoxDescent) / 2;
  if (!glow) {
    ctx.fillStyle = '#060f20';
    ctx.fillText(word, 2, baseline + 4);
  }
  ctx.fillStyle = IVORY;
  ctx.fillText(word, 0, baseline);
  ctx.restore();
}

/** Reuse the fascia's 96 rows and the fluorescent panels' 48, including their quarter-resolution glow map. */
function enamel(kit: PlacesKit, strength: number): (row: number) => number {
  const [bottom, top] = kit.atlas.band(144, (ctx) => {
    const glow = ctx.canvas !== kit.atlas.canvas;
    const path = (points: Point[]) => {
      ctx.moveTo(...points[0]);
      for (const point of points.slice(1)) ctx.lineTo(...point);
      ctx.closePath();
    };
    const fill = (colour: string, points: Point[]) => {
      ctx.beginPath();
      path(points);
      ctx.fillStyle = colour;
      ctx.fill();
    };
    ctx.fillStyle = glow ? '#000' : INK;
    ctx.fillRect(0, 0, 1024, 144);
    if (glow) ctx.globalAlpha = strength;
    else {
      ctx.fillStyle = RED;
      ctx.fillRect(614, 0, 410, 64);
      ctx.strokeStyle = '#b8874b';
      ctx.lineWidth = 2;
      ctx.strokeRect(16, 20, 578, 104);
      ctx.fillStyle = '#a4a49c';
      for (const x of [24, 586]) for (const y of [28, 116]) ctx.fillRect(x - 2, y - 2, 4, 4);
    }
    label(ctx, 'REPAIRS', 305, 71, 380, 80, glow);
    label(ctx, 'GAS & GRITS', 820, 31, 232, 32, glow);
    // Centre lane arrows, pinstripes on the red fascia and three swept feathers either side of the badge.
    for (const s of [-1, 1]) {
      ctx.save();
      ctx.translate(305 + 238 * s, 72);
      fill(GOLD, [[-12, -40], [12, -40], [12, -5], [35, -5], [0, 39], [-35, -5], [-12, -5]]);
      ctx.restore();
      ctx.save();
      ctx.translate(820, 32);
      ctx.scale(s, 1);
      for (const y of [-6, 3]) fill(IVORY, [[124, y], [182, y], [179, y + 4], [124, y + 4]]);
      ctx.restore();
      ctx.save();
      ctx.translate(BADGE_X, BADGE_Y);
      ctx.scale(s, 1);
      for (let k = 0; k < 3; k++) {
        const end = 124 - k * 24;
        const y = -15 + k * 12;
        fill(k === 1 ? IVORY : GOLD, [[33, y], [end, y - 4], [end - 8, y + 5], [33, y + 7]]);
      }
      ctx.restore();
    }
    ctx.save();
    ctx.translate(BADGE_X, BADGE_Y);
    ctx.strokeStyle = GOLD;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, 29, 0, Math.PI * 2);
    ctx.stroke();
    ctx.scale(29, 29);
    ctx.beginPath();
    path(TOOL);
    path(EYE);
    ctx.fillStyle = IVORY;
    ctx.fill('evenodd');
    ctx.restore();
    if (!glow) {
      // Diagonal guards on the four post feet. Flakes off the lettering as well as the baked enamel.
      for (const y of [70, 92, 114]) fill('#eab639', [[905, y], [935, y + 13], [935, y + 24], [905, y + 11]]);
      const rng = new Rng(0x67175);
      ctx.fillStyle = '#3f231e45';
      for (let i = 0; i < 360; i++) ctx.fillRect(rng.range(0, 935), rng.range(0, 141), rng.range(1, 4), rng.range(0.5, 2));
    }
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#fff6df';
    ctx.fillRect(958, 80, 56, 48);
  }, true);
  return (row) => top - (top - bottom) * row / 144;
}

/** A double-skinned metal badge with the three steps cut into the silhouette as well as the paint. */
function crown(p: PlacePieces, x: number, y: number, z: number, s: number, v: (row: number) => number): void {
  const outline: Point[] = [
    [-25, -19], [-16, -28], [0, -32], [16, -28], [25, -19], [132, -24], [119, -8], [106, -8], [95, 6],
    [82, 6], [72, 20], [25, 19], [16, 28], [0, 32], [-16, 28], [-25, 19], [-72, 20], [-82, 6],
    [-95, 6], [-106, -8], [-119, -8], [-132, -24],
  ];
  const layer = (depth: number) => outline.map(([u, v]): V => [x + s * u * 0.02, y - v * 0.02, z - s * depth]);
  const front = layer(0), back = layer(0.17);
  const uv = outline.map(([a, b]) => [(BADGE_X + a) / 1024, v(BADGE_Y + b)]);
  for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(vectors(outline), [])) {
    p.painted.tri(...front[c], ...front[b], ...front[a], [...uv[c], ...uv[b], ...uv[a]], WHITE);
    tri(p.plain, back[a], back[b], back[c], [0, 0, -s], STEEL);
  }
  for (let i = 0; i < outline.length; i++) {
    const j = (i + 1) % outline.length;
    p.plain.quad(...front[i], ...front[j], ...back[j], ...back[i], [0, 0, 1, 0, 1, 1, 0, 1], STEEL);
  }
}

export function gasGrits(kit: PlacesKit, p: PlacePieces, town: TownAnchors, strength: number): void {
  const { canopy: c, canopyY: [y0, y1] } = town;
  const v = enamel(kit, strength);
  const brand: [number, number] = [v(56), v(8)];
  const panel: [number, number] = [v(132), v(12)];
  const { plain } = p;
  boxC(plain, c.minX, y0, c.minZ, c.maxX, y1, c.maxZ, [0.91, 0.88, 0.8], true);
  for (const s of [-1, 1]) {
    const edge = s < 0 ? c.minZ : c.maxZ;
    const yaw = s < 0 ? Math.PI : 0;
    for (const flank of [-1, 1]) {
      kit.board(p, brand, 8.8, y1 - y0 - 0.09, CX + flank * 8.6, (y0 + y1) / 2, edge + s * 0.018, yaw, 628 / 1024, 1012 / 1024);
    }
    // Both housings stand proud of the soffit, so their undersides stay clear of the white slab.
    boxC(plain, CX - 4.36, y0 - 0.03, edge - 0.27, CX + 4.36, y0 + 1.76, edge + 0.27, STEEL, true);
    kit.board(p, panel, 8.58, 1.66, CX, y0 + 0.88, edge + s * 0.29, yaw, 8 / 1024, 602 / 1024);
    crown(p, CX, y0 + 2.33, edge + s * 0.21, s, v);

    // Keep the short signs at the street end so the west one clears the diner's silhouette sooner.
    // Crop off the arrows here so only the two lane entrances point down.
    const x = s < 0 ? c.minX : c.maxX;
    const joint = c.maxZ - 5.6;
    kit.board(p, brand, joint - c.minZ, y1 - y0 - 0.09, x + s * 0.018, (y0 + y1) / 2, (c.minZ + joint) / 2, s * Math.PI / 2, 628 / 1024, 1012 / 1024);
    boxC(plain, x - 0.18, y0 - 0.03, joint, x + 0.18, y0 + 1.76, c.maxZ + 0.04, STEEL, true);
    kit.board(p, panel, 5.48, 1.66, x + s * 0.20, y0 + 0.88, (joint + c.maxZ) / 2, s * Math.PI / 2, 106 / 1024, 504 / 1024);
  }

  // Keep all hardware on the existing posts or up against the soffit.
  for (const x of [-796, -784]) {
    for (const z of [-284, -296]) {
      boxC(plain, x - 0.2, 0, z - 0.2, x + 0.2, y0, z + 0.2, [0.64, 0.043, 0.024]);
      for (let k = 0; k < 4; k++) {
        const yaw = k * Math.PI / 2;
        kit.board(p, [v(136), v(73)], 0.40, 0.94, x + 0.207 * Math.sin(yaw), 0.71, z + 0.207 * Math.cos(yaw), yaw, 906 / 1024, 934 / 1024);
      }
      boxC(plain, x - 0.22, 0.16, z - 0.22, x + 0.22, 0.26, z + 0.22, STEEL);
      boxC(plain, x - 0.22, 1.15, z - 0.22, x + 0.22, 1.23, z + 0.22, STEEL, true);
      boxC(plain, x - 0.27, y0 - 0.15, z - 0.27, x + 0.27, y0 - 0.06, z + 0.27, STEEL, true);
      boxC(plain, x - 0.39, y0 - 0.06, z - 0.39, x + 0.39, y0 + 0.01, z + 0.39, [0.32, 0.31, 0.27], true);
    }
    for (const side of [-1, 1]) {
      const u = x + side * 1.22;
      boxC(plain, u - 0.27, y0 - 0.04, c.minZ + 0.38, u + 0.27, y0 + 0.01, c.maxZ - 0.38, STEEL, true);
      for (const dz of [-3.23, 3.23]) {
        const a = CZ + dz - 3.04, b = CZ + dz + 3.04, y = y0 - 0.05;
        face(p.painted, [u - 0.20, y, a], [u + 0.20, y, a], [u + 0.20, y, b], [u - 0.20, y, b], [0, -1, 0], WHITE,
          [0.955, v(96), 0.97, v(96), 0.97, v(112), 0.955, v(112)]);
      }
    }
  }
}
