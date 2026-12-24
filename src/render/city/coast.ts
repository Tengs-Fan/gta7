// Coast: the sloped beach, quay walls, the headland's cliffs and piers.

import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { Rng } from '../../core/rng';
import { BEACH_W, CURB_H, DECK_SLAB, SEABED_Y, WATER_Y } from '../../world/constants';
import { PARAPET_H, rectContains, sandHeight, type Rect } from '../../world/layout';
import { foreshoreReach, shores, type Shore } from '../../world/shore';
import { bluffRise, lookoutRail, type Rise } from '../../world/terrain';
import type { StaticWorld } from '../../world/staticWorld';
import { spatialKey } from '../spatial';
import { GeoBuilder, type RGB } from '../geo';
import { pilingCentres, PILING_RADIUS } from '../sea';
import { face, type V } from '../setPieceModels';
import type { CityView } from './index';
import { withRockScan } from './rockScan';
import { setGroundAttribute } from './surfaces';

export function buildCoast(view: CityView): void {
  const b = view.world.layout.bounds;
  const sand = new GeoBuilder(false);
  const walls = new GeoBuilder(false);
  const end = sandHeight(b, b.beachEndX);
  // Sloped beach in strips so the slope reads well under shadows.
  const steps = 10;
  for (let i = 0; i < steps; i++) {
    const x0 = b.beachStartX + (BEACH_W * i) / steps;
    const x1 = b.beachStartX + (BEACH_W * (i + 1)) / steps;
    const y0 = sandHeight(b, x0);
    const y1 = sandHeight(b, x1);
    const s = 1 / view.ground.tile('sand');
    sand.quad(x0, y0, b.landMaxZ, x1, y1, b.landMaxZ, x1, y1, b.landMinZ, x0, y0, b.landMinZ, [x0 * s, -b.landMaxZ * s, x1 * s, -b.landMaxZ * s, x1 * s, -b.landMinZ * s, x0 * s, -b.landMinZ * s]);
  }
  // Drop-off into deep water.
  sand.quad(b.beachEndX, end, b.landMaxZ, b.beachEndX + 25, SEABED_Y, b.landMaxZ, b.beachEndX + 25, SEABED_Y, b.landMinZ, b.beachEndX, end, b.landMinZ, [0, 0, 1, 0, 1, 1, 0, 1]);
  // Quay walls wherever the land meets the sea, and the beach's north/south edges.
  const bottom = SEABED_Y;
  const shore = shores(view.world);
  const bluff = bluffRise(view.world.layout.rises);
  quayWalls(shore, walls, bluff);
  revetments(view, shore);
  cliffs(view, shore, bluff);
  for (let i = 0; i < steps; i++) {
    const x0 = b.beachStartX + (BEACH_W * i) / steps;
    const x1 = b.beachStartX + (BEACH_W * (i + 1)) / steps;
    walls.quad(x1, bottom, b.landMinZ, x0, bottom, b.landMinZ, x0, sandHeight(b, x0), b.landMinZ, x1, sandHeight(b, x1), b.landMinZ, [0, 0, 1, 0, 1, 1, 0, 1]);
    walls.quad(x0, bottom, b.landMaxZ, x1, bottom, b.landMaxZ, x1, sandHeight(b, x1), b.landMaxZ, x0, sandHeight(b, x0), b.landMaxZ, [0, 0, 1, 0, 1, 1, 0, 1]);
  }
  // Wet sand along the waterline, ripples and the surf's lace (the detail patch); the sand stays dry under rain.
  const sandMat = view.ground.patch(view.ground.material('sand'), 'sand');
  view.add(setGroundAttribute(sand.build(), []), sandMat, { name: 'beach' });
  view.add(walls.build(), waterline(view.surface('concrete', 1, 3)), { name: 'quay' });

  // The bridges over the canal and the bays: concrete slabs (the road's asphalt is drawn on the carriageway), each
  // footway's parapet a balustrade on its collider (bridgeParapet), the lookout's rail the same. One mesh to each bridge
  // name in each 512 m cell, drawn only where it is in view. Split by x alone, the canal's and Pelican Harbor's against
  // the rest, the two meshes spanned the whole city (the "north" one held Coral Bay on the south shore and the lookout,
  // the "west" one the county's Southgate Bridge) and nearly every view drew both, 21,000 triangles.
  const groups = new Map<string, GeoBuilder>();
  const decks = view.world.layout.decks.filter((d) => d.bridge);
  const group = (r: Rect) => {
    // A parapet goes with the deck it lies along; the lookout's rail, on no deck, with its own cell.
    const deck = decks.find((d) => r.minX < d.rect.maxX + 0.5 && r.maxX > d.rect.minX - 0.5 && r.minZ < d.rect.maxZ + 0.5 && r.maxZ > d.rect.minZ - 0.5);
    const at = deck?.rect ?? r;
    const key = `${deck?.name ?? 'lookout'}@${Math.floor((at.minX + at.maxX) / 2 / BRIDGE_CELL)},${Math.floor((at.minZ + at.maxZ) / 2 / BRIDGE_CELL)}`;
    let g = groups.get(key);
    if (!g) groups.set(key, (g = new GeoBuilder(true)));
    return g;
  };
  const concrete = { uv: { kind: 'world', scale: 3 }, bottom: true, color: [1, 1, 1] } as const;
  for (const d of decks) {
    // The carriageway's top stays just under the asphalt; a footway's top is its paving.
    group(d.rect).box(d.rect.minX, d.y - 0.7, d.rect.minZ, d.rect.maxX, d.y > 0 ? d.y : d.y - 0.02, d.rect.maxZ, concrete);
  }
  for (const r of view.world.layout.parapets) bridgeParapet(group(r), r, CURB_H);
  const rail = lookoutRail(view.world.layout);
  bridgeParapet(group(rail), rail, rail.y);
  const bridgeMat = view.surface('concrete', 1, 3);
  bridgeMat.vertexColors = true;
  const wetBridges = view.wet.patch(bridgeMat);
  for (const g of groups.values()) view.add(g.build(), wetBridges, { shadow: true, name: 'bridges', split: false });
  // High tier: piers with cutwaters under each bridge and arches on its fascias (bridgePiers).
  const piers = new Map<string, GeoBuilder>();
  for (const bridge of bridgeChains(decks)) {
    // The county's Southgate Bridge carries its deck on a steel arch, with no pier under its span.
    if (STEEL_ARCH.includes(bridge.name)) continue;
    const at = bridge.rect;
    const key = `${bridge.name}@${Math.floor((at.minX + at.maxX) / 2 / BRIDGE_CELL)},${Math.floor((at.minZ + at.maxZ) / 2 / BRIDGE_CELL)}`;
    let g = piers.get(key);
    if (!g) piers.set(key, (g = new GeoBuilder(true)));
    bridgePiers(g, at, bridge.y, (x, z) => view.world.baseGround(x, z), !NAVIGABLE.includes(bridge.name));
  }
  const pierMat = view.surface('concrete', 1, 3);
  pierMat.vertexColors = true;
  pierMat.visible = false;
  view.highDetail.push(pierMat);
  const wetPiers = view.wet.patch(pierMat);
  for (const g of piers.values()) view.add(g.build(), wetPiers, { shadow: true, name: 'bridge-piers', split: false });

  // Piers.
  const deck = new GeoBuilder(false);
  const pillars: THREE.Vector3[] = [];
  for (const d of view.world.layout.decks) {
    if (d.bridge || d.dirt) continue;
    deck.box(d.rect.minX, d.y - DECK_SLAB, d.rect.minZ, d.rect.maxX, d.y, d.rect.maxZ, { uv: { kind: 'world', scale: 4 }, bottom: true });
    for (const p of pilingCentres(d.rect, (x, z) => view.world.baseGround(x, z))) pillars.push(new THREE.Vector3(p.x, d.y, p.z));
  }
  view.add(deck.build(), view.wet.patch(view.surface('wood', 1, 2)), { shadow: true, name: 'piers' });
  if (pillars.length > 0) {
    const pg = new THREE.CylinderGeometry(PILING_RADIUS, PILING_RADIUS, 1, 6);
    pg.translate(0, -0.5, 0);
    const pm = new THREE.InstancedMesh(pg, new THREE.MeshStandardMaterial({ color: 0x4a3a2a, roughness: 0.9 }), pillars.length);
    const m = new THREE.Matrix4();
    pillars.forEach((p, i) => {
      const h = p.y - SEABED_Y;
      m.makeScale(1, h, 1);
      m.setPosition(p.x, p.y - DECK_SLAB, p.z);
      pm.setMatrixAt(i, m);
    });
    pm.instanceMatrix.needsUpdate = true;
    pm.computeBoundingSphere();
    view.group.add(pm);
  }
}

