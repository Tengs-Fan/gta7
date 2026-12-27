// Dry Creek, Gas & Grits. The driver calls Tess out with the horn and can
// pull away at any point. Nobody pays until she has finished at the wheel.
import { angleDiff, clamp, moveAngleTowards, type V2 } from '../core/math';
import { Rng } from '../core/rng';
import { SERVICE_PAD } from '../world/country/gasGrits';
import { rectContains } from '../world/layout';
import { randomAppearance } from './appearance';
import { makeBrain, type PedBrain } from './brains';
import type { Character, Vehicle } from './entities';
import { entryWorld } from './entry';
import { walkAround } from './shortWalk';
import type { Sim } from './sim';
import { lineSeconds } from './speech';
import type { PlayerView } from './viewState';

export const REPAIR_COST = 75;
/** Set the socket, pull four times, then bring the wrench back. */
const SET = 0.52, TURN = 0.675, STROKES = 4;
export const REPAIR_TIME = SET + STROKES * TURN + 0.38;
export const wrenchTurns = (t: number) => clamp((t - SET) / TURN, 0, STROKES);
export const MECHANIC = 'Tess';
export const GARAGE_LINES = {
  puncture: "Sidewall's gone. Got a spare right here.",
  body: "Seventy-five bucks for the lot. Sit tight.",
  bad: "Oh, honey. What did you hit?",
  fixed: "There you go. Easy on the bends through the pass.",
  lodge: "If you see June up at the lodge, tell her I found her wrench.",
  spare: "All set. And try to leave some road for the next guy.",
} as const;
const POST = { x: -788, z: -303.2 };
const gap = (a: V2, b: V2) => Math.hypot(a.x - b.x, a.z - b.z);

interface Repair {
  car: Vehicle;
  wheel: V2;
  parked: V2;
  deadline: number;
  greeted: boolean;
}

export class GasGrits {
  attendant?: Character;
  private order?: Repair;
  private steps: V2[] = [];
  private retryHome = 0;
  private repairs = 0;
  private speaking = false;
  private busyUntil = 0;

  constructor(private readonly sim: Sim) {
    sim.events.on('subtitle', ({ speaker, text, duration }) => {
      this.speaking = speaker === MECHANIC && !!text;
      this.busyUntil = text ? sim.time + duration : 0;
    });
  }

  private closed(): boolean {
    const w = this.sim.world;
    return w.layout.country.places.town.pumps.some((i) => w.grid.colliders[w.propColliders[i]!]!.broken);
  }

  /** One attendant per visit. A blast can close the forecourt for the rest of the game. */
  stream(player: V2): void {
    const c = this.attendant;
    const d = gap(POST, player);
    if (c) {
      if (d > 155 && (c.removed || gap(c.pos, player) > 110)) {
        if (!c.removed) this.sim.removeCharacter(c);
        this.attendant = this.order = undefined;
        this.steps = [];
      }
      return;
    }
    if (d > 108 || this.closed()) return;
    if (this.sim.characters.some((q) => !q.removed && gap(q.pos, POST) < 1) ||
        this.sim.vehicles.some((v) => !v.removed && gap(v.pos, POST) < v.halfL + 0.6)) return;
    const look = randomAppearance(new Rng(7319), 'civilian');
    look.shirt = 0x245965;
    look.pants = 0x313841;
    const tess = this.attendant = this.sim.spawnCharacter('civilian', POST.x, POST.z, look);
    tess.woman = true;
    tess.heading = -0.18;
    tess.brain = makeBrain('browse');
    tess.brain.mechanic = { elapsed: 0 };
  }

  /** Only the driver can order a repair. E is a siren in police vehicles. */
  private customer(slot: PlayerView): Vehicle | null {
    const p = slot.character, v = p.vehicle;
    if (!v || !rectContains(SERVICE_PAD, v.pos.x, v.pos.z, 5) || p.state !== 'inVehicle' || v.driver !== p) return null;
    if (v.spec.class !== 'car' || v.spec.police || v.removed || !v.drivable || slot.down ||
        this.sim.missions.active || this.sim.activities.jobOf(slot.id)) return null;
    return v;
  }

  /** Include cars left by the pumps when choosing a wheel and on the way home. */
  private forecourt(): Vehicle[] {
    return this.sim.vehicles.filter(v => !v.removed && v.speed < 1 && rectContains(SERVICE_PAD, v.pos.x, v.pos.z, 12));
  }

