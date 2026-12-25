import * as THREE from 'three';
import { axisOf, type Dir } from '../world/roads';
import { inPlanRect, toWorld } from '../world/frame';
import type { CityLayout } from '../world/layout';
import { mastSources } from './city/dockYard';
import { PARK_LAMP, type ParkLamp } from '../world/parkLamps';
import type { StaticWorld } from '../world/staticWorld';
import { garageLights } from './garageLights';
import { wallLamps } from '../world/wallLamps';
import { shopSources, type NightSource } from './canyonLight';
import { lensAt, signalLayout } from './furniture';
import type { LightSprites } from './lightSprites';
import { STREAK_RANGE } from './lightSprites';
import { LAMP_HEAD, LAMP_LIGHT, placed } from './props';
import { turned } from './placed';
import { signalStyle } from './signalHeads';

/** A traffic signal's lit bulb as a wet-road streak light: linear colour at full strength (three heads over a road lie side by side in it). */
export const SIGNAL_STREAK: Readonly<Record<'red' | 'yellow' | 'green', readonly [number, number, number]>> = {
  red: [0.66, 0.028, 0.01],
  yellow: [0.66, 0.315, 0.02],
  green: [0.035, 0.66, 0.265],
};
const LENS = { red: 0, yellow: 1, green: 2 } as const;

/** The shop windows' colour in the city's light volume, per window of 5 m (a mix of warm bulbs and white tubes). */
const SHOP_LIGHT = [24, 19.2, 13.4] as const;

/** A park lantern's light all round it, a fountain's from under its water and the cafe tables' bulbs, in the light volume's units. */
const LANTERN_LIGHT = 42;
/** A wall's lamp throws its light down and out. */
const WALL_LAMP_LIGHT = 80;
const FOUNTAIN_LIGHT = [27, 26, 22] as const;
const CAFE_LIGHT = [15, 11, 6] as const;
/** A string of nine bulbs, and how high over the lane its middle hangs (m). */
const STRING_LIGHT = [15, 10, 5] as const;
const STRING_Y = 4.5;

/** The lanterns, the lit fountains and the cafe on Civic Plaza (render/city/parks.ts sets its tables 16 to 19.4 m either side of the fountain). */
function parkSources(layout: CityLayout, lanterns: readonly ParkLamp[]): NightSource[] {
  const c = new THREE.Color(LAMP_LIGHT.color);
  const plaza = layout.blocks.find((b) => b.zone === 'Civic Plaza');
  const round = (x: number, y: number, z: number, r: number, g: number, b: number): NightSource => ({ x, y, z, dx: 0, dy: 0, dz: 0, r, g, b });
  return [
    ...lanterns.map((p) => round(p.x, p.y + PARK_LAMP.light, p.z, c.r * LANTERN_LIGHT, c.g * LANTERN_LIGHT, c.b * LANTERN_LIGHT)),
    ...layout.props.filter((p) => p.kind === 'fountain').flatMap((p) => [
      round(p.x, p.y + 1.4, p.z, ...FOUNTAIN_LIGHT),
      ...(plaza && inPlanRect(plaza.frame, plaza.rect, p.x, p.z) ? [-1, 1].flatMap((s) => [-4.6, 0, 4.6].map((z) => {
        const [dx, dz] = turned(plaza.frame, s * 17.7, z);
        return round(p.x + dx, p.y + 1.9, p.z + dz, ...CAFE_LIGHT);
      })) : []),
    ]),
  ];
}

