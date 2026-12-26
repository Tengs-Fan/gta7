import { describe, expect, it } from 'vitest';
import { ambienceTargets, type AmbienceInput } from '../../src/audio/ambience';
import { bootPrint, kestrelBed, KestrelSound } from '../../src/audio/kestrel';
import { NodeTally } from '../../src/audio/tally';
import { playerAppearance } from '../../src/sim/appearance';
import { Character } from '../../src/sim/entities';
import { underfoot } from '../../src/world/country/kestrelBoots';
import { LODGE, SUMMIT } from '../../src/world/country/kestrel';
import { mountainSnow } from '../../src/world/country/mountainSnow';
import { FIREPLACE, PLATFORMS } from '../../src/world/country/kestrelVenues';

const base: AmbienceInput = {
  district: 'country', hours: 12, shoreDist: 5, height: LODGE.y, traffic: 0, inVehicle: false,
};

describe('Mount Kestrel sound', () => {
  it('uses the all-day hearth only inside the lodge, and eases back into the wind through the doorway', () => {
    const { x, y, z } = LODGE;
    const room = (dx: number, dz: number, dy = 0) => kestrelBed(x + dx, y + dy, z + dz, 1, false);
    const hearth = kestrelBed(FIREPLACE.x, y, FIREPLACE.z, 1, false);
    const bar = room(-1.56, 0), door = room(0, 7.5), yard = room(0, 10);
    expect(hearth.fire).toBe(1);
    expect(bar.fire).toBeGreaterThan(0.4);
    expect(bar.fire).toBeLessThan(hearth.fire);
    expect(door.fire).toBeLessThan(bar.fire);
    expect(door.outside).toBeGreaterThan(bar.outside);
    expect(door.outside).toBeLessThan(yard.outside);
    for (const outside of [yard, room(0, -8.5), room(5.5, -6), room(0, -5, 8)]) {
      expect(outside.fire).toBe(0);
      expect(outside.outside).toBe(1);
    }
    const shared = ambienceTargets(base);
    expect(shared.fire).toBe(0);
    const wind = shared.wind;
    for (const hours of [0, 12]) {
      const inside = ambienceTargets({ ...base, hours, kestrel: hearth }, shared);
      expect(inside.fire).toBe(1);
      expect(inside.wind).toBeLessThan(wind * 0.18);
      expect(inside.surf).toBeLessThan(0.1);
      expect(inside.moos + inside.dogs).toBe(0);
      expect(inside.birds + inside.crickets).toBe(0);
    }
    expect(ambienceTargets(base, shared)).toEqual(ambienceTargets(base));
  });

  it('tracks the visual snow line, the station canopies and the quieter telescope', () => {
    const { x, y, z } = SUMMIT;
    const open = kestrelBed(x, y, z, 1, false), scope = kestrelBed(x, y, z, 1, true);
    expect(scope.outside).toBeLessThan(open.outside * 0.4);
    expect(scope.weather).toBeLessThan(open.weather * 0.2);
    expect(kestrelBed(x, y, z, 0, false).weather).toBe(0);
    const dry = kestrelBed(x, y, z, 0, false);
    expect(ambienceTargets({ ...base, kestrel: dry }).birds).toBeGreaterThan(0);
    expect(ambienceTargets({ ...base, kestrel: open }).birds).toBe(0);
    expect(ambienceTargets({ ...base, kestrel: kestrelBed(x, y, z, 0, true) }).birds).toBe(0);
    for (const h of [98, 109, 116, 120, 132]) {
      expect(kestrelBed(x, h, z, 1, false).snow).toBe(mountainSnow(x, h, z));
    }
    for (const { board, y } of PLATFORMS) {
      expect(kestrelBed(board.x, y, board.z, 1, false).weather).toBeLessThan(0.32);
      expect(underfoot(board.x, y, board.z)).toBe('pavement');
    }
  });

  it('makes sparse, bounded impacts with a longer muffled tail in snow', () => {
    for (let i = 0; i < 3; ++i) {
      const profile = (surface: Parameters<typeof bootPrint>[1]) => {
        const a = new Float32Array(5520);
        bootPrint(a, surface, 10427 + i);
        const energy = a.reduce((s, v) => s + v * v, 0);
        const tail = a.slice(3300).reduce((s, v) => s + v * v, 0);
        expect(Math.max(...a.map(Math.abs))).toBeLessThan(0.8);
        expect(energy / a.length).toBeGreaterThan(0.0005);
        expect(Math.abs(a[a.length - 1]!)).toBeLessThan(1e-5);
        return tail / energy;
      };
      const crunch = profile('snow');
      for (const surface of ['grit', 'pavement', 'boards'] as const) expect(profile(surface)).toBeLessThan(crunch);
    }
  });

  it('keeps one weather source through the climb and suspends boots in the telescope and vehicles', () => {
    const param = () => ({ value: 0, setTargetAtTime(v: number) { this.value = v; } });
    const node = () => ({
      gain: param(), frequency: param(), Q: param(), pan: param(), playbackRate: param(),
      loop: false, onended: null as (() => void) | null,
      connect(other: AudioNode) { return other; }, disconnect() {},
      start() { if (!this.loop) this.onended?.(); },
      stop() { this.onended?.(); },
    });
    const ctx = {
      currentTime: 0, createBufferSource: node, createBiquadFilter: node, createGain: node, createStereoPanner: node,
      createBuffer: (_channels: number, length: number) => ({ getChannelData: () => new Float32Array(length) }),
    };
    const tally = new NodeTally();
    const sound = new KestrelSound(ctx as unknown as BaseAudioContext, {} as AudioNode, {} as AudioNode, tally);
    const c = new Character(0, 'player', -3508, 11.77, -660, playerAppearance(0, 'Lee'));
    c.speed = 3;
    const step = (phase: number, rain: number, scope = false) => {
      ctx.currentTime += 0.2;
      sound.update(ctx.currentTime, 0.2, c, { stridePhaseOf: () => phase }, rain, scope, false);
    };
    step(0.3, 0);
    expect(tally.total).toBe(0);
    step(0.6, 1);
    expect(tally.started.mountainStep).toBe(1);
    c.state = 'inVehicle';
    for (let i = 0; i < 80; ++i) {
      c.pos.y += 1.9;
      step(i % 2 ? 0.2 : 0.7, 1);
    }
    c.state = 'normal';
    step(0.7, 1, true);
    step(0.2, 1, true);
    step(0.7, 1);
    expect(tally.started).toEqual({ mountainStep: 1, mountainWeather: 1 });
    expect(sound.bed.snow).toBe(1);
    step(0.2, 0);
    expect(tally.started.mountainStep).toBe(2);
    expect(tally.total).toBe(0);
    step(0.3, 0.4);
    expect(tally.total).toBe(1);
    sound.close();
    expect(tally.total).toBe(0);
  });
});
