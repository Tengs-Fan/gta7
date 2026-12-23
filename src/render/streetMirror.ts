// What a car's paint, glass and chrome mirror. The scene's environment map holds the sky alone, so a car in a street
// mirrored open sky on every side, which is what made its paint read as matt plastic. This bends the environment lookup of
// a material: reflections near the horizon meet the fronts of a street some metres off (dark blocks of varying height and
// tone with rows of windows in them), those below it the road. It is worked out from the reflected ray and the fragment's
// place, so the blocks slide over the bodywork as a car drives; it needs no pass and no texture. A material with its own
// environment map (the player's car, localReflections) mirrors the real street and leaves it out.

import * as THREE from 'three';

/** How far off the mirrored fronts stand (m), and the width of one (m). */
const STREET_REACH = 13;
const FRONT_WIDTH = 11;

const LOOKUP = 'vec4 envMapColor = textureCubeUV( envMap, envMapRotation * reflectVec, roughness );';

const CHUNK = THREE.ShaderChunk.envmap_physical_pars_fragment.replace(
  'vec3 getIBLRadiance(',
  `uniform float streetMirror;
	float streetHash( float n ) { return fract( sin( n * 12.9898 ) * 43758.5453 ); }
	vec3 streetRadiance( const in vec3 sky, const in vec3 r, const in float rough ) {
		if ( streetMirror < 0.5 || r.y > 0.75 ) return sky;
		vec3 at = cameraPosition - transformDirectionByInverseViewMatrix( normalize( vViewPosition ), viewMatrix ) * length( vViewPosition );
		// Where the ray meets the street's fronts: the nearer of the walls across x and z.
		vec2 d = r.xz + vec2( 1e-4 );
		vec2 t = ( ${STREET_REACH.toFixed(1)} * sign( d ) - ( fract( at.xz / 97.0 + 0.5 ) - 0.5 ) * 6.0 ) / d;
		bool ew = t.x < t.y;
		float reach = min( ew ? t.x : t.y, 60.0 );
		float along = ( ew ? at.z + d.y * reach : at.x + d.x * reach );
		float cell = along / ${FRONT_WIDTH.toFixed(1)};
		float id = floor( cell ) + ( ew ? 17.0 : 53.0 ) * ( ew ? sign( d.x ) : sign( d.y ) );
		// (The skyline rises and falls gently: steps in it showed on a bonnet as patches.)
		float soft = 1.6 + rough * 14.0;
		float tall = 7.0 + 4.0 * mix( streetHash( id ), streetHash( id + 1.0 ), smoothstep( 0.0, 1.0, fract( cell ) ) );
		float open = smoothstep( tall - soft, tall + soft, r.y * reach + 1.0 );
		// The fronts are lit by the sky over the street; the road under them a little less.
		vec3 ambient = textureCubeUV( envMap, envMapRotation * vec3( 0.0, 1.0, 0.0 ), 1.0 ).rgb;
		vec3 tint = mix( vec3( 1.0, 0.82, 0.66 ), vec3( 0.82, 0.88, 0.95 ), streetHash( id + 7.0 ) );
		// (Windows on what looks sideways, the doors and the glass; stretched over a bonnet or a roof they were blotches.)
		float sharp = ( 1.0 - smoothstep( 0.08, 0.3, rough ) ) * ( 1.0 - smoothstep( 0.12, 0.32, r.y ) );
		vec2 pane = abs( fract( vec2( along / 1.9, ( r.y * reach + 1.0 ) / 3.1 ) ) - 0.5 );
		float panes = smoothstep( 0.29, 0.21, pane.x ) * smoothstep( 0.33, 0.25, pane.y );
		vec3 front = ambient * tint * ( 0.26 + 0.12 * streetHash( id + 3.0 ) ) * ( 1.0 - 0.55 * panes * sharp );
		vec3 road = ambient * 0.17;
		float below = smoothstep( 0.03 + rough * 0.4, -0.03 - rough * 0.4, r.y + 0.02 );
		return mix( mix( front, sky, open ), road, below );
	}

	vec3 getIBLRadiance(`,
).replace(LOOKUP, `${LOOKUP}\n			envMapColor.rgb = streetRadiance( envMapColor.rgb, reflectVec, roughness );`);

/**
 * Car paint: a satin metallic base under a glossy clearcoat that mirrors the sky and street, shared by the near bodies, the
 * far batches (so a car keeps its colour across the switch), and the bikes and boats: one shader program for all.
 */
export const PAINT = { roughness: 0.42, metalness: 0.35, clearcoat: 1, clearcoatRoughness: 0.03, vertexColors: true } as const;
export const PAINT_PROGRAM = 'vehicle-paint';

/** The paint's shader patch (onBeforeCompile): the street it mirrors. */
export function paintPatch(this: THREE.Material, shader: THREE.WebGLProgramParametersWithUniforms): void {
  mirrorStreet(shader, this);
}

/** Patches a lit material's shader (in its onBeforeCompile) so it mirrors a street; `m`: the material being compiled. */
export function mirrorStreet(shader: THREE.WebGLProgramParametersWithUniforms, m: THREE.Material): void {
  shader.uniforms.streetMirror = { value: (m as THREE.MeshStandardMaterial).envMap ? 0 : 1 };
  shader.fragmentShader = shader.fragmentShader.replace('#include <envmap_physical_pars_fragment>', CHUNK);
}
