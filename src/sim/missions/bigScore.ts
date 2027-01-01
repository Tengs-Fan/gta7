// The Big Score: Kai walks into the First Azur Bank like a customer, has its people put their hands up, its manager open
// the vault and its tellers leave the alarm alone, fills the bags, and leaves by the back while the police come to the
// front. The bank is the mission's meanwhile (sim/bank.ts takeBank): what its people do is said here.

import { toWorld, worldHeading } from '../../world/frame';
import { BANK_LINES, GUARD, LOADS, MANAGER, takeBank, type BankHold } from '../bank';
import type { Character } from '../entities';
import type { Sim } from '../sim';
import { isGun } from '../specs';
import { clearLeftovers, guideOnFoot, pinWanted, secureCar } from './helpers';
import { hunted, onTheWay, type Line } from './onTheWay';
import { contactLook } from './people';
import { clearPlaced, putSomebody } from './placed';
import type { MissionCtx, MissionDef, Script } from './runner';
import { missionSpots } from './spots';
import { stopWalk, walkTo } from './walk';

const DEX = 'Dex Moreau';
const DEX_PHONE = 'Dex Moreau (phone)';

/** The vault's own lock takes this long (s) once the manager has turned his key. */
export const VAULT_TAKES = 20;
/** One of the tellers goes for the alarm this long (s) into it, and is at it so long (s) after. */
export const TELLER_TRIES = 6;
export const TELLER_TAKES = 7;
/** A load of the money goes into the bag in this long (s). */
export const BAG_TAKES = 1;
/** He does as he is told with the player this near (m). */
const MANAGER_NEAR = 4;
/** The officers in the street before the bank, at most, and two more every so often (s). */
const AT_THE_FRONT = 4;
const WAVE = 6;
/** Out of the alley before they know: nobody new comes for this long (s). */
const HEAD_START = 40;

const INSIDE: Line = [DEX_PHONE, 'Marble. Real marble. Stand there as if you had savings, and then show them the gun.'];
const TELLER: Line = [DEX_PHONE, 'One of the tellers is going to be brave. There is always one. Point it at that one.'];
const TWENTY: Line = [MANAGER, 'Twenty seconds! It takes twenty seconds! I did not build it!'];
const RINGS: Line = [DEX_PHONE, 'There it goes. The whole city heard that. Fill the bags, Kai, and do not count.'];
const EARLY: Line = [DEX_PHONE, 'That is the alarm. That is early. Did I not say there is always one?'];
const MANNERS: Line = [DEX_PHONE, 'They are all at the front door. The police have manners. The car is in the bay at the back.'];
const NOTICED: Line = [DEX_PHONE, 'They have found the back door. Drive, Kai. Do not look at the money, drive.'];

/** The player has a gun out and pointed at `c`. */
function atGunpoint(sim: Sim, c: Character): boolean {
  const p = sim.player;
  if (!p.aiming || p.vehicle || !isGun(p.inventory.current)) return false;
  const [dx, dz] = [c.pos.x - p.pos.x, c.pos.z - p.pos.z];
  const d = Math.hypot(dx, dz) || 1;
  return d < 22 && (dx * Math.sin(p.heading) + dz * Math.cos(p.heading)) / d > 0.97;
}

/** Who does as he is told, and whether with his hands up or down on the floor. For as long as the script says so. */
type Held = Map<Character, boolean>;

function keepHeld(m: MissionCtx): Held {
  const held: Held = new Map();
  m.watch(() => {
    for (const [c, hands] of held) {
      if (!c.alive || c.removed) continue;
      const b = c.brain!;
      b.mode = 'cower';
      b.modeTimer = 1;
      b.threat = m.sim.player;
      c.shopAct = hands ? 1 : 0;
      c.moveSpeed = 0;
    }
  });
  return held;
}

/** He is let go of, to do what the script has for him. */
function letGo(held: Held, c: Character): void {
  held.delete(c);
  c.shopAct = 0;
  c.brain!.mode = 'stand';
}

