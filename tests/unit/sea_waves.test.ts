// The sea's swell (render/waves.ts) and where it reaches (render/seaShelter.ts): the shelter and depth baked over the
// world, which calm the harbours, the canal, the Marina and the water along the quays and leave the open sea and the
// beaches to the waves; the breakers over the beach and the clearance under the decks; a boat riding and slamming; a
// swimmer and his camera riding the swell.

import * as THREE from 'three';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { BoatView, SLAM_SPEED } from '../../src/render/boatView';
import { CameraController } from '../../src/render/camera';
import { CrowdView } from '../../src/render/crowd';
import { onDrawn, riderMount } from '../../src/render/riders';
import { countyShore, seaDepthCpu, seaHeightAt, seaUniforms, setSeaShelter, updateSea, type CountyShore } from '../../src/render/sea';
import { seaShore } from '../../src/render/seaShore';
import { bakeSeaShelter, SHELTER_CELL, SHELTER_RAMP } from '../../src/render/seaShelter';
import {
  CALM_SEA, OPEN_SEA, SEA_GRIDS, SURF_BAR, SURF_BAR_FADE, SURF_GAMMA, SURF_KZ, SURF_S, SURF_SYNC_DEPTH, SURF_W, SURF_WAVES, WAVE_DIR, WAVE_K, seaHeight, shelterAt, surfDepth, surfPhases,
  waveDisplacement, wavePhases, type SeaSurface, type ShelterMap,
} from '../../src/render/waves';
import { SWIM_FLOAT } from '../../src/sim/characterPhysics';
import type { Vehicle } from '../../src/sim/entities';
import { SWIM_HIP, WEAPON_POINTS, weaponPose, windowMuzzle } from '../../src/sim/pose';
import { BEACH_W, CURB_H, DECK_SLAB, SAND_DROP, WATER_Y } from '../../src/world/constants';
import { segmentJoints } from '../support/crowdJoints';
import { makeSim, world } from './helpers';

await vi.hoisted(async () => {
  const m = await import('../support/canvasStub');
  m.installCanvasStubs();
});

let county: CountyShore;
let map: ShelterMap;

beforeAll(() => {
  county = countyShore(world().layout.country);
  map = bakeSeaShelter(world(), county);
});

const at = (x: number, z: number) => shelterAt(map, x, z);