  /** A customer on foot can ask about a lost work order between repairs. */
  get atCounter(): Character | undefined {
    if (this.onDuty() && !this.order && gap(this.attendant!.pos, POST) < 1.5) return this.attendant;
    return undefined;
  }

  private onDuty(): boolean {
    const c = this.attendant;
    return !!c && !c.removed && c.alive && c.state === 'normal' && c.staggerTimer <= 0 && c.brain?.mode === 'browse' && !this.closed();
  }

  private blocked(slot: PlayerView, v: Vehicle): string | null {
    if (!this.onDuty()) return 'Gas & Grits • Service bay closed';
    if (gap(this.attendant!.pos, POST) > 25) return 'Tess is heading back to the station';
    if (slot.wanted.level > 0) return 'Lose the cops before asking for repairs';
    if (v.burning) return 'Get the burning car away from the pumps!';
    if (v.health >= v.spec.health && !v.flat.includes(true) && !v.dents.length) return 'Gas & Grits • Your car is in good shape';
    if (!rectContains(SERVICE_PAD, v.pos.x, v.pos.z) || v.speed > 0.4) return 'Stop in the yellow box for repairs';
    if (slot.progress.money < REPAIR_COST) return `Gas & Grits • You need $${REPAIR_COST} for repairs`;
    return null;
  }

  /** Pan with the last few strides so the mechanic walks into the shot. */
  get serviceWheel(): number | undefined {
    const c = this.attendant;
    if (!this.order || !c || gap(c.pos, this.order.wheel) > 7) return;
    return c.brain?.mechanic?.target?.index;
  }

  prompt(slot: PlayerView): string | null {
    const car = slot.character.vehicle;
    if (!car || slot.down || slot.character.state !== 'inVehicle' || this.sim.missions.active) return null;
    if (car.driver === slot.character && car.speed <= 0.4 && (car.spec.class !== 'car' || car.spec.police) &&
        rectContains(SERVICE_PAD, car.pos.x, car.pos.z)) return 'Gas & Grits • Civilian cars only';
    const v = this.customer(slot);
    if (!v) return null;
    if (!rectContains(SERVICE_PAD, v.pos.x, v.pos.z) && v.health >= v.spec.health && !v.flat.includes(true)) return null;
    if (this.order) {
      const t = this.attendant!.brain!.mechanic!.elapsed;
      return t > 0 ? `Tess is working • Stay parked for ${Math.ceil(REPAIR_TIME - t)} s` : 'Tess is on her way • Press H to cancel';
    }
    return this.blocked(slot, v) ?? `Press H to call Tess • Repairs $${REPAIR_COST}`;
  }

  /** Start at a puncture. Otherwise favour the rear axle in the driver's view.
   * Try another wheel if a pump island blocks the short walk. */
  call(slot: PlayerView): void {
    const v = this.customer(slot);
    if (!v) return;
    if (this.order) {
      if (!this.attendant!.brain!.mechanic!.elapsed) this.finish(false);
      return;
    }
    if (this.blocked(slot, v)) return;
    const from = this.attendant!.pos;
    const options = [2, 3, 0, 1].map((i) => {
      const side = i % 2 ? -1 : 1, z = (i < 2 ? 0.6 : -0.6) * v.halfL;
      const at = entryWorld(v, { x: side * (v.halfW + 0.88), z });
      const wheel = entryWorld(v, { x: side * v.halfW, z });
      const rank = v.flat[i] ? 0 : i >= 2 ? 1 : 2;
      return { at, wheel, i, rank };
    }).sort((a, b) => a.rank - b.rank || gap(a.at, from) - gap(b.at, from));
    const parked = this.forecourt();
    for (const { at, wheel, i } of options) {
      const walk = walkAround(this.sim.world, from, at, parked);
      if (!walk) continue;
      this.steps = walk.slice(1);
      this.attendant!.brain!.mechanic!.target = { car: v, index: i };
      this.order = { car: v, parked: { x: v.pos.x, z: v.pos.z }, wheel, deadline: this.sim.time + 20, greeted: false };
      return;
    }
    this.say('Tess needs a clear path to the wheels.');
  }

