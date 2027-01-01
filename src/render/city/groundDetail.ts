// The ground's fine detail as GLSL chunks for surfaces.ts: the asphalt's cracks on every hardware tier, and on High the
// wear a street collects (wheel tracks and their streaks, tar-sealed and alligator cracks, oil where cars wait at the stop
// lines and stand in the car parks' bays, trenches, the junction boxes' polish and seams, worn paint, gum and stains on
// the paving, relaid pavers, mown and trodden lawns, flowers, footprints and wrack on the beach, pebbles in the dirt).
// Discrete things are placed by an integer hash (gU3, mirrored by groundHash), so every GPU and every client draws the
// same pattern; all of it is world-space and read from uniforms and attributes, so nothing is computed per frame.

import { BEACH_W, CROSSWALK_W, CURB_H, LANE_W, SAND_DROP, SIDEWALK_W } from '../../world/constants';
import { worldX, worldZ, type Frame } from '../../world/frame';
import type { Street } from '../../world/streets';
import { streetAt, streetFrom, streetTo } from './shapes';

const n = (v: number): string => (Number.isInteger(v) ? v.toFixed(1) : String(v));

/**
 * The integer hash behind every placement (lowbias32 over a weighted sum), exact on any GPU, and the thin-band coverage
 * that every crack, seam and spot is drawn with: below a pixel a band spreads to its mean coverage instead of breaking up.
 */
export const DETAIL_PARS_GLSL = /* glsl */ `
uint gU3( uvec3 v ) {
  uint h = v.x * 0x8DA6B343u + v.y * 0xD8163841u + v.z * 0xCB1AB31Fu;
  h ^= h >> 16; h *= 0x7FEB352Du; h ^= h >> 15; h *= 0x846CA68Bu; h ^= h >> 16;
  return h;
}
/** [0, 1) from three whole numbers (any sign, |c| < 2^20). */
float gH( vec3 c ) { return float( gU3( uvec3( ivec3( floor( c + 0.5 ) ) + 1048576 ) ) >> 8u ) * ( 1.0 / 16777216.0 ); }
/** Coverage of a band w m wide at distance d (m) from its centre, px m to a pixel; its integral across is w at any px. */
float gBand( float d, float w, float px ) {
  float wp = w / px;
  float h = 0.5 * max( wp, 1.0 );
  return min( wp, 1.0 ) * ( 1.0 - smoothstep( h - 0.5, h + 0.5, abs( d ) / px ) );
}
/** A crack w m wide at distance d, with its weathered edges (a band 6 w wide at a third of its darkness) around it. */
float gCrack( float d, float w, float px ) { return max( gBand( d, w, px ), 0.3 * gBand( d, 6.0 * w, px ) ); }`;

/** CPU mirror of gH: the same value for the same three whole numbers. */
export function groundHash(x: number, y: number, z: number): number {
  const u = (v: number) => (Math.floor(v + 0.5) + 1048576) >>> 0;
  let h = (Math.imul(u(x), 0x8da6b343) + Math.imul(u(y), 0xd8163841) + Math.imul(u(z), 0xcb1ab31f)) >>> 0;
  h ^= h >>> 16;
  h = Math.imul(h, 0x7feb352d) >>> 0;
  h ^= h >>> 15;
  h = Math.imul(h, 0x846ca68b) >>> 0;
  h ^= h >>> 16;
  return (h >>> 8) / 16777216;
}

/** Along a road (m): a longitudinal crack's run is decided every LONG_CELL, a transverse crack placed in every TRANS_CELL. */
export const LONG_CELL = 6;
export const TRANS_CELL = 11;
/** Boxes, pads and car parks: one short crack in each CELL_CRACK square (and one more on a grid offset by half). */
export const CELL_CRACK = 7;

/**
 * The asphalt's cracks, on every hardware tier: on a road segment (road: across, from start, to end, half width) long
 * cracks follow the joints between the paving passes (beside the centre line, beside the lane divider and inside the edge
 * line), broken into runs, and transverse cracks cross the road every TRANS_CELL m or so; on boxes, pads and car parks
 * short straight cracks lie at hashed places. Worn zones (the macro tone) hold more. Two noise reads wobble them. On High
 * about half are tar-sealed (a glossy black band over the crack), long ones branch, and worn wheel paths break into
 * alligator cracking. `crk` and `seal` are the coverages; the caller darkens and glosses.
 */
