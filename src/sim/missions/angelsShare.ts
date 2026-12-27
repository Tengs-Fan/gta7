// The Angel's Share: the last cask of the old distillery lies buried on Halfmoon Island. Over the harbour at night, past the
// patrol's searchlight; the place found by what Lou's husband told her of it; and back, to her or to a collector at the
// castle who pays double. Which of the two it went to is kept in the save: Lou has not forgotten it.

import type { Character, Vehicle } from '../entities';
import { registerSaveCodec } from '../saveExt';
import type { Sim } from '../sim';
import type { VehicleKind } from '../specs';
import { clearLeftovers, TIBURONES } from './helpers';
import { chasing, markChasers, sendChaser } from './lou';
import { onTheWay, type Line } from './onTheWay';
import { harbourPatrol, type Patrol } from './patrol';
import { contactLook } from './people';
import { clearPlaced, putSomebody } from './placed';
import type { MissionCtx, MissionDef, Script } from './runner';
import { harbourSpots } from './spots';

/** Who has the cask. */
export type Share = 'lou' | 'castle';
const shares = new WeakMap<Sim, Share>();
export const angelsShare = (sim: Sim): Share | null => shares.get(sim) ?? null;

registerSaveCodec<Share>({
  key: 'angelsShare',
  serialize: (sim) => shares.get(sim),
  parse: (raw) => (raw === 'lou' || raw === 'castle' ? raw : undefined),
  apply: (sim, share) => shares.set(sim, share),
});

const LOU = 'Mama Lou';
const LOU_PHONE = 'Mama Lou (phone)';
const DEX = 'Dex Moreau';
const DEX_PHONE = 'Dex Moreau (phone)';
const PATROL = 'Harbour patrol';
const WATCHER = 'Requins lookout';

/** Checkpoints: at the dock, with the cask on the island, and back in the city with it. */
const DOCK = 1;
const CASK = 2;
const ASHORE = 3;

const CASTLE_PAYS = 8000;
/** It is done in the dark, for the patrol's light to mean something: it starts at this hour, unless it is night already. */
const NIGHTFALL = 20.7;
const NIGHT_ENDS = 3;

/** Within this (m) of the cask he is hot, or warm; and this near it he digs it up. */
const HOT = 16;
const WARM = 45;
const REACH = 5;
/** Lou gives up on his riddle after so long (s) on the island, or so many holes. */
const PATIENCE = 60;
const HOLES = 3;
const DIG_FOR = 1.5;

/** A car leaving faster than this (m/s) within this (m) of the lookouts is one they go after. */
const HURRY = 6;
const LOOKOUT_SEES = 75;
/** He gives the cask away this long (s) into the first line of an ending. */
const HANDED = 1.6;
/** Not handed over with one of them this near (m). */
const TAILED = 60;
/** The castle's Requins are there once he is this near (m), so many at first and so many when those are down to one. */
const CASTLE_NEAR = 95;
const FIRST = 3;
const SECOND = 2;

/** The boat he took, for a retry from the island. */
const took = new WeakMap<Sim, VehicleKind>();

type Heat = 'cold' | 'warm' | 'hot';
const HEATS: Readonly<Record<Heat, readonly Line[]>> = {
  cold: [
    [LOU_PHONE, 'Cold, baby. The tower is standing there all by itself.'],
    [LOU_PHONE, 'Cold.'],
  ],
  warm: [
    [LOU_PHONE, 'Warmer. The little island is coming to the tower.'],
    [LOU_PHONE, 'Getting warm, baby.'],
  ],
  hot: [
    [LOU_PHONE, 'Hot! Right there, baby. Now dig.'],
    [LOU_PHONE, 'Hot!'],
  ],
};

/** The island (by its box, in which there is no other land but islands) he stands on, if he stands on one. */
function islandUnder(sim: Sim, x: number, z: number): boolean {
  if (sim.world.waterDepth(x, z) > 0) return false;
  return sim.world.layout.plan.islands!.some(({ pts }) => {
    const [xs, zs] = [pts.filter((_, i) => i % 2 === 0), pts.filter((_, i) => i % 2 === 1)];
    return x > Math.min(...xs) - 15 && x < Math.max(...xs) + 15 && z > Math.min(...zs) - 10 && z < Math.max(...zs) + 15;
  });
}