  atPost(c: Character, b: PedBrain, dt: number): boolean {
    if (b.mode !== 'browse' && b.mode !== 'wander') {
      this.steps = [];
      return false;
    }
    // After a scare let her leave the scene first. Walk back as soon as the
    // crowd disperses. A driver dodged on the forecourt can displace her too.
    if (!this.order && !this.steps.length && gap(c.pos, POST) > 0.18 && this.sim.time >= this.retryHome) {
      const walk = this.sim.crowd.clearAt(POST.x, POST.z) && walkAround(this.sim.world, c.pos, POST, this.forecourt());
      if (walk) {
        this.steps = walk.slice(1);
        b.mode = 'browse';
      } else this.retryHome = this.sim.time + 1;
    }
    if (b.mode !== 'browse') return false;
    c.act = 'none';
    c.regard = null;
    if (this.order && !this.order.greeted && gap(c.pos, this.order.wheel) < 5) {
      const v = this.order.car;
      this.order.greeted = true;
      this.speak(v.flat.includes(true) ? GARAGE_LINES.puncture : v.condition < 0.34 ? GARAGE_LINES.bad : GARAGE_LINES.body);
    }
    const p = this.steps[0];
    if (p) {
      const d = gap(c.pos, p);
      if (d > 0.075) {
        this.sim.peds.steerTo(c, p.x, p.z, Math.min(2.1, 7 * d), dt);
        return true;
      }
      this.steps.shift();
    }
    c.moveSpeed = 0;
    if (this.steps.length) return true;
    if (this.order) {
      const { wheel } = this.order;
      const facing = Math.atan2(wheel.x - c.pos.x, wheel.z - c.pos.z);
      c.heading = moveAngleTowards(c.heading, facing, 9 * dt);
      if (Math.abs(angleDiff(c.heading, facing)) > 0.08 || c.speed > 0.3) return true;
      c.act = 'help';
      const work = b.mechanic!;
      const before = Math.round(wrenchTurns(work.elapsed));
      work.elapsed += dt;
      // The pawl only clicks as the handle returns. Cross the half-turn once,
      // even when the simulation runs at a different rate from the display.
      if (Math.round(wrenchTurns(work.elapsed)) > before) {
        this.sim.events.emit('ratchet', { x: wheel.x, y: c.pos.y + 0.32, z: wheel.z });
      }
    } else {
      c.act = 'wait';
      c.heading = moveAngleTowards(c.heading, -0.18, 4 * dt);
      if (gap(c.pos, this.sim.player.pos) < 19) c.regard = this.sim.player;
    }
    return true;
  }

  /** Recheck after vehicle physics and damage, before taking any money. */
  update(): void {
    if (this.speaking && this.sim.time >= this.busyUntil) this.speaking = false;
    if (this.speaking && !this.onDuty()) this.silence();
    if (!this.order) return;
    const sim = this.sim, slot = sim.players[0]!;
    const { car, parked, deadline } = this.order;
    const active = sim.time < deadline && this.customer(slot) === car && gap(parked, car.pos) < 0.32 && !this.blocked(slot, car);
    if (active && this.attendant!.brain!.mechanic!.elapsed < REPAIR_TIME) return;
    this.finish(active && slot.progress.spend(REPAIR_COST));
  }

  private finish(paid: boolean): void {
    const sim = this.sim, slot = sim.players[0]!;
    const c = this.attendant!, work = c.brain!.mechanic!;
    if (paid) {
      this.order!.car.repair();
      sim.events.emit('money', { amount: -REPAIR_COST, ...slot.tag });
      this.say(`Gas & Grits • Car repaired for $${REPAIR_COST}`);
      const farewells = [GARAGE_LINES.fixed, GARAGE_LINES.lodge, GARAGE_LINES.spare];
      this.speak(farewells[this.repairs++ % farewells.length]!);
    } else {
      this.silence();
      this.say('Repair cancelled • No charge');
    }
    c.act = 'none';
    work.elapsed = 0;
    work.target = undefined;
    this.order = undefined;
    this.steps = [];
  }

  private speak(text: string): void {
    if (this.sim.time < this.busyUntil) return;
    this.sim.events.emit('subtitle', { speaker: MECHANIC, text, duration: lineSeconds(MECHANIC, text) });
  }

  private silence(): void {
    if (this.speaking) this.sim.events.emit('subtitle', { speaker: '', text: '', duration: 0 });
  }

  private say(text: string): void {
    this.sim.events.emit('message', { text, duration: 3.2 });
  }
}