describe('the shelter map', () => {
  it('covers the world with deep sea at its edges, open to the north, east and south and in the county\'s lee to the west', () => {
    const b = world().layout.bounds;
    expect(map.minX).toBeLessThan(b.worldMinX - 100);
    expect(map.minZ).toBeLessThan(b.worldMinZ - 100);
    expect(map.minX + map.nx * map.cell).toBeGreaterThan(b.worldMaxX + 100);
    expect(map.minZ + map.nz * map.cell).toBeGreaterThan(b.worldMaxZ + 100);
    expect(map.cell).toBe(SHELTER_CELL);
    for (const [x, z] of [[0, map.minZ - 500], [5000, 5000], [b.worldMaxX + 110, -200], [map.minX - 500, 0]] as const) {
      const s = at(x, z);
      // The swell comes from the east: west of the county, a couple of kilometres of land shelter the sea.
      if (x < b.worldMinX) expect(s[0], `${x} ${z}`).toBeLessThan(0.05);
      else expect(s[0], `${x} ${z}`).toBeCloseTo(1, 6);
      expect(s[1], `${x} ${z}`).toBeCloseTo(OPEN_SEA[1]!, 6);
    }
  });

  it('calms the harbour basin, the coves and bays, the canal and the Marina', () => {
    const calm: Array<[string, number, number]> = [
      ['Port Basin', -440, 455], ['Loon Harbour', -450, 90], ['Northshore Bay', 270, -440], ['Cedar Bay', 316, 420], ['Hillcrest Cove', -440, -450],
      ['Cartier Canal', -175, 0], ['Cartier Canal north mouth', -175, -514],
      // The moored boats between the Marina's slips, and under the seaward half of Azur Pier and the Isle's jetty.
      ['Marina boat', 596, 466], ['Marina boat', 622, 466], ['Marina boat', 648, 466], ['Azur Pier', 650, 40], ["Smuggler's Isle jetty", 250, -600],
      ['Southgate Bridge', -600, 268],
    ];
    for (const [name, x, z] of calm) expect(at(x, z)[0], name).toBeLessThan(0.02);
  });

  it('lets the waves grow back over SHELTER_RAMP from the quays and sea walls, but not from the beaches', () => {
    const b = world().layout.bounds;
    // North of the north quay's east end and west of the city in the sound: calm at the wall; north of the quay, where no
    // land stands east of it, open by the ramp's end (the sound is in the city's lee: below).
    for (const [x, z, nx, nz] of [[400, b.landMinZ, 0, -1], [b.landMinX, -100, -1, 0]] as const) {
      expect(at(x + nx * 2, z + nz * 2)[0]).toBeLessThan(0.02);
      expect(at(x + nx * 10, z + nz * 10)[0]).toBeLessThan(0.12);
    }
    expect(at(400, b.landMinZ - SHELTER_RAMP[1] - 6)[0]).toBeGreaterThan(0.98);
    // The east beach: open right up to its waterline, which the depth pins (a third of the way down the sand).
    const waterline = b.beachStartX + 110 * (1.15 / 3.2);
    for (const z of [-400, -150, 250]) {
      for (const x of [waterline + 1, waterline + 20, b.beachEndX - 2, b.beachEndX + 60]) {
        const s = at(x, z);
        expect(s[0], `${x} ${z}`).toBeGreaterThan(0.99);
        expect(s[1], `${x} ${z}`).toBeCloseTo(seaDepthCpu(seaShore(world().layout), x, z, county), 1);
      }
    }
    // The county's shore off its east coast shelves into the sound like a beach: no wall, so at its waterline the sea has
    // what the city's lee leaves it 40 m out, where the swell wraps in round the city's south end.
    expect(at(-680, 400)[1]).toBeGreaterThan(0.5);
    expect(at(-640, 400)[0]).toBeGreaterThan(0.05);
    expect(at(-680, 400)[0]).toBeGreaterThan(0.9 * at(-640, 400)[0]!);
  });

  it('puts the sea west of land in its lee: Collines Sound behind the city calm, filling in round headlands and islands', () => {
    // The sound's middle, half a kilometre from the city's ends, keeps none of the easterly swell.
    expect(at(-585, -100)[0]).toBeLessThan(0.02);
    expect(at(-585, -300)[0]).toBeLessThan(0.02);
    // Behind Smuggler's Isle the swell closes in again: some of it 100 m behind, open seas east of the Isle and the turbines.
    expect(at(150, -600)[0]).toBeGreaterThan(0.3);
    expect(at(150, -600)[0]).toBeLessThan(0.9);
    expect(at(476, -790)[0]).toBeGreaterThan(0.99);
    // The east beach is in nobody's lee, to its waterline.
    const b = world().layout.bounds;
    expect(at(b.beachStartX + 110 * (1.15 / 3.2) + 0.5, -150)[0]).toBeGreaterThan(0.99);
  });

  it('leaves the surf beside and under Azur Pier\'s shoreward half, where the depth keeps it off the deck, and calms its seaward half', () => {
    const pier = world().layout.decks.find((d) => d.name === 'Azur Pier')!.rect;
    const b = world().layout.bounds;
    // Where the sand is 1.2 m deep the depth caps the waves at half a metre, under the deck's underside 1.1 m up.
    const x = b.beachStartX + (BEACH_W * (1.2 + CURB_H - WATER_Y)) / SAND_DROP;
    for (const z of [pier.minZ - 5, pier.minZ - 10, (pier.minZ + pier.maxZ) / 2, pier.maxZ + 5]) expect(at(x, z)[0], `z ${z}`).toBeGreaterThan(0.95);
    // Out where the storm's crests would reach the deck, the water under it is calm, and 2 m off its side nearly so.
    expect(at(650, (pier.minZ + pier.maxZ) / 2)[0]).toBeLessThan(0.02);
    expect(at(650, pier.minZ - 2)[0]).toBeLessThan(0.1);
  });

  it('holds the drawn depth and its slope: shoreward down the beach, negative on land', () => {
    const beach = at(560, -150);
    expect(beach[1]).toBeCloseTo(seaDepthCpu(seaShore(world().layout), 560, -150, county), 2);
    expect(beach[2]).toBeCloseTo(3.2 / 110, 3);
    expect(Math.abs(beach[3]!)).toBeLessThan(1e-3);
    // Downtown's streets stand a metre over the sea.
    expect(at(0, 0)[1]).toBeLessThanOrEqual(WATER_Y);
  });

  it('samples bilinearly between lattice points, and the texture the GPU filters holds the same map to half-float precision', () => {
    const k = (j: number, i: number) => (j * map.nx + i) * 4;
    const i = 400;
    const j = 200;
    const x0 = map.minX + (i + 0.5) * map.cell;
    const z0 = map.minZ + (j + 0.5) * map.cell;
    expect(at(x0, z0)[1]).toBeCloseTo(map.data[k(j, i) + 1]!, 6);
    const mid = at(x0 + map.cell * 0.25, z0 + map.cell * 0.5)[1]!;
    const want = (map.data[k(j, i) + 1]! * 0.75 + map.data[k(j, i + 1) + 1]! * 0.25) * 0.5 + (map.data[k(j + 1, i) + 1]! * 0.75 + map.data[k(j + 1, i + 1) + 1]! * 0.25) * 0.5;
    expect(mid).toBeCloseTo(want, 6);
    expect(shelterAt(null, 3, 4)).toEqual([...OPEN_SEA]);
    // The GPU filters the half floats the texture holds: decoded and sampled the same way, they agree with the CPU twin's
    // floats to half-float precision (a part in a thousand, or a thousandth near zero) everywhere it is sampled.
    const u = seaUniforms();
    setSeaShelter(u, map);
    const tex = u.uSeaShelter.value;
    expect(tex.type).toBe(THREE.HalfFloatType);
    expect(tex.magFilter).toBe(THREE.LinearFilter);
    const half = tex.image.data as Uint16Array;
    const decoded = { ...map, data: Float32Array.from(half, (h) => THREE.DataUtils.fromHalfFloat(h)) };
    let worst = 0;
    for (let k = 0; k < 4000; k++) {
      const x = map.minX + ((k * 37.3) % (map.nx * map.cell));
      const z = map.minZ + ((k * 91.7) % (map.nz * map.cell));
      const a = shelterAt(map, x, z, [0, 0, 0, 0]);
      const g = shelterAt(decoded, x, z, [0, 0, 0, 0]);
      for (let c = 0; c < 4; c++) worst = Math.max(worst, Math.abs(a[c]! - g[c]!) / (Math.abs(a[c]!) + 1));
    }
    expect(worst).toBeLessThan(1e-3);
  });
});

