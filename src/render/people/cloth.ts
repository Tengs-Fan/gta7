// Clothes in other colours: where a person's shirt or trousers are of one plain colour (src/assets/people/cloth.json, found
// by scripts/assets/people/cloth.mjs), some of those who wear them have them in another, folds and shading kept. Texels
// of any other colour (skin, prints, belts, shoes) are left as they are.
import * as THREE from 'three';
import CLOTH from '../../assets/people/cloth.json';
import type { Character } from '../../sim/entities';
import { OUTFITS, outfitOf } from '../../sim/outfits';
import { hash } from './body';

type Key = number[];
const cloth = CLOTH as Record<string, { top?: Key; legs?: Key; apart?: number }>;

/** What people wear, in sRGB: shirts and jackets, then trousers and skirts. */
const TOPS = [0x23262c, 0xd8d4cb, 0x6d7379, 0x22314f, 0x5a1f27, 0x3f4a35, 0x7d8fa6, 0x8c6a4a, 0x2f5a5c, 0xa85a3c, 0xc7a65b, 0x4d3a5c];
const LEGS = [0x1f2126, 0x2c3a55, 0x4a5d7c, 0x6b6250, 0x8a7d66, 0x3b3a37, 0x4b4f38];
const linear = (list: number[]) => list.map((h) => new THREE.Color(h));
const tops = linear(TOPS);
const legs = linear(LEGS);

/** Whether a body can be dressed in other colours at all. */
export const plain = (name: string): boolean => !!(cloth[name]?.top || cloth[name]?.legs);

/** The keys of `name`'s clothes for the shader: the colour of each and how far off it a texel may be; none is a spread of 0. */
export function clothKeys(name: string): [THREE.Vector4, THREE.Vector4] {
  const of = (k?: Key) => (k ? new THREE.Vector4(k[0], k[1], k[2], k[3]) : new THREE.Vector4(1, 1, 1, 0));
  return [of(cloth[name]?.top), of(cloth[name]?.legs)];
}

/** Whose clothes are dyed by where they lie on his atlas and not by their colour: the player, in denim above and below. */
export const cutOut = (name: string): number => (name === 'male_adult_12' ? 1 : 0);

/**
 * Where on `name`'s atlas the trousers lie that a shirt's new colour must keep off (v from, to; none: 1, 0): in the
 * corners beside the trunk, at the top for the men and the bottom for the women.
 */
export function trousersAt(name: string): THREE.Vector2 {
  if (!cloth[name]?.apart) return new THREE.Vector2(1, 0);
  return name.includes('female') ? new THREE.Vector2(0.5, 1) : new THREE.Vector2(0, 0.428);
}

const T = new THREE.Color();
const HSL = { h: 0, s: 0, l: 0 };
/** A colour as cloth has it that has been washed: less of it, and never the brightest there is. */
const washed = (hex: number): THREE.Color => {
  T.set(hex).getHSL(HSL, THREE.SRGBColorSpace);
  return T.setHSL(HSL.h, HSL.s * 0.72, Math.min(HSL.l, 0.8) * 0.92, THREE.SRGBColorSpace);
};
/**
 * The colours `c` wears them in, as two texels (linear colour, how much of it) into `out`. A gang's, a guest's in a
 * multiplayer room, a named man's and those worn for work are the simulation's (they say who he is); one in three of the others wears what
 * he was photographed in, and so does the player here till he buys something else (sim/outfits.ts).
 */
export function dye(c: Character, local: boolean, out: Float32Array): void {
  const told = !!c.appearance.wear || c.role === 'gang' || c.role === 'mission' || (c.role === 'player' && !local);
  const bought = local && c.role === 'player' && (outfitOf(c.appearance) ?? OUTFITS[0]) !== OUTFITS[0];
  if (bought) {
    [c.appearance.shirt, c.appearance.pants].forEach((h, i) => {
      T.set(h);
      out.set([T.r, T.g, T.b, 1], i * 4);
    });
    return;
  }
  const own = local || (!told && c.role !== 'civilian');
  [tops, legs].forEach((list, i) => {
    const as = told ? washed(i ? c.appearance.pants : c.appearance.shirt) : list[Math.floor(hash(c.id, 51 + i) * list.length)]!;
    out[i * 4] = as.r;
    out[i * 4 + 1] = as.g;
    out[i * 4 + 2] = as.b;
    out[i * 4 + 3] = own || (!told && hash(c.id, 61 + i) < 0.34) ? 0 : 1;
  });
}

