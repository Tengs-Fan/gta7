// Club Orbit's evening bill. Nobody is locked into a cutscene. The player can
// stand in the aisle, walk up to the stage, answer a question or leave mid-line.
import { Rng } from '../core/rng';
import { CURB_H } from '../world/constants';
import { localX, localZ, toWorld, worldHeading, type Frame } from '../world/frame';
import { inOrbit, MIC, ORBIT_DOOR, RISER, STOOLS } from '../world/orbit';
import type { Character } from './entities';
import { ORBIT_SETS } from './orbitSets';
import { armed, ours, person, stand, walkTo } from './shops';
import type { Sim } from './sim';
import { lineSeconds } from './speech';
import type { PlayerView } from './viewState';

type Cue = { kind: 'line' | 'question'; text: string } | { kind: 'chuckle' | 'laugh' };

function* setList(set: typeof ORBIT_SETS[number]): Generator<Cue, void, boolean> {
  for (const text of set.opener) yield { kind: 'line', text };
  yield { kind: 'chuckle' };
  const hand = yield { kind: 'question', text: set.question };
  for (const text of hand ? set.yes : set.quiet) yield { kind: 'line', text };
  yield { kind: 'chuckle' };
  for (const text of set.closer) yield { kind: 'line', text };
  yield { kind: 'laugh' };
}

// The next comic approaches the mic from the left. The third crosses behind them.
const MARKS = [MIC, { x: 0.02, z: -11.78 }, { x: 4.7, z: -11.78 }];
const WARDROBE = [
  { shirt: 0xb84227, pants: 0x252337, hair: 0x392322, hat: 0x15171e },
  { shirt: 0x089487, pants: 0x152b42, hair: 0x743318, hat: 0 },
  { shirt: 0xedb253, pants: 0x302a36, hair: 0x171313, hat: 0 },
];

export class Orbit {
  private readonly company = { nextId: 840_000, rng: new Rng(0x321881), place: { floor: CURB_H } };
  private readonly marks: Array<{ x: number; z: number }>;
  private readonly comics: Character[] = [];
  private readonly audience: Character[] = [];
  private bartender?: Character;
  private closed = false;
  private waitUntil = 0;
  private act = 0;
  private finished = false;
  private show?: ReturnType<typeof setList>;
  private next = 0;
  private asking = false;
  private hand = false;
  private speaking = false;
  private heardUntil = 0;

  constructor(private readonly sim: Sim, private readonly f: Frame) {
    this.marks = MARKS.map(m => toWorld(f, m.x, m.z));
    sim.events.on('subtitle', ({ speaker, text, duration }) => {
      this.speaking = speaker === ORBIT_SETS[this.act]!.name;
      this.heardUntil = text ? sim.time + duration : 0;
    });
  }

  private evening(): boolean {
    const h = this.sim.clock.hours;
    return h >= 20 || h < 2;
  }

  private free(slot: PlayerView): boolean {
    const sim = this.sim;
    return slot.character.state === 'normal' && !slot.down && !slot.controlLock && !slot.wanted.level
      && !sim.missions.active && !sim.missions.scene && !sim.activities.job && !sim.missions.retryOffer();
  }

  offer(slot: PlayerView): { label: string; accept?: () => void } | null {
    const sim = this.sim;
    const { x, y, z } = slot.character.pos;
    if (Math.abs(x - this.f.x) > 18 || Math.abs(z - this.f.z) > 18 || y > 2.6) return null;
    const inside = inOrbit(this.f, x, z);
    if (!inside && (Math.abs(localX(this.f, x, z) - ORBIT_DOOR.x) > 1.22 || Math.abs(localZ(this.f, x, z)) > 2.55)) return null;
    if (!this.free(slot)) return null;
    if (this.closed) return { label: 'Club Orbit • Show cancelled.' };
    if (this.show) {
      if (!inside) return { label: 'Club Orbit • Show in progress' };
      if (!this.asking || this.hand) return null;
      return {
        label: 'Press E to raise your hand',
        accept: () => {
          this.hand = true;
          sim.player.hailTimer = 1.65;
          this.next = Math.max(this.heardUntil + 0.12, sim.time + 0.67);
        },
      };
    }
    if (!this.evening()) {
      return {
        label: 'Club Orbit • Press E to wait until 8 PM for the open mic',
        accept: () => {
          sim.events.emit('fade', { duration: 1.6 });
          sim.controlLock = 1.6;
          this.waitUntil = sim.time + 0.8;
        },
      };
    }
    if (!inside) return { label: 'Club Orbit • Open mic inside until 2 AM' };
    if (!this.finished) return null;
    const i = (this.act + 1) % ORBIT_SETS.length;
    const set = ORBIT_SETS[i]!;
    return { label: `Press E for ${set.name} • ${set.title}`, accept: () => this.begin(i) };
  }

  private open(): void {
    const sim = this.sim, f = this.f;
    this.bartender = person(sim, this.company, toWorld(f, -2.73, -4.9), worldHeading(f, Math.PI / 2));
    Object.assign(this.bartender.appearance, { wear: 'shirt', shirt: 0xe0cebd, hat: 0 });
    this.bartender.shopAct = 2;
    for (const s of STOOLS) {
      const c = person(sim, this.company, toWorld(f, s.x, s.z), worldHeading(f, s.yaw));
      c.sit = 1;
      c.seatLift = 0.05;
      this.audience.push(c);
    }
    for (const [i, set] of ORBIT_SETS.entries()) {
      const c = person(sim, this.company, this.marks[i]!, f.rot);
      c.pos.y += RISER;
      c.comic = i;
      c.woman = set.woman;
      c.man = !set.woman;
      Object.assign(c.appearance, WARDROBE[i]);
      this.comics.push(c);
    }
  }