const onLand = (sim: Sim) => sim.player.state === 'normal' && !sim.player.vehicle && sim.world.waterDepth(sim.player.pos.x, sim.player.pos.z) < 0;

/** The patrol coming his way within this (m), and what he is told of it. */
const PASSING = 150;
const LET_PASS = 'Keep still and out of the light: let the patrol pass, then go';
const HEARD_YOU = 'They hear your engine: stay away from the light, or shut it off';

/** The patrol and what is said about it, on the way over and back, until the function returned is called. */
function crossing(m: MissionCtx, patrol: Patrol, objective: () => string): () => void {
  const { sim } = m;
  const HAIL: readonly Line[] = [
    [PATROL, 'Harbour patrol! Stop your engine and stay where you are!'],
    [PATROL, 'You again! Stop that boat!'],
  ];
  let hailed = patrol.noticed;
  const { slipped } = patrol;
  /** How long (s) they have been coming his way, up to a limit: the light is near, and he does well to let it pass. */
  let coming = 0;
  const w = m.watch((dt) => {
    const p = sim.playerPos();
    const [dx, dz] = [p.x - patrol.boat.pos.x, p.z - patrol.boat.pos.z];
    const d = Math.hypot(dx, dz);
    const afloat = sim.player.vehicle?.spec.class === 'boat' || sim.player.state === 'swimming';
    const { sees } = patrol;
    m.counter = !afloat || patrol.reported ? null : sees !== null ? `PATROL SEES YOU ${Math.ceil(sees)} s` : patrol.hears ? 'PATROL HEARS YOU' : `PATROL ${Math.round(d / 10) * 10} m`;
    const near = afloat && !patrol.reported && d < PASSING && dx * patrol.boat.vel.x + dz * patrol.boat.vel.z > d * 2;
    coming = Math.max(0, Math.min(1.5, coming + (near ? dt : -dt)));
    const letPass = m.objectiveText === LET_PASS ? coming > 0 : coming > 1;
    const fast = sim.player.vehicle?.kind === 'speedboat';
    const text = sees !== null ? (fast ? 'Outrun the patrol, or put an island between you' : 'Get out of their sight: put an island between you and the patrol') : patrol.hears ? HEARD_YOU : letPass ? LET_PASS : objective();
    if (m.objectiveText !== text) m.objective(text);
    if (patrol.noticed > hailed) {
      m.call(...HAIL[Math.min(hailed, HAIL.length - 1)]!);
      hailed = patrol.noticed;
    }
  });
  const calls = onTheWay(m, {
    when: [
      [() => patrol.slipped > slipped, [LOU_PHONE, 'They lost you. Good. Now breathe, and go gently.']],
      [() => patrol.reported, [LOU_PHONE, 'They have called it in, baby. There will be police at the dock when you come home.']],
      [() => sim.player.vehicle?.spec.class === 'boat' && sim.distToPlayer(patrol.boat.pos.x, patrol.boat.pos.z) < 190, [LOU_PHONE, 'See the light on the water? Wait until it has gone by, or keep an island between you.']],
    ],
  });
  return () => {
    m.unwatch(w);
    m.unwatch(calls);
    m.counter = null;
  };
}

