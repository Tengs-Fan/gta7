// Reflector posts along Les Collines County's roads (world/country): a white post with a black band and an amber reflector
// on either face every POST_GAP m along both edges of every county road on the land, clear of the junctions, of the
// fire road's turn-off and crossing, of the drives into the drive-in and Gravel Gulch and of Dry Creek (the one plot that comes up
// to the road, its sidewalks the town's own). Drawn in one batch per cell with the rest
// of the county. After dark, the reflectors ahead of the player's lit car shine back at it, glows in LightSprites as
// bright as its headlights fall on them: on Low, with no headlight beam, they are what you steer by.

import * as THREE from 'three';
import { roadsideReflectors } from './mountainSafety';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Vehicle } from '../../sim/entities';
import { POST_H, reflectorPosts, type ReflectorPost } from '../../world/country/roadPosts';
export { POST_GAP, reflectorPosts, type ReflectorPost } from '../../world/country/roadPosts';
import type { StaticWorld } from '../../world/staticWorld';
import type { LightSprites } from '../lightSprites';
import { COUNTRY_CELL } from '../quality';
import { spatialKey } from '../spatial';
import type { CountryView } from './index';
import type { PostRange } from './fallingPosts';

const REFLECTOR_Y = 0.88;
/** Headlights reach a reflector this far (m) ahead, within this cone's cosine either side of the car's heading. */
const BEAM_REACH = 80;
const BEAM_COS = 0.88;

const WHITE = 0xe9e7e0;
const BAND = 0x1d1d1d;
const AMBER = 0xf0a020;

/** The posts' glows, by the player's headlights. */
export class Reflectors {
  private readonly posts: ReflectorPost[];
  private readonly world: StaticWorld;

  constructor(view: Pick<CountryView, 'world' | 'roadside' | 'add'>) {
    const { world } = view;
    this.world = world;
    const road = world.roadPosts;
    this.posts = road ? road.county.slice() : reflectorPosts(world);
    const m = new THREE.Matrix4();
    const box = (w: number, h: number, d: number, y: number, color: number) => paint(new THREE.BoxGeometry(w, h, d).translate(0, y, 0), color);
    // One post along +z: the reflectors on its faces up and down the road.
    const post = mergeGeometries([box(0.11, POST_H, 0.11, POST_H / 2, WHITE), box(0.115, 0.1, 0.115, 0.68, BAND), box(0.08, 0.12, 0.125, REFLECTOR_Y, AMBER)], false)!;
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0 });
    mat.name = 'reflector-posts';
    // Bucket whole posts so a fall never has to chase parts across a cell boundary.
    const cells = new Map<string, ReflectorPost[]>();
    for (const p of this.posts) {
      const key = spatialKey(p.x, p.z, COUNTRY_CELL);
      const cell = cells.get(key) ?? [];
      cell.push(p);
      cells.set(key, cell);
    }
    const count = post.getAttribute('position').count;
    for (const cell of cells.values()) {
      const ranges: PostRange[] = [];
      const parts = cell.map((p, i) => {
        if (p.prop !== undefined) ranges.push([p.prop, i * count, (i + 1) * count]);
        return post.clone().applyMatrix4(m.makeRotationY(Math.atan2(p.dx, p.dz)).setPosition(p.x, p.y, p.z));
      });
      const geo = mergeGeometries(parts, false)!;
      for (const part of parts) part.dispose();
      view.roadside?.bind(geo, ranges, 2.2);
      view.add(geo, mat, { name: 'reflector-posts', split: false });
    }
    post.dispose();
    if (road) this.posts.push(...roadsideReflectors(road.kestrel), ...roadsideReflectors(road.crown));
  }

  get count(): number {
    return this.posts.length;
  }

  /**
   * Each frame: a glow on every reflector the lit car's headlights fall on, at `strength` (0..1, the night's) of full, as
   * it is nearer and more nearly dead ahead; none without a lit car.
   */
  glow(ls: Pick<LightSprites, 'addReflector'>, car: Vehicle | null, strength: number): void {
    if (!car || strength <= 0) return;
    const fx = Math.sin(car.heading);
    const fz = Math.cos(car.heading);
    for (const p of this.posts) {
      const dx = p.x - car.pos.x;
      const dz = p.z - car.pos.z;
      const d = Math.hypot(dx, dz);
      if (d > BEAM_REACH || d < 1) continue;
      const ahead = (dx * fx + dz * fz) / d;
      if (ahead < BEAM_COS) continue;
      if (p.prop !== undefined && this.world.grid.colliders[this.world.propColliders[p.prop]!]!.broken) continue;
      ls.addReflector(p.x, p.y + REFLECTOR_Y, p.z, strength * THREE.MathUtils.smoothstep(ahead, BEAM_COS, 0.985) * (1 - d / BEAM_REACH) ** 0.5);
    }
  }
}

function paint(g: THREE.BufferGeometry, color: number): THREE.BufferGeometry {
  const geo = g.toNonIndexed();
  g.dispose();
  const c = new THREE.Color(color);
  const n = geo.getAttribute('position').count;
  const rgb = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) rgb.set([c.r, c.g, c.b], i * 3);
  geo.setAttribute('color', new THREE.BufferAttribute(rgb, 3));
  geo.deleteAttribute('uv');
  return geo;
}
