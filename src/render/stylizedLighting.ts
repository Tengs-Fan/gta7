import * as THREE from 'three';

const MARKER = 'gta7-stylized-lighting';

/** Installs a restrained shared lighting response. Geometry and materials carry the art direction, so direct light stays
 * smooth enough to reveal bevels and window frames instead of flattening them into poster bands. */
export function installStylizedLighting(): void {
  const chunk = THREE.ShaderChunk.lights_fragment_end;
  if (chunk.includes(MARKER)) return;
  THREE.ShaderChunk.lights_fragment_end = `${chunk}
    // ${MARKER}: preserve material colour while grouping direct light into authored bands.
    float gta7LightLuma = dot( reflectedLight.directDiffuse, vec3( 0.2126, 0.7152, 0.0722 ) );
    float gta7Band = floor( clamp( gta7LightLuma * 2.4, 0.0, 1.0 ) * 5.0 ) / 5.0;
    float gta7BandScale = gta7Band / max( gta7LightLuma, 1e-4 );
    reflectedLight.directDiffuse *= mix( 1.0, gta7BandScale, 0.14 );
    // Keep the unlit side chromatic instead of collapsing into neutral grey.
    float gta7Shadow = 1.0 - smoothstep( 0.08, 0.52, gta7LightLuma );
    reflectedLight.directDiffuse = mix(
      reflectedLight.directDiffuse,
      reflectedLight.directDiffuse * vec3( 0.58, 0.68, 0.9 ),
      gta7Shadow * 0.1
    );
  // Paint, glass and wet asphalt use stepped highlights instead of a smooth plastic sheen.
  float gta7SpecLuma = dot( reflectedLight.directSpecular, vec3( 0.2126, 0.7152, 0.0722 ) );
  float gta7SpecBand = floor( clamp( gta7SpecLuma * 3.2, 0.0, 1.0 ) * 4.0 ) / 4.0;
  float gta7SpecScale = gta7SpecBand / max( gta7SpecLuma, 1e-4 );
  reflectedLight.directSpecular *= mix( 1.0, gta7SpecScale, 0.18 );`;
}

