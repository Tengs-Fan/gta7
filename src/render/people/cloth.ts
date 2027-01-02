// Clothes, hair and skin in other colours: what each texel of a person's atlas is, is in its alpha
// (scripts/assets/people/masks.mjs), and the mean colour of each in src/assets/people/cloth.json. A shirt dyed keeps its
// folds, its seams and the tones of its pattern; belts, shoes, badges and eyes stay as they are.
import * as THREE from 'three';
import CLOTH from '../../assets/people/cloth.json';
import type { Character } from '../../sim/entities';
import { OUTFITS, outfitOf } from '../../sim/outfits';
import { hash } from './body';

type Mean = number[];
const cloth = CLOTH as Record<string, { top?: Mean; legs?: Mean; skin?: Mean; hair?: Mean; suit?: number }>;

/**
 * What people wear, in sRGB, and how often: shirts and jackets, then trousers and skirts. Nearly all of a street is black,
 * grey, navy, white and beige; a strong colour turns up now and then. (Dark ones are nearly grey: in full sun navy with
 * five times as much blue as red in it is royal blue.)
 */
const TOPS: ReadonlyArray<readonly [number, number]> = [
  [0x202124, 18], [0x2a2d33, 13], [0x3a3c40, 9], [0x6c6f74, 9], [0x98999b, 7], [0xcfccc4, 11], [0x7a828e, 6], [0x8b8069, 5], [0xa89c86, 5], [0x4a4438, 4],
  [0x44483c, 4], [0x4b2a2d, 3.5], [0x33494a, 3], [0x8a5a44, 2], [0xa38c5c, 2.5], [0x4d6076, 5], [0xa9bccb, 4], [0x6e3a34, 2], [0x9a8a93, 2], [0xa8812f, 1.5],
];
const LEGS: ReadonlyArray<readonly [number, number]> = [[0x1f2023, 24], [0x2d3139, 20], [0x434c5b, 16], [0x5f6a79, 9], [0x3a3936, 10], [0x645d50, 8], [0x857b68, 7], [0x484a3e, 4]];
/** Jacket and trousers of one cloth. */
const SUITS: ReadonlyArray<readonly [number, number]> = [[0x1c1d20, 20], [0x25282f, 24], [0x3b3e44, 20], [0x5b5f66, 10], [0x4a4138, 8], [0x8a8172, 4]];
/** Hair, and how often: dark mostly. */
const HAIRS: ReadonlyArray<readonly [number, number]> = [[0x17130f, 26], [0x2a1e16, 24], [0x46301f, 18], [0x634830, 9], [0x8c7350, 6], [0x55301f, 2], [0x6f6b66, 5]];
const linear = (list: ReadonlyArray<readonly [number, number]>) => list.map(([h, often]) => ({ as: new THREE.Color(h), often }));
const tops = linear(TOPS);
const legs = linear(LEGS);
const suits = linear(SUITS);
const hairs = linear(HAIRS);
/** The one of `list` at `u` (0..1) of all that is worn. */
const pick = (list: typeof tops, u: number): THREE.Color => {
  let at = u * list.reduce((sum, e) => sum + e.often, 0);
  for (const e of list) if ((at -= e.often) < 0) return e.as;
  return list[0]!.as;
};
/** How light a linear colour looks (0..1), and how far apart two must be for the clothes to be told from each other. */
const light = (r: number, g: number, b: number) => Math.cbrt(0.2126 * r + 0.7152 * g + 0.0722 * b);
const TOLD_APART = 0.12;
const luma = (c: readonly number[]) => 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!;

/** Whether a body can be dressed in other colours at all. */
export const plain = (name: string): boolean => !!(cloth[name]?.top || cloth[name]?.legs);

const NONE: Mean = [1, 1, 1];
/** The means of `name`'s top, trousers and hair for the shader; none is a last number of 0. */
export function clothKeys(name: string): [THREE.Vector4, THREE.Vector4, THREE.Vector4] {
  const of = (k?: Mean) => new THREE.Vector4(...((k ?? NONE) as [number, number, number]), k ? 1 : 0);
  const c = cloth[name];
  return [of(c?.top), of(c?.legs), of(c?.hair)];
}

/** Whose clothes are dyed by where they lie on his atlas and not by their colour: the player, in denim above and below. */
export const cutOut = (name: string): number => (name === 'male_adult_12' ? 1 : 0);