export function crackGlsl(lanes: boolean, high: boolean): string {
  const seg = lanes ? 'step( 0.5, road.w )' : '0.0';
  return /* glsl */ `
${lanes ? '' : 'vec4 road = vec4( 0.0 );\n  float roadId = 0.0;\n  float gLane = 1.0;'}
  float crk = 0.0;
  float seal = 0.0;
  {
    float segK = ${seg};
    float worn = smoothstep( 0.3, 0.62, macro );
    float ca = abs( road.x );
    float cs = road.y;
    float chw = road.w;
    float cside = step( 0.0, road.x );
    // A street's own number (segmentSeed without its way); the county's ribbons have none but their length and width.
    float cseed = roadId > 0.5 ? roadId - ${n(ROAD_SEED_LIFT)} : floor( ( road.y + road.z ) * 4.0 + 0.5 ) + 7919.0 * floor( chw * 4.0 + 0.5 );
    float w1 = gN( segK > 0.5 ? vec2( cs * 0.13, 0.31 + cside * 0.43 ) : gp * 0.29 + 0.17 );
    float tcell = floor( cs / ${n(TRANS_CELL)} );
    float w2 = gN( segK > 0.5 ? vec2( road.x * 0.27, 0.61 + tcell * 0.37 ) : gp.yx * 0.23 + 0.61 );
    float clanes = chw > 6.5 ? 2.0 : 1.0;
    float aw = ca + 0.1 * ( w1 - 0.5 );
    float jd = 1e3;
    float jid = 0.0;
    float lcell = floor( cs / ${n(LONG_CELL)} );
    float onL = 0.0;
    float onT = 0.0;
    float th2 = 0.0;
    float tpos = 0.0;
    // A segment's triangles and a box's, pad's or car park's are never the same: the branch is coherent and holds no read.
    if ( segK > 0.5 ) {
      // Long cracks along the joints.
      float j0 = abs( aw - 0.5 );
      float j1 = abs( aw - ( chw - 0.85 ) );
      float j2 = clanes > 1.5 ? abs( aw - ( gLane + 0.35 ) ) : 1e3;
      jd = min( j0, min( j1, j2 ) );
      jid = jd == j0 ? 0.0 : ( jd == j1 ? 1.0 : 2.0 );
      onL = step( gH( vec3( lcell, jid + 3.0 * cside, cseed ) ), 0.3 + 0.45 * worn );
      // Transverse cracks: across the full width or from one kerb to the centre.
      float th = gH( vec3( tcell, 17.0, cseed ) );
      th2 = gH( vec3( tcell, 29.0, cseed ) );
      tpos = ( tcell + 0.15 + 0.7 * th2 ) * ${n(TRANS_CELL)};
      float reach = th < 0.3 ? 1.0 : step( 0.5, abs( cside - step( 0.5, th2 ) ) );
      onT = step( th, 0.42 + 0.3 * worn ) * reach * step( ca, chw - 0.3 );
      crk = max( onL * gCrack( jd, 0.014, gpx ), onT * gCrack( cs - tpos + 0.25 * ( w2 - 0.5 ), 0.013, gpx ) );
    } else {
      // Boxes, pads and car parks: a short straight crack in a cell, tapering at both ends, on two grids offset by half.
      for ( int g = 0; g < 2; g++ ) {
        vec2 cc = floor( gp / ${n(CELL_CRACK)} + 0.5 * float( g ) );
        float h0 = gH( vec3( cc, 41.0 + float( g ) ) );
        float h1 = gH( vec3( cc, 43.0 + float( g ) ) );
        float h2 = gH( vec3( cc, 47.0 + float( g ) ) );
        vec2 dir = vec2( cos( h1 * 3.1416 ), sin( h1 * 3.1416 ) );
        vec2 q = gp - ( cc + 0.5 - 0.5 * float( g ) + ( vec2( h2, h0 ) - 0.5 ) * 0.4 ) * ${n(CELL_CRACK)};
        float al = dot( q, dir );
        float len = 1.2 + 1.2 * h2;
        float ac = dot( q, vec2( - dir.y, dir.x ) ) + 0.18 * ( ( g == 0 ? w1 : w2 ) - 0.5 );
        crk = max( crk, step( h0, 0.25 + 0.45 * worn ) * ( 1.0 - smoothstep( len - 0.7, len, abs( al ) ) ) * gCrack( ac, 0.013, gpx ) );
      }
    }
${high ? /* glsl */ `
    // Branches off a long crack's run: one in three 2.5 m stretches sends a short spur out at a slant.
    float bcell = floor( cs / 2.5 );
    float bh = gH( vec3( bcell, 61.0 + jid + 3.0 * cside, cseed ) );
    float bh2 = gH( vec3( bcell, 67.0, cseed ) );
    float jpos = jid == 0.0 ? 0.5 : ( jid == 1.0 ? chw - 0.85 : ( gLane + 0.35 ) );
    vec2 bq = vec2( cs - ( bcell + 0.2 + 0.6 * bh2 ) * 2.5, aw - jpos );
    vec2 bdir = normalize( vec2( bh2 > 0.5 ? 1.0 : - 1.0, ( bh > 0.16 ? 1.0 : - 1.0 ) * ( 0.8 + bh2 ) ) );
    float bal = dot( bq, bdir );
    float blen = 0.35 + 0.6 * bh2;
    float branch = onL * step( bh, 0.33 ) * step( 0.0, bal ) * ( 1.0 - smoothstep( blen - 0.25, blen, bal ) ) * gBand( dot( bq, vec2( - bdir.y, bdir.x ) ), 0.007, gpx );
    crk = max( crk, segK * branch );
    // Alligator cracking: where a worn zone meets a wheel path (or anywhere worn on boxes and lots), a net of cells
    // about 0.3 m across, faded out from 5 to 2.5 pixels a cell; worn patches are where the repairs' noise (br) runs high.
    float soff = ca - gLane * ( min( floor( ca / gLane ), clanes - 1.0 ) + 0.5 );
    float tq = ( abs( soff ) - 0.85 ) / 0.45;
    float apath = mix( 0.6, exp( - tq * tq ), segK );
    float allig = smoothstep( 0.58, 0.66, macro ) * apath * smoothstep( 0.5, 0.62, br ) * ( 1.0 - smoothstep( 0.06, 0.12, gpx ) );
    // Past the path's edge the mask's tail is too faint to see: no net is worked out there.
    if ( allig > 0.01 ) {
      vec2 vp = gp / 0.3;
      vec2 vi = floor( vp );
      vec2 vf = vp - vi;
      float d1 = 8.0;
      float d2 = 8.0;
      for ( int y = - 1; y <= 1; y++ ) {
        for ( int x = - 1; x <= 1; x++ ) {
          vec2 o = vec2( float( x ), float( y ) );
          vec2 r = o + 0.15 + 0.7 * vec2( gH( vec3( vi + o, 5.0 ) ), gH( vec3( vi + o, 6.0 ) ) ) - vf;
          float dd = dot( r, r );
          if ( dd < d1 ) { d2 = d1; d1 = dd; } else if ( dd < d2 ) { d2 = dd; }
        }
      }
      float edge = ( sqrt( d2 ) - sqrt( d1 ) ) * 0.15;
      crk = max( crk, allig * gCrack( edge, 0.008, gpx ) );
    }
    // About half the cracks (by stretch) were sealed: a glossy black band of tar 5 cm wide over them.
    float sealed = step( 0.5, gH( vec3( lcell, 83.0 + jid, cseed ) ) );
    float sealedT = step( 0.45, th2 );
    seal = segK * ( sealed * onL * gBand( jd, 0.065, gpx ) + sealedT * onT * gBand( cs - tpos + 0.25 * ( w2 - 0.5 ), 0.075, gpx ) );
    crk *= 1.0 - 0.6 * seal;` : ''}
  }
  // Cracks fade out where a pixel spans 6 to 15 cm (gpx is its footprint's long side, which grows fast at the grazing
  // angles of the on-foot camera: about 4 cm 8 m off); below that gBand has already spread them to their mean.
  crk *= 1.0 - smoothstep( 0.06, 0.15, gpx );
  tone *= ( 1.0 - 0.72 * crk ) * ( 1.0 - 0.55 * seal );
  gRough -= 0.28 * seal;`;
}

/** Where the waiting cars' oil lands before a stop line: the first car's engine this far (m) from the box, then each further car. */
export const STOP_OIL_FIRST = CROSSWALK_W + 0.3 + 2.7;
export const STOP_OIL_GAP = 6.6;
export const STOP_OIL_SLOTS = 3;

/** Added to the seed of a street along z: centre line plus midpoint alone is the same for many a street and a cross street. */
export const SEED_VERTICAL = 40009;

/** Where a street is, in quarter metres (its middle's x plus z): what its cracks are placed by on every tier. */
const placeSeed = (st: Street): number => {
  const p = streetAt(st, (streetFrom(st) + streetTo(st)) / 2, 0);
  return Math.floor((p.x + p.z) * 4 + 0.5);
};

/**
 * The seed a city street's detail is hashed with, as the shader finds it (rseed): its place, and SEED_VERTICAL for one
 * along z. The cracks' seed (cseed) leaves that out, being placed alike on every tier and Medium's and Low's programs
 * having no direction to read.
 */
export const segmentSeed = (st: Street): number => placeSeed(st) + (st.line.vertical ? SEED_VERTICAL : 0);

/** A street's number and half its width (to the half metre) go to the shader as one: the number in units of this. */
const ROAD_ID = 32;
/** Added to a street's place to make its number, so it is above 0: a road without one is the county's. */
export const ROAD_SEED_LIFT = 8000;
/** The last of a street's vGround: half its width and its number. */
export const roadW = (st: Street): number => Math.round(st.width) / 2 + ROAD_ID * (placeSeed(st) + ROAD_SEED_LIFT);
/** The third of a junction's vGround: half the width of the street from north to south, and its own shade of asphalt. */
export const boxW = (halfX: number, x: number, z: number): number => halfX + ROAD_ID * Math.floor(groundHash(x, z, 7) * 1024);
/** Reads them back: `road` (across, from start, to end, half width, or a junction's place and half extents), the number and the shade. */
export const ROAD_DECODE_GLSL = /* glsl */ `
  vec4 road = vGround;
  float roadId = 0.0;
  float boxTone = 0.5;
  if ( road.w > ${n(ROAD_ID)} ) {
    roadId = floor( road.w / ${n(ROAD_ID)} );
    road.w = floor( ( road.w - ${n(ROAD_ID)} * roadId ) * 2.0 + 0.5 ) * 0.5;
  } else if ( road.w < - 0.5 ) {
    boxTone = floor( road.z / ${n(ROAD_ID)} );
    road.z = floor( ( road.z - ${n(ROAD_ID)} * boxTone ) * 2.0 + 0.5 ) * 0.5;
    boxTone /= 1024.0;
  }
  // The lanes of the county's roads, which have no number, are as wide as ever.
  float gLane = roadId > 0.5 || road.w < - 0.5 ? uLaneW : ${n(LANE_W)};`.trimStart();

