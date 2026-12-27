import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { wrapAngle } from '../../src/core/math';
import type { CountryView } from '../../src/render/country';
import { buildMailRound } from '../../src/render/country/mailRound';
import { Overhangs } from '../../src/render/overhangs';
import { buildCoverMap, coverAt } from '../../src/render/rainCover';
import { EXPRESS, mailOffer } from '../../src/sim/letters/journey';
import { canPost, MAIL_ROUND, offerMailBike, releaseMailBike } from '../../src/sim/letters/round';
import { mailState } from '../../src/sim/letters/state';
import { blockedWalk } from '../../src/sim/shortWalk';
import { Sim } from '../../src/sim/sim';
import { gpsRoute, waypointReach } from '../../src/ui/mapRender';
import { PLATFORMS } from '../../src/world/country/kestrelVenues';
import { MAILBOXES, mailDirections, NELL, POST_ROOF } from '../../src/world/country/mailRound';
import { MARKET } from '../../src/world/country/westPlaza';
import { toWorld } from '../../src/world/frame';
import { installCanvasStubs } from '../support/canvasStub';
import { input, step, teleport, world } from './helpers';

installCanvasStubs();
const w = world();
const fresh = (multiplayer = false) => new Sim({ world: w, multiplayer, ambient: false, police: false });
function round() {
  const sim = fresh();
  sim.progress.markDone('wheels');
  const mail = mailState(sim)!;
  Object.assign(mail, { stage: 'round', tracking: true });
  teleport(sim, MARKET.job.x, MARKET.job.z);
  step(sim, 0.1);
  return { sim, mail };
}

