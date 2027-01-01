// The direct lights in one loop. three writes a loop (or, for a light with a shadow, an unrolled pass) for each kind of
// light, and every one of them holds the surface's whole lighting maths again: a driver spent a third of a lit program's
// build on those copies, and Firefox builds the programs one after the other. Here the lights of every kind take turns at
// one copy, in three's order (point, spot, sun), so the sums are three's own.
//
// A light that is out is passed over, and one that does not reach the pixel is not shaded; the picture is the same. So with
// the sun: a surface turned from it takes no shadow taps, and one in full shade no surface maths. Not under a clear coat
// (whose normal is another), nor where a material counts light from any side (GTA7_ALL_SIDES: people at night, the sea's
// crests). And a disc behind cloud is mirrored by nothing (GTA7_VEIL, canyonLight.ts): no glitter on a sea in the rain.

/** Under High the sun's shadow is shared with the near cascade, whose own light takes no part in the shading. */
export const CASCADE = '( defined( USE_SHADOWMAP ) && defined( SHADOWMAP_TYPE_PCF ) && NUM_DIR_LIGHT_SHADOWS > 1 )';

const FROM = '#if ( NUM_POINT_LIGHTS > 0 ) && defined( RE_Direct )';
const TO = '#if ( NUM_RECT_AREA_LIGHTS > 0 ) && defined( RE_Direct_RectArea )';
const MARK = '// gta7-lights';

/**
 * A material may leave the spots out (GTA7_NO_SPOTS) or take the spots' light at an albedo of its own (GTA7_SPOT_ALBEDO,
 * with what it declares before the loop): see lightSprites.ts.
 */
const LIGHTS = /* glsl */ `${MARK}
#if defined( RE_Direct ) && NUM_POINT_LIGHTS + NUM_SPOT_LIGHTS + NUM_DIR_LIGHTS > 0
#if NUM_SUN_LIGHTS > 0 || NUM_SPOT_LIGHT_MAPS > 0 || ( defined( USE_SHADOWMAP ) && ( NUM_POINT_LIGHT_SHADOWS > 0 || NUM_SPOT_LIGHT_SHADOWS > 2 ) )
#error lightLoop.ts: no such light in this game
#endif
#if NUM_DIR_LIGHTS > 0
	// The sun, its shadow worked out ahead of the loop (derivatives want no branch round them).
	IncidentLight gta7Sun;
	getDirectionalLightInfo( directionalLights[ 0 ], gta7Sun );
	#if !defined( USE_CLEARCOAT ) && !defined( GTA7_ALL_SIDES )
	gta7Sun.visible = dot( geometryNormal, gta7Sun.direction ) > 0.0;
	#endif
	gta7Sun.color *= gta7In.y;
	// The city's baked shade (canyonLight.ts): what the cascade fades to at its map's edge, and on the tiers without it the
	// sun's shade from GTA7_MODE.y m out (Low has no shadow map, and takes it from the lens on).
	#if defined( USE_LIGHT_PROBES )
	if ( gta7Sun.visible && GTA7_MODE.x > 0.5 && length( geometryPosition ) > max( GTA7_MODE.y, GTA7_CASCADE_EDGE ) ) {
		gta7Past = gta7CitySun( gta7P, transformNormalByInverseViewMatrix( geometryNormal, viewMatrix ) );
		if ( GTA7_MODE.y >= 0.0 ) gta7Sun.color *= mix( 1.0, gta7Past, smoothstep( GTA7_MODE.y, GTA7_MODE.y + 12.0, length( geometryPosition ) ) );
	}
	#endif
	#if ${CASCADE}
	if ( gta7Sun.visible && receiveShadow ) gta7Sun.color *= gta7CascadeShadow( directionalLightShadows[ 0 ].shadowIntensity, gta7Past );
	#elif defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
	DirectionalLightShadow gta7SunMap = directionalLightShadows[ 0 ];
	if ( gta7Sun.visible && receiveShadow ) gta7Sun.color *= getShadow( directionalShadowMap[ 0 ], gta7SunMap.shadowMapSize, gta7SunMap.shadowIntensity, gta7SunMap.shadowBias, gta7SunMap.shadowRadius, vDirectionalShadowCoord[ 0 ] );
	#endif
#endif
#ifdef GTA7_NO_SPOTS
	#define GTA7_SPOTS 0
#else
	#define GTA7_SPOTS NUM_SPOT_LIGHTS
#endif
	// (The count is never below 0: a bound the compiler cannot see keeps it from writing the loop out again.)
	int gta7Lights = min( gta7InteriorCount, 0 ) + NUM_POINT_LIGHTS + GTA7_SPOTS + ( NUM_DIR_LIGHTS > 0 ? 1 : 0 );
	for ( int i = 0; i < gta7Lights; i ++ ) {
		directLight.visible = false;
	#if NUM_POINT_LIGHTS > 0
		if ( i < NUM_POINT_LIGHTS ) {
			if ( pointLights[ i ].color != vec3( 0.0 ) ) getPointLightInfo( pointLights[ i ], geometryPosition, directLight );
		} else
	#endif
	#if GTA7_SPOTS > 0
		if ( i < NUM_POINT_LIGHTS + NUM_SPOT_LIGHTS ) {
			int k = i - NUM_POINT_LIGHTS;
			if ( spotLights[ k ].color != vec3( 0.0 ) ) {
				getSpotLightInfo( spotLights[ k ], geometryPosition, directLight );
				#if defined( USE_SHADOWMAP ) && NUM_SPOT_LIGHT_SHADOWS > 0
				if ( k < NUM_SPOT_LIGHT_SHADOWS && directLight.visible && receiveShadow ) directLight.color *= gta7LampShadow( k );
				#endif
			}
		} else
	#endif
		{
	#if NUM_DIR_LIGHTS > 0
			directLight = gta7Sun;
	#endif
		}
		if ( directLight.visible && directLight.color != vec3( 0.0 ) ) {
	#ifdef GTA7_SPOT_ALBEDO
			material.diffuseContribution = i >= NUM_POINT_LIGHTS && i < NUM_POINT_LIGHTS + NUM_SPOT_LIGHTS ? GTA7_SPOT_ALBEDO : gta7Diffuse;
	#endif
	#if defined( USE_LIGHT_PROBES ) && defined( STANDARD )
			vec3 gta7Mirrored = reflectedLight.directSpecular;
	#endif
			RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
	#if defined( USE_LIGHT_PROBES ) && defined( STANDARD ) && NUM_DIR_LIGHTS > 0
			if ( i == NUM_POINT_LIGHTS + GTA7_SPOTS ) reflectedLight.directSpecular = mix( reflectedLight.directSpecular, gta7Mirrored, GTA7_VEIL );
	#endif
		}
	}
	#ifdef GTA7_SPOT_ALBEDO
	material.diffuseContribution = gta7Diffuse;
	#endif
#endif

`;

/** three's `lights_fragment_begin` with its loops over the point, spot, sun and directional lights made one. */
export function oneLightLoop(begin: string): string {
  if (begin.includes(MARK)) return begin;
  const from = begin.indexOf(FROM);
  const to = begin.indexOf(TO);
  if (from < 0 || to < from) throw new Error("lightLoop: three's lights_fragment_begin chunk changed; the one loop over its lights no longer applies");
  return begin.slice(0, from) + LIGHTS + begin.slice(to);
}
