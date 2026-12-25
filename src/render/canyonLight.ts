// The light of a street between buildings. The city stands still, so how much sky each place sees, and how much sunlight
// the walls and streets round it send back, is worked out by the GPU into one coarse 3D texture over the city (4 m cells,
// 16 heights from the pavement to 150 m) and read by every lit material through three's lighting chunks (interiorLight.ts
// installs the patch): the baked sky's light is cut to the share of sky a surface sees, its reflections to what they would
// meet, and the sun's first bounce off masonry, asphalt and lawns comes back in, warm, on the side it comes from.
//
// Slabs, stacked along the texture's depth (LEVELS layers each):
//   A  sky visibility, first-order spherical harmonics: mean of V over the sphere, then the mean of V times the direction.
//   B  the sun's bounce per unit of sunlight: the mean over the sphere of albedo x cosine x lit (RGB).
//   C  the same, luminance times the direction (its three components).
//   N  the street lamps' and shop fronts' light (RGB mean), M its luminance times the direction: baked once.
// and one layer more, S: the height below which the city's buildings keep the sun off (for shade past the shadow map).
// A, N and M never change; S, B and C follow the sun, a few layers a frame.

import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { toWorld } from '../world/frame';
import type { CityLayout, FacadeStyle, GroundKind, Side } from '../world/layout';
import { turned } from './placed';
import { squaresOfRect, squaresOfRing } from './planGrid';

/** The box over the city: a square of CANYON_SIZE m from CANYON_MIN, cells of 4 m, heights to CANYON_TOP. */
export const CANYON_MIN = -512;
export const CANYON_SIZE = 1024;
export const CANYON_CELLS = 256;
export const CANYON_LEVELS = 16;
export const CANYON_TOP = 150;
/** A the sky, B the sun's bounce, C where it comes from, N the lamps, M where they are, X all of it as it is now (COMBINE_FS). */
const SLABS = 6;
const DEPTH = SLABS * CANYON_LEVELS + 1;
/** The height map: 1 m texels, height in red and albedo in the rest. */
const MAP = 1024;

/** The height (m) of a level's middle: close together at the pavement, wide apart by the roofs. */
export function levelHeight(i: number): number {
  return CANYON_TOP * ((i + 0.5) / CANYON_LEVELS) ** 2;
}

/** What each style's walls send back of the light that falls on them (linear). */
const WALL_ALBEDO: Readonly<Record<FacadeStyle, readonly [number, number, number]>> = {
  glassBlue: [0.13, 0.16, 0.19],
  glassTeal: [0.12, 0.17, 0.17],
  office: [0.4, 0.36, 0.3],
  brick: [0.27, 0.15, 0.11],
  stucco: [0.5, 0.45, 0.37],
  house: [0.5, 0.46, 0.4],
  warehouse: [0.32, 0.3, 0.28],
  hotel: [0.5, 0.45, 0.38],
};
const GROUND_ALBEDO: Readonly<Record<GroundKind, readonly [number, number, number]>> = {
  grass: [0.09, 0.13, 0.045],
  plaza: [0.33, 0.31, 0.28],
  parking: [0.12, 0.12, 0.12],
  dirt: [0.22, 0.17, 0.12],
  yard: [0.2, 0.19, 0.16],
};
const ASPHALT: readonly [number, number, number] = [0.1, 0.1, 0.1];
const PAVEMENT: readonly [number, number, number] = [0.3, 0.285, 0.26];

const GRID = { minX: CANYON_MIN, minZ: CANYON_MIN, cell: CANYON_SIZE / MAP, nx: MAP, nz: MAP } as const;

/** The city as heights and albedos on a 1 m grid (row 0 at minZ). */
export function cityHeights(layout: Pick<CityLayout, 'buildings' | 'blocks' | 'ground' | 'garages'> & Partial<Pick<CityLayout, 'sights'>>): Float32Array {
  const d = new Float32Array(MAP * MAP * 4);
  for (let i = 0; i < MAP * MAP; i++) d.set(ASPHALT, i * 4 + 1);
  const ground = (c: readonly [number, number, number]) => (k: number): void => d.set(c, k * 4 + 1);
  const house = (h: number, c: readonly [number, number, number]) => (k: number): void => {
    if (h <= d[k * 4]!) return;
    d[k * 4] = h;
    d.set(c, k * 4 + 1);
  };
  for (const b of layout.blocks) squaresOfRing(GRID, b.outline, ground(PAVEMENT));
  for (const g of layout.ground) squaresOfRect(GRID, g.frame, g.rect, ground(GROUND_ALBEDO[g.kind]));
  for (const g of layout.garages) squaresOfRect(GRID, g.frame, g.rect, house(g.height, WALL_ALBEDO.warehouse));
  for (const b of layout.buildings) for (const t of b.tiers.length ? b.tiers : [{ ...b.rect, y0: 0, y1: b.height }]) squaresOfRect(GRID, b.frame, t, house(t.y1, WALL_ALBEDO[b.style]));
  for (const s of layout.sights ?? []) for (const q of s.solids) if (q.y0 < s.y + 10) squaresOfRect(GRID, q.frame, q.rect, house(q.y1, WALL_ALBEDO.warehouse));
  return d;
}

/** Which way the walls on that grid look: the turn of the house's plan, a quarter turn going round once in 0 to 255 (0: along the axes). */
export function cityTurns(layout: Pick<CityLayout, 'buildings' | 'garages'>): Uint8Array {
  const d = new Uint8Array(MAP * MAP);
  for (const { frame, rect } of [...layout.garages, ...layout.buildings]) {
    const quarters = frame.rot / (Math.PI / 2);
    const v = Math.round((quarters - Math.floor(quarters)) * 255);
    squaresOfRect(GRID, frame, { minX: rect.minX - 1.5, minZ: rect.minZ - 1.5, maxX: rect.maxX + 1.5, maxZ: rect.maxZ + 1.5 }, (k) => void (d[k] = v));
  }
  return d;
}

