// The contacts in person: Mama Lou at her garage, Dex Moreau at his tower's door and Vera Salgado at her hotel's, each
// a character of the sim beside the marker their work starts on, while the player is about. They turn to him, talk while
// a line of theirs is up, put their hands up at a gun, duck when it is fired and mind being walked into; nothing kills
// them (CombatSystem.damageCharacter passes them by), so no save can be left without the one who gives its next job.
// The scenes a mission plays with them (MissionCtx.inPerson) are cut here; render/sceneCamera.ts films them.
//
// Nothing here draws sim.rng or takes one of sim.newId's: a run with a contact in it goes as it did without one.

import { moveAngleTowards } from '../../core/math';
import { inPlanRect } from '../../world/frame';
import type { StaticWorld } from '../../world/staticWorld';
import { makeBrain } from '../brains';
import { Character, type Appearance, type Vehicle } from '../entities';
import { pullSheet } from '../ownCar';
import type { Sim } from '../sim';
import { isGun } from '../specs';
import { lineSeconds } from '../speech';
import { registerSystem } from '../systems';
import { angelsShare, type Share } from './angelsShare';
import { scales } from './cedar';
import { contactById, contactPlace, CONTACTS, giverPlace, type ContactId, type GiverPlace } from './contacts';

const MAMA_LOU = 'Mama Lou';
const DEX_NAME = 'Dex Moreau';
const VERA = 'Vera Salgado';
const WHITLOCK = 'Ansel Whitlock';

type Line = readonly [speaker: string, text: string];

interface PersonDef {
  /** The entity's id: far past any the sim hands out. */
  id: number;
  woman: boolean;
  look: Appearance;
  /** What they say with a gun pointed at them, hit or shot at, walked into, and to a player with no work to come for. */
  aimed: Line;
  hurt: Line;
  bumped: Line;
  idle: Line;
}

/** (The clothes are the scanned body's own, see render/avatars.ts CONTACT_CAST; the colours are the plain figure's, drawn until it is loaded.) */
const LOU_AFTER: Readonly<Record<Share, Line>> = {
  lou: [MAMA_LOU, 'There is one glass left in that cask, baby, and it has your name on it. Not today.'],
  castle: [MAMA_LOU, 'Nothing today. Ask your friend with the castle, maybe he shares.'],
};
const PEOPLE: Readonly<Record<ContactId, PersonDef>> = {
  lou: {
    id: 900001,
    woman: true,
    look: { skin: 0xf1c27d, shirt: 0x5a1f27, pants: 0x2a211b, hair: 0xb79a6a, hat: 0, height: 0.98, build: 1.08 },
    aimed: [MAMA_LOU, "Put that away, baby. I've been robbed by professionals."],
    hurt: [MAMA_LOU, 'In front of my own garage? I taught you better than that!'],
    bumped: [MAMA_LOU, 'Easy, baby. These hips are not insured.'],
    idle: [MAMA_LOU, 'Nothing for you today, baby. Go get some sun.'],
  },
  dex: {
    id: 900002,
    woman: false,
    look: { skin: 0xb98050, shirt: 0x26282b, pants: 0x26282b, hair: 0x1a1a1a, hat: 0, height: 1.01, build: 1.02 },
    aimed: [DEX_NAME, 'Do lower that. You would never get paid again.'],
    hurt: [DEX_NAME, 'This is a very expensive suit, you animal!'],
    bumped: [DEX_NAME, 'Careful. The suit costs more than your car.'],
    idle: [DEX_NAME, 'Nothing today. Enjoy the view, it is free.'],
  },
  vera: {
    id: 900003,
    woman: true,
    look: { skin: 0xe0ac69, shirt: 0x23262c, pants: 0x23262c, hair: 0x2a1a12, hat: 0, height: 1, build: 0.98 },
    aimed: [VERA, 'Men have pointed those at me since I was nineteen. Put it down.'],
    hurt: [VERA, 'At my own hotel? You will pay for that, Kai.'],
    bumped: [VERA, 'The door is wide enough for both of us, Kai.'],
    idle: [VERA, 'No work tonight. The bar is open.'],
  },
  whitlock: {
    id: 900004,
    woman: false,
    look: { skin: 0xe8c4a2, shirt: 0x6b6f5a, pants: 0x3b3a36, hair: 0xa9a59c, hat: 0, height: 0.99, build: 0.97 },
    aimed: [WHITLOCK, 'That is about a kilo, loaded. Do put it down, you will strain something.'],
    hurt: [WHITLOCK, 'I shall have to fill in a form about that!'],
    bumped: [WHITLOCK, 'Keep to the right, please. There is a line.'],
    idle: [WHITLOCK, 'Nothing to weigh today. I find it very restful.'],
  },
};

