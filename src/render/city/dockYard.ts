// The docks' yards: what the container yards and the aprons round the sheds are paved with, and what stands about in them.
// The boxes stand as the layout has them (world/layout.ts makeContainerYard), so the ground's bays, beams and tracks are laid
// out from the same rows. Nothing here is solid: the forklifts, masts, pallets and drums stand in the gaps between two boxes'
// ends, a metre and a half wide, where no car can go.

import * as THREE from 'three';
import { Rng } from '../../core/rng';
import { CURB_H } from '../../world/constants';
import { BAY, containerYards, streetSides, type ContainerYard } from '../../world/dockFence';
import { hashInts, rectContains, type CityLayout } from '../../world/layout';
import type { StaticWorld } from '../../world/staticWorld';
import { landScan } from '../country/land';
import { box, cyl, ModelBuilder } from '../furniture';
import { canvas, toTexture } from '../textures/misc';
import { CONTAINER } from './container';
import { PLANTS, type FlowerBeds } from './flowerBeds';
import type { YardThing } from './louYard';
import { frame, tube } from './parks';
import type { NightSource } from '../canyonLight';
import type { GeoBuilder, RGB } from '../geo';

/** A container yard, or with no bays the apron round a shed. */
export type DockYard = ContainerYard;

/** The docks' unbuilt parcels and the ground round their sheds. */
export function dockYards(layout: CityLayout): DockYard[] {
  const yards = containerYards(layout);
  return layout.ground.filter((g) => g.kind === 'dirt' && layout.blocks.some((b) => b.district === 'docks' && rectContains(b.rect, (g.rect.minX + g.rect.maxX) / 2, (g.rect.minZ + g.rect.maxZ) / 2)))
    .map(({ rect: r }) => yards.find((y) => y.rect === r) ?? { rect: r, alongX: r.maxX - r.minX >= r.maxZ - r.minZ, bays: 0, rows: 0 });
}

/** For setGroundAttribute: metres along the rows and across them, and the yard's size the same way. */
export const yardAt = (y: DockYard) => (x: number, _y: number, z: number, out: number[]): void => {
  const { rect: r } = y;
  const [a, b, w, d] = [x - r.minX, z - r.minZ, r.maxX - r.minX, r.maxZ - r.minZ];
  [out[0], out[1], out[2], out[3]] = y.alongX ? [a, b, w, d] : [b, a, d, w];
};
/**
 * Its bays, its rows, which way its letters stand with the sides along a pavement (one and a bit for each: where its rows
 * begin, its first row, where they end, its last), and a number of its own.
 */
export const yardKind = (y: DockYard, sides: number) => (_x: number, _y: number, _z: number, out: number[]): void => {
  [out[0], out[1], out[2], out[3]] = [y.bays, y.rows, (y.alongX ? 1 : -1) * (1 + sides), Math.abs(hashInts(Math.round(y.rect.minX), Math.round(y.rect.minZ))) % 97];
};

/** For yardKind: the sides of a yard along a pavement, a bit each. */
export function pavedSides(y: DockYard, layout: CityLayout): number {
  const [north, south, west, east] = streetSides(layout, y.rect);
  const [a0, b0, a1, b1] = y.alongX ? [west, north, east, south] : [north, west, south, east];
  return (a0 ? 1 : 0) + (b0 ? 2 : 0) + (a1 ? 4 : 0) + (b1 ? 8 : 0);
}

// ---------------------------------------------------------------------------
// The paving

let glyphs: THREE.CanvasTexture | null = null;
/** Stencils: ten figures and the letters A to N, eight to a row. */
function stencils(): THREE.Texture {
  if (glyphs) return glyphs;
  const [c, ctx] = canvas(512, 192);
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, 512, 192);
  ctx.fillStyle = '#fff';
  ctx.font = '700 62px Arial, Helvetica, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (let i = 0; i < 24; i++) {
    const [x, y] = [(i % 8) * 64 + 32, Math.floor(i / 8) * 64 + 34];
    ctx.fillText(i < 10 ? String(i) : String.fromCharCode(55 + i), x, y, 54);
    // The bridges that hold a stencil together.
    ctx.fillStyle = '#000';
    ctx.fillRect(x - 2, y - 32, 4, 64);
    ctx.fillStyle = '#fff';
  }
  glyphs = toTexture(c, false, false);
  return glyphs;
}