const T = new THREE.Color();
const HSL = { h: 0, s: 0, l: 0 };
/** A colour as cloth has it that has been washed: less of it, and never the brightest there is. */
const washed = (hex: number): THREE.Color => {
  T.set(hex).getHSL(HSL, THREE.SRGBColorSpace);
  return T.setHSL(HSL.h, HSL.s * 0.72, Math.min(HSL.l, 0.8) * 0.92, THREE.SRGBColorSpace);
};
/** Texels dye fills: the top, the trousers (linear colour, how much of it), the skin (what it is multiplied by) and the hair (as the clothes). */
export const DYES = 4;
/** Hair may be dyed this many times as light as it was photographed: lighter shows what the camera did not. */
const LIGHTER = 1.9;

/** Skin and hair of somebody in the crowd: the same face a shade lighter or darker, its hair black, brown, fair or grey. */
function complexion(id: number, name: string, out: Float32Array): void {
  const own = cloth[name];
  const skin = own?.skin ?? NONE;
  const l = light(skin[0]!, skin[1]!, skin[2]!);
  const u = hash(id, 71);
  // (Pale skin may be a good deal darker, dark skin lighter.)
  const t = l > 0.55 ? 0.6 + 0.42 * Math.sqrt(u) : 0.85 + 0.55 * u;
  out[8] = t;
  out[9] = t ** 1.22;
  out[10] = t ** 1.4;
  out[11] = 1;
  const hair = own?.hair;
  if (!hair || hash(id, 72) < 0.25) {
    out[15] = 0;
    return;
  }
  // (Who has darker skin has darker hair.)
  const dark = l * Math.cbrt(t) < 0.5;
  const as = pick(dark ? hairs.filter((h) => light(h.as.r, h.as.g, h.as.b) < 0.34 || h.as.b > h.as.r * 0.8) : hairs, hash(id, 73));
  const k = Math.min(1, (LIGHTER * luma(hair)) / (0.2126 * as.r + 0.7152 * as.g + 0.0722 * as.b));
  out[12] = as.r * k;
  out[13] = as.g * k;
  out[14] = as.b * k;
  out[15] = 1;
}

/**
 * The colours `c`, drawn as `name`, wears and has, as DYES texels into `out`. A gang's, a guest's in a
 * multiplayer room, a named man's and those worn for work are the simulation's (they say who he is); one in three of the others wears what
 * he was photographed in, and so does the player here till he buys something else (sim/outfits.ts). Where his double
 * stands near, in the colours `unlike`, he wears others, lighter or darker ones.
 */
export function dye(c: Character, local: boolean, name: string, out: Float32Array, unlike?: Float32Array): void {
  out[8] = out[9] = out[10] = out[11] = 1;
  out[15] = 0;
  const told = !!c.appearance.wear || !!c.brain?.kestrel || !!c.brain?.elmJob || c.role === 'gang' || c.role === 'mission' || (c.role === 'player' && !local);
  const bought = local && c.role === 'player' && (outfitOf(c.appearance) ?? OUTFITS[0]) !== OUTFITS[0];
  if (bought) {
    [c.appearance.shirt, c.appearance.pants].forEach((h, i) => {
      T.set(h);
      out.set([T.r, T.g, T.b, 1], i * 4);
    });
    return;
  }
  const own = local || (!told && c.role !== 'civilian');
  // (A named face is always the same one.)
  if (!local && c.role !== 'player' && c.role !== 'mission' && !c.contact && !c.appearance.wear && !c.brain?.kestrel && !c.brain?.elmJob && c.comic === undefined) complexion(c.id, name, out);
  const keys = cloth[name];
  const suit = !!keys?.suit && !told;
  [suit ? suits : tops, suit ? suits : legs].forEach((list, i) => {
    const salt = suit ? 51 : 51 + i;
    let as = told ? washed(i ? c.appearance.pants : c.appearance.shirt) : pick(list, hash(c.id, salt));
    let photographed = own || (!told && hash(c.id, salt + 10) < 0.3);
    if (unlike && !own && !told) {
      const key = (i ? keys?.legs : keys?.top) ?? NONE;
      const worn = unlike[i * 4 + 3]! > 0 ? light(unlike[i * 4]!, unlike[i * 4 + 1]!, unlike[i * 4 + 2]!) : light(key[0]!, key[1]!, key[2]!);
      photographed = false;
      as = pick(list.filter((e) => Math.abs(light(e.as.r, e.as.g, e.as.b) - worn) > TOLD_APART), hash(c.id, salt));
    }
    out[i * 4] = as.r;
    out[i * 4 + 1] = as.g;
    out[i * 4 + 2] = as.b;
    out[i * 4 + 3] = photographed ? 0 : 1;
  });
}

/** On the player's 1024 px atlas the cuffs end at 440.84 and the sleeves start at 450.71. */
export const JEANS_EDGE = 445;