/** In by the front door, a gun out, and everybody's hands up. */
function* theHall(m: MissionCtx, hold: BankHold): Script {
  const { sim } = m;
  const { bank } = missionSpots(sim.world);
  const place = sim.world.places.bank!;
  const guide = guideOnFoot(m, bank, 'Go to the First Azur Bank', 'Get out of the car and walk into the bank');
  const mk = m.mark(place.inside, 'First Azur Bank', 0xffd23d, 1.6);
  yield m.until(() => !sim.player.vehicle && !!hold.zone(sim.playerPos().x, sim.playerPos().z));
  m.unwatch(guide);
  m.unmark(mk);
  m.objective('Draw a gun and point it at somebody');
  const said = onTheWay(m, { when: [[() => true, INSIDE]] });
  const everybody = [hold.guard, hold.manager, ...hold.tellers, ...hold.customers].filter((c): c is Character => !!c);
  yield m.until(() => {
    const p = sim.player;
    const inside = !!hold.zone(p.pos.x, p.pos.z);
    return inside && ((p.aiming && isGun(p.inventory.current)) || everybody.some((c) => c.lastHitBy === p || !c.alive));
  });
  m.unwatch(said);
  sim.events.emit('scream', { x: place.pay.x, y: 1.6, z: place.pay.z });
  const [yieldLine] = BANK_LINES[GUARD]!.yield!;
  if (hold.guard?.alive) m.call(GUARD, yieldLine!);
}

/** The manager's key, the vault's twenty seconds, and the teller who is going to be brave. Whether the alarm rang before its time. */
function* theVault(m: MissionCtx, hold: BankHold, held: Held): Script {
  const { sim } = m;
  const { manager } = hold;
  const place = sim.world.places.bank!;
  const { vault } = place.plan;
  const lock = place.at(vault.panel.x, vault.panel.d - 0.6);
  if (manager?.alive) {
    const mk = m.mark(manager, 'Manager', 0x3dd9ff, 0);
    m.objective('Get the manager to open the vault');
    yield m.until(() => !manager.alive || (sim.distToPlayer(manager.pos.x, manager.pos.z) < MANAGER_NEAR && !sim.player.vehicle));
    if (manager.alive) {
      m.call(MANAGER, BANK_LINES[MANAGER]!.key![0]!);
      letGo(held, manager);
      m.objective('Follow the manager to the vault');
      walkTo(sim, manager, lock.x, lock.z, 2.3);
      let t = 0;
      yield m.until((dt) => (t += dt) > 25 || !manager.alive || Math.hypot(manager.pos.x - lock.x, manager.pos.z - lock.z) < 0.6);
      stopWalk(sim, manager);
    }
    m.unmark(mk);
  }
  if (!manager?.alive) {
    // Nobody left to turn the key: he takes it and does it himself.
    m.objective("Take the manager's key to the vault");
    yield* m.goTo(lock.x, lock.z, { radius: 1.3, label: 'Vault', onFoot: true });
  } else {
    manager.heading = Math.atan2(place.at(vault.panel.x, vault.panel.d + 1).x - manager.pos.x, place.at(vault.panel.x, vault.panel.d + 1).z - manager.pos.z);
    held.set(manager, true);
    m.call(...TWENTY);
  }
  m.objective('Keep your gun on the hall while the vault opens');
  const brave = [...hold.tellers].filter((c) => c.alive).at(-1) ?? null;
  let open = 0;
  let tries = -1;
  let rang = false;
  let warned = false;
  let mark: ReturnType<MissionCtx['markEnemy']> | null = null;
  const calm = () => {
    if (mark) m.unmark(mark);
    mark = null;
  };
  yield m.until((dt) => {
    const p = sim.playerPos();
    // (It opens by itself; but with nobody in the bank they shut it again.)
    open = Math.max(0, open + (hold.zone(p.x, p.z) ? dt : -dt));
    m.counter = `VAULT ${Math.min(100, Math.floor((open / VAULT_TAKES) * 100))}%`;
    if (brave && !rang && tries < TELLER_TAKES && open > TELLER_TRIES) {
      if (tries < 0) {
        tries = 0;
        letGo(held, brave);
        mark = m.markEnemy(brave, 'Going for the alarm');
        m.objective('Point your gun at the teller before the alarm goes');
      }
      if (!warned && !m.speaking) {
        warned = true;
        m.call(...TELLER);
      }
      if (!brave.alive || atGunpoint(sim, brave)) {
        tries = TELLER_TAKES;
        held.set(brave, true);
        calm();
        m.objective('Keep your gun on the hall while the vault opens');
      } else if ((tries += dt) >= TELLER_TAKES) {
        rang = true;
        held.set(brave, false);
        calm();
        hold.setAlarm(true);
        pinWanted(sim, 3);
        m.call(...EARLY);
        m.objective('Hold the bank until the vault is open');
      }
    }
    return open >= VAULT_TAKES;
  });
  calm();
  m.counter = null;
  hold.setVault(1);
  hold.setAlarm(true);
  pinWanted(sim, 3);
  if (!rang) m.call(...RINGS);
}

