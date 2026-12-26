// Light on the Tideglass plaza. Shade the paving itself, including its brass and
// stone inlay, so the joints stay dark and a puddle still reflects its surroundings.
import * as THREE from 'three';
import { TIDEGLASS } from '../../world/country/inlet';
import type { CountryView } from './index';
import { BAYS, RING } from './tideglass';

const centre = `vec2( ${TIDEGLASS.x}.0, ${TIDEGLASS.z}.0 )`;
const radius = TIDEGLASS.r.toFixed(1);
const reach = 68;
const { smoothstep } = THREE.MathUtils;

/** Borrow the character key for reflected light. Point it just to one side of
 * the nearest window, high enough to catch a shoulder when facing the globe. */
export function setTideglassKey(position: { x: number; y: number; z: number }, at: THREE.Vector3, light: THREE.Color, exposure: number, dark: number): boolean {
  if (dark <= 0 || Math.abs(position.x - TIDEGLASS.x) >= reach) return false;
  const { x, y, z } = position;
  if (Math.abs(z - TIDEGLASS.z) >= reach || y < 0 || y >= 7) return false;
  const dx = x - TIDEGLASS.x, dz = z - TIDEGLASS.z;
  const r = Math.hypot(dx, dz);
  if (r < 14 || r >= reach) return false;
  const d = Math.max(0, r - TIDEGLASS.r);
  const k = dark * (1 - smoothstep(r, 31, reach)) * (1 - smoothstep(y, 1.8, 7))
    * (0.46 + 1.38 / (1 + 0.021 * d * d)) / Math.max(0.1, exposure);
  const lobby = smoothstep(-dx / r, 0.78, 0.95) * smoothstep(r, 21.5, 26.5);
  at.set(x - (dx * 2.4 + dz * 1.35) / r, 3.95, z - (dz * 2.4 - dx * 1.35) / r);
  light.setRGB(k * (0.15 + 0.85 * lobby), k * (0.81 - 0.24 * lobby), k * (1 - 0.74 * lobby));
  return true;
}

const PAVING = /* glsl */ `
if ( uWetNight > 0.0 ) {
  vec2 p = vWetPos.xz - ${centre};
  float r = length( p );
  if ( r > ${radius} - 0.8 && r < ${reach}.0 ) {
    float d = max( 0.0, r - ${radius} );
    float near = 1.0 / ( 1.0 + 0.049 * d * d );
    // The globe reaches the back of the lawn. Its blue stays visible between
    // the individual pools of the gallery windows and under the canopy.
    vec3 light = vec3( 0.027, 0.087, 0.143 ) * ( 1.0 - smoothstep( 26.0, ${reach}.0, r ) );
    if ( d < 24.0 ) {
      // The 48 bays turn from west towards south. Their thin bronze mullions
      // fan out into broad penumbras as the projected window light falls off.
      float a = atan( p.y, -p.x );
      float bay = a * ( ${BAYS}.0 / 6.2831853 );
      float gap = abs( fract( bay ) - 0.5 );
      float reveal = smoothstep( 0.0, 0.06 + 0.024 * d, gap );
      float pane = 1.0 - ( 1.0 - reveal ) * 0.73 * near;
      float warm = 1.0 - smoothstep( 3.10 - 0.11 * d, 3.90 + 0.11 * d, abs( bay ) );
      // Kelp tanks alternate with cooler, deeper water. The ripple breaks up
      // towards the edge of the plaza and fades before it can alias at distance.
      float kelp = ( 0.5 + 0.5 * cos( bay * 1.5707963 ) ) * near;
      vec3 pool = mix( vec3( 0.072, 0.48, 0.93 ), vec3( 0.08, 0.77, 0.53 ), kelp );
      float clock = uWetTime * ( 315.0 * 6.2831853 / 3600.0 );
      vec2 q = p * 1.14 + 0.36 * sin( p.yx * vec2( 1.34, 1.68 ) + vec2( clock, -clock ) );
      vec2 s = sin( q * 2.12 + 0.74 * cos( q.yx * 2.7 + vec2( -clock, clock ) ) );
      float net = max( 0.0, 1.0 - abs( s.x + s.y ) );
      float ripple = net * net * net * ( 1.0 - smoothstep( 28.0, 76.0, length( vViewPosition ) ) );
      pool *= 0.74 + 1.09 * ripple;
      // Two pools under the pendant rows. The screening room's cool light
      // escapes through the open centre where the doors slide apart.
      vec2 from = vec2( -p.x - 27.0, abs( p.y ) - 3.26 );
      float bulbs = 1.0 / ( 1.0 + 0.31 * dot( from, from ) );
      float slot = 1.0 - smoothstep( 2.08, 2.48 + 0.36 * d, abs( p.y ) );
      vec3 lobby = vec3( 1.19, 0.51, 0.16 ) * ( 0.82 + 1.67 * bulbs );
      lobby = mix( lobby, vec3( 0.16, 0.48, 0.49 ), slot * near * 0.73 );
      light += mix( pool, lobby, warm ) * near * pane * ( 1.0 - smoothstep( 15.0, 24.0, d ) );
    }
    // A narrow occlusion line where the paving meets the gallery's stone sill.
    light *= smoothstep( 0.0, 0.68, d );
    reflectedLight.indirectDiffuse += light * diffuseColor.rgb * uWetNight;
    #ifdef USE_COLOR
      // At the clock, project the moon's tilted orbit onto the inlay. The
      // hour marks show high water on both sides, as on the globe itself.
      float phase = uWetTime * ( 6.2831853 / ${RING.seconds}.0 );
      vec2 moon = normalize( vec2( -1.0, 1.0 ) * sin( phase ) - cos( phase ) * ${Math.cos(RING.tilt).toFixed(5)} );
      float side = dot( moon, p / r );
      float high = smoothstep( 0.952, 1.0, abs( side ) );
      float hand = smoothstep( 34.0, 35.3, r ) * high * high * ( side > 0.0 ? 1.0 : 0.62 );
      float brass = step( 0.45, vColor.r );
      vec3 ink = mix( vec3( 0.018, 0.47, 0.65 ), vec3( 1.15, 0.53, 0.12 ), brass );
      float grain = 1.0 + ( wetHash( floor( p * 35.0 ) ).x - 0.5 ) * 0.24 * ( 1.0 - smoothstep( 3.0, 10.0, length( vViewPosition ) ) );
      reflectedLight.indirectDiffuse *= grain;
      reflectedLight.indirectDiffuse += ink * ( 0.022 + 0.043 * brass + 0.54 * hand ) * uWetNight;
    #endif
  }
}`;

