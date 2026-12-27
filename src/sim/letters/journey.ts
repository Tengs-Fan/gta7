// A parallel story that lives in free roam. Never occupy the mission slot
// or take away a vehicle, the camera or control of the player for a line.
import { isKestrel } from '../../world/country/kestrel';
import { drivewayEdge, TRAM_PADS } from '../../world/country/kestrelRoute';
import { WEST_BOX } from '../../world/country/westCity';
import { rectContains } from '../../world/layout';
import type { Vehicle } from '../entities';
import { holdOwnCar, isOwnCar } from '../ownCar';
import type { Sim } from '../sim';
import { lineSeconds } from '../speech';
import { registerSystem } from '../systems';
import type { PlayerView, ViewState } from '../viewState';
import { frameSpeaker, freeLook, leaveShot } from './conversation';
import { MailCast } from './cast';
import { MAIL_LINES, type MailScene } from './lines';
import { canPost, MAIL_ROUND, offerMailBike, releaseMailBike } from './round';
import { LAKE_START, salvageTargets, takeSatchel } from './salvage';
import { forgetMail, mailEnding, mailState, trackedMail, type MailState, type MailStage } from './state';
import { BIRD, CORN, MAIL_TITLE, POST_OFFICE, mailGoal } from './trail';

export const EXPRESS = 100;
const journeys = new WeakMap<ViewState, Journey>();
const save = (sim: ViewState) => sim.events.emit('saveRequested', { poi: 'auto' });
const notice = (sim: ViewState, text: string) => sim.events.emit('message', { text, duration: 5 });
const read = (sim: Sim) => sim.events.emit('screenOpen', { screen: 'letters' });

function unavailable(sim: Sim): boolean {
  return !!(sim.missions.active || sim.activities.busy || sim.playerDown || sim.missions.opening ||
    sim.controlLock || sim.wanted.level || !sim.player.alive || sim.missions.retryOffer() || sim.missions.retryAfterCops());
}

function underCover(sim: Sim): boolean {
  const p = sim.player.pos;
  return sim.distToPlayer(CORN.x, CORN.z) <= 2.9 && sim.world.coverAt(p.x, p.z);
}

function besideBird(sim: Sim): boolean {
  return sim.player.state === 'normal' && sim.player.onGround && Math.abs(sim.player.pos.y - 168) < 0.6 &&
    sim.distToPlayer(BIRD.x, BIRD.z) <= 2.1;
}

type Talk = { scene: MailScene; index: number; next: number; local: boolean };

class Journey {
  private readonly cast: MailCast;
  private readonly off: () => void;
  private talk?: Talk;
  private ownLine = false;
  private heardUntil = 0;
  private offeredBike = false;
  private parked?: { car: Vehicle; trip: 'lake' | 'tram' };

  constructor(readonly sim: Sim, readonly mail: MailState) {
    this.cast = new MailCast(sim);
    this.off = sim.events.on('subtitle', ({ duration }) => {
      this.ownLine = false;
      this.heardUntil = sim.time + duration;
    });
  }

  dispose(): void {
    this.interrupt();
    this.cast.clear();
    this.releaseCar();
    this.off();
    releaseMailBike(this.sim);
  }

  private quiet(): void {
    this.cast.quiet();
    if (this.ownLine && this.sim.time < this.heardUntil) {
      this.sim.events.emit('subtitle', { speaker: '', text: '', duration: 0 });
    }
    this.ownLine = false;
  }

  interrupt(): void {
    this.quiet();
    leaveShot(this.sim);
    this.talk = undefined;
  }

  begin(scene: MailScene, delay = 0): void {
    this.interrupt();
    const local = scene === 'garage' || scene === 'counter' || scene === 'ditch' || scene === 'bird';
    this.talk = { scene, index: 0, next: this.sim.time + delay, local };
  }

  advance(stage: MailStage): void {
    this.mail.stage = stage;
    save(this.sim);
  }

