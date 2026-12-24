// Shared set-up of the headless measurements in this folder (run each with `npx tsx scripts/react/<name>.ts`): how the
// city answers the player, over several seeds, as plain numbers. They read the sim and draw nothing from it.

import type { Vehicle } from '../../src/sim/entities';
import type { PlayerInput } from '../../src/sim/input';
import { Sim, type SimOptions } from '../../src/sim/sim';
import { StaticWorld } from '../../src/world/staticWorld';
import { streetPlan } from '../../src/world/streetPlan';
import { GRID_PLAN } from '../../src/world/streets';

export const DT = 1 / 60;

/** `--name value` or `--name=value` from the command line. */
export function arg(name: string, fallback: string): string {
  const i = process.argv.findIndex((a) => a === `--${name}` || a.startsWith(`--${name}=`));
  if (i < 0) return fallback;
  const a = process.argv[i]!;
  return a.includes('=') ? a.slice(a.indexOf('=') + 1) : (process.argv[i + 1] ?? fallback);
}
export const nums = (s: string) => s.split(',').map(Number);

/** A sim set up as the game sets it up (`--plan bend`: in the bent city). */
export function gameSim(seed: number, hour = 12, over: SimOptions = {}): Sim {
  return new Sim({ world: new StaticWorld(undefined, arg('plan', 'grid') === 'bend' ? streetPlan() : GRID_PLAN), ambient: true, police: true, startHour: hour, serviceVehicles: true, streetCrime: true, seed, ...over });
}

export function setOnFoot(sim: Sim, x: number, z: number): void {
  const p = sim.player;
  if (p.vehicle) sim.unseat(p);
  const at = sim.world.findFreeSpot(x, z, 0.5, 6) ?? { x, z };
  p.pos.x = at.x;
  p.pos.z = at.z;
  p.pos.y = sim.world.groundHeight(at.x, at.z);
  p.vel.x = p.vel.y = p.vel.z = 0;
  p.state = 'normal';
}

/** The camera of a player on foot looking along `yaw`. */
export function footCam(sim: Sim, yaw: number, over: Partial<PlayerInput>, base: PlayerInput): PlayerInput {
  const p = sim.playerPos();
  return { ...base, cameraYaw: yaw, aimOrigin: { x: p.x - Math.sin(yaw) * 3.5, y: p.y + 2.1, z: p.z - Math.cos(yaw) * 3.5 }, aimDir: { x: Math.sin(yaw) * 0.998, y: -0.05, z: Math.cos(yaw) * 0.998 }, ...over };
}

/** A traffic car with a live civilian at the wheel. */
export const civilian = (v: Vehicle) => !v.removed && !v.destroyed && !v.spec.police && v.owner === 'traffic' && !!v.driver && !v.driver.isPlayer && v.driver.alive;

export const median = (xs: number[]) => (xs.length ? [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)]! : NaN);
export const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : NaN);
export const f1 = (x: number) => (Number.isFinite(x) ? x.toFixed(1) : '-');
export const f2 = (x: number) => (Number.isFinite(x) ? x.toFixed(2) : '-');