/** Every street lamp and lit shop front as the light volume takes them (canyonLight.ts): what the lamps' own spots do not light near the camera. */
export function nightSources(world: StaticWorld): NightSource[] {
  const { layout, parkLamps } = world;
  const bays = garageLights(world).map(({ x, y, z }) => ({ x, y, z, dx: 0, dy: -1, dz: 0, r: 40, g: 47, b: 58 }));
  const c = new THREE.Color(LAMP_LIGHT.color);
  const k = 124;
  const lamps = layout.props.flatMap((p) => p.kind !== 'lamp' ? [] : [{
    x: p.x + Math.sin(p.rot) * LAMP_HEAD.reach * p.scale, y: p.y + LAMP_HEAD.y * p.scale, z: p.z + Math.cos(p.rot) * LAMP_HEAD.reach * p.scale,
    dx: 0, dy: -1, dz: 0, r: c.r * k, g: c.g * k, b: c.b * k,
  }]);
  const walls = wallLamps(layout).map((p) => ({ x: p.x, y: p.y, z: p.z, dx: p.dx * 0.6, dy: -0.8, dz: p.dz * 0.6, r: c.r * WALL_LAMP_LIGHT, g: c.g * WALL_LAMP_LIGHT, b: c.b * WALL_LAMP_LIGHT }));
  // The strings of bulbs over the distillery's lane, each as one light in its middle.
  const d = layout.distillery;
  const strings = (d?.strings ?? []).map((z): NightSource => {
    const p = toWorld(d!.frame, (d!.lane.minX + d!.lane.maxX) / 2, z);
    return { ...p, y: STRING_Y, dx: 0, dy: 0, dz: 0, r: STRING_LIGHT[0], g: STRING_LIGHT[1], b: STRING_LIGHT[2] };
  });
  return [...lamps, ...walls, ...bays, ...strings, ...mastSources(layout), ...parkSources(layout, parkLamps), ...shopSources(layout, SHOP_LIGHT)];
}

/** A small, stable pool of real lamp light: cars and facades pick up warm light as they pass. */
export class StreetLighting {
  readonly group = new THREE.Group();
  /** The lanterns (world/parkLamps.ts) and the walls' lamps (world/wallLamps.ts): where each shines from, and at. */
  private readonly hung: ReadonlyArray<{ x: number; y: number; z: number; ground: number; tx: number; tz: number; cool?: boolean }>;
  /** The lamps' prop indices, then the hung ones, each its place in their list counted down from -2. */
  private readonly lamps: number[];
  private readonly signals: number[];
  /** Each signal's lenses in the world, a head after a head (the heads facing its traffic: the one on its pole, those over the road), red, yellow, green each. */
  private readonly lenses: Float32Array[];
  private readonly slots: Array<{ light: THREE.SpotLight; lamp: number; fade: number }> = [];
  /** Each lamp's foot (x, z), in the order of `lamps`. */
  private readonly lampXZ: Float64Array;
  /** This frame's nearest lamps (prop indices) and their squared distances, nearest first: as many as there are slots. */
  private readonly near: Int32Array;
  private readonly nearD: Float64Array;

