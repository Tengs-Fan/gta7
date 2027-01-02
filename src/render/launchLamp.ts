// The searchlight of the harbour police's launch (sim/harbourPolice.ts) after dark: on him while they see him, to and fro over
// the water ahead of them while they look. Presentation only: what the officers see is the sim's (wanted.ts).

import { SPOTLIGHT_DARK } from '../sim/wanted';
import type { MissionCtx } from '../sim/missions/runner';
import type { ViewState } from '../sim/viewState';
import { WATER_Y } from '../world/constants';

type Lamp = NonNullable<MissionCtx['lamp']>;

/** Where it stands on the wheelhouse, over the water and ahead of the middle (m). */
const AT = { y: 2.69, z: 0.68 };
/** How far it carries, and how far ahead and how wide (rad) it looks for him (m). */
const REACH = 110;
const AHEAD = 42;
const SWEEP = 0.75;

const lamp: Lamp = { x: 0, y: 0, z: 0, atX: 0, atZ: 0 };

/** The light of the launch nearest (x, z), its siren on, if it is dark enough for one. */
export function launchLamp(sim: ViewState, x: number, z: number, night: number, time: number): Lamp | null {
  if (!(night > SPOTLIGHT_DARK)) return null;
  let boat = null;
  let least = 300;
  for (const v of sim.vehicles) {
    if (v.kind !== 'policeboat' || v.removed || v.destroyed || !v.siren || !v.driver?.isLaw) continue;
    const d = Math.hypot(v.pos.x - x, v.pos.z - z);
    if (d < least) [boat, least] = [v, d];
  }
  if (!boat) return null;
  const s = Math.sin(boat.heading);
  const c = Math.cos(boat.heading);
  lamp.x = boat.pos.x + s * AT.z;
  lamp.y = WATER_Y + AT.y;
  lamp.z = boat.pos.z + c * AT.z;
  const a = boat.heading + SWEEP * Math.sin(time * 0.9);
  lamp.atX = lamp.x + Math.sin(a) * AHEAD;
  lamp.atZ = lamp.z + Math.cos(a) * AHEAD;
  let near = REACH;
  for (const p of sim.players) {
    if (p.wanted.level === 0 || p.wanted.searching || p.down) continue;
    const at = p.pos();
    const d = Math.hypot(at.x - lamp.x, at.z - lamp.z);
    if (d < near) [near, lamp.atX, lamp.atZ] = [d, at.x, at.z];
  }
  return lamp;
}
