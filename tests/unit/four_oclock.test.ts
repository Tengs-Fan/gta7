import { describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import { CameraController } from '../../src/render/camera';
import { DROP, FOUR_OCLOCK as job, LAYBY, PASS_EXIT, rescueOf, VAN } from '../../src/sim/missions/fourOClock';
import { WINDOW_LINES } from '../../src/sim/nightTide';
import { dialogueKey, SPEECH } from '../../src/sim/speech';
import { NOODLES } from '../../src/world/country/lanternLane';
import { NIGHT_TIDE_RED } from '../../src/sim/specs';
import { applySave, parseSave, serialize } from '../../src/sim/progress';
import type { Sim } from '../../src/sim/sim';
import { CUTOFF, MAST } from '../../src/world/country/passWatch';
import { input, makeSim, step, teleport, world } from './helpers';

const w = world();
const notice = job.at!(w);
const dt = 1 / 30;
const use = (s: Sim) => s.update(dt, input({ interact: true }));
const enter = (s: Sim) => {
  s.update(dt, input({ enterExit: true }));
  step(s, 1.1, input(), dt);
};

function visitor(hour = 14) {
  const sim = makeSim({ world: w, startHour: hour });
  teleport(sim, notice.x, notice.z);
  step(sim, 0.4, input(), dt);
  return sim;
}

function arrive() {
  const sim = visitor();
  use(sim);
  step(sim, 23, input(), dt);
  teleport(sim, LAYBY.x, LAYBY.z);
  step(sim, 0.2, input(), dt);
  const m = sim.missions.active!;
  const attempt = rescueOf(m)!;
  expect(m.lamp?.x).toBe(MAST.x);
  expect(m.lamp?.atY).toBeGreaterThan(0);
  expect(m.markers[0]?.vehicle).toBe(attempt.van);
  expect(m.markers[1]?.x).toBe(CUTOFF.x);
  return { sim, m, attempt };
}

function atDoor(sim: Sim) {
  teleport(sim, VAN.x + 0.8, VAN.z + 1.7);
  enter(sim);
  expect(sim.player.vehicle?.driver).toBe(sim.player);
  expect(sim.player.vehicle?.color).toBe(NIGHT_TIDE_RED);
}

function wreckAndRetry(sim: Sim) {
  const old = sim.missions.active!;
  const { van } = rescueOf(old)!;
  van.burning = true;
  van.burnTimer = 4;
  step(sim, 0.35, input(), dt);
  expect(sim.missions.retryOffer()?.id).toBe(job.id);
  expect(sim.missions.retryNow(true)).toBe(true);
  step(sim, 1.8, input(), dt);
  expect(van.removed).toBe(true);
  const resumed = sim.missions.active!;
  expect(resumed.resume).toBe(old.checkpointReached);
  expect(sim.characters.filter((c) => c.contact === 'kit' && !c.removed)).toHaveLength(1);
  return rescueOf(resumed)!;
}

describe("The Four O'Clock Van", () => {
  it('keeps coffee drinkers clear of the portrait and explains a blocked start without cancelling a job', () => {
    const sim = makeSim({ world: w, startHour: 14, police: false, streetCrime: true, ambient: true });
    sim.weather.override('rain', 0);
    teleport(sim, 226, -166);
    sim.populate();
    step(sim, 0.3);
    const coffee = sim.characters.find(c => c.brain?.elm === 'coffee')!;
    expect(Math.hypot(coffee.pos.x - notice.x, coffee.pos.z - notice.z)).toBeGreaterThan(1.65);
    teleport(sim, notice.x, notice.z);
    expect(sim.interactions.prompt()).toContain(job.title);
    expect(sim.activities.startExport()).toBe(true);
    expect(sim.interactions.prompt()).toContain('Finish');
    use(sim);
    expect(sim.missions.active).toBeNull();
    expect(sim.activities.busy).toBe(true);
  });

  it('offers a local job beside the kitchen even with a parked car, without a story contact or a permanent pin', () => {
    const s = visitor();
    const before = s.missions.available().map(d => d.id);
    s.spawnVehicle('sedan', notice.x, notice.z - 1.88, Math.PI / 2);
    expect(s.interactions.prompt()).toContain(job.title);
    expect(s.missions.offers().some(d => d.id === job.id)).toBe(false);
    expect(s.interactions.markers.some(d => d.ref === job.id)).toBe(false);
    use(s);
    step(s, 1.6, input(), dt);
    expect(s.missions.active?.def.id).toBe(job.id);
    expect(s.clock.hours).toBeCloseTo(19.5, 0);
    expect(s.missions.available().map(d => d.id)).toEqual(before);
  });

  it('does not offer the rescue to another player or skip time once the kitchen has closed', () => {
    const mp = makeSim({ world: w, multiplayer: true });
    teleport(mp, notice.x, notice.z);
    expect(mp.interactions.prompt() ?? '').not.toContain(job.title);
    expect(mp.missions.start(job.id)).toBe(false);
    const s = visitor(1);
    use(s);
    step(s, 2);
    expect(s.clock.hours).toBeLessThan(1.2);
  });

  it('restores the approach after a wreck, supports bailing out during a sweep and keeps E distinct from a parked car’s F', () => {
    const { sim } = arrive();
    const a = wreckAndRetry(sim);
    const m = sim.missions.active!;
    expect(sim.distToPlayer(LAYBY.x, LAYBY.z)).toBeLessThan(1);
    expect(a.state).toBe('sweeping');
    expect(a.lookout?.driver?.role).toBe('gang');
    atDoor(sim);
    expect(a.state).toBe('sweeping');
    expect(m.markers[0]?.x).toBeLessThan(VAN.x);
    enter(sim);
    expect(sim.player.vehicle).toBeNull();
    expect(m.markers[0]?.vehicle).toBe(a.van);
    expect(m.markers[1]?.x).toBe(CUTOFF.x);
    teleport(sim, CUTOFF.x, CUTOFF.z);
    sim.spawnVehicle('sedan', CUTOFF.x, CUTOFF.z - 1.9, -Math.PI / 2);
    step(sim, 0.1);
    expect(sim.interactions.prompt()).toContain('cut the power');
    const cuts: number[] = [];
    sim.events.on('generatorCut', () => cuts.push(sim.time));
    use(sim);
    expect(cuts).toEqual([sim.time]);
    expect(a.cutAt).toBe(sim.time);
    step(sim, 0.1);
    expect(m.lamp).toBeNull();
    expect(a.state).toBe('dark');
    expect(m.markers).toHaveLength(1);
    expect(m.markers[0]?.vehicle).toBe(a.van);
  });

  it.each([2, 4])('keeps GPS on the abandoned van and routes back to the market after reboarding from checkpoint %i', resume => {
    const sim = makeSim({ world: w, startHour: 20, police: false });
    expect(sim.missions.start(job.id, { resume })).toBe(true);
    step(sim, 0.1, input(), dt);
    const m = sim.missions.active!;
    const { van } = rescueOf(m)!;
    expect(m.markers[0]?.x).toBe(DROP.x);
    enter(sim);
    expect(sim.player.vehicle).toBeNull();
    expect(m.objectiveText).toContain('Get back');
    expect(m.markers[0]?.vehicle).toBe(van);
    expect(m.markers.some(pin => pin.x === DROP.x)).toBe(false);
    const { x, z } = sim.player.pos;
    teleport(sim, DROP.x, DROP.z);
    step(sim, 0.2, input(), dt);
    expect(m.markers[0]?.vehicle).toBe(van);
    expect(m.won).toBe(false);
    teleport(sim, x, z);
    enter(sim);
    expect(sim.player.vehicle).toBe(van);
    expect(m.markers[0]?.x).toBe(DROP.x);
    expect(m.markers.some(pin => pin.vehicle === van)).toBe(false);
  });

  it('uses the same circle for detection and rendering, and lets a timed departure slip through', () => {
    const { sim, m, attempt } = arrive();
    step(sim, 1.1, input(), dt);
    atDoor(sim);
    step(sim, 4, input({ throttle: 1 }), dt);
    expect(attempt.state).toBe('slipped');
    expect(m.lamp).toBeNull();
    expect(m.markers[0]?.x).toBe(DROP.x);
    expect(attempt.lookout!.ai?.policy).toBe('route');
  });

  it('sends the parked lookout after the van, restores the chase on retry, and lets it pass a stopped van', () => {
    const { sim, attempt } = arrive();
    teleport(sim, VAN.x + 3, VAN.z + 1.7);
    step(sim, 8);
    expect(attempt.state).toBe('alert');
    atDoor(sim);
    expect(attempt.lookout?.ai?.policy).toBe('chase');
    expect(sim.missions.active?.markers[0]?.x).toBe(DROP.x);
    step(sim, 11, input({ throttle: 1 }), dt);
    expect(attempt.van.pos.x).toBeLessThan(PASS_EXIT.x);
    const retry = wreckAndRetry(sim);
    expect(retry.state).toBe('alert');
    expect(sim.player.vehicle).toBe(retry.van);
    expect(retry.lookout?.ai?.policy).toBe('chase');
    expect(sim.missions.active?.objectiveText).toContain('Requins');
    step(sim, 6);
    expect(sim.missions.active?.objectiveText).toContain('Lantern Lane');
    teleport(sim, DROP.x, DROP.z);
    const before = sim.progress.money;
    retry.van.health *= 0.6;
    step(sim, 20, input(), dt);
    expect(sim.progress.money).toBe(before + job.reward);
  });

  it('keeps a quiet escape, the passenger and a single payout through a later crash, save and reload', () => {
    const { sim, attempt } = arrive();
    teleport(sim, CUTOFF.x, CUTOFF.z);
    use(sim);
    step(sim, 0.2);
    atDoor(sim);
    teleport(sim, PASS_EXIT.x - 3, PASS_EXIT.z);
    step(sim, 0.5);
    expect(attempt.state).toBe('dark');
    const retry = wreckAndRetry(sim);
    expect(retry.state).toBe('dark');
    expect(retry.cutAt).toBeUndefined();
    expect(sim.player.vehicle).toBe(retry.van);
    expect(sim.distToPlayer(PASS_EXIT.x, PASS_EXIT.z)).toBeLessThan(1);
    expect(retry.van.passengers[0]?.contact).toBe('kit');
    const paid: number[] = [];
    const saves: string[] = [];
    sim.events.on('money', e => paid.push(e.amount));
    sim.events.on('saveRequested', e => saves.push(e.poi));
    teleport(sim, DROP.x, DROP.z);
    step(sim, 20, input(), dt);
    expect(paid).toEqual([2000]);
    expect(saves).toEqual(['auto']);
    expect(sim.missions.active).toBeNull();
    const recovered = parseSave(JSON.parse(JSON.stringify(serialize(sim.progress, [], 0, 22, 1))));
    const second = visitor();
    applySave(second.progress, recovered!);
    expect(second.progress.hasDone(job.id)).toBe(true);
    expect(second.interactions.prompt() ?? '').not.toContain(job.title);
    expect(second.missions.start(job.id)).toBe(false);
  });
});

describe('Night Tide Noodles', () => {
  function atWindow(hour: number, rescued = false) {
    const s = makeSim({ world: w, startHour: hour, police: false, ambient: true, streetCrime: true });
    if (rescued) s.progress.markDone(job.id);
    s.clock.rate = 0;
    teleport(s, NOODLES.customer.x, NOODLES.customer.z);
    s.populate();
    step(s, 0.45, input(), dt);
    return s;
  }

  it('frames the cook past the driver’s shoulder, then returns to the original view without steering him', () => {
    const sim = atWindow(21.2, true);
    const cam = new CameraController(16 / 9);
    cam.mode = 'play';
    cam.reset(sim);
    cam.yaw = NOODLES.customer.heading;
    cam.pitch = -0.12;
    const look = () => {
      for (let n = 0; n < 60; n++) cam.update(dt, sim, false);
      cam.camera.updateMatrixWorld();
      return cam.camera.position.clone();
    };
    const start = look();
    const face = (p: typeof sim.player) => new Vector3(p.pos.x, p.pos.y + 1.6 * p.appearance.height, p.pos.z).project(cam.camera).x;
    use(sim);
    look();
    const cook = face(sim.peds.elm!.nightCook!);
    expect(Math.abs(cook)).toBeLessThan(0.2);
    expect(cook - face(sim.player)).toBeGreaterThan(0.17);
    expect(cam.yaw).toBe(NOODLES.customer.heading);
    cam.reducedMotion = true;
    expect(look().distanceTo(start)).toBeLessThan(0.02);
    cam.reducedMotion = false;
    step(sim, 12);
    expect(look().distanceTo(start)).toBeLessThan(0.02);
  });

  it('cuts the cook’s voice on leaving the lane without cutting a new speaker', () => {
    const sim = atWindow(21);
    const said: string[] = [];
    sim.events.on('subtitle', e => said.push(e.speaker));
    use(sim);
    teleport(sim, DROP.x, DROP.z);
    step(sim, 0.1);
    expect(said).toEqual(['Bao', '']);
    teleport(sim, NOODLES.customer.x, NOODLES.customer.z);
    use(sim);
    sim.events.emit('subtitle', { speaker: 'Jo (phone)', text: 'Hello.', duration: 1 });
    teleport(sim, DROP.x, DROP.z);
    step(sim, 0.1);
    expect(said).toEqual(['Bao', '', 'Bao', 'Jo (phone)']);
  });

  it('staffs the window in rain, pauses orders while Bao speaks and charges once per bowl', () => {
    const sim = atWindow(23.7);
    sim.weather.override('rain', 0);
    step(sim, 0.2);
    const cook = sim.peds.elm!.nightCook!;
    expect(cook.brain?.windowCook).toBe('Bao');
    const said: string[] = [];
    sim.events.on('subtitle', e => said.push(e.speaker));
    const balance = sim.progress.money;
    expect(sim.interactions.prompt()).toContain('talk to Bao');
    sim.player.health = 33;
    expect(sim.interactions.prompt()).toContain('$8');
    use(sim);
    expect(cook.shopAct).toBe(3);
    step(sim, 0.2);
    use(sim);
    expect(sim.progress.money).toBe(balance - 8);
    expect(sim.player.health).toBe(73);
    expect(said).toEqual(['Bao']);
    step(sim, 10, input(), dt);
    sim.progress.money = 7;
    expect(sim.interactions.prompt()).toContain('need $8');
    use(sim);
    expect(sim.player.health).toBe(73);
    expect(sim.progress.money).toBe(7);
  });

  it('restores Kit at the kettle with enough headroom and honours the photographed reward after midnight', () => {
    const sim = atWindow(1.5, true);
    const cook = sim.peds.elm!.nightCook!;
    expect(cook.brain?.windowCook).toBe('Kit');
    expect(cook.pos.y + cook.height).toBeLessThan(NOODLES.clearance);
    expect(cook.pos.x).toBeCloseTo(NOODLES.cook.x, 1);
    sim.player.health = 84;
    sim.progress.money = 0;
    expect(sim.interactions.prompt()).toContain('On the house');
    use(sim);
    expect(sim.player.health).toBe(100);
    expect(sim.progress.money).toBe(0);
    step(sim, 6, input(), dt);
    expect(sim.interactions.prompt()).toContain('talk to Kit');
    sim.clock.set(3);
    expect(sim.interactions.prompt()).toContain('Open 7 PM');
    expect(sim.peds.elm!.nightCook).toBeUndefined();
  });

  it('never charges through the closed blind or from behind the till', () => {
    const sim = atWindow(18.99);
    sim.player.health = 10;
    const before = sim.progress.money;
    expect(sim.interactions.prompt()).toContain('Open 7 PM');
    use(sim);
    teleport(sim, NOODLES.cook.x, NOODLES.cook.z);
    sim.clock.set(19);
    use(sim);
    expect(sim.player.health).toBe(10);
    expect(sim.progress.money).toBe(before);
  });

  it.each([[-90, 0], [90, 0], [0, 0], [90, 1]])('walks the actual passenger to the stove from %i° with a %i m offset', (heading, dx) => {
    const sim = makeSim({ world: w, startHour: 21, police: false, ambient: true, streetCrime: true });
    sim.clock.rate = 0;
    // The resume point after a quiet rescue.
    expect(sim.missions.start(job.id, { resume: 2 })).toBe(true);
    step(sim, 0.1, input(), dt);
    const a = rescueOf(sim.missions.active)!;
    const kit = a.van.passengers[0]!;
    teleport(sim, DROP.x + dx, DROP.z);
    a.van.heading = heading * Math.PI / 180;
    sim.populate();
    step(sim, 0.5, input(), dt);
    expect(kit.vehicle).toBeNull();
    expect(sim.peds.elm!.nightCook).toBeUndefined();
    expect(sim.progress.hasDone(job.id)).toBe(true);
    step(sim, 12, input(), dt);
    enter(sim);
    teleport(sim, NOODLES.customer.x, NOODLES.customer.z);
    expect(sim.interactions.prompt()).toContain('Kit is on her way');
    step(sim, 22, input(), dt);
    expect(sim.peds.elm!.nightCook?.id).toBe(kit.id);
    expect(sim.characters.filter(c => !c.removed && c.brain?.windowCook)).toHaveLength(1);
    expect(sim.interactions.prompt()).toContain('On the house');
  });

  it('has a spoken take for both evening shifts', () => {
    for (const [speaker, shift] of Object.entries(WINDOW_LINES)) {
      for (const text of [shift.meal, ...shift.chat]) expect(SPEECH.dialogue[dialogueKey(speaker, text)], text).toBeTruthy();
    }
  });
});