/** The sea as drawn at time `t` and sea state `sea`, the grid centred on (ox, oz), with the shelter map. */
function drawnSea(t: number, sea: number, ox: number, oz: number): SeaSurface {
  const phases = wavePhases(t);
  return { phases, surf: surfPhases(phases, world().layout.bounds.beachStartX), sea, ox, oz, fadeStart: [...SEA_GRIDS.fine.fadeStart], fadeEnd: [...SEA_GRIDS.fine.fadeEnd], shelter: map };
}

describe('the waves over the beach and under the decks', () => {
  it('on the east beach the swell shoals into breakers, steeper than the swell and capped by the depth, and the waterline stays put', () => {
    const b = world().layout.bounds;
    const z = -150;
    for (const sea of [CALM_SEA, 1]) {
      let breaker = { lo: Infinity, hi: -Infinity };
      // A minute and a half, long enough for a set to come in (the breakers beat about a minute apart).
      for (let k = 0; k < 360; k++) {
        const s = drawnSea(k * 0.25, sea, 560, z);
        for (let x = b.beachStartX + 30; x < b.beachEndX; x += 0.7) {
          const d = seaDepthCpu(seaShore(world().layout), x, z, county);
          const h = seaHeight(s, x, z);
          // Never over SURF_GAMMA times the depth (a wave breaks before it gets taller), never draining the sand.
          expect(h, `x ${x.toFixed(1)} depth ${d.toFixed(2)}`).toBeLessThanOrEqual(SURF_GAMMA * Math.max(d, 0) * 1.05 + 1e-3);
          expect(h).toBeGreaterThan(-Math.max(d, 0) - 1e-3);
          if (Math.abs(d - 1.2) < 0.05) breaker = { lo: Math.min(breaker.lo, h), hi: Math.max(breaker.hi, h) };
        }
      }
      // A set's breaker about a metre high where the beach is 1.2 m deep (a wave breaks at about 0.8 times the depth).
      expect(breaker.hi - breaker.lo, `sea ${sea}`).toBeGreaterThan(0.75);
    }
    // Each breaker comes in with its own swell wave: at SURF_SYNC_DEPTH the two are in step, all along the beach (the bars
    // have faded out by then).
    const x = b.beachStartX + (BEACH_W * (SURF_SYNC_DEPTH + CURB_H - WATER_Y)) / SAND_DROP;
    expect(SURF_BAR_FADE[1]).toBeLessThanOrEqual(SURF_SYNC_DEPTH);
    for (const t of [0, 13.1, 444.4]) {
      const phases = wavePhases(t);
      const surf = surfPhases(phases, b.beachStartX);
      for (const zz of [-300, -150, 80]) {
        for (let i = 0; i < SURF_WAVES; i++) {
          const breakerPh = SURF_S[i]! * Math.sqrt(surfDepth(zz, SURF_SYNC_DEPTH)) - SURF_KZ[i]! * zz + surf[i]!;
          const swell = WAVE_K[i]! * (WAVE_DIR[i]![0] * x + WAVE_DIR[i]![1] * zz) - phases[i]!;
          expect(Math.sin(breakerPh), `wave ${i} t ${t} z ${zz}`).toBeCloseTo(Math.sin(swell), 6);
        }
      }
    }
  });

  it('the breakers bunch up shoreward, come in sets, and break further out over the bars than in the rips', () => {
    const b = world().layout.bounds;
    const slope = SAND_DROP / BEACH_W;
    // Shallow-water waves slow as the water shallows: a crest every ~28 m where they break, every ~10 m by the swash.
    const spacing = (d: number) => (2 * Math.PI) / ((SURF_S[0]! * slope) / (2 * Math.sqrt(d)));
    expect(spacing(1.7)).toBeGreaterThan(25);
    expect(spacing(1.7)).toBeLessThan(31);
    expect(spacing(0.2)).toBeLessThan(11);
    expect(SURF_W.reduce((a, w) => a + w, 0)).toBeCloseTo(1, 9);
    // Sets: the breakers' height 1.2 m deep, window by window of 7 s (about a wave each) over three minutes, varies from
    // a lull's to a set's.
    const z = -150;
    const x = b.beachStartX + (BEACH_W * (1.2 + CURB_H - WATER_Y)) / SAND_DROP;
    const windows: number[] = [];
    for (let w = 0; w < 26; w++) {
      let top = 0;
      for (let k = 0; k < 28; k++) top = Math.max(top, Math.abs(waveDisplacement(drawnSea(w * 7 + k * 0.25, CALM_SEA, x, z), x, z)[1]));
      windows.push(top);
    }
    expect(Math.max(...windows) / Math.min(...windows)).toBeGreaterThan(2);
    // The bars and rips: the depth the breakers feel ranges SURF_BAR either side of the sand's along the beach where it is
    // shallow, and is the sand's from where they take over from the swell.
    let lo = Infinity;
    let hi = -Infinity;
    for (let zz = -500; zz <= 500; zz += 2) {
      lo = Math.min(lo, surfDepth(zz, 0.8));
      hi = Math.max(hi, surfDepth(zz, 0.8));
      expect(surfDepth(zz, SURF_BAR_FADE[1])).toBeCloseTo(SURF_BAR_FADE[1], 9);
    }
    expect(lo).toBeLessThan(0.8 * (1 - 0.8 * SURF_BAR));
    expect(hi).toBeGreaterThan(0.8 * (1 + 0.8 * SURF_BAR));
  });

  it('in a storm nothing rises through the decks or over the quays, and the land by the water stays dry', () => {
    const layout = world().layout;
    const b = layout.bounds;
    const decks = layout.decks.filter((d) => !d.dirt);
    let worstDeck = -Infinity;
    let worstQuay = -Infinity;
    for (let k = 0; k < 40; k++) {
      const t = k * 0.71;
      for (const d of decks) {
        const r = d.rect;
        const s = drawnSea(t, 1, (r.minX + r.maxX) / 2, (r.minZ + r.maxZ) / 2);
        for (let x = r.minX - 1; x <= r.maxX + 1; x += 3) {
          for (let z = r.minZ - 1; z <= r.maxZ + 1; z += 3) worstDeck = Math.max(worstDeck, seaHeight(s, x, z) - (d.y - DECK_SLAB - WATER_Y));
        }
      }
      // Two metres out from the land rectangle's west, north and south quays.
      const s = drawnSea(t, 1, 0, 0);
      for (let u = b.landMinZ; u <= b.landMaxZ; u += 9) worstQuay = Math.max(worstQuay, seaHeight(s, b.landMinX - 2, u));
      for (let u = b.landMinX; u <= b.beachStartX - 20; u += 9) worstQuay = Math.max(worstQuay, seaHeight(s, u, b.landMinZ - 2), seaHeight(s, u, b.landMaxZ + 2));
    }
    // The land stays dry: on every lattice point of land within 12 m of water (quays, sea walls, the promenade, the
    // beaches, the Isle and the county), at three moments of the storm, the drawn sea stays under the ground.
    let worstLand = -Infinity;
    let landPoints = 0;
    const W = world();
    for (let j = 3; j < map.nz - 3; j++) {
      for (let i = 3; i < map.nx - 3; i++) {
        if (map.data[(j * map.nx + i) * 4 + 1]! >= 0) continue;
        let wet = false;
        for (let dj = -3; dj <= 3 && !wet; dj++) for (let di = -3; di <= 3 && !wet; di++) wet = map.data[((j + dj) * map.nx + i + di) * 4 + 1]! > 0.3;
        if (!wet) continue;
        const x = map.minX + (i + 0.5) * map.cell;
        const z = map.minZ + (j + 0.5) * map.cell;
        const ground = W.groundHeight(x, z);
        if (ground <= WATER_Y) continue;
        landPoints++;
        for (const t of [0.4, 3.3, 7.1]) worstLand = Math.max(worstLand, WATER_Y + seaHeight(drawnSea(t, 1, x, z), x, z) - ground);
      }
    }
    console.log(`[sea] storm: ${landPoints} points of land by the water, the drawn sea at most ${worstLand.toFixed(3)} m against the ground`);
    expect(landPoints).toBeGreaterThan(5000);
    expect(worstLand).toBeLessThanOrEqual(1e-3);
    console.log(`[sea] storm: highest crest ${(worstDeck).toFixed(2)} m against the decks' undersides, ${(worstQuay - (CURB_H - WATER_Y)).toFixed(2)} m against the quays' tops`);
    expect(worstDeck).toBeLessThan(-0.3);
    expect(worstQuay).toBeLessThan(0.25);
  });
});