export interface StopOil {
  /** At the segment's start (its min x or z) or its end. */
  atStart: boolean;
  /** The lane counted out from the centre line (0 or 1), and the car waiting in it (0 nearest the stop line). */
  lane: number;
  slot: number;
  /** The blot's centre: from the segment's end (m) and across from its centre line (m, as aGround's across). */
  e: number;
  across: number;
  /** Its half lengths along and across the road (the noise frays its edge up to OIL_FRAY of them further). */
  re: number;
  ra: number;
}

/** How far past its ellipse (in its own half lengths) a blot's frayed edge reaches. */
export const OIL_FRAY = 0.225;

/**
 * The oil blots before a segment's stop lines, the CPU mirror of cityRoadGlsl: in each lane coming in at either end
 * (across * side < 0 at the start, > 0 at the end: `side` is the segment's aRoadSide), up to STOP_OIL_SLOTS cars' worth.
 */
export function stopOils(seed: number, halfWidth: number, side: number, laneWidth = LANE_W): StopOil[] {
  const lanes = halfWidth > 6.5 ? 2 : 1;
  const out: StopOil[] = [];
  for (const atStart of [true, false]) {
    const sign = atStart ? -side : side;
    const cside = sign >= 0 ? 1 : 0;
    for (let lane = 0; lane < lanes; lane++) {
      const lid = lane + 2 * cside + 4 * (atStart ? 1 : 0);
      for (let slot = 0; slot < STOP_OIL_SLOTS; slot++) {
        const oh = groundHash(seed, lid, slot);
        const oh2 = groundHash(seed, lid + 8, slot);
        if (oh > 0.85) continue;
        out.push({ atStart, lane, slot, e: STOP_OIL_FIRST + slot * STOP_OIL_GAP + (oh2 - 0.5) * 1.2, across: sign * laneWidth * (lane + 0.5) + (oh - 0.5) * 0.5, re: 0.7 + 0.5 * oh, ra: 0.4 + 0.2 * oh2 });
      }
    }
  }
  return out;
}

/**
 * High, the city's roads (road material, city variant): on segments the oil the waiting cars drip in the lanes coming
 * in to each stop line (vRoadSide gives which half comes in at which end), and trench reinstatements across half the road;
 * on junction boxes (road: the place on it, half extents with halfZ negated) the polish of the wheels crossing
 * both ways, a darker drip line down the lanes and a tar seam round the box.
 */
export function cityRoadGlsl(): string {
  return /* glsl */ `
  {
    float segK = step( 0.5, road.w );
    float boxK = step( road.w, - 0.5 );
    float oilEdge = gN( gp * 0.9 + 0.11 );
    float ra = abs( road.x );
    float cside = step( 0.0, road.x );
    float rhw = max( road.w, 0.5 );
    float rlanes = rhw > 6.5 ? 2.0 : 1.0;
    float rk = min( floor( ra / gLane ), rlanes - 1.0 );
    float rseed = roadId - ${n(ROAD_SEED_LIFT)} + ${n(SEED_VERTICAL)} * step( vRoadSide, - 0.5 );
    // Oil where cars wait: up to three cars' engines in each lane coming in, the nearest the darkest.
    float atStart = step( road.y, road.z );
    float e = min( road.y, road.z );
    float inc = step( 0.0, road.x * vRoadSide * ( atStart > 0.5 ? - 1.0 : 1.0 ) ) * step( 0.5, abs( vRoadSide ) );
    float slot = clamp( floor( ( e - ${n(STOP_OIL_FIRST)} ) / ${n(STOP_OIL_GAP)} + 0.5 ), 0.0, ${n(STOP_OIL_SLOTS - 1)} );
    float lid = rk + 2.0 * cside + 4.0 * atStart;
    float oh = gH( vec3( rseed, lid, slot ) );
    float oh2 = gH( vec3( rseed, lid + 8.0, slot ) );
    vec2 oc = vec2( ${n(STOP_OIL_FIRST)} + slot * ${n(STOP_OIL_GAP)} + ( oh2 - 0.5 ) * 1.2, sign( road.x ) * gLane * ( rk + 0.5 ) + ( oh - 0.5 ) * 0.5 );
    vec2 orr = vec2( 0.7 + 0.5 * oh, 0.4 + 0.2 * oh2 );
    float od = length( ( vec2( e, road.x ) - oc ) / orr ) + 0.45 * ( oilEdge - 0.5 );
    float ostr = segK * inc * step( oh, 0.85 ) * ( 1.0 - 0.3 * slot );
    float blot = ( 1.0 - smoothstep( 0.6, 1.0, od ) ) * ostr;
    float core = ( 1.0 - smoothstep( 0.0, 0.6, od ) ) * ostr;
    tone *= ( 1.0 - 0.45 * blot ) * ( 1.0 - 0.6 * core );
    gRough -= 0.3 * blot;
    // Trenches: in one in three 37 m stretches a cut across half the road, relaid fresher and darker, its seams sealed.
    float trc = floor( road.y / 37.0 );
    float trh = gH( vec3( rseed, trc, 71.0 ) );
    float trh2 = gH( vec3( rseed, trc, 73.0 ) );
    float trp = ( trc + 0.25 + 0.5 * trh2 ) * 37.0;
    float trSide = trh2 > 0.5 ? 1.0 : - 1.0;
    vec2 trq = abs( vec2( road.y - trp, road.x - trSide * rhw * 0.45 ) ) - vec2( 0.45 + 0.4 * trh, rhw * 0.56 );
    float trsd = max( trq.x, trq.y );
    float trOn = segK * step( trh, 0.33 ) * step( 10.0, min( trp, road.y + road.z - trp ) );
    float trIn = trOn * ( 1.0 - smoothstep( - gpx, gpx, trsd ) );
    float trSeam = trOn * gBand( trsd, 0.05, gpx );
    tone *= mix( 1.0, 0.74, trIn ) * ( 1.0 - 0.45 * trSeam );
    gRough -= 0.06 * trIn + 0.25 * trSeam;
    // Junction boxes: the wheels of the traffic along x (lanes across z) and along z (lanes across x).
    vec2 bp = road.xy;
    float bhx = road.z;
    float bhz = - road.w;
    vec2 bl = vec2( bhz > 6.5 ? 2.0 : 1.0, bhx > 6.5 ? 2.0 : 1.0 );
    vec2 ba = abs( bp.yx );
    vec2 boff = ba - gLane * ( min( floor( ba / gLane ), bl - 1.0 ) + 0.5 );
    vec2 btq = ( abs( boff ) - 0.85 ) / 0.34;
    vec2 bwheel = exp( - btq * btq );
    vec2 bmq = boff / 0.65;
    vec2 bmid = exp( - bmq * bmq );
    float bst = gN( vec2( bp.x * 0.031, bp.y * 1.07 ) + 0.27 );
    float bst2 = gN( vec2( bp.y * 0.031, bp.x * 1.07 ) + 0.57 );
    float bd = min( bhx - abs( bp.x ), bhz - abs( bp.y ) );
    float bseam = gBand( bd - 0.09, 0.08, gpx );
    float btone = mix( 0.84, 1.08, boxTone );
    float box = ( 1.0 + 0.1 * ( bwheel.x + bwheel.y ) - 0.17 * ( bmid.x * ( 0.55 + 0.9 * bst ) + bmid.y * ( 0.55 + 0.9 * bst2 ) ) + 0.4 * ( bst - 0.5 ) * ( 0.3 + bwheel.x + bmid.x ) + 0.4 * ( bst2 - 0.5 ) * ( 0.3 + bwheel.y + bmid.y ) ) * btone * ( 1.0 - 0.25 * bseam );
    tone *= mix( 1.0, box, boxK );
    gRough -= boxK * ( 0.04 * ( bwheel.x + bwheel.y ) + 0.25 * bseam );
  }`;
}

