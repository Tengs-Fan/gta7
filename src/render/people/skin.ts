// Skin under light: some of it goes in and comes out again a little way off, the red farthest, so the edge between light
// and shade is soft and warm on a face; and it is not as dull as cloth: a brow, a nose and a cheekbone catch the light.
// All of it in the people's own shader, and none of it by a second pass.

import { FACE_AT } from './rig';

/** How far past the edge of the light it still reaches, for red, green and blue (0 is a hard edge). */
const WRAP = [0.34, 0.16, 0.1] as const;
/** What skin sends back of light straight on it, beside a dull surface as light: what went in is spread wider. */
const SPREAD = [0.86, 0.83, 0.82] as const;
/** How rough skin is (the clothes of the atlas are 0.8). */
const ROUGH = 0.52;
/** An eye is wet: the sky and the lamps stand in it as points. */
const EYE = 0.14;
/** The library's skin is orange: green is half its red and blue a quarter, where skin measures two thirds and a half. */
const MEASURED = [0.76, 0.84, 0.96] as const;
/** Pale skin is darkened by this much (a photograph's pale skin has the studio's light in it). */
const PALE = 0.72;

const vec = (v: readonly number[]) => `vec3( ${v.map((x) => x.toFixed(3)).join(', ')} )`;

/** The light crowd.ts's nightBounce lays on a figure, after which skin's own comes. */
export const LAID = 'RE_Direct_Physical( light, position, normal, viewDir, clearcoatNormal, material, reflected );';

/** To be called after the light of crowd.ts and the dye of cloth.ts are in the shader. */
export function skinShader(shader: { vertexShader: string; fragmentShader: string }): void {
  // (The software tier's materials are lit in the vertices.)
  if (!shader.fragmentShader.includes('#include <lights_physical_pars_fragment>')) return;
  if (!shader.fragmentShader.includes(LAID)) throw new Error('skin.ts: the light is not laid on people where it was');
  // The brow shades the eyeball even under the open sky. The first two face joints move only the eyes.
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nvarying float vEye;')
    .replace('#include <begin_vertex>', `#include <begin_vertex>
	vEye = abs( aBone.x - ${FACE_AT}.5 ) < 1.0 ? 1.0 : 0.0;`);
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', `#include <common>
varying float vEye;`)
    .replace('#include <map_fragment>', '#include <map_fragment>\n	diffuseColor.rgb *= mix( vec3( 1.0 ), vec3( 0.36, 0.32, 0.29 ), vEye );')
    .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
	diffuseColor.rgb *= mix( vec3( 1.0 ), ${vec(MEASURED)} * mix( 1.0, ${PALE.toFixed(2)}, smoothstep( 0.1, 0.32, dot( diffuseColor.rgb, LUMA ) ) ), skinHere );
	// No skin is one colour: blood shows through it in patches, and it shines where it is oily.
	if ( skinHere > 0.0 ) {
		vec2 at = vMapUv * vec2( 2048.0, 1024.0 );
		float patchy = hairGrain( at * 0.045 ) + 0.5 * hairGrain( at * 0.13 + 31.0 ) - 0.75;
		diffuseColor.rgb *= 1.0 + skinHere * patchy * vec3( 0.07, 0.15, 0.14 );
		roughnessFactor += 0.12 * patchy;
	}
	roughnessFactor = mix( mix( roughnessFactor, ${ROUGH.toFixed(2)}, skinHere ), ${EYE.toFixed(2)}, vEye );`)
    .replace(LAID, `${LAID} skinLight( light, normal, material, reflected );`)
    .replace('#include <lights_physical_pars_fragment>', `#include <lights_physical_pars_fragment>
void skinLight( const in IncidentLight light, const in vec3 normal, const in PhysicalMaterial material, inout ReflectedLight reflected ) {
	if ( skinHere <= 0.0 ) return;
	float n = dot( normal, light.direction );
	vec3 soft = ${vec(SPREAD)} * saturate( ( n + ${vec(WRAP)} ) / ( 1.0 + ${vec(WRAP)} ) );
	reflected.directDiffuse += skinHere * ( soft - saturate( n ) ) * light.color * BRDF_Lambert( material.diffuseColor );
}`);
}
