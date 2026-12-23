// The docks' shipping containers: a 40 ft box with its corner castings, forklift pockets, doors with locking rods, and a skin
// worked out in the shader from where on the box a pixel lies and which box it is: the walls' corrugation, faded and mended
// paint, rust off a scan, the line's name and the box's number. PropsView places and instances them (props.ts
// buildContainers), one material and one draw a cell, as the plain boxes were.

import * as THREE from 'three';
import { landScan } from '../country/land';
import { GeoBuilder, type RGB } from '../geo';
import { face, type V } from '../setPieceModels';
import { canvas, toTexture } from '../textures/misc';
import { BOX_SHEET_UV, DOCK_LIGHT, dockNight, type DockLight } from './dockLight';
import { CONTAINER } from './dockPlan';

export { CONTAINER };

/** What a face is, for the skin: walls and roof are ribbed, castings have their hole, the sill its forklift pockets. */
const PART = { side: 0, door: 1, end: 2, roof: 3, frame: 4, casting: 5, sill: 6, steel: 7, rubber: 8 } as const;
type Part = keyof typeof PART;
type Way = 'x' | 'X' | 'y' | 'Y' | 'z' | 'Z';

const [HX, HZ, H] = [CONTAINER.wid / 2, CONTAINER.len / 2, CONTAINER.h];
const FULL: RGB = [1, 1, 1];
/** The frame stands this far inside the castings, the walls this far inside the frame. */
const IN = 0.004;
const WALL_IN = 0.045;

/** Each way a face can look: its normal and the direction its u runs, to the right as one looks at it. */
const WAYS: Readonly<Record<Way, { out: V; along: V }>> = {
  x: { out: [-1, 0, 0], along: [0, 0, 1] },
  X: { out: [1, 0, 0], along: [0, 0, -1] },
  z: { out: [0, 0, -1], along: [-1, 0, 0] },
  Z: { out: [0, 0, 1], along: [1, 0, 0] },
  y: { out: [0, -1, 0], along: [0, 0, 1] },
  Y: { out: [0, 1, 0], along: [0, 0, 1] },
};

class Boxes {
  private readonly g = new GeoBuilder(true);
  private readonly skin: number[] = [];

  /** The face of the block (x0..z1) that looks `way`; its uv in metres over the container's own side (a casting's 0 to 1 over itself). */
  side(way: Way, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, part: Part, color: RGB): void {
    const before = this.g.vertexCount;
    const { out, along } = WAYS[way];
    const flat = way === 'y' || way === 'Y';
    const px = way === 'x' ? x0 : x1;
    const pz = way === 'z' ? z0 : z1;
    const py = way === 'y' ? y0 : y1;
    const at: V[] = flat ? [[x0, py, z0], [x1, py, z0], [x1, py, z1], [x0, py, z1]]
      : way === 'x' || way === 'X' ? [[px, y0, z0], [px, y0, z1], [px, y1, z1], [px, y1, z0]]
        : [[x0, y0, pz], [x1, y0, pz], [x1, y1, pz], [x0, y1, pz]];
    const own = part === 'casting';
    const uv = at.flatMap(([x, y, z]): [number, number] => {
      if (own) return flat ? [(x - x0) / (x1 - x0), (z - z0) / (z1 - z0)] : [way === 'x' || way === 'X' ? (z - z0) / (z1 - z0) : (x - x0) / (x1 - x0), (y - y0) / (y1 - y0)];
      return [flat ? z + HZ : way === 'x' ? z + HZ : way === 'X' ? HZ - z : way === 'Z' ? x + HX : HX - x, flat ? x + HX : y];
    });
    face(this.g, at[0]!, at[1]!, at[2]!, at[3]!, out, color, uv);
    for (let k = before; k < this.g.vertexCount; k++) this.skin.push(...along, PART[part]);
  }

  block(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, part: Part, color: RGB = FULL, skip = ''): void {
    for (const way of ['x', 'X', 'y', 'Y', 'z', 'Z'] as const) if (!skip.includes(way)) this.side(way, x0, y0, z0, x1, y1, z1, part, color);
  }

