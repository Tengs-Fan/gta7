import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { islandSurfaces } from '../../src/render/country/pilotRock';
import { cabRefusal } from '../../src/sim/activities/cab';
import { mooredBoats } from '../../src/sim/boats';
import { blockedWalk } from '../../src/sim/shortWalk';
import { Sim } from '../../src/sim/sim';
import { mapPlaces } from '../../src/ui/cityMap';
import { Exploration } from '../../src/ui/exploration';
import { regionName } from '../../src/ui/hud';
import { collectBlips, gpsRoute } from '../../src/ui/mapRender';
import { WATER_Y } from '../../src/world/constants';
import { CEDAR_LANDING } from '../../src/world/country/harbour';
import {
  PILOT_BLUFF, PILOT_BOX, PILOT_DECK, PILOT_DINGHY, PILOT_FORK, PILOT_HEAD, PILOT_LANDING,
  PILOT_ROCK, PILOT_STEP, PILOT_TRAILS, PILOT_WALK, pilotCover, pilotGround,
} from '../../src/world/country/pilotRock';
import { PILOT_COTTAGE, PILOT_LIGHT } from '../../src/world/country/pilotStation';
import { lineLength, pointsOn } from '../../src/world/outline';
import { input, step, teleport, world } from './helpers';

const w = world();