/** The size (m) of the cells a bridge's mesh is split into. */
const BRIDGE_CELL = 512;

/** A bridge: the decks of one name that touch each other, as one rect, and the highest of their tops. */
export function bridgeChains(decks: ReadonlyArray<{ name: string; rect: Rect; y: number }>): Array<{ name: string; rect: Rect; y: number }> {
  const chains: Array<{ name: string; rect: Rect; y: number }> = [];
  for (const d of decks) {
    const touching = chains.filter((c) => c.name === d.name && d.rect.minX <= c.rect.maxX + 0.5 && d.rect.maxX >= c.rect.minX - 0.5 && d.rect.minZ <= c.rect.maxZ + 0.5 && d.rect.maxZ >= c.rect.minZ - 0.5);
    const merged = { name: d.name, rect: { ...d.rect }, y: d.y };
    for (const c of touching) {
      merged.rect = { minX: Math.min(merged.rect.minX, c.rect.minX), minZ: Math.min(merged.rect.minZ, c.rect.minZ), maxX: Math.max(merged.rect.maxX, c.rect.maxX), maxZ: Math.max(merged.rect.maxZ, c.rect.maxZ) };
      merged.y = Math.max(merged.y, c.y);
      chains.splice(chains.indexOf(c), 1);
    }
    chains.push(merged);
  }
  return chains;
}

