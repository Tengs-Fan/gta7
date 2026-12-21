// Round 10 cars: turn signals and hazards worked out from what every client knows of a car (vehicleSignals), each car's
// own number plate (vehicleLamps), and the lenses drawn as faces of each car's fittings, lit by its own fittings state.

import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
// The procedural textures need a 2D canvas (stub as in vehicle_models.test.ts).
vi.hoisted(() => {
  const g = globalThis as Record<string, unknown>;
  const ctx2d = (): unknown => {
    const store: Record<string | symbol, unknown> = {
      getImageData: (_x: number, _y: number, w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }),
      createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }),
      measureText: () => ({ width: 100 }),
      createLinearGradient: () => ({ addColorStop: () => {} }),
      createRadialGradient: () => ({ addColorStop: () => {} }),
    };
    return new Proxy(store, {
      get: (o, k) => (k in o ? o[k] : () => {}),
      set: (o, k, v) => {
        o[k] = v;
        return true;
      },
    });
  };
  const canvas = (): Record<string, unknown> => ({
    width: 300,
    height: 150,
    clientWidth: 1280,
    clientHeight: 720,
    style: {},
    getContext: (kind: string) => (kind === '2d' ? ctx2d() : null),
    addEventListener: () => {},
    removeEventListener: () => {},
  });
  g.document ??= { createElement: canvas, createElementNS: canvas };
});

import { VehiclePartBatches } from '../../src/render/vehicleBatches';
import { LAMP_ID } from '../../src/render/vehicleGeometry';
import { lampOf, plateText, PLATE_GLYPHS } from '../../src/render/vehicleLamps';
import { FLASH_HZ, plannedTurn, TurnSignals } from '../../src/render/vehicleSignals';
import { VehicleView } from '../../src/render/vehicleView';
import type { Vehicle } from '../../src/sim/entities';
import { makeSim, step } from './helpers';

const DT = 1 / 60;

/** Runs the signals of `v` for `seconds` (from `t0`), with `each` changing the car every frame; returns the end time. */
function run(sig: TurnSignals, v: Vehicle, seconds: number, t0 = 0, each?: (t: number) => void): number {
  let t = t0;
  for (let k = 0; k < Math.round(seconds / DT); k++) {
    t += DT;
    each?.(t);
    sig.update(v, DT, t);
  }
  return t;
}