describe('a boat on the drawn sea', () => {
  /** A speedboat in open water east of the beach, its view on the sea's uniforms (the shelter map's too). */
  function rig(): { v: Vehicle; view: BoatView; u: ReturnType<typeof seaUniforms> } {
    const sim = makeSim({ world: world() });
    const v = sim.spawnVehicle('speedboat', 700, -250, Math.PI / 2);
    v.pos.y = WATER_Y;
    const u = seaUniforms();
    u.uDisplace.value = 1;
    setSeaShelter(u, map);
    const view = new BoatView('speedboat');
    view.bindSea(u);
    view.bind(v);
    return { v, view, u };
  }

  it('at rest it heaves on the drawn surface under it, a metre or so on a calm day', () => {
    const { v, view, u } = rig();
    let lo = Infinity;
    let hi = -Infinity;
    for (let k = 0; k < 600; k++) {
      const t = k / 30;
      updateSea(u, t, CALM_SEA, v.pos.x, v.pos.z);
      view.sync(v, 1 / 30, t, 0);
      const y = view.group.position.y - WATER_Y;
      // The hull rides on its bow and stern's sea, never off it at rest.
      const sea = seaHeightAt(u, v.pos.x, v.pos.z);
      expect(Math.abs(y - sea), `t ${t.toFixed(2)}`).toBeLessThan(0.12);
      lo = Math.min(lo, y);
      hi = Math.max(hi, y);
    }
    expect(hi - lo).toBeGreaterThan(0.6);
    // It may lift off the water by a hair as its spring overshoots, but never slams at rest.
    expect(view.slam).toBeLessThan(SLAM_SPEED);
  });

  it('at speed into a storm\'s sea it leaves the crests and slams down beyond them, ploughing into the faces it cannot rise to', () => {
    const { v, view, u } = rig();
    v.heading = -Math.PI / 2;
    v.forwardSpeed = 25;
    v.vel.x = -25;
    let flown = 0;
    let slams = 0;
    let under = 0;
    for (let k = 0; k < 300; k++) {
      const t = k / 60;
      v.pos.x = 740 - 25 * t;
      updateSea(u, t, 1, v.pos.x, v.pos.z);
      view.sync(v, 1 / 60, t, 0);
      const bow = view.group.position.y - WATER_Y;
      const sea = seaHeightAt(u, v.pos.x, v.pos.z);
      flown = Math.max(flown, bow - sea);
      under = Math.min(under, bow - sea);
      if (view.slam > SLAM_SPEED) slams++;
      view.slam = 0;
    }
    console.log(`[boat] storm at 25 m/s: up to ${flown.toFixed(2)} m clear of the sea and ${(-under).toFixed(2)} m into it, ${slams} slams in 5 s`);
    expect(flown).toBeGreaterThan(0.15);
    // Clear of it by a hull's height or so at most, never thrown metres into the air.
    expect(flown).toBeLessThan(1.2);
    expect(slams).toBeGreaterThan(0);
    // Its bow ploughs into a face it meets too fast to rise up, but not far.
    expect(under).toBeGreaterThan(-0.7);
  });
});