/** Over to the island in one of the two boats. */
function* over(m: MissionCtx, patrol: Patrol): Script {
  const { sim } = m;
  const { boats } = harbourSpots(sim.world);
  const [fast, quiet] = (['speedboat', 'dinghy'] as const).map((kind, i) => {
    const at = i ? boats.quiet : boats.fast;
    // The one that lies there already, if it does.
    const own = sim.vehicles.find((v) => v.kind === kind && v.owner === 'moored' && !v.removed && !v.driver && v.drivable && Math.hypot(v.pos.x - at.x, v.pos.z - at.z) < 25);
    return own ? m.take(own) : m.spawnVehicle(kind, at.x, at.z, at.heading);
  }) as [Vehicle, Vehicle];
  const marks = [m.mark(fast, 'Muskie: fast and loud', 0x3dd9ff), m.mark(quiet, 'Puffin: slow and quiet', 0x3dd9ff)];
  m.objective('Take a boat: the fast one, or the quiet one');
  m.call(...([LOU_PHONE, 'Two boats. The Muskie is quick, and the whole harbour hears it. Nobody ever looked twice at a Puffin.'] as const));
  const his = () => sim.player.vehicle?.spec.class === 'boat';
  const ashore = () => onLand(sim) && islandUnder(sim, sim.player.pos.x, sim.player.pos.z) && sim.player.pos.z > 830;
  yield m.until(() => his() || ashore());
  for (const mk of marks) m.unmark(mk);
  if (sim.player.vehicle) took.set(sim, sim.player.vehicle.kind);
  const done = crossing(m, patrol, () => (his() ? 'Cross to Halfmoon Island, past the patrol' : 'Get to Halfmoon Island'));
  const { landing } = harbourSpots(sim.world);
  const mk = m.mark(landing, 'Halfmoon Island', 0xffd23d, 9);
  yield m.until(ashore);
  m.unmark(mk);
  done();
}

/** His holes in the sand, until one of them has the cask in it. */
function* search(m: MissionCtx): Script {
  const { sim } = m;
  const { cask } = harbourSpots(sim.world);
  const p = sim.player;
  const riddle = 'Find where Willow Island stands right in front of the tower, and dig there (E)';
  const said: Record<Heat, number> = { cold: 0, warm: 0, hot: 0 };
  let heat: Heat | null = null;
  let quiet = 0;
  let searched = 0;
  let holes = 0;
  let shown: ReturnType<MissionCtx['mark']> | null = null;
  m.objective(riddle);
  yield* m.say(LOU_PHONE, 'He said: stand where Willow Island is right in front of the tower, and dig. That is all he ever told me.');
  const w = m.watch((dt) => {
    if (!onLand(sim)) {
      m.counter = null;
      return;
    }
    searched += dt;
    const d = sim.distToPlayer(cask.x, cask.z);
    // (A step over the line and back is no news.)
    const by = heat === 'hot' ? 3 : 0;
    const now: Heat = d < HOT + by ? 'hot' : d < WARM + (heat === 'warm' ? 3 : 0) ? 'warm' : 'cold';
    m.counter = now.toUpperCase();
    quiet = m.speaking ? 0 : quiet + dt;
    if (now !== heat && quiet > 0.6 && !shown) {
      heat = now;
      m.call(...HEATS[now][Math.min(said[now]++, HEATS[now].length - 1)]!);
    }
    if (!shown && (searched > PATIENCE || holes >= HOLES)) {
      shown = m.mark(cask, 'The cask', 0xffd23d, 2.5);
      m.objective('Dig up the cask (E)');
      m.call(...([LOU_PHONE, 'Enough, you are making holes in my island. There, where the sand has sunk a little.'] as const));
    }
  });
  try {
    for (;;) {
      yield m.until(() => sim.missions.skipPressed && onLand(sim) && p.speed < 2 && !sim.playerDown);
      const found = sim.distToPlayer(cask.x, cask.z) < REACH;
      if (found) p.heading = Math.atan2(cask.x - p.pos.x, cask.z - p.pos.z);
      sim.controlLock = Math.max(sim.controlLock, DIG_FOR);
      p.act = 'help';
      yield* m.wait(DIG_FOR);
      p.act = 'none';
      if (found) break;
      holes++;
      sim.events.emit('message', { text: 'Nothing but sand.', duration: 2 });
    }
  } finally {
    p.act = 'none';
    m.unwatch(w);
    m.counter = null;
    if (shown) m.unmark(shown);
  }
}

