// The sun's shadow as the close camera sees it: on High a near cascade (a second, unlit directional light whose only job
// is its shadow map) covers the ground round the player at 1.6 cm a texel, blended into the sun's own map, which covers
// 150 m ahead of the camera; both are filtered by one contact-hardening kernel in metres, so a figure's shadow is sharp
// at his feet and soft at his head and has no seam where the maps meet. Medium keeps the sun's single map.
import * as THREE from 'three';
import { aimFlood, type Flood } from './floodlight';

/** Width (m) of the sun's own shadow map (Environment sets its camera to +-75 m). */
export const FAR_SPAN = 150;
/**
 * Width (m) of the near cascade's square. On foot the player stands 3.2 m ahead of the lens and his shadow reaches
 * 4 to 6 m past him at 17:00; from the chase camera the car stands 7 to 10 m ahead. Centred NEAR_AHEAD m ahead of the
 * camera, the circle it always holds (its half width, less the fade) runs from 3 m behind the lens to 23 m ahead.
 */
export const NEAR_SPAN = 32;
export const NEAR_AHEAD = 10;
/** The near cascade's map (High): 2048 texels over NEAR_SPAN is 1.6 cm a texel, a fifth of the sun map's 7.3 cm. */
export const NEAR_SIZE = 2048;
/**
 * The sun map is centred this far ahead of the camera along the view (on every tier with shadows), so its 150 m cover
 * runs from 26 m behind the lens to 116 m ahead; centred between the camera and the player it spent half its texels
 * behind the camera and ended 75 m ahead.
 */
export const FAR_AHEAD = 45;
/** Where the near cascade hands over to the sun map: from this share of its half width out to NEAR_FADE_END. */
export const NEAR_FADE_START = 0.78;
export const NEAR_FADE_END = 0.94;
/** The sun map's shadow fades out over its last stretch (a share of its half width), so shadows do not end in a line. */
export const FAR_FADE_START = 0.86;
/** The shadow cameras' depth range (m): Environment's near 1 and far 500. */
export const SHADOW_DEPTH = 499;
/**
 * The contact-hardening kernel (High), for what stands within some 7 m of the point it shades: the edge's half width grows with the distance from the receiver to what shades
 * it, PENUMBRA_SLOPE m per m (an apparent sun about 1.1 degrees across, twice the real one, as a figure's shadow reads
 * best), from PENUMBRA_MIN (a foot on the pavement) to PENUMBRA_MAX (a head 5 m off at 17:00, a cornice over a door).
 * The blocker search tests whether what shades a point stands more than PENUMBRA_STEP m nearer the light.
 */
export const PENUMBRA_MIN = 0.012;
export const PENUMBRA_MAX = 0.085;
export const PENUMBRA_STEP = 0.6;
/**
 * Past the kerbside things, the edges of what stands far towards the sun: [distance (m along the light) the blocker is at
 * least, half width (m) of the edge it casts]. A roofline 60 m off draws its shade across the street with an edge about a
 * metre wide, a lamp's arm or a bough some 15 m off one of a foot.
 */
export const FAR_EDGES: ReadonlyArray<readonly [number, number]> = [[28, 0.42], [7, 0.15]];
/** The most (m along the light) the receiver's plane may move a tap's depth: past it, at a silhouette, it is clamped. */
export const PLANE_LIMIT = 0.3;
/**
 * Depth bias (m along the light) and normal offset (m) of each map: the near cascade's texel is 1.6 cm, so 2 cm and
 * 2.5 cm keep the people's curved limbs free of acne without lifting a shoe's shadow off the pavement; the sun map's
 * were -0.0004 of its 499 m range (0.2 m), which let the light through under shoes and sills and cars.
 */
export const NEAR_BIAS_M = 0.02;
export const NEAR_NORMAL_BIAS = 0.025;
export const FAR_BIAS_M = 0.06;
export const FAR_NORMAL_BIAS = 0.06;

const f = (v: number): string => v.toFixed(6);