/** What he says with nothing left to do, by who was given Isolde Finch. */
const WEIGHED: Readonly<Record<'vera' | 'whitlock', Line>> = {
  vera: [WHITLOCK, 'I work for Miss Salgado now, it seems. Her ships weigh what she says they weigh. I have started a second clock.'],
  whitlock: [WHITLOCK, 'A ship came in this morning, and it weighed what it weighed. I had to sit down.'],
};

/** What a contact says to a player still at their door when they have another job for him, by that job. */
const ONE_MORE: Readonly<Record<string, Line>> = {
  delivery: [MAMA_LOU, 'You still here? Good. I have a package that cannot wait, and nobody else who can drive.'],
  showroom: [VERA, 'Do not go yet. That buyer has already told me what he wants.'],
  gross_weight: [WHITLOCK, 'One moment. I have stopped being angry. It was nineteen minutes.'],
  off_the_road: [VERA, 'One more thing, Kai. It is about our friend the sergeant.'],
};

/** What they look like, for a job that needs one of them somewhere else (missions/lastCall.ts). */
export const contactLook = (id: ContactId): Pick<PersonDef, 'woman' | 'look'> => ({ woman: PEOPLE[id]!.woman, look: { ...PEOPLE[id]!.look } });

/** Out while the player is within NEAR m of their place, and gone past FAR. */
const NEAR = 120;
const FAR = 150;
/** From this far (m) nobody notices one appear. */
const UNSEEN = 70;
/** How far from their marker they stand: further than its radius, near enough to talk. */
const BESIDE = 2.5;
/** They turn to a player this close (m). */
const FACE_WITHIN = 14;
/** A line of theirs outside a job is said to someone this close (m), and the same one again only after this long (s). */
const HEARD_WITHIN = 9;
const SAID_FOR = 14;
/** The next job is spoken of this long (s) after the last one was passed, or not at all after so long. */
const ONE_MORE_AFTER = 2;
const ONE_MORE_FOR = 12;
/** A gun counts as pointed at them within this (m) and this close to its line (cos). */
const GUNPOINT = 18;
const GUNPOINT_COS = 0.985;
/** Hands stay up this long (s) after it, and they stay down this long after a shot within DUCK_WITHIN m. */
const HANDS_FOR = 1.6;
const DUCK_FOR = 4;
const DUCK_WITHIN = 35;

/** A scene goes on this long (s) at most; then the player has his hands free whatever is still being said. */
export const SCENE_MAX = 15;
/** ...is only played with the player this close (m) to the contact, and stands him this far from them. */
const SCENE_WITHIN = 14;
const SCENE_APART = 1.55;
/** A guest stands this far (m) from the middle between the two, on the car's side. */
const GUEST_APART = 1.25;
/** Two guests stand this far (m) to either side of the contact. */
const LINE_APART = 1.15;
/** Passers-by this close (m) to a contact are gone when a scene with them begins. */
const SCENE_CLEAR = 9;
/** Nobody stands about talking this soon (s) after someone hurt the player. */
const SCENE_CALM = 6;
/** The first shot, which shows where they are, stays this long (s) at most (with a guest, for the first line), and a line's own shot this long. */
const WIDE_FOR = 2.6;
const SHOT_FOR = 4.5;

/** They hold out what they hand over this long (s) into the line that goes with it, for so long; a cake is held up for longer. */
const GIFT_AFTER = 0.9;
const GIFT_FOR = 1.8;
const CAKE_FOR = 3.6;
const giftFor = (s: { gift: Gift | null }): number => (s.gift === 'cake' ? CAKE_FOR : GIFT_FOR);
/** The car under the sheet is seen this long (s), and the sheet is pulled so long into it. */
const REVEAL_FOR = 4.2;
const PULL_AFTER = 0.7;

/** 'hand': the two of them from the side and near, on what goes from hand to hand; 'guest': a third person while he speaks; 'long': two others, from where the player watches them; 'page': over his shoulder on what they hold out to be read; 'truck': the car under a sheet they speak of. */
export type Shot = 'wide' | 'over' | 'close' | 'hand' | 'guest' | 'long' | 'page' | 'truck';