  build(): THREE.BufferGeometry {
    const geo = this.g.build();
    geo.setAttribute('aSkin', new THREE.Float32BufferAttribute(this.skin, 4));
    return geo;
  }
}

/** The box, its foot's middle at the origin, its length along z, its doors at +z; inside its collider everywhere. About 640 triangles. */
export function containerGeometry(): THREE.BufferGeometry {
  const g = new Boxes();
  // Corner castings, and between them the posts and rails.
  const [cx, cz, ch] = [0.162, 0.178, 0.118];
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const [x0, x1] = sx < 0 ? [-HX, -HX + cx] : [HX - cx, HX];
    const [z0, z1] = sz < 0 ? [-HZ, -HZ + cz] : [HZ - cz, HZ];
    g.block(x0, 0, z0, x1, ch, z1, 'casting', FULL, 'y');
    g.block(x0, H - ch, z0, x1, H, z1, 'casting');
    const [px0, px1] = sx < 0 ? [-HX + IN, -HX + 0.15] : [HX - 0.15, HX - IN];
    const [pz0, pz1] = sz < 0 ? [-HZ + IN, -HZ + 0.13] : [HZ - 0.13, HZ - IN];
    g.block(px0, ch, pz0, px1, H - ch, pz1, 'frame', FULL, 'yY');
  }
  for (const s of [-1, 1]) {
    const [x0, x1] = s < 0 ? [-HX + IN, -HX + 0.1] : [HX - 0.1, HX - IN];
    g.block(x0, H - 0.12, -HZ + cz, x1, H, HZ - cz, 'frame', FULL, 'zZ');
    g.block(x0, 0, -HZ + cz, x1, 0.16, HZ - cz, 'sill', FULL, 'zZy');
    const [z0, z1] = s < 0 ? [-HZ + IN, -HZ + 0.1] : [HZ - 0.1, HZ - IN];
    g.block(-HX + cx, H - 0.14, z0, HX - cx, H, z1, 'frame', FULL, 'xX');
    g.block(-HX + cx, 0, z0, HX - cx, 0.16, z1, 'frame', FULL, 'xXy');
  }
  // The walls, set back in the frame, the roof, and a floor that keeps the sun from shining through.
  g.side('y', -HX + 0.1, 0.14, -HZ + 0.1, HX - 0.1, 0, HZ - 0.1, 'frame', FULL);
  g.side('x', -HX + WALL_IN, 0.16, -HZ + 0.13, 0, H - 0.12, HZ - 0.13, 'side', FULL);
  g.side('X', 0, 0.16, -HZ + 0.13, HX - WALL_IN, H - 0.12, HZ - 0.13, 'side', FULL);
  g.side('z', -HX + 0.15, 0.16, -HZ + WALL_IN, HX - 0.15, H - 0.14, 0, 'end', FULL);
  g.side('Y', -HX + 0.1, 0, -HZ + 0.1, HX - 0.1, H - 0.03, HZ - 0.1, 'roof', FULL);
  // The doors: two leaves in rubber gaskets, four rods with their cams, guides and handles, four hinges a side.
  const dz = HZ - 0.06;
  g.side('Z', -HX + 0.15, 0.16, 0, HX - 0.15, H - 0.14, dz, 'door', FULL);
  for (const [x0, x1, y0, y1] of [[-0.022, 0.022, 0.16, H - 0.14], [-HX + 0.15, -HX + 0.175, 0.16, H - 0.14], [HX - 0.175, HX - 0.15, 0.16, H - 0.14], [-HX + 0.15, HX - 0.15, 0.16, 0.185], [-HX + 0.15, HX - 0.15, H - 0.165, H - 0.14]] as const) {
    g.side('Z', x0, y0, 0, x1, y1, dz + 0.006, 'rubber', FULL);
  }
  for (const x of [-0.82, -0.27, 0.27, 0.82]) {
    const s = Math.sign(x);
    g.block(x - 0.017, 0.07, dz + 0.012, x + 0.017, H - 0.05, dz + 0.046, 'steel', FULL, 'zyY');
    for (const y of [0.05, H - 0.13]) g.block(x - 0.05, y, HZ - 0.05, x + 0.05, y + 0.08, HZ - IN / 2, 'steel', [0.8, 0.8, 0.8], 'z');
    for (const y of [0.45, 0.98, 1.62, 2.12]) g.block(x - 0.045, y, dz, x + 0.045, y + 0.07, dz + 0.05, 'steel', [0.85, 0.85, 0.85], 'z');
    // The handle, folded along the leaf toward the middle, in its catch.
    const y = Math.abs(x) > 0.5 ? 1.2 : 1.36;
    const reach = Math.abs(x) > 0.5 ? 0.46 : 0.2;
    const [h0, h1] = [x - s * reach, x].sort((a, b) => a - b) as [number, number];
    g.block(h0, y, dz + 0.02, h1, y + 0.035, dz + 0.052, 'steel', FULL, 'z');
    g.block(h0, y - 0.05, dz, h0 + 0.07, y + 0.09, dz + 0.03, 'steel', [0.7, 0.7, 0.7], 'z');
  }
  for (const s of [-1, 1]) for (const y of [0.32, 0.95, 1.6, 2.2]) {
    const [x0, x1] = s < 0 ? [-HX + 0.09, -HX + 0.24] : [HX - 0.24, HX - 0.09];
    g.block(x0, y, dz, x1, y + 0.1, HZ - 0.002, 'frame', [0.9, 0.9, 0.9], 'z');
  }
  const geo = g.build();
  geo.name = 'container';
  return geo;
}