/** Back over the water with it, while Dex has an idea. */
function* back(m: MissionCtx, patrol: Patrol): Script {
  const { sim } = m;
  const { dock, landing, boats } = harbourSpots(sim.world);
  const done = crossing(m, patrol, () => 'Take the cask back over to the city');
  const mk = m.mark({ x: dock.x, z: dock.z }, 'Ferry dock', 0xffd23d, 6);
  // Without a boat to go home in he need not swim: the ones the job put out are where he left them, or one lies on the beach.
  if (!m.vehicles.some((v) => v.spec.class === 'boat' && v !== patrol.boat && !v.removed && v.drivable && sim.distToPlayer(v.pos.x, v.pos.z) < 260)) m.spawnVehicle(took.get(sim) === 'speedboat' ? 'speedboat' : 'dinghy', landing.x, landing.z, boats.fast.heading + Math.PI);
  yield* m.say(LOU_PHONE, 'You have it? Forty years in the sand, and I could cry. Bring it to the lane in the old distillery, and I bring two glasses.');
  yield* m.wait(1.5);
  yield* m.say(DEX_PHONE, 'Kai. A gentleman at Wrenfield Castle collects old whisky, and he pays eight thousand. Lou pays four, and then she sings.');
  yield* m.say(DEX_PHONE, 'One thing. The Requins have heard of it too, so expect company at the dock and at the castle.');
  yield m.until(() => onLand(sim) && !islandUnder(sim, sim.player.pos.x, sim.player.pos.z));
  m.unmark(mk);
  done();
}

/** The Requins' car at the dock and the one who stands by it: they are after whoever leaves in a hurry. */
function lookouts(m: MissionCtx): { tailed: () => boolean } {
  const { sim } = m;
  const { lookout, quay } = harbourSpots(sim.world);
  const car = m.spawnDriver('muscle', lookout.lane, lookout.s, 'gang', 'traffic');
  car.color = TIBURONES;
  car.ai!.hold = true;
  // In the mouth of the quay, where everybody off a boat comes by.
  const side = sim.world.findFreeSpot(quay.x - 12, lookout.z + 28, 0.4, 6);
  const man = side && m.spawnCharacter('gang', side.x, side.z, 'stand', 'pistol');
  if (man) {
    man.heading = Math.atan2(sim.playerPos().x - side.x, sim.playerPos().z - side.z);
    man.appearance.shirt = man.appearance.hat = TIBURONES;
  }
  const cars: Vehicle[] = [car];
  const crews = [car.driver];
  let after = false;
  /** He came by the man on foot, near enough to be looked at. */
  let passed = false;
  let more = 0;
  const heard = (r: number) => () => !!man && man.alive && man.state === 'normal' && !after && !sim.player.vehicle && sim.distToPlayer(man.pos.x, man.pos.z) < r;
  const lost = () => !after && !sim.player.vehicle && passed && sim.distToPlayer(car.pos.x, car.pos.z) > 70;
  onTheWay(m, {
    when: [
      [() => after, [LOU_PHONE, 'That is Requins behind you! Lose them before you go anywhere, baby.']],
      [heard(48), [WATCHER, 'Watch the cars. Whoever has that cask will leave here in a hurry.']],
      [() => passed && heard(60)(), [WATCHER, 'Not him. Nobody walks home with eight thousand dollars.']],
      [lost, [LOU_PHONE, 'You walked right past them? Nobody ever looks at a man on foot. My husband never learned that.']],
    ],
  });
  m.watch((dt) => {
    const d = sim.distToPlayer(car.pos.x, car.pos.z);
    passed ||= heard(30)();
    // (Nobody looks at a passenger either: on a bus or a streetcar he is one of many.)
    const his = sim.player.vehicle?.driver === sim.player ? sim.player.vehicle : null;
    if (!after && his && his !== car && his.speed > HURRY && d < LOOKOUT_SEES && !car.removed) {
      after = true;
      if (car.ai) {
        car.ai.hold = false;
        car.ai.setPolicy('chase');
        car.ai.target = sim.player;
      }
      markChasers(m, [car]);
    }
    if (!after || cars.length > 1) return;
    more += dt;
    if (more < 6) return;
    more = 0;
    const second = sendChaser(m, 'sedan', 100, 160);
    if (second) {
      cars.push(second);
      crews.push(second.driver);
      markChasers(m, [second]);
    }
  });
  return { tailed: () => after && cars.some((v, i) => chasing(v, crews[i] ?? null) && sim.distToPlayer(v.pos.x, v.pos.z) < TAILED) };
}

