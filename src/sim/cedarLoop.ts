// Local buses enter and leave with traffic. The rest of the city uses its
// avenue service, including the same stopping and boarding rules.
import { clamp } from '../core/math';
import { cedarLoop, nearCedarLoop, type CedarLoop, type CedarStop } from '../world/cedarLoop';
import { laneAlong, laneDist, laneX, laneZ, type Lane } from '../world/roads';
import type { Sim } from './sim';
import type { Vehicle } from './entities';
import { BUS_DOOR } from './streetLife';
import type { PlayerView } from './viewState';
import { VEHICLE_SPECS } from './specs';

// An 11.5 m bus with the usual 31.5° lock needs 11 m to turn. Route 99
// rounds the narrow streets of the old port at 48°, only with its driver.
const STEERING = { ...VEHICLE_SPECS.bus, steer: 0.84 };
const PAINT = 0x126664;
const INTERVAL = 28;

export class CedarService {
  private loop?: CedarLoop;
  private next = 0;
  private way: 0 | 1 = 0;
  private destination?: CedarStop;
  private requested = false;
  private standing = 0;

  reset(): void {
    this.next = 0;
    this.way = 0;
    this.requested = false;
    this.standing = 0;
    this.destination = undefined;
  }

  /** Single-player E at the open front door. F still takes the driver's seat. */
  offer(sim: Sim, slot: PlayerView): { label: string; accept?: () => void } | null {
    const p = slot.character;
    if (!this.loop || sim.multiplayer || slot.id !== 0 || slot.down || slot.controlLock > 0 || p.state !== 'normal') return null;
    for (const v of sim.buses.calls.keys()) {
      if (!v.cedarLoop || v.atStop < 0 || v.speed >= 0.6 || !v.ai || !v.driver?.alive || !v.drivable || v.burning || v.passengers[0]) continue;
      const sin = Math.sin(v.heading), cos = Math.cos(v.heading);
      const dx = p.pos.x - v.pos.x, dz = p.pos.z - v.pos.z;
      const side = dx * cos - dz * sin, ahead = dx * sin + dz * cos;
      if (side > -v.halfW || Math.abs(p.pos.y - v.pos.y) > 1 || Math.hypot(side - BUS_DOOR.x, ahead - BUS_DOOR.z) > 3.35) continue;
      if (slot.wanted.level) return { label: 'Lose the police before boarding Route 99.' };
      if (sim.missions.active || sim.activities.job) return { label: 'Finish your job before boarding Route 99.' };
      return {
        label: 'Press E to ride Route 99 • Cedar Loop • Free',
        accept: () => {
          this.requested = false;
          this.standing = 0;
          this.destination = this.following(sim.buses.stops[v.atStop] as CedarStop);
          sim.seat(p, v, 1);
          sim.events.emit('vehicleEnter', { vehicle: v, character: p, jacked: false, victim: null });
        },
      };
    }
    return null;
  }

  private following(stop: CedarStop): CedarStop {
    const stops = this.loop!.stops;
    const at = stops.indexOf(stop);
    // The two signs at each stop are in opposite directions.
    return stops[(at + (stop.way ? -2 : 2) + stops.length) % stops.length]!;
  }

  waitHint(slot: PlayerView): string | null {
    if (!this.loop || slot.down || slot.character.state !== 'normal') return null;
    const p = slot.character.pos;
    if (!nearCedarLoop(p.x, p.z)) return null;
    const stop = this.loop.stops.find(s => Math.abs(s.y - p.y) < 1 && Math.hypot(s.x - p.x, s.z - p.z) < 3.4);
    return stop ? '99 • ' + stop.name + ' • Board at the open front door' : null;
  }

  status(sim: Sim, v: Vehicle): string {
    if (v.atStop >= 0) return '99 • ' + (sim.buses.stops[v.atStop] as CedarStop).name + ' • Press F to get off';
    const name = this.destination?.name ?? 'Cedar Loop';
    if (!this.requested) return '99 • Next stop ' + name + ' • Press F to request a stop';
    if (this.standing >= 3) return '99 • Waiting for traffic • Press F again to get off here';
    return '99 • Stop requested • ' + name;
  }

