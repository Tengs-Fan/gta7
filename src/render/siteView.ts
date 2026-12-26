// Fixed structures of the wave-1 places (activities/places.ts): signs at the courier office, Lou's export board and the
// service depots. Built once from the world; a few meshes, the same on every tier.

import * as THREE from 'three';
import { places } from '../sim/activities/places';
import { CARPORT } from '../world/carport';
import { VEHICLE_SPECS } from '../sim/specs';
import { IDENTITY, toWorld, type Frame } from '../world/frame';
import type { StaticWorld } from '../world/staticWorld';
import { SAFEHOUSE_BAY_LENGTH } from './dressing';
import { assets } from './assets';
import { toPlan, turned } from './placed';
import { ModelBuilder, signFrameGeometry } from './furniture';
import { workshopSign } from './textures/azur';
import { workshop } from './workshop';
import { GeoBuilder } from './geo';
import { StaticVisibility } from './spatial';
import { mapleCourt } from './city/mapleCourt';
import type { Overhangs } from './overhangs';

function signTexture(text: string, fg: string, bg: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 128;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 512, 128);
    ctx.strokeStyle = fg;
    ctx.lineWidth = 8;
    ctx.strokeRect(6, 6, 500, 116);
    ctx.fillStyle = fg;
    ctx.font = '700 64px Anton, Impact, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 256, 68, 480);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export class SiteView {
  readonly group = new THREE.Group();
  /** The plan that is being built in: what the methods below are given and make is laid out in it. */
  private frame = IDENTITY;
  private into = this.group;
  private readonly court?: ReturnType<typeof mapleCourt>;
  private readonly visibility = new StaticVisibility();
  private readonly post = new THREE.MeshStandardMaterial({ color: 0x3a3d42, roughness: 0.6, metalness: 0.5 });
  /** A sign's unprinted back: painted sheet metal. */
  private readonly back = new THREE.MeshStandardMaterial({ color: 0x8c9096, roughness: 0.55, metalness: 0.45 });
  /** The signs' posts and rims, shaded per part by vertex colour. */
  private readonly metal = new THREE.MeshStandardMaterial({ color: 0x3a3d42, vertexColors: true, roughness: 0.6, metalness: 0.5 });

  constructor(private readonly world: StaticWorld, overhangs?: Overhangs) {
    const at = places(world);
    const board = at.exportBoard;
    // Just behind the marker, on the building side of the sidewalk.
    this.sign(signTexture("LOU'S EXPORT LIST", '#ffb347', '#1d140c'), board.x - Math.sin(board.heading) * 1.3, board.z - Math.cos(board.heading) * 1.3, board.heading, 2.6, 0.75, 1.6);
    // (The office's spot looks north in its plan.)
    const turn = at.courier.heading - Math.PI;
    this.sign(signTexture('AZUR EXPRESS', '#ffd23d', '#16161a'), at.courier.x + Math.cos(turn) * 4.8, at.courier.z - Math.sin(turn) * 4.8, turn - Math.PI / 2, 3, 0.8, 2.4);
    for (const d of at.depots) {
      if (d.kind === 'sportbike') continue; // Raven Head has its own trailhead sign.
      // Beside the parked vehicle on its driver's side (clear of the chase camera behind it), facing the way it does.
      const side = VEHICLE_SPECS[d.kind].width / 2 + 1.6;
      const amb = d.kind === 'ambulance';
      const s = d.sign ?? { x: d.x + Math.cos(d.heading) * side, z: d.z - Math.sin(d.heading) * side, heading: d.heading, width: 2.8, bottom: 2.6 };
      this.sign(signTexture(amb ? 'AMBULANCE' : 'SAFD STATION 1', amb ? '#ff3a3a' : '#ffffff', amb ? '#f2f2ee' : '#a8191b'), s.x, s.z, s.heading, s.width, 0.7, s.bottom);
    }
    // The safehouse garage: a carport over its four bays, a back wall, bay lines with a stop line at the head of each
    // bay (its furnishing keeps behind it, dressing.ts) and a sign over the aisle.
    const g = at.garageArea;
    this.lay(g.frame);
    const bays = at.garageBays.map((s) => toPlan(g.frame, s));
    const lot = world.layout.sites?.garage;
    this.carport(g.minX, g.minZ, g.maxX, g.maxZ, CARPORT.height, lot ? 0x224145 : 0x6b7179, 'x+');
    if (lot) {
      this.court = mapleCourt(world.layout, g, lot);
      this.group.add(this.court.group);
    }
    // Like the awnings, both carport roofs limit the camera from underneath.
    const ceiling = (area: typeof g, height: number) => {
      const y = this.ground((area.minX + area.maxX) / 2, (area.minZ + area.maxZ) / 2);
      overhangs?.add(area.minX - 0.2, area.minZ - 0.2, area.maxX + 0.2, area.maxZ + 0.2, y + height - 0.22, area.frame);
    };
    ceiling(g, CARPORT.height);
    const bx = bays[0]!.x;
    const half = SAFEHOUSE_BAY_LENGTH / 2;
    for (let k = 0; k <= bays.length; k++) {
      const z = bays[0]!.z + (k - 0.5) * CARPORT.spacing;
      this.box(bx - half, z - 0.06, bx + half, z + 0.06, 0.03, 0xf2f2f2, 0.01);
    }
    this.box(bx + half - 0.12, bays[0]!.z - 1.7, bx + half, bays[bays.length - 1]!.z + 1.7, 0.03, 0xf2c94c, 0.01);
    this.sign(signTexture('SAFEHOUSE GARAGE', '#ffe8af', '#102d35'), g.minX + 0.1, (g.minZ + g.maxZ) / 2, -Math.PI / 2, 4, 0.8, 3.25);
    // Azur Customs: the shop stands just inside the canopy, with the sign above the entry.
    const c = at.customsBay;
    this.lay(c.frame);
    this.carport(c.minX, c.minZ, c.maxX, c.maxZ, 4.2, 0x2a2238, 'open');
    ceiling(c, 4.2);
    const shop = workshop();
    const mid = (c.minX + c.maxX) / 2;
    shop.position.set(mid, this.ground(mid, c.minZ + 6), c.minZ);
    this.into.add(shop);
    this.sign(workshopSign(), mid, c.maxZ, 0, 7.8, 1.3, 4.35);
    // The Pier Arcade's sign on the pier's south rail, facing the boardwalk.
    this.lay(IDENTITY);
    const pier = world.layout.decks.find((d) => d.name === 'Azur Pier')!.frame;
    const [ox, oz] = turned(pier, 0, -3.7);
    this.sign(signTexture('PIER ARCADE', '#ff5fd2', '#140a1c'), at.arcade.x + ox, at.arcade.z + oz, pier.rot, 4.2, 1.1, 2.0);
    this.group.traverse((o) => {
      if (o instanceof THREE.Mesh) this.visibility.add(o);
    });
  }

  /** What is built next is laid out in the plan of `f`. */
  private lay(f: Frame): void {
    this.frame = f;
    this.into = this.group;
    if (f === IDENTITY) return;
    this.into = new THREE.Group();
    this.into.position.set(f.x, 0, f.z);
    this.into.rotation.y = f.rot;
    this.group.add(this.into);
  }

  /** The ground's height under the plan's (x, z). */
  private ground(x: number, z: number): number {
    const p = toWorld(this.frame, x, z);
    return this.world.groundHeight(p.x, p.z);
  }

  /** Each frame: hides the meshes farther than `distance` m from (x, z). */
  cull(x: number, z: number, distance: number, night = 0): void {
    this.visibility.update(x, z, distance);
    if (this.court) {
      this.court.sign.color.setScalar(0.66 + 1.33 * night);
      this.court.paint.emissiveIntensity = 0.02 + 0.17 * night;
    }
  }

  /** A flat box from (x0, z0) to (x1, z1), `h` thick, its bottom `lift` m over the ground. */
  private box(x0: number, z0: number, x1: number, z1: number, h: number, color: number, lift: number): THREE.Mesh {
    const m = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, h, z1 - z0), new THREE.MeshStandardMaterial({ color, roughness: 0.8 }));
    const x = (x0 + x1) / 2;
    const z = (z0 + z1) / 2;
    m.position.set(x, this.ground(x, z) + lift + h / 2, z);
    m.receiveShadow = true;
    this.into.add(m);
    return m;
  }

  /** A roof on posts over a rect, `height` m up, with a back wall on the side `wall` names. */
  private carport(x0: number, z0: number, x1: number, z1: number, height: number, color: number, wall: 'x+' | 'open'): void {
    if (assets.has('tex.concrete_wall_008.albedo')) {
      this.steelCarport(x0, z0, x1, z1, height, color, wall);
      return;
    }
    const roof = this.box(x0 - 0.2, z0 - 0.2, x1 + 0.2, z1 + 0.2, 0.18, color, height);
    roof.castShadow = true;
    const y = this.ground((x0 + x1) / 2, (z0 + z1) / 2);
    for (const [x, z] of [[x0, z0], [x1, z0], [x0, z1], [x1, z1]] as const) {
      const p = new THREE.Mesh(new THREE.BoxGeometry(0.16, height, 0.16), this.post);
      p.position.set(x, y + height / 2, z);
      p.castShadow = true;
      this.into.add(p);
    }
    if (wall !== 'open') this.box(x1 - CARPORT.wallDepth, z0, x1, z1, height - 0.05, color, 0).castShadow = true;
  }

  /** The street kit's: ribbed sheet on purlins and beams inside a pressed fascia, flanged posts on their base plates, a block wall behind. */
  private steelCarport(x0: number, z0: number, x1: number, z1: number, height: number, color: number, wall: 'x+' | 'open'): void {
    const y = this.ground((x0 + x1) / 2, (z0 + z1) / 2);
    const top = y + height;
    const [ax, bx, az, bz] = [x0 - 0.2, x1 + 0.2, z0 - 0.2, z1 + 0.2];
    const b = new ModelBuilder();
    const block = (part: string, X0: number, Y0: number, Z0: number, X1: number, Y1: number, Z1: number, c: number, shade = 1) =>
      b.add(part, new THREE.BoxGeometry(X1 - X0, Y1 - Y0, Z1 - Z0).translate((X0 + X1) / 2, (Y0 + Y1) / 2, (Z0 + Z1) / 2), c, shade);
    const STEEL = 0x6d706c, SHEET = 0xa7aaa6;
    // The fascia: a face with a turned lip over and under it, a gutter's shadow line under the lip.
    for (const [X0, Z0, X1, Z1] of [[ax, az, bx, az + 0.05], [ax, bz - 0.05, bx, bz], [ax, az, ax + 0.05, bz], [bx - 0.05, az, bx, bz]] as const) {
      block('fascia', X0, top - 0.06, Z0, X1, top + 0.2, Z1, color);
      block('lip', X0 - 0.03, top + 0.17, Z0 - 0.03, X1 + 0.03, top + 0.21, Z1 + 0.03, color, 1.3);
      block('lip', X0 - 0.02, top - 0.08, Z0 - 0.02, X1 + 0.02, top - 0.05, Z1 + 0.02, color, 0.8);
    }
    // The sheet: a flat pan with a rib every 0.3 m, seen from below and from the windows over it.
    block('sheet', ax + 0.05, top + 0.1, az + 0.05, bx - 0.05, top + 0.115, bz - 0.05, SHEET);
    for (let z = az + 0.2; z < bz - 0.1; z += 0.3) {
      block('rib', ax + 0.05, top + 0.07, z - 0.03, bx - 0.05, top + 0.1, z + 0.03, SHEET, 0.86);
      block('rib', ax + 0.05, top + 0.115, z - 0.03, bx - 0.05, top + 0.145, z + 0.03, SHEET, 1.05);
    }
    const n = Math.max(2, Math.round((bx - ax) / 1.8));
    for (let i = 1; i < n; i++) {
      const x = ax + ((bx - ax) * i) / n;
      block('purlin', x - 0.03, top - 0.05, az + 0.05, x + 0.03, top + 0.07, bz - 0.05, STEEL, 0.9);
    }
    for (const z of [z0, z1]) {
      block('beam', ax + 0.05, top - 0.22, z - 0.06, bx - 0.05, top - 0.205, z + 0.06, STEEL);
      block('beam', ax + 0.05, top - 0.205, z - 0.008, bx - 0.05, top - 0.05, z + 0.008, STEEL, 0.8);
      for (const x of [x0, x1]) {
        for (const s of [-1, 1]) block('post', x - 0.075, y, z + s * 0.072 - 0.008, x + 0.075, top - 0.05, z + s * 0.072 + 0.008, STEEL);
        block('post', x - 0.006, y, z - 0.07, x + 0.006, top - 0.05, z + 0.07, STEEL, 0.75);
        block('plate', x - 0.15, y, z - 0.15, x + 0.15, y + 0.025, z + 0.15, STEEL, 0.7);
      }
    }
    const frame = new THREE.Mesh(b.build('carport'), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.25 }));
    frame.castShadow = frame.receiveShadow = true;
    this.into.add(frame);
    if (wall === 'open') return;
    const g = new GeoBuilder();
    g.box(x1 - CARPORT.wallDepth, y, z0, x1, top - 0.05, z1, { uv: { kind: 'world', scale: 2.4 } });
    const set = (k: string) => {
      const t = assets.texture(`tex.concrete_wall_008.${k}`)?.clone() ?? null;
      if (t) t.wrapS = t.wrapT = THREE.RepeatWrapping;
      return t;
    };
    const back = new THREE.Mesh(g.build(), new THREE.MeshStandardMaterial({ map: set('albedo'), normalMap: set('normal'), color: new THREE.Color(1.15, 1.13, 1.08), roughness: 0.92 }));
    back.castShadow = back.receiveShadow = true;
    this.into.add(back);
  }

  /** A sign board on two posts facing `heading` (its printed face; the back is plain), its bottom edge at `bottom` m. */
  protected sign(tex: THREE.CanvasTexture, x: number, z: number, heading: number, w: number, h: number, bottom: number): THREE.Group {
    const g = new THREE.Group();
    const y = this.ground(x, z);
    g.position.set(x, y, z);
    g.rotation.y = heading;
    const face = new THREE.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: 0xffffff, emissiveIntensity: 0.35, roughness: 0.6 });
    const panel = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.08), [this.post, this.post, this.post, this.post, face, this.back]);
    // BoxGeometry puts the four edges first, all painted with the post material.
    // Submit that contiguous run once and keep the printed face and back separate.
    const groups = panel.geometry.groups;
    groups[0]!.count = groups[4]!.start;
    groups.splice(1, 3);
    panel.name = 'sign-plate';
    panel.position.y = bottom + h / 2;
    panel.castShadow = true;
    g.add(panel);
    // Round posts on flanges, clamps and a rim round the plate (furniture.ts).
    const frame = new THREE.Mesh(signFrameGeometry(w, h, bottom), this.metal);
    frame.name = 'sign-frame';
    frame.castShadow = true;
    g.add(frame);
    this.into.add(g);
    return g;
  }
}