/** The yard's paints for the layout's colours: what shipping lines paint their boxes, not what a toy box has. */
const PAINTS: Readonly<Record<number, number>> = {
  0xc0392b: 0x8c2f22, 0x2471a3: 0x1f4a72, 0x1e8449: 0x2c5e47, 0xd68910: 0xb8601f, 0x7d3c98: 0x54252a, 0x839192: 0x959b9a, 0xa04000: 0x6e3420,
};
export const containerPaint = (color: number): number => PAINTS[color] ?? color;

/** The lines whose boxes stand here. */
const LINES = ['AZURA LINE', 'MERIDIAN', 'HALCYON', 'KESTREL SEA', 'NORDVIK', 'PACIFIC CROWN', 'TRITON BAY', 'OSPREY'] as const;
const CODES = ['AZLU 482913 7   45G1', 'MRDU 730264 1   42G1', 'HLCY 118507 4   45G1', 'NVKU 905582 0   42G1'] as const;
const [MW, MH] = [2048, 1024];

let marks: THREE.CanvasTexture | null = null;

/** What is stencilled on them, white on black: the lines' names down the left half, on the right four numbers over two blocks of weights. */
function containerMarks(): THREE.Texture {
  if (marks) return marks;
  const [c, ctx] = canvas(MW, MH);
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, MW, MH);
  ctx.fillStyle = '#fff';
  ctx.textBaseline = 'middle';
  LINES.forEach((name, i) => {
    ctx.font = `${i % 3 === 2 ? 'italic ' : ''}${i % 2 ? '700' : '900'} 112px ${i % 4 === 3 ? 'Georgia, serif' : 'Arial, Helvetica, sans-serif'}`;
    // A device before some of the names.
    const y = i * 128 + 64;
    const x = i % 2 ? 140 : 14;
    if (i % 2) {
      ctx.beginPath();
      if (i % 4 === 1) ctx.arc(66, y, 46, 0.4, 5.2);
      else ctx.moveTo(16, y + 44);
      if (i % 4 === 3) for (const [a, b] of [[66, y - 46], [116, y + 44], [66, y + 18]] as const) ctx.lineTo(a, b);
      ctx.fill();
    }
    ctx.fillText(name, x, y + 4, 1024 - x - 14);
  });
  ctx.font = '700 84px Arial, Helvetica, sans-serif';
  CODES.forEach((code, i) => ctx.fillText(code, 1040, i * 128 + 64, 970));
  ctx.font = '600 40px Arial, Helvetica, sans-serif';
  [['MAX GROSS', '32,500 KG', '71,650 LB'], ['MAX GROSS', '30,480 KG', '67,200 LB']].forEach((first, k) => {
    const x = 1036 + k * 512;
    [first, ['TARE', k ? '3,740 KG' : '3,890 KG', k ? '8,250 LB' : '8,580 LB'], ['NET', k ? '26,740 KG' : '28,610 KG', k ? '58,950 LB' : '63,070 LB'], ['CU. CAP.', '67.7 CU.M', '2,390 CU.FT']].forEach(([name, kg, lb], j) => {
      ctx.fillText(name!, x, 540 + j * 112, 220);
      ctx.fillText(kg!, x + 240, 540 + j * 112, 250);
      ctx.fillText(lb!, x + 240, 584 + j * 112, 250);
    });
  });
  marks = toTexture(c, false, true);
  marks.anisotropy = 8;
  return marks;
}