/**
 * High, every road segment (city and county): wheel paths a little paler and polished, the lane's middle darker, both
 * streaked along the direction of travel at two scales; the streaks' noise averages out where they are finer than a pixel.
 */
export const ROAD_HIGH_GLSL = /* glsl */ `
  {
    float segK = step( 0.5, road.w );
    float sa = abs( road.x );
    float slanes = road.w > 6.5 ? 2.0 : 1.0;
    float soff = sa - gLane * ( min( floor( sa / gLane ), slanes - 1.0 ) + 0.5 );
    float tq = ( abs( soff ) - 0.85 ) / 0.34;
    float wheel = exp( - tq * tq );
    float mq = soff / 0.65;
    float mid = exp( - mq * mq );
    float st = gN( vec2( road.y * 0.031, road.x * 1.07 ) + 0.27 ) * 0.6 + gN( vec2( road.y * 0.0093, road.x * 0.29 ) + 0.63 ) * 0.4;
    tone *= 1.0 + segK * ( 0.14 * wheel - 0.26 * mid * ( 0.55 + 0.9 * st ) + 0.5 * ( st - 0.5 ) * ( 0.35 + wheel + mid ) );
    gRough -= segK * 0.05 * wheel;
  }`;

export interface LotBay {
  /** The engine's spot: where the oil gathers. */
  x: number;
  z: number;
  /** The row (0 along the lot's min side, 1 along its max side) and the bay's index along it. */
  row: number;
  index: number;
}

/** The engine sits this far (m) in from the bay's centre, towards the aisle: the cars park nose in. */
export const LOT_ENGINE = 1.15;

/**
 * The bays of a car park, as world/layout.ts makeParkingLot lays its spots out (a row along each long side of a deep
 * enough lot, cars facing in), with the engine's spot in each: the CPU mirror of LOT_HIGH_GLSL's layout.
 */
export function lotBays(r: { minX: number; minZ: number; maxX: number; maxZ: number }): LotBay[] {
  const w = r.maxX - r.minX;
  const d = r.maxZ - r.minZ;
  const wide = w >= d;
  const lenU = wide ? w : d;
  const lenV = wide ? d : w;
  const count = Math.floor((lenU - 4) / 3.2 + 0.001);
  const out: LotBay[] = [];
  for (const row of lenV > 22 ? [0, 1] : [0]) {
    for (let i = 0; i < count; i++) {
      const u = 2 + 3.2 * (i + 0.5);
      const v = row === 0 ? 3.2 + LOT_ENGINE : lenV - 3.2 - LOT_ENGINE;
      out.push(wide ? { x: r.minX + u, z: r.minZ + v, row, index: i } : { x: r.minX + v, z: r.minZ + u, row, index: i });
    }
  }
  return out;
}

/** Share of bays whose oil is drawn (the rest stand clean). */
export const LOT_OIL_SHARE = 0.7;

/** A car park's own number (aLot): the whole metres its plan's first corner stands on in the world. */
export const lotSeed = (f: Frame, r: { minX: number; minZ: number }): [number, number] => [Math.floor(worldX(f, r.minX, r.minZ)), Math.floor(worldZ(f, r.minX, r.minZ))];

/** Whether a bay's oil is drawn and its shape's two hashes, as LOT_HIGH_GLSL reads them. */
export function lotOil(seed: readonly [number, number], row: number, index: number): { drawn: boolean; h: number; h2: number } {
  const h = groundHash(seed[0], seed[1], index + 997 * row);
  const h2 = groundHash(seed[0], seed[1], index + 997 * row + 499);
  return { drawn: h < LOT_OIL_SHARE, h, h2 };
}

/**
 * High, the city's car parks (vGround: how far in from the lot's four sides; vLot: its number): oil under each bay's engine (makeParkingLot's rows, mirrored
 * by lotBays), and the aisle's wheel paths polished.
 */
export const LOT_HIGH_GLSL = /* glsl */ `
  {
    float lw = vGround.x + vGround.y;
    float ld = vGround.z + vGround.w;
    float lotK = step( lw, 1e4 );
    bool wide = lw + 0.001 >= ld;
    float lu = wide ? vGround.x : vGround.z;
    float lv = wide ? vGround.z : vGround.x;
    float lenU = wide ? lw : ld;
    float lenV = wide ? ld : lw;
    float count = floor( ( lenU - 4.0 ) / 3.2 + 0.001 );
    float bi = floor( ( lu - 2.0 ) / 3.2 );
    float two = step( 22.0001, lenV );
    float row = two * step( lenV * 0.5, lv );
    float vEng = row > 0.5 ? lenV - 3.2 - ${n(LOT_ENGINE)} : 3.2 + ${n(LOT_ENGINE)};
    float lh = gH( vec3( vLot, bi + 997.0 * row ) );
    float lh2 = gH( vec3( vLot, bi + 997.0 * row + 499.0 ) );
    float valid = lotK * step( 0.0, bi ) * step( bi, count - 1.0 ) * step( lh, ${n(LOT_OIL_SHARE)} );
    vec2 lq = vec2( lu - ( 2.0 + 3.2 * ( bi + 0.5 ) ) - ( lh2 - 0.5 ) * 0.5, lv - vEng ) / vec2( 0.42 + 0.22 * lh, 0.55 + 0.35 * lh2 );
    float lod = length( lq ) + 0.45 * ( gN( gp * 0.9 + 0.11 ) - 0.5 );
    float lstr = valid * ( 0.45 + 0.55 * lh / ${n(LOT_OIL_SHARE)} );
    float lblot = ( 1.0 - smoothstep( 0.6, 1.0, lod ) ) * lstr;
    float lcore = ( 1.0 - smoothstep( 0.0, 0.6, lod ) ) * lstr;
    float aisle = two > 0.5 ? lenV * 0.5 : ( 5.7 + lenV ) * 0.5;
    float aq = ( abs( abs( lv - aisle ) - 0.85 ) ) / 0.38;
    float apath = lotK * exp( - aq * aq ) * step( 6.0, lv ) * step( lv, lenV - 6.0 * two );
    tone *= ( 1.0 - 0.45 * lblot ) * ( 1.0 - 0.6 * lcore ) * ( 1.0 + 0.08 * apath );
    gRough -= 0.3 * lblot + 0.04 * apath;
  }`;