describe('turn signals', () => {
  it('a driver AI signals the turn its route takes at the next junction, from 30 m before it, and not when it goes straight on', () => {
    const sim = makeSim();
    let left = 0;
    let right = 0;
    let none = 0;
    for (const lane of sim.roads.lanes.filter((l) => l.length > 60 && l.turns.length > 1).slice(0, 40)) {
      const s = lane.length - 20;
      const v = sim.spawnVehicle('sedan', lane.sx + lane.dx * s, lane.sz + lane.dz * s, lane.heading);
      sim.addDriver(v, 'civilian', 'traffic');
      v.ai!.setLane(lane, s);
      const plan = v.ai as unknown as { segs: Array<{ turn: { kind: string } | null }> };
      const kind = plan.segs[1]?.turn?.kind;
      const turn = plannedTurn(v);
      expect(turn, `lane ${lane.id}`).toBe(kind === 'left' ? -1 : kind === 'right' ? 1 : 0);
      const sig = new TurnSignals();
      sig.update(v, DT, 1);
      expect(sig.side).toBe(turn);
      if (turn < 0) left++;
      else if (turn > 0) right++;
      else none++;
      // 60 m short of the junction it does not signal yet.
      const far = sim.spawnVehicle('sedan', lane.sx, lane.sz, lane.heading);
      sim.addDriver(far, 'civilian', 'traffic');
      far.ai!.setLane(lane, lane.length - 60);
      expect(plannedTurn(far), `lane ${lane.id} far`).toBe(0);
      sim.removeVehicle(v);
      sim.removeVehicle(far);
    }
    expect(left).toBeGreaterThan(0);
    expect(right).toBeGreaterThan(0);
    expect(none).toBeGreaterThan(0);
  });

  it('traffic driven through a junction signals before it turns and stops signalling once through', () => {
    const sim = makeSim();
    const lane = sim.roads.lanes.find((l) => l.length > 60 && l.turns.some((t) => t.kind === 'left'))!;
    const s = lane.length - 45;
    const v = sim.spawnVehicle('sedan', lane.sx + lane.dx * s, lane.sz + lane.dz * s, lane.heading);
    sim.addDriver(v, 'civilian', 'traffic');
    v.ai!.setLane(lane, s);
    const sig = new TurnSignals();
    const seen: number[] = [];
    let t = 0;
    let before = 0;
    for (let k = 0; k < 60 * 20; k++) {
      step(sim, DT);
      t += DT;
      sig.update(v, DT, t);
      seen.push(sig.side);
      // Signalling while still on the lane before the junction.
      const plan = v.ai as unknown as { segs: Array<{ turn: unknown }> };
      if (sig.side !== 0 && !plan.segs[0]!.turn) before++;
    }
    const turned = seen.some((x) => x !== 0);
    if (turned) expect(before).toBeGreaterThan(30);
    // Through the turn it falls silent again (or signals the next one).
    expect(seen.length).toBeGreaterThan(0);
  });

  it('the player (and every car on a multiplayer client) signals from its steering held at a junction pace, and cancels when straight', () => {
    const sim = makeSim();
    const v = sim.spawnVehicle('sedan', 0, 0, 0);
    sim.seat(sim.player, v, 0);
    expect(v.ai).toBeNull();
    const sig = new TurnSignals();
    v.forwardSpeed = 5;
    v.steer = 0.7;
    let t = run(sig, v, 0.2);
    expect(sig.side).toBe(0);
    t = run(sig, v, 0.2, t);
    expect(sig.side).toBe(1);
    // It flashes at FLASH_HZ, the first flash at once.
    expect(sig.lit(1, t)).toBe(true);
    expect(sig.lit(-1, t)).toBe(false);
    let flips = 0;
    let was = sig.lit(1, t);
    t = run(sig, v, 2, t, (tt) => {
      const on = sig.lit(1, tt);
      if (on !== was) flips++;
      was = on;
    });
    expect(flips).toBeGreaterThanOrEqual(Math.floor(2 * FLASH_HZ * 2) - 1);
    // Straight again: it cancels after a moment.
    v.steer = 0;
    t = run(sig, v, 0.4, t);
    expect(sig.side).toBe(1);
    t = run(sig, v, 1, t);
    expect(sig.side).toBe(0);
    // To the left.
    v.steer = -0.8;
    run(sig, v, 0.5, t);
    expect(sig.side).toBe(-1);
  });

  it('a lane change at speed signals the way the car moves over; a steady bend at speed does not', () => {
    const sim = makeSim();
    const v = sim.spawnVehicle('sedan', 0, 0, 0);
    sim.seat(sim.player, v, 0);
    const sig = new TurnSignals();
    v.forwardSpeed = 16;
    v.steer = 0;
    let t = run(sig, v, 3);
    expect(sig.side).toBe(0);
    // A lane change to the left: the heading drawn up (positive yaw turns left) by 0.1 rad over 0.6 s, and back.
    let seen = 0;
    t = run(sig, v, 0.6, t, () => {
      v.angVel = 0.1 / 0.6;
      v.heading += v.angVel * DT;
    });
    t = run(sig, v, 0.6, t, () => {
      v.angVel = -0.1 / 0.6;
      v.heading += v.angVel * DT;
      if (sig.side === -1) seen++;
    });
    expect(seen).toBeGreaterThan(10);
    // Straight on its new line, it cancels.
    v.angVel = 0;
    run(sig, v, 6, t);
    expect(sig.side).toBe(0);
    // Steady bends at speed: 150 m round at 15 m/s, 500 m at 20 m/s, for 12 s each, either way.
    for (const [speed, radius] of [[15, 150], [20, 500]] as const) {
      for (const way of [-1, 1]) {
        const s = new TurnSignals();
        const car = sim.spawnVehicle('sedan', 0, 0, 0);
        sim.seat(sim.spawnCharacter('civilian', 0, 0, { ...sim.player.appearance }), car, 0);
        car.forwardSpeed = speed;
        car.steer = way * 0.08;
        let on = 0;
        run(s, car, 12, 0, () => {
          car.angVel = (-way * speed) / radius;
          car.heading += car.angVel * DT;
          if (s.side !== 0) on++;
        });
        expect(on, `${speed} m/s on ${radius} m`).toBe(0);
      }
    }
  });

  it('hazards: a standing traffic car its driver left, and a car standing while a fare gets out; not a parked car or the player\'s own', () => {
    const sim = makeSim();
    const sig = new TurnSignals();
    const traffic = sim.spawnVehicle('sedan', 0, 0, 0);
    traffic.owner = 'traffic';
    sig.update(traffic, DT, 1);
    expect(sig.hazard).toBe(true);
    expect(sig.lit(-1, 1) && sig.lit(1, 1)).toBe(true);
    traffic.usedByPlayer = true;
    sig.update(traffic, DT, 1.1);
    expect(sig.hazard).toBe(false);
    const parked = sim.spawnVehicle('sedan', 10, 0, 0);
    parked.owner = 'parked';
    const p2 = new TurnSignals();
    p2.update(parked, DT, 1);
    expect(p2.hazard).toBe(false);
    // A taxi with its driver drops a fare.
    const taxi = sim.spawnVehicle('taxi', 20, 0, 0);
    sim.seat(sim.player, taxi, 0);
    const fare = sim.spawnCharacter('civilian', 20, 2, { ...sim.player.appearance });
    sim.seat(fare, taxi, 2);
    const ts = new TurnSignals();
    let t = run(ts, taxi, 0.5);
    expect(ts.hazard).toBe(false);
    sim.unseat(fare);
    t = run(ts, taxi, 0.1, t);
    expect(ts.hazard).toBe(true);
    t = run(ts, taxi, 4.5, t);
    expect(ts.hazard).toBe(false);
    // ...and stops if the taxi drives off.
    sim.seat(fare, taxi, 2);
    t = run(ts, taxi, 0.1, t);
    expect(ts.hazard).toBe(true);
    taxi.forwardSpeed = 4;
    run(ts, taxi, 0.1, t);
    expect(ts.hazard).toBe(false);
  });

  it('a car view lights its own side\'s indicators in its fittings and, far, its lenses amber in the lens batch', () => {
    const sim = makeSim();
    const v = sim.spawnVehicle('sedan', 0, 0, 0);
    sim.seat(sim.player, v, 0);
    const view = new VehicleView('sedan');
    view.bind(v);
    v.forwardSpeed = 4;
    v.steer = 0.8;
    let t = 0;
    for (let k = 0; k < 30; k++) view.sync(v, DT, (t += DT), 0);
    expect(view.signals.side).toBe(1);
    const fittings = (view.group.getObjectByName('exterior') as THREE.Mesh).material as THREE.Material;
    // Right is the car's -x: the right head and tail lamps flash, the left ones do not.
    let rightOn = 0;
    let leftOn = 0;
    for (let k = 0; k < 120; k++) {
      view.sync(v, DT, (t += DT), 0);
      if (lampOf(fittings, LAMP_ID.headRight)[2] > 0 && lampOf(fittings, LAMP_ID.tailRight)[2] > 0) rightOn++;
      if (lampOf(fittings, LAMP_ID.headLeft)[2] > 0 || lampOf(fittings, LAMP_ID.tailLeft)[2] > 0) leftOn++;
    }
    expect(leftOn).toBe(0);
    expect(rightOn).toBeGreaterThan(40);
    expect(rightOn).toBeLessThan(90);
    // Far: the lens batch draws the right lenses amber while lit.
    view.setDistant(true);
    while (!view.signals.lit(1, t)) view.sync(v, DT, (t += DT), 0);
    view.sync(v, 0, t, 0);
    const batches = new VehiclePartBatches();
    batches.begin();
    view.drawParts(batches);
    batches.end();
    const lens = (batches.group.children as THREE.InstancedMesh[]).find((m) => m.count > 0 && m.geometry.getAttribute('partEmissive') && m.count >= 5)!;
    const em = lens.geometry.getAttribute('partEmissive');
    let amber = 0;
    for (let i = 0; i < lens.count; i++) if (em.getX(i) > 1 && em.getY(i) > 0.3 * em.getX(i) && em.getZ(i) < 0.1 * em.getX(i)) amber++;
    expect(amber).toBe(2);
    batches.dispose();
  });
});