/** Ten loads into the bags while the street before the bank fills up. */
function* theBags(m: MissionCtx, hold: BankHold): Script {
  const { sim } = m;
  const mk = m.mark(hold.bags, 'Money', 0xffd23d, 1.8);
  m.objective('Fill the bags');
  let filled = 0;
  yield m.until((dt) => {
    const p = sim.player;
    if (p.state === 'normal' && Math.hypot(p.pos.x - hold.bags.x, p.pos.z - hold.bags.z) < 1.9) filled += dt / BAG_TAKES;
    const n = Math.min(LOADS, Math.floor(filled));
    hold.setLoads(LOADS - n);
    m.counter = `BAGS ${n}/${LOADS}`;
    return filled >= LOADS;
  });
  m.unmark(mk);
  m.counter = null;
}

/** The officers who come to the front door, from the alarm on until he is out at the back. */
function theFront(m: MissionCtx): () => void {
  const { sim } = m;
  const { bank } = missionSpots(sim.world);
  const come: Character[] = [];
  let wait = 2;
  const id = m.watch((dt) => {
    if (!sim.policeEnabled || sim.wanted.floor < 3 || (wait -= dt) > 0) return;
    wait = WAVE;
    const n = Math.min(2, AT_THE_FRONT - come.filter((c) => !c.removed && c.alive).length);
    if (n > 0) come.push(...m.spawnResponders(bank.x, bank.z, n, 'cop'));
  });
  return () => m.unwatch(id);
}

/** The back door, the car in the loading bay, and across the city to the Marina. */
function* theBack(m: MissionCtx): Script {
  const { sim } = m;
  const { marina } = missionSpots(sim.world);
  const place = sim.world.places.bank!;
  const bay = place.bay!;
  // By the open bay, its nose to Elm Street: straight on, and out.
  const at = toWorld(place.frame, bay.maxX + 1.25, (bay.minZ + bay.maxZ) / 2);
  for (const v of sim.vehicles) if (!v.persistent && v.driver !== sim.player && Math.hypot(v.pos.x - at.x, v.pos.z - at.z) < 6) sim.removeVehicle(v);
  const car = m.spawnVehicle('sports', at.x, at.z, worldHeading(place.frame, Math.PI), 0x1c1c1c);
  const mk = m.mark(car, 'Getaway car', 0x3dd9ff);
  m.objective('Out by the back door, and into the getaway car');
  yield m.until(() => sim.player.vehicle === car || car.destroyed || car.removed || (!!sim.player.vehicle && sim.distToPlayer(at.x, at.z) > 40));
  m.unmark(mk);
  m.objective('Escape to the Marina');
  sim.police.shutUntil = sim.time + HEAD_START;
  const away = sim.time;
  const calls = onTheWay(m, { when: [[() => sim.time - away > HEAD_START && hunted(sim)(), NOTICED]] });
  yield* m.goTo(marina.x, marina.z, { radius: 7, label: 'Marina' });
  m.unwatch(calls);
}