  private begin(i: number): void {
    this.act = i;
    this.finished = this.asking = this.hand = false;
    this.next = this.sim.time + 0.65;
    this.show = setList(ORBIT_SETS[i]!);
    this.sim.events.emit('orbitCrowd', { kind: 'prepare' });
  }

  private hush(): void {
    const sim = this.sim;
    if (this.speaking && sim.time < this.heardUntil) sim.events.emit('subtitle', { speaker: '', text: '', duration: 0 });
    this.comics[this.act]!.talk = null;
    sim.player.hailTimer = 0;
  }

  private end(): void {
    this.hush();
    for (const c of this.comics) c.moveSpeed = 0;
    this.hand = this.asking = false;
    this.show = undefined;
  }

  private perform(inside: boolean, atMic: boolean): void {
    const sim = this.sim, comic = this.comics[this.act]!;
    // The set still runs for the people at their tables if you step outside.
    if (!inside && comic.talk) this.hush();
    if (sim.time >= this.heardUntil || !this.speaking) comic.talk = null;
    if (sim.time < this.next || sim.time < this.heardUntil || !atMic) return;
    const cue = this.show!.next(this.hand);
    this.asking = false;
    if (cue.done) {
      this.end();
      this.finished = true;
      return;
    }
    const item = cue.value;
    if ('text' in item) {
      const speaker = ORBIT_SETS[this.act]!.name;
      const duration = lineSeconds(speaker, item.text);
      this.asking = item.kind === 'question';
      if (inside) {
        comic.talk = { speaks: true, to: sim.player, gives: null };
        sim.events.emit('subtitle', { speaker, text: item.text, duration });
      }
      this.next = sim.time + duration + (this.asking ? 2.95 : 0.12);
    } else {
      const finale = item.kind === 'laugh';
      if (inside) sim.events.emit('orbitCrowd', { kind: item.kind });
      for (const [i, c] of this.audience.entries()) {
        c.ovation = { age: -((i * 5) % 8) * 0.073, finale };
      }
      this.next = sim.time + (finale ? 3.35 : 1.62);
    }
  }

  update(dt: number): void {
    const sim = this.sim, p = sim.player;
    const { x, y, z } = p.pos;
    const d = Math.max(Math.abs(x - this.f.x), Math.abs(z - this.f.z));
    if (this.waitUntil && sim.time >= this.waitUntil) {
      this.waitUntil = 0;
      if (!sim.wanted.level && !sim.missions.active && d < 18) sim.clock.set(20);
    }
    if (!this.bartender) {
      if (d > 32 || !this.evening()) return;
      this.open();
    }
    if (d > 50 || (!this.evening() && !this.show && d > 18)) {
      if (this.show) this.end();
      for (const c of [...this.comics, ...this.audience, this.bartender!]) c.removed = true;
      this.comics.length = this.audience.length = 0;
      this.bartender = undefined;
      this.closed = this.finished = false;
      this.act = 0;
      return;
    }
    for (const c of this.audience) {
      if (c.ovation && (c.ovation.age += dt) > (c.ovation.finale ? 3 : 1.52)) c.ovation = undefined;
    }
    const inside = y < 2.6 && inOrbit(this.f, x, z);
    const slot = sim.players[0]!;
    if (!this.closed && ((inside && ((p.aiming && armed(slot)) || p.shotTimer > 0 || p.punchTimer > 0))
      || !ours(this.bartender!) || this.bartender!.hurtTimer > 0 || this.comics.some(c => !ours(c) || c.hurtTimer > 0)
      || this.audience.some(c => !ours(c) || c.hurtTimer > 0))) {
      this.closed = true;
      for (const c of [...this.comics, ...this.audience, this.bartender!]) {
        c.sit = c.seatLift = c.moveSpeed = c.shopAct = 0;
        c.ovation = undefined;
        if (ours(c)) {
          c.brain!.mode = 'cower';
          c.brain!.modeTimer = 360;
        }
      }
    }
    if (this.closed || (this.show && !this.free(slot))) {
      if (this.show) this.end();
      return;
    }
    if (!this.show && inside && !this.finished && this.evening() && this.free(slot)) this.begin(this.act);
    if (!this.show) return;
    let atMic = false;
    for (let i = 0; i < this.comics.length; i++) {
      const c = this.comics[i]!;
      const k = (i - this.act + this.comics.length) % this.comics.length;
      const mark = this.marks[k]!;
      const occupied = !k && Math.hypot(p.pos.x - mark.x, p.pos.z - mark.z) < 0.72;
      if (walkTo(sim, c, mark, 1.43, dt, occupied ? 0.92 : 0.06)) {
        stand(c, worldHeading(this.f, k === 1 ? 0.81 : k === 2 ? -0.81 : 0), dt);
        if (!k) atMic = true;
      }
    }
    if (p.hailTimer > 0) p.hailTimer = Math.max(0, p.hailTimer - dt);
    this.perform(inside, atMic);
  }
}