/** The share of the sky's light that open ground's facing would get at a point: 1 in the open, about 0.3 between towers. */
export function openness(heights: Float32Array, x: number, y: number, z: number): number {
  const s = MAP / CANYON_SIZE;
  let sum = 0;
  for (let a = 0; a < 12; a++) {
    const t = ((a + 0.5) / 12) * Math.PI * 2;
    const dx = Math.cos(t);
    const dz = Math.sin(t);
    let slope = 0;
    for (let d = 2; d < 220; d *= 1.3) {
      const i = Math.floor((x + dx * d - CANYON_MIN) * s);
      const j = Math.floor((z + dz * d - CANYON_MIN) * s);
      if (i < 0 || j < 0 || i >= MAP || j >= MAP) break;
      slope = Math.max(slope, (heights[(j * MAP + i) * 4]! - y) / d);
    }
    // The light of a slice of sky above the angle whose tangent is the slope, on level ground: its cosine squared.
    sum += 1 / (1 + slope * slope);
  }
  return sum / 12;
}

/** The share of the open ground within 20 m of a point, the way `look` goes, that the sun reaches past the buildings. */
export function sunlit(heights: Float32Array, x: number, z: number, look: THREE.Vector3, sun: THREE.Vector3): number {
  const way = Math.atan2(look.z, look.x);
  const flat = Math.max(Math.hypot(sun.x, sun.z), 1e-4);
  const slope = Math.max(sun.y, 0) / flat;
  const at = (px: number, pz: number): number => {
    const i = Math.floor(((px - CANYON_MIN) * MAP) / CANYON_SIZE);
    const j = Math.floor(((pz - CANYON_MIN) * MAP) / CANYON_SIZE);
    return i < 0 || j < 0 || i >= MAP || j >= MAP ? 0 : heights[(j * MAP + i) * 4]!;
  };
  let open = 0;
  let lit = 0;
  for (let k = 0; k < 15; k++) {
    const r = [2, 4.5, 8, 13, 20][Math.floor(k / 3)]!;
    const px = x + Math.cos(way + ((k % 3) - 1) * 0.5) * r;
    const pz = z + Math.sin(way + ((k % 3) - 1) * 0.5) * r;
    if (at(px, pz) > 2) continue;
    open++;
    let clear = 1;
    for (let d = 1; d * slope < CANYON_TOP && d < 300; d += 2 + d * 0.02) {
      if (at(px + (sun.x / flat) * d, pz + (sun.z / flat) * d) > d * slope) { clear = 0; break; }
    }
    lit += clear;
  }
  return open > 0 ? lit / open : 1;
}

/** A light of the night street for the N and M slabs: where, which way it shines (0,0,0: all round) and its colour. */
export interface NightSource {
  x: number;
  y: number;
  z: number;
  dx: number;
  dy: number;
  dz: number;
  r: number;
  g: number;
  b: number;
  /** A shop's or a lobby's: it goes down as the shops shut and the lobbies dim. */
  shop?: boolean;
}

/** A lobby is glass to its ceiling and lit all over: this much more light than a shop's window, from higher up (m). */
const LOBBY = { gain: 2.4, y: 3.2 } as const;

/** The shop fronts' windows as sources: one every 5 m along each lit side, 1.7 m up and shining out over the pavement; a lobby's LOBBY. */
export function shopSources(layout: Pick<CityLayout, 'buildings'>, colour: readonly [number, number, number]): NightSource[] {
  const out: NightSource[] = [];
  for (const b of layout.buildings) {
    if (b.ground !== 'shops' && b.ground !== 'lobby') continue;
    const r = b.tiers[0] ?? { ...b.rect, y0: 0, y1: b.height };
    for (const side of b.groundSides) {
      const n = OUT[side];
      const len = n[0] !== 0 ? r.maxZ - r.minZ : r.maxX - r.minX;
      const k = Math.max(1, Math.round(len / 5));
      for (let i = 0; i < k; i++) {
        const t = (i + 0.5) / k;
        const x = n[0] > 0 ? r.maxX + 0.4 : n[0] < 0 ? r.minX - 0.4 : r.minX + (r.maxX - r.minX) * t;
        const z = n[1] > 0 ? r.maxZ + 0.4 : n[1] < 0 ? r.minZ - 0.4 : r.minZ + (r.maxZ - r.minZ) * t;
        // Neighbours differ a little, as shops do.
        const lobby = b.ground === 'lobby';
        const v = lobby ? LOBBY.gain : 0.55 + 0.9 * ((Math.sin(b.id * 12.9 + i * 4.1) * 43758.5) % 1 + 1) % 1;
        const at = toWorld(b.frame, x, z);
        const [dx, dz] = turned(b.frame, n[0], n[1]);
        out.push({ x: at.x, y: lobby ? LOBBY.y : 1.7, z: at.z, dx, dy: 0, dz, r: colour[0] * v, g: colour[1] * v, b: colour[2] * v, shop: true });
      }
    }
  }
  return out;
}
const OUT: Readonly<Record<Side, readonly [number, number]>> = { N: [0, -1], S: [0, 1], E: [1, 0], W: [-1, 0] };

/** How far (m) a night source reaches in the volume. */
const NIGHT_REACH = 26;

/**
 * The night's sources into a volume: each cell's mean radiance times pi (RGB) and its luminance times the direction it comes
 * from, so a surface's irradiance is mean + 2 dot(direction, normal), as for the sun's bounce. A source's light is its
 * intensity over the square of the distance; the pavement under it, lit, sends a share back up (its image 0.3 m under it).
 */
