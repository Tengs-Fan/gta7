import { describe, expect, it } from 'vitest';
import { ambienceTargets, bentShoreInfo, listenerShore, type AmbienceFrame } from '../../src/audio/ambience';
import { AudioEngine } from '../../src/audio/audio';
import { Sim } from '../../src/sim/sim';
import { WATER_Y } from '../../src/world/constants';
import { LAKE_CENTRE } from '../../src/world/country';
import { cavernAxis, cavernCeiling } from '../../src/world/country/cavern';
import { CROWN_PEAK, OPAL_LAKE, TALON_PEAK } from '../../src/world/country/crown';
import { OPAL_LOOKOUT } from '../../src/world/country/crownRoute';
import { LODGE } from '../../src/world/country/kestrel';
import { OPAL_FALLS } from '../../src/world/country/opalFalls';
import { lakePlan } from '../../src/world/lakePlan';
import { StaticWorld } from '../../src/world/staticWorld';

describe('western surf and lake calls', () => {
  const world = new StaticWorld(undefined, lakePlan());
  const sim = new Sim({ world, ambient: false, police: false });
  sim.clock.hours = 6.5;
  // Run the real listener and district selection, stopping where Web Audio takes the frame.
  const ear = new AudioEngine();
  let frame: AmbienceFrame;
  Object.assign(ear, { ambience: { update: (_dt: number, _t: number, f: AmbienceFrame) => { frame = { ...f }; } } });
  function listen(x: number, z: number, y = Math.max(WATER_Y, world.baseGround(x, z, Infinity)) + 2, yaw = 0) {
    ear.setListener(x, y, z, yaw);
    ear['updateAmbience'](1 / 60, sim, false, 0);
    return { ...frame, ...ambienceTargets(frame) };
  }

  it('silences both peaks and the former valley beach, with only distant surf at the lodge', () => {
    for (const { x, z } of [CROWN_PEAK, TALON_PEAK, OPAL_LOOKOUT, { x: -2320, z: 127 }, { x: -2210, z: 108 }]) {
      const f = listen(x, z);
      expect(f.district).toBe('country');
      expect(f.surf).toBe(0);
    }
    expect(listen(LODGE.x, LODGE.z).surf).toBeLessThan(0.05);
  });

  it('looks out to the portals from the ridge and hears the channel underneath at the same coordinates', () => {
    const z = -190, x = cavernAxis(z);
    const crest = listen(x, z);
    expect(crest.height).toBeGreaterThan(cavernCeiling(x, z));
    expect(crest.district).toBe('country');
    expect(crest.shoreDist).toBeGreaterThan(crest.height + 20);
    expect(crest.surf).toBeLessThan(0.4);
    const boat = listen(x, z, 3);
    expect(boat.district).toBe('sea');
    expect(boat.surf).toBe(1);
    expect(boat.seaPan).toBe(0);
    expect(boat.gulls).toBeGreaterThan(crest.gulls);
    expect(listen(x, z).shoreDist).toBe(crest.shoreDist);
    // The dry shelf beside the boat and the crest above it are both land.
    // Switching levels must not reuse the crest's much more distant shoreline.
    const shelf = x + 38;
    const top = listen(shelf, z);
    const low = listen(shelf, z, world.baseGround(shelf, z, WATER_Y) + 2);
    expect(low.district).toBe('country');
    expect(low.shoreDist).toBeLessThan(10);
    expect(top.shoreDist).toBeGreaterThan(80);
    expect(listen(shelf, z).shoreDist).toBe(top.shoreDist);
  });

  it('points to actual water across cliffs, quay walls and the county beach', () => {
    // Project the 3D range and stereo bearing back onto the surface.
    for (const [x, z] of [[-3477.5, -981], [-2600, -552], [-3536, -376.5], [-3126.5, -318],
      [-3641, 116], [-3390, 406], [-722, 0]] as const) {
      const y = world.baseGround(x, z, Infinity) + 2;
      const s = listenerShore(world, x, y, z, { dist: 0, dirX: 0, dirZ: 0 });
      expect(s.dist).toBeGreaterThan(y - WATER_Y);
      expect(s.dist).toBeLessThan(180);
      const dx = s.dist * s.dirX, dz = s.dist * s.dirZ;
      const d = Math.hypot(dx, dz);
      expect(Math.hypot(d, y - WATER_Y)).toBeCloseTo(s.dist);
      const at = (gap: number) => world.baseGround(x + dx * (1 + gap / d), z + dz * (1 + gap / d), Infinity);
      expect(at(-3)).toBeGreaterThan(WATER_Y);
      expect(at(3)).toBeLessThan(WATER_Y);
    }
    const rail = listenerShore(world, -3653, 2, -24.75, { dist: 0, dirX: 0, dirZ: 0 });
    expect(rail.dirZ * rail.dist).toBeCloseTo(-1.25, 1);
    expect(listen(-3321.5, -25.5, 2, Math.PI / 2).seaPan).toBe(0);
  });

  it('switches a single dawn chorus between lakes and leaves the fire at the campground', () => {
    for (const { x, z } of [OPAL_LAKE, LAKE_CENTRE]) {
      const f = listen(x, z);
      expect(f.lakeDist).toBe(0);
      expect(f.surf + f.gulls).toBe(0);
      expect(f.ducks).toBeGreaterThan(0.8);
      expect(f.loons).toBeGreaterThan(0.8);
    }
    const west = listen(OPAL_LOOKOUT.x, OPAL_LOOKOUT.z);
    expect(west.lakeDist).toBeGreaterThan(west.height);
    expect(west.lakeDist).toBeLessThan(100);
    expect(west.fireDist).toBeGreaterThan(340);
    expect(west.lakePan).toBeLessThan(-0.8);
    // On the eastern bank, Opal is to the west, Lake Collines to the east.
    expect(listen(-2320, 50).lakePan).toBeGreaterThan(0.9);
    expect(listen(-2320, 50, 8, Math.PI).lakePan).toBeLessThan(-0.9);
    expect(listen(-2120, LAKE_CENTRE.z).lakePan).toBeLessThan(-0.9);
    expect(listen(CROWN_PEAK.x, CROWN_PEAK.z).loons).toBe(0);
  });

  it('preserves Saint-Azur’s beach and canal acoustics', () => {
    for (const x of [-310, 0, 180, world.layout.shape!.sandTop(100) + 20]) {
      const blank = { dist: 0, dirX: 0, dirZ: 0 };
      expect(listenerShore(world, x, 10, 100, { ...blank })).toEqual(bentShoreInfo(world.layout, x, 100, blank));
    }
  });

  // Keep AudioEngine's location and lifecycle checks. Stand in for Web Audio
  // only where it receives the targets and the sources' start/stop times.
  function fallsRig() {
    const scene = new Sim({ world, ambient: false, police: false });
    const { x, impactZ } = OPAL_FALLS;
    Object.assign(scene.player.pos, { x, y: WATER_Y, z: impactZ });
    const engine = new AudioEngine();
    const param = () => ({ value: 0, setTargetAtTime(v: number) { this.value = v; } });
    const node = () => ({ connect(other: AudioNode) { return other; } });
    const gains: ReturnType<typeof param>[] = [], pans: typeof gains = [], bands: typeof gains = [];
    const ctx = {
      currentTime: 0, sampleRate: 48000,
      createBufferSource: () => ({
        ...node(), playbackRate: param(), onended: null as (() => void) | null,
        start() {}, disconnect() {}, stop(t: number) {
          expect(t - ctx.currentTime).toBeGreaterThan(0.05);
          expect(t - ctx.currentTime).toBeLessThan(0.25);
          this.onended?.();
        },
      }),
      createBiquadFilter() { const frequency = param(); bands.push(frequency); return { ...node(), frequency, Q: param() }; },
      createGain() { const gain = param(); gains.push(gain); return { ...node(), gain }; },
      createStereoPanner() { const pan = param(); pans.push(pan); return { ...node(), pan }; },
    };
    const mixer = { ambBus: {}, setPaused() {}, setVolumes() {} };
    Object.assign(engine, { ctx, mixer, noise: {}, ambience: { update() {} } });
    function at(dx = 0, y = WATER_Y + 2, z: number = impactZ, yaw = 0, inGame = true) {
      engine.setListener(x + dx, y, z, yaw);
      engine['updateAmbience'](1 / 60, scene, inGame, ctx.currentTime);
      ctx.currentTime += 1 / 60;
      return { level: gains.map(g => g.value), pan: pans.map(p => p.value), hz: bands.map(f => f.value) };
    }
    return { at, engine, scene };
  }

  it('localizes the low roar at the pool, with a wide, bright rush at the lip and a softer tail across the lake', () => {
    const { at, engine } = fallsRig();
    const pool = at();
    expect(pool.pan[0]).toBe(0);
    expect(pool.level[0]).toBeGreaterThan(0.1);
    expect(pool.pan[2]! - pool.pan[1]!).toBeGreaterThan(1);
    const lip = at(0, OPAL_FALLS.y + 2, OPAL_FALLS.z);
    expect(lip.level[0]).toBeLessThan(0.4 * pool.level[0]!);
    expect(lip.level[1]).toBeGreaterThan(0.7 * pool.level[1]!);
    const side = at(16), turned = at(16, WATER_Y + 2, OPAL_FALLS.impactZ, Math.PI);
    expect(side.pan.every(p => p > 0)).toBe(true);
    expect(turned.pan.every(p => p < 0)).toBe(true);
    const far = at(0, WATER_Y + 2, OPAL_FALLS.impactZ + 120);
    expect(far.hz[1]).toBeLessThan(0.6 * pool.hz[1]!);
    expect(far.level[0]).toBeLessThan(0.06 * pool.level[0]!);
    expect(far.pan[2]! - far.pan[1]!).toBeLessThan(0.1);
    for (let i = 0; i < 180; ++i) at();
    expect(engine.nodes.started.opalFalls).toBe(3);
  });

  it('starts no falls out of earshot and releases every loop on leaving, submerging, going indoors, pause or mute', () => {
    const { at, engine, scene } = fallsRig();
    at(151);
    at(0, WATER_Y + 151);
    at(0, WATER_Y - 0.1);
    expect(engine.nodes.started.opalFalls).toBeUndefined();
    for (const leave of [
      () => at(151), () => at(0, WATER_Y - 0.1), () => at(0, 2, OPAL_FALLS.impactZ, 0, false),
      () => engine.setPaused(true), () => engine.setVolumes(1, 1, 0),
      () => { const shop = world.places.rooms[0]!; Object.assign(scene.player.pos, shop.inside, { y: shop.floor }); at(); },
    ]) {
      engine.setPaused(false);
      engine.setVolumes(1, 1, 1);
      at();
      expect(engine.nodes.total).toBe(3);
      leave();
      expect(engine.nodes.total).toBe(0);
    }
  });
});
