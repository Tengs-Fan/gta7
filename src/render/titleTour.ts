// These are dollies in the running title world. The hidden player keeps the
// surrounding streets populated. No shot ever moves the player's actual save.
import type { PerspectiveCamera } from 'three';
import type { Sim } from '../sim/sim';

type XYZ = readonly [x: number, y: number, z: number];
interface Location {
  name: string;
  region: string;
  hour: number;
  wet?: boolean;
  fov: number;
  from: XYZ;
  to: XYZ;
  at: XYZ;
  /** Dry ground near the shot for streaming traffic, at street height. */
  street: [x: number, z: number];
}

export const VIEWS: readonly Location[] = [
  {
    name: 'East Elm', region: 'Saint-Azur', hour: 19.45, wet: true, fov: 52,
    from: [194, 3.22, -175], to: [206.5, 2.83, -170.2], at: [223, 5.65, -152],
    street: [219, -154],
  },
  {
    name: 'Hillcrest', region: 'Saint-Azur', hour: 18.3, fov: 43,
    from: [65, 25, -263], to: [137, 30, -254], at: [94, 13, -374],
    street: [121, -292],
  },
  {
    name: 'Coyote Pass', region: 'Les Collines', hour: 13.85, fov: 48,
    from: [-1306, 24, 64], to: [-1482, 10, 70], at: [-1648, 8, 125],
    street: [-1478, 76],
  },
  {
    name: 'The Narrows', region: 'Cedar Harbour', hour: 17.78, fov: 51,
    from: [-2225, 32, 175], to: [-2320, 25, 152], at: [-2530, 26, 155],
    street: [-2438, 122],
  },
  {
    name: 'Glass Inlet', region: 'Cedar Harbour', hour: 14.2, fov: 51,
    from: [-2823, 3.6, 330], to: [-2752, 2.5, 335], at: [-2720, 43, 159],
    street: [-2744, 221],
  },
  {
    name: 'Mount Kestrel', region: 'Coastal Range', hour: 17, fov: 51,
    from: [-2577, 140, -735], to: [-2586, 162, -855], at: [-2697, 133, -886],
    street: [-2652, -860],
  },
  {
    name: 'Downtown', region: 'Saint-Azur', hour: 19.7, fov: 49,
    from: [-546, 93, -137], to: [-457, 133, 104], at: [87, 51, -72],
    street: [18.3, 29.5],
  },
];

export const SHOT_SECONDS = 11;

export class TitleTour {
  index = 0;
  elapsed = 0;
  private placed?: Location;
  get view(): Location { return VIEWS[this.index]!; }

  change(direction: 1 | -1): void {
    this.index = (this.index + direction + VIEWS.length) % VIEWS.length;
    this.elapsed = 0;
  }

  tick(dt: number): void {
    this.elapsed += dt;
    if (this.elapsed >= SHOT_SECONDS) this.change(1);
  }

  /** Before stepping the ambient sim. True on the first frame of a location. */
  prepare(sim: Sim): boolean {
    const shot = this.view;
    if (shot === this.placed) return false;
    this.placed = shot;
    const [x, z] = shot.street;
    const p = sim.player;
    p.pos.x = x;
    p.pos.z = z;
    p.pos.y = sim.world.groundHeight(x, z);
    p.vel.x = p.vel.y = p.vel.z = 0;
    sim.clock.set(shot.hour);
    sim.weather.override(shot.wet ? 'rain' : 'clear', 0);
    sim.weather.state.wet = shot.wet ? 1 : 0;
    sim.populate();
    return true;
  }

  frame(camera: PerspectiveCamera): void {
    const { from, to, fov, at } = this.view;
    const t = this.elapsed / SHOT_SECONDS;
    camera.position.set(
      from[0] + (to[0] - from[0]) * t,
      from[1] + (to[1] - from[1]) * t,
      from[2] + (to[2] - from[2]) * t,
    );
    camera.lookAt(...at);
    if (camera.fov !== fov) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
  }
}