export function nightVolume(heights: Float32Array, sources: readonly NightSource[]): { rgb: Float32Array; dir: Float32Array } {
  const N = CANYON_CELLS;
  const cell = CANYON_SIZE / N;
  const rgb = new Float32Array(N * N * CANYON_LEVELS * 4);
  const dir = new Float32Array(N * N * CANYON_LEVELS * 4);
  const at = (x: number, z: number): number => {
    const i = Math.floor(((x - CANYON_MIN) * MAP) / CANYON_SIZE);
    const j = Math.floor(((z - CANYON_MIN) * MAP) / CANYON_SIZE);
    return i < 0 || j < 0 || i >= MAP || j >= MAP ? 0 : heights[(j * MAP + i) * 4]!;
  };
  const blocked = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): boolean => {
    const n = Math.ceil(Math.hypot(x1 - x0, z1 - z0) / 2);
    for (let k = 1; k < n; k++) {
      const t = k / n;
      if (at(x0 + (x1 - x0) * t, z0 + (z1 - z0) * t) > y0 + (y1 - y0) * t + 0.5) return true;
    }
    return false;
  };
  // A cell whose middle is in a building takes the light of the open place nearest to it, as the sky's and the sun's do
  // (PROBE_FS): left dark, it darkened the pavement along every lit front.
  const spots = new Map<number, readonly [number, number] | null>();
  const spot = (i: number, j: number): readonly [number, number] | null => {
    const key = j * N + i;
    let s = spots.get(key);
    if (s !== undefined) return s;
    const x = CANYON_MIN + (i + 0.5) * cell;
    const z = CANYON_MIN + (j + 0.5) * cell;
    s = at(x, z) > 2 ? null : [x, z];
    for (let r = 1; r <= 4 && !s; r++) {
      for (let a = 0; a < 8 && !s; a++) {
        const qx = x + Math.cos(a * 0.785398) * r * 1.2;
        const qz = z + Math.sin(a * 0.785398) * r * 1.2;
        if (at(qx, qz) <= 2) s = [qx, qz];
      }
    }
    spots.set(key, s);
    return s;
  };
  const top = Math.min(CANYON_LEVELS, Math.ceil(Math.sqrt(NIGHT_REACH / CANYON_TOP) * CANYON_LEVELS) + 1);
  for (const s of sources) {
    const i0 = Math.max(0, Math.floor((s.x - NIGHT_REACH - CANYON_MIN) / cell));
    const i1 = Math.min(N - 1, Math.floor((s.x + NIGHT_REACH - CANYON_MIN) / cell));
    const j0 = Math.max(0, Math.floor((s.z - NIGHT_REACH - CANYON_MIN) / cell));
    const j1 = Math.min(N - 1, Math.floor((s.z + NIGHT_REACH - CANYON_MIN) / cell));
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        const p = spot(i, j);
        if (!p) continue;
        const [x, z] = p;
        const flat = Math.hypot(x - s.x, z - s.z);
        if (flat > NIGHT_REACH || blocked(s.x, s.y, s.z, x, s.y, z)) continue;
        const edge = 1 - THREE.MathUtils.smoothstep(flat, NIGHT_REACH * 0.6, NIGHT_REACH);
        for (let l = 0; l < top; l++) {
          const y = levelHeight(l);
          const o = (l * N * N + j * N + i) * 4;
          const add = (sy: number, gain: number, dx: number, dy: number, dz: number): void => {
            const ex = s.x - x;
            const ey = sy - y;
            const ez = s.z - z;
            // A cell is 4 m across: nearer than half of it the light is the cell's mean, not a point's peak.
            const d2 = ex * ex + ey * ey + ez * ez;
            const d = Math.sqrt(Math.max(d2, 0.01));
            const lobe = dx === 0 && dy === 0 && dz === 0 ? 1 : Math.max(0, -(ex * dx + ey * dy + ez * dz) / d);
            const e = (gain * lobe * edge) / Math.max(d2, 5);
            if (e <= 0) return;
            // A point source seen head on gives E: mean E/4 and direction 3/8 of it give E there and about 0 behind.
            rgb[o] = rgb[o]! + s.r * e * 0.3;
            rgb[o + 1] = rgb[o + 1]! + s.g * e * 0.3;
            rgb[o + 2] = rgb[o + 2]! + s.b * e * 0.3;
            const lum = (0.2126 * s.r + 0.7152 * s.g + 0.0722 * s.b) * e * 0.3;
            if (s.shop) rgb[o + 3] = rgb[o + 3]! + lum;
            dir[o] = dir[o]! + (lum * ex) / d;
            dir[o + 1] = dir[o + 1]! + (lum * ey) / d;
            dir[o + 2] = dir[o + 2]! + (lum * ez) / d;
          };
          add(s.y, 1, s.dx, s.dy, s.dz);
          add(-0.3, 0.12, 0, 0, 0);
        }
      }
    }
  }
  // The alpha is the share of the light that is the shops'.
  for (let o = 0; o < rgb.length; o += 4) {
    const lum = 0.2126 * rgb[o]! + 0.7152 * rgb[o + 1]! + 0.0722 * rgb[o + 2]!;
    rgb[o + 3] = lum > 0 ? Math.min(1, rgb[o + 3]! / lum) : 0;
  }
  return { rgb, dir };
}

const f = (v: number): string => (Number.isInteger(v) ? v.toFixed(1) : String(v));

const BAKE_PARS = /* glsl */ `
precision highp float;
precision highp sampler3D;
varying vec2 vUv;
uniform sampler2D uMap;
uniform sampler2D uShade;
uniform vec3 uSun;
uniform float uLevel;
const float MIN = ${f(CANYON_MIN)};
const float SIZE = ${f(CANYON_SIZE)};
vec4 cityAt( vec2 p ) { return textureLod( uMap, ( p - MIN ) / SIZE, 0.0 ); }
`;

/** S on the map's own grid: the greatest height, over the ray towards the sun, that a building's top still shades. */
const SHADE_FS = /* glsl */ `${BAKE_PARS}
void main() {
  vec2 p = MIN + vUv * SIZE;
  vec2 h = uSun.xz;
  float l = max( length( h ), 1e-4 );
  h /= l;
  float slope = max( uSun.y / l, 0.02 );
  float s = 0.0;
  float t = 0.7;
  for ( int i = 0; i < 90; i ++ ) {
    s = max( s, cityAt( p + h * t ).r - t * slope );
    t += 1.0 + t * 0.012;
    if ( t * slope > 158.0 || t > 420.0 ) break;
  }
  gl_FragColor = vec4( s, 0.0, 0.0, 1.0 );
}`;