/** What a contact hands over (or holds up) in a scene: notes, a gun, an envelope, a page out of a book, an address on a scrap of paper, a birthday cake, or the keys of a car. */
export type Gift = 'cash' | 'gun' | 'envelope' | 'page' | 'note' | 'cake' | 'keys';

/** Somebody else in a scene, and the name his lines are said under. */
export interface Guest {
  readonly c: Character;
  readonly name: string;
}

export interface Scene {
  readonly contact: Character;
  readonly guests: readonly Guest[];
  /** It goes on this long (s) at most. */
  readonly max: number;
  /** What the first shot shows besides the two of them (the car he brought). */
  readonly car: Vehicle | null;
  shot: Shot;
  /** The guest whose line is up, or was last. */
  speaker?: Character | null;
  /** Sim time the scene and its shot began. */
  readonly start: number;
  shotAt: number;
  /** What they hand him now, and from when (sim time; Infinity until the line it goes with); `handed`: with the line `giftLine`. */
  gift: Gift | null;
  readonly handed: Gift | null;
  /** The line that goes with it (-1: the last). */
  readonly giftLine: number;
  /** What goes with other lines, by their number. */
  readonly gifts: Readonly<Record<number, Gift>>;
  /** The car a sheet is pulled off once what goes with line `line` has been handed over, and from when it is seen. */
  readonly reveal: SceneOpts['reveal'];
  revealAt: number;
  giftAt: number;
  /** After its last line it stays on what they hold out until then, without a word (the 'page' shot). */
  insertUntil: number;
  /** The player is no part of it: he watches the two of them (contact and guest) from afar, his hands off the wheel. */
  readonly watched: boolean;
  /** How much of the scene's own lamp it needs after dark (1; less where the place is lit). */
  readonly key: number;
  /** What hurt the player before this (s) is over and done with, and does not keep them from talking. */
  readonly since: number;
  /** The player had enough of it: the rest of its lines are not said. */
  skipped: boolean;
}

/** What a shot needs, shared with conversations outside a scripted mission. */
export type SceneFraming = Pick<Scene, 'contact' | 'shot' | 'shotAt' | 'guests' | 'car' | 'gift' | 'speaker' | 'key'> & { reveal?: Scene['reveal'] };

/** How a scene is played (see MissionCtx.inPerson). */
export interface SceneOpts {
  /** In the picture of the first shot. */
  car?: Vehicle | null;
  gift?: Gift;
  /** The line the gift goes with, the last one unless given. */
  giftLine?: number;
  /** What goes with other lines, by their number. */
  gifts?: Readonly<Record<number, Gift>>;
  /** A car under a sheet, which comes off while the line of that number is said. */
  reveal?: { car: Vehicle; line: number };
  /** Who else stands with them. One is beside the two of them; two are to the contact's left and right. */
  guests?: readonly Guest[];
  /** Somebody of the job's own in place of the contact at their door, and where: a scene away from their place. */
  at?: { who: Character; x: number; z: number; heading: number };
  /** After dark the scene has a lamp of its own on the faces: this share of it where the place has lamps enough. */
  key?: number;
  /** The job's own fight is over with this scene, however short a while ago he was hurt in it. */
  fought?: boolean;
  max?: number;
  /** After the last line, this long (s) on what is held out, close enough to read. */
  insert?: number;
}

/** Where a contact stands: a step from their marker on the building's side, clear of walls and of a garage's car bay. */
export function contactSpot(world: StaticWorld, poi: GiverPlace): { x: number; z: number; heading: number } {
  const back = poi.heading + Math.PI;
  // (A little to one side first: beside the door, not in it.)
  for (const off of [0.6, -0.6, 1, -1, 1.4, -1.4, 0.2, 1.9, -1.9, 2.6, -2.6]) {
    const x = poi.x + Math.sin(back + off) * BESIDE;
    const z = poi.z + Math.cos(back + off) * BESIDE;
    if (poi.bay && poi.frame && inPlanRect(poi.frame, poi.bay, x, z, 1.5)) continue;
    if (!world.isFree(x, z, 0.5) || world.waterDepth(x, z) > -0.1) continue;
    if (!world.lineOfSight(poi.x, 1.5, poi.z, x, 1.5, z)) continue;
    return { x, z, heading: Math.atan2(poi.x - x, poi.z - z) };
  }
  const at = world.findFreeSpot(poi.x, poi.z, 0.5, 6) ?? poi;
  return { x: at.x, z: at.z, heading: poi.heading };
}