  constructor(private readonly world: StaticWorld) {
    this.group.name = 'street-lighting';
    this.hung = [
      ...garageLights(world),
      ...world.parkLamps.map((p) => ({ x: p.x, y: p.y + PARK_LAMP.light, z: p.z, ground: p.y, tx: p.x, tz: p.z })),
      ...wallLamps(world.layout).map((p) => ({ x: p.x, y: p.y, z: p.z, ground: p.ground, tx: p.x + p.dx * 3, tz: p.z + p.dz * 3 })),
    ];
    this.lamps = [...world.layout.props.flatMap((p, i) => p.kind === 'lamp' ? [i] : []), ...this.hung.map((_, k) => -2 - k)];
    this.signals = world.layout.props.flatMap((p, i) => p.kind === 'signal' ? [i] : []);
    this.lenses = this.signals.map((i) => {
      const p = world.layout.props[i]!;
      const heads = signalLayout(signalStyle(world.roads, p)).heads.filter((h) => h.turn === 0);
      return Float32Array.from(heads.flatMap((h) => [0, 1, 2].flatMap((k) => placed(p, ...lensAt(h, k)))));
    });
    this.lampXZ = Float64Array.from(this.lamps.flatMap((i) => { const p = i < 0 ? this.hung[-2 - i]! : world.layout.props[i]!; return [p.x, p.z]; }));
    this.near = new Int32Array(6);
    this.nearD = new Float64Array(6);
    for (let i = 0; i < 6; i++) {
      const light = new THREE.SpotLight(LAMP_LIGHT.color, 0, 22, LAMP_LIGHT.angle, LAMP_LIGHT.penumbra, 2);
      this.group.add(light, light.target);
      this.slots.push({ light, lamp: -1, fade: 0 });
    }
  }
  update(camera: THREE.Vector3, night: number, dt: number): void {
    if (!this.group.visible) return;
    // The standing lamps within 44 m, nearest first (of two as near, the earlier lamp), one pass with nothing allocated.
    const near = this.near;
    const nearD = this.nearD;
    const cap = this.slots.length;
    let n = 0;
    for (let k = 0; k < this.lamps.length; k++) {
      const d = (this.lampXZ[k * 2]! - camera.x) ** 2 + (this.lampXZ[k * 2 + 1]! - camera.z) ** 2;
      if (d >= 44 * 44 || (n === cap && d >= nearD[n - 1]!)) continue;
      const i = this.lamps[k]!;
      if (this.broken(i)) continue;
      let j = Math.min(n, cap - 1);
      while (j > 0 && nearD[j - 1]! > d) {
        near[j] = near[j - 1]!;
        nearD[j] = nearD[j - 1]!;
        j--;
      }
      near[j] = i;
      nearD[j] = d;
      if (n < cap) n++;
    }
    for (const slot of this.slots) {
      const keep = this.isNear(slot.lamp, n);
      // A broken lamp goes out immediately; normal pool changes cross-fade without popping.
      slot.fade = this.broken(slot.lamp) ? 0 : THREE.MathUtils.clamp(slot.fade + (keep ? 1 : -1) * dt * 3, 0, 1);
      if (!keep && slot.fade === 0) {
        slot.lamp = -1;
        for (let j = 0; j < n; j++) {
          if (this.isAssigned(near[j]!)) continue;
          slot.lamp = near[j]!;
          break;
        }
      }
      if (slot.lamp === -1) {
        slot.light.intensity = 0;
        continue;
      }
      if (slot.lamp < 0) {
        // A lantern shines from its own middle, as strong on the ground under it as a street lamp.
        const p = this.hung[-2 - slot.lamp]!;
        slot.light.color.set(p.cool ? 0xd4e9ff : LAMP_LIGHT.color);
        slot.light.position.set(p.x, p.y - 0.25, p.z);
        slot.light.target.position.set(p.tx, p.ground, p.tz);
        slot.light.target.updateMatrixWorld();
        slot.light.intensity = LAMP_LIGHT.intensity * ((p.y - p.ground) / LAMP_HEAD.y) ** 2 * night * slot.fade;
        continue;
      }
      const p = this.world.layout.props[slot.lamp]!;
      const x = p.x + Math.sin(p.rot) * LAMP_HEAD.reach * p.scale;
      const z = p.z + Math.cos(p.rot) * LAMP_HEAD.reach * p.scale;
      // Just under the lens, so the head does not shadow its own light.
      slot.light.color.set(LAMP_LIGHT.color);
      slot.light.position.set(x, p.y + (LAMP_HEAD.y - 0.06) * p.scale, z);
      slot.light.target.position.set(x, p.y, z);
      slot.light.target.updateMatrixWorld();
      slot.light.intensity = LAMP_LIGHT.intensity * night * slot.fade;
    }
  }

  /**
   * Offers the lit lens of every head facing the traffic, on every standing traffic signal within STREAK_RANGE of the
   * camera (the one on its pole and those over the road), as a wet-road streak light in the lens's own colour (on every
   * tier). `signalTime` is the sim clock the signals run on.
   */
  offerSignalStreaks(sprites: LightSprites, camera: THREE.Vector3, signalTime: number): void {
    const props = this.world.layout.props;
    const roads = this.world.roads;
    this.signals.forEach((i, k) => {
      const p = props[i]!;
      const dx = p.x - camera.x;
      const dz = p.z - camera.z;
      if (dx * dx + dz * dz > STREAK_RANGE * STREAK_RANGE || this.broken(i)) return;
      const st = roads.signalState(p.node, axisOf(p.dir as Dir), signalTime);
      const c = SIGNAL_STREAK[st];
      const lenses = this.lenses[k]!;
      for (let o = LENS[st] * 3; o < lenses.length; o += 9) sprites.offerStreakLight(lenses[o]!, lenses[o + 1]!, lenses[o + 2]!, c[0], c[1], c[2]);
    });
  }

  /** Whether lamp `lamp` is among this frame's `n` nearest. */
  private isNear(lamp: number, n: number): boolean {
    for (let j = 0; j < n; j++) if (this.near[j] === lamp) return true;
    return false;
  }

  /** Whether a slot has lamp `lamp`. */
  private isAssigned(lamp: number): boolean {
    for (const s of this.slots) if (s.lamp === lamp) return true;
    return false;
  }

  private broken(i: number): boolean {
    if (i < 0) return false;
    const collider = this.world.propColliders[i];
    return collider >= 0 && this.world.grid.colliders[collider]!.broken;
  }
}