/** Both callers have WetGround's clock, night factor and world position. */
export function lightPlaza(mat: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial {
  const patch = mat.onBeforeCompile.bind(mat);
  const key = mat.customProgramCacheKey.bind(mat);
  mat.onBeforeCompile = (shader, renderer) => {
    patch(shader, renderer);
    shader.fragmentShader = shader.fragmentShader.replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n' + PAVING);
  };
  mat.customProgramCacheKey = () => key() + '|tideglass-plaza';
  return mat;
}

/** The park is on a 4 m grid. Only this lawn needs a second, cool sky over it. */
export function lightPark(view: CountryView): THREE.Material {
  const source = view.land[0]! as THREE.MeshStandardMaterial;
  if (view.software) return source;
  const grass = source.clone();
  grass.defines = { ...source.defines };
  // Capture before headlights are installed separately on both materials.
  const patch = source.onBeforeCompile.bind(source);
  const key = source.customProgramCacheKey.bind(source);
  grass.onBeforeCompile = (shader, renderer) => {
    patch(shader, renderer);
    shader.uniforms.uTideNight = view.city.nightU.night;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying float vTide;\nuniform float uTideNight;')
      .replace('#include <project_vertex>', `#include <project_vertex>
        vec2 lawn = ( modelMatrix * vec4( transformed, 1.0 ) ).xz - ${centre};
        vTide = ( 1.0 - smoothstep( 26.0, ${reach}.0, length( lawn ) ) ) * uTideNight;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vTide;')
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        reflectedLight.indirectDiffuse += vTide * vec3( 0.11, 0.49, 0.78 ) * diffuseColor.rgb;`);
  };
  grass.customProgramCacheKey = () => key() + '|tideglass-lawn';
  view.land.push(grass);
  view.city.ground.materials.push(grass);
  return grass;
}

// Tint only the existing instance colours of trees on the lawn. No change
// to the leaf shaders or the cost of drawing the forests out in the county.
export class TideglassTrees {
  private readonly trees: { mesh: THREE.InstancedMesh; index: number; day: THREE.Color; light: number }[] = [];
  private night = 0;

  add(p: { x: number; z: number }, refs: { mesh: THREE.InstancedMesh; index: number }[]): void {
    if (Math.abs(p.x - TIDEGLASS.x) >= reach) return;
    const d = Math.hypot(p.x - TIDEGLASS.x, p.z - TIDEGLASS.z);
    if (d >= reach) return;
    const light = 1 - smoothstep(d, 48, reach);
    for (const { mesh, index } of refs) {
      if (!mesh.instanceColor) continue;
      const day = new THREE.Color();
      mesh.getColorAt(index, day);
      this.trees.push({ mesh, index, day, light });
    }
  }

  update(night: number): void {
    if (this.night === night) return;
    this.night = night;
    for (const { mesh, index, day, light } of this.trees) {
      const k = night * night * light;
      const color = mesh.instanceColor!;
      color.setXYZ(index, day.r * (1 + 0.72 * k), day.g * (1 + 3.31 * k), day.b * (1 + 5.67 * k));
      color.needsUpdate = true;
    }
  }
}
