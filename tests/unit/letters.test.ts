import { describe, expect, it } from 'vitest';
import type { V2 } from '../../src/core/math';
import { completionPercent } from '../../src/sim/completion';
import { louNote } from '../../src/sim/home';
import { conversation, leaveShot } from '../../src/sim/letters/conversation';
import { canChoose, chooseEnding, inviteMail, matchMail, trackMail } from '../../src/sim/letters/journey';
import { MAIL_LINES } from '../../src/sim/letters/lines';
import { MAIL_ROUND } from '../../src/sim/letters/round';
import { LAKE_START, salvageTargets } from '../../src/sim/letters/salvage';
import { mailEnding, mailState, trackedMail, type MailStage } from '../../src/sim/letters/state';
import { BIRD, CORN, GLASS, HOLLISTER, POST_OFFICE, TESS, endStack, mailPin, mailRoute } from '../../src/sim/letters/trail';
import { applySave, parseSave, serialize } from '../../src/sim/progress';
import { applyExt, parseExt, serializeExt } from '../../src/sim/saveExt';
import { Sim } from '../../src/sim/sim';
import { SPEECH, dialogueKey } from '../../src/sim/speech';
import { collectBlips, gpsRoute } from '../../src/ui/mapRender';
import { PLATFORMS } from '../../src/world/country/kestrelVenues';
import { input, step, teleport, world } from './helpers';

const w = world(), books = endStack(w)!;
const dt = 1 / 30;
const start = (ambient = false) => new Sim({ world: w, seed: 18, ambient, police: false, startHour: 14 });
const afterWheels = (stage: MailStage, ambient = false) => {
  const s = start(ambient);
  s.progress.markDone('wheels');
  Object.assign(mailState(s)!, { stage, tracking: true });
  return s;
};
const reload = (sim: Sim) => {
  const raw = serialize(sim.progress, [], 0, sim.clock.hours, sim.clock.day, serializeExt(sim));
  const parsed = parseSave(JSON.parse(JSON.stringify(raw)))!;
  const s = start();
  applySave(s.progress, parsed);
  applyExt(s, parsed.ext);
  return s;
};

function at(sim: Sim, p: V2) {
  teleport(sim, p.x, p.z);
  step(sim, 0.35);
  return sim.interactions.prompt();
}
function interact(sim: Sim) {
  sim.update(dt, input({ interact: true }));
  sim.update(dt, input());
}
function visit(sim: Sim, p: V2, phrase: string) {
  expect(at(sim, p), 'E prompt at ' + mailState(sim)?.stage).toContain(phrase);
  interact(sim);
}
function listen(s: Sim, scene: keyof typeof MAIL_LINES) {
  const expected = MAIL_LINES[scene].map(([, text]) => text);
  const seen: string[] = [];
  const off = s.events.on('subtitle', line => { if (line.text) seen.push(line.text); });
  step(s, 12 + 7 * expected.length);
  off();
  expect(seen).toEqual(expected);
}