describe('Pilot Rock', () => {
  it('joins each fork and the dock to both doors and the bluff without a drop or a collision', () => {
    for (const path of [PILOT_WALK, ...PILOT_TRAILS]) {
      const at = pointsOn(path);
      for (let i = 0; i < lineLength(path); i += 0.7) {
        const p = at(i);
        expect(w.zoneName(p.x, p.z)).toBe(PILOT_ROCK);
        expect(w.slideAt(p.x, p.z)).toBeNull();
        expect(w.isFree(p.x, p.z, 0.48), JSON.stringify(p)).toBe(true);
      }
    }
    const { x, z, y } = PILOT_LIGHT;
    expect(w.isFree(x, z, 0.5)).toBe(false);
    expect(w.groundHeight(x - 5, z)).toBeCloseTo(y);
    expect(w.isFree(PILOT_COTTAGE.x, PILOT_COTTAGE.z, 0.5)).toBe(false);
    expect(w.groundHeight(PILOT_HEAD.maxX - 1, PILOT_LANDING.z)).toBeCloseTo(PILOT_DECK);
    expect(w.waterDepth(PILOT_HEAD.maxX + 2, PILOT_LANDING.z, WATER_Y)).toBeGreaterThan(4);
  });

  it('stops camera and aim rays at the collision survey and stays within the navigable water', () => {
    const { x, z, y } = PILOT_BLUFF;
    expect(w.riseRay(x, 50, z, 0, -50, 0, 0, 1)).toBeCloseTo((50 - y) / 50);
    expect(w.riseRay(x + 250, 3, z, -420, 0, 0, 0, 1)).toBeGreaterThan(0);
    expect(w.riseRay(x + 250, 65, z, -420, 0, 0, 0, 1)).toBe(-1);
    expect(PILOT_BOX.minX).toBeGreaterThan(w.bounds.worldMinX);
    expect((w.bounds.landMinX - 160 - w.bounds.worldMinX) % w.grid.cell).toBe(0);
  });

  it('draws every three-material join at exactly the height the player walks on', () => {
    const parts = Object.values(islandSurfaces());
    const mat = new THREE.MeshBasicMaterial(), patches = parts.map(geo => new THREE.Mesh(geo, mat));
    const ray = new THREE.Raycaster(new THREE.Vector3(), new THREE.Vector3(0, -1, 0));
    const sample = (x: number, z: number) => {
      const { trail, sand, rock } = pilotCover(x, z);
      return { x, z, kind: trail < 0 ? 1 : sand < 0 ? 2 : rock < 0 ? 3 : 4,
        d: Math.max(0.001, Math.min(Math.abs(trail), Math.abs(sand), Math.abs(rock), Math.abs(pilotGround(x, z) + 5))) };
    };
    const { minX, minZ, maxX, maxZ } = PILOT_BOX, d = PILOT_STEP;
    let checked = 0;
    for (let z = minZ; z < maxZ; z += d) for (let x = minX; x < maxX; x += d) {
      const a = sample(x + d, z), b = sample(x, z + d);
      if (a.kind === b.kind) continue;
      for (const p of [sample(x, z), sample(x + d, z + d)]) {
        if (p.kind === a.kind || p.kind === b.kind || pilotGround(p.x, p.z) < WATER_Y) continue;
        // Probe the centroid of the triangle between the three material boundaries.
        const mid = (key: 'x' | 'z') => {
          const cut = (u: typeof a, v: typeof a) => (u[key] * v.d + v[key] * u.d) / (u.d + v.d);
          return (cut(a, b) + cut(b, p) + cut(p, a)) / 3;
        };
        const u = mid('x'), v = mid('z');
        ray.ray.origin.set(u, 50, v);
        const hits = ray.intersectObjects(patches, false);
        expect(hits, u + ', ' + v).toHaveLength(1);
        expect(hits[0]!.point.y).toBeCloseTo(w.groundHeight(u, v), 2);
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(0);
    for (const part of parts) part.dispose();
    mat.dispose();
  });

  it('routes from Pacific Way via the speedboat, then follows the trail to either destination', () => {
    const sim = new Sim({ world: w, ambient: false, police: false });
    const door = { x: PILOT_LIGHT.x - 5, z: PILOT_LIGHT.z };
    teleport(sim, -3508, 116);
    const through = gpsRoute(sim, door.x, door.z);
    expect(through).toContainEqual(CEDAR_LANDING);
    expect(through).toContainEqual(PILOT_LANDING);
    expect(through).toContainEqual(PILOT_FORK);
    teleport(sim, PILOT_LANDING.x, PILOT_LANDING.z);
    for (const goal of [door, PILOT_BLUFF]) {
      const path = gpsRoute(sim, goal.x, goal.z);
      expect(path).toContainEqual(PILOT_FORK);
      for (let i = 1; i < path.length; i++) expect(blockedWalk(w, path[i - 1]!, path[i]!)).toBeNull();
    }
    teleport(sim, door.x, door.z);
    expect(gpsRoute(sim, -3508, 116)).toContainEqual(PILOT_DINGHY);
    expect(cabRefusal(sim)).toContain('dinghy');
  });

  it('lets a visitor board and leave the return dinghy on the timber without a stale anchor', () => {
    const sim = new Sim({ world: w, ambient: true, police: false, seed: 18 });
    const anchor = () => collectBlips(sim, 0, 0, { map: true }).find(b => b.kind === 'berths' && Math.hypot(b.x - PILOT_DINGHY.x, b.z - PILOT_DINGHY.z) < 1);
    teleport(sim, PILOT_DINGHY.x, PILOT_DINGHY.z);
    step(sim, 1);
    const boat = mooredBoats(sim).find(v => v?.kind === 'dinghy' && v.pos.x < -3900);
    expect(boat?.owner).toBe('moored');
    expect(anchor()).toBeDefined();
    const swap = () => { step(sim, 1 / 60, input({ enterExit: true })); step(sim, 1.2); };
    swap();
    expect(sim.player.vehicle).toBe(boat);
    expect(anchor()).toBeUndefined();
    swap();
    expect(sim.player.vehicle).toBeNull();
    expect(sim.player.pos.y).toBeCloseTo(PILOT_DECK);
    expect(w.zoneName(sim.player.pos.x, sim.player.pos.z)).toBe(PILOT_ROCK);
  });

  it('reveals the island by visiting it, separately from the harbour', () => {
    const chart = new Exploration(w);
    const name = mapPlaces(w).find(n => n.text === PILOT_ROCK)!;
    expect(regionName(PILOT_ROCK)).toBe('WEST COAST');
    chart.visit(CEDAR_LANDING);
    expect(chart.known(name)).toBe(false);
    chart.visit(PILOT_FORK);
    expect(chart.known(name)).toBe(true);
  });
});