/** Colours the cloth in the fragment shader: `vTop`, `vLegs`, `vSkin` and `vHair` as dye gives them, the means as uniforms. */
export const CLOTH_PARS = `
uniform vec4 clothKeys[ 3 ];
uniform float clothCut;
uniform sampler2D backPatch;
varying vec3 vCloth;
flat varying vec4 vTop;
flat varying vec4 vLegs;
flat varying vec4 vSkin;
flat varying vec4 vHair;
float skinHere = 0.0;
float hairHere = 0.0;
const vec3 LUMA = vec3( 0.2126, 0.7152, 0.0722 );
// The light on a texel of a garment (or of hair) whose mean is the key's.
float litAs( vec3 c, vec4 key ) { return dot( c, LUMA ) / dot( key.rgb, LUMA ); }
// The light on it as the folds of the new cloth: those of black cloth are deeper than they look in light, those of a white
// shirt hardly show in a photograph and are drawn deeper.
float foldsOf( float k, vec4 key ) {
	return pow( clamp( k, 1.0, 4.5 ), 0.75 ) * pow( min( k, 1.0 ), mix( 0.75, 2.1, smoothstep( 0.06, 0.45, dot( key.rgb, LUMA ) ) ) );
}
// The weave: a twill of threads 3 texels (some 3 mm) wide and yarn that is not even, each gone before it is finer than a pixel.
float weaveAt( vec2 px, float per ) {
	float twill = sin( ( px.x + px.y ) * 2.0944 ) * ( 1.0 - smoothstep( 0.6, 1.4, per ) );
	vec2 yarn = fract( sin( floor( px / vec2( 2.0, 4.0 ) ) * vec2( 12.9898, 78.233 ) ) * 43758.5453 ) - 0.5;
	return 1.0 + 0.035 * twill + 0.07 * ( yarn.x + yarn.y ) * ( 1.0 - smoothstep( 1.2, 3.0, per ) );
}
float hairGrain( vec2 p ) {
	vec2 i = floor( p );
	vec2 f = fract( p );
	f = f * f * ( 3.0 - 2.0 * f );
	vec4 h = fract( sin( vec4( 0.0, 1.0, 57.0, 58.0 ) + dot( i, vec2( 1.0, 57.0 ) ) ) * 43758.5453 );
	return mix( mix( h.x, h.y, f.x ), mix( h.z, h.w, f.x ), f.y );
}
// The player's jacket and jeans, by where they lie on his atlas (2048 x 1024): how much of each, and the light on it.
vec4 cutAt( vec3 c, vec2 at ) {
	bool side = at.x < 312.0 || at.x > 712.0;
	float l = dot( c, LUMA );
	bool body = at.x > 335.0 && at.x < 700.0 && at.y > 90.0 && at.y < 900.0;
	bool jeans = side && at.y < ${JEANS_EDGE.toFixed(1)};
	bool arm = side && !jeans && at.y < 852.0;
	bool hem = at.x > 278.0 && at.x < 746.0 && at.y > 925.0;
	// (His shoes lie between: white.)
	float top = body || arm || hem ? ( at.y > 610.0 ? 1.0 - smoothstep( 0.22, 0.32, l ) : 1.0 ) : 0.0;
	return vec4( top, l / 0.055, jeans ? 1.0 : 0.0, l / 0.16 );
}`;
// The starter jacket has racing bands round the sleeves and a patch projected on the back in the rest pose.
// Using the unposed vertices avoids the scan's uneven UV scale across the shoulder blades.
export const CLOTH_MAP = `
	// What this texel is (masks.mjs): on the body skin, top, trousers; on the head skin and hair; the hair's cards are all hair.
	bool onBody = vMapUv.x < 0.5;
	bool card = vMapUv.x > 0.875 && vMapUv.y > 0.75;
	float code = card ? 0.83 : diffuseColor.a;
	skinHere = smoothstep( 0.9, 0.96, code );
	float topHere = 1.0 - smoothstep( 0.04, 0.08, abs( code - 0.83 ) );
	float legsHere = onBody ? 1.0 - smoothstep( 0.54, 0.59, code ) : 0.0;
	hairHere = onBody ? 0.0 : topHere;
	topHere -= hairHere;
	// (The studio's lamps made every dye, and red hair, stronger than it is in the street.)
	diffuseColor.rgb = mix( diffuseColor.rgb, vec3( dot( diffuseColor.rgb, LUMA ) ), onBody ? 0.2 * ( 1.0 - skinHere ) : 0.28 * hairHere );
	diffuseColor.rgb *= mix( vec3( 1.0 ), vSkin.rgb, skinHere );
	if ( hairHere * vHair.a * clothKeys[ 2 ].a > 0.0 ) diffuseColor.rgb = mix( diffuseColor.rgb, vHair.rgb * clamp( litAs( diffuseColor.rgb, clothKeys[ 2 ] ), 0.12, 3.0 ), hairHere * vHair.a );
	vec2 clothPx = vMapUv * vec2( 2048.0, 1024.0 );
	float clothPer = max( length( dFdx( clothPx ) ), length( dFdy( clothPx ) ) );
	// Cropped hair is so many points of light and dark, which the photograph has run together (the player's most of all).
	if ( hairHere > 0.0 && ! card ) {
		float grain = hairGrain( clothPx * 0.42 ) + 0.7 * hairGrain( clothPx * 0.87 + 17.0 ) - 0.85;
		diffuseColor.rgb *= 1.0 + hairHere * ( clothCut > 0.5 ? 1.1 : 0.4 ) * grain * ( 1.0 - smoothstep( 0.9, 2.2, clothPer ) );
	}
	if ( clothCut > 0.5 && vLegs.a == 0.0 && vTop.a == 0.0 && vMapUv.x < 0.5 ) {
		vec4 cut = cutAt( diffuseColor.rgb, clothPx );
		float weave = weaveAt( clothPx, clothPer );
		vec3 indigo = diffuseColor.rgb * vec3( 0.58, 0.72, 0.88 ) * weave;
		diffuseColor.rgb = mix( diffuseColor.rgb, indigo, cut.x );
		diffuseColor.rgb *= 1.0 - 0.63 * cut.z;
		float light = clamp( pow( cut.y, 0.57 ), 0.27, 1.65 ) * weave;
		if ( clothPx.y > 110.0 && clothPx.y < 405.0 && abs( clothPx.x - 512.0 ) < 144.0 ) {
			vec4 badge = texture2D( backPatch, vCloth.xy );
			diffuseColor.rgb = mix( diffuseColor.rgb, badge.rgb * light, badge.a );
		}
		if ( abs( clothPx.x - 512.0 ) > 214.0 && clothPx.y > 490.0 && clothPx.y < 850.0 ) {
			bool cuff = clothPx.y > 700.0;
			float band = clothPx.y - ( cuff ? 814.0 : 560.0 );
			float edge = max( 0.7, clothPer * 0.5 );
			float piping = cuff ? 0.0 : 1.0 - smoothstep( 3.5 - edge, 3.5 + edge, abs( abs( band ) - 20.0 ) );
			float stripe = cuff ? 6.0 : 11.0;
			float centre = 1.0 - smoothstep( stripe - edge, stripe + edge, abs( band ) );
			diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.78, 0.053, 0.022 ) * light, centre );
			diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.9, 0.77, 0.49 ) * light, piping );
		}
	}
	else if ( onBody && vTop.a + vLegs.a > 0.0 ) {
		vec3 c = diffuseColor.rgb;
		vec2 top = vec2( topHere * clothKeys[ 0 ].a, litAs( c, clothKeys[ 0 ] ) );
		vec2 legs = vec2( legsHere * clothKeys[ 1 ].a, litAs( c, clothKeys[ 1 ] ) );
		if ( clothCut > 0.5 ) {
			vec4 cut = cutAt( c, vMapUv * vec2( 2048.0, 1024.0 ) );
			top = cut.xy;
			legs = cut.zw;
		}
		legs.x *= 1.0 - top.x;
		float weave = weaveAt( clothPx, clothPer );
		float topFolds = clothCut > 0.5 ? pow( top.y, 0.75 ) : foldsOf( top.y, clothKeys[ 0 ] );
		float legFolds = clothCut > 0.5 ? pow( legs.y, 0.75 ) : foldsOf( legs.y, clothKeys[ 1 ] );
		diffuseColor.rgb = mix( c, vTop.rgb * topFolds * weave, top.x * max( vTop.a, 0.0 ) );
		diffuseColor.rgb = mix( diffuseColor.rgb, vLegs.rgb * legFolds * weave, legs.x * vLegs.a );
	}`;

// Applied after the skin shader identifies areas of exposed skin.
export const CLOTH_WET = `
	// Water darkens cloth and tightens the highlight. Keep skin, eyes and hair on their own response.
	if ( vCloth.z > 0.0 && onBody ) {
		float wet = vCloth.z * ( 1.0 - skinHere );
		diffuseColor.rgb *= mix( vec3( 1.0 ), vec3( 0.39, 0.44, 0.48 ), wet );
		roughnessFactor = mix( roughnessFactor, min( roughnessFactor, 0.38 ), wet );
	}`;