describe('Not One Postcard · Southbank round', () => {
  it('leaves the counter, both staff exits and the three slots accessible', () => {
    expect(w.isFree(NELL.x, NELL.z, 0.5)).toBe(true);
    for (let dx = -2; dx <= 2; dx += 0.1) expect(w.isFree(NELL.x + dx, NELL.z, 0.4)).toBe(true);
    expect(w.isFree(NELL.x, NELL.z + 1, 0.2)).toBe(false);
    expect(w.isFree(MARKET.job.x, MARKET.job.z, 1.2)).toBe(true);
    const sim = fresh();
    for (const [i, { x, z }] of MAIL_ROUND.entries()) {
      expect(w.isFree(x, z, 0.95)).toBe(true);
      expect(waypointReach(x, z)).toBeLessThanOrEqual(1.88);
      teleport(sim, x, z);
      expect(canPost(sim, i)).toBe(true);
      expect(canPost(sim, (i + 1) % 3)).toBe(false);
      sim.player.pos.y += 1.3;
      expect(canPost(sim, i)).toBe(false);
      const other = toWorld(MAILBOXES[i]!.face, 0, -0.01);
      teleport(sim, other.x, other.z);
      expect(canPost(sim, i)).toBe(false);
    }
  });

  it('offers one red Zippa 50 in an unoccupied bay without stranding it on release', () => {
    const sim = fresh();
    const { x, z } = MARKET.job;
    sim.spawnVehicle('sedan', x + 3.6, z, 0);
    const v = offerMailBike(sim)!;
    expect(v.kind).toBe('scooter');
    expect(v.color).toBe(0xe74c3c);
    expect(v.pos.x).toBeGreaterThan(x + 3.6);
    expect(v.persistent).toBe(true);
    expect(offerMailBike(sim)).toBe(v);
    sim.seat(sim.player, v, 0);
    const target = MAIL_ROUND[0]!;
    teleport(sim, target.x, target.z);
    v.speed = 2;
    expect(canPost(sim, 0)).toBe(false);
    v.speed = 0.3;
    expect(canPost(sim, 0)).toBe(true);
    releaseMailBike(sim);
    expect(v.persistent).toBe(false);
    expect(v.removed).toBe(false);
    expect(sim.player.vehicle).toBe(v);
    const online = fresh(true);
    teleport(online, target.x, target.z);
    expect(offerMailBike(online)).toBeUndefined();
    expect(canPost(online, 0)).toBe(false);
  });

  it('preserves nearby manually placed pins and unrelated drives', () => {
    const connect = () => { throw new Error('unexpected letter detour'); };
    for (const { x, z } of MAIL_ROUND)
      expect(mailDirections(MARKET.job, { x: x + 0.1, z }, connect)).toBeNull();
    expect(mailDirections({ x: -3531, z: 876 }, MARKET.photo, connect)).toBeNull();
    expect(mailDirections({ x: -3504, z: 708 }, PLATFORMS[0]!.board, connect)).toBeNull();
    const { sim } = round();
    const scooter = offerMailBike(sim)!;
    sim.seat(sim.player, scooter, 0);
    const pier = MAIL_ROUND[2]!;
    for (const z of [748, 735, 723, 719]) {
      teleport(sim, pier.x + 1.6, z);
      const path = gpsRoute(sim, pier.x, pier.z, 0, true);
      expect(path.every(p => p.z <= z)).toBe(true);
      for (let j = 1; j < path.length; ++j)
        expect(blockedWalk(w, path[j - 1]!, path[j]!)).toBeNull();
    }
    for (const [i, drop] of MAIL_ROUND.entries()) {
      teleport(sim, drop.x, drop.z);
      const destination = MAIL_ROUND[i + 1] ?? PLATFORMS[0]!.board;
      const path = gpsRoute(sim, destination.x, destination.z, 0, true);
      expect(path.at(-1)).toMatchObject({ x: destination.x, z: destination.z });
      for (let j = 1; j < path.length && path[j]!.z > 700; ++j)
        expect(blockedWalk(w, path[j - 1]!, path[j]!)).toBeNull();
    }
  });

  it('turns north by the east kerb of Alder before entering oncoming traffic', () => {
    const { sim } = round();
    const bike = offerMailBike(sim)!;
    sim.seat(sim.player, bike, 0);
    const grove = MAIL_ROUND[1]!, pier = MAIL_ROUND[2]!;
    teleport(sim, grove.x, grove.z);
    bike.heading = -Math.PI / 2;
    const path = gpsRoute(sim, pier.x, pier.z, 0, true);
    const turn = path[1]!, north = path[2]!;
    expect(w.roads.isOnRoad(turn.x, turn.z)).toBe(true);
    expect(w.roads.isOnRoad(turn.x + 0.4, turn.z)).toBe(false);
    expect(north.z).toBeLessThan(turn.z);
    expect(w.roads.nearestLane(turn.x, turn.z).lane.dz).toBeLessThan(-0.9);
  });

  // No teleporting through the district. Start on foot, mount with F if
  // desired, follow the actual GPS polyline with six-frame taps and press E.
  for (const ride of [true, false]) it(ride ? 'rides the Zippa for the tip' : 'pays a runner even after the express deadline', () => {
    const { sim, mail } = round();
    const c = sim.player, bike = offerMailBike(sim)!;
    const money = sim.progress.money, health = bike.health;
    if (ride) {
      for (let i = 0; i < 28 && bike.pos.x - c.pos.x > 1.3; ++i)
        step(sim, 0.05, input({ moveZ: 1, cameraYaw: Math.PI / 2 }));
      step(sim, 1 / 60, input({ enterExit: true }));
      step(sim, 0.94);
      expect(c.vehicle).toBe(bike);
    }
    const p = ride ? bike.pos : c.pos;
    for (const [i, dest] of MAIL_ROUND.entries()) {
      const path = gpsRoute(sim, dest.x, dest.z, 0, true).slice(1);
      for (let j = 0; j < 850 && !canPost(sim, i); ++j) {
        const next = path[0]!, last = path.length === 1;
        const d = Math.hypot(next.x - p.x, next.z - p.z);
        const radius = ride ? Math.min(8, Math.max(3, bike.speed * 0.65)) : 0.4;
        if (!last && d < radius) {
          path.shift();
          continue;
        }
        const yaw = Math.atan2(next.x - p.x, next.z - p.z);
        if (ride) {
          const turn = wrapAngle(bike.heading + 0.075 * bike.angVel - yaw);
          const steer = Math.abs(turn) < 0.054 ? 0 : Math.sign(turn);
          const limit = Math.abs(turn) > 0.5 ? 5 : last ? Math.sqrt(Math.max(0, (d - 0.89) * 17))
            : Math.min(17, Math.sqrt(Math.max(32, (d - 9) * 15 + 29)));
          step(sim, 0.1, input({ steer, steerDigital: !!steer, throttle: bike.speed < limit - 0.18 ? 1 : 0, brake: bike.speed > limit + 0.28 ? 1 : 0 }));
        } else step(sim, 0.1, input({ moveZ: 1, cameraYaw: yaw, sprint: true }));
      }
      expect(mailOffer(sim, sim.players[0]!)?.label).toContain(dest.label);
      step(sim, 0.2, input({ interact: true, handbrake: true }));
      expect(mail.delivery).toBe(i + 1);
    }
    expect(mail.stage).toBe('base');
    expect(mail.seconds <= EXPRESS).toBe(ride);
    expect(sim.progress.money - money).toBe(ride ? 500 : 300);
    expect(bike.health).toBe(health);
    expect(bike.persistent).toBe(false);
  });

  it('shelters the clerk and sends one letter into the correct slot when the flag goes down', () => {
    const moving = new THREE.Group(), overhangs = new Overhangs(), meshes: THREE.Mesh[] = [];
    const textures: THREE.Texture[] = [];
    const update = buildMailRound({
      moving,
      city: { overhangs, materials: { facadeWalls: [] }, kitTextures: textures } as unknown as CountryView['city'],
      add: (geo, mat, opts) => {
        const mesh = new THREE.Mesh(geo, mat);
        mesh.name = opts!.name!;
        meshes.push(mesh);
      },
    } as CountryView);
    expect(textures).toHaveLength(1);
    expect(meshes).toHaveLength(2);
    const cover = buildCoverMap(w, undefined, overhangs);
    expect(coverAt(cover, NELL.x, NELL.z)).toBeCloseTo(POST_ROOF.ceiling);
    expect(coverAt(cover, MARKET.job.x, MARKET.job.z)).toBeLessThan(1);
    let count = 0;
    const normal = new THREE.Vector3();
    for (const { geometry } of meshes) {
      const n = geometry.getAttribute('normal');
      for (let i = 0; i < n.count; ++i) {
        if (Math.abs(normal.fromBufferAttribute(n, i).length() - 1) > 0.01) throw new Error('Bad post office normal');
      }
      count += geometry.index!.count / 3;
    }
    expect(count).toBeLessThan(4500);
    const { sim, mail } = round();
    const flag = moving.getObjectByName('post-lamp')!, letter = moving.getObjectByName('post-letter')!;
    for (const [i, { face }] of MAILBOXES.entries()) {
      const t = 2 * i;
      const cam = { ...MAIL_ROUND[i]!, y: 1.6 };
      update(1, t, sim, cam);
      expect(flag.visible).toBe(true);
      expect(flag.rotation.y).toBeCloseTo(face.rot);
      expect(letter.visible).toBe(false);
      ++mail.delivery;
      if (i === 2) mail.stage = 'base';
      update(0, t + 0.1, sim, cam);
      expect(letter.visible).toBe(true);
      const dist = () => Math.hypot(letter.position.x - face.x, letter.position.z - face.z);
      expect(dist()).toBeGreaterThan(0.6);
      update(0, t + 0.75, sim, cam);
      expect(dist()).toBeLessThan(0.2);
      update(0, t + 1, sim, cam);
      expect(letter.visible).toBe(false);
    }
    expect(flag.visible).toBe(false);
  });
});