  private closeEnough(scene: MailScene): boolean {
    const sim = this.sim;
    if (sim.player.state !== 'normal') return false;
    if (scene === 'ditch') return this.cast.present(scene) && underCover(sim);
    const goal = mailGoal(sim, this.mail);
    if (!goal || sim.distToPlayer(goal.x, goal.z) > goal.radius + 1.7) return false;
    return scene === 'garage' ? !!sim.peds.gasGrits?.atCounter : this.cast.present(scene);
  }

  private finish(scene: MailScene): void {
    const sim = this.sim;
    this.interrupt();
    switch (scene) {
      case 'garage': this.advance('hollister'); break;
      case 'ditch': this.advance('launch'); break;
      case 'counter': {
        this.advance('round');
        this.lend();
        notice(sim, 'Deliver all three letters. Beat 1:40 for a $200 tip.');
        break;
      }
      case 'bird':
        this.advance('decide');
        if (besideBird(sim)) read(sim);
        break;
      case 'delivered': case 'sunday':
        this.mail.callback = -1;
        save(sim);
        break;
    }
  }

  private speak(talk: Talk): void {
    const sim = this.sim;
    const line = MAIL_LINES[talk.scene][talk.index];
    if (!line) return this.finish(talk.scene);
    const [speaker, text] = line;
    const duration = lineSeconds(speaker, text);
    const who = this.cast.speak(talk.scene, talk.index);
    if (talk.local) frameSpeaker(sim, talk.scene, talk.index, who);
    talk.index++;
    sim.events.emit('subtitle', { speaker, text, duration });
    this.ownLine = true;
    talk.next = sim.time + duration + 0.22;
  }

  /** Both the last bag and Vic are beyond traffic streaming range and even
   * the 240 m at which Kai's own truck normally returns to the safehouse. */
  private keepCar(trip: 'lake' | 'tram'): void {
    const car = this.sim.playerCtl.lastVehicle;
    if (this.parked || !car || car.removed || car.driver || !car.drivable || car.spec.boat) return;
    const { x, z } = car.pos;
    if (trip === 'lake' ? this.sim.distToPlayer(x, z) > 105 :
        drivewayEdge(x, z) > 2 && !rectContains(TRAM_PADS[0], x, z, 2)) return;
    if (isOwnCar(car)) holdOwnCar(car, true);
    else if (car.persistent) return;
    else car.persistent = true;
    this.parked = { car, trip };
  }

  private releaseCar(): void {
    if (!this.parked) return;
    const { car } = this.parked;
    if (isOwnCar(car)) holdOwnCar(car, false);
    else car.persistent = false;
    this.parked = undefined;
  }

  private parking(dt: number): void {
    const sim = this.sim, m = this.mail, job = sim.activities.job;
    if (!this.parked) {
      if (m.tracking && (m.stage === 'base' || m.stage === 'summit' || m.stage === 'decide') &&
          job?.kind === 'skyTram' && job.from === 0 && job.elapsed <= dt) this.keepCar('tram');
      return;
    }
    const { car, trip } = this.parked;
    if (sim.playerDown || car.removed || car.driver || !car.drivable) return this.releaseCar();
    if (trip === 'tram') {
      // The ending turns tracking off while we're still on the summit.
      const { x, z } = sim.playerPos();
      if (job?.kind !== 'skyTram' && (!isKestrel(x, z) || sim.distToPlayer(car.pos.x, car.pos.z) < 45)) this.releaseCar();
    } else {
      const distance = sim.distToPlayer(LAKE_START.x, LAKE_START.z);
      if (distance > 330 || (m.stage === 'scope' && distance < 85 && sim.player.state === 'normal')) this.releaseCar();
    }
  }

  private lend(): void {
    if (!this.offeredBike) this.offeredBike = !!offerMailBike(this.sim);
  }

