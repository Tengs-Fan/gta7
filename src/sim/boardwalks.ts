// Dry Creek has four short timber walks at a highway crossroads. Its shops are false fronts,
// outside the city's shop and pavement plans. These are destinations for ordinary passers-by.
import type { Store } from '../world/country/places';
import { rectContains, type Rect } from '../world/layout';
import type { StaticWorld } from '../world/staticWorld';

export interface Porch {
  store: Store;
  /** A window bay clear of the door, bench and the barrels against the false front. */
  x: number;
  z: number;
  yaw: number;
  open: number;
  close: number;
  rush?: [number, number];
}

function porch(store: Store): Porch {
  const { minX, maxX, minZ, maxZ } = store.body;
  const south = store.front === 'S';
  // The body stops 0.4 m behind the false front. Leave the walking line (1.5 m out)
  // clear for passers-by going both ways, and both approaches to each doorway free.
  const z = south ? maxZ + 1.2 : minZ - 1.2;
  const bay = (dx: number, open: number, close: number, rush?: [number, number]): Porch =>
    ({ store, x: (minX + maxX) / 2 + dx, z, yaw: south ? Math.PI : 0, open, close, rush });
  // Breakfast, a break from hauling grain and an evening outside the Rusty Spur.
  if (store.kind === 'diner') return bay(-4.5, 5, 23, [5, 11]);
  if (store.kind === 'feed') return bay(-3.4, 6, 18, [11, 18]);
  if (store.name === 'THE RUSTY SPUR') return bay(3, 11, 24, [18, 24]);
  if (store.name === 'HOLLOWAY HARDWARE') return bay(-4.2, 7, 18);
  if (store.kind === 'guns') return bay(-7.3, 9, 19);
  if (store.kind === 'sheriff') return bay(-5.7, 8, 17);
  return bay(-7.45, 8, 19);
}

export function busy(p: Porch, h: number): boolean {
  return !!p.rush && h >= p.rush[0] && h < p.rush[1];
}

export function closed(p: Porch, h: number): boolean {
  return h < p.open || h >= p.close;
}

export class Boardwalks {
  readonly edges: Array<[number, number]>;
  readonly porches: Porch[];
  private readonly walks: Rect[];
  private readonly deck = new Set<number>();
  private readonly corners = new Set<number>();
  homeward = false;

  constructor(world: StaticWorld) {
    const town = world.layout.country.places.town;
    const { countyWalkEdges, nodes } = world.walk;
    this.porches = town.stores.filter((s) => s.kind !== 'gas').map(porch);
    this.walks = town.boardwalks;
    this.edges = countyWalkEdges.filter(([a]) => this.contains(nodes[a]!.x, nodes[a]!.z));
    for (const edge of this.edges) for (const n of edge) {
      this.deck.add(n);
      for (const e of nodes[n]!.edges) this.corners.add(e.to);
    }
  }

  contains(x: number, z: number): boolean {
    return this.walks.some((r) => rectContains(r, x, z));
  }

  onDeck(node: number): boolean {
    return this.deck.has(node);
  }

  /** Off a crossing, most go to the shops. Some follow the kerb round to another
   * crossing and a few carry on along the highway, which has no shops at all. */
  pull(from: number, to: number): number {
    const shop = 0.16;
    if (this.deck.has(to)) return shop;
    if (this.corners.has(to)) return 0.055;
    // As the evening crowd thins, make the way home as attractive as another shop.
    return this.homeward && this.corners.has(from) ? shop : 0;
  }

  byBench(x: number, z: number): Porch | undefined {
    return this.porches.find((p) => Math.abs(z - p.z) < 1 && x >= p.store.body.minX && x <= p.store.body.maxX);
  }
}
