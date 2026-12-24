// What solid stands in the lanes: every collider that a car's body (2.1 m wide) meets on its way down the middle of each
// lane, with the lane it is in. Prints nothing but a count when the streets are clear.
//
//   npx tsx scripts/react/lanesclear.ts [--plan bend|grid] [--half 1.05]

import { makeContact } from '../../src/core/collision';
import { circleVsBox } from '../../src/world/colliders';
import { StaticWorld } from '../../src/world/staticWorld';
import { streetPlan } from '../../src/world/streetPlan';
import { GRID_PLAN } from '../../src/world/streets';
import { laneX, laneZ } from '../../src/world/roads';
import { arg } from './common';

const world = new StaticWorld(undefined, arg('plan', 'grid') === 'bend' ? streetPlan() : GRID_PLAN);
const half = Number(arg('half', '1.05'));
const contact = makeContact();
const met = new Map<number, string>();
for (const l of world.roads.lanes) {
  for (let s = 0; s <= l.length; s += 0.5) {
    const [x, z] = [laneX(l, s), laneZ(l, s)];
    world.grid.query(x - half, z - half, x + half, z + half, (c) => {
      if (c.broken || c.y0 > 1.6 || c.y1 < 0.45 || met.has(c.id)) return;
      // (A turned box as it stands, not its bounds.)
      const d = c.circle ? Math.hypot(c.cx - x, c.cz - z) - c.r : circleVsBox(x, z, half, c, contact) ? half - contact.depth : Infinity;
      if (d < half) met.set(c.id, `${c.tag}${c.propIndex >= 0 ? ` ${world.layout.props[c.propIndex]!.kind}` : ''} at (${c.cx.toFixed(1)}, ${c.cz.toFixed(1)})${c.circle ? ` r ${c.r.toFixed(2)}` : ` ${(c.maxX - c.minX).toFixed(1)} by ${(c.maxZ - c.minZ).toFixed(1)}`}, ${d.toFixed(2)} m from the middle of lane ${l.id} (${l.from} to ${l.to}) at ${s.toFixed(0)} of ${l.length.toFixed(0)} m`);
    });
  }
}
for (const m of met.values()) console.log(m);
console.log(`${met.size} solids in the way of ${world.roads.lanes.length} lanes`);