/** The bridge that stands on a steel arch, and the bridges over a channel boats sail (the canal): a pier there would be a hazard with no collider. */
export const STEEL_ARCH: readonly string[] = ['Southgate Bridge'];
export const NAVIGABLE: readonly string[] = ['Cortez Canal'];
/**
 * A bridge's piers stand about this far apart (m), a cutwater's half-width at the fascia and its reach out (m: the piers
 * have no colliders, so a boat's bow, which stops at the deck's edge, sinks no further than this into one), and its tip's half-width.
 */
export const PIERS = { span: 18, half: 1.1, reach: 0.3, tip: 0.12 } as const;
const PIER_TINT: RGB = [0.86, 0.86, 0.84];
const RING_TINT: RGB = [1, 1, 1];
const OPENING_TINT: RGB = [0.3, 0.31, 0.33];

/**
 * A bridge's piers and arches, drawn only (boats cannot pass under a bridge, so nothing about its colliders changes):
 * a pier under the deck at every PIERS.span m along its length, a wall as wide as the deck from the seabed to the slab,
 * with a cutwater at each fascia (a prism of four sides pointed out over the water, PIERS.reach, rising from the seabed to a
 * sloped cap against the parapet's plinth), and between the piers on both fascias a shallow arch: a light ring 5 cm
 * proud of the face over a darker opening, rising from the slab's underside (0.7 m under `y`) at a pier to 0.55 m over the
 * middle of the span. `rect` is the bridge's decks as one rect and `y` the top of its highest; where the ground is not
 * under the sea at a pier's place (`ground`), or `piers` is false (a channel boats sail: arches only), the pier is left out. About 300 triangles a pier.
 */