/**
 * The kernel and the cascade blend, appended to three's shadow functions (High's lights only use them). Every filter, nine
 * in all, goes through the one loop of taps in gta7CascadeShadow: written out one by one they took a fifth of a lit
 * program's build.
 */
const PARS = /* glsl */ `
#if defined( USE_SHADOWMAP ) && defined( SHADOWMAP_TYPE_PCF )
// gta7-cascade
#if NUM_SPOT_LIGHT_SHADOWS > 0
// three's getShadow for the spot light k, its map chosen tap by tap (a sampler cannot be picked by a running number).
float gta7LampShadow( int k ) {
  SpotLightShadow s = spotLightShadows[ k ];
  vec4 c = vSpotLightCoord[ 0 ];
  #if NUM_SPOT_LIGHT_SHADOWS > 1
  if ( k == 1 ) c = vSpotLightCoord[ 1 ];
  #endif
  c.xyz /= c.w;
  c.z += s.shadowBias;
  if ( c.x < 0.0 || c.x > 1.0 || c.y < 0.0 || c.y > 1.0 || c.z > 1.0 ) return 1.0;
  float r = s.shadowRadius / s.shadowMapSize.x;
  float phi = interleavedGradientNoise( gl_FragCoord.xy ) * PI2;
  float lit = 0.0;
  for ( int j = 0; j < 5; j ++ ) {
    vec3 at = vec3( c.xy + vogelDiskSample( j, 5, phi ) * r, c.z );
    #if NUM_SPOT_LIGHT_SHADOWS > 1
    if ( k == 1 ) lit += textureLod( spotShadowMap[ 1 ], at, 0.0 );
    else
    #endif
    lit += textureLod( spotShadowMap[ 0 ], at, 0.0 );
  }
  return mix( 1.0, lit * 0.2, s.shadowIntensity );
}
#endif

#if NUM_DIR_LIGHT_SHADOWS > 1
// Contact-hardening PCF on comparison maps: taps lifted towards the light find how far off the blocker stands (the maps
// can only be compared with, not read), which sets the edge's width: FAR_EDGES for what stands well towards the light,
// PENUMBRA_MIN to PENUMBRA_MAX for what is near the point. A point no tap finds shaded is lit.

// The receiver's depth gradient over the map (its plane) from the screen-space derivatives of its coordinates (zero where
// they are degenerate). Taken outside any branch, where derivatives are defined.
vec2 gta7Plane( vec3 c ) {
  vec3 dx = dFdx( c );
  vec3 dy = dFdy( c );
  float det = dx.x * dy.y - dx.y * dy.x;
  if ( abs( det ) < 1e-12 ) return vec2( 0.0 );
  return vec2( dy.y * dx.z - dx.y * dy.z, dx.x * dy.z - dy.x * dx.z ) / det;
}

// The narrowest (x) and the widest edge of what stands near the point, on a map 'span' metres across.
vec2 gta7Edge( float span, float texels ) {
  float texel = span / texels;
  return vec2( max( ${f(PENUMBRA_MIN)}, 0.75 * texel ), max( ${f(PENUMBRA_MAX)}, 1.5 * texel ) ) / span;
}

// The sun's shadow: the far edges from its own map (light 0), and what is near the point from the near cascade (light 1)
// where that covers it, handed over to the sun's map across NEAR_FADE_START..NEAR_FADE_END of its half width; the sun map
// fades out towards its own edge into the city's baked shade (canyonLight.ts), or into sunlight without it.
float gta7CascadeShadow( float intensity, float past ) {
  float phi = interleavedGradientNoise( gl_FragCoord.xy ) * PI2;
  vec3 cn = vDirectionalShadowCoord[ 1 ].xyz / vDirectionalShadowCoord[ 1 ].w;
  vec3 cf = vDirectionalShadowCoord[ 0 ].xyz / vDirectionalShadowCoord[ 0 ].w;
  vec2 dzn = gta7Plane( cn );
  vec2 dzf = gta7Plane( cf );
  cn.z += directionalLightShadows[ 1 ].shadowBias;
  cf.z += directionalLightShadows[ 0 ].shadowBias;
  vec2 ef = abs( cf.xy - 0.5 ) * 2.0;
  float wf = cf.z <= 1.0 ? 1.0 - smoothstep( ${f(FAR_FADE_START)}, 1.0, max( ef.x, ef.y ) ) : 0.0;
  if ( wf <= 0.0 ) return mix( 1.0, past, intensity );
  vec2 en = abs( cn.xy - 0.5 ) * 2.0;
  float wn = cn.z > 1.0 ? 0.0 : 1.0 - smoothstep( ${f(NEAR_FADE_START)}, ${f(NEAR_FADE_END)}, max( en.x, en.y ) );
  vec2 edgeN = gta7Edge( ${f(NEAR_SPAN)}, directionalLightShadows[ 1 ].shadowMapSize.x );
  vec2 edgeF = gta7Edge( ${f(FAR_SPAN)}, directionalLightShadows[ 0 ].shadowMapSize.x );
  // What is asked of the maps next (-1: nothing more):
  //  0, 1  how much of what shades here stands past the nearer, past the farther of FAR_EDGES. That only sets how wide the
  //        far edge is, by their share;
  //  2     the far edge's light, from the sun's own map: its 7 cm texels, filtered in pairs, fill a wide kernel evenly,
  //        where the near map's 1.6 cm ones would leave it grainy. It always comes from one filter over everything past half
  //        the least far distance: a filter that passed over what stood nearer than the edge it was drawing let the sun
  //        through a house 10 m off wherever one tap met a roof 30 m off, dot by dot. It is lifted that much because at the
  //        receiver's own depth so wide a kernel met the limbs and folds of whoever stood in the edge, and spotted them;
  //  3, 4  in a far edge, what stands near the point besides: the taps shaded at its depth and not by anything far;
  //  5-7   with nothing far, what stands near the point from the near map: the taps shaded at its depth, those
  //        PENUMBRA_STEP m nearer the light, and the filter as wide as their share asks;
  //  8-10  the same from the sun's map, where the near one ends.
  int ask = 0;
  float mid = 0.0;
  float here = 0.0;
  float wide = 0.0;
  float near = 1.0;
  float lit = 1.0;
  for ( int n = 0; n < 8; n ++ ) {
    if ( ask < 0 ) break;
    bool close = ask >= 3 && ask <= 7;
    int of = ask >= 8 ? ask - 3 : ask;
    vec3 c = close ? cn : cf;
    vec2 dz = close ? dzn : dzf;
    vec2 edge = close ? edgeN : edgeF;
    float r = edge.y;
    float lift = 0.0;
    float turn = phi;
    int taps = 6;
    if ( of <= 1 ) {
      r = ${f(FAR_EDGES[0]![1] / FAR_SPAN)};
      lift = of == 0 ? ${f(FAR_EDGES[1]![0] / SHADOW_DEPTH)} : ${f(FAR_EDGES[0]![0] / SHADOW_DEPTH)};
      taps = 8;
    } else if ( of == 2 ) {
      r = mix( ${f(FAR_EDGES[1]![1] / FAR_SPAN)}, ${f(FAR_EDGES[0]![1] / FAR_SPAN)}, wide );
      lift = ${f(FAR_EDGES[1]![0] / 2 / SHADOW_DEPTH)};
      turn += 1.3;
      taps = 22;
    } else if ( of <= 4 ) {
      r = ${f(PENUMBRA_MAX / 2 / NEAR_SPAN)};
      if ( of == 3 ) lift = ${f(FAR_EDGES[1]![0] / 2 / SHADOW_DEPTH)};
      taps = 10;
    } else if ( of == 6 ) lift = ${f(PENUMBRA_STEP / SHADOW_DEPTH)};
    else if ( of == 7 ) {
      r = mix( edge.x, edge.y, wide );
      turn += 1.3;
      taps = 14;
    }
    // Each tap compares against the receiver's depth where the tap lands, not at its centre, so a wide kernel does not
    // shade a sunlit pavement or wall with its own slope.
    float s = 0.0;
    for ( int j = 0; j < taps; j ++ ) {
      vec2 o = vogelDiskSample( j, taps, turn ) * r;
      vec3 at = vec3( c.xy + o, c.z + clamp( dot( dz, o ), - ${f(PLANE_LIMIT / SHADOW_DEPTH)}, ${f(PLANE_LIMIT / SHADOW_DEPTH)} ) - lift );
      if ( close ) s += textureLod( directionalShadowMap[ 1 ], at, 0.0 );
      else s += textureLod( directionalShadowMap[ 0 ], at, 0.0 );
    }
    s /= float( taps );
    if ( of == 0 ) {
      mid = 1.0 - s;
      if ( mid < 0.00125 ) ask = wn > 0.0 ? 5 : 8;
      else if ( mid > 0.99875 ) {
        lit = 0.0;
        ask = -1;
      } else ask = 1;
    } else if ( of == 1 ) {
      wide = clamp( ( 1.0 - s ) / mid, 0.0, 1.0 );
      ask = 2;
    } else if ( of == 2 ) {
      lit = s;
      ask = lit > 0.0 && wn > 0.0 ? 3 : -1;
    } else if ( of == 3 ) {
      here = s;
      ask = here > 0.0 ? 4 : -1;
    } else if ( of == 4 ) {
      lit *= 1.0 - wn * clamp( here - s, 0.0, 1.0 );
      ask = -1;
    } else {
      bool done = of == 7;
      if ( of == 5 ) {
        here = s;
        done = here > 0.99;
        if ( done ) s = 1.0;
      } else if ( of == 6 ) {
        wide = clamp( ( 1.0 - s ) / ( 1.0 - here ), 0.0, 1.0 );
        done = here < 0.01 && wide < 0.01;
        if ( done ) s = 0.0;
      }
      if ( !done ) ask ++;
      else if ( close && wn < 1.0 ) {
        near = s;
        ask = 8;
      } else {
        lit = close ? s : mix( s, near, wn );
        ask = -1;
      }
    }
  }
  return mix( 1.0, mix( past, lit, wf ), intensity );
}
#endif
#endif
`;