/** One layer of a slab: uSlab 0 A, 1 B, 2 C, 5 S (at the volume's cells). */
const PROBE_FS = /* glsl */ `${BAKE_PARS}
uniform int uSlab;
uniform sampler2D uTurn;
#ifdef COARSE
const int AZ = 9;
const int STEPS = 14;
const float FARTHER = 1.45;
#else
const int AZ = 14;
const int STEPS = 22;
const float FARTHER = 1.265;
#endif
const vec3 LUM = vec3( 0.2126, 0.7152, 0.0722 );
void main() {
  vec2 p = MIN + vUv * SIZE;
  if ( uSlab == 5 ) {
    // Buildings only from their own shade side: the mean of the cell.
    float s = 0.0;
    for ( int i = 0; i < 4; i ++ ) s += textureLod( uShade, vUv + ( vec2( float( i & 1 ), float( i >> 1 ) ) - 0.5 ) * 2.0 / SIZE, 0.0 ).r;
    gl_FragColor = vec4( s * 0.25, 0.0, 0.0, 1.0 );
    return;
  }
  float w = ( uLevel + 0.5 ) / ${f(CANYON_LEVELS)};
  float y = ${f(CANYON_TOP)} * w * w;
  // A cell inside a building takes the light of the open place nearest to it, so walls do not read the dark behind them.
  if ( cityAt( p ).r > y ) {
    bool found = false;
    for ( int r = 1; r <= 5 && ! found; r ++ ) {
      for ( int a = 0; a < 8; a ++ ) {
        float t = float( a ) * 0.785398;
        vec2 q = p + vec2( cos( t ), sin( t ) ) * float( r ) * 1.6;
        if ( cityAt( q ).r <= y ) { p = q; found = true; break; }
      }
    }
    if ( ! found ) y = cityAt( p ).r + 0.5;
  }
  vec3 flux = vec3( 0.0 );
  vec3 way = vec3( 0.0 );
  float sky = 0.0;
  vec3 skyWay = vec3( 0.0 );
  for ( int a = 0; a < AZ; a ++ ) {
    float t = ( float( a ) + 0.5 ) * ${f(2 * Math.PI)} / float( AZ );
    vec2 dir = vec2( cos( t ), sin( t ) );
    float low = -1.5707963;
    float d = 0.8;
    float before = 0.0;
    vec2 q0 = p;
    for ( int k = 0; k < STEPS; k ++ ) {
      vec2 q = p + dir * d;
      vec4 c = cityAt( q );
      float top = atan( c.r - y, d );
      if ( top > low ) {
        if ( uSlab > 0 ) {
          float cosine;
          float lit;
          if ( c.r - before > 1.5 && c.r > 1.5 ) {
            // A wall: which face, from which of the house's own two axes the step crossed it on.
            float turn = textureLod( uTurn, ( q - MIN ) / SIZE, 0.0 ).r * 1.5707963;
            vec2 ax = vec2( cos( turn ), - sin( turn ) );
            vec2 az = vec2( - ax.y, ax.x );
            float across = dot( dir, ax );
            vec2 n = cityAt( q0 + ax * dot( q - q0, ax ) ).r > before + 1.5 ? - sign( across ) * ax : - sign( dot( dir, az ) ) * az;
            cosine = max( dot( n, uSun.xz ), 0.0 );
            float foot = max( y + d * tan( max( low, -1.5 ) ), 0.0 );
            float s = textureLod( uShade, ( q0 - MIN ) / SIZE, 0.0 ).r;
            lit = clamp( ( c.r - max( s, foot ) ) / max( c.r - foot, 0.1 ), 0.0, 1.0 );
          } else {
            cosine = max( uSun.y, 0.0 );
            lit = step( textureLod( uShade, ( q - MIN ) / SIZE, 0.0 ).r, c.r + 0.3 );
          }
          vec3 rho = c.gba * cosine * lit;
          float s0 = sin( low );
          float s1 = sin( top );
          flux += rho * ( s1 - s0 );
          float flat_ = 0.5 * ( top + s1 * cos( top ) - low - s0 * cos( low ) );
          way += dot( rho, LUM ) * vec3( dir.x * flat_, 0.5 * ( s1 * s1 - s0 * s0 ), dir.y * flat_ );
        }
        low = top;
      }
      before = c.r;
      q0 = q;
      d *= FARTHER;
    }
    float h = max( low, 0.0 );
    float s = sin( h );
    sky += 1.0 - s;
    float f0 = 0.5 * ( 1.5707963 - h - s * cos( h ) );
    skyWay += vec3( dir.x * f0, 0.5 * ( 1.0 - s * s ), dir.y * f0 );
  }
  float norm = 0.5 / float( AZ );
  if ( uSlab == 0 ) gl_FragColor = vec4( sky, skyWay ) * norm;
  else if ( uSlab == 1 ) gl_FragColor = vec4( flux * norm, 1.0 );
  else gl_FragColor = vec4( way * norm, 1.0 );
}`;

/**
 * What the tiers under High read instead of the slabs, at a level: the light from all round (the sun's bounce, the sky's,
 * the lamps') as it is in this frame, and in alpha the share of the sky over level ground.
 */
const COMBINE_FS = /* glsl */ `
precision highp float;
precision highp sampler3D;
varying vec2 vUv;
uniform sampler3D uFrom;
uniform float uLevel;
uniform vec3 uSunLight;
uniform vec3 uSky;
uniform vec2 uLamps;
vec4 slab( float s ) { return textureLod( uFrom, vec3( vUv, ( s * ${f(CANYON_LEVELS)} + uLevel + 0.5 ) / ${f(DEPTH)} ), 0.0 ); }
void main() {
  vec4 a = slab( 0.0 );
  vec4 lamps = slab( 3.0 );
  vec3 c = uSunLight * slab( 1.0 ).rgb + uSky * ( 1.0 - a.x ) + 0.68 * uLamps.x * ( 1.0 - lamps.a * ( 1.0 - uLamps.y ) ) * lamps.rgb;
  gl_FragColor = vec4( c, clamp( a.x + 2.0 * a.z, 0.0, 1.0 ) );
}`;

const FLAT_FS = 'precision highp float; varying vec2 vUv; uniform sampler2D uFlat; void main() { gl_FragColor = texture2D( uFlat, vUv ); }';

const COPY_FS = /* glsl */ `
precision highp float;
precision highp sampler3D;
varying vec2 vUv;
uniform sampler3D uFrom;
uniform float uLevel;
void main() { gl_FragColor = textureLod( uFrom, vec3( vUv, ( uLevel + 0.5 ) / ${f(CANYON_LEVELS)} ), 0.0 ); }`;

const VS = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4( position.xy, 1.0, 1.0 ); }';

