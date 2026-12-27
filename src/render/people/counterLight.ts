// A practical light for people in the kitchens. It shares the
// character key with dialogue, the tide clock and Orbit, with a tighter falloff.
import { MathUtils } from 'three';
import { CURB_H } from '../../world/constants';
import { NOODLES } from '../../world/country/lanternLane';
import { GROVE_HOUSE } from '../../world/country/mailRound';
import { ELM_COOK } from '../../world/eastElm';
import { worldX, worldZ } from '../../world/frame';
import type { StaticWorld } from '../../world/staticWorld';
import type { SceneKey } from '../crowd';

export function setCounterKey(
  eye: { x: number; y: number; z: number }, world: StaticWorld, key: SceneKey, exposure: number, night: number,
): boolean {
  const kitchen = world.eastElm.get('358:N:1');
  if (!kitchen) return false;
  let x: number, y: number, z: number;
  if (Math.abs(eye.x - NOODLES.cook.x) < 26) {
    // The middle copper shade, with the warm bounce of the serving ledge below it.
    x = NOODLES.counter.minX - 0.36;
    y = NOODLES.clearance - 0.42;
    z = NOODLES.cook.z - 0.19;
  } else if (Math.abs(eye.x - GROVE_HOUSE.minX) < 29 && eye.z >= GROVE_HOUSE.maxZ) {
    // The kitchen pendant and light bounced from the sill at Grove House.
    x = GROVE_HOUSE.minX + 5.01;
    y = 2.081;
    z = GROVE_HOUSE.maxZ - 0.057;
  } else {
    const f = kitchen.frame;
    if (Math.abs(eye.x - f.x) >= 27) return false;
    // Between the pendant over the stock pot and the string along the awning.
    x = worldX(f, ELM_COOK.x + 0.83, 1.23);
    y = CURB_H + 2.21;
    z = worldZ(f, ELM_COOK.x + 0.83, 1.23);
  }
  const d2 = (eye.x - x) ** 2 + (eye.y - y) ** 2 + (eye.z - z) ** 2;
  if (d2 >= 24 * 24) return false;
  const fade = 1 - MathUtils.smoothstep(d2, 14 * 14, 24 * 24);
  const k = (0.51 + 2.03 * night) * fade / Math.max(exposure, 0.1);
  key.at.value.set(x, y, z);
  key.light.value.setRGB(k, k * 0.77, k * 0.55);
  // Full just over the counter, gone before the kerb.
  key.scale.value = 2.15;
  return true;
}