const VERTEX = /* glsl */ `#include <begin_vertex>
{
  vBox = uv;
  vBoxPart = aSkin.w;
  mat3 bxM = mat3( 1.0 );
  vec3 bxAt = modelMatrix[ 3 ].xyz;
#ifdef USE_INSTANCING
  bxM = mat3( instanceMatrix );
  bxAt = instanceMatrix[ 3 ].xyz;
#endif
  vBoxT = normalMatrix * ( bxM * aSkin.xyz );
  vec3 bxN = floor( bxAt * 4.0 + 0.5 );
  float id = mod( dot( bxN, vec3( 7.0, 131.0, 57.0 ) ), 4093.0 );
  vBoxDice = fract( sin( ( id + 1.0 ) * vec4( 12.9898, 78.233, 37.719, 93.989 ) ) * 43758.5453 );
}`;

const PARS = /* glsl */ `
varying vec2 vBox;
varying float vBoxPart;
/** Four numbers of the box's own, the same all over it. */
flat varying vec4 vBoxDice;
varying vec3 vBoxT;
uniform sampler2D uBoxScan;
uniform sampler2D uBoxMarks;
uniform sampler2D uBoxLight;
uniform float uDockNight;
varying vec2 vBoxSheet;
/** How many times the scan and the sheet of marks can be halved. */
uniform vec2 uBoxLevels;
float bxSlope = 0.0;
float bxRough = 0.6;
float bxMetal = 0.0;
/** What is painted at p of the rectangle at \`a\`, \`size\` m, out of the sheet's \`cell\` (its foot's corner and its size); read only inside it. \`level\` is that of a sheet a metre wide. */
float bxMark( vec2 p, float level, vec2 a, vec2 size, vec4 cell ) {
  vec2 q = ( p - a ) / size;
  if ( min( q.x, q.y ) < 0.0 || max( q.x, q.y ) > 1.0 ) return 0.0;
  return textureLod( uBoxMarks, cell.xy + q * cell.zw, level + log2( cell.z / size.x ) - 0.4 ).r;
}`;