interface Out {
  c: Character;
  def: PersonDef;
  home: { x: number; z: number; heading: number };
  handsUntil: number;
  duckUntil: number;
  /** Sim time each kind of line was last said, and whether he was told already this visit that there is no work. */
  said: Map<Line, number>;
  greeted: boolean;
}

export class ContactPeople {
  scene: Scene | null = null;
  private readonly out = new Map<ContactId, Out>();
  /** Indoors for as long as a job has them there (Vera with the Requins at her door). */
  private readonly indoors = new Set<ContactId>();
  /** Who went while the player was about, and he has not been away since. */
  private readonly missed = new Set<ContactId>();
  private jumpWas = false;
  /** Sim time the last job was passed. */
  private freeAt = -Infinity;
  /** The weapon he put away for the scene. */
  private put: Character['inventory']['current'] = 'fists';

  constructor(private readonly sim: Sim) {
    sim.events.on('weaponFired', (e) => this.alarm(e.x, e.z));
    sim.events.on('explosion', (e) => this.alarm(e.x, e.z));
    sim.events.on('missionEnded', (e) => {
      this.freeAt = e.passed ? sim.time : -Infinity;
    });
  }

  /** Whether a contact the player has to do with now (they stand out, as he is about, or a job of theirs is on) has their place within `r` m of (x, z). */
  busyWithin(x: number, z: number, r: number): boolean {
    const { sim } = this;
    return CONTACTS.some((c) => {
      if (!this.out.has(c.id) && sim.missions.active?.def.giver !== c.id) return false;
      const poi = this.place(c.id);
      return !!poi && Math.hypot(poi.x - x, poi.z - z) < r;
    });
  }

  /** Where they wait: at their own place, or where the job they offer, or the one that is on, has them. */
  private place(id: ContactId): GiverPlace | undefined {
    const { world, missions } = this.sim;
    if (missions.active?.away.has(id)) return undefined;
    const def = missions.active ? missions.active.def : missions.offers().find((d) => d.giver === id);
    if (def?.absent) return undefined;
    return def?.giver === id ? giverPlace(world, def) : contactPlace(world, id);
  }

  /** The contact, while they stand at their place. */
  person(id: ContactId): Character | null {
    return this.out.get(id)?.c ?? null;
  }

  /** Whether they are there to be found: they have, or had, a job for him that nothing before it bars. */
  private about(id: ContactId): boolean {
    if (this.indoors.has(id)) return false;
    const { defs } = this.sim.missions;
    return defs.some((d) => d.giver === id && d.requires.every((r) => this.sim.progress.hasDone(r)));
  }

  /** A job sends a contact in, out of what is coming (where a cut or a fade hides it), or lets them out again: they are back once nobody is looking, or a scene calls them. */
  setIndoors(id: ContactId, indoors: boolean): void {
    if (indoors) {
      this.indoors.add(id);
      this.dismiss(id);
    } else this.indoors.delete(id);
  }

  /** Brings a contact out now if the player is near enough to meet them. */
  call(id: ContactId): Character | null {
    const sim = this.sim;
    const def = PEOPLE[id];
    const had = this.out.get(id);
    if (had) return had.c;
    if (sim.multiplayer || !def || !this.about(id)) return null;
    const poi = this.place(id);
    if (!poi) return null;
    const pp = sim.playerPos();
    if (Math.hypot(pp.x - poi.x, pp.z - poi.z) > NEAR) return null;
    const home = contactSpot(sim.world, poi);
    const c = new Character(def.id, 'mission', home.x, sim.world.groundHeight(home.x, home.z), home.z, { ...def.look });
    c.contact = id;
    c.woman = def.woman;
    c.heading = home.heading;
    c.persistent = true;
    c.owner = 'mission';
    c.brain = makeBrain('stand');
    c.brain.homeX = home.x;
    c.brain.homeZ = home.z;
    sim.characters.push(c);
    this.out.set(id, { c, def, home, handsUntil: 0, duckUntil: 0, said: new Map(), greeted: false });
    return c;
  }

  private dismiss(id: ContactId): void {
    const o = this.out.get(id);
    if (!o) return;
    if (this.scene?.contact === o.c) this.end(this.scene);
    this.out.delete(id);
    this.missed.add(id);
    if (!o.c.removed) this.sim.removeCharacter(o.c);
  }

  /** A shot or a blast at (x, z): whoever is near it gets down. */
  private alarm(x: number, z: number): void {
    for (const o of this.out.values()) {
      if (Math.hypot(o.c.pos.x - x, o.c.pos.z - z) > DUCK_WITHIN) continue;
      o.duckUntil = this.sim.time + DUCK_FOR;
      if (this.scene?.contact === o.c) this.end(this.scene);
    }
  }