const MARK = '// gta7-cascade';

/** three's shadow functions with the cascade blend and the lamps' shadow (lightLoop.ts calls them). */
export function cascadePars(pars: string): string {
  if (pars.includes(MARK)) return pars;
  if (!pars.includes('float interleavedGradientNoise(') || !pars.includes('vec2 vogelDiskSample(')) {
    throw new Error("shadowCascade: three's shadowmap_pars_fragment chunk changed; the cascade kernel no longer applies");
  }
  // The pars chunk ends its #ifdef USE_SHADOWMAP with the point-shadow functions; the blend goes after the whole chunk.
  return `${pars}\n${PARS}`;
}

/** Patches three's chunk once per page, before any program is built (programs built before keep three's shadows). */
export function installCascadeShadows(): void {
  const c = THREE.ShaderChunk as unknown as Record<string, string>;
  c.shadowmap_pars_fragment = cascadePars(c.shadowmap_pars_fragment!);
}

/** Whether the chunk carries the patch (tests). */
export function cascadeInstalled(): boolean {
  return (THREE.ShaderChunk as unknown as Record<string, string>).shadowmap_pars_fragment!.includes(MARK);
}

/** Spacing (m) of the grid of world points the shadow maps' texels are measured from. */
const SNAP_GRID = 64;
/**
 * Snaps an orthographic shadow camera's target to whole texels of its map in the shadow camera's own frame, so static
 * shadow edges are not re-rasterised as the camera moves: three aims that camera along -L with +Y up, so its texel rows
 * and columns run along ex = Y x L and ey = L x ex. The texels are measured from the point of the 64 m grid nearest
 * `eye` (the camera), not from the origin, as the light turns all the time with the sun and slides them under the scene
 * in proportion to the distance from that point; and not from the point nearest `focus`, which swings 45 m round the
 * camera as the player looks about and would jump every edge by up to half a texel (7 cm on Medium) at each grid line.
 * Moving the target along L changes nothing on the map. Writes the target into `out`.
 */
