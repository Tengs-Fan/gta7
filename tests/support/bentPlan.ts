// A street plan to try bends with: the grid's topology with its middle turned by 25 degrees, dying away outwards, and
// slow waves through the rest of the city, up to 40 m off the grid; the county's gateways keep their places. The dev
// build stands the city on it with ?plan=bent.

import { generateCity } from '../../src/world/layout';
import { GRID_PLAN, gridNodes, type StreetPlan } from '../../src/world/streets';

const TURN = (25 * Math.PI) / 180;
const REACH = 205;

function bent(): StreetPlan {
  const grid = generateCity(undefined, GRID_PLAN);
  const nodes = gridNodes(grid);
  const gates = [2, 8].map((j) => ({ x: grid.vLines[0]!.pos, z: grid.hLines[j]!.pos }));
  for (let k = 0; k < nodes.length; k += 2) {
    const [x, z] = [nodes[k]!, nodes[k + 1]!];
    const turn = TURN * Math.exp(-(x * x + z * z) / (REACH * REACH));
    let dx = x * Math.cos(turn) + z * Math.sin(turn) - x;
    let dz = z * Math.cos(turn) - x * Math.sin(turn) - z;
    dx += 16 * Math.sin(z / 130 + 1);
    dz += 18 * Math.sin(x / 150);
    // Nothing moves at a gateway, and the west shore stays east of the county's sound.
    const near = Math.min(...gates.map((g) => Math.hypot(g.x - x, g.z - z)));
    const f = Math.min(1, near / 180);
    const west = Math.min(1, (x - gates[0]!.x) / 200);
    nodes[k] = x + dx * f * f * (3 - 2 * f) * west;
    nodes[k + 1] = z + dz * f * f * (3 - 2 * f);
  }
  return { name: 'bent', nodes, smooth: true };
}

export const BENT_PLAN = bent();