/**
 * Gum and stains, shared by the pavements and plazas (High): in one in eight 0.22 m cells a flattened gum spot 1.6 to
 * 3.2 cm across, black-grey; in one in seven 1.6 m cells a blot 0.24 to 0.68 m across, its edge frayed by the noise, of
 * spilt coffee (warm) or drink (grey). Returns the albedo multiplier; `more` raises the gum's share (by the kerb).
 */
export const STREET_WEAR_GLSL = /* glsl */ `
vec3 gStreetWear( vec2 p, float px, float nz, float more ) {
  vec2 gc = floor( p / 0.22 );
  float g0 = gH( vec3( gc, 11.0 ) );
  vec2 gpos = ( gc + 0.2 + 0.6 * vec2( gH( vec3( gc, 12.0 ) ), gH( vec3( gc, 13.0 ) ) ) ) * 0.22;
  float gr = 0.008 + 0.008 * fract( g0 * 7.31 );
  float gum = step( g0, 0.12 + 0.1 * more ) * gBand( length( p - gpos ), 2.0 * gr, px ) * min( 2.0 * gr / px, 1.0 );
  vec2 sc = floor( p / 1.6 + 0.5 );
  float s0 = gH( vec3( sc, 21.0 ) );
  float s1 = gH( vec3( sc, 22.0 ) );
  // Within 0.32 m of its cell's centre and at most 0.46 m in radius with its frayed edge: never cut by the cell's side.
  vec2 spos = ( sc - 0.2 + 0.4 * vec2( s1, gH( vec3( sc, 23.0 ) ) ) ) * 1.6;
  float sd = length( p - spos ) / ( 0.12 + 0.22 * fract( s0 * 29.7 ) ) + 0.7 * ( nz - 0.5 );
  float stain = step( s0, 0.14 ) * ( 1.0 - smoothstep( 0.55, 1.0, sd ) );
  vec3 sCol = fract( s0 * 13.7 ) > 0.5 ? vec3( 0.8, 0.75, 0.68 ) : vec3( 0.76, 0.76, 0.78 );
  return mix( vec3( 1.0 ), sCol, stain ) * ( 1.0 - 0.6 * gum );
}`;

/**
 * High, inside the sidewalk's block (after the flags, kerbstones and grime): gum (more within 1.5 m of the kerb, where
 * people wait to cross), stains, a crack across about one flag in eleven, the paving darker along the wall at a block's
 * back (the last half metre of its SIDEWALK_W) and stained with soil and leaves round the tree grates (the pit map).
 */
export const KERB_HIGH_GLSL = /* glsl */ `
  {
    float wn = gN( gp * 0.7 + 0.9 );
    diffuseColor.rgb *= gStreetWear( gp, gpx, wn, 1.0 - smoothstep( 1.0, 1.6, d ) );
    float c0 = gH( vec3( flag, 31.0 + lot ) );
    float ang = gH( vec3( flag, 32.0 + lot ) ) * 3.1416;
    vec2 cdir = vec2( cos( ang ), sin( ang ) );
    vec2 cq = inFlag - ( gH( vec3( flag, 33.0 + lot ) ) - 0.5 ) * vec2( - cdir.y, cdir.x ) * 0.5;
    float fcrack = step( c0, 0.09 ) * ( 1.0 - stone ) * gBand( dot( cq, vec2( - cdir.y, cdir.x ) ) + 0.22 * ( wn - 0.5 ) + 0.05 * ( gN( gp * 2.3 + 0.2 ) - 0.5 ), 0.005, gpx );
    // Only a block's pavement has a wall behind it: a quay runs back to the water, the ring's to the promenade.
    float wall = ( pad ? 0.0 : walled ) * smoothstep( ${n(SIDEWALK_W - 0.6)} - 0.25 * nk, ${n(SIDEWALK_W - 0.02)}, d ) * step( d, ${n(SIDEWALK_W + 0.05)} );
    // Soil and leaves round a tree's grate (the pit map), broken up by the noise.
    float pit = texture2D( uGroundPits, ( gp - uGroundPitRect.xy ) * uGroundPitRect.zw ).r;
    float stainP = smoothstep( 0.3, 0.85, pit + 0.35 * ( wn - 0.5 ) );
    diffuseColor.rgb *= ( 1.0 - 0.6 * fcrack ) * ( 1.0 - 0.24 * wall ) * mix( vec3( 1.0 ), vec3( 0.66, 0.6, 0.52 ), stainP * 0.75 );
  }`;

/**
 * A paved court of the city (its plazas and forecourts; not the promenade): courses of darker pavers 6 m apart with a
 * tarred joint either side, the bays between them each laid from its own batch, dirt where the water stands, and here and
 * there the arc of a van that turned. It reads the plain paving's two noises (`slow`, `quick`) and no texture of its own.
 */
export const COURT_GLSL = /* glsl */ `
  {
    vec2 bay = floor( gp / 6.0 );
    vec2 off = abs( mod( gp + 2.625, 6.0 ) - 3.0 );
    float d = min( off.x, off.y );
    float course = 1.0 - smoothstep( 0.375 - 0.5 * gpx, 0.375 + 0.5 * gpx, d );
    float seam = clamp( 0.03 / gpx, 0.0, 1.0 ) * ( 1.0 - smoothstep( 0.012, 0.012 + gpx, abs( d - 0.375 ) ) );
    float near = 1.0 - smoothstep( 0.5, 1.5, gpx );
    vec3 lay = mix( 0.87, 1.05, gHash( bay + 5.3 ) ) * mix( vec3( 1.03, 1.0, 0.95 ), vec3( 0.97, 1.0, 1.03 ), gHash( bay + 8.9 ) );
    diffuseColor.rgb *= mix( vec3( 0.94 ), mix( lay, vec3( 0.6, 0.59, 0.58 ), course ), near ) * ( 1.0 - 0.45 * seam );
    // Where the two noises of the plain paving are low, so the dirt adds no reading.
    float dirt = 1.0 - smoothstep( 0.3, 0.52, slow * 0.6 + quick * 0.4 );
    diffuseColor.rgb *= mix( vec3( 1.0 ), vec3( 0.7, 0.665, 0.61 ), dirt * 0.75 );
    vec2 lot = floor( gp / 17.0 );
    float turn = gHash( lot + 9.1 );
    if ( turn > 0.4 ) {
      vec2 q = gp - ( lot + 0.5 ) * 17.0 - ( vec2( gHash( lot + 2.3 ), gHash( lot + 6.1 ) ) - 0.5 ) * 3.0;
      float r = length( q );
      float reach = 3.6 + 1.4 * gHash( lot + 4.7 );
      float line = min( abs( r - reach ), abs( r - reach - 1.55 ) );
      float a = 6.2832 * turn * 3.0;
      float mark = ( 1.0 - smoothstep( 0.07, 0.1 + gpx, line ) ) * smoothstep( 0.15, 0.7, dot( q / max( r, 0.01 ), vec2( cos( a ), sin( a ) ) ) ) * clamp( 0.2 / gpx, 0.0, 1.0 );
      diffuseColor.rgb *= 1.0 - 0.42 * mark * ( 0.4 + 0.8 * quick );
    }
  }`;

/**
 * High, inside the plaza's block: about one 3 x 3 block of pavers in eight has a patch of one to three by one to two
 * relaid in a paler, cooler concrete or a warmer buff, and the plaza takes gum and stains as the pavements do.
 */