export function bridgePiers(g: GeoBuilder, rect: Rect, y: number, ground: (x: number, z: number) => number, piers = true): void {
  const alongX = rect.maxX - rect.minX >= rect.maxZ - rect.minZ;
  const [s0, s1] = alongX ? [rect.minX, rect.maxX] : [rect.minZ, rect.maxZ];
  const [c0, c1] = alongX ? [rect.minZ, rect.maxZ] : [rect.minX, rect.maxX];
  const pt = (s: number, h: number, c: number): V => (alongX ? [s, h, c] : [c, h, s]);
  /** A concrete quad: its uvs the world's, at the concrete's 3 m scale, in the plane it faces. */
  const quad = (a: V, b: V, c: V, d: V, toward: V, color: RGB) => {
    const flat = Math.abs(toward[1]) > Math.abs(toward[0]) && Math.abs(toward[1]) > Math.abs(toward[2]);
    const uv = [a, b, c, d].flatMap((p) => (flat ? [p[0] / 3, p[2] / 3] : Math.abs(toward[0]) > Math.abs(toward[2]) ? [p[2] / 3, p[1] / 3] : [p[0] / 3, p[1] / 3]));
    face(g, a, b, c, d, toward, color, uv);
  };
  const n = Math.max(2, Math.round((s1 - s0) / PIERS.span));
  const stations: number[] = [s0];
  for (let i = 1; i < n; i++) {
    const s = s0 + ((s1 - s0) * i) / n;
    if (piers && ground(...(alongX ? [s, (c0 + c1) / 2] : [(c0 + c1) / 2, s]) as [number, number]) < WATER_Y - 0.5) stations.push(s);
  }
  stations.push(s1);
  const under = y - 0.7;
  const top = y + 0.4;
  for (let i = 1; i + 1 < stations.length; i++) {
    const s = stations[i]!;
    // The pier under the deck, from the seabed to the slab's underside.
    const [a, e] = [s - PIERS.half, s + PIERS.half];
    for (const [p, r, toward] of [[a, a, -1], [e, e, 1]] as const) quad(pt(p, SEABED_Y, c0), pt(r, SEABED_Y, c1), pt(r, under, c1), pt(p, under, c0), alongX ? [toward, 0, 0] : [0, 0, toward], PIER_TINT);
    for (const [c, toward] of [[c0, -1], [c1, 1]] as const) quad(pt(a, SEABED_Y, c), pt(e, SEABED_Y, c), pt(e, under, c), pt(a, under, c), alongX ? [0, 0, toward] : [toward, 0, 0], PIER_TINT);
    // The cutwaters.
    for (const [c, toward] of [[c0, -1], [c1, 1]] as const) {
      const tip = c + toward * PIERS.reach;
      const lift = top - 0.45;
      const [ta, te] = [s - PIERS.tip, s + PIERS.tip];
      const out = (ds: number): V => (alongX ? [ds, 0, toward] : [toward, 0, ds]);
      quad(pt(a, SEABED_Y, c), pt(ta, SEABED_Y, tip), pt(ta, lift, tip), pt(a, top, c), out(-1), PIER_TINT);
      quad(pt(te, SEABED_Y, tip), pt(e, SEABED_Y, c), pt(e, top, c), pt(te, lift, tip), out(1), PIER_TINT);
      quad(pt(ta, SEABED_Y, tip), pt(te, SEABED_Y, tip), pt(te, lift, tip), pt(ta, lift, tip), alongX ? [0, 0, toward] : [toward, 0, 0], PIER_TINT);
      quad(pt(a, top, c), pt(e, top, c), pt(te, lift, tip), pt(ta, lift, tip), alongX ? [0, 1, toward * 0.6] : [toward * 0.6, 1, 0], PIER_TINT);
    }
  }
  // The arches, on both fascias between the piers (and the abutments at the ends).
  const arcs = 12;
  for (let i = 0; i + 1 < stations.length; i++) {
    const a = stations[i]! + (i > 0 ? PIERS.half : 0);
    const e = stations[i + 1]! - (i + 2 < stations.length ? PIERS.half : 0);
    if (e - a < 3) continue;
    const rise = Math.min(0.55, (e - a) * 0.04);
    const spring = under + 0.06;
    const arc = (t: number) => spring + rise * (1 - (2 * t - 1) ** 2);
    for (const [c, toward] of [[c0, -1], [c1, 1]] as const) {
      const nrm: V = alongX ? [0, 0, toward] : [toward, 0, 0];
      for (let j = 0; j < arcs; j++) {
        const [ta, tb] = [j / arcs, (j + 1) / arcs];
        const [sa, sb] = [a + (e - a) * ta, a + (e - a) * tb];
        quad(pt(sa, under + 0.02, c + toward * 0.02), pt(sb, under + 0.02, c + toward * 0.02), pt(sb, arc(tb), c + toward * 0.02), pt(sa, arc(ta), c + toward * 0.02), nrm, OPENING_TINT);
        quad(pt(sa, arc(ta), c + toward * 0.05), pt(sb, arc(tb), c + toward * 0.05), pt(sb, arc(tb) + 0.26, c + toward * 0.05), pt(sa, arc(ta) + 0.26, c + toward * 0.05), nrm, RING_TINT);
        quad(pt(sa, arc(ta), c + toward * 0.05), pt(sb, arc(tb), c + toward * 0.05), pt(sb, arc(tb), c + toward * 0.02), pt(sa, arc(ta), c + toward * 0.02), [0, -1, 0], RING_TINT);
      }
    }
  }
}