  update(dt: number): void {
    const sim = this.sim, m = this.mail;
    this.cast.update(m.stage);
    this.parking(dt);
    const t = this.talk;
    if (t?.local) freeLook(sim);
    if (this.ownLine && sim.time >= this.heardUntil) this.quiet();
    if (unavailable(sim)) {
      if (t?.local) this.interrupt();
      else if (t) {
        // A call waits for another job or a chase to finish. If the interruption
        // came mid-sentence, Lou repeats just that line when the coast clears.
        if (this.ownLine) {
          this.quiet();
          t.index--;
          t.next = sim.time + 1;
        } else t.next += dt;
      }
      return;
    }
    if (t?.local && !this.closeEnough(t.scene)) {
      this.interrupt();
      notice(sim, t.scene === 'ditch' ? 'Stay in the corn to listen.' : 'Come back to finish the conversation.');
      return;
    }
    if (t && sim.time >= t.next && sim.time >= this.heardUntil) this.speak(t);
    if (m.callback >= 0) {
      m.callback = Math.max(0, m.callback - dt);
      if (m.callback === 0 && !this.talk) this.begin(m.stage === 'sent' ? 'delivered' : 'sunday');
    }
    if (m.stage === 'round') {
      // Resuming a save puts Kai back at a hotel. The tip is for time on
      // the Southbank route, whether or not he asked the phone to guide him.
      const { x, z } = sim.playerPos();
      if (rectContains(WEST_BOX, x, z)) m.seconds += dt;
      if (m.tracking && !this.offeredBike && sim.distToPlayer(POST_OFFICE.x, POST_OFFICE.z) < 18) this.lend();
      return;
    }
    if (!m.tracking) return;
    if (m.stage === 'lake') {
      // A save at the hotel can bring us back in a different car, mid-search.
      if (!this.parked && sim.player.state === 'normal' && sim.player.onGround) {
        const { walk, head } = sim.world.layout.country.lakeland.dock;
        const { x, z } = sim.player.pos;
        if (rectContains(walk, x, z) || rectContains(head, x, z)) this.keepCar('lake');
      }
      const mask = takeSatchel(sim, m.salvage);
      if (mask === m.salvage) return;
      m.salvage = mask;
      if (mask !== 7) {
        notice(sim, 'Dry bag recovered  ·  ' + (3 - salvageTargets(sim.time, mask).length) + ' / 3');
        save(sim);
      } else {
        this.advance('scope');
        notice(sim, 'Two more postcards  ·  See the sketch on your phone');
        this.begin('rescued');
      }
    } else if (m.stage === 'base') {
      // The tram, a ride up Switchback Road, or arriving on foot all count.
      const { x, y, z } = sim.playerPos();
      if (x < -3200 && z < -850 && y >= 129 && (sim.player.onGround || sim.player.vehicle?.spec.class === 'car')) {
        this.advance('summit');
        this.begin('trail', 0.6);
      }
    }
  }

  private post(): void {
    const m = this.mail, sim = this.sim;
    const stop = MAIL_ROUND[m.delivery++]!;
    if (m.delivery < MAIL_ROUND.length) {
      notice(sim, stop.label + '  ·  Delivered ' + m.delivery + ' / ' + MAIL_ROUND.length);
      save(sim);
      return;
    }
    const amount = m.seconds <= EXPRESS ? 500 : 300;
    sim.progress.addMoney(amount);
    sim.events.emit('money', { amount });
    releaseMailBike(sim);
    this.advance('base');
    this.begin('route', 0.7);
    notice(sim, 'Three letters delivered  ·  ' + (amount === 500 ? '$300 + $200 tip' : '$300') + '  ·  Nell found your fifth card');
  }