/** Who else came to the castle for it: some at the gate, and as many again when they are nearly done for. True once none is left. */
function castleGang(m: MissionCtx, gate: { x: number; z: number; heading: number }): () => boolean {
  const { sim } = m;
  const all: Character[] = [];
  const marks = new Map<Character, ReturnType<MissionCtx['markEnemy']>>();
  let waves = 0;
  const left = () => all.filter((c) => c.alive && !c.removed);
  const send = (n: number, from: number) => {
    for (let i = 0; i < n; i++) {
      const a = gate.heading + (i - (n - 1) / 2) * 0.75;
      const s = sim.world.findFreeSpot(gate.x + Math.sin(a) * from, gate.z + Math.cos(a) * from, 0.5, 8);
      if (!s) continue;
      const c = m.spawnCharacter('gang', s.x, s.z, 'guard', 'pistol');
      c.brain!.homeX = gate.x + (s.x - gate.x) * 0.3;
      c.brain!.homeZ = gate.z + (s.z - gate.z) * 0.3;
      all.push(c);
      marks.set(c, m.markEnemy(c, 'Requins'));
    }
    waves++;
  };
  m.watch(() => {
    if (waves === 0 && sim.distToPlayer(gate.x, gate.z) < CASTLE_NEAR) send(FIRST, 16);
    else if (waves === 1 && left().length <= 1) send(SECOND, 34);
    for (const [c, mk] of marks) if (!c.alive || c.removed) {
      m.unmark(mk);
      marks.delete(c);
    }
  });
  return () => waves === 2 && left().length === 0;
}

/** From the quay to one of the two who want it. */
function* deliver(m: MissionCtx): Generator<(dt: number) => boolean, { to: Share; who: Character }, undefined> {
  const { sim } = m;
  const { lane, gate } = harbourSpots(sim.world);
  // Both of them have left their usual places to wait for it.
  m.away.add('lou').add('dex');
  const [lou, dex] = (['lou', 'dex'] as const).map((id) => {
    const { woman, look } = contactLook(id);
    return putSomebody(m, id, look, id === 'lou' ? lane : gate, woman);
  }) as [Character, Character];
  const { tailed } = lookouts(m);
  const clear = castleGang(m, gate);
  const marks = [m.mark(lane, 'Mama Lou: $4,000', 0xffd23d, 3), m.mark(gate, 'The castle: $8,000', 0x3dd9ff, 3)];
  m.watch(() => {
    const text = sim.wanted.level > 0 ? 'Lose the cops first' : tailed() ? 'Lose the Requins' : sim.distToPlayer(gate.x, gate.z) < CASTLE_NEAR && !clear() ? 'Get rid of the Requins at the castle' : 'Take the cask to Lou at the distillery, or to the castle';
    if (!m.won && m.objectiveText !== text) m.objective(text);
    // The GPS leads to the first marker: to the one he is making for.
    const [i, j] = marks.map((k) => m.markers.indexOf(k)) as [number, number];
    const nearer = sim.distToPlayer(lane.x, lane.z) - sim.distToPlayer(gate.x, gate.z);
    if (i >= 0 && j >= 0 && Math.abs(nearer) > 40 && i < j === nearer > 0) [m.markers[i], m.markers[j]] = [m.markers[j]!, m.markers[i]!];
  });
  const at = (s: { x: number; z: number }) => onLand(sim) && sim.distToPlayer(s.x, s.z) < 3.5;
  let to: Share = 'lou';
  yield m.until(() => {
    if (sim.wanted.level > 0 || tailed()) return false;
    to = at(gate) && clear() ? 'castle' : 'lou';
    return to === 'castle' || at(lane);
  });
  for (const mk of marks) m.unmark(mk);
  return { to, who: to === 'lou' ? lou : dex };
}