const SKIN = /* glsl */ `#include <color_fragment>
{
  float part = floor( vBoxPart + 0.5 );
  vec4 dice = vBoxDice;
  vec2 p = vBox;
  vec2 sp = p + floor( dice.xy * 40.0 ) * 0.73;
  bool wall = part < 0.5 || ( part > 1.5 && part < 2.5 );
  // At a level of our own: the runs are drawn out twenty times, which the card would filter in as many steps as it is allowed.
  vec2 pw = fwidth( p );
  float texels = 0.5 * log2( max( pw.x * pw.y, 1e-12 ) );
  float level = texels + uBoxLevels.x;
  float sheet = texels + uBoxLevels.y;
  float mid = textureLod( uBoxScan, sp / 1.9, level - 0.93 ).g;
  // The finest wear only as near as a pixel shows it, 25 m and less.
  float close = 1.0 - smoothstep( 0.018, 0.03, max( pw.x, pw.y ) );
  float fine = close > 0.0 ? mix( mid, textureLod( uBoxScan, sp.yx / 0.43, level + 1.22 ).r, close ) : mid;
  float run = wall ? textureLod( uBoxScan, vec2( sp.x / 1.1, sp.y * 0.045 ), level - 0.14 ).g : mid;
  bool door = part > 0.5 && part < 1.5;
  bool roof = part > 2.5 && part < 3.5;
  // The corrugation: crest, slope, trough, slope; across the doors broader and lying down. It fades where a pixel spans it.
  float pitch = door ? 0.46 : 0.278;
  float t = ( door ? p.y : p.x ) / pitch;
  float wide = fwidth( t );
  float ribbed = wall || door || roof ? 1.0 - smoothstep( 0.2, 0.5, wide ) : 0.0;
  t = fract( t );
  // The slopes' edges are no sharper than a pixel.
  float soft = 0.025 + 0.6 * min( wide, 0.2 );
  float down = smoothstep( 0.17 - soft, 0.17 + soft, t ) - smoothstep( 0.4 - soft, 0.4 + soft, t );
  float up = smoothstep( 0.67 - soft, 0.67 + soft, t ) - smoothstep( 0.9 - soft, 0.9 + soft, t );
  float deep = smoothstep( 0.2, 0.42, t ) - smoothstep( 0.65, 0.87, t );
  if ( ! door ) bxSlope = ( up - down ) * ribbed * ( roof ? 0.22 : 0.56 );
  // Paint: bleached and chalky by its years, mended in squares of a newer tone.
  vec3 paint = diffuseColor.rgb;
  float age = dice.z;
  float grey = dot( paint, vec3( 0.2126, 0.7152, 0.0722 ) );
  paint = mix( paint, vec3( grey * 1.25 + 0.035 ), 0.08 + 0.34 * age ) * ( 0.8 + 0.4 * mid );
  // Where a dent was cut out and a plate let in, once on some of the sides: rolled over by hand.
  vec2 sq = abs( p - vec2( 1.5 + 9.0 * dice.w, 0.55 + 1.2 * dice.x ) ) - vec2( 0.35 + 0.5 * dice.y, 0.28 + 0.3 * dice.w );
  float mended = ( 1.0 - smoothstep( -0.02, 0.03, max( sq.x, sq.y ) + 0.09 * ( fine - 0.5 ) ) ) * step( 0.55, dice.y ) * ( part < 0.5 ? 1.0 : 0.0 );
  paint *= mix( 1.0, 0.78, mended );
  // The line's name along the side and the box's number: worn with the paint, dark on a pale box.
  float mark = 0.0;
  if ( part < 0.5 ) {
    float line = floor( dice.x * 9.99 );
    if ( line < 8.0 ) mark = bxMark( p, sheet, vec2( 1.5, 0.72 ), vec2( 8.8, 1.1 ), vec4( 0.0, 1.0 - ( line + 1.0 ) / 8.0, 0.5, 0.125 ) );
    mark = max( mark, bxMark( p, sheet, vec2( 9.35, 2.05 ), vec2( 2.5, 0.31 ), vec4( 0.5, 1.0 - ( floor( dice.y * 3.99 ) + 1.0 ) / 8.0, 0.5, 0.125 ) ) );
  }
  if ( door ) {
    mark = bxMark( p, sheet, vec2( 1.3, 2.18 ), vec2( 0.95, 0.12 ), vec4( 0.5, 1.0 - ( floor( dice.y * 3.99 ) + 1.0 ) / 8.0, 0.5, 0.125 ) );
    mark = max( mark, bxMark( p, sheet, vec2( 1.55, 1.5 ), vec2( 0.44, 0.44 ), vec4( 0.5 + 0.25 * step( 0.5, dice.w ), 0.0, 0.25, 0.5 ) ) );
  }
  mark *= smoothstep( 0.22, 0.42, fine + 0.22 - 0.16 * age );
  paint = mix( paint, grey > 0.26 ? vec3( 0.045, 0.06, 0.09 ) : vec3( 0.62, 0.61, 0.57 ), mark * ( 0.92 - 0.35 * age ) );
  // Rust: at the foot, under the top rail and round the frame first; it runs down from where it starts.
  vec3 near = max( 1.0 - vec3( p.y, 2.6 - p.y, p.y ) * vec3( 0.95, 1.8, 1.35 ), 0.0 );
  near *= near * near;
  float edge = near.x * 0.55 + near.y * 0.32;
  if ( part > 3.5 && part < 6.5 ) edge = 0.42;
  if ( roof ) edge = 0.5;
  float rust = smoothstep( 0.0, 0.1, mid * 0.62 + fine * 0.38 + edge * 0.3 + ( run - 0.5 ) * 0.45 - 0.82 + 0.25 * age );
  float tear = smoothstep( 0.46, 0.66, run ) * ( 0.25 + 0.65 * age ) * ( wall ? 0.45 + 0.55 * smoothstep( 0.3, 2.3, p.y ) : 0.35 );
  vec3 oxide = mix( vec3( 0.07, 0.027, 0.014 ), vec3( 0.23, 0.092, 0.036 ), fine );
  if ( part > 6.5 ) {
    // Galvanised rods and catches; the gaskets.
    paint = part > 7.5 ? vec3( 0.018 ) : vec3( 0.4, 0.405, 0.4 ) * vColor.rgb * ( 0.7 + 0.6 * fine );
    rust *= part > 7.5 ? 0.0 : 0.8;
    tear = 0.0;
  }
  vec3 col = mix( paint, paint * vec3( 0.62, 0.46, 0.36 ), tear );
  col = mix( col, oxide, rust );
  // Road dirt off the ground, soot in the troughs, bird lime and dust on the roof.
  col = mix( col, vec3( 0.105, 0.088, 0.068 ), ( roof ? 0.35 * mid + 0.15 : 0.6 * near.z ) * ( 0.5 + mid ) );
  col *= mix( 1.0, 0.74, deep * mix( 0.45, 1.0, ribbed ) * ( wall ? 1.0 : door ? 0.35 : 0.2 ) );
  if ( door ) col *= 1.0 - 0.3 * ribbed * ( up + down );
  if ( part > 4.5 && part < 5.5 ) col *= smoothstep( 0.17, 0.23, length( ( p - 0.5 ) * vec2( 1.0, 0.72 ) ) ) * 0.94 + 0.06;
  if ( part > 5.5 && part < 6.5 ) {
    vec2 fork = abs( vec2( abs( p.x - 6.1 ) - 1.03, p.y - 0.078 ) ) - vec2( 0.18, 0.052 );
    col *= smoothstep( -0.004, 0.004, max( fork.x, fork.y ) ) * 0.95 + 0.05;
  }
  diffuseColor.rgb = col;
  bxRough = mix( mix( 0.48, 0.72, age ) + 0.2 * ( mid - 0.5 ), 0.93, max( rust, part > 7.5 ? 1.0 : 0.0 ) );
  bxMetal = part > 6.5 && part < 7.5 ? 0.15 * ( 1.0 - rust ) : 0.0;
}`;