export function snapToTexels(focus: THREE.Vector3, L: THREE.Vector3, texel: number, eye: THREE.Vector3, out: THREE.Vector3): THREE.Vector3 {
  const ex = new THREE.Vector3(L.z, 0, -L.x);
  if (ex.lengthSq() < 1e-12) ex.set(1, 0, 0);
  else ex.normalize();
  const ey = new THREE.Vector3().crossVectors(L, ex);
  const ax = Math.round(eye.x / SNAP_GRID) * SNAP_GRID;
  const az = Math.round(eye.z / SNAP_GRID) * SNAP_GRID;
  const r = new THREE.Vector3(focus.x - ax, focus.y, focus.z - az);
  const u = Math.round(r.dot(ex) / texel) * texel;
  const v = Math.round(r.dot(ey) / texel) * texel;
  return out.set(ax, 0, az).addScaledVector(ex, u).addScaledVector(ey, v).addScaledVector(L, r.dot(L));
}

/**
 * The near cascade: an unlit directional light along the sun's (or the moon's) key direction whose shadow map covers
 * NEAR_SPAN m round a point NEAR_AHEAD m ahead of the camera. It is added to the scene after the sun, so three orders it
 * second among the directional lights (both cast shadows), which the patched loop counts on.
 */
export class NearCascade {
  readonly light = new THREE.DirectionalLight(0xffffff, 0);
  private readonly target = new THREE.Vector3();