describe('a rider shooting from a boat on the swell', () => {
  it('holds his drive-by gun on the hull as drawn, heaving with it, and its flash leaves from there', () => {
    const sim = makeSim({ world: world(), police: false });
    const p = sim.player;
    const v = sim.spawnVehicle('speedboat', 700, -250, Math.PI / 2);
    v.pos.y = WATER_Y;
    sim.seat(p, v, 0);
    p.inventory.give('pistol', 100);
    p.inventory.current = 'pistol';
    p.shotTimer = 0.5;
    const u = seaUniforms();
    u.uDisplace.value = 1;
    setSeaShelter(u, map);
    const view = new BoatView('speedboat');
    view.bindSea(u);
    view.bind(v);
    const cv = new CrowdView();
    const gun = (cv as unknown as { weapons: Map<string, { mesh: THREE.InstancedMesh }> }).weapons.get('pistol')!.mesh;
    const simPose = new THREE.Matrix4();
    const m = new THREE.Matrix4();
    let worst = 0;
    let heaved = 0;
    let first: THREE.Vector3 | undefined;
    for (let k = 0; k < 240; k++) {
      const t = k / 30;
      updateSea(u, t, 1, v.pos.x, v.pos.z);
      view.sync(v, 1 / 30, t, 0);
      cv.sync([p], v.pos.x, v.pos.z, 1 / 30);
      if (k < 5) continue;
      // The window's point on the hull: the sim's muzzle in the sim's pose of the boat, carried by the hull as drawn.
      const muzzle = windowMuzzle(v, 0, { x: 0, y: 0, z: 0 });
      simPose.makeRotationFromEuler(new THREE.Euler(-v.pitch, v.heading, v.roll, 'YXZ')).setPosition(v.pos.x, v.pos.y, v.pos.z);
      const onHull = new THREE.Vector3(muzzle.x, muzzle.y, muzzle.z).applyMatrix4(simPose.clone().invert()).applyMatrix4(riderMount(v)!.frame.matrixWorld);
      gun.getMatrixAt(0, m);
      const tip = new THREE.Vector3(WEAPON_POINTS.pistol.tip.x, WEAPON_POINTS.pistol.tip.y, WEAPON_POINTS.pistol.tip.z).applyMatrix4(m);
      // The barrel end sits off the window by the gun's recoil (the shot timer is held up), the same in the hull's frame
      // every frame however the hull heaves.
      const off = tip.clone().sub(onHull).applyMatrix4(new THREE.Matrix4().extractRotation(riderMount(v)!.frame.matrixWorld).invert());
      first ??= off.clone();
      worst = Math.max(worst, off.distanceTo(first));
      expect(off.length()).toBeLessThan(0.1);
      heaved = Math.max(heaved, Math.abs(tip.y - muzzle.y));
      // What the renderer draws the flash and tracers from (drawnShot): the same point.
      expect(onDrawn(v, { ...muzzle }).y, `t ${t.toFixed(2)}`).toBeCloseTo(onHull.y, 4);
    }
    console.log(`[boat] drive-by gun: held to ${(worst * 100).toFixed(1)} cm on the drawn hull's window, which heaved up to ${heaved.toFixed(2)} m off the sim's`);
    expect(worst).toBeLessThan(0.02);
    expect(heaved).toBeGreaterThan(0.3);
  });
});

