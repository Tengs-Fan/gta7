// The mountains' ground, scanned (scripts/assets/bake/alpine.py): two rock walls, scree, grass, the pines' floor, snow and the
// shore's stones, a layer each of two texture arrays, so a material that wears all seven spends two texture units on them.
// The layers' colours have the same mean light; what wears them gives each its own. STRATA_GLSL lays them on a slope from the
// three axes, in world metres.

import * as THREE from 'three';
import { assets } from '../assets';

/** The layers, in the bake's order. */
export const STRATA = { slab: 0, blocks: 1, scree: 2, grass: 3, needles: 4, snow: 5, shingle: 6 } as const;
const LAYERS = 7;
/** The layers' mean light (linear), as baked. */
const MEAN = 0.2;

interface Strata {
  colour: THREE.DataArrayTexture;
  relief: THREE.DataArrayTexture;
}
let made: Strata | undefined;

/** The picture's layers as an array. The bake stacks them upwards and the library's pictures stand on their heads, so the first comes first. */
function layered(id: string, srgb: boolean): THREE.DataArrayTexture {
  const image = assets.texture(id)?.image as ImageBitmap | undefined;
  let size = 1;
  let data: Uint8Array<ArrayBuffer>;
  if (image && image.height === image.width * LAYERS && typeof document !== 'undefined') {
    size = image.width;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = image.height;
    const c = canvas.getContext('2d', { willReadFrequently: true })!;
    c.drawImage(image, 0, 0);
    data = new Uint8Array(size * size * LAYERS * 4);
    for (let k = 0; k < LAYERS; k++) data.set(c.getImageData(0, k * size, size, size).data, k * size * size * 4);
  } else {
    data = new Uint8Array(LAYERS * 4).fill(srgb ? 124 : 128);
  }
  const t = new THREE.DataArrayTexture(data, size, size, LAYERS);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  t.name = id;
  t.needsUpdate = true;
  return t;
}

/** One pair for everything that wears them. */
export function strata(): Strata {
  return (made ??= { colour: layered('tex.alpine.albedo', true), relief: layered('tex.alpine.normal', false) });
}

/**
 * `strataAt` reads one layer on one plane: its colour over its mean (1 on the whole), and its tilt (xy) and height (z).
 * `strataWall` lays one on all three sides of a rock: the colour, the tilt as a world vector to add to the normal, the height.
 * The derivatives are the caller's, so the reads may stand in branches.
 */
export const STRATA_GLSL = /* glsl */ `
uniform highp sampler2DArray uStrata;
uniform highp sampler2DArray uStrataRelief;
vec3 strataAt( vec2 uv, vec2 dx, vec2 dy, float layer, out vec3 tilt ) {
  tilt = textureGrad( uStrataRelief, vec3( uv, layer ), dx, dy ).rgb;
  tilt.xy = tilt.xy * 2.0 - 1.0;
  return textureGrad( uStrata, vec3( uv, layer ), dx, dy ).rgb * ${(1 / MEAN).toFixed(1)};
}
vec3 strataSides( vec3 n ) {
  vec3 w = abs( n );
  w *= w;
  w *= w;
  w /= w.x + w.y + w.z + 1e-5;
  // A side that would show by a tenth or less is not read.
  w = max( w - 0.1, 0.0 );
  return w / ( w.x + w.y + w.z );
}
vec3 strataWall( vec3 p, vec3 dx, vec3 dy, vec3 w, vec3 n, float metres, float layer, out vec4 tilt ) {
  p /= metres; dx /= metres; dy /= metres;
  vec3 c = vec3( 0.0 ), t;
  tilt = vec4( 0.0 );
  if ( w.x > 0.0 ) {
    float s = n.x < 0.0 ? 1.0 : -1.0;
    c += w.x * strataAt( vec2( s * p.z, p.y ), vec2( s * dx.z, dx.y ), vec2( s * dy.z, dy.y ), layer, t );
    tilt += w.x * vec4( 0.0, t.y, s * t.x, t.z );
  }
  if ( w.y > 0.0 ) {
    c += w.y * strataAt( vec2( p.x, -p.z ), vec2( dx.x, -dx.z ), vec2( dy.x, -dy.z ), layer, t );
    tilt += w.y * vec4( t.x, 0.0, -t.y, t.z );
  }
  if ( w.z > 0.0 ) {
    float s = n.z < 0.0 ? -1.0 : 1.0;
    c += w.z * strataAt( vec2( s * p.x, p.y ) + 0.37, vec2( s * dx.x, dx.y ), vec2( s * dy.x, dy.y ), layer, t );
    tilt += w.z * vec4( s * t.x, t.y, 0.0, t.z );
  }
  return c;
}`;