  constructor() {
    this.light.name = 'sun-near-cascade';
    const s = this.light.shadow;
    s.mapSize.set(NEAR_SIZE, NEAR_SIZE);
    const sc = s.camera;
    sc.left = -NEAR_SPAN / 2;
    sc.right = NEAR_SPAN / 2;
    sc.top = NEAR_SPAN / 2;
    sc.bottom = -NEAR_SPAN / 2;
    sc.near = 1;
    sc.far = 1 + SHADOW_DEPTH;
    sc.updateProjectionMatrix();
    s.bias = -NEAR_BIAS_M / SHADOW_DEPTH;
    s.normalBias = NEAR_NORMAL_BIAS;
    this.setEnabled(false);
  }

  /** Shown and casting on High with shadows; hidden otherwise, so the other tiers' programs count one shadowed light. */
  setEnabled(on: boolean): void {
    this.light.visible = on;
    this.light.castShadow = on;
    if (!on) {
      this.light.shadow.map?.dispose();
      (this.light.shadow as { map: THREE.WebGLRenderTarget | null }).map = null;
    }
  }

  /** Follows the key light (direction L, shadow strength `intensity`) round `centre`, snapped to the map's texels as seen from `eye`. */
  place(centre: THREE.Vector3, L: THREE.Vector3, intensity: number, reach: number, eye: THREE.Vector3): void {
    const texel = NEAR_SPAN / NEAR_SIZE;
    snapToTexels(centre, L, texel, eye, this.target);
    this.light.target.position.copy(this.target);
    this.light.position.copy(this.target).addScaledVector(L, reach);
    this.light.target.updateMatrixWorld();
    this.light.updateMatrixWorld();
    this.light.shadow.intensity = intensity;
  }
}

/** How many of the street lamps' spot lights (High) cast shadows, and their maps' size. */
export const LAMP_SHADOWS = 2;
export const LAMP_SHADOW_SIZE = 512;
/** A lamp's shadow is at full strength once the lamp lights the player this much (a share) more than the best lamp without one. */
export const LAMP_SHADOW_LEAD = 0.5;

interface SpotState {
  position: THREE.Vector3;
  target: THREE.Vector3;
  intensity: number;
}

/**
 * Shadows from the street lamps nearest the player (High, at night): StreetLighting lights the six lamps nearest the
 * camera; of those, the first LAMP_SHADOWS spot lights cast shadows (fixed, so no program is rebuilt), and each frame the
 * lamps that light the player most are moved onto them. Lamps that cast none still light him. By day, with the lamps
 * dark, no lamp shadow map is drawn. A floodlight (floodlight.ts), while one shines, has the first of these lights, and the
 * lamp that lights the player least goes without.
 */