describe('a swimmer in the swell', () => {
  /** The player swimming in open water east of the beach, and the sea's uniforms in a storm (the shelter map's too). */
  function rig() {
    const sim = makeSim({ world: world(), police: false });
    const p = sim.player;
    Object.assign(p.pos, { x: 700, y: WATER_Y - SWIM_FLOAT, z: -250 });
    p.state = 'swimming';
    const u = seaUniforms();
    u.uDisplace.value = 1;
    setSeaShelter(u, map);
    return { sim, p, u };
  }

  it('is drawn riding the surface, his gun held up with him', () => {
    const { p, u } = rig();
    p.inventory.give('pistol', 100);
    p.inventory.current = 'pistol';
    p.aiming = true;
    const cv = new CrowdView();
    cv.bindSea(u);
    const gun = (cv as unknown as { weapons: Map<string, { mesh: THREE.InstancedMesh }> }).weapons.get('pistol')!.mesh;
    const m = new THREE.Matrix4();
    let seen = 0;
    let first: number | undefined;
    let worst = 0;
    for (let k = 0; k < 8; k++) {
      updateSea(u, 1.7 + k * 0.9, 1, p.pos.x, p.pos.z);
      cv.sync([p], p.pos.x, p.pos.z, 1 / 60);
      const lift = seaHeightAt(u, p.pos.x, p.pos.z);
      seen = Math.max(seen, Math.abs(lift));
      expect(segmentJoints(cv, p).get('pelvis')!.y).toBeCloseTo(p.pos.y + SWIM_HIP + lift, 4);
      // The gun's barrel end rides up and down with him: where the sim holds it, lifted as he is (give or take its
      // recoil, the same every frame).
      gun.getMatrixAt(0, m);
      const tip = new THREE.Vector3(WEAPON_POINTS.pistol.tip.x, WEAPON_POINTS.pistol.tip.y, WEAPON_POINTS.pistol.tip.z).applyMatrix4(m);
      const off = tip.y - (weaponPose(p).tip.y + lift);
      first ??= off;
      worst = Math.max(worst, Math.abs(off - first));
    }
    expect(seen).toBeGreaterThan(0.3);
    expect(worst).toBeLessThan(0.01);
  });

  it('keeps the camera above the drawn sea, rising and falling with him', () => {
    const { sim, u } = rig();
    const cam = new CameraController(16 / 9);
    cam.bindSea(u);
    cam.mode = 'play';
    cam.reset(sim);
    let lo = Infinity;
    let hi = -Infinity;
    for (let k = 0; k < 600; k++) {
      updateSea(u, k / 60, 1, sim.player.pos.x, sim.player.pos.z);
      cam.update(1 / 60, sim, false);
      const c = cam.camera.position;
      if (k < 60) continue;
      expect(c.y - (WATER_Y + seaHeightAt(u, c.x, c.z)), `frame ${k}`).toBeGreaterThanOrEqual(0.35 - 1e-6);
      lo = Math.min(lo, c.y);
      hi = Math.max(hi, c.y);
    }
    expect(hi - lo).toBeGreaterThan(1);
  });
});
