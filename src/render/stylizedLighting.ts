import * as THREE from 'three';

const MARKER = 'gta7-stylized-lighting';

/** Installs the shared banded diffuse response used by the refreshed art direction. */
export function installStylizedLighting(): void {
  const chunk = THREE.ShaderChunk.lights_fragment_end;
  if (chunk.includes(MARKER)) return;
  THREE.ShaderChunk.lights_fragment_end = `${chunk}
    // ${MARKER}: preserve material colour while grouping direct light into authored bands.
    float gta7LightLuma = dot( reflectedLight.directDiffuse, vec3( 0.2126, 0.7152, 0.0722 ) );
    float gta7Band = floor( clamp( gta7LightLuma * 2.4, 0.0, 1.0 ) * 5.0 ) / 5.0;
    float gta7BandScale = gta7Band / max( gta7LightLuma, 1e-4 );
    reflectedLight.directDiffuse *= mix( 1.0, gta7BandScale, 0.62 );
    // Keep the unlit side chromatic instead of collapsing into neutral grey.
    float gta7Shadow = 1.0 - smoothstep( 0.08, 0.52, gta7LightLuma );
    reflectedLight.directDiffuse = mix(
      reflectedLight.directDiffuse,
      reflectedLight.directDiffuse * vec3( 0.58, 0.68, 0.9 ),
      gta7Shadow * 0.24
    );`;
}