export const PAVING_HIGH_GLSL = /* glsl */ `
  {
    vec2 pb = floor( pv / 3.0 );
    float b0 = gH( vec3( pb, 51.0 ) );
    float b1 = gH( vec3( pb, 52.0 ) );
    float b2 = gH( vec3( pb, 53.0 ) );
    vec2 lo = floor( vec2( b1, b2 ) * 2.0 );
    vec2 hi = min( lo + floor( vec2( b2, b1 ) * vec2( 3.0, 2.0 ) ), vec2( 2.0 ) );
    vec2 lp = pv - pb * 3.0;
    float rep = step( b0, 0.13 ) * step( lo.x, lp.x ) * step( lp.x, hi.x ) * step( lo.y, lp.y ) * step( lp.y, hi.y );
    vec3 repTone = fract( b0 * 17.3 ) > 0.5 ? vec3( 1.13, 1.13, 1.16 ) : vec3( 0.96, 0.88, 0.78 );
    diffuseColor.rgb *= mix( vec3( 1.0 ), repTone, rep * fade );
    diffuseColor.rgb *= gStreetWear( gp, gpx, gN( gp * 0.7 + 0.9 ), 0.0 );
  }`;

/** The mown stripes' sheen: \`view\` along the stripe's axis, \`flip\` more that turns over within 1 / \`soft\` of side on. */
export const STRIPE_SHEEN = { view: 0.15, flip: 0.04, soft: 6 } as const;
/** CPU mirror of a stripe's contrast for the cosine \`view\` between the line to the eye and the stripe's axis. */
export function stripeSheen(view: number): number {
  return STRIPE_SHEEN.view * view + STRIPE_SHEEN.flip * Math.max(-1, Math.min(1, view * STRIPE_SHEEN.soft));
}

/**
 * High, every lawn (city and county): clumps at two scales (15 cm and 4 cm) lighter and yellower or darker and bluer,
 * mean-preserving, and flecks of daisies and yellow flowers in patches; on the city's lawns (vLawn: how far in
 * from its own four sides, below 0 on a verge) mown stripes in the parks with the mower's pass round the edge, their sheen turning
 * with the view, worn earth at a park lawn's corners where a path meets them and trodden grass along its edges; verges are
 * rougher, with weeds and the yellow patches dogs leave.
 */
export function grassHighGlsl(city: boolean): string {
  return /* glsl */ `
  {
    float c1 = gN( gp * 0.41 + 0.13 + vec2( ${n(LAWN_WARP)}, ${n(LAWN_WARP_FINE)} ) * ( vec2( m1, m2 ) - 0.5 ) );
    float c2 = gN( gp * 1.7 + 0.71 );
    float c3 = gN( gp * 0.093 + 0.37 );
    float rough = 1.0;
${city ? /* glsl */ `
    bool verge = max( vLawn.x, vLawn.y ) < 0.0;
    rough = verge ? 1.6 : 1.0;` : ''}
    diffuseColor.rgb *= mix( vec3( 1.0 ), mix( vec3( 0.74, 0.8, 0.92 ), vec3( 1.26, 1.2, 1.08 ), c1 ) * mix( 0.86, 1.14, c2 ) * mix( 0.88, 1.12, c3 ), min( rough * 0.8, 1.0 ) );
    vec2 fc = floor( gp / 0.13 );
    float f0 = gH( vec3( fc, 91.0 ) );
    vec2 fpos = ( fc + 0.2 + 0.6 * vec2( gH( vec3( fc, 92.0 ) ), gH( vec3( fc, 93.0 ) ) ) ) * 0.13;
    float fr = 0.009 + 0.005 * fract( f0 * 11.3 );
    float flower = step( f0, 0.09 * smoothstep( 0.48, 0.68, c3 ) ) * gBand( length( gp - fpos ), 2.0 * fr, gpx ) * min( 2.0 * fr / gpx, 1.0 );
    vec3 fCol = fract( f0 * 41.7 ) > 0.3 ? vec3( 0.9, 0.9, 0.86 ) : vec3( 0.95, 0.8, 0.2 );
    diffuseColor.rgb = mix( diffuseColor.rgb, fCol, flower * 0.85 );
${city ? /* glsl */ `
    vec2 lsz = vec2( vLawn.x + vLawn.y, vLawn.z + vLawn.w );
    vec2 lp = vLawn.xz;
    float lmin = min( lsz.x, lsz.y );
    float park = verge ? 0.0 : step( 30.0, lmin );
    float edgeD = min( min( vLawn.x, vLawn.y ), min( vLawn.z, vLawn.w ) );
    // Mown stripes 1.6 m wide along the longer side, and one pass round the edge; blades laid away from the eye look
    // paler, so a stripe's tone flips with the view.
    float perim = step( edgeD, 1.6 );
    bool ax = lsz.x + 0.001 >= lsz.y;
    float t = ax ? lp.y : lp.x;
    float sw = clamp( ( 0.4 - abs( fract( t / 3.2 ) - 0.5 ) * 1.6 ) / max( gpx, 1e-3 ), - 1.0, 1.0 );
    bool edgeX = min( vLawn.x, vLawn.y ) < min( vLawn.z, vLawn.w );
    vec2 axis = perim > 0.5 ? ( edgeX ? vec2( 0.0, 1.0 ) : vec2( 1.0, 0.0 ) ) : ( ax ? vec2( 1.0, 0.0 ) : vec2( 0.0, 1.0 ) );
    // The way the lawn's own plan is turned (vLawnPaths.yz: its x axis in the world).
    axis = axis.x * vLawnPaths.yz + axis.y * vec2( - vLawnPaths.z, vLawnPaths.y );
    sw = perim > 0.5 ? 1.0 : sw;
    // In three dimensions: from a roof one looks down the blades, not along them, and the stripes all but close up.
    vec3 toEye = cameraPosition - vGroundPos;
    float view = dot( toEye.xz, axis ) / max( length( toEye ), 1e-3 );
    float stripes = park * sw * ( ${n(STRIPE_SHEEN.view)} * view + ${n(STRIPE_SHEEN.flip)} * clamp( view * ${n(STRIPE_SHEEN.soft)}, - 1.0, 1.0 ) ) * ( 1.0 - smoothstep( 0.3, 0.8, gpx ) );
    diffuseColor.rgb *= 1.0 + stripes;
    // Worn earth at a corner a path meets, trodden grass along a big lawn's edges.
    float worn = verge ? 0.0 : step( 18.0, lmin );
    float corner = length( vec2( min( lp.x, lsz.x - lp.x ), min( lp.y, lsz.y - lp.y ) ) );
    // The corner nearest, and whether a path meets it (vLawnPaths: ground.lawnPathCorners).
    vec2 hc = step( lsz * 0.5, lp );
    float path = step( 0.5, mod( floor( ( vLawnPaths.x + 0.5 ) / exp2( hc.x + 2.0 * hc.y ) ), 2.0 ) );
    float earth = path * worn * ( 1.0 - smoothstep( 0.7, 2.4 + 1.4 * c3, corner + 0.9 * ( c1 - 0.5 ) + 0.5 * ( c2 - 0.5 ) ) );
    float trod = worn * ( 1.0 - smoothstep( 0.05, 0.4 + 0.35 * c3, edgeD + 0.2 * ( c2 - 0.5 ) ) );
    diffuseColor.rgb = mix( diffuseColor.rgb * mix( 1.0, 1.12, trod ) * mix( vec3( 1.0 ), vec3( 1.1, 1.0, 0.75 ), trod ), vec3( 0.19, 0.15, 0.1 ) * mix( 0.8, 1.15, c2 ), earth * 0.9 );
    gRough += 0.1 * earth;
    // A verge's weeds (broad, bluer leaves) and the dogs' yellow patches with a lusher ring.
    float weed = ( verge ? 1.0 : 0.0 ) * smoothstep( 0.62, 0.7, c2 * 0.5 + c1 * 0.5 );
    vec2 dc = floor( gp / 2.6 );
    float d0 = gH( vec3( dc, 95.0 ) );
    vec2 dpos = ( dc + 0.25 + 0.5 * vec2( gH( vec3( dc, 96.0 ) ), gH( vec3( dc, 97.0 ) ) ) ) * 2.6;
    float dd = length( gp - dpos ) / ( 0.18 + 0.15 * fract( d0 * 9.1 ) ) + 0.5 * ( c2 - 0.5 );
    float dog = ( verge ? 1.0 : 0.0 ) * step( d0, 0.22 );
    diffuseColor.rgb *= mix( vec3( 1.0 ), vec3( 0.78, 0.92, 1.05 ), weed * 0.7 );
    diffuseColor.rgb *= mix( vec3( 1.0 ), vec3( 1.35, 1.12, 0.6 ), dog * ( 1.0 - smoothstep( 0.6, 1.0, dd ) ) );
    diffuseColor.rgb *= mix( 1.0, 0.82, dog * smoothstep( 0.8, 1.0, dd ) * ( 1.0 - smoothstep( 1.0, 1.5, dd ) ) );` : ''}
  }`;
}