export class LampShadows {
  private readonly saved: SpotState[];
  private readonly order: number[] = [];
  /** The first light as a street lamp's, while a floodlight has it. */
  private lent: { color: THREE.Color; angle: number; penumbra: number; distance: number; decay: number; near: number } | null = null;
  private on = false;

  constructor(private readonly lights: readonly THREE.SpotLight[]) {
    this.saved = lights.map(() => ({ position: new THREE.Vector3(), target: new THREE.Vector3(), intensity: 0 }));
    lights.forEach((l, i) => {
      if (i >= LAMP_SHADOWS) return;
      l.shadow.mapSize.set(LAMP_SHADOW_SIZE, LAMP_SHADOW_SIZE);
      l.shadow.camera.near = 0.3;
      l.shadow.bias = -0.0006;
      l.shadow.normalBias = 0.03;
    });
  }

  setEnabled(on: boolean): void {
    this.on = on;
    this.lights.forEach((l, i) => {
      l.castShadow = on && i < LAMP_SHADOWS;
      if (!l.castShadow) {
        l.shadow.map?.dispose();
        (l.shadow as { map: THREE.WebGLRenderTarget | null }).map = null;
      }
    });
  }

  /** After StreetLighting.update: the lamps lighting `subject` most go onto the shadowed lights. */
  update(subject: THREE.Vector3, flood: Flood | null = null): void {
    const first = this.lights[0];
    if (!flood && this.lent && first) {
      const { near, color, ...was } = this.lent;
      Object.assign(first, was);
      first.color.copy(color);
      first.shadow.camera.near = near;
      this.lent = null;
    }
    if (!this.on) return;
    const ls = this.lights;
    const order = this.order;
    order.length = 0;
    for (let i = 0; i < ls.length; i++) order.push(i);
    const score = (i: number): number => {
      const l = ls[i]!;
      return l.intensity / (1 + l.position.distanceToSquared(subject));
    };
    order.sort((a, b) => score(b) - score(a) || a - b);
    // (The lamps move down a light, and the last of them out.)
    if (flood) order.unshift(order.pop()!);
    let moved = false;
    for (let i = 0; i < ls.length; i++) {
      const s = this.saved[i]!;
      s.position.copy(ls[i]!.position);
      s.target.copy(ls[i]!.target.position);
      s.intensity = ls[i]!.intensity;
      if (order[i] !== i) moved = true;
    }
    if (moved) {
      for (let i = 0; i < ls.length; i++) {
        const l = ls[i]!;
        const s = this.saved[order[i]!]!;
        l.position.copy(s.position);
        l.target.position.copy(s.target);
        l.target.updateMatrixWorld();
        l.intensity = s.intensity;
      }
    }
    // A shadow is as strong as its lamp's lead over the best lamp without one, so it has faded out when they change places.
    const rival = ls.length > LAMP_SHADOWS ? score(LAMP_SHADOWS) : 0;
    if (flood && first) {
      this.lent ??= { color: first.color.clone(), angle: first.angle, penumbra: first.penumbra, distance: first.distance, decay: first.decay, near: first.shadow.camera.near };
      aimFlood(first, flood);
    }
    for (let i = 0; i < LAMP_SHADOWS && i < ls.length; i++) {
      ls[i]!.shadow.intensity = rival > 0 && !(flood && i === 0) ? THREE.MathUtils.clamp((score(i) / rival - 1) / LAMP_SHADOW_LEAD, 0, 1) : 1;
    }
    // A dark lamp draws no shadow map once it has one: without any, three binds a depth texture it never uploaded to
    // the shadow sampler, and every lit draw fails (GL_INVALID_OPERATION, a mismatch of texture and sampler type).
    for (let i = 0; i < LAMP_SHADOWS && i < ls.length; i++) ls[i]!.shadow.autoUpdate = ls[i]!.intensity > 0 || !ls[i]!.shadow.map;
  }
}