  /** `c` was hit by `by`: no harm done, but they mind. */
  struck(c: Character, by: Character | null): void {
    const o = this.out.get(c.contact);
    if (!o) {
      // Somebody a job needs whole (missions/rider.ts): that job's to answer.
      if (by?.isPlayer) this.sim.missions.active?.struck.add(c);
      return;
    }
    c.hurtTimer = 0.35;
    o.duckUntil = this.sim.time + DUCK_FOR;
    if (this.scene?.contact === c) this.end(this.scene);
    if (by?.isPlayer) this.remark(o, o.def.hurt);
  }

  /** Says a line of their own, unless one of a job's is up, or it is the one just said. */
  private remark(o: Out, line: Line): void {
    const sim = this.sim;
    const [speaker, text] = line;
    if (this.scene || sim.missions.active?.speaking || sim.playerDown || sim.time - (o.said.get(line) ?? -Infinity) < SAID_FOR) return;
    if (this.talkUntil > sim.time || sim.distToPlayer(o.c.pos.x, o.c.pos.z) > HEARD_WITHIN) return;
    const s = lineSeconds(speaker, text);
    o.said.set(line, sim.time);
    this.talker = o.c;
    this.talkUntil = sim.time + s;
    sim.events.emit('subtitle', { speaker, text, duration: s });
  }
  private talker: Character | null = null;
  private talkUntil = 0;

  /** Every tick, after the pedestrians have decided and before anyone moves. */
  update(dt: number): void {
    const sim = this.sim;
    if (sim.multiplayer) return;
    const pp = sim.playerPos();
    for (const { id } of CONTACTS) {
      if (!PEOPLE[id]) continue;
      const o = this.out.get(id);
      if (!o) {
        const poi = this.place(id);
        if (!poi) continue;
        const d = Math.hypot(pp.x - poi.x, pp.z - poi.z);
        if (d >= NEAR) this.missed.delete(id);
        // (Gone in while he was about: not back out of the air before his eyes.)
        else if (!this.missed.has(id) || d > UNSEEN || !sim.isVisible(poi.x, sim.world.groundHeight(poi.x, poi.z) + 1, poi.z)) this.call(id);
      } else if (o.c.removed || Math.hypot(pp.x - o.home.x, pp.z - o.home.z) > FAR || !this.about(id) || this.awaited(id, o)) this.dismiss(id);
    }
    for (const o of this.out.values()) this.behave(o, dt);
    this.direct();
  }

  /** Whether another job has them wait somewhere else now, and nobody would see them go. */
  private awaited(id: ContactId, o: Out): boolean {
    const at = this.place(id);
    return (!at || Math.hypot(at.x - o.home.x, at.z - o.home.z) > 20) && this.scene?.contact !== o.c && !this.sim.isVisible(o.c.pos.x, o.c.pos.y + 1, o.c.pos.z);
  }

