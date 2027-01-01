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
    name: 'Crown Range', region: 'Opal Lake', hour: 15.8, fov: 54,
    from: [-2408, 84, 170], to: [-2466, 56, 40], at: [-2686, 116, -200],
    street: [-2597, 24],
  },
  {
    name: 'The Narrows', region: 'Cedar Harbour', hour: 17.78, fov: 51,
    from: [-3002, 26, 131], to: [-3088, 22, 154], at: [-3298, 26, 155],
    street: [-3206, 122],
  },
  {
    name: 'Glass Inlet', region: 'Cedar Harbour', hour: 14.2, fov: 51,
    from: [-3591, 3.6, 330], to: [-3520, 2.5, 335], at: [-3488, 43, 159],
    street: [-3512, 221],
  },
  {
    name: 'Mount Kestrel', region: 'Coastal Range', hour: 17, fov: 51,
    from: [-3345, 140, -735], to: [-3354, 162, -855], at: [-3465, 133, -886],
    street: [-3420, -860],
  },
  {
    name: 'Downtown', region: 'Saint-Azur', hour: 19.7, fov: 49,
    from: [-546, 93, -137], to: [-457, 133, 104], at: [87, 51, -72],
    street: [18.3, 29.5],
  },
];

export const SHOT_SECONDS = 11;
/** Each shot fades in and out over this long. */
export const FADE_SECONDS = 0.35;

export class TitleTour {
  index = 0;
  elapsed = 0;
  /** Shaders are still being built: the tour does not move on by itself, for each new place would have to wait for its own. */
  stay = false;
  private placed?: Location;
  get view(): Location { return VIEWS[this.index]!; }

  change(direction: 1 | -1): void {
    this.index = (this.index + direction + VIEWS.length) % VIEWS.length;
    this.elapsed = 0;
  }

  tick(dt: number): void {
    if (this.stay && this.elapsed + dt > SHOT_SECONDS - FADE_SECONDS) return;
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
