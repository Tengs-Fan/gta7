// Postcards are composed through the real, shifted photo lens. The subject itself must
// be visible. A destination on the route is only a hint about where to look.
import * as THREE from 'three';
import type { V3 } from '../core/math';
import { blocksCamera, makeRayHit } from '../world/colliders';
import { CITY_SEED } from '../world/constants';
import { cavernAxis, cavernCeiling, cavernLip } from '../world/country/cavern';
import { OPAL_LOOKOUT } from '../world/country/crownRoute';
import { TRAM_STOPS } from '../world/country/kestrelLift';
import { KESTREL_SCOPE } from '../world/country/kestrelTrail';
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
  { id: 'ram', name: 'Ram’s Ledge', title: 'The lookout', hint: 'Find the gold telescope on the Opal Lake deck beside Pacific Way. Follow the big ram and zoom until you can see the ridges on his horns.' },
  { id: 'reach', name: 'Cathedral Reach', title: 'Through the mountain', hint: 'Take a boat north from the green bridge into the sea cave. From under the roof, frame the arch at either end with daylight beyond.' },
  { id: 'tram', name: 'Sky Tram', title: 'Above the firs', hint: 'Stand back from the boarding gate at Kestrel Base. Frame the whole orange cabin under its cable, or switch to the outside view on the ride up.' },
  { id: 'aurora', name: 'Polar Night', title: 'The midnight curtain', hint: 'On a clear night at Mount Kestrel, look north above the snowline. Ask June at the lodge about the lights, then try the summit telescope.' },
] as const;

// The first eight print IDs are already in players’ albums. Each tour
// unlocks its own poster without requiring the other set.
export const COAST = { name: 'Coast', first: 0, count: 8 };
export const HIGH_COUNTRY = { name: 'High Country', first: COAST.count, count: POSTCARDS.length - COAST.count };
export const tourOf = (id: number) => id < HIGH_COUNTRY.first ? COAST : HIGH_COUNTRY;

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

interface HighCountry {
  ram?: V3;
  cabins: readonly THREE.Object3D[];
  northernLights: boolean;
}

export function subjects(world: StaticWorld, hall?: THREE.Object3D, high?: HighCountry): Subject[] {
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
  if (high) {
    // Snapshot motion once. A paused camera can pan and zoom, but the subjects
    // must stay where they were when the player pressed Pause.
    const ram = high.ram;
    if (ram) list.push(frame(8, point(ram.x, ram.y, ram.z), point(0, 0.77, 0), 100, 0));
    for (const south of [true, false]) {
      const x = cavernAxis(south ? -82 : -280);
      list.push(frame(9, point(x, 11, cavernLip(x, south)), point(25, 0, 0), 215, 0));
    }
    for (const cabin of high.cabins) {
      if (!cabin.visible) continue;
      const centre = cabin.getWorldPosition(new THREE.Vector3());
      centre.y += 1.5;
      // A stopped car fills the 3.12 x 4 x 2.9 m solid berth. Stop
      // the visibility ray at its bounding sphere, outside that collider.
      list.push(frame(10, centre, point(0, 1.5, 0), 155, 3));
    }
    if (high.northernLights) {
      const p = KESTREL_SCOPE.pivot;
      list.push(frame(11, point(p.x, p.y + 0.41 * 460, p.z - 460), point(28, 0, 0), 665, 0));
    }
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
  function consider(id: number, at: { x: number; z: number }): void {
    const d = Math.hypot(x - at.x, z - at.z);
    if (d < distance) {
      distance = d;
      closest = id;
    }
  }
  for (const { focus, id } of views) consider(id, focus);
  consider(8, OPAL_LOOKOUT);
  consider(9, { x: cavernAxis(-180), z: -180 });
  for (const stop of TRAM_STOPS) consider(10, stop);
  consider(11, KESTREL_SCOPE);
  return closest;
}

const hit = makeRayHit();
const centre = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), ray = new THREE.Vector3();

export function inFrame(camera: THREE.PerspectiveCamera, world: Pick<StaticWorld, 'grid'> & Partial<Pick<StaticWorld, 'riseRay'>>, list: readonly Subject[]): number | null {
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
    // A picture of the trail directly over the channel isn't a picture
    // through the arch. Likewise, a tram passenger must see the other car.
    if (s.id === 9) {
      const roof = cavernCeiling(eye.x, eye.z);
      if (!Number.isFinite(roof) || eye.y >= roof || Math.abs(ray.z) < 0.7) continue;
    }
    if (s.id === 10 && dist < 4.5) continue;
    if (s.id === 11 && (eye.y < 95 || Math.hypot(eye.x - KESTREL_SCOPE.x, eye.z - KESTREL_SCOPE.z) > 145)) continue;
    if (s.id >= 8 && world.riseRay && world.riseRay(eye.x, eye.y, eye.z, ray.x, ray.y, ray.z, 0, dist - s.depth) >= 0) continue;
    if (s.id === 6) {
      // The tank itself is solid. Only a visitor on the inside of the gallery can see through it.
      if (Math.hypot(eye.x - TIDEGLASS.x, eye.z - TIDEGLASS.z) > GALLERY.wall || eye.y > GALLERY.ceiling) continue;
    } else if (dist > s.depth && world.grid.raycast(eye.x, eye.y, eye.z, ray.x, ray.y, ray.z, dist - s.depth, hit, blocksCamera)) continue;
    return s.id;
  }
  return null;
}