  private behave(o: Out, dt: number): void {
    const sim = this.sim;
    const { c, home } = o;
    const b = c.brain!;
    const p = sim.player;
    c.talk = null;
    if (c.state !== 'normal') return;
    // Out of the way of a car (PedSystem.dodge): nothing else for now.
    if (b.dodge !== 0) return;
    const pp = sim.playerPos();
    const d = Math.hypot(pp.x - c.pos.x, pp.z - c.pos.z);
    if (this.atGunpoint(c, d)) {
      o.handsUntil = sim.time + HANDS_FOR;
      this.remark(o, o.def.aimed);
    }
    b.target = null;
    b.threat = null;
    const facing = d < FACE_WITHIN ? Math.atan2(pp.x - c.pos.x, pp.z - c.pos.z) : home.heading;
    if (sim.time < o.handsUntil || sim.time < o.duckUntil) {
      b.mode = 'cower';
      b.modeTimer = 9;
      if (sim.time < o.handsUntil) {
        b.threat = p;
        c.heading = moveAngleTowards(c.heading, facing, 6 * dt);
      }
      return;
    }
    b.mode = 'stand';
    const away = Math.hypot(home.x - c.pos.x, home.z - c.pos.z);
    if (away > 0.45 || (away > 0.12 && c.moveSpeed > 0)) {
      // Knocked or pushed off their spot: back to it, unseen at once if something is in the way.
      if (away > 6 && !sim.isVisible(c.pos.x, c.pos.y + 1, c.pos.z) && !sim.isVisible(home.x, c.pos.y + 1, home.z)) {
        c.pos.x = home.x;
        c.pos.z = home.z;
        c.pos.y = sim.world.groundHeight(home.x, home.z);
      } else sim.peds.steerTo(c, home.x, home.z, 1.4, dt);
      return;
    }
    c.moveSpeed = 0;
    c.heading = moveAngleTowards(c.heading, facing, 4 * dt);
    if (d < FACE_WITHIN) b.target = p;
    const name = contactById(c.contact).name;
    const speaking = sim.missions.active?.speaking === name || (this.talker === c && sim.time < this.talkUntil);
    const s = this.scene?.contact === c ? this.scene : null;
    const giving = !!s && ((sim.time >= s.giftAt && sim.time < s.giftAt + giftFor(s)) || sim.time < s.insertUntil);
    if (speaking || s) c.talk = { speaks: speaking, to: (s && this.guestSpeaking(s)) ?? p, gives: giving ? s!.gift : null };
    if (d < c.radius + p.radius + 0.12 && !p.vehicle && p.speed > 1.5) this.remark(o, o.def.bumped);
    else if (d < HEARD_WITHIN && !p.vehicle && !sim.missions.active && sim.wanted.level === 0 && sim.time > this.freeAt + ONE_MORE_AFTER && sim.time < this.freeAt + ONE_MORE_FOR && !!this.next(c)) {
      this.freeAt = -Infinity;
      this.remark(o, this.next(c)!);
    } else if (d < 3 && !o.greeted && !p.vehicle && p.speed < 0.5 && !sim.missions.active && sim.wanted.level === 0 && !sim.missions.offers().some((m) => m.giver === c.contact)) {
      o.greeted = true;
      const share = c.contact === 'lou' ? angelsShare(sim) : null;
      const finch = c.contact === 'whitlock' ? scales(sim).finch : undefined;
      this.remark(o, share ? LOU_AFTER[share] : finch ? WEIGHED[finch] : o.def.idle);
    }
  }

  /** The line that leads to the job `c` has on offer, if there is one. */
  private next(c: Character): Line | null {
    const job = this.sim.missions.offers().find((m) => m.giver === c.contact);
    return (job && ONE_MORE[job.id]) ?? null;
  }

  private atGunpoint(c: Character, d: number): boolean {
    const sim = this.sim;
    const p = sim.player;
    if (d > GUNPOINT || !p.aiming || p.state !== 'normal' || !isGun(p.inventory.current)) return false;
    const { aimOrigin: o, aimDir: a } = sim.lastInput;
    const [x, y, z] = [c.pos.x - o.x, c.pos.y + 1.2 - o.y, c.pos.z - o.z];
    if ((x * a.x + y * a.y + z * a.z) / (Math.hypot(x, y, z) || 1) < GUNPOINT_COS) return false;
    return sim.world.lineOfSight(p.pos.x, p.pos.y + 1.5, p.pos.z, c.pos.x, c.pos.y + 1.2, c.pos.z);
  }

  // --- scenes ----------------------------------------------------------------

  /** Whether nothing about the player is against standing and talking: on his feet, not hunted, not just hurt (since `since`). */
  private calm(since = -Infinity): boolean {
    const sim = this.sim;
    const p = sim.player;
    return p.alive && !sim.playerDown && p.state === 'normal' && sim.wanted.level === 0 && (p.lastAttackTime < since || sim.time - p.lastAttackTime > SCENE_CALM);
  }