  /** Stay aboard through traffic lights. If the bus is held up the rider
   * can step out early, and is never dependent on the driver resuming. */
  ride(sim: Sim, v: Vehicle, press: boolean, dt: number): void {
    const stopped = v.speed < 0.6;
    this.standing = stopped && v.atStop < 0 ? this.standing + dt : 0;
    const lost = !v.driver?.alive || !v.ai || !v.drivable || v.burning;
    if (v.atStop >= 0) this.destination = this.following(sim.buses.stops[v.atStop] as CedarStop);
    else if (this.destination && this.destination.lane === v.ai?.currentLane()) {
      const d = this.destination;
      if (laneAlong(d.lane, v.pos.x, v.pos.z) > d.s) {
        // A blocked kerb can make the bus pass a stop.
        this.destination = this.following(d);
      }
    }
    const early = this.requested && press && this.standing >= 3;
    if (press || sim.wanted.level > 0) this.requested = true;
    if (lost || (this.requested && stopped && (v.atStop >= 0 || early || this.standing > 30))) {
      if (!sim.playerCtl.exitVehicle(false)) {
        if (lost) sim.playerCtl.ejectPlayer(true);
        else this.requested = false;
      }
    }
  }

  /** One bus each way at most, on the same budget as passing traffic. */
  stream(sim: Sim, arriving: boolean): boolean {
    if (sim.multiplayer || !sim.ambient || !sim.streetCrime.buses || !sim.traffic.density || sim.traffic.onTheClock || sim.wanted.level > 0) return false;
    const p = sim.playerPos();
    if (!nearCedarLoop(p.x, p.z) || (!arriving && this.next > sim.time)) return false;
    if (!this.loop) {
      this.loop = cedarLoop(sim.world);
      sim.buses.addStops(this.loop.stops);
    }
    const way = this.way;
    this.way = way ? 0 : 1;
    const round = this.loop.ways[way];
    this.next = sim.time + 4;
    if (sim.vehicles.some(v => !v.removed && v.ai?.round === round && sim.distToPlayer(v.pos.x, v.pos.z) < 220)) return false;
    // Aim for the stop when close to one, or where the player can see the
    // line on its longer runs (the bridges and the West End).
    let goal: Lane | undefined;
    let distance = 90;
    let at = 0;
    for (const stop of this.loop.stops) {
      if (stop.way !== way) continue;
      const d = Math.hypot(p.x - stop.x, p.z - stop.z);
      if (d < distance) { goal = stop.lane; distance = d; at = stop.s; }
    }
    if (!goal) for (const lane of round) {
      const d = laneDist(lane, p.x, p.z);
      if (d < distance) {
        goal = lane;
        distance = d;
        at = clamp(laneAlong(lane, p.x, p.z), 0, lane.length);
      }
    }
    if (!goal) return false;
    // Work backwards through the bends so a vehicle can arrive on the
    // right approach even when the last straight is shorter than the bus run-in.
    const lanes = [...round];
    let i = lanes.indexOf(goal);
    let to = at;
    while (to - lanes[i]!.length < 240) {
      const lane = lanes[i]!;
      for (let s = Math.min(lane.length - 3, to - (arriving ? 40 : 65)); s >= 3; s -= 9) {
        const x = laneX(lane, s);
        const z = laneZ(lane, s);
        const d = Math.hypot(x - p.x, z - p.z);
        if (d < (arriving ? 35 : 70) || d > 164 || (!arriving && sim.roadVisible(x, z))) continue;
        if (!sim.traffic.isClear(x, z, 14) || !sim.traffic.hasBusGap(lane, x, z)) continue;
        const v = sim.spawnVehicle('bus', x, z, lane.heading, PAINT);
        v.owner = 'traffic';
        v.cedarLoop = true;
        sim.addDriver(v, 'civilian', 'traffic').owner = 'traffic';
        const driver = v.ai!;
        driver.steering = STEERING;
        driver.round = round;
        driver.setLane(lane, s);
        const speed = Math.min(8, lane.speedLimit * 0.5);
        v.vel.x = lane.dx * speed;
        v.vel.z = lane.dz * speed;
        this.next = sim.time + INTERVAL;
        return true;
      }
      i = (i || lanes.length) - 1;
      const previous = lanes[i]!;
      to += previous.length + previous.turns.find(t => t.to === lane)!.length;
    }
    return false;
  }
}