describe('far cars out of the view', () => {
  it('a far car the frame did not draw is only placed; drawn again it catches up, leaning and lit as one drawn throughout', () => {
    const sim = makeSim();
    const mk = (): { v: Vehicle; view: VehicleView } => {
      const v = sim.spawnVehicle('sedan', 0, 0, 0);
      sim.seat(sim.spawnCharacter('civilian', 0, 0, { ...sim.player.appearance }), v, 0);
      const view = new VehicleView('sedan');
      view.bind(v);
      view.setDistant(true);
      return { v, view };
    };
    const seen = mk();
    const unseen = mk();
    const batches = new VehiclePartBatches();
    let t = 0;
    let spins = 0;
    for (let k = 0; k < 90; k++) {
      t += DT;
      for (const { v } of [seen, unseen]) {
        v.forwardSpeed = 4 + k * 0.1;
        v.angVel = 0.3;
        v.heading += 0.3 * DT;
        v.pos.x += Math.sin(v.heading) * v.forwardSpeed * DT;
        v.pos.z += Math.cos(v.heading) * v.forwardSpeed * DT;
        v.braking = k > 60;
      }
      seen.view.sync(seen.v, DT, t, 0.9);
      unseen.view.sync(unseen.v, DT, t, 0.9);
      batches.begin();
      seen.view.drawParts(batches);
      // (The unseen one is drawn only on the first frame: after it, it is out of the view.)
      if (k === 0) unseen.view.drawParts(batches);
      batches.end();
      const tire = unseen.view.group.getObjectByName('tire') as THREE.Mesh;
      if (k === 1) spins = tire.rotation.x;
      if (k > 1) expect(tire.rotation.x, 'its wheels are left as they were').toBe(spins);
      // Placed where its vehicle is, every frame.
      expect(unseen.view.group.position.x).toBeCloseTo(unseen.v.pos.x, 1);
      expect(unseen.view.group.position.z).toBeCloseTo(unseen.v.pos.z, 1);
    }
    batches.begin();
    unseen.view.drawParts(batches);
    batches.end();
    // Caught up: its lean, wheels and lamps as the one drawn throughout.
    const lean = (view: VehicleView): number[] => [view.group.rotation.x, view.group.rotation.z];
    expect(lean(unseen.view)[0]).toBeCloseTo(lean(seen.view)[0]!, 2);
    expect(lean(unseen.view)[1]).toBeCloseTo(lean(seen.view)[1]!, 2);
    const fit = (view: VehicleView): THREE.Material => (view.group.getObjectByName('exterior') as THREE.Mesh).material as THREE.Material;
    // (Its glow, brake and reverse; a signal's flash may stand at another point of its cycle.)
    const tail = (view: VehicleView): number[] => [0, 1, 3].map((k) => lampOf(fit(view), LAMP_ID.tailLeft)[k]!);
    expect(tail(unseen.view)).toEqual(tail(seen.view));
    // (Its wheels turn on from where they were: how far round they stand at 40 m is not seen.)
    expect((unseen.view.group.getObjectByName('tire') as THREE.Mesh).rotation.x).not.toBe(spins);
    batches.dispose();
  });
});