  /**
   * Begins a scene with a contact, the player stood before them, or returns null when this is no moment for one (they are
   * not here, he is in a car, hunted, or was just hurt): then the job's lines are said as he goes.
   */
  begin(id: ContactId, opts: SceneOpts = {}): Scene | null {
    const sim = this.sim;
    const { car = null, gift = null, guests = [], at } = opts;
    const c = at?.who ?? this.call(id);
    const o = at ? null : this.out.get(id);
    const p = sim.player;
    const since = opts.fought ? sim.time : -Infinity;
    if (!c || c.removed || (!at && !o) || this.scene || !this.calm(since) || c.state !== 'normal' || (o && (sim.time < o.duckUntil || sim.time < o.handsUntil))) return null;
    if (Math.hypot(p.pos.x - c.pos.x, p.pos.z - c.pos.z) > SCENE_WITHIN) return null;
    const home = at ?? o!.home;
    c.pos.x = home.x;
    c.pos.z = home.z;
    c.pos.y = sim.world.groundHeight(home.x, home.z);
    c.heading = home.heading;
    c.moveSpeed = 0;
    p.pos.x = home.x + Math.sin(home.heading) * SCENE_APART;
    p.pos.z = home.z + Math.cos(home.heading) * SCENE_APART;
    p.pos.y = sim.world.groundHeight(p.pos.x, p.pos.z);
    for (const q of [c, p]) q.vel.x = q.vel.z = 0;
    if (guests.length > 1) guests.forEach((g, i) => this.beside(g.c, c, i % 2 ? -1 : 1));
    else for (const g of guests) this.stand(g.c, c, p, car);
    // The view cuts to the two of them: a stroller about to walk through the shot is not there after the cut.
    for (const q of sim.characters) {
      if (q.owner !== 'ped' || q.role !== 'civilian' || q.persistent || q.missionTag !== '' || q.vehicle || !q.alive || q.isPlayer) continue;
      if (Math.hypot(q.pos.x - c.pos.x, q.pos.z - c.pos.z) < SCENE_CLEAR) sim.removeCharacter(q);
    }
    p.heading = home.heading + Math.PI;
    this.put = p.inventory.current;
    p.inventory.current = 'fists';
    this.jumpWas = true;
    this.scene = { contact: c, guests, car, max: opts.max ?? SCENE_MAX, shot: 'wide', start: sim.time, shotAt: sim.time, gift, handed: gift, giftLine: opts.giftLine ?? -1, gifts: opts.gifts ?? {}, reveal: opts.reveal, revealAt: Infinity, giftAt: Infinity, insertUntil: -1, watched: false, key: opts.key ?? 1, since, skipped: false };
    this.direct();
    return this.scene;
  }

  /** The player watches `a` and `b` from where he is (or, `b` being himself, is seen from beside the two of them), for `max` s at most; what they do is the job's to say. Null while something else is being shown. */
  watch(a: Character, b: Character, max: number): Scene | null {
    const { time } = this.sim;
    if (this.scene || this.sim.playerDown || this.sim.wanted.level > 0) return null;
    this.jumpWas = true;
    this.scene = { contact: b, guests: [{ c: a, name: '' }], car: null, max, shot: 'long', start: time, shotAt: time, gift: null, handed: null, giftLine: -1, gifts: {}, reveal: undefined, revealAt: Infinity, giftAt: Infinity, insertUntil: -1, watched: true, key: 1, since: -Infinity, skipped: false };
    return this.scene;
  }

  /** Stands a guest at the contact's side (1 left, -1 right), half turned to him. */
  private beside(g: Character, c: Character, side: number): void {
    const [fx, fz] = [Math.sin(c.heading), Math.cos(c.heading)];
    g.pos.x = c.pos.x + fz * LINE_APART * side + fx * 0.15;
    g.pos.z = c.pos.z - fx * LINE_APART * side + fz * 0.15;
    g.pos.y = this.sim.world.groundHeight(g.pos.x, g.pos.z);
    g.vel.x = g.vel.z = 0;
    g.moveSpeed = 0;
    g.heading = c.heading - side * 0.45;
  }

  /** Stands a guest beside the two, on the car's side (else where there is room), turned to them. */
  private stand(g: Character, c: Character, p: Character, car: Vehicle | null): void {
    const { world } = this.sim;
    const [mx, mz] = [(c.pos.x + p.pos.x) / 2, (c.pos.z + p.pos.z) / 2];
    const [px, pz] = [(c.pos.z - p.pos.z) / SCENE_APART, -(c.pos.x - p.pos.x) / SCENE_APART];
    const near = car && (car.pos.x - mx) * px + (car.pos.z - mz) * pz < 0 ? -1 : 1;
    for (const side of [near, -near]) {
      const [x, z] = [mx + px * GUEST_APART * side, mz + pz * GUEST_APART * side];
      if (!world.isFree(x, z, 0.35)) continue;
      g.pos.x = x;
      g.pos.z = z;
      g.pos.y = world.groundHeight(x, z);
      break;
    }
    g.vel.x = g.vel.z = 0;
    g.moveSpeed = 0;
    g.heading = Math.atan2(mx - g.pos.x, mz - g.pos.z);
  }