describe('Not One Postcard', () => {
  it('has a timed voice for every line including phone variants', () => {
    for (const lines of Object.values(MAIL_LINES)) for (const [speaker, text] of lines) {
      const key = dialogueKey(speaker, text);
      const clip = SPEECH.dialogue[key];
      expect(clip, key).toBeTruthy();
      expect(SPEECH.clips[clip!]!, key).toBeGreaterThan(0.7);
    }
  });

  it('is quiet before Wheels, opt-in on old saves and absent in rooms', () => {
    const sim = start();
    expect(mailState(sim)).toBeUndefined();
    expect(at(sim, books)).toBeNull();
    sim.progress.markDone('wheels');
    const old = reload(sim);
    expect(trackedMail(old)).toBeUndefined();
    expect(serializeExt(old)?.letters).toBeUndefined();
    expect(mailPin(old)).toMatchObject({ ...books, label: '7th Hand Books' });
    const mp = new Sim({ world: w, multiplayer: true, ambient: false });
    mp.progress.markDone('wheels');
    expect(mailState(mp)).toBeUndefined();
    expect(mailPin(mp)).toBeUndefined();
    expect(collectBlips(mp, 0).some(b => b.kind === 'letters')).toBe(false);
  });

  it('introduces the trail without taking Lou’s next job or changing completion', () => {
    const sim = afterWheels('books');
    const before = completionPercent(sim, sim.players[0]!);
    inviteMail(sim);
    listen(sim, 'wheels');
    expect(sim.missions.offers().map(d => d.id)).toContain('delivery');
    expect(mailRoute(sim)).toMatchObject(books);
    const beforeReading = at(sim, books);
    expect(beforeReading).toContain('postcard');
    const opened: string[] = [];
    sim.events.on('screenOpen', ({ screen }) => opened.push(screen));
    interact(sim);
    expect(opened).toEqual(['letters']);
    expect(mailRoute(sim)).toMatchObject({ x: -790, z: -277 });
    expect(sim.progress.missionsDone).toEqual(['wheels']);
    expect(completionPercent(sim, sim.players[0]!)).toBe(before);
    trackMail(sim, false);
    const paused = reload(sim);
    expect(mailPin(paused)?.label).toBe('Gas & Grits');
    expect(mailRoute(paused)).toBeUndefined();
    trackMail(paused, true);
    expect(paused.missions.start('delivery')).toBeTruthy();
    expect(mailRoute(paused)).toBeUndefined();
    expect(mailPin(paused)).toBeUndefined();
  });

  it('works without an attendant, and an interrupted eavesdrop must be heard in cover', () => {
    const sim = afterWheels('tess');
    visit(sim, TESS, 'work order');
    expect(mailState(sim)?.stage).toBe('hollister');
    visit(sim, HOLLISTER, 'mailbox');
    expect(mailState(sim)?.stage).toBe('corn');
    visit(sim, CORN, 'deputy');
    step(sim, 1);
    at(sim, HOLLISTER);
    step(sim, 16);
    expect(mailState(sim)?.stage).toBe('corn');
    visit(sim, CORN, 'deputy');
    step(sim, 26);
    expect(mailState(sim)?.stage).toBe('launch');
    expect(mailRoute(sim)).toMatchObject({ x: -1855, z: -275 });
  });

  it('lets Tess tell the story herself and remains playable after walking away', () => {
    const sim = afterWheels('tess', true);
    visit(sim, TESS, 'ask Tess');
    expect(sim.peds.gasGrits?.atCounter?.talk?.speaks).toBe(true);
    at(sim, HOLLISTER);
    expect(mailState(sim)?.stage).toBe('tess');
    visit(sim, TESS, 'ask Tess');
    step(sim, 30);
    expect(mailState(sim)?.stage).toBe('hollister');
  });

  it('keeps the parked car on the long swim and releases it after the return', () => {
    const sim = afterWheels('launch', true);
    const car = sim.spawnVehicle('sedan', -1854, -275, 0);
    sim.playerCtl.lastVehicle = car;
    visit(sim, LAKE_START, 'missing mail');
    expect(car.persistent).toBe(true);
    for (const id of [0, 1, 2]) at(sim, salvageTargets(sim.time, 0)[id]!);
    expect(sim.distToPlayer(car.pos.x, car.pos.z)).toBeGreaterThan(250);
    step(sim, 2);
    expect(car.removed).toBe(false);
    expect(car.persistent).toBe(true);
    at(sim, LAKE_START);
    expect(car.persistent).toBe(false);
    expect(car.drivable).toBe(true);
  });

  it('saves each bag and uses the real telescope to unlock the western lead', () => {
    let sim = afterWheels('launch');
    visit(sim, LAKE_START, 'missing mail');
    expect(collectBlips(sim, sim.time).filter(b => b.kind === 'letters')).toHaveLength(3);
    for (const id of [2, 0, 1]) {
      const p = salvageTargets(sim.time, 0)[id]!;
      at(sim, p);
      expect(sim.player.state).toBe('swimming');
      if (id === 2) {
        sim = reload(sim);
        expect(trackedMail(sim)?.salvage).toBe(4);
        const returnToLake = mailRoute(sim)!;
        expect(returnToLake.label).toBe('Fishing dock');
        expect(gpsRoute(sim, returnToLake.x, returnToLake.z, 0, true).length).toBeGreaterThan(4);
        expect(collectBlips(sim, sim.time).filter(b => b.kind === 'letters')).toHaveLength(1);
        at(sim, LAKE_START);
        const next = mailRoute(sim)!;
        expect(gpsRoute(sim, next.x, next.z, 0, true)).toHaveLength(2);
        expect(collectBlips(sim, sim.time).filter(b => b.kind === 'letters')).toHaveLength(2);
      }
    }
    expect(mailState(sim)?.stage).toBe('scope');
    expect(mailPin(sim)).toEqual(mailRoute(sim));
    expect(mailPin(sim)?.label).toBe('Swim to the ladder');
    matchMail(sim);
    expect(mailState(sim)?.stage).toBe('scope');
    trackMail(sim, false);
    visit(sim, GLASS, 'windmills');
    expect(trackedMail(sim)?.stage).toBe('scope');
    expect(sim.interactions.lookout).toBe('opal');
    matchMail(sim);
    expect(sim.interactions.lookout).toBe(false);
    expect(mailRoute(sim)).toMatchObject({ x: POST_OFFICE.x, z: POST_OFFICE.z });
  });

  it('keeps paused searches at the dock and lets you resume without the phone', () => {
    const sim = afterWheels('lake');
    mailState(sim)!.salvage = 3;
    trackMail(sim, false);
    expect(mailRoute(sim)).toBeUndefined();
    expect(mailPin(sim)?.label).toBe('Fishing dock');
    visit(sim, LAKE_START, 'resume the search');
    expect(mailRoute(sim)?.bag).toBe(2);
    expect(trackedMail(reload(sim))?.salvage).toBe(3);
  });

  it('gives the player control of the camera during a conversation without losing the next lines', () => {
    const sim = afterWheels('market');
    visit(sim, POST_OFFICE, 'show Nell');
    const first = conversation(sim)!;
    expect(first.contact.missionTag).toBe('mail_nell');
    expect(sim.player.talk?.to).toBe(first.contact);
    expect(sim.controlLock).toBeFalsy();
    sim.update(dt, input({ moveZ: 1 }));
    expect(conversation(sim)).toBeUndefined();
    expect(sim.player.talk).toBeNull();
    step(sim, 23);
    expect(mailState(sim)?.stage).toBe('round');
    expect(conversation(sim)).toBeUndefined();
    expect(first.contact.talk).toBeNull();
  });

  it('leaves the conversation camera for free look, a chase or walking away', () => {
    const sim = afterWheels('corn');
    visit(sim, CORN, 'deputy');
    expect(conversation(sim)).toMatchObject({ listening: true, shot: 'wide' });
    expect(sim.player.talk).toBeFalsy();
    leaveShot(sim);
    step(sim, 5);
    expect(conversation(sim)).toBeUndefined();
    at(sim, HOLLISTER);
    visit(sim, CORN, 'deputy');
    const deputy = conversation(sim)!.contact;
    expect(deputy.act).toBe('call');
    sim.wanted.setLevel(1);
    step(sim, 0.2);
    expect(deputy.talk).toBeNull();
    expect(deputy.act).toBe('none');
    expect(conversation(sim)).toBeUndefined();
    expect(mailState(sim)?.stage).toBe('corn');
  });

  it('repeats only the line cut off by a chase and finishes the final call once', () => {
    const sim = afterWheels('kept');
    Object.assign(mailState(sim)!, { tracking: false, callback: 0.3 });
    const heard: string[] = [];
    sim.events.on('subtitle', e => { if (e.text) heard.push(e.text); });
    for (let n = 0; n < 500 && heard.length < 2; n++) sim.update(dt, input());
    expect(heard).toHaveLength(2);
    sim.wanted.setLevel(1);
    step(sim, 2);
    expect(heard).toHaveLength(2);
    sim.wanted.setLevel(0);
    step(sim, 28);
    const script = MAIL_LINES.sunday.map(l => l[1]);
    expect(heard).toEqual([script[0], script[1], script[1], script[2]]);
    expect(mailState(reload(sim))!.callback).toBe(-1);
  });

  it.each([[false, 500], [true, 300]])('pays the route only once, even after a reload (late %s)', (late, pay) => {
    let sim = afterWheels('market');
    visit(sim, POST_OFFICE, 'Nell');
    step(sim, 28);
    expect(mailState(sim)?.stage).toBe('round');
    expect(sim.vehicles.some(v => v.persistent && v.kind === 'scooter')).toBe(true);
    const cash = sim.progress.money;
    for (let i = 0; i < MAIL_ROUND.length; i++) {
      const stop = MAIL_ROUND[i]!;
      visit(sim, stop, stop.label);
      interact(sim);
      if (!i) {
        if (late) step(sim, 102);
        sim = reload(sim);
        expect(mailState(sim)?.delivery).toBe(1);
      }
    }
    expect(sim.progress.money).toBe(cash + pay);
    expect(mailState(reload(sim))?.stage).toBe('base');
  });

  it.each(['sent', 'kept'] as const)('reaches the bird, commits %s just once and remembers the reply', choice => {
    const sim = afterWheels('base');
    at(sim, PLATFORMS[1]!.exit);
    expect(mailState(sim)?.stage).toBe('summit');
    chooseEnding(sim, choice);
    expect(mailEnding(sim.progress)).toBeUndefined();
    visit(sim, BIRD, 'talk to Vic');
    step(sim, 51);
    expect(canChoose(sim)).toBe(true);
    const away = reload(sim);
    expect(canChoose(away)).toBe(false);
    visit(away, BIRD, 'last postcard');
    chooseEnding(away, choice);
    chooseEnding(away, choice === 'sent' ? 'kept' : 'sent');
    expect(mailEnding(away.progress)).toBe(choice);
    const done = reload(away);
    expect(mailRoute(done)).toBeUndefined();
    expect(mailPin(done)).toBeUndefined();
    const lines: string[] = [];
    done.events.on('subtitle', l => lines.push(l.text));
    step(done, 110);
    expect(lines).toEqual(MAIL_LINES[choice === 'sent' ? 'delivered' : 'sunday'].map(l => l[1]));
    expect(louNote(done.progress)).toContain(choice === 'sent' ? 'magnet' : 'thermos');
    expect(mailState(reload(done))!.callback).toBe(-1);
    done.resetSystems();
    expect(mailState(done)!.stage).toBe('books');
    expect(mailEnding(done.progress)).toBeUndefined();
  });

  it('discards malformed entries and never indexes an impossible address or bag', () => {
    expect(parseExt({ letters: { stage: 'expired' } })?.letters).toBeUndefined();
    expect(parseExt({ letters: { stage: 'round', delivery: 5, seconds: -8 } })?.letters).toMatchObject({ delivery: 0, seconds: 0 });
    expect(parseExt({ letters: { stage: 'lake', salvage: 7 } })?.letters).toMatchObject({ salvage: 0 });
  });
});