/** The sun's direction moving this far (radians) re-bakes S, B and C: every five seconds or so on High, every quarter minute elsewhere. */
const SUN_STEP = { high: 0.022, medium: 0.066, low: 0.066 } as const;
/** By night the moon sends back next to nothing: its slabs follow it in larger steps. */
const MOON_STEP = 0.15;
/** Strips a layer (or the shade map) is baked in, one a frame, while the sun's slabs are brought up to date: whole layers on High, thin ones where the GPU is shared. */
const STRIPS = { high: 1, medium: 8, low: 8 } as const;

export class CanyonLight {
  readonly target: THREE.WebGL3DRenderTarget;
  private readonly heights: Float32Array;
  readonly map: THREE.DataTexture;
  private readonly turns: THREE.DataTexture;
  private readonly shade: THREE.WebGLRenderTarget;
  private readonly shadeMat: THREE.ShaderMaterial;
  private readonly probeMat: THREE.ShaderMaterial;
  private readonly quad: FullScreenQuad;
  private readonly bakedSun = new THREE.Vector3(NaN, NaN, NaN);
  /** The next step of a running bake: 0 the shade map, then the layer of S, then B's and C's; -1 when none runs. */
  private step = -1;
  private strip = 0;
  private tier: keyof typeof STRIPS = 'high';
  private strips: number = STRIPS.high;
  /** The next level of X to be drawn, and the light it was last drawn whole in (its sum: a jump of it draws it whole again). */
  private level = 0;
  private drawnIn = NaN;
  private readonly flat: THREE.WebGLRenderTarget;
  private readonly combineMat: THREE.ShaderMaterial;
  private readonly flatMat: THREE.ShaderMaterial;
  private readonly coarseMat: THREE.ShaderMaterial;
  private fixed = false;
  /** Whole bakes of the sun's slabs so far. */
  bakes = 0;