/** The containers' skin; the instance colour is the paint, the instance's `aBoxRow` its row in the light's sheet (dockLight.ts). */
export function containerMaterial(light: DockLight): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({ name: 'containers', vertexColors: true, roughness: 0.6, metalness: 0 });
  mat.onBeforeCompile = (shader) => {
    const [scan, marks] = [landScan(), containerMarks()];
    const wide = (t: THREE.Texture) => Math.log2((t.image as { width: number } | null)?.width || 1024);
    Object.assign(shader.uniforms, { uBoxScan: { value: scan }, uBoxMarks: { value: marks }, uBoxLevels: { value: new THREE.Vector2(wide(scan), wide(marks)) }, uBoxLight: { value: light.boxes }, uBoxSheet: { value: new THREE.Vector2(light.boxes.image.width, light.boxes.image.height) }, uDockNight: dockNight });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 aSkin;\nvarying vec2 vBox;\nvarying float vBoxPart;\nflat varying vec4 vBoxDice;\nvarying vec3 vBoxT;\nattribute float aBoxRow;\nuniform vec2 uBoxSheet;\nvarying vec2 vBoxSheet;')
      .replace('#include <begin_vertex>', VERTEX + BOX_SHEET_UV());
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${PARS}`)
      .replace('#include <color_fragment>', SKIN)
      .replace('#include <aomap_fragment>', DOCK_LIGHT('texture2D( uBoxLight, vBoxSheet ).rg'))
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = bxRough;')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = bxMetal;')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nif ( bxSlope != 0.0 ) normal = normalize( normal - normalize( vBoxT ) * bxSlope );');
  };
  mat.customProgramCacheKey = () => 'gta7-container';
  return mat;
}