  offer(): { label: string; accept?(): void } | undefined {
    const sim = this.sim, m = this.mail, p = sim.player;
    if (unavailable(sim)) return;
    const talk = this.talk;
    if (talk?.local && this.closeEnough(talk.scene)) {
      if (!talk.index || talk.scene === 'ditch') return { label: talk.scene === 'ditch' ? 'Stay hidden and listen' : 'Listening…' };
      return { label: 'Press E to skip a line', accept: () => { this.quiet(); talk.next = sim.time; } };
    }
    const goal = mailGoal(sim, m);
    if (!goal || sim.distToPlayer(goal.x, goal.z) > goal.radius) return;
    if (m.stage === 'round') {
      if (!canPost(sim, m.delivery)) return { label: 'Stop by the slot on foot or on a bike' };
    } else if (p.state !== 'normal' || !p.onGround ||
      Math.abs(p.pos.y - sim.world.groundHeight(goal.x, goal.z)) > 0.75) return;

    const press = (action: string, run: () => void) => ({
      label: 'Press E to ' + action,
      accept: () => { m.tracking = true; run(); },
    });
    const away = { label: 'Come back when things have settled down' };
    switch (m.stage) {
      case 'books':
        return press('take the postcard for Lou', () => {
          this.advance('tess');
          this.begin('books');
          read(sim);
        });
      case 'tess':
        if (sim.peds.gasGrits?.atCounter) return press('ask Tess about the book', () => this.begin('garage'));
        return press('check the work order', () => {
          this.advance('hollister');
          this.begin('receipt');
        });
      case 'hollister':
        return press('check the mailbox', () => {
          this.advance('corn');
          this.begin('field');
          read(sim);
        });
      case 'corn':
        if (!this.cast.present('ditch')) return away;
        if (!underCover(sim)) return { label: 'Get inside the corn to listen' };
        return press('listen to the deputy', () => this.begin('ditch'));
      case 'launch':
        return press('look for the missing mail', () => {
          this.keepCar('lake');
          this.advance('lake');
          this.begin('ramp');
        });
      case 'lake':
        if (!m.tracking) return press('resume the search for the red bags', () => {
          this.keepCar('lake');
          save(sim);
        });
        return;
      case 'market':
        if (!this.cast.present('counter')) return away;
        return press('show Nell the clock stamp', () => this.begin('counter'));
      case 'round': return press('post a letter at ' + MAIL_ROUND[m.delivery]!.label, () => this.post());
      case 'summit':
        if (!this.cast.present('bird')) return away;
        return press('talk to Vic', () => this.begin('bird'));
      case 'decide': return press('read your last postcard', () => read(sim));
      default: return;
    }
  }
}

function journey(sim: Sim, state: MailState): Journey {
  let j = journeys.get(sim);
  if (j?.mail !== state) {
    j?.dispose();
    journeys.set(sim, j = new Journey(sim, state));
  }
  return j;
}

export function mailOffer(sim: Sim, slot: PlayerView) {
  if (slot.id !== 0) return;
  const state = mailState(sim);
  return state ? journey(sim, state).offer() : undefined;
}

/** Called after settling Wheels. The ordinary Hot Delivery marker stays live. */
export function inviteMail(sim: Sim): void {
  const mail = mailState(sim);
  if (!mail || mail.stage !== 'books') return;
  mail.tracking = true;
  journey(sim, mail).begin('wheels', 6);
}

export function trackMail(view: ViewState, track: boolean): void {
  const state = mailState(view);
  if (!state || state.tracking === track || mailEnding(view.players[0]!.progress)) return;
  state.tracking = track;
  if (!track) journeys.get(view)?.interrupt();
  save(view);
}

/** The lens has stayed over the same three hills as the drawing. */
export function matchMail(sim: Sim): void {
  const mail = trackedMail(sim);
  if (mail?.stage !== 'scope' || sim.interactions.lookout !== 'opal') return;
  const j = journey(sim, mail);
  sim.interactions.lookout = false;
  j.advance('market');
  j.begin('clock');
  read(sim);
}

export function canChoose(view: ViewState): boolean {
  const j = journeys.get(view);
  return !!j && j.mail.stage === 'decide' && !unavailable(j.sim) && besideBird(j.sim);
}

export function chooseEnding(view: ViewState, choice: 'sent' | 'kept'): void {
  if (!canChoose(view)) return;
  const j = journeys.get(view)!;
  j.mail.tracking = false;
  j.mail.callback = choice === 'sent' ? 75 : 8;
  j.advance(choice);
  j.begin(choice);
  view.events.emit('big', { text: MAIL_TITLE, sub: choice === 'sent' ? 'Special delivery' : 'Under the bird', style: 'passed', duration: 4 });
}

registerSystem({
  id: 'letters',
  slot: 'afterMissions',
  update(sim, dt) {
    const m = mailState(sim);
    if (m) journey(sim, m).update(dt);
  },
  reset(sim) {
    journeys.get(sim)?.dispose();
    journeys.delete(sim);
    forgetMail(sim.progress);
  },
});
