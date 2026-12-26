// Kestrel's cleated boots leave the same impression in sound and in snow.
// Each consumer tracks only its own sequence of rendered strides.
import { inPlanRect } from '../frame';
import { rectContains } from '../layout';
import { CROWN_BOX } from './crown';
import { fallsFloor } from './fallsWalk';
import { CROWN_HALF, crownProjection, OPAL_LOOKOUT } from './crownRoute';
import { kestrelRoadEdge, kestrelTrailEdge, LODGE, LODGE_PAD, TRAM_PADS } from './kestrelRoute';

export type Surface = 'boards' | 'pavement' | 'grit' | 'snow';

/** Called at contact, never as a per-frame road query. Ploughed areas stay clear even in a storm. */
export function underfoot(x: number, y: number, z: number): Surface {
  if (rectContains(CROWN_BOX, x, z)) {
    if (inPlanRect(OPAL_LOOKOUT.frame, OPAL_LOOKOUT.rect, x, z) || fallsFloor(x, z, y) > -Infinity) return 'boards';
    if (crownProjection(x, z).d <= CROWN_HALF) return 'pavement';
    return y >= 128 ? 'snow' : 'grit';
  }
  if (rectContains(LODGE_PAD, x, z)) {
    return Math.abs(x - LODGE.x) < 5 && Math.abs(z - LODGE.z) < 7.5 ? 'boards' : 'pavement';
  }
  if (rectContains(TRAM_PADS[0], x, z) || rectContains(TRAM_PADS[1], x, z) || kestrelRoadEdge(x, z) <= 0) return 'pavement';
  // Snow sticks later on the well trodden path, as in the terrain material.
  return y > 121 && (y > 143 || kestrelTrailEdge(x, z) > 0) ? 'snow' : 'grit';
}

export type Contact = 'left' | 'right' | 'land';

export class BootContacts {
  private last?: number;
  private fall = 0;
  private hold = 0;

  /** At most one contact even after a hitch. A landing takes the place of the next heel strike. */
  update(dt: number, phase: number | undefined, ground: boolean, speed: number, vy: number): Contact | null {
    this.hold = Math.max(0, this.hold - dt);
    const last = this.last;
    this.last = ground && speed > 0.25 ? phase : undefined;
    if (phase === undefined) {
      this.fall = 0;
      return null;
    }
    if (!ground) {
      this.fall = Math.max(this.fall, -vy);
      return null;
    }
    const landing = this.fall > 1.8;
    this.fall = 0;
    if (landing) {
      this.hold = 0.17;
      return 'land';
    }
    if (this.hold > 0 || this.last === undefined || last === undefined || (last < 0.5) === (phase < 0.5)) return null;
    this.hold = 0.11;
    // The newly planted leg owns the half-cycle we just entered. When the clip
    // plays backwards, it is the foot furthest behind that touches down.
    return phase < 0.5 ? 'left' : 'right';
  }
}