/**
 * The wrack's noise: turned off the shore's axis (the tile repeats every 1 / scale m, which along the shore drew the
 * same weed every 1.67 m) and thinned in stretches by a second, 21 m one.
 */
export const WRACK = { scale: 0.6, cos: 0.851, sin: 0.525, thin: 0.047 } as const;
/** CPU mirror of the wrack line's weed at (x, z), given the noise tile's sampler. */
export function wrackWeed(noise: (u: number, v: number) => number, x: number, z: number): number {
  const s = (e0: number, e1: number, v: number) => {
    const t = Math.max(0, Math.min(1, (v - e0) / (e1 - e0)));
    return t * t * (3 - 2 * t);
  };
  const u = (WRACK.cos * x - WRACK.sin * z) * WRACK.scale + 0.47;
  const v = (WRACK.sin * x + WRACK.cos * z) * WRACK.scale + 0.47;
  return s(0.55, 0.68, noise(u, v)) * s(0.3, 0.5, noise(x * WRACK.thin + 0.19, z * WRACK.thin + 0.19));
}

/**
 * The clumps' and the paint chips' noise repeats every few metres: each is pushed about by a slow one already read, so no
 * two copies are alike.
 */
export const LAWN_WARP = 0.4;
export const LAWN_WARP_FINE = 0.12;
export const CHIP_WARP = 0.5;
/** CPU mirror of the lawn's 15 cm clumps at (x, z), given the noise tile's sampler (m1 and m2 as FS_GRASS reads them). */
export function lawnClump(noise: (u: number, v: number) => number, x: number, z: number): number {
  const m1 = noise(x * 0.061 + 0.21, z * 0.061 + 0.21);
  const m2 = noise(x * 0.19 + 0.66, z * 0.19 + 0.66);
  return noise(x * 0.41 + 0.13 + LAWN_WARP * (m1 - 0.5), z * 0.41 + 0.13 + LAWN_WARP_FINE * (m2 - 0.5));
}

/**
 * A walker's trail in the band \`zc\` of shore: whether there is one, how far (m) its strides are shifted, and how far (m)
 * out from the promenade it goes before it ends.
 */
export function beachTrail(zc: number): { drawn: boolean; shift: number; reach: number } {
  const z0 = groundHash(zc, 121, 0);
  return { drawn: z0 < 0.55, shift: z0 * 3.1, reach: BEACH_W * (0.15 + 0.4 * groundHash(zc, 123, 0)) };
}

/** The city's beach (uGroundBeach: the box round its sand): trodden and tracked within this far (m) of its inland edge. */
export const BEACH_TRODDEN = 16;
/** Footprint trails out from the promenade: one per TRAIL_CELL m of shore at most; a stride is TRAIL_STRIDE m. */
export const TRAIL_CELL = 7;
export const TRAIL_STRIDE = 0.68;

/**
 * High, sand (city and county): shells and pebbles flecked over the dry sand, and a wrack line of dark weed bits at the
 * wet band's inland edge; on the city's beach the sand near the promenade trodden into dents and footprint trails
 * leading out across the sand. Sets gPrint and gPrintN (a print's depth and slope) for the normal chunk.
 */
export const SAND_HIGH_GLSL = /* glsl */ `
  {
    vec2 pc = floor( gp / 0.14 );
    float p0 = gH( vec3( pc, 101.0 ) );
    vec2 ppos = ( pc + 0.2 + 0.6 * vec2( gH( vec3( pc, 102.0 ) ), gH( vec3( pc, 103.0 ) ) ) ) * 0.14;
    float pr = 0.005 + 0.008 * fract( p0 * 7.7 );
    float peb = step( p0, 0.07 ) * ( 1.0 - gWetSand ) * gBand( length( gp - ppos ), 2.0 * pr, gpx ) * min( 2.0 * pr / gpx, 1.0 );
    vec3 pCol = fract( p0 * 29.3 ) > 0.4 ? vec3( 1.25, 1.2, 1.1 ) : vec3( 0.55, 0.5, 0.46 );
    diffuseColor.rgb *= mix( vec3( 1.0 ), pCol, peb );
    float wn = gN( mat2( ${n(WRACK.cos)}, ${n(WRACK.sin)}, ${n(-WRACK.sin)}, ${n(WRACK.cos)} ) * gp * ${n(WRACK.scale)} + 0.47 );
    float tide = 1.0 - smoothstep( 0.0, 0.45, abs( inland - edge - 1.2 + 1.4 * ( edgeN - 0.5 ) ) );
    float wrack = tide * smoothstep( 0.55, 0.68, wn ) * smoothstep( 0.3, 0.5, gN( gp * ${n(WRACK.thin)} + 0.19 ) );
    diffuseColor.rgb *= mix( vec3( 1.0 ), vec3( 0.42, 0.38, 0.3 ), wrack * 0.85 );
    float onBeach = step( uGroundBeach.x, gp.x ) * step( gp.x, uGroundBeach.z ) * step( uGroundBeach.y, gp.y ) * step( gp.y, uGroundBeach.w );
    // How far down from the promenade, by how far the sand has fallen: the sea is to the east.
    float down = ( ${n(CURB_H)} - vGroundPos.y ) * ${n(BEACH_W / SAND_DROP)};
    float top = onBeach * ( 1.0 - smoothstep( ${n(BEACH_TRODDEN - 6)}, ${n(BEACH_TRODDEN + 6)}, down ) );
    // Dents of trodden sand: a print in nearly half the 0.35 m cells, at a hashed spot, heading and size, where it is trodden.
    vec2 tc = floor( gp / 0.35 );
    float t0 = gH( vec3( tc, 111.0 ) );
    vec2 tpos = ( tc + 0.25 + 0.5 * vec2( gH( vec3( tc, 112.0 ) ), gH( vec3( tc, 113.0 ) ) ) ) * 0.35;
    float tang = t0 * 6.2832;
    vec2 tdir = vec2( cos( tang ), sin( tang ) );
    vec2 to = gp - tpos;
    float tsz = 0.8 + 0.4 * fract( t0 * 7.3 );
    float dR = step( t0, 0.45 * top ) > 0.5 ? length( vec2( dot( to, tdir ) / 0.13, dot( to, vec2( - tdir.y, tdir.x ) ) / 0.055 ) ) / tsz : 1e3;
    // Trails: in some TRAIL_CELL m bands of shore a walker's prints, left and right, lead out from the promenade, each its own stride and length.
    float zc = floor( gp.y / ${n(TRAIL_CELL)} );
    float z0 = gH( vec3( zc, 121.0, 0.0 ) );
    float tz = ( zc + 0.5 + ( z0 - 0.5 ) * 0.5 ) * ${n(TRAIL_CELL)} + 2.2 * ( gN( vec2( gp.x * 0.021, zc * 0.37 + 0.2 ) ) - 0.5 );
    float walkX = gp.x + z0 * 3.1;
    float fi = floor( walkX / ${n(TRAIL_STRIDE)} );
    float fside = mod( fi, 2.0 ) * 2.0 - 1.0;
    vec2 fo = vec2( walkX - ( fi + 0.5 ) * ${n(TRAIL_STRIDE)}, gp.y - tz - fside * 0.12 );
    float trail = onBeach * step( z0, 0.55 ) * step( down, ${n(BEACH_W)} * ( 0.15 + 0.4 * gH( vec3( zc, 123.0, 0.0 ) ) ) );
    float dT = trail > 0.5 ? length( fo / vec2( 0.13, 0.05 ) ) : 1e3;
    float fd = min( dR, dT );
    vec2 fw = dT < dR ? fo : to;
    float printK = ( 1.0 - smoothstep( 0.7, 1.0, fd ) ) * ( 1.0 - smoothstep( 0.04, 0.1, gpx ) );
    gPrint = printK;
    gPrintN = fw / max( length( fw ), 1e-4 ) * smoothstep( 0.2, 1.0, fd );
    // Inside a print the sand is turned over, darker; its rim is thrown up, paler.
    float rim = ( smoothstep( 0.75, 0.95, fd ) - smoothstep( 1.0, 1.3, fd ) ) * ( 1.0 - smoothstep( 0.04, 0.1, gpx ) ) * step( fd, 2.0 );
    diffuseColor.rgb *= ( 1.0 - 0.17 * printK * ( 1.0 - smoothstep( 0.6, 0.9, fd ) ) - 0.05 * top ) * ( 1.0 + 0.08 * rim );
    gTrample = top;
  }`;

