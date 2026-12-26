import { toWorld } from '../frame';
import { RAM_LEDGE } from './crown';
import { OPAL_LOOKOUT } from './crownRoute';
import { scopeLens } from './kestrelTrail';

// North end of the deck. The taller stand keeps the lake visible over the
// timber cap and clears the rail even at the bottom of the tilt travel.
const { x, z } = toWorld(OPAL_LOOKOUT.frame, 3.6, 3.49);
const y = OPAL_LOOKOUT.y;
const pivot = { x, y: y + 1.58, z };
const dx = RAM_LEDGE.x - x, dz = RAM_LEDGE.z - z;
const distance = Math.hypot(dx, dz);
const heading = Math.atan2(dx, dz), pitch = Math.atan2(55.5 - pivot.y, distance);
export const OPAL_SCOPE = { x, y, z, pivot, heading, pitch, metres: Math.round(distance), lens: scopeLens(pivot, heading, pitch) };
