import { MIRROR_SHARE } from './waterMirror';

/** Approximate distance across a street (m), used to gather colour only where no hit is available. */
export const STREET_AT = 22;

// Reflection in a thin film on a street. A point on the reflected ray projects to a line
// in the previous view. If z0 is the depth at the road and z the depth of the object,
// its fraction of the line from here to the vanishing point is 1 - z0/z.
export const WET_REFLECTION_GLSL = /* glsl */ `
// The shared texture stores metres for water tracing and negative inverse depth elsewhere.
float wetInverse( float d ) {
  return d > 0.0 ? 1.0 / d : -d;
}
float wetInvDepth( vec2 uv ) {
  return wetInverse( textureLod( uBankTex, uv, 0.0 ).a );
}

// Test the proposed depth at its projected hit. Near silhouettes a probe can find a depth
// from the far side of the object or miss it altogether. Feather any disagreement.
vec4 wetHit( vec2 start, vec2 line, float z0, float h, float rough, out float behind ) {
  behind = 1.0;
  if ( h <= 0.0 || h >= 0.98 ) return vec4( 0.0 );
  vec2 uv = start + line * h;
  float z = z0 / ( 1.0 - h );
  float invZ = wetInvDepth( uv );
  behind = 1.0 - z0 * invZ;
  float gap = abs( 1.0 - z * invZ );
  vec2 edge = abs( uv - 0.5 );
  float weight = ( 1.0 - smoothstep( 0.445, 0.50, max( edge.x, edge.y ) ) )
               * ( 1.0 - smoothstep( 0.012, 0.21, gap ) )
               * smoothstep( 0.002, 0.055, z - z0 );
  if ( weight < 0.005 ) return vec4( 0.0 );

  // The image tightens where a foot touches the road, and stretches toward the viewer.
  float lod = 0.5 + rough * mix( 0.65, 1.85, smoothstep( 0.06, 0.40, h ) ) + 0.50 * smoothstep( 0.52, 0.9, h );
  vec2 spread = vec2( 0.0, ( 0.002 + 0.012 * rough ) * h );
  vec3 colour = 0.5 * ( textureLod( uBankTex, uv + spread, lod ).rgb + textureLod( uBankTex, uv - spread, lod ).rgb );
  return vec4( colour, 1.0 ) * weight;
}

vec4 wetReflection( vec3 p, vec3 r, float film, float puddle, out float contact ) {
  vec4 origin = uBankView * vec4( p, 1.0 );
  vec4 ray = uBankView * vec4( r, 0.0 );
  contact = 0.0;
  // Even a large jump along the view axis can leave the centre aligned. Check the new eye
  // in the previous view (xy scaled by the lens) for a jump of roughly 12 m in one frame.
  vec3 shift = ( uBankView * vec4( cameraPosition, 1.0 ) ).xyw;
  if ( origin.w < 0.2 || ray.w < 0.10 || dot( shift, shift ) > 12.0 * 12.0 ) return vec4( 0.0 );
  vec2 start = origin.xy / origin.w * 0.5 + 0.5;
  vec2 line = ray.xy / ray.w * 0.5 + 0.5 - start;
  // Fade out old pixels during a fast turn.
  vec2 here = gl_FragCoord.xy * ${MIRROR_SHARE} / vec2( textureSize( uBankTex, 0 ) );
  vec2 moved = abs( here - start );
  float keep = 1.0 - smoothstep( 0.08, 0.30, max( moved.x, moved.y ) );
  if ( keep <= 0.0 ) return vec4( 0.0 );

  // Probe near the feet, then further up the street. Flat pavement recedes twice as
  // fast in the image as the reflected ray. At 0.10 it gives q.x near 0.20.
  vec2 invZ = vec2( wetInvDepth( start + line * 0.10 ), wetInvDepth( start + line * 0.34 ) );
  vec2 q = 1.0 - origin.w * invZ;
  float h = q.x > 0.0 && q.x < 0.17 ? q.x : q.y;
  float rough = mix( mix( 1.0, 0.76, film ), 0.18, puddle );
  float behind;
  vec4 hit = wetHit( start, line, origin.w, h, rough, behind );
  contact = hit.a * ( 1.0 - smoothstep( 0.15, 0.52, h ) ) * keep;
  if ( hit.a < 0.99 ) {
    // If the ray slipped past an arm or a signpost, try what stood behind it.
    float other = behind > h + 0.04 && behind < 0.96 ? behind : 1.0 - origin.w * wetInvDepth( start + line * 0.63 );
    hit += ( 1.0 - hit.a ) * wetHit( start, line, origin.w, other, rough, behind );
  }
  if ( hit.a < 0.99 ) {
    // Where the source is offscreen, keep just the broad colour of the neighbourhood.
    float reach = ray.w * ${STREET_AT.toFixed(1)};
    vec2 uv = start + line * ( reach / ( origin.w + reach ) );
    vec2 past = abs( uv - 0.5 );
    float visible = 1.0 - smoothstep( 0.49, 0.75, max( past.x, past.y ) );
    vec4 tint = textureLod( uBankTex, 1.0 - abs( 1.0 - abs( uv ) ), 3.6 );
    // A foreground silhouette should not project behind itself.
    visible *= 1.0 - smoothstep( 0.95, 1.35, origin.w * wetInverse( tint.a ) );
    hit += ( 1.0 - hit.a ) * vec4( tint.rgb, 1.0 ) * visible;
  }
  return hit * keep;
}
`;