/** Colours the cloth in the fragment shader: `vTop` and `vLegs` as dye gives them, the keys as uniforms. */
export const CLOTH_PARS = `
uniform vec4 clothKeys[ 2 ];
uniform float clothCut;
uniform vec2 clothApart;
flat varying vec4 vTop;
flat varying vec4 vLegs;
// How much of a texel is cloth of the key's colour, and the light on it.
vec2 clothAt( vec3 c, vec4 key ) {
	if ( key.a <= 0.0 ) return vec2( 0.0, 1.0 );
	float k = dot( c, key.rgb ) / dot( key.rgb, key.rgb );
	// (How far from the key's colour whatever the light in the photograph: cloth.mjs off.)
	float off = length( c - key.rgb * k ) / ( length( c ) + 0.03 );
	return vec2( ( 1.0 - smoothstep( key.a * 0.75, key.a * 1.25, off ) ) * smoothstep( 0.12, 0.25, k ) * ( 1.0 - smoothstep( 3.5, 4.5, k ) ), k );
}
// The light on it as the folds of the new cloth: those of black cloth are deeper than they look in light, those of a white
// shirt hardly show in a photograph and are drawn deeper.
float foldsOf( float k, vec4 key ) {
	return pow( clamp( k, 1.0, 4.5 ), 0.75 ) * pow( min( k, 1.0 ), mix( 0.75, 2.1, smoothstep( 0.06, 0.45, dot( key.rgb, vec3( 0.2126, 0.7152, 0.0722 ) ) ) ) );
}
// The weave: a twill of threads 3 texels (some 3 mm) wide and yarn that is not even, each gone before it is finer than a pixel.
float weaveAt( vec2 px, float per ) {
	float twill = sin( ( px.x + px.y ) * 2.0944 ) * ( 1.0 - smoothstep( 0.6, 1.4, per ) );
	vec2 yarn = fract( sin( floor( px / vec2( 2.0, 4.0 ) ) * vec2( 12.9898, 78.233 ) ) * 43758.5453 ) - 0.5;
	return 1.0 + 0.1 * twill + 0.09 * ( yarn.x + yarn.y ) * ( 1.0 - smoothstep( 1.2, 3.0, per ) );
}
// The player's jacket and jeans, by where they lie on his atlas (2048 x 1024): how much of each, and the light on it.
vec4 cutAt( vec3 c, vec2 at ) {
	bool side = at.x < 312.0 || at.x > 712.0;
	float l = dot( c, vec3( 0.2126, 0.7152, 0.0722 ) );
	bool body = at.x > 335.0 && at.x < 700.0 && at.y > 90.0 && at.y < 900.0;
	bool arm = side && at.y >= 440.0 && at.y < 852.0;
	bool hem = at.x > 278.0 && at.x < 746.0 && at.y > 925.0;
	// (His shoes lie between: white.)
	float top = body || arm || hem ? ( at.y > 610.0 ? 1.0 - smoothstep( 0.22, 0.32, l ) : 1.0 ) : 0.0;
	return vec4( top, l / 0.055, side && at.y < 440.0 ? 1.0 : 0.0, l / 0.16 );
}`;
export const CLOTH_MAP = `
	vec2 clothPx = vMapUv * vec2( 2048.0, 1024.0 );
	float clothPer = max( length( dFdx( clothPx ) ), length( dFdy( clothPx ) ) );
	// (The body's half of the atlas: not the head's.)
	if ( vMapUv.x < 0.5 && vTop.a + vLegs.a > 0.0 ) {
		vec3 c = diffuseColor.rgb;
		vec2 top = clothAt( c, clothKeys[ 0 ] );
		if ( abs( vMapUv.x - 0.25 ) > 0.095 && vMapUv.y > clothApart.x && vMapUv.y < clothApart.y ) top.x = 0.0;
		vec2 legs = clothAt( c, clothKeys[ 1 ] );
		if ( clothCut > 0.5 ) {
			vec4 cut = cutAt( c, vMapUv * vec2( 2048.0, 1024.0 ) );
			top = cut.xy;
			legs = cut.zw;
		}
		legs.x *= 1.0 - top.x;
		float weave = weaveAt( clothPx, clothPer );
		float topFolds = clothCut > 0.5 ? pow( top.y, 0.75 ) : foldsOf( top.y, clothKeys[ 0 ] );
		float legFolds = clothCut > 0.5 ? pow( legs.y, 0.75 ) : foldsOf( legs.y, clothKeys[ 1 ] );
		diffuseColor.rgb = mix( c, vTop.rgb * topFolds * weave, top.x * vTop.a );
		diffuseColor.rgb = mix( diffuseColor.rgb, vLegs.rgb * legFolds * weave, legs.x * vLegs.a );
	}`;
