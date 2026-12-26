// Postcards are composed through the real, shifted photo lens. The subject itself must
// be visible. A destination on the route is only a hint about where to look.
import * as THREE from 'three';
import { blocksCamera, makeRayHit } from '../world/colliders';
import { CITY_SEED } from '../world/constants';
import { MARKET } from '../world/country/harbour';
import { SILOS, TIDEGLASS } from '../world/country/inlet';
import { PYLONS } from '../world/country/narrows';
import { GALLERY } from '../world/country/tideglass';
import { rectCX, rectCZ } from '../world/layout';
import { FERRIS_HUB, type StaticWorld } from '../world/staticWorld';

export const POSTCARDS = [
  { id: 'pier', name: 'Azur Pier', title: 'Above the midway', hint: 'Look along the wooden pier from Sable Beach. Get the hub and the lights around the wheel in the frame.' },
  { id: 'elm', name: 'East Elm', title: 'Bird on a brick wall', hint: 'A heron flies across the front of Hôtel Lucerne. Look next door to 7th Hand Books, across from Saint-Azur General.' },
  { id: 'castle', name: 'Hillcrest', title: 'The house on the hill', hint: 'Face the castle from the big lawn in Hillcrest Green. Leave room for the turrets above the red letters.' },
  { id: 'grain', name: 'Dry Creek', title: 'Prairie skyline', hint: 'On the county side of Maple Causeway, look up past the low roofs of Dry Creek. Frame the top of the red grain elevator.' },
  { id: 'bridge', name: 'Cedar Narrows', title: 'Over the strait', hint: 'Follow Valley Loop west to Pacific Way. Catch a whole green tower of the suspension bridge, from the road up to the crossbeam.' },
  { id: 'market', name: 'Cedar Harbour', title: 'Fresh off the boat', hint: 'Stand on Pacific Way near Seawall Drive. Look over the stalls for the name of the public market.' },
  { id: 'orcas', name: 'Tideglass', title: 'In her wake', hint: 'On Fir Street, walk inside the glowing globe. Wait for the mother and calf to swim by together before pausing.' },
  { id: 'kiln', name: 'Kiln Point', title: 'A wall across the water', hint: 'Find the painted silos on the south bank of Glass Inlet. Try the view from the quayside by the jump.' },
] as const;

interface Subject {
  id: number;
  focus: THREE.Vector3;
  // A pair of points gives us a minimum scale, as well as the edges that must fit.
  edges: [THREE.Vector3, THREE.Vector3];
  radius: number;
  depth: number;
  front?: [number, number];
}

const point = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

export function subjects(world: StaticWorld, hall?: THREE.Object3D): Subject[] {
  const l = world.layout;
  if (l.plan.name !== 'lakefront' || l.seed !== CITY_SEED) return [];
  const wheel = l.props.find(p => p.kind === 'ferris')!;
  const hotel = [...world.eastElm.values()].find(f => f.blade === 'HOTEL')!;
  const f = hotel.frame;
  const castle = l.sights.find(s => s.id === 'castle')!;
  const head = l.country.places.town.elevator.head;
  const frame = (id: number, focus: THREE.Vector3, offset: THREE.Vector3, radius: number, depth: number, front?: [number, number]): Subject =>
    ({ id, focus, edges: [focus.clone().sub(offset), focus.clone().add(offset)], radius, depth, front });
  const list = [
    frame(0, point(wheel.x, wheel.y + FERRIS_HUB, wheel.z), point(0, 15, 0), 195, 2.4),
    frame(1, point(f.x, 2.5, f.z), point(f.cos * 1.72, 0, -f.sin * 1.72), 30, 0.5, [f.sin, f.cos]),
    frame(2, point(castle.frame.x, castle.y + 16, castle.frame.z), point(12, 0, 0), 145, 22),
    frame(3, point(rectCX(head), 30, rectCZ(head)), point(0, 6, 0), 145, 8),
    ...PYLONS.map(x => frame(4, point(x, 21, 116), point(0, 14, 0), 160, 2.5)),
    frame(5, point(MARKET.x, 7.8, MARKET.z - 4), point(7, 0, 0), 76, 1.5, [0, 1]),
    frame(7, point(SILOS.x, 15, SILOS.z), point(SILOS.r * 2.2, 0, 0), 155, SILOS.r + 1.5),
  ];
  if (hall) {
    // The aquarium projection is frozen exactly where it was when the player paused.
    const mother = hall.getObjectByName('Mother')!.getWorldPosition(new THREE.Vector3());
    const calf = hall.getObjectByName('Calf')!.getWorldPosition(new THREE.Vector3());
    list.push({ id: 6, focus: mother.clone().lerp(calf, 0.5), edges: [mother, calf], radius: 40, depth: 0 });
  }
  return list;
}

/** Lead with the closest illustrated clue on Pause. Framing a shot still needs a clear line of sight. */
export function nearestPostcard(world: StaticWorld, x: number, z: number): number | null {
  const views = subjects(world);
  if (!views.length) return null;
  // Use the entrance to the globe even when the pod is out of sight.
  let closest = 6;
  let distance = Math.hypot(x - TIDEGLASS.x, z - TIDEGLASS.z);
  for (const { focus, id } of views) {
    const d = Math.hypot(x - focus.x, z - focus.z);
    if (d < distance) {
      distance = d;
      closest = id;
    }
  }
  return closest;
}

const hit = makeRayHit();
const centre = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), ray = new THREE.Vector3();

export function inFrame(camera: THREE.PerspectiveCamera, world: Pick<StaticWorld, 'grid'>, list: readonly Subject[]): number | null {
  const eye = camera.position;
  for (const s of list) {
    ray.subVectors(s.focus, eye);
    const dist = ray.length();
    if (dist > s.radius || dist < 0.01) continue;
    ray.divideScalar(dist);
    if (s.front && s.front[0] * ray.x + s.front[1] * ray.z > -0.27) continue;
    if (s.id === 0 && Math.abs(ray.x) < 0.4) continue;
    centre.copy(s.focus).project(camera);
    if (centre.z < -1 || centre.z > 1 || Math.abs(centre.x) > 0.81 || Math.abs(centre.y) > 0.82) continue;
    a.copy(s.edges[0]).project(camera);
    b.copy(s.edges[1]).project(camera);
    if (Math.max(Math.abs(a.x), Math.abs(a.y), Math.abs(b.x), Math.abs(b.y), a.z, b.z) > 1) continue;
    if (Math.hypot((a.x - b.x) * camera.aspect, a.y - b.y) < 0.185) continue;
    if (s.id === 6) {
      // The tank itself is solid. Only a visitor on the inside of the gallery can see through it.
      if (Math.hypot(eye.x - TIDEGLASS.x, eye.z - TIDEGLASS.z) > GALLERY.wall || eye.y > GALLERY.ceiling) continue;
    } else if (dist > s.depth && world.grid.raycast(eye.x, eye.y, eye.z, ray.x, ray.y, ray.z, dist - s.depth, hit, blocksCamera)) continue;
    return s.id;
  }
  return null;
}