  constructor(private readonly renderer: THREE.WebGLRenderer, layout: CityLayout, private readonly sources: readonly NightSource[]) {
    this.heights = cityHeights(layout);
    const half = new Uint16Array(this.heights.length);
    for (let i = 0; i < half.length; i++) half[i] = THREE.DataUtils.toHalfFloat(this.heights[i]!);
    this.turns = new THREE.DataTexture(cityTurns(layout), MAP, MAP, THREE.RedFormat, THREE.UnsignedByteType);
    this.turns.needsUpdate = true;
    this.map = new THREE.DataTexture(half, MAP, MAP, THREE.RGBAFormat, THREE.HalfFloatType);
    this.map.needsUpdate = true;
    const opts = { type: THREE.HalfFloatType, format: THREE.RGBAFormat, depthBuffer: false, stencilBuffer: false, generateMipmaps: false } as const;
    this.shade = new THREE.WebGLRenderTarget(MAP, MAP, { ...opts, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    this.target = new THREE.WebGL3DRenderTarget(CANYON_CELLS, CANYON_CELLS, DEPTH, { ...opts, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    const tex = this.target.texture as THREE.Data3DTexture;
    tex.name = 'canyon-light';
    // Every lit material's uniforms are cloned from the ShaderLib's: they must all keep this one texture.
    tex.isRenderTargetTexture = false;
    (tex as unknown as { clone: () => THREE.Texture }).clone = () => tex;
    const mat = (fragmentShader: string, uniforms: Record<string, THREE.IUniform>): THREE.ShaderMaterial =>
      new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader, uniforms, depthTest: false, depthWrite: false, toneMapped: false });
    const sun = { value: new THREE.Vector3(0, 1, 0) };
    this.shadeMat = mat(SHADE_FS, { uMap: { value: this.map }, uSun: sun });
    this.probeMat = mat(PROBE_FS, { uMap: { value: this.map }, uTurn: { value: this.turns }, uShade: { value: this.shade.texture }, uSun: sun, uLevel: { value: 0 }, uSlab: { value: 0 } });
    this.coarseMat = mat(PROBE_FS, this.probeMat.uniforms);
    this.coarseMat.defines = { COARSE: 1 };
    // A target cannot be read while it is drawn to, so a level of X goes through a flat one.
    this.flat = new THREE.WebGLRenderTarget(CANYON_CELLS, CANYON_CELLS, { ...opts, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
    this.combineMat = mat(COMBINE_FS, { uFrom: { value: tex }, uLevel: { value: 0 }, uSunLight: { value: new THREE.Vector3() }, uSky: { value: new THREE.Vector3() }, uLamps: { value: new THREE.Vector2() } });
    this.flatMat = mat(FLAT_FS, { uFlat: { value: this.flat.texture } });
    this.quad = new FullScreenQuad(this.probeMat);
  }

  /** S on the 1 m map: the height the buildings' shade reaches to. */
  get shadeMap(): THREE.Texture {
    return this.shade.texture;
  }

  get texture(): THREE.Texture {
    return this.target.texture;
  }

  /** The sky's slab and the night's, which never change. */
  private bakeFixed(): void {
    this.probeMat.uniforms.uSlab!.value = 0;
    for (let l = 0; l < CANYON_LEVELS; l++) this.layer(this.probeMat, l, l);
    const night = nightVolume(this.heights, this.sources);
    const copy = new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: COPY_FS, uniforms: { uFrom: { value: null }, uLevel: { value: 0 } }, depthTest: false, depthWrite: false, toneMapped: false });
    [night.rgb, night.dir].forEach((data, k) => {
      const half = new Uint16Array(data.length);
      for (let i = 0; i < half.length; i++) half[i] = THREE.DataUtils.toHalfFloat(data[i]!);
      const t = new THREE.Data3DTexture(half, CANYON_CELLS, CANYON_CELLS, CANYON_LEVELS);
      t.format = THREE.RGBAFormat;
      t.type = THREE.HalfFloatType;
      t.needsUpdate = true;
      copy.uniforms.uFrom!.value = t;
      for (let l = 0; l < CANYON_LEVELS; l++) this.layer(copy, l, (3 + k) * CANYON_LEVELS + l);
      t.dispose();
    });
    copy.dispose();
    this.fixed = true;
  }

  private layer(mat: THREE.ShaderMaterial, level: number, layer: number): void {
    mat.uniforms.uLevel!.value = level;
    this.renderer.setRenderTarget(this.target, layer);
    this.quad.material = mat;
    this.quad.render(this.renderer);
  }

  setQuality(q: keyof typeof STRIPS): void {
    if (q === this.tier) return;
    // C is High's alone, and X the others'.
    if (q === 'high') this.bakedSun.set(NaN, NaN, NaN);
    this.drawnIn = NaN;
    this.tier = q;
    this.strips = STRIPS[q];
    this.strip = 0;
  }

  /** X in the frame's light: a level a frame, or all of them at once when the light has jumped. A level costs an integrated GPU under 0.1 ms. */
  private combine(f: CanyonFrame): void {
    const u = this.combineMat.uniforms;
    const more = bounceGain(f.sunY.x);
    (u.uSunLight!.value as THREE.Vector3).copy(f.sun).multiplyScalar(more);
    (u.uSky!.value as THREE.Vector3).copy(f.sky).multiplyScalar(f.mode.z);
    (u.uLamps!.value as THREE.Vector2).set(f.lamps.x, f.lamps.y);
    const sum = f.sun.x + f.sun.y + f.sun.z + f.sky.x + f.sky.y + f.sky.z + f.lamps.x;
    const jump = !(Math.abs(sum - this.drawnIn) < 0.15 * Math.max(sum, this.drawnIn));
    if (jump || this.level === 0) this.drawnIn = sum;
    if (jump) this.level = 0;
    do {
      u.uLevel!.value = this.level;
      this.renderer.setRenderTarget(this.flat);
      this.quad.material = this.combineMat;
      this.quad.render(this.renderer);
      this.renderer.setRenderTarget(this.target, 5 * CANYON_LEVELS + this.level);
      this.quad.material = this.flatMat;
      this.quad.render(this.renderer);
      this.level = (this.level + 1) % CANYON_LEVELS;
    } while (jump && this.level > 0);
  }

  /** One strip of the running bake's step, of `strips`. */
  private runStep(strips: number): void {
    for (const t of [this.shade, this.target]) {
      const rows = Math.ceil(t.height / strips);
      t.scissorTest = strips > 1;
      t.scissor.set(0, this.strip * rows, t.width, rows);
    }
    if (this.step === 0) {
      this.renderer.setRenderTarget(this.shade);
      this.quad.material = this.shadeMat;
      this.quad.render(this.renderer);
    } else if (this.step === 1) {
      this.probeMat.uniforms.uSlab!.value = 5;
      this.layer(this.probeMat, 0, DEPTH - 1);
    } else {
      const k = this.step - 2;
      const l = k >> 1;
      this.probeMat.uniforms.uSlab!.value = 1 + (k & 1);
      this.layer(this.tier === 'high' ? this.probeMat : this.coarseMat, l, (1 + (k & 1)) * CANYON_LEVELS + l);
    }
    this.shade.scissorTest = this.target.scissorTest = false;
    if (++this.strip < strips) return;
    this.strip = 0;
    // The tiers under High do not read C.
    this.step += this.step >= 2 && this.tier !== 'high' ? 2 : 1;
    if (this.step >= 2 + 2 * CANYON_LEVELS) {
      this.step = -1;
      this.bakes++;
    }
  }

  /** Follows the sun: a jump (dusk and dawn, a new game) is baked at once on High; where the GPU is shared that froze the picture for a second, and it goes in strips like the slow turn, a strip a frame. Outside a frame's own draw. */
  update(sun: THREE.Vector3, night: boolean, f: CanyonFrame): void {
    const turned = this.bakedSun.angleTo(sun);
    const step = night ? MOON_STEP : SUN_STEP[this.tier];
    const jump = !(turned < step * 4);
    const still = this.fixed && !jump && this.step < 0 && turned < step;
    if (still && this.tier === 'high') return;
    const r = this.renderer;
    const target = r.getRenderTarget();
    const auto = r.autoClear;
    r.autoClear = false;
    try {
      if (still) { this.combine(f); return; }
      const first = !this.fixed;
      if (first) this.bakeFixed();
      if (jump || (this.step < 0 && turned >= step)) {
        this.bakedSun.copy(sun);
        (this.probeMat.uniforms.uSun!.value as THREE.Vector3).copy(sun);
        this.step = 0;
        this.strip = 0;
      }
      if (first || (jump && this.strips === 1)) while (this.step >= 0) this.runStep(1);
      else if (this.step >= 0) this.runStep(this.strips);
      if (this.tier !== 'high') this.combine(f);
    } finally {
      r.autoClear = auto;
      r.setRenderTarget(target);
    }
  }

  /** 0..1: the share of the sky's light that reaches flat ground at a point, past the buildings round it. */
  openness(x: number, y: number, z: number): number {
    return openness(this.heights, x, y, z);
  }

  /** 0..1: the share of the ground ahead of a point that the sun reaches. */
  sunlit(x: number, z: number, look: THREE.Vector3, sun: THREE.Vector3): number {
    return sunlit(this.heights, x, z, look, sun);
  }

  /** After a context restore, or a change of what is baked: everything again at the next update. */
  invalidate(): void {
    this.fixed = false;
    this.drawnIn = NaN;
    this.bakedSun.set(NaN, NaN, NaN);
  }

  dispose(): void {
    this.target.dispose();
    this.shade.dispose();
    this.map.dispose();
    this.turns.dispose();
    this.shadeMat.dispose();
    this.probeMat.dispose();
    this.coarseMat.dispose();
    this.combineMat.dispose();
    this.flatMat.dispose();
    this.flat.dispose();
    this.quad.dispose();
  }
}

/**
 * The frame's light for the patched chunks, carried to every lit program in three's light-probe uniform (nine vec3s it
 * refreshes with the other lights): no program of ours reads it as a probe.
 */
export class CanyonFrame {
  readonly probe = new THREE.LightProbe();
  /** x: how much of the sun's or the moon's disc is behind cloud: its light still falls, from all over the deck, but nothing mirrors the disc. */
  readonly veil = this.probe.sh.coefficients[0]!;
  /** The sun's irradiance on a surface facing it. */
  readonly sun = this.probe.sh.coefficients[1]!;
  /** x: the lamps' strength (their slabs hold unit sources of their own colour); y: the share of the shops still lit; z: how much more of the light about a surface turned up gets than one on edge (under High). */
  readonly lamps = this.probe.sh.coefficients[2]!;
  /** x: 1 while the volume lights the city (0: none, the light is three's own); y: from how far (m) the buildings' baked shade stands in for the shadow map (-1: the cascade does it); z: how much of the light the sky sends the walls and streets comes back off them. */
  readonly mode = this.probe.sh.coefficients[3]!;

  /** x: the sine of the sun's elevation; y, z: the way along the front of the nearest shop's room. */
  readonly sunY = this.probe.sh.coefficients[4]!;
  /** The sky's irradiance on open ground. */
  readonly sky = this.probe.sh.coefficients[5]!;

  /** The nearest shop's room (city/placeView.ts), x along its front and z out of it (sunY): least x, least z, floor; most x, most z, ceiling; its lamps' irradiance (0: no room near). */
  readonly roomMin = this.probe.sh.coefficients[6]!;
  readonly roomMax = this.probe.sh.coefficients[7]!;
  readonly roomLight = this.probe.sh.coefficients[8]!;

  constructor() {
    this.probe.name = 'canyon-light';
    this.probe.intensity = 1;
    for (const c of this.probe.sh.coefficients) c.set(0, 0, 0);
  }
}

/** The chunk functions: declared once, before three's own light functions. */
export const CANYON_PARS = /* glsl */ `
#if defined( USE_LIGHT_PROBES )
#ifndef GTA7_OPEN_COUNTRY
uniform highp sampler3D gta7Canyon;
#endif
// How much more light comes from the side it is sent from: at 2 none reaches the far side. A person is small beside a cell,
// with lit things on every side of him, and his far side gets a share (crowd.ts).
#ifdef GTA7_NEAR_FILL
#define GTA7_WAY 0.7
#else
#define GTA7_WAY 2.0
#endif
#define GTA7_VEIL lightProbe[ 0 ].x
#define GTA7_SUN lightProbe[ 1 ]
#define GTA7_LAMPS lightProbe[ 2 ]
#define GTA7_MODE lightProbe[ 3 ]
// Nearer than this (m) the sun's shadow map covers everything: 45 m ahead of the lens it is 150 m wide.
#define GTA7_CASCADE_EDGE ( GTA7_MODE.y < 0.0 ? 18.0 : 0.0 )
#define GTA7_SUNY lightProbe[ 4 ].x
#define GTA7_SKY lightProbe[ 5 ]
#define GTA7_ROOM_TURN lightProbe[ 4 ].yz
#define GTA7_ROOM_MIN lightProbe[ 6 ]
#define GTA7_ROOM_MAX lightProbe[ 7 ]
#define GTA7_ROOM_LIGHT lightProbe[ 8 ]
// How far inside the nearest shop's room a point is: its lamps light what is in there, not the sky (city/placeView.ts).
float gta7InRoom( vec3 p ) {
  if ( GTA7_ROOM_LIGHT.x <= 0.0 ) return 0.0;
  vec2 q = vec2( dot( p.xz, GTA7_ROOM_TURN ), dot( vec2( - p.x, p.z ), GTA7_ROOM_TURN.yx ) );
  vec2 e = min( q - GTA7_ROOM_MIN.xy, GTA7_ROOM_MAX.xy - q );
  return smoothstep( - 0.35, 0.35, min( e.x, e.y ) ) * step( p.y, GTA7_ROOM_MAX.z ) * step( GTA7_ROOM_MIN.z - 0.5, p.y );
}
#ifdef GTA7_OPEN_COUNTRY
// Keep the open-sky terms below, with no city volume or building shadows.
vec4 gta7Slab( vec2 uv, float level, float slab ) { return vec4( 0.0 ); }
float gta7InCity( vec2 uv ) { return 0.0; }
float gta7CitySun( vec3 p, vec3 n ) { return 1.0; }
#else
vec4 gta7Slab( vec2 uv, float level, float slab ) {
  return textureLod( gta7Canyon, vec3( uv, ( slab * ${f(CANYON_LEVELS)} + level ) / ${f(DEPTH)} ), 0.0 );
}
// 0 in the open country and on the sea, 1 over the city.
float gta7InCity( vec2 uv ) {
  vec2 e = min( uv, 1.0 - uv );
  return smoothstep( 0.0, 0.03, min( e.x, e.y ) );
}
// The sun past the shadow map: 0 where a building stands in its way.
float gta7CitySun( vec3 p, vec3 n ) {
  vec3 q = p + n * 2.4;
  vec2 uv = ( q.xz - ${f(CANYON_MIN)} ) / ${f(CANYON_SIZE)};
  float k = gta7InCity( uv );
  if ( k <= 0.0 ) return 1.0;
  float s = textureLod( gta7Canyon, vec3( uv, ${f((DEPTH - 0.5) / DEPTH)} ), 0.0 ).r;
  return mix( 1.0, smoothstep( -1.6, 1.6, q.y - s ), k );
}
#endif
#if NUM_DIR_LIGHTS > 1
struct Gta7Sky { float open; float seen; float along; vec3 back; vec3 around; };
// At a point: how much of the baked sky's light a surface facing n gets (open), the share of sky a reflection along r
// meets (along), the light coming back off the walls and streets on the surface (back) and the radiance a reflection meets
// where it misses the sky (around).
Gta7Sky gta7Sky( vec3 p, vec3 n, vec3 r ) {
  Gta7Sky o;
  vec3 q = p + n * 1.7;
  vec2 uv = ( q.xz - ${f(CANYON_MIN)} ) / ${f(CANYON_SIZE)};
  float level = clamp( sqrt( max( q.y, 0.0 ) / ${f(CANYON_TOP)} ) * ${f(CANYON_LEVELS)}, 0.5, ${f(CANYON_LEVELS - 0.5)} );
  float k = gta7InCity( uv );
  // The open plain: half the sphere is sky, the rest ground of a middling albedo in the sun.
  vec4 a = mix( vec4( 0.5, 0.0, 0.25, 0.0 ), gta7Slab( uv, level, 0.0 ), k );
  vec3 openB = vec3( 0.105, 0.1, 0.085 ) * max( GTA7_SUNY, 0.0 );
  vec3 b = mix( openB, gta7Slab( uv, level, 1.0 ).rgb, k );
  vec3 c = mix( vec3( 0.0, - 0.5 * 0.1 * max( GTA7_SUNY, 0.0 ), 0.0 ), gta7Slab( uv, level, 2.0 ).rgb, k );
  float full = 0.5 + 0.5 * n.y;
  o.seen = clamp( a.x + 2.0 * dot( a.yzw, n ), 0.0, 1.0 );
  o.open = min( o.seen / max( full, 0.12 ), 1.0 );
  float ahead = 0.5 + 0.5 * r.y;
  o.along = clamp( ( a.x + 2.0 * dot( a.yzw, r ) ) / max( ahead, 0.12 ), 0.0, 1.0 );
  float lb = max( dot( b, vec3( 0.2126, 0.7152, 0.0722 ) ), 1e-5 );
  vec3 tint = b / lb;
  // The volume holds one bounce. Under a high sun the ground is far the brightest thing about, and what goes on from wall
  // to wall is much of what a front in shade gets.
  vec3 sent = GTA7_SUN * ( 1.0 + 0.6 * smoothstep( 0.36, 0.85, GTA7_SUNY ) );
  // What the sky lights comes back too: everything a surface sees that is not sky.
  vec3 dim = GTA7_SKY * GTA7_MODE.z;
  o.back = sent * tint * max( lb + GTA7_WAY * dot( c, n ), 0.0 ) + dim * ( 1.0 - o.seen );
  o.around = ( sent * tint * max( lb + 2.0 * dot( c, r ), 0.0 ) + dim ) * RECIPROCAL_PI;
  if ( GTA7_LAMPS.x > 0.0 ) {
    vec4 lit = gta7Slab( uv, level, 3.0 );
    // GTA7_LAMPS: x the night, y the share of the shops still lit.
    float on = GTA7_LAMPS.x * k * ( 1.0 - lit.a * ( 1.0 - GTA7_LAMPS.y ) );
    vec3 l = lit.rgb;
    vec3 m = gta7Slab( uv, level, 4.0 ).rgb;
    float ll = max( dot( l, vec3( 0.2126, 0.7152, 0.0722 ) ), 1e-6 );
    o.back += on * l * max( 1.0 + GTA7_WAY * dot( m, n ) / ll, 0.0 );
    o.around += on * l * max( 1.0 + 2.0 * dot( m, r ) / ll, 0.0 ) * RECIPROCAL_PI;
  }
  return o;
}
#endif
#endif
`;

/** What the sun's bounce is raised by for the bounces after the first, under a high sun (as in gta7Sky). */
export function bounceGain(sunY: number): number {
  return 1 + 0.6 * THREE.MathUtils.smoothstep(sunY, 0.36, 0.85);
}

/** In lights_fragment_end, before three hands the indirect light to the material. */
export const CANYON_APPLY = /* glsl */ `
#if defined( USE_LIGHT_PROBES ) && defined( RE_IndirectDiffuse )
#if NUM_DIR_LIGHTS < 2
// Under High (whose near shadow is a second light): one read of the light already put together (COMBINE_FS), and none in
// the country. Its light has no side it comes from but up and down (GTA7_LAMPS.z: the pavement sends the sun's up, the
// lamps send theirs down).
if ( GTA7_MODE.x > 0.5 ) {
  vec3 gta7N = transformDirectionByInverseViewMatrix( geometryNormal, viewMatrix );
  vec3 gta7Q = gta7P + gta7N * 2.2;
  vec2 gta7Uv = ( gta7Q.xz - ${f(CANYON_MIN)} ) / ${f(CANYON_SIZE)};
  float gta7K = gta7InCity( gta7Uv );
  vec4 gta7X = vec4( GTA7_SUN * vec3( 0.105, 0.1, 0.085 ) * max( GTA7_SUNY, 0.0 ) + 0.5 * GTA7_MODE.z * GTA7_SKY, 1.0 );
  if ( gta7K > 0.0 ) {
    float gta7L = clamp( sqrt( max( gta7Q.y, 0.0 ) * ${f(1 / CANYON_TOP)} ) * ${f(CANYON_LEVELS)}, 0.5, ${f(CANYON_LEVELS - 0.5)} );
    gta7X = mix( gta7X, gta7Slab( gta7Uv, gta7L, 5.0 ), gta7K );
  }
  gta7X.a = mix( gta7X.a, 1.0, clamp( ( 1.0 - gta7In.y ) * 1.25, 0.0, 1.0 ) );
  irradiance = irradiance * gta7X.a + gta7X.rgb * ( 1.0 + GTA7_LAMPS.z * gta7N.y );
  iblIrradiance *= gta7X.a;
  #if defined( RE_IndirectSpecular )
    vec3 gta7Around = gta7X.rgb * ( RECIPROCAL_PI * ( 1.0 - gta7X.a ) );
    radiance = radiance * gta7X.a + gta7Around;
    clearcoatRadiance = clearcoatRadiance * gta7X.a + gta7Around;
  #endif
  #ifdef GTA7_NEAR_FILL
    irradiance *= GTA7_NEAR_FILL;
    iblIrradiance *= GTA7_NEAR_FILL;
  #endif
}
#else
if ( GTA7_MODE.x > 0.5 ) {
  vec3 gta7N = transformDirectionByInverseViewMatrix( geometryNormal, viewMatrix );
  vec3 gta7R = transformDirectionByInverseViewMatrix( reflect( - geometryViewDir, geometryNormal ), viewMatrix );
  Gta7Sky gta7S = gta7Sky( gta7P, gta7N, gta7R );
  // Under a garage's roof the interior's own shares hold (interiorLight.ts: gta7In.y is the sun's); the city's would dim it twice.
  float gta7Room = clamp( ( 1.0 - gta7In.y ) * 1.25, 0.0, 1.0 );
  gta7S.open = mix( gta7S.open, 1.0, gta7Room );
  gta7S.along = mix( gta7S.along, 1.0, gta7Room );
  irradiance = irradiance * gta7S.open + gta7S.back;
  iblIrradiance *= gta7S.open;
  #ifdef GTA7_NEAR_FILL
    irradiance *= GTA7_NEAR_FILL;
    iblIrradiance *= GTA7_NEAR_FILL;
  #endif
  #if defined( RE_IndirectSpecular )
    radiance = radiance * gta7S.along + gta7S.around * ( 1.0 - gta7S.along );
    clearcoatRadiance = clearcoatRadiance * gta7S.along + gta7S.around * ( 1.0 - gta7S.along );
  #endif
}
#endif
#endif
`;
