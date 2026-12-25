// The two strip lights in the workshop, and one over each pair of parking spaces at home.
// The fixtures and the lamps in the street-light pool share the same plan coordinates.
import { places } from '../sim/activities/places';
import { toWorld } from '../world/frame';
import type { StaticWorld } from '../world/staticWorld';

export const SERVICE_LIGHTS = [3, 9] as const;
const PARKING_LIGHTS = [-3.4, 3.4] as const;
export const SERVICE_Y = 3.69;
const PARKING_Y = 2.85;

export function garageLights(world: StaticWorld) {
  const { customsBay: c, garageArea: g } = places(world);
  const light = (site: typeof c, dz: number, height: number) => {
    const p = toWorld(site.frame, (site.minX + site.maxX) / 2, (site.minZ + site.maxZ) / 2 + dz);
    const ground = world.groundHeight(p.x, p.z);
    return { ...p, ground, y: ground + height, tx: p.x, tz: p.z, cool: true };
  };
  return [...SERVICE_LIGHTS.map((d) => light(c, d - 6, SERVICE_Y)), ...PARKING_LIGHTS.map((d) => light(g, d, PARKING_Y))];
}