/** Dex on the deck, with what the bank has been good for. */
function* theDeck(m: MissionCtx): Script {
  const { sim } = m;
  const { marina } = missionSpots(sim.world);
  // His people stop the car dead on the deck (the marker is some 15 m from its open end) and put out any fire.
  // It stands there for as long as they talk: whoever still runs into it does not put it into the sea.
  const car = m.playerVehicle();
  secureCar(car);
  m.watch(() => secureCar(car));
  sim.controlLock = 1.2;
  sim.events.emit('fade', { duration: 1.2 });
  yield* m.wait(0.6);
  if (sim.playerDown) return;
  if (sim.player.vehicle) sim.playerCtl.ejectPlayer(true);
  const near = sim.world.findFreeSpot(marina.x - 1, marina.z - 4.5, 0.6, 8) ?? marina;
  const spot = { x: near.x, z: near.z, heading: -marina.heading };
  const { look, woman } = contactLook('dex');
  const dex = putSomebody(m, 'dex', look, spot, woman);
  const p = sim.player;
  p.pos.x = spot.x + Math.sin(spot.heading) * 1.6;
  p.pos.z = spot.z + Math.cos(spot.heading) * 1.6;
  p.pos.y = sim.world.groundHeight(p.pos.x, p.pos.z);
  p.heading = spot.heading + Math.PI;
  yield* m.inPerson(
    [
      [DEX, 'They are still shouting at the front door. I have it on the radio. It is beautiful.'],
      [DEX, 'Twenty-five grand for you, the rest for me. Welcome to the top of Saint-Azur, Kai.'],
    ],
    { at: { who: dex, ...spot }, gift: 'cash' },
  );
}

export const bigScore: MissionDef = {
  id: 'big_score',
  title: 'The Big Score',
  giver: 'dex',
  reward: 25000,
  requires: ['heatwave'],
  blurb: 'Rob the First Azur Bank and escape to the Marina.',
  *run(m) {
    const { sim } = m;
    clearLeftovers(m);
    clearPlaced(m);
    const resumed = m.resume >= 1;
    const taken = takeBank(sim, resumed ? { guard: false, tellers: 0, customers: 0, manager: false, vaultOpen: true } : { tellers: 3, customers: 4 });
    if (!taken) throw new Error('The Big Score needs the bank');
    const hold = taken;
    let way = () => {};
    try {
      if (!resumed) {
        yield* m.meet([
          [DEX, 'First Azur Bank. You walk in like a customer. The manager has the key, the vault takes twenty seconds, and then the whole city hears it.'],
          [DEX, 'The police will come to the front door, so you leave by the back. A car is in the bay, and I am at the Marina. Do not be late.'],
        ]);
      }
      m.givePlayer('rifle', 180);
      sim.player.armor = 100;
      if (!resumed) {
        yield* theHall(m, hold);
        const held = keepHeld(m);
        for (const c of [hold.guard, hold.manager, ...hold.tellers]) if (c) held.set(c, true);
        for (const c of hold.customers) held.set(c, false);
        const front = theFront(m);
        yield* theVault(m, hold, held);
        yield* theBags(m, hold);
        front();
        m.checkpoint(1);
      } else {
        // In the corridor by the back door with the bags, the alarm still ringing.
        hold.setLoads(0);
        hold.setAlarm(true);
        const p = sim.player;
        p.pos.x = hold.backDoor.x;
        p.pos.z = hold.backDoor.z;
        p.pos.y = sim.world.groundHeight(p.pos.x, p.pos.z);
        pinWanted(sim, 3);
        sim.police.shutUntil = sim.time + HEAD_START;
      }
      // (He is still in the vault: nobody sees the cars go from the kerbs he is about to race along.)
      way = sim.traffic.clearWay(hold.backDoor, missionSpots(sim.world).marina);
      m.call(...MANNERS);
      yield* theBack(m);
      m.complete();
      sim.wanted.floor = 0;
      sim.wanted.clear();
    } finally {
      sim.police.shutUntil = -Infinity;
      way();
      hold.give();
    }
    yield* theDeck(m);
  },
  // After MISSION PASSED, which the runner shows once the script is over. Chapter 2 (Vera Salgado) opens with it.
  outro: { text: 'CHAPTER 1 COMPLETE', sub: 'Vera Salgado has work: the lime V, Hotel Salgado', duration: 6 },
};