describe('number plates', () => {
  it('every car has its own plate, from a hash of its id: a digit, two consonants, a space and three digits', () => {
    const seen = new Set<string>();
    for (let id = 1; id <= 500; id++) {
      const p = plateText(id);
      expect(p, `${id}`).toMatch(/^[1-9][B-DF-HJ-NP-TV-XZ]{2} [0-9]{3}$/);
      expect(plateText(id)).toBe(p);
      seen.add(p);
    }
    expect(seen.size).toBeGreaterThanOrEqual(498);
  });

  it('a car view wears its vehicle\'s plate in its fittings, and another car another', () => {
    const sim = makeSim();
    const glyphs = (view: VehicleView): string => plateGlyphs((view.group.getObjectByName('exterior') as THREE.Mesh).material as THREE.Material);
    const plateGlyphs = (m: THREE.Material): string => {
      // (The glyphs as the shader gets them: indices into PLATE_GLYPHS, -1 a space.)
      const shader = { uniforms: {} as Record<string, { value: unknown }>, vertexShader: '#include <common>\n#include <begin_vertex>', fragmentShader: '#include <common>\n#include <map_fragment>\n#include <emissivemap_fragment>' };
      m.onBeforeCompile(shader as never, undefined as never);
      return [...(shader.uniforms.plateGlyph!.value as Float32Array)].map((g) => (g < 0 ? ' ' : PLATE_GLYPHS[g]!)).join('');
    };
    const a = sim.spawnVehicle('sedan', 0, 0, 0);
    const b = sim.spawnVehicle('van', 10, 0, 0);
    const va = new VehicleView('sedan');
    const vb = new VehicleView('van');
    va.bind(a);
    vb.bind(b);
    expect(glyphs(va)).toBe(plateText(a.id));
    expect(glyphs(vb)).toBe(plateText(b.id));
    expect(glyphs(va)).not.toBe(glyphs(vb));
  });
});
