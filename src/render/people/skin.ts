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
/** Pale skin is darkened by this much and made warmer (a photograph's pale skin has the studio's light in it). */
const PALE = [0.86, 0.8, 0.75] as const;

const vec = (v: readonly number[]) => `vec3( ${v.map((x) => x.toFixed(3)).join(', ')} )`;

/** The light crowd.ts's nightBounce lays on a figure, after which skin's own comes. */
export const LAID = 'RE_Direct_Physical( light, position, normal, viewDir, clearcoatNormal, material, reflected );';

/** Whether a texel (linear colour) is skin: red over green over blue as skin has them, from the palest to the darkest; also what tests ask. */
export function skinLike(r: number, g: number, b: number): number {
  const step = (a: number, z: number, x: number) => {
    const t = Math.min(1, Math.max(0, (x - a) / (z - a)));
    return t * t * (3 - 2 * t);
  };
  const [rg, gb] = [r / Math.max(g, 1e-3), g / Math.max(b, 1e-3)];
  return step(1.35, 1.6, rg) * (1 - step(3.4, 4.2, rg)) * step(1.15, 1.4, gb) * (1 - step(3.6, 5, gb));
}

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
// How much of what is drawn here is skin (0..1).
varying float vEye;
float skinHere = 0.0;
float skinLike( vec3 c ) {
	float rg = c.r / max( c.g, 1e-3 );
	float gb = c.g / max( c.b, 1e-3 );
	return smoothstep( 1.35, 1.6, rg ) * ( 1.0 - smoothstep( 3.4, 4.2, rg ) ) * smoothstep( 1.15, 1.4, gb ) * ( 1.0 - smoothstep( 3.6, 5.0, gb ) );
}`)
    .replace('#include <map_fragment>', '#include <map_fragment>\n	diffuseColor.rgb *= mix( vec3( 1.0 ), vec3( 0.36, 0.32, 0.29 ), vEye );\n	vec3 skinWas = diffuseColor.rgb;')
    .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
	// (Not what has been dyed.)
	skinHere = skinLike( skinWas ) * ( 1.0 - smoothstep( 0.01, 0.04, distance( skinWas, diffuseColor.rgb ) ) );
	diffuseColor.rgb *= mix( vec3( 1.0 ), ${vec(PALE)}, skinHere * smoothstep( 0.1, 0.32, dot( skinWas, vec3( 0.2126, 0.7152, 0.0722 ) ) ) );
	roughnessFactor = mix( roughnessFactor, ${ROUGH.toFixed(2)}, skinHere );`)
    .replace(LAID, `${LAID} skinLight( light, normal, material, reflected );`)
    .replace('#include <lights_physical_pars_fragment>', `#include <lights_physical_pars_fragment>
void skinLight( const in IncidentLight light, const in vec3 normal, const in PhysicalMaterial material, inout ReflectedLight reflected ) {
	if ( skinHere <= 0.0 ) return;
	float n = dot( normal, light.direction );
	vec3 soft = ${vec(SPREAD)} * saturate( ( n + ${vec(WRAP)} ) / ( 1.0 + ${vec(WRAP)} ) );
	reflected.directDiffuse += skinHere * ( soft - saturate( n ) ) * light.color * BRDF_Lambert( material.diffuseColor );
}`);
}