const PARS = /* glsl */ `
uniform sampler2D uYardScan;
uniform sampler2D uYardSigns;
varying vec4 vYard;
varying vec4 vYardIn;
float ydRough = 0.9;
/** 1 within \`w\` of 0, no sharper than a pixel. */
float ydLine( float d, float w, float px ) { return ( 1.0 - smoothstep( w, w + px, abs( d ) ) ) * min( 1.0, 2.0 * w / px + 0.2 ); }`;

const ALBEDO = /* glsl */ `
{
  vec2 q = vYard.xy;
  vec2 size = vYard.zw;
  vec4 what = floor( vYardIn + 0.5 );
  float px = max( max( fwidth( q.x ), fwidth( q.y ) ), 1e-4 );
  float n1 = gN( gp * 0.47 + 0.59 );
  float n2 = gN( gp * 0.11 + 0.37 );
  float n3 = gN( gp * 0.031 + 0.13 + what.w * 0.01 );
  vec2 gw = fwidth( gp );
  float level = 0.5 * log2( max( gw.x * gw.y, 1e-12 ) ) + log2( float( textureSize( uYardScan, 0 ).x ) );
  vec3 grit = textureLod( uYardScan, gp.yx / 0.7, level + 0.51 ).rgb;
  vec3 broad = textureLod( uYardScan, gp / 3.3, level - 1.72 ).rgb;
  // How far in from the pavement: the sides that lie along one are told by the third number.
  float sides = abs( what.z ) - 1.0;
  vec4 in4 = vec4( q, size - q ) + 1e3 * ( 1.0 - mod( floor( sides / vec4( 1.0, 2.0, 4.0, 8.0 ) ), 2.0 ) );
  float edge = min( min( in4.x, in4.y ), min( in4.z, in4.w ) );
  vec3 poured = mix( vec3( 0.2, 0.19, 0.17 ), vec3( 0.29, 0.275, 0.245 ), n2 ) * ( 0.68 + 0.64 * grit.g ) * ( 0.9 + 0.2 * broad.r );
  // Asphalt laid in lanes, bleached by the years.
  float lane = gHash( vec2( floor( q.y / 3.0 + 0.33 ), what.w ) );
  vec3 col = diffuseColor.rgb * vec3( 1.2, 1.14, 1.06 ) * mix( 0.72, 1.28, n2 ) * mix( 0.72, 1.2, n3 ) * ( 0.9 + 0.2 * lane );
  float wet = 0.0;
  float joints = 0.0;
  float dark = 0.0;
  if ( what.x > 0.5 ) {
    // The bay this is in, from its box's corner, and how far outside the box's outline.
    vec2 at = ( q - vec2( ${(BAY.along - 0.75).toFixed(2)}, ${(BAY.across - 1.775).toFixed(3)} ) ) / vec2( ${BAY.step.toFixed(1)}, ${BAY.row.toFixed(1)} );
    vec2 bay = floor( at );
    vec2 b = fract( at ) * vec2( ${BAY.step.toFixed(1)}, ${BAY.row.toFixed(1)} ) - vec2( 0.75, 1.775 );
    float in1 = step( 0.0, bay.x ) * step( bay.x, what.x - 0.5 ) * step( 0.0, bay.y ) * step( bay.y, what.y - 0.5 );
    vec2 c = abs( b - vec2( ${(CONTAINER.len / 2).toFixed(1)}, ${(CONTAINER.wid / 2).toFixed(3)} ) ) - vec2( ${(CONTAINER.len / 2).toFixed(1)}, ${(CONTAINER.wid / 2).toFixed(3)} );
    float out1 = max( c.x, c.y );
    // Patched where it sank: squares of newer black asphalt.
    vec2 lot = floor( q / 11.0 );
    vec2 hole = abs( q - ( lot + 0.3 + 0.4 * vec2( gHash( lot + 11.0 ), gHash( lot + 17.0 ) ) ) * 11.0 ) - mix( vec2( 0.6 ), vec2( 3.1, 1.6 ), vec2( gHash( lot + 23.0 ), gHash( lot + 29.0 ) ) );
    float in2 = max( hole.x, hole.y ) + ( n1 - 0.5 ) * 0.1;
    float mend = step( 0.52, gHash( lot + 41.0 + what.w ) );
    col = mix( col, diffuseColor.rgb * 0.62, mend * ( 1.0 - smoothstep( -0.02, 0.02 + px, in2 ) ) );
    dark = max( dark, mend * ydLine( in2, 0.035, px ) * 0.8 );
    // Two concrete beams across the row for the boxes' castings to stand on, chipped.
    float beam = max( 1.0 - smoothstep( 0.42, 0.45 + px, abs( b.x - 0.1 ) + 0.1 * ( broad.g - 0.5 ) ), 1.0 - smoothstep( 0.42, 0.45 + px, abs( b.x - ${(CONTAINER.len - 0.1).toFixed(1)} ) + 0.1 * ( broad.g - 0.5 ) ) );
    beam *= in1 * ( 1.0 - smoothstep( 0.32, 0.36 + px, c.y ) );
    col = mix( col, poured, beam );
    // The bay's outline and its number in yellow, worn off where wheels and boxes go.
    float worn = smoothstep( 0.3, 0.62, n1 * 0.6 + grit.g * 0.5 + 0.08 * lane );
    float paint = ydLine( out1 - 0.3, 0.05, px ) * in1;
    vec2 g = ( b - vec2( 0.3, 3.0 ) ) / vec2( 0.86, 1.5 );
    if ( in1 > 0.5 && g.x > 0.0 && g.x < 3.0 && g.y > 0.0 && g.y < 1.0 ) {
      float k = floor( g.x );
      float glyph = k < 0.5 ? 10.0 + mod( bay.y + what.w, 14.0 ) : k < 1.5 ? floor( ( bay.x + 1.0 ) / 10.0 ) : mod( bay.x + 1.0, 10.0 );
      vec2 in3 = vec2( fract( g.x ), what.z > 0.0 ? 1.0 - g.y : g.y );
      paint = max( paint, textureLod( uYardSigns, ( vec2( mod( glyph, 8.0 ), 2.0 - floor( glyph / 8.0 ) ) + clamp( in3, 0.03, 0.97 ) ) / vec2( 8.0, 3.0 ), clamp( log2( px * 60.0 ), 0.0, 4.0 ) ).r );
    }
    col = mix( col, vec3( 0.47, 0.33, 0.06 ) * ( 0.7 + 0.5 * grit.g ), paint * mix( 0.3, 0.92, worn ) );
    // Tracks of the machines that carry them, down every aisle, and where they turn into a bay.
    float aisle = abs( abs( b.y - ${(CONTAINER.wid / 2).toFixed(3)} ) - 3.0 );
    float along = smoothstep( 0.28, 0.6, gN( vec2( q.x * 0.043, bay.y * 0.37 + what.w * 0.13 ) ) );
    dark = max( dark, ( 1.0 - smoothstep( 0.16, 0.34, abs( aisle - 0.86 ) ) ) * along * ( 0.5 + 0.5 * n1 ) * 0.75 );
    for ( int i = 0; i < 3; i ++ ) {
      float k = float( i ) + 1.0;
      vec2 o = size * vec2( gHash( vec2( k, what.w ) ), gHash( vec2( what.w, k ) ) );
      vec2 to = q - o;
      float r = length( to ) - 6.0 - 5.0 * gHash( vec2( k, 3.0 ) );
      dark = max( dark, smoothstep( 0.3, 0.55, gN( vec2( atan( to.y, to.x ) * 0.31, 0.13 * k ) ) ) * ( 1.0 - smoothstep( 0.14, 0.26, abs( abs( r ) - 1.0 ) ) ) * 0.65 );
    }
    // Rust that washed off the boxes: from their corners, and in a line along their feet.
    float foot = exp( -abs( out1 ) * 3.5 ) * ( 0.35 + 0.65 * smoothstep( 0.4, 0.7, n1 ) );
    float corner = exp( -length( max( abs( c ), 0.0 ) ) * 1.8 );
    col = mix( col, vec3( 0.16, 0.075, 0.035 ) * ( 0.6 + 0.8 * grit.g ), in1 * clamp( corner * 0.75 + foot * 0.3, 0.0, 0.7 ) );
    col *= 1.0 - 0.3 * in1 * step( 0.0, out1 ) * exp( -max( out1, 0.0 ) * 5.0 );
  } else {
    // Round the sheds: concrete in 5 m bays.
    vec2 bay = floor( q / 5.0 );
    col = poured * mix( 0.78, 1.12, gHash( bay + what.w ) ) * mix( 0.85, 1.1, n3 );
    vec2 j = abs( fract( q / 5.0 + 0.5 ) - 0.5 ) * 5.0;
    joints = max( ydLine( j.x, 0.014, px ), ydLine( j.y, 0.014, px ) );
    float way = smoothstep( 0.35, 0.65, gN( gp * 0.021 + 0.7 ) );
    dark = way * ( 1.0 - smoothstep( 0.12, 0.3, abs( abs( fract( q.y / 7.0 ) * 7.0 - 3.5 ) - 0.85 ) ) ) * ( 0.4 + 0.6 * n1 ) * 0.6;
  }
  // Cracks, and what grows in them and in the joints.
  float crack = abs( gN( gp * 0.071 + 0.77 ) + 0.16 * gN( gp * 0.6 ) - 0.58 );
  float split = ( 1.0 - smoothstep( 0.0015, 0.004 + px * 0.05, crack ) ) * step( 0.45, n3 );
  col = mix( col, mix( vec3( 0.03, 0.028, 0.025 ), vec3( 0.075, 0.1, 0.035 ), smoothstep( 0.42, 0.62, n1 ) ), max( split * 0.75, joints * 0.85 ) );
  col = mix( col, vec3( 0.024, 0.0235, 0.023 ), dark );
  // Silt where the rain stands: a pale rim, a dark middle.
  float low = gN( gp * 0.043 + 0.21 ) * 0.78 + n2 * 0.22;
  float pool = smoothstep( 0.6, 0.66, low );
  float rim = pool * ( 1.0 - smoothstep( 0.655, 0.7, low ) );
  col = mix( col, vec3( 0.1, 0.09, 0.075 ) * ( 0.75 + 0.5 * broad.g ), pool * 0.6 );
  col = mix( col, vec3( 0.2, 0.185, 0.16 ), rim * 0.38 );
  // Oil and grease.
  float drip = smoothstep( 0.665, 0.76, gN( gp * 0.19 + 0.81 ) * 0.7 + gN( gp * 0.9 + 0.3 ) * 0.3 );
  wet = drip * ( 1.0 - pool );
  col = mix( col, vec3( 0.016, 0.0155, 0.015 ), wet * 0.85 );
  // Sand and dust blown in from the street side, grass where it stays.
  float drift = 1.0 - smoothstep( 0.0, 1.3, edge + ( n2 - 0.42 ) * 2.6 + ( n1 - 0.5 ) * 1.1 + ( grit.g - 0.5 ) * 0.5 );
  col = mix( col, mix( vec3( 0.13, 0.112, 0.085 ), vec3( 0.21, 0.18, 0.135 ), broad.g ) * ( 0.6 + 0.8 * grit.g ), drift * 0.8 );
  float green = smoothstep( 0.52, 0.7, n1 * 0.55 + gN( gp * 0.17 + 0.4 ) * 0.5 ) * ( 1.0 - smoothstep( 0.15, 1.1, edge ) );
  col = mix( col, vec3( 0.075, 0.095, 0.035 ) * ( 0.4 + 1.2 * grit.b ), green * 0.85 );
  diffuseColor.rgb = col;
  ydRough = mix( mix( 0.93, 0.8, dark ), 0.36, wet );
}`;