/** High, sand's normal: a print's walls tilt the normal (a dent's slope), and trodden sand loses most of its ripples. */
export const SAND_NORMAL_HIGH_GLSL = /* glsl */ `
{
  vec3 pn = vec3( - gPrintN.x * 0.8 * gPrint, 0.0, - gPrintN.y * 0.8 * gPrint );
  normal = normalize( normal + mat3( viewMatrix ) * pn );
}`;

/**
 * High, dirt and gravel (city and county): pebbles at two sizes, 1 to 2 cm in 5 cm cells and 2.5 to 5 cm in 15 cm cells,
 * each its own grey-brown and shaded on one side as a stone lit from above, faded where smaller than a pixel; damp,
 * darker patches.
 */
export const PLAIN_HIGH_GLSL = /* glsl */ `
  {
    float pm = 1.0;
    for ( int s = 0; s < 2; s++ ) {
      float cell = s == 0 ? 0.05 : 0.15;
      vec2 pc = floor( gp / cell );
      float p0 = gH( vec3( pc, 131.0 + float( s ) ) );
      vec2 ppos = ( pc + 0.25 + 0.5 * vec2( gH( vec3( pc, 133.0 + float( s ) ) ), gH( vec3( pc, 135.0 + float( s ) ) ) ) ) * cell;
      float pr = cell * ( 0.2 + 0.13 * fract( p0 * 5.3 ) );
      vec2 pq = gp - ppos;
      float pd = length( pq );
      float stoneK = step( p0, s == 0 ? 0.6 : 0.35 ) * gBand( pd, 2.0 * pr, gpx ) * min( 2.0 * pr / gpx, 1.0 );
      float shade = 1.0 - 0.35 * clamp( dot( pq / max( pr, 1e-4 ), vec2( 0.6, 0.6 ) ), - 1.0, 1.0 );
      pm *= mix( 1.0, mix( 0.62, 1.38, fract( p0 * 13.1 ) ) * shade, stoneK );
    }
    float damp = smoothstep( 0.55, 0.7, gN( gp * 0.13 + 0.77 ) );
    diffuseColor.rgb *= pm * ( 1.0 - 0.16 * damp );
    gRough -= 0.06 * damp;
  }`;

/** How far into the noise paint is chipped: its base, more at a stripe's edges, more under the wheels on a bar. */
export const PAINT_WEAR = { base: 0.25, edge: 0.12, wheel: 0.14 } as const;

/** Paint kinds in a marking's attribute (vGround.w). */
export const PAINT_LANE = 0;
export const PAINT_ZEBRA = 1;
export const PAINT_STOP = 2;
export const PAINT_BAY = 3;

/**
 * High, the city's road paint (vGround: across from the road's centre, its half width, the stripe's own -1..1 across,
 * kind): chipped where the noise falls under a wear threshold, more at the stripe's edges and much more where the wheels
 * run over a zebra bar or a stop line, which also grey over; the chips fade to their mean coverage once smaller than a
 * pixel (chipMean, a fit of the noise's distribution).
 */
export const PAINT_HIGH_GLSL = /* glsl */ `
{
  float pa = abs( vGround.x );
  float phw = vGround.y;
  float planes = phw > 6.5 ? 2.0 : 1.0;
  float gLane = uLaneW;
  float poff = pa - gLane * ( min( floor( pa / gLane ), planes - 1.0 ) + 0.5 );
  float ptq = ( abs( poff ) - 0.85 ) / 0.4;
  float wheel = exp( - ptq * ptq ) * step( 0.5, phw );
  float kind = vGround.w;
  float crossed = kind > 0.5 && kind < 2.5 ? 1.0 : 0.25;
  float slow = gN( gp * 0.061 + 0.4 );
  float wear = ${n(PAINT_WEAR.base)} + ${n(PAINT_WEAR.edge)} * smoothstep( 0.6, 1.0, abs( vGround.z ) ) + ${n(PAINT_WEAR.wheel)} * wheel * crossed + 0.14 * ( slow - 0.5 );
  float pn = gN( gp * 0.9 + 0.31 + ${n(CHIP_WARP)} * ( slow - 0.5 ) ) * 0.7 + gN( gp * 2.6 + 0.67 ) * 0.3;
  float chip = 1.0 - smoothstep( wear - 0.03, wear + 0.03, pn );
  // The noise mix's spread is about 0.12 about 0.5: a smoothstep over 2.2 of them either side stands for its distribution.
  float chipMean = smoothstep( 0.24, 0.76, wear );
  chip = mix( chipMean, chip, 1.0 - smoothstep( 0.03, 0.08, gpx ) );
  diffuseColor.rgb *= mix( 0.84, 1.0, gN( gp * 0.37 + 0.2 ) ) * ( 1.0 - 0.15 * wheel * crossed );
  diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.045, 0.046, 0.05 ), chip * 0.92 );
}`;