/** A balustrade's piers stand at most this far apart (m), and its parts' heights over its foot. */
export const BALUSTRADE = { pierGap: 5, plinth: 0.6, coping: 0.7, pier: 1.2, rail: [0.84, 0.99] } as const;
const RAIL_PAINT: RGB = [0.16, 0.26, 0.3];
const COPING: RGB = [0.9, 0.9, 0.88];

/**
 * A parapet on its collider `r` (PARAPET_H tall from `y`, its length along its long side): a concrete plinth under a
 * coping 5 cm proud of it, square piers with caps at both ends and at most BALUSTRADE.pierGap apart, and between them two
 * painted steel rails up to the collider's height, so the water shows through over the plinth. About 10 triangles a
 * metre, all within 5 cm of the collider and no higher than it.
 */
export function bridgeParapet(g: GeoBuilder, r: Rect, y: number): void {
  const uv = { kind: 'world', scale: 3 } as const;
  const alongX = r.maxX - r.minX >= r.maxZ - r.minZ;
  const len = alongX ? r.maxX - r.minX : r.maxZ - r.minZ;
  const a0 = alongX ? r.minX : r.minZ;
  const c0 = alongX ? r.minZ : r.minX;
  const c1 = alongX ? r.maxZ : r.maxX;
  const cm = (c0 + c1) / 2;
  /** A box from (a, c) to (b, d) along and across the parapet, y0 to y1. */
  const box = (a: number, c: number, b: number, d: number, y0: number, y1: number, color: RGB, opts: { top?: boolean; bottom?: boolean } = {}) =>
    alongX ? g.box(a, y0, c, b, y1, d, { uv, color, ...opts }) : g.box(c, y0, a, d, y1, b, { uv, color, ...opts });
  box(a0, c0, a0 + len, c1, y, y + BALUSTRADE.plinth, [1, 1, 1], { top: false });
  box(a0 - 0.02, c0 - 0.05, a0 + len + 0.02, c1 + 0.05, y + BALUSTRADE.plinth, y + BALUSTRADE.coping, COPING, { bottom: true });
  const bays = Math.max(1, Math.ceil(len / BALUSTRADE.pierGap - 1e-6));
  const top = y + PARAPET_H;
  for (let i = 0; i <= bays; i++) {
    const at = a0 + (len * i) / bays;
    const p0 = Math.max(a0, at - 0.25);
    const p1 = Math.min(a0 + len, at + 0.25);
    box(p0, c0, p1, c1, y + BALUSTRADE.coping, top - 0.06, [1, 1, 1], { top: false });
    box(p0 - 0.03, c0 - 0.03, p1 + 0.03, c1 + 0.03, top - 0.06, top, COPING, { bottom: true });
    if (i === bays) continue;
    const next = a0 + (len * (i + 1)) / bays;
    for (const h of BALUSTRADE.rail) box(p1, cm - 0.04, Math.max(a0, next - 0.25), cm + 0.04, y + h - 0.04, y + h + 0.04, RAIL_PAINT, { bottom: true, top: h === BALUSTRADE.rail[1] });
  }
}