function* job(m: MissionCtx): Script {
  const { sim } = m;
  const spots = harbourSpots(sim.world);
  clearLeftovers(m);
  clearPlaced(m);
  const { hours } = sim.clock;
  if (hours < NIGHTFALL && hours > NIGHT_ENDS) {
    if (!m.retrying) {
      sim.controlLock = 1.2;
      sim.events.emit('fade', { duration: 1.2 });
      yield* m.wait(0.6);
    }
    sim.clock.set(NIGHTFALL);
  }
  yield* m.meet(
    [
      [LOU, 'That long flat island out there is Halfmoon, baby. The night the old distillery closed, my first husband rowed its last cask over and buried it.'],
      [LOU, 'Then he left me, with a riddle and no whisky. Tonight I want the whisky.'],
      [LOU, 'There is a patrol boat with a very big lamp. And take this, old whisky makes people strange.'],
    ],
    { gift: 'gun' },
  );
  m.givePlayer('pistol', 60);
  // The castle option puts him in the open against two waves of gunmen.
  sim.player.armor = Math.max(sim.player.armor, 60);
  // In his pocket: the way down to the water is Faucons' turf, and they mind a gun in a stranger's hand.
  sim.player.inventory.current = 'fists';
  if (m.resume < DOCK) {
    m.objective('Go down to the ferry dock');
    const calls = onTheWay(m, { when: [[() => m.time > 24, [LOU_PHONE, 'Straight down to the water. He called it the angels\' share, what goes missing from a cask. I called it theft.']]] });
    yield* m.goTo(spots.dock.x, spots.dock.z, { radius: 6, label: 'Ferry dock', onFoot: true });
    m.unwatch(calls);
    m.checkpoint(DOCK);
  }
  if (m.resume < ASHORE) {
    // Off on the far side of its round as he comes to the boats, and near neither end of the bar on the way back.
    const patrol = harbourPatrol(m, spots.course, m.resume < CASK ? 0.62 : 0.05, spots.dock);
    if (m.resume < CASK) {
      yield* over(m, patrol);
      yield* search(m);
      m.checkpoint(CASK);
    }
    sim.player.pack = true;
    yield* back(m, patrol);
    if (patrol.reported) sim.wanted.setLevel(Math.max(sim.wanted.level, 2));
    m.checkpoint(ASHORE);
  }
  sim.player.pack = true;
  const { to, who } = yield* deliver(m);
  if (to === 'castle') {
    m.reward = CASTLE_PAYS;
    m.news = 'angels_share_castle';
  }
  shares.set(sim, to);
  m.complete();
  // It changes hands with the first line.
  const began = m.time;
  m.watch(() => {
    if (m.time - began > HANDED) sim.player.pack = false;
  });
  if (to === 'lou') {
    yield* m.inPerson(
      [
        [LOU, 'Give it here. Smell that. It is the best thing he ever made, and he made it to get away from me.'],
        [LOU, 'First glass is yours, baby. The second is mine, and so is the third.'],
      ],
      { at: { who, ...spots.lane }, gift: 'cash', giftLine: 0, key: 0.12 },
    );
    return;
  }
  yield* m.inPerson(
    [
      [DEX, 'He has smelled the cork and he is weeping. He pays very well when he weeps.'],
      [DEX, 'Lou need not know. She will, of course. She always does.'],
    ],
    { at: { who, ...spots.gate }, gift: 'cash', giftLine: 0, key: 0.5, fought: true },
  );
  yield* m.wait(1.5);
  yield* m.say(LOU_PHONE, 'I stood in that lane with two glasses, Kai. I drank them both, out of the wrong bottle.');
}

export const ANGELS_SHARE: MissionDef = {
  id: 'angels_share',
  title: "The Angel's Share",
  giver: 'lou',
  reward: 4000,
  requires: ['loose_lips'],
  blurb: "Cross the harbour by night, dig up the old distillery's last cask on Halfmoon Island, and decide who drinks it.",
  needs: 'tower',
  at: (world) => harbourSpots(world).tower,
  retryAt(world, resume) {
    const { dock, cask, quay } = harbourSpots(world);
    return resume === DOCK ? dock : resume === CASK ? { ...cask, heading: Math.PI } : resume === ASHORE ? quay : undefined;
  },
  *run(m) {
    const { player } = m.sim;
    try {
      yield* job(m);
    } finally {
      player.pack = false;
      player.act = 'none';
      m.lamp = null;
    }
  },
};