/** The car parks' material laid as the docks' yards; its mesh carries aYard (yardAt) and aYardIn (yardKind). */
export function dockYardMaterial(mat: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial {
  const uniforms = { uYardScan: { value: landScan() }, uYardSigns: { value: stencils() } };
  const prior = mat.onBeforeCompile;
  const priorKey = mat.customProgramCacheKey.bind(mat);
  mat.onBeforeCompile = (shader, renderer) => {
    prior.call(mat, shader, renderer);
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 aYard;\nattribute vec4 aYardIn;\nvarying vec4 vYard;\nvarying vec4 vYardIn;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvYard = aYard;\nvYardIn = aYardIn;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <clipping_planes_pars_fragment>', `#include <clipping_planes_pars_fragment>\n${PARS}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${ALBEDO}`)
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nroughnessFactor = mix( min( roughnessFactor, ydRough ), ydRough, 0.7 );');
  };
  mat.customProgramCacheKey = () => `${priorKey()}|gta7-dock-yard`;
  mat.name = 'ground-docks';
  return mat;
}

// ---------------------------------------------------------------------------
// What stands about

/** The gaps between two boxes that stand end to end: their middles, and the way across the row. */
export function boxGaps(layout: CityLayout): Array<{ x: number; z: number; alongX: boolean; yard: number }> {
  const foot = layout.props.filter((p) => p.kind === 'container' && p.y < CURB_H + 0.1);
  return dockYards(layout).flatMap((y, yard) => {
    const own = foot.filter((p) => rectContains(y.rect, p.x, p.z));
    const [dx, dz] = y.alongX ? [BAY.step, 0] : [0, BAY.step];
    return own.filter((p) => own.some((o) => Math.hypot(o.x - p.x - dx, o.z - p.z - dz) < 0.1)).map((p) => ({ x: p.x + dx / 2, z: p.z + dz / 2, alongX: y.alongX, yard }));
  });
}

/** Two masts and a forklift a yard, and pallets, drums and timber in every other gap. */
export function dockThings(world: { layout: CityLayout }): YardThing[] {
  const out: YardThing[] = [];
  const gaps = boxGaps(world.layout);
  const seen = new Map<number, number>();
  for (const g of gaps) {
    const n = seen.get(g.yard) ?? 0;
    seen.set(g.yard, n + 1);
    const r = (k: number) => (hashInts(Math.round(g.x * 10), Math.round(g.z * 10), k) >>> 0) / 4294967296;
    // Facing across the row, out of the gap.
    const rot = (g.alongX ? 0 : Math.PI / 2) + (r(1) < 0.5 ? Math.PI : 0);
    const [ax, az] = g.alongX ? [0, 1] : [1, 0];
    const add = (kind: YardThing['kind'], off: number, color = 0xffffff, turn = 0, hx = 0.6, hz = 0.6) => out.push({ kind, x: g.x + ax * off, z: g.z + az * off, rot: rot + turn, color, hx, hz, back: false });
    if (n % 7 === 1) add('mast', 0, 0xffffff, 0, 0.25, 0.25);
    else if (n % 9 === 3) add('forklift', 0, [0xc88a1c, 0xb5521e, 0x9a9c98][Math.floor(r(2) * 3)]!, 0, 0.6, 1.2);
    else if (r(3) < 0.62) {
      const k = r(4);
      if (k < 0.4) {
        add('pallets', -0.55, 0xd8c8b0, Math.PI / 2 + r(5) * 0.12);
        if (k < 0.2) add('pallets', 0.6, 0xc2bab0, Math.PI / 2 - r(6) * 0.1);
      } else if (k < 0.7) for (let q = 0; q < 3; q++) add('drum', -0.7 + q * 0.64, [0x2e5f8a, 0x7a3326, 0x3d5a41, 0x8a8a84][Math.floor(r(7 + q) * 4)]!, q, 0.3, 0.3);
      else add('timber', 0, 0xffffff, 0, 0.6, 1.2);
    }
  }
  return out;
}

/** How strongly a mast shines in the light volume, next to a street lamp's 124 from half the height. */
const FLOOD_LIGHT = 620;
/** Takes the thing's own colour. */
const PAINT = 0xffffff;
/** A cylinder round the origin. */
const disc = (r: number, h: number, n: number) => new THREE.CylinderGeometry(r, r, h, n);

/** A counterbalance truck 1.1 m wide, its forks toward +z and on the ground; painted by its thing's colour. */
export function forkliftGeometry(): THREE.BufferGeometry {
  const b = new ModelBuilder();
  const [steel, black, seat] = [0x3b3d3e, 0x17181a, 0x232427];
  b.add('body', box(1.02, 0.42, 1.25, 0, 0.5, -0.28), PAINT).add('hood', box(0.86, 0.32, 0.8, 0, 0.86, -0.5), PAINT, 0.94);
  b.add('weight', box(1.06, 0.78, 0.36, 0, 0.66, -0.98), PAINT, 0.9).add('step', box(1.06, 0.06, 0.5, 0, 0.3, 0.12), steel);
  b.add('seat', box(0.46, 0.12, 0.44, 0, 1.08, -0.42), seat).add('seat', box(0.46, 0.46, 0.1, 0, 1.33, -0.66), seat);
  b.add('dash', box(0.6, 0.4, 0.14, 0, 0.92, 0.28), black).add('wheel', disc(0.17, 0.03, 12).rotateX(-1).translate(0, 1.2, 0.12), black);
  for (const s of [-1, 1]) {
    for (const [z, r, w] of [[0.3, 0.3, 0.22], [-0.86, 0.24, 0.18]] as const) {
      b.add('tyre', disc(r, w, 16).rotateZ(Math.PI / 2).translate(s * 0.45, r, z), black);
      b.add('rim', disc(r * 0.55, w + 0.02, 10).rotateZ(Math.PI / 2).translate(s * 0.45, r, z), 0xb9b4a6, 0.8);
    }
    // The guard over the driver.
    b.add('post', box(0.06, 1.32, 0.06, s * 0.45, 1.4, 0.24), steel).add('post', box(0.06, 1.16, 0.06, s * 0.45, 1.5, -0.86), steel);
    b.add('roof', box(0.06, 0.06, 1.2, s * 0.45, 2.08, -0.31), steel);
    // Mast, carriage and forks.
    b.add('mast', box(0.09, 1.96, 0.13, s * 0.33, 1.08, 0.62), steel).add('mast', box(0.07, 1.9, 0.1, s * 0.24, 1.1, 0.64), steel, 1.3);
    b.add('fork', box(0.11, 0.62, 0.05, s * 0.24, 0.37, 0.76), steel, 0.8).add('fork', box(0.11, 0.045, 1.05, s * 0.24, 0.08, 1.26), steel, 1.2);
    b.add('lamp', disc(0.06, 0.05, 10).rotateX(Math.PI / 2).translate(s * 0.4, 1.92, 0.3), 0xd8d6c8);
  }
  for (let k = 0; k < 6; k++) b.add('roof', box(0.9, 0.03, 0.04, 0, 2.08, -0.85 + k * 0.21), steel);
  for (const y of [0.24, 0.56]) b.add('carriage', box(0.86, 0.09, 0.05, 0, y, 0.72), black);
  for (const y of [0.2, 1.1, 2.03]) b.add('mast', box(0.72, 0.07, 0.07, 0, y, 0.6), steel);
  b.add('tank', disc(0.15, 0.62, 12).rotateZ(Math.PI / 2).translate(0, 1.2, -0.98), 0xc9c6bb, 0.85);
  return b.build('forklift');
}

const MAST = 13;
/** A floodlight mast: a tapering pole on a bolted foot, a crossbar with four lamps that look down to both sides. */
export function mastGeometry(): THREE.BufferGeometry {
  const b = new ModelBuilder();
  const zinc = 0x8d9190;
  b.add('foot', box(0.44, 0.24, 0.44, 0, 0.12, 0), 0x8a857a).add('foot', box(0.32, 0.03, 0.32, 0, 0.25, 0), zinc, 0.8);
  b.add('pole', cyl(0.07, 0.13, MAST - 0.2, 10, 0, 0.2, 0), zinc).add('bar', box(2.6, 0.1, 0.1, 0, MAST, 0), zinc);
  b.add('box', box(0.2, 0.4, 0.14, 0, 1.5, 0.15), 0x6c7173);
  for (let k = 0; k < 4; k++) {
    const { x, y, s } = mastLamp(k);
    b.add('lamp', box(0.5, 0.42, 0.16).rotateX(s * 0.9).translate(x, y, s * 0.16), 0x2c2f31);
  }
  return b.build('mast');
}

/** Where a mast's lamp hangs over its foot, and which way it shines: four of them, two to either side of the row. */
const mastLamp = (k: number) => ({ x: -1.05 + k * 0.7, y: MAST - 0.18, s: k % 2 ? 1 : -1 });
/** The masts' colour: whiter than the street lamps' amber. */
const FLOOD: RGB = [1, 0.91, 0.76];

/** The masts' lenses, into what glows with the park lanterns. */
export function mastGlass(world: StaticWorld, glass: GeoBuilder): void {
  for (const m of dockThings(world)) {
    if (m.kind !== 'mast') continue;
    const at = frame(m.x, world.groundHeight(m.x, m.z), m.z, m.rot);
    for (let k = 0; k < 4; k++) {
      const { x, y, s } = mastLamp(k);
      tube(glass, at(x, y - 0.066, s * 0.212), at(x, y - 0.07, s * 0.215), 0.2, 0, 8, FLOOD);
    }
  }
}

/** The masts' light for the city's light volume (streetLighting.ts). */
export function mastSources(layout: CityLayout): NightSource[] {
  return dockThings({ layout }).filter((m) => m.kind === 'mast').map((m) => ({ x: m.x, y: CURB_H + MAST - 0.6, z: m.z, dx: 0, dy: -1, dz: 0, r: FLOOD[0] * FLOOD_LIGHT, g: FLOOD[1] * FLOOD_LIGHT, b: FLOOD[2] * FLOOD_LIGHT }));
}

/** Bearers for the boxes: nine baulks of timber in a crossed pile. */
export function timberGeometry(): THREE.BufferGeometry {
  const b = new ModelBuilder();
  for (let k = 0; k < 9; k++) {
    const [row, i] = [Math.floor(k / 3), k % 3];
    const long = row % 2 === 0;
    b.add('baulk', (long ? box(0.18, 0.16, 2.1) : box(0.95, 0.16, 0.18)).translate(long ? -0.36 + i * 0.36 : 0.02 * (i - 1), 0.08 + row * 0.165, long ? 0.05 * (i - 1) : -0.7 + i * 0.7), 0x6e5a42, [0.8, 1, 0.7, 0.95, 1.1][k % 5]!);
  }
  return b.build('timber');
}

export const DOCK_FAR = {
  forklift: () => new ModelBuilder().add('far', box(1.02, 0.86, 1.45, 0, 0.62, -0.4), PAINT).add('far', box(0.9, 0.05, 1.2, 0, 2.08, -0.31), 0x3b3d3e).add('far', box(0.7, 1.96, 0.13, 0, 1.08, 0.62), 0x3b3d3e).build('forklift'),
  mast: () => new ModelBuilder().add('far', cyl(0.08, 0.13, MAST, 5), 0x8d9190).add('far', box(2.6, 0.4, 0.4, 0, MAST - 0.1, 0), 0x3c4042).build('mast'),
  timber: () => new ModelBuilder().add('far', box(1, 0.5, 2.1, 0, 0.25, 0), 0x5d4c38).build('timber'),
} as const;

/** Weeds along the yards' edges and round the feet of the boxes in the outer rows. */
export function plantDocks(world: StaticWorld, beds: FlowerBeds): void {
  const rng = new Rng(9400);
  const boxes = world.layout.props.filter((p) => p.kind === 'container' && p.y < CURB_H + 0.1);
  for (const { rect: r } of dockYards(world.layout)) {
    const near = boxes.filter((p) => rectContains(r, p.x, p.z));
    const walls = world.layout.buildings.filter((b) => b.rect.maxX > r.minX && b.rect.minX < r.maxX && b.rect.maxZ > r.minZ && b.rect.minZ < r.maxZ);
    for (const [x0, z0, x1, z1] of [[r.minX, r.minZ, r.maxX, r.minZ], [r.minX, r.maxZ, r.maxX, r.maxZ], [r.minX, r.minZ, r.minX, r.maxZ], [r.maxX, r.minZ, r.maxX, r.maxZ]] as const) {
      const long = Math.hypot(x1 - x0, z1 - z0);
      const [inX, inZ] = [Math.sign((r.minX + r.maxX) / 2 - x0) * (x0 === x1 ? 1 : 0), Math.sign((r.minZ + r.maxZ) / 2 - z0) * (z0 === z1 ? 1 : 0)];
      // Along a pavement or a wall: where two yards meet, machines drive.
      const [mx, mz] = [(x0 + x1) / 2 + inX * 0.5, (z0 + z1) / 2 + inZ * 0.5];
      const block = world.layout.blocks.find((b) => rectContains(b.rect, mx, mz))!.rect;
      if (Math.min(mx - block.minX, block.maxX - mx, mz - block.minZ, block.maxZ - mz) > 5) continue;
      for (let a = 0.4; a < long; a += rng.range(1.2, 6)) {
        beds.open();
        // In clumps, thinning out from the edge.
        for (let k = rng.int(3, 9); k > 0; k--) {
          const [s, o] = [a + rng.range(-0.45, 0.45), 0.08 + 0.75 * rng.next() ** 2];
          const [x, z] = [x0 + ((x1 - x0) * s) / long + inX * o, z0 + ((z1 - z0) * s) / long + inZ * o];
          if (!rectContains(r, x, z) || walls.some((b) => rectContains(b.rect, x, z)) || near.some((p) => Math.abs(p.x - x) < p.w / 2 && Math.abs(p.z - z) < p.d / 2)) continue;
          beds.plant(x, CURB_H, z, rng.chance(0.3) ? PLANTS.dock : PLANTS.straw, rng);
        }
      }
    }
  }
}