/** A stretch of Azura Point's shore, round the bluff: a cliff. Smuggler's Key, a headland at the curb's height, has quay walls. */
function onBluff(bluff: Rise, s: Shore): boolean {
  return s.headland && bluff.within.some((r) => rectContains(r, (s.x0 + s.x1) / 2, (s.z0 + s.z1) / 2, 1));
}

/** What the water leaves on a wall that stands in it: black weed up to the waterline, a green-brown stain over it, a pale line of salt. */
function waterline(mat: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial {
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vStain;').replace('#include <project_vertex>', '#include <project_vertex>\nvStain = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vStain;').replace('#include <map_fragment>', `#include <map_fragment>
  {
    float along = vStain.x + vStain.z;
    // How high over the water, by a tide mark that wanders and runs down the wall in streaks.
    float up = vStain.y - ${WATER_Y.toFixed(1)} - 0.07 * sin( along * 0.9 ) - 0.05 * sin( along * 2.7 + 1.3 ) - 0.04 * sin( along * 9.1 );
    diffuseColor.rgb *= mix( vec3( 0.16, 0.19, 0.12 ), vec3( 1.0 ), smoothstep( 0.05, 0.42, up ) );
    diffuseColor.rgb *= 1.0 - 0.35 * ( 1.0 - smoothstep( 0.35, 0.95, up ) ) * ( 0.6 + 0.4 * sin( along * 5.3 ) * sin( along * 1.7 ) );
  }`);
  };
  mat.customProgramCacheKey = () => 'gta7-waterline';
  return mat;
}

/** The quay walls along every stretch of shore but Azura Point's (its cliffs), each facing out over the water. */
function quayWalls(shore: Shore[], walls: GeoBuilder, bluff: Rise): void {
  const uv = { kind: 'world', scale: 3 } as const;
  for (const s of shore) {
    if (onBluff(bluff, s)) continue;
    // GeoBuilder.wall faces (-dz, dx) of the direction it runs in.
    const forward = -(s.z1 - s.z0) * s.nx + (s.x1 - s.x0) * s.nz > 0;
    if (forward) walls.wall(s.x0, s.z0, s.x1, s.z1, SEABED_Y, CURB_H, uv);
    else walls.wall(s.x1, s.z1, s.x0, s.z0, SEABED_Y, CURB_H, uv);
  }
}

/**
 * The rocky foreshore's boulders: per metre of shore, from `out` m off the wall across the band foreshoreReach gives,
 * their size (m), and the icosahedron detail of their shape. Bigger and higher round a headland.
 */
const RIPRAP = { perMetre: 1, out: 0.3, size: [0.9, 2.4], rise: 0, climb: 0, detail: 0 } as const;
/** Round a headland the heap also climbs `climb` m against the cliff for every metre the cliff stands over the curb. */
const HEADLAND_RIPRAP = { perMetre: 1.4, out: 0.2, size: [1.4, 3.6], rise: 0.5, climb: 0.15, detail: 1 } as const;

/** A lumpy boulder: an icosahedron pushed in and out by a few seeded bumps, flat-shaded (Coyote Pass's walls take them too). */
export function boulder(seed: number, detail: number): THREE.BufferGeometry {
  const rng = new Rng(seed);
  const bumps = Array.from({ length: 5 }, () => new THREE.Vector3(rng.range(-1, 1), rng.range(-1, 1), rng.range(-1, 1)).normalize().multiplyScalar(rng.range(0.15, 0.35)));
  const g = new THREE.IcosahedronGeometry(1, detail);
  const pos = g.attributes.position as THREE.BufferAttribute;
  const p = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i);
    let r = 1;
    for (const b of bumps) r += b.length() * Math.max(0, p.dot(b) / b.length()) ** 3 - 0.08;
    // Finer knocks where the mesh has the points to carry them.
    if (detail > 1) r += 0.05 * Math.sin(p.x * 7.1 + seed) * Math.sin(p.y * 8.3 + seed * 1.7) + 0.045 * Math.abs(Math.sin(p.z * 5.7 + p.y * 4.1 + seed));
    p.multiplyScalar(r);
    // Flatter than tall, as boulders settle.
    p.y *= 0.62;
    pos.setXYZ(i, p.x, p.y, p.z);
  }
  if (detail > 1) {
    // Rounded: its faces share their corners' normals.
    g.deleteAttribute('uv');
    g.deleteAttribute('normal');
    const smooth = mergeVertices(g, 1e-4);
    smooth.computeVertexNormals();
    g.dispose();
    return smooth;
  }
  g.computeVertexNormals();
  return g;
}

/**
 * Riprap: a rocky foreshore at the foot of the open coast's quay walls and round the headlands, so the shore reads as
 * a ragged line of rock and water rather than a ruled one. The harbour basin and the canal keep their plain stone
 * walls. Drawn only: the rocks stand in the water off the walls, where nothing walks.
 */
function revetments(view: CityView, shore: Shore[]): void {
  const rng = new Rng(0x7e55e1);
  const specs = [RIPRAP, HEADLAND_RIPRAP];
  const variants = specs.map((spec, k) => [boulder(11 + k, spec.detail), boulder(23 + k, spec.detail), boulder(37 + k, spec.detail)]);
  const placed: THREE.Matrix4[][][] = specs.map(() => [[], [], []]);
  const tints: THREE.Color[][][] = specs.map(() => [[], [], []]);
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  for (const s of shore) {
    if (s.built) continue;
    const len = Math.hypot(s.x1 - s.x0, s.z1 - s.z0);
    const k = s.headland ? 1 : 0;
    const spec = specs[k]!;
    const reachAt = foreshoreReach(s);
    const count = Math.max(1, Math.round(len * spec.perMetre));
    for (let n = 0; n < count; n++) {
      const t = (n + rng.next()) / count;
      // Heaped: most boulders hug the wall, fewer reach the band's far edge.
      const f = rng.next() ** 1.5;
      const out = spec.out + reachAt(t * len) * f;
      const x = s.x0 + (s.x1 - s.x0) * t + s.nx * out;
      const z = s.z0 + (s.z1 - s.z0) * t + s.nz * out;
      const size = rng.range(spec.size[0], spec.size[1]) * (1 - 0.4 * f);
      const tall = Math.max(0, cliffTop(view.world, s, s.x0 + (s.x1 - s.x0) * t, s.z0 + (s.z1 - s.z0) * t) - CURB_H);
      const y = WATER_Y + rng.range(-0.35, 0.45) * size + (spec.rise + spec.climb * tall) * (1 - f);
      e.set(rng.range(-0.3, 0.3), rng.range(0, Math.PI * 2), rng.range(-0.3, 0.3));
      q.setFromEuler(e);
      const v = rng.int(0, 2);
      placed[k]![v]!.push(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(size * rng.range(0.9, 1.4), size, size * rng.range(0.9, 1.3))));
      tints[k]![v]!.push(new THREE.Color(0x7d766c).multiplyScalar(rng.range(0.75, 1.15)).lerp(new THREE.Color(0x5e564b), rng.next() * 0.5));
    }
  }
  const mat = withRockScan(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, flatShading: true }));
  specs.forEach((spec, k) => {
    variants[k]!.forEach((near, v) => {
      const far = spec.detail > 0 ? boulder([11, 23, 37][v]! + k, 0) : near;
      // By cells, so that only the shore in view is drawn.
      const cells = new Map<string, number[]>();
      placed[k]![v]!.forEach((m, i) => {
        const key = spatialKey(m.elements[12]!, m.elements[14]!, view.chunkSize * 3);
        cells.set(key, [...(cells.get(key) ?? []), i]);
      });
      for (const list of cells.values()) {
        const mesh = new THREE.InstancedMesh(near, mat, list.length);
        list.forEach((i, n) => {
          mesh.setMatrixAt(n, placed[k]![v]![i]!);
          mesh.setColorAt(n, tints[k]![v]![i]!);
        });
        mesh.instanceMatrix.needsUpdate = true;
        mesh.computeBoundingSphere();
        mesh.receiveShadow = true;
        mesh.name = 'riprap';
        view.group.add(mesh);
        if (far !== near) view.rocks.push({ mesh, near, far });
      }
    });
  });
}

/** The ground at the land's edge of shore `s` at (x, z): the top of its wall or cliff. */
function cliffTop(world: StaticWorld, s: Shore, x: number, z: number): number {
  return world.groundHeight(x - s.nx * 1e-3, z - s.nz * 1e-3);
}

/**
 * The cliff face's columns along the shore are the ground's lattice (ground.ts RISE_STEP), so its top meets the edge of
 * the ground drawn over the bluff vertex for vertex; its rows are at most CLIFF_ROW m tall, and between the columns at
 * either end and under its top edge it is pushed out over the water by up to CLIFF_RAG m, a ragged rock face.
 */
const CLIFF_STEP = 2;
const CLIFF_ROW = 2.5;
const CLIFF_RAG = 0.6;
/** The cliff rock: darker than the boulders heaped at its foot. */
const CLIFF_ROCK = 0x544c43;

/**
 * Azura Point's sides: rock from the seabed up to the ground at its edge, which climbs with the bluff, flat shaded like
 * the boulders (their material, in a darker rock) and batched in cells like the city's other shadow casters.
 */
function cliffs(view: CityView, shore: Shore[], bluff: Rise): void {
  const g = new GeoBuilder(false);
  const rng = new Rng(0xc11ff5);
  for (const s of shore) {
    if (!onBluff(bluff, s)) continue;
    const vertical = s.x0 === s.x1;
    const a = vertical ? Math.min(s.z0, s.z1) : Math.min(s.x0, s.x1);
    const b = vertical ? Math.max(s.z0, s.z1) : Math.max(s.x0, s.x1);
    const ts = [a];
    for (let t = (Math.floor(a / CLIFF_STEP) + 1) * CLIFF_STEP; t < b - 1e-6; t += CLIFF_STEP) if (t > a + 1e-6) ts.push(t);
    ts.push(b);
    // GeoBuilder.wall's winding: the face looks to (-dz, dx) of the way the columns run; turn them to face the water.
    const dx = vertical ? 0 : 1;
    const dz = vertical ? 1 : 0;
    if (-dz * s.nx + dx * s.nz < 0) ts.reverse();
    const cols = ts.map((t) => {
      const x = vertical ? s.x0 : t;
      const z = vertical ? t : s.z0;
      return { x, z, top: cliffTop(view.world, s, x, z) };
    });
    const rows = Math.ceil((Math.max(...cols.map((c) => c.top)) - SEABED_Y) / CLIFF_ROW);
    const pts = cols.map((c, i) =>
      Array.from({ length: rows + 1 }, (_, k) => {
        const rag = i === 0 || i === cols.length - 1 || k === rows ? 0 : rng.next() * CLIFF_RAG;
        return [c.x + s.nx * rag, SEABED_Y + ((c.top - SEABED_Y) * k) / rows, c.z + s.nz * rag] as const;
      }),
    );
    for (let i = 0; i + 1 < pts.length; i++) {
      for (let k = 0; k < rows; k++) g.quad(...pts[i]![k]!, ...pts[i + 1]![k]!, ...pts[i + 1]![k + 1]!, ...pts[i]![k + 1]!, [0, 0, 1, 0, 1, 1, 0, 1]);
    }
  }
  view.add(g.build(), withRockScan(new THREE.MeshStandardMaterial({ color: CLIFF_ROCK, roughness: 0.95, flatShading: true }), true), { shadow: true, name: 'cliffs' });
}
