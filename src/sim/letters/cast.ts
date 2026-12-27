import { toWorld } from '../../world/frame';
import { KESTREL_CAIRN } from '../../world/country/kestrelTrail';
import { NELL } from '../../world/country/mailRound';
import type { Character } from '../entities';
import type { Sim } from '../sim';
import type { MailScene } from './lines';
import type { MailStage } from './state';
import { MAIL_DEPUTY } from './trail';

export const VIC = toWorld(KESTREL_CAIRN, 1.72, 1.45);

// The role tag picks the scan, independently of spawn order. The same
// uniforms are used to dye the scan and to dress the loading fallback.
const cast = {
  ditch: {
    ...MAIL_DEPUTY, missionTag: 'mail_deputy', heading: 2.03, woman: false,
    shirt: 0x24446c, pants: 0x192332, hat: 0, hair: 0x382b1c, skin: 0xd8a47f, height: 1.03, build: 1.07,
  },
  counter: {
    ...NELL, missionTag: 'mail_nell', heading: 0, woman: true,
    shirt: 0x10717b, pants: 0x193749, hat: 0, hair: 0x251a16, skin: 0xad734e, height: 0.99, build: 0.94,
  },
  bird: {
    ...VIC, missionTag: 'mail_vic', heading: -0.4, woman: false,
    shirt: 0xcb3e29, pants: 0x20303d, hat: 0x192332, hair: 0xbfbab2, skin: 0xd8a47f, height: 0.98, build: 1.01,
  },
};

function actorFor(stage: MailStage) {
  switch (stage) {
    case 'corn': return cast.ditch;
    case 'market': case 'round': return cast.counter;
    case 'summit': case 'decide': case 'sent': case 'kept': return cast.bird;
    default: return undefined;
  }
}

/** Only the person in this stop needs a body. A scene can resume after any
 * trip away, including a trip to the hospital or an interrupted delivery. */
export class MailCast {
  private role?: typeof cast[keyof typeof cast];
  private actor?: Character;
  private speaker?: Character;

  constructor(private readonly sim: Sim) {}

  update(stage: MailStage): void {
    const sim = this.sim;
    const role = actorFor(stage);
    const distance = role ? sim.distToPlayer(role.x, role.z) : Infinity;
    if (this.role && (role !== this.role || distance > 95)) this.clear();
    if (!role || distance > 73 || this.actor || stage === 'sent' || stage === 'kept') return;
    this.role = role;
    const { x, z, heading, woman, missionTag, ...costume } = role;
    const c = this.actor = sim.spawnCharacter('mission', x, z, costume);
    c.owner = 'mission';
    c.missionTag = missionTag;
    c.persistent = true;
    c.heading = heading;
    c.woman = woman;
  }

  present(scene: MailScene): boolean {
    const c = this.actor;
    if (!c || !c.alive || c.removed || c.state !== 'normal' || c.staggerTimer > 0) return false;
    return (scene === 'ditch' && this.role === cast.ditch)
      || (scene === 'counter' && this.role === cast.counter)
      || (scene === 'bird' && this.role === cast.bird);
  }

  speak(scene: MailScene, index: number): Character | undefined {
    this.quiet();
    const c = scene === 'garage' ? this.sim.peds.gasGrits?.atCounter :
      this.present(scene) || scene === 'sent' || scene === 'kept' ? this.actor : undefined;
    if (!c) return;
    this.speaker = c;
    const p = this.sim.player;
    if (scene !== 'ditch') c.heading = Math.atan2(p.pos.x - c.pos.x, p.pos.z - c.pos.z);
    else c.act = 'call';
    c.talk = { to: p, speaks: true, gives: scene === 'counter' && index === 2 || scene === 'bird' && index === 7 ? 'envelope' : null };
    return c;
  }

  quiet(): void {
    if (this.speaker) {
      this.speaker.talk = null;
      if (this.speaker.act === 'call') this.speaker.act = 'none';
    }
    this.speaker = undefined;
  }

  clear(): void {
    this.quiet();
    if (this.actor && !this.actor.removed) this.sim.removeCharacter(this.actor);
    this.actor = this.role = undefined;
  }
}