  /** Line `n` of the scene's `of` begins: the first is heard over the shot that shows where they are, the rest each on its own; what they hand over goes with the last. */
  line(scene: Scene, n: number, of: number, speaker: string): void {
    if (this.scene !== scene) return;
    scene.speaker = scene.guests.find((g) => g.name === speaker)?.c ?? null;
    if (scene.speaker) this.cut(scene, 'guest', true);
    else if (n > 0) this.cut(scene, n % 2 ? 'close' : 'over');
    const gift = scene.gifts[n] ?? (n === (scene.giftLine < 0 ? of - 1 : scene.giftLine) ? scene.handed : null);
    if (gift) {
      scene.gift = gift;
      scene.giftAt = this.sim.time + GIFT_AFTER;
    }
    if (scene.reveal?.line === n) scene.revealAt = this.sim.time + GIFT_AFTER + GIFT_FOR;
  }

  private cut(scene: Scene, shot: Shot, again = false): void {
    if (scene.shot === shot && !again) return;
    scene.shot = shot;
    scene.shotAt = this.sim.time;
  }

  /** Ends `scene` if it is still on: the player has his hands, and what he held in them, back. */
  end(scene: Scene): void {
    const sim = this.sim;
    if (this.scene !== scene) return;
    this.scene = null;
    if (scene.watched) {
      if (scene.contact.isPlayer) scene.contact.talk = null;
      sim.controlLock = 0;
      return;
    }
    scene.contact.talk = null;
    for (const g of scene.guests) g.c.talk = null;
    sim.player.talk = null;
    const inv = sim.player.inventory;
    if (inv.current === 'fists' && inv.has(this.put)) inv.current = this.put;
    sim.controlLock = 0;
  }

  /** The scene's guest while a line of his is up. */
  private guestSpeaking(s: Scene): Character | null {
    const who = this.sim.missions.active?.speaking;
    return (who && s.guests.find((g) => g.name === who)?.c) || null;
  }

  /** The running scene's cuts, its skip key and its end. */
  private direct(): void {
    const sim = this.sim;
    const s = this.scene;
    const { jump } = sim.lastInput;
    const pressed = jump && !this.jumpWas;
    this.jumpWas = jump;
    if (!s) return;
    if (pressed) s.skipped = true;
    if (s.watched) {
      if (s.skipped || sim.playerDown || sim.wanted.level > 0 || s.contact.removed || sim.time - s.start > s.max) this.end(s);
      else {
        sim.controlLock = Math.max(sim.controlLock, 0.2);
        if (s.contact.isPlayer) s.contact.talk = { speaks: false, to: s.guests[0]!.c, gives: null };
      }
      return;
    }
    if (s.skipped || !this.calm(s.since) || s.contact.removed || s.contact.state !== 'normal' || sim.time - s.start > s.max) {
      this.end(s);
      return;
    }
    sim.controlLock = Math.max(sim.controlLock, 0.2);
    const heard = this.guestSpeaking(s);
    sim.player.talk = { speaks: false, to: heard ?? s.contact, gives: null };
    for (const g of s.guests) g.c.talk = { speaks: g.c === heard, to: heard && heard !== g.c ? heard : s.contact, gives: null };
    const held = sim.time - s.shotAt;
    const given = s.gift ? sim.time - s.giftAt : -1;
    const insert = sim.time < s.insertUntil;
    // (Somebody of the job's own has no one else to see to him: behave() is for the contacts at their doors.)
    if (this.out.get(s.contact.contact as ContactId)?.c !== s.contact) s.contact.talk = { speaks: sim.missions.active?.speaking === contactById(s.contact.contact as ContactId).name, to: heard ?? sim.player, gives: insert || (given >= 0 && given < giftFor(s)) ? s.gift : null };
    const shown = sim.time - s.revealAt;
    if (shown > PULL_AFTER) pullSheet(sim);
    if (insert) this.cut(s, 'page');
    else if (shown >= 0 && shown < REVEAL_FOR) this.cut(s, 'truck');
    // (Small things from as near as a page.)
    else if (given >= 0 && given < giftFor(s)) this.cut(s, s.gift === 'cake' || s.gift === 'keys' ? 'page' : 'hand');
    else if (s.shot === 'hand' || s.shot === 'page' || s.shot === 'truck') this.cut(s, 'over');
    else if (s.shot === 'wide' && held > WIDE_FOR && s.guests.length === 0) this.cut(s, 'over');
    else if (s.shot !== 'wide' && s.shot !== 'guest' && held > SHOT_FOR) this.cut(s, s.shot === 'over' ? 'close' : 'over');
  }
}

registerSystem({ id: 'contacts', slot: 'afterTraffic', update: (sim, dt) => sim.missions.people.update(dt) });
