// Wave-1 audio (track G): the talk station's programme, police radio barks, siren Doppler, wanted-adaptive music,
// gunfire echo by district, and the audio staying out of the simulation. The WebAudio parts run against a small fake
// context (AudioParams keep their last target); levels and spectra are measured in the browser (r2_audio / w1_audio specs).

import { readdirSync, readFileSync, statSync } from 'node:fs';
import { FakeStream } from '../support/fakeStream';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AudioEngine } from '../../src/audio/audio';
import { generatorCycle } from '../../src/audio/passGenerator';
import { Barks } from '../../src/audio/barks';
import { DOPPLER_RANGE, dopplerFactor } from '../../src/audio/doppler';
import { decayTime, echoImpulse, gunEcho } from '../../src/audio/echo';
import { measureSpace } from '../../src/audio/surroundings';
import { mixTargets, type MixInput } from '../../src/audio/mixer';
import { BOWL_FORMAT, INTENSITY_FALL, Radio, SAPR_FORMAT, STATIC_FORMAT, STATIONS, wantedIntensity } from '../../src/audio/radio';
import { BARK_MIN_GAP, BARK_WAIT, barkLength, PoliceScanner, RADIO_BAND } from '../../src/audio/scanner';
import { dispatchClips, SpeechBank } from '../../src/audio/speech';
import { NodeTally } from '../../src/audio/tally';
import { AZURA_FORMAT, DESK_LEAD, DESK_PAUSE, DESK_TAIL, deskLength, GAP_LEN, IDENT_AT, JINGLE_TAIL, talkProgramme, TalkProgramme, TalkShow, type TalkFormat } from '../../src/audio/talk';
import { isWoman } from '../../src/sim/appearance';
import { SPEECH } from '../../src/sim/speech';
import type { Character, Vehicle } from '../../src/sim/entities';
import type { Sim } from '../../src/sim/sim';
import { isGun, WEAPONS, type WeaponId } from '../../src/sim/specs';
import { input, makeSim, placeInCar, roadPoint, teleport, legacyLane } from './helpers';

// ---------------------------------------------------------------------------
// A minimal fake Web Audio context.

class FParam {
  value: number;
  maxValue?: number;
  constructor(v = 0) {
    this.value = v;
  }
  setValueAtTime(v: number): this {
    this.value = v;
    return this;
  }
  linearRampToValueAtTime(v: number): this {
    this.value = v;
    return this;
  }
  exponentialRampToValueAtTime(v: number): this {
    if (v === 0) throw new RangeError('exponential ramp to 0');
    this.value = v;
    return this;
  }
  setTargetAtTime(v: number): this {
    this.value = v;
    return this;
  }
  cancelScheduledValues(): this {
    return this;
  }
}

class FNode {
  readonly outputs: unknown[] = [];
  onended: (() => void) | null = null;
  started = false;
  startAt = Infinity;
  stopAt = Infinity;
  constructor(
    readonly ctx: FContext,
    readonly kind: string,
    props: Record<string, unknown> = {},
  ) {
    Object.assign(this, props);
    ctx.nodes.push(this);
  }
  connect<T>(d: T): T {
    this.outputs.push(d);
    return d;
  }
  disconnect(): void {
    this.outputs.length = 0;
  }
  /** A buffer source that does not loop ends with its buffer, as a real one does. */
  start(t = 0, offset = 0): void {
    this.started = true;
    this.startAt = t;
    const { buffer, loop } = this as unknown as { buffer?: { duration: number } | null; loop?: boolean };
    if (buffer && !loop) this.stopAt = Math.min(this.stopAt, t + buffer.duration - offset);
  }
  stop(t = 0): void {
    this.stopAt = Math.min(this.stopAt, t);
  }
}

class FContext {
  static last: FContext | null = null;
  currentTime = 1;
  state = 'running';
  readonly sampleRate = 8000;
  readonly nodes: FNode[] = [];
  readonly destination: FNode;
  constructor() {
    FContext.last = this;
    this.destination = new FNode(this, 'destination');
  }
  createMediaElementSource() { return new FNode(this, 'record'); }
  createGain() {
    return new FNode(this, 'gain', { gain: new FParam(1) });
  }
  createDynamicsCompressor() {
    return new FNode(this, 'compressor', { threshold: new FParam(), knee: new FParam(), ratio: new FParam(), attack: new FParam(), release: new FParam() });
  }
  createBiquadFilter() {
    return new FNode(this, 'biquad', { type: 'lowpass', frequency: new FParam(350), Q: new FParam(1), gain: new FParam(0) });
  }
  createOscillator() {
    return new FNode(this, 'oscillator', { type: 'sine', frequency: new FParam(440), detune: new FParam(0), setPeriodicWave() {} });
  }
  createBufferSource() {
    return new FNode(this, 'source', { buffer: null, loop: false, playbackRate: new FParam(1) });
  }
  createStereoPanner() {
    return new FNode(this, 'panner', { pan: new FParam(0) });
  }
  createDelay() {
    return new FNode(this, 'delay', { delayTime: new FParam(0) });
  }
  createWaveShaper() {
    return new FNode(this, 'waveshaper', { curve: null, oversample: 'none' });
  }
  createConvolver() {
    return new FNode(this, 'convolver', { buffer: null, normalize: true });
  }
  createAnalyser() {
    return new FNode(this, 'analyser', { fftSize: 2048, getFloatTimeDomainData: (b: Float32Array) => b.fill(0) });
  }
  createPeriodicWave(real: Float32Array, imag: Float32Array): unknown {
    return { real, imag };
  }
  createBuffer(channels: number, length: number): unknown {
    const data = Array.from({ length: channels }, () => new Float32Array(length));
    return { length, numberOfChannels: channels, getChannelData: (c: number) => data[c]! };
  }
  resume(): Promise<void> {
    return Promise.resolve();
  }
  /** Every clip decodes to one second of silence. */
  decodeAudioData(): Promise<unknown> {
    return Promise.resolve({ duration: 1, length: this.sampleRate, numberOfChannels: 1, getChannelData: () => new Float32Array(this.sampleRate) });
  }
  /** Fires `onended` for every source whose stop time has passed (the real context does this itself). */
  endSources(): void {
    for (const n of this.nodes) {
      if (n.started && n.stopAt <= this.currentTime && n.onended) {
        const f = n.onended;
        n.onended = null;
        f();
      }
    }
  }
}

type Internals = { sfx: unknown; musicBus: unknown; vehicleBus: unknown };

/** An unlocked engine on a sim, the listener a few metres behind the player; `frames` runs sim and audio together. */
function rig(sim: Sim = makeSim({ police: false })) {
  vi.stubGlobal('window', { AudioContext: FContext });
  vi.stubGlobal('Audio', FakeStream);
  vi.stubGlobal('fetch', () => Promise.resolve({ arrayBuffer: () => Promise.resolve(new ArrayBuffer(8)) }));
  const audio = new AudioEngine();
  audio.unlock();
  const ctx = FContext.last!;
  audio.attach(sim);
  const listen = () => {
    const p = sim.playerPos();
    audio.setListener(p.x, p.y + 2, p.z - 5, 0);
  };
  const frames = (n: number, inp = input()) => {
    for (let i = 0; i < n; i++) {
      ctx.currentTime += 1 / 60;
      sim.update(1 / 60, inp);
      listen();
      audio.update(1 / 60, sim, true);
      ctx.endSources();
    }
  };
  listen();
  return { sim, audio, ctx, inner: audio as unknown as Internals, frames };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

// ---------------------------------------------------------------------------

it('plays a short pneumatic stroke and separate impacts only at an audible bus entrance', () => {
  const { sim, audio, ctx } = rig();
  const p = sim.player.pos;
  const bus = sim.spawnVehicle('bus', p.x + 1, p.z, 0);
  for (const cue of ['open', 'tread', 'kerb', 'close', 'latch'] as const) {
    const n = ctx.nodes.length;
    audio.busEntrance(bus, cue);
    const sources = ctx.nodes.slice(n).filter(node => node.started);
    expect(sources.length).toBeGreaterThan(1);
    expect(sources.every(node => node.stopAt < ctx.currentTime + 0.6)).toBe(true);
  }
  const before = ctx.nodes.length;
  audio.setPaused(true);
  audio.busEntrance(bus, 'latch');
  audio.setPaused(false);
  audio.setListener(p.x + 100, 0, p.z, 0);
  audio.busEntrance(bus, 'open');
  expect(ctx.nodes.length).toBe(before);
});

describe('passing vehicles', () => {
  function trafficRig() {
    const { sim, audio, ctx } = rig();
    const { x, y, z } = sim.player.pos;
    const motors = (audio as unknown as { trafficEngines: { motors: {
      source: Vehicle | null; level: GainNode; pan: StereoPannerNode; cycle: OscillatorNode; road: GainNode;
    }[] } }).trafficEngines.motors;
    const hear = (yaw = 0, play = true) => {
      ctx.currentTime += 1 / 60;
      audio.setListener(x, y + 1, z, yaw);
      audio.update(1 / 60, sim, play);
    };
    return { sim, audio, ctx, x, z, motors, hear };
  }

  it('hears the idling Citybus behind the front door, then follows its revs and motion past the camera', () => {
    const { sim, x, z, motors, hear } = trafficRig();
    const bus = sim.spawnVehicle('bus', x + 4, z, 0);
    hear();
    expect(motors).toHaveLength(0);
    sim.addDriver(bus, 'civilian', 'traffic');
    hear();
    const motor = motors[0]!;
    const idle = motor.level.gain.value;
    expect(idle).toBeGreaterThan(0.015);
    expect(motor.cycle.frequency.value).toBeCloseTo(550 / 120);
    expect(motor.pan.pan.value).toBeLessThan(-0.4);
    // Turning toward +X puts the engine at the rear of the bus on camera left.
    hear(Math.PI / 2);
    expect(motor.pan.pan.value).toBeLessThan(-0.4);
    hear(Math.PI);
    expect(motor.pan.pan.value).toBeGreaterThan(0.4);
    bus.controls.throttle = 1;
    bus.forwardSpeed = bus.speed = bus.vel.z = 16;
    bus.rpm = 0.8;
    bus.gear = 3;
    bus.pos.z = z - 12;
    hear();
    const approach = motor.cycle.frequency.value;
    expect(approach).toBeGreaterThan(10);
    bus.pos.z = z + 21;
    hear();
    expect(motor.cycle.frequency.value).toBeLessThan(approach * 0.93);
    bus.pos.z += 50;
    hear();
    expect(motor.level.gain.value).toBe(0);
    expect(motor.road.gain.value).toBe(0);
  });

  it('a stopped EV leaves room for other traffic and only sounds once rolling', () => {
    const { sim, x, z, motors, hear } = trafficRig();
    const ev = sim.spawnVehicle('sedan', x + 4, z, 0);
    ev.isElectric = true;
    sim.addDriver(ev, 'civilian', 'traffic');
    hear();
    expect(motors).toHaveLength(0);
    ev.speed = ev.forwardSpeed = 9;
    hear();
    expect(motors[0]!.cycle.frequency.value).toBeGreaterThan(200);
    expect(motors[0]!.level.gain.value).toBeGreaterThan(0);
    ev.speed = ev.forwardSpeed = 0;
    hear();
    expect(motors[0]!.level.gain.value).toBe(0);
  });

  it('fades out a distant bus behind two nearer cars without cutting either engine', () => {
    const { sim, x, z, motors, hear } = trafficRig();
    const bus = sim.spawnVehicle('bus', x + 50, z, 0);
    const near = sim.spawnVehicle('sedan', x + 4, z, 0);
    const arriving = sim.spawnVehicle('sedan', x + 9, z, 0);
    near.isElectric = arriving.isElectric = false; // Both idle audibly.
    sim.addDriver(bus, 'civilian', 'traffic');
    sim.addDriver(near, 'civilian', 'traffic');
    hear();
    expect(motors.some(m => m.source === bus)).toBe(true);
    sim.addDriver(arriving, 'civilian', 'traffic');
    hear();
    expect(motors.some(m => m.source === bus)).toBe(false);
    for (const v of [near, arriving]) expect(motors.some(m => m.source === v && m.level.gain.value > 0)).toBe(true);
  });

  it('keeps two voices and a fading tail as traffic changes order, silences them in menus and excludes the player', () => {
    const { sim, audio, x, z, motors, hear } = trafficRig();
    placeInCar(sim, sim.spawnVehicle('sports', x, z, 0));
    hear();
    expect(motors).toHaveLength(0);
    const cars = [3, 4, 8, 9].map((d, i) => {
      const v = sim.spawnVehicle(i % 2 ? 'muscle' : 'sedan', x + d, z, 0);
      v.isElectric = false;
      sim.addDriver(v, 'civilian', 'traffic');
      return v;
    });
    hear();
    cars[1]!.pos.x = x + 2;
    hear();
    expect(motors[0]!.source === cars[0] && motors[1]!.source === cars[1]).toBe(true);
    for (let frame = 0; frame < 600; frame++) {
      for (const [i, car] of cars.entries()) car.pos.x = x + 30 * Math.sin(i * 0.8 + frame / 32);
      hear();
    }
    expect(audio.nodes.started.traffic).toBe(9);
    expect(motors).toHaveLength(3);
    for (let i = 0; i < 20; i++) hear();
    expect(motors.filter(m => m.level.gain.value > 0)).toHaveLength(2);
    audio.setPaused(true);
    expect(motors.every(m => !m.source && !m.level.gain.value)).toBe(true);
    audio.setPaused(false);
    for (let i = 0; i < 20; i++) hear();
    audio.setVolumes(1, 1, 0);
    expect(motors.every(m => !m.source && !m.level.gain.value)).toBe(true);
    audio.setVolumes(1, 1, 1);
    for (let i = 0; i < 20; i++) hear();
    hear(0, false);
    expect(motors.every(m => !m.source && !m.level.gain.value)).toBe(true);
  });
});

describe('talk station', () => {
  it('is on the station list, reached by cycling stations, and RADIO OFF stays last', () => {
    expect(STATIONS.some((s) => s.talk)).toBe(true);
    const r = new Radio();
    expect(r.stationName).toBe('RADIO OFF');
    expect(r.next()).toBe(STATIONS[0]!.name);
    const names: string[] = [];
    for (let i = 0; i <= STATIONS.length; i++) names.push(r.next());
    expect(names).toContain('AZUR TALK 104.5');
    expect(names.at(-2)).toBe('RADIO OFF');
    expect(names.at(-1)).toBe(STATIONS[0]!.name);
    expect(r.prev()).toBe('RADIO OFF');
    expect(r.prev()).toBe(STATIONS.at(-1)!.name);
  });

  for (const st of STATIONS.filter((s) => s.talk)) {
    const format = st.talk!;
    const pools = () => SPEECH.talk[format.show];
    /** The pieces a slot draws from. */
    const slotPieces = (slot: number) => format.slots[slot]!.flatMap((k) => pools()[k]);
    /** Every clip a break can play: the ads, a campaign as each of its parts. */
    const adClips = () => pools().ad.flatMap((id) => SPEECH.adSeries[id] ?? [id]);

    it(`${st.name}: its programme over 10 minutes has its show in slot order, jingles and ad breaks, separated by short gaps, and is seeded`, () => {
      for (const seed of [1, 7, 42, 1234, 99991]) {
        const segs = talkProgramme(seed, 600, format);
        const kinds = new Set(segs.map((s) => s.kind));
        expect(kinds.has('host'), `seed ${seed}`).toBe(true);
        expect(kinds.has('jingle'), `seed ${seed}`).toBe(true);
        expect(kinds.has('ad'), `seed ${seed}`).toBe(true);
        for (let i = 1; i < segs.length; i++) {
          // Contiguous, and dead air only between two programme items.
          expect(segs[i]!.start).toBeCloseTo(segs[i - 1]!.start + segs[i - 1]!.dur, 9);
          expect(segs[i]!.kind === 'gap' && segs[i - 1]!.kind === 'gap').toBe(false);
          if (segs[i]!.kind !== 'gap') expect(segs[i - 1]!.kind).toBe('gap');
        }
        for (const s of segs) {
          if (s.kind === 'gap') expect(s.dur).toBeLessThan(1);
          // Every item plays a recorded piece of its pool; a jingle is the bells, then an ident over the chord.
          if (s.kind === 'gap') expect(s.clip).toBe('');
          if (s.kind === 'jingle') {
            expect(pools().ident).toContain(s.clip);
            expect(s.dur).toBeCloseTo(IDENT_AT + SPEECH.clips[s.clip]! + JINGLE_TAIL, 9);
          }
          if (s.kind === 'ad') expect(adClips()).toContain(s.clip);
        }
        // Block n's piece comes from slot n.
        segs.filter((s) => s.kind === 'host').forEach((s, n) => expect(slotPieces(n % format.slots.length), `seed ${seed} block ${n}`).toContain(s.clip));
        expect(talkProgramme(seed, 600, format)).toEqual(segs);
        if (seed === 42) {
          const tally: Record<string, { n: number; s: number }> = {};
          for (const s of segs) {
            tally[s.kind] ??= { n: 0, s: 0 };
            tally[s.kind]!.n++;
            tally[s.kind]!.s += s.dur;
          }
          console.log(`[talk] ${st.name} seed 42, 10 min: ${segs.map((s) => `${s.kind}@${s.start.toFixed(1)}+${s.dur.toFixed(1)}`).join(' ')}`);
          console.log(`[talk] ${st.name} per kind: ${JSON.stringify(tally)}`);
        }
      }
      expect(talkProgramme(1, 600, format)).not.toEqual(talkProgramme(2, 600, format));
    });

    it(`${st.name}: plays every piece of a slot and every ad before any comes round again, never the same twice running`, () => {
      const segs = talkProgramme(3, 3 * 3600, format);
      const shows = segs.filter((s) => s.kind === 'host');
      for (const kinds of new Set(format.slots.map((k) => k.join()))) {
        // The slots of these kinds share their pieces.
        const slots = format.slots.flatMap((k, i) => (k.join() === kinds ? [i] : []));
        const pieces = slotPieces(slots[0]!);
        const played = shows.filter((_, n) => slots.includes(n % format.slots.length)).map((s) => s.clip);
        expect(new Set(played.slice(0, pieces.length)).size, kinds).toBe(pieces.length);
        for (let i = 1; i < played.length; i++) expect(played[i]).not.toBe(played[i - 1]);
      }
      for (let i = 1; i < shows.length; i++) expect(shows[i]!.clip).not.toBe(shows[i - 1]!.clip);
      // A campaign is one ad among the others, whichever part of it airs.
      const campaign = new Map(Object.entries(SPEECH.adSeries).flatMap(([first, parts]) => parts.map((p) => [p, first] as const)));
      const ads = segs.filter((s) => s.kind === 'ad').map((s) => campaign.get(s.clip) ?? s.clip);
      expect(new Set(ads.slice(0, pools().ad.length)).size).toBe(pools().ad.length);
    });
  }

  it('airs Harbor Lights on SAPR in order, one chapter a round of its slots, from a seeded chapter on and round again after the fifth', () => {
    const chapters = SPEECH.talk.sapr.serial;
    expect(chapters).toEqual([1, 2, 3, 4, 5].map((n) => `talk-sapr-serial-${n}`));
    const slot = SAPR_FORMAT.slots.findIndex((k) => k.join() === 'serial');
    const firsts = new Set<string>();
    for (let seed = 1; seed <= 40; seed++) {
      const shows = talkProgramme(seed, 2 * 3600, SAPR_FORMAT).filter((s) => s.kind === 'host');
      const aired = shows.filter((_, n) => n % SAPR_FORMAT.slots.length === slot);
      expect(shows.filter((s) => s.piece === 'serial')).toEqual(aired);
      expect(aired.length, `seed ${seed}`).toBeGreaterThan(chapters.length);
      const first = chapters.indexOf(aired[0]!.clip);
      aired.forEach((s, i) => expect(s.clip, `seed ${seed} airing ${i}`).toBe(chapters[(first + i) % chapters.length]));
      firsts.add(aired[0]!.clip);
    }
    // Tuning in on another day starts the story somewhere else.
    expect(firsts).toEqual(new Set(chapters));
  });

  it("plays a show piece over its kind's bed: Harbor Lights over rain alone, the reviews over a triangle pad, STATIC over a wavering pad and a low wind", () => {
    vi.stubGlobal('fetch', () => Promise.resolve({ arrayBuffer: () => Promise.resolve(new ArrayBuffer(8)) }));
    const ctx = new FContext();
    const show = new TalkShow(ctx as unknown as BaseAudioContext, ctx.createGain() as unknown as AudioNode, ctx.createBuffer(1, 16000) as AudioBuffer);
    /** The nodes the bed of the first show segment of `piece` makes (its voice comes after its clip loads). */
    const bed = (format: TalkFormat, piece: string) => {
      const seg = new TalkProgramme(3, format).until(3600).find((s) => s.kind === 'host' && s.piece === piece)!;
      const from = ctx.nodes.length;
      show.update(seg, ctx.currentTime, format);
      return ctx.nodes.slice(from);
    };
    const biquads = (ns: FNode[]) => ns.filter((n) => n.kind === 'biquad').map((n) => { const f = n as unknown as { type: string; frequency: FParam; Q: FParam }; return `${f.type} ${f.frequency.value}`; });
    const oscs = (ns: FNode[]) => ns.filter((n) => n.kind === 'oscillator') as unknown as Array<FNode & { type: string; frequency: FParam; detune: FParam }>;
    const rain = bed(SAPR_FORMAT, 'serial');
    expect(oscs(rain)).toEqual([]);
    expect(biquads(rain)).toEqual(['highpass 300', 'lowpass 1400']);
    const noise = rain.filter((n) => n.kind === 'source') as unknown as Array<FNode & { loop: boolean }>;
    expect(noise.map((n) => n.started && n.loop)).toEqual([true]);
    const review = bed(SAPR_FORMAT, 'host');
    expect(oscs(review).map((o) => o.type)).toEqual(['triangle', 'triangle', 'triangle']);
    expect(biquads(review)).toEqual(['lowpass 900']);
    const theory = bed(STATIC_FORMAT, 'host');
    const voices = oscs(theory).filter((o) => o.frequency.value > 100);
    const vibrato = oscs(theory).find((o) => o.frequency.value === 5.5);
    expect(voices.map((o) => o.type)).toEqual(['sine', 'sine', 'sine']);
    // One 5.5 Hz LFO bends all three voices by 25 cents either way.
    const depth = vibrato!.outputs[0] as FNode & { gain: FParam };
    expect(depth.gain.value).toBe(25);
    expect(depth.outputs).toEqual(voices.map((o) => o.detune));
    expect(biquads(theory)).toEqual([`lowpass ${STATIC_FORMAT.bed.cutoff}`, 'bandpass 450']);
    expect(oscs(theory).every((o) => o.started)).toBe(true);
  });

  it('finds the segment on air at any time, extending the schedule as needed', () => {
    const p = new TalkProgramme(5);
    for (const t of [0, 3, 59.9, 600, 3600, 0.5]) {
      const s = p.at(t);
      expect(s.start).toBeLessThanOrEqual(t);
      expect(s.start + s.dur).toBeGreaterThan(t);
    }
  });

  it('splices a desk and a gap in after a gap, moving the rest of the schedule back without changing it', () => {
    const p = new TalkProgramme(9);
    const plain = new TalkProgramme(9);
    p.at(600);
    const i = p.segments.findIndex((s, k) => k > 6 && s.kind === 'gap');
    const clips = SPEECH.talk.azura.news.slice(0, 2);
    const desk = p.splice(i, clips);
    expect(desk).toMatchObject({ kind: 'desk', clip: '', clips, start: p.segments[i]!.start + p.segments[i]!.dur });
    expect(desk.dur).toBeCloseTo(DESK_LEAD + SPEECH.clips[clips[0]!]! + DESK_PAUSE + SPEECH.clips[clips[1]!]! + DESK_TAIL, 9);
    expect(deskLength(clips)).toBe(desk.dur);
    expect(p.segments[i + 1]).toBe(desk);
    expect(p.segments[i + 2]).toMatchObject({ kind: 'gap', clip: '', dur: GAP_LEN[0] });
    for (const t of [desk.start, desk.start + 1, desk.start + desk.dur - 0.01]) expect(p.at(t)).toBe(desk);
    // The schedule grows on past the splice as it would have without it, moved back by the desk and its gap.
    const segs = p.until(1800);
    const shift = desk.dur + GAP_LEN[0];
    plain.at(1800);
    for (let k = 0; k < plain.segments.length && k + 2 < segs.length; k++) {
      const a = plain.segments[k]!;
      const b = segs[k > i ? k + 2 : k]!;
      expect({ ...b, start: 0 }).toEqual({ ...a, start: 0 });
      expect(b.start).toBeCloseTo(a.start + (k > i ? shift : 0), 9);
    }
    for (let k = 1; k < segs.length; k++) {
      expect(segs[k]!.start).toBeCloseTo(segs[k - 1]!.start + segs[k - 1]!.dur, 9);
      expect(segs[k]!.kind === 'gap' && segs[k - 1]!.kind === 'gap').toBe(false);
      if (segs[k]!.kind !== 'gap') expect(segs[k - 1]!.kind).toBe('gap');
    }
  });

  it('holds no more decoded speech than the segment on air and the next one', async () => {
    vi.stubGlobal('fetch', () => Promise.resolve({ arrayBuffer: () => Promise.resolve(new ArrayBuffer(8)) }));
    const ctx = new FContext();
    const noise = ctx.createBuffer(1, 16000) as AudioBuffer;
    const show = new TalkShow(ctx as unknown as BaseAudioContext, ctx.createGain() as unknown as AudioNode, noise);
    const held = () => (show as unknown as { bank: { buffers: Map<string, unknown> } }).bank.buffers.size;
    const p = new TalkProgramme(11);
    const items = p.until(900).filter((s) => s.kind !== 'gap');
    const most: number[] = [];
    for (let n = 0; n < 10; n++) {
      ctx.currentTime = items[n]!.start;
      show.update(items[n]!, items[n]!.start, AZURA_FORMAT);
      show.preload(items[n + 1]!);
      await new Promise((r) => setTimeout(r, 0));
      most.push(held());
    }
    console.log(`[talk] decoded clips held after each of 10 segments: ${most.join(' ')}`);
    expect(Math.max(...most)).toBeLessThanOrEqual(3);
    expect(most.at(-1)).toBeGreaterThan(0);
  });

  it('reads a desk: a three-bell sting, then its clips one after another from DESK_LEAD, over the bed', async () => {
    vi.stubGlobal('fetch', () => Promise.resolve({ arrayBuffer: () => Promise.resolve(new ArrayBuffer(8)) }));
    const ctx = new FContext();
    const voices: number[] = [];
    const source = ctx.createBufferSource.bind(ctx);
    ctx.createBufferSource = () => {
      const n = source();
      const start = n.start.bind(n);
      n.start = (t = 0, offset = 0) => {
        voices.push(t);
        start(t, offset);
      };
      return n;
    };
    const show = new TalkShow(ctx as unknown as BaseAudioContext, ctx.createGain() as unknown as AudioNode, ctx.createBuffer(1, 16000) as AudioBuffer);
    const p = new TalkProgramme(4);
    p.at(300);
    const clips = SPEECH.talk.azura.news.slice(0, 3);
    const desk = p.splice(p.segments.findIndex((s) => s.kind === 'gap'), clips);
    const t0 = ctx.currentTime;
    show.update(desk, t0, AZURA_FORMAT);
    await new Promise((r) => setTimeout(r, 0));
    const len = (i: number) => SPEECH.clips[clips[i]!]!;
    const at = [t0 + DESK_LEAD, t0 + DESK_LEAD + len(0) + DESK_PAUSE, t0 + DESK_LEAD + len(0) + len(1) + 2 * DESK_PAUSE];
    expect(voices.length).toBe(3);
    voices.forEach((t, i) => expect(t).toBeCloseTo(at[i]!, 9));
    // Three bells of two partials each, and the pad's three voices.
    expect(ctx.nodes.filter((n) => n.kind === 'oscillator' && n.started).length).toBe(3 * 2 + 3);
    expect(show.segment).toBe(desk);
  });

  it("airs an ad campaign one part a break, in order, on every station that carries it: Morty Fenwick's four", () => {
    expect(SPEECH.adSeries['talk-ad-lawyer']).toHaveLength(4);
    for (const st of STATIONS.filter((s) => s.talk)) {
      const campaigns = Object.entries(SPEECH.adSeries).filter(([first]) => SPEECH.talk[st.talk!.show].ad.includes(first));
      expect(campaigns.length, st.name).toBeGreaterThan(0);
      for (const [, parts] of campaigns) {
        const aired = talkProgramme(5, 3 * 3600, st.talk).filter((s) => s.kind === 'ad' && parts.includes(s.clip)).map((s) => s.clip);
        expect(aired.length, st.name).toBeGreaterThan(parts.length);
        aired.forEach((clip, n) => expect(clip, `${st.name} airing ${n}`).toBe(parts[n % parts.length]));
      }
    }
  });

  it('renders only the tuned talk station: off the air the programmes run on their clock and start nothing; THE BOWL comes through the AM band, SAPR not', () => {
    const sim = makeSim({ police: false });
    const rp = roadPoint(sim);
    const v = sim.spawnVehicle('sedan', rp.x, rp.z, rp.heading);
    placeInCar(sim, v);
    const { audio, frames } = rig(sim);
    const radio = audio.radio as unknown as { hiss: FNode | null; talkOut: FNode };
    audio.radio.listenAt(v.id);
    audio.radio.tune('RADIO OFF');
    frames(30);
    expect(audio.radio.stationName).toBe('RADIO OFF');
    // With no talk station tuned the tools act on AZUR TALK's programme, which plays on unheard.
    expect(audio.radio.cueTalk('host')).not.toBeNull();
    frames(60);
    expect(audio.radio.talkInfo().segment?.kind).toBe('host');
    expect(audio.radio.talkInfo().rendering).toBeNull();
    expect(audio.nodes.started.talk ?? 0).toBe(0);
    while (audio.radio.stationName !== 'THE BOWL 1090 AM') audio.radio.next();
    audio.radio.cueTalk('host');
    frames(30);
    const prog = audio.radio.talkProgramme!;
    expect(prog.format).toBe(BOWL_FORMAT);
    expect(prog.segments).toContain(audio.radio.talkInfo().rendering);
    expect(audio.nodes.started.talk).toBeGreaterThan(0);
    // The show's output runs through two 150 Hz high-passes and two 4.5 kHz low-passes, and a hiss loops under it.
    const band: string[] = [];
    for (let n = radio.talkOut.outputs[0] as FNode; n.kind === 'biquad'; n = n.outputs[0] as FNode) {
      const f = n as unknown as { type: string; frequency: FParam };
      band.push(`${f.type} ${f.frequency.value}`);
    }
    expect(band).toEqual(['highpass 150', 'highpass 150', 'lowpass 4500', 'lowpass 4500']);
    const hiss = radio.hiss!;
    expect(hiss.started && (hiss as unknown as { loop: boolean }).loop).toBe(true);
    // One stop down the dial, on SAPR's FM, the show is straight into the radio's output and the hiss has stopped.
    audio.radio.prev();
    frames(10);
    expect(audio.radio.stationName).toBe('SAPR 107.3');
    expect(audio.radio.talkProgramme!.format).toBe(SAPR_FORMAT);
    expect((radio.talkOut.outputs[0] as FNode).kind).toBe('gain');
    expect(hiss.stopAt).toBeLessThanOrEqual(FContext.last!.currentTime);
    expect(radio.hiss).toBeNull();
  });

  it('plays through the music bus with the same mix as the music stations; pause, RADIO OFF and leaving the car stop it', () => {
    const sim = makeSim({ police: false });
    const rp = roadPoint(sim);
    const v = sim.spawnVehicle('sedan', rp.x, rp.z, rp.heading);
    placeInCar(sim, v);
    const { audio, frames } = rig(sim);
    const mixer = audio.mixer!;
    frames(1);
    audio.radio.tune('NEON DRIVE 88.7');
    frames(30);
    const music = { veh: mixer.vehMix.gain.value, hp: mixer.vehHighpass.frequency.value, music: mixer.musicMix.gain.value };
    while (audio.radio.stationName !== 'AZUR TALK 104.5') audio.radio.next();
    // Tuning in lands at a random point of the show, and the 0.5-0.8 s gaps between segments are silent on purpose.
    audio.radio.cueTalk('host');
    frames(30);
    expect(audio.radio.playing).toBe(true);
    expect(audio.radio.talkInfo().rendering).not.toBeNull();
    // The same in-car radio treatment as any music station.
    expect({ veh: mixer.vehMix.gain.value, hp: mixer.vehHighpass.frequency.value, music: mixer.musicMix.gain.value }).toEqual(music);
    const base: MixInput = { inVehicle: true, radio: 1, subtitleActive: false, explosionDist: Infinity, paused: false, bigScreen: false };
    expect(mixer.vehMix.gain.value).toBeCloseTo(mixTargets(base).vehicle, 9);
    // Its voices start under the radio's output gain, which feeds the music bus.
    expect(audio.nodes.started.talk).toBeGreaterThan(0);
    audio.setPaused(true);
    frames(2);
    expect(audio.radio.talkInfo().rendering).toBeNull();
    audio.setPaused(false);
    frames(10);
    expect(audio.radio.talkInfo().rendering).not.toBeNull();
    // RADIO OFF is the stop after the last talk station.
    while (audio.radio.next() !== 'RADIO OFF');
    frames(5);
    expect(audio.radio.playing).toBe(false);
    expect(audio.radio.talkInfo().rendering).toBeNull();
    audio.radio.prev();
    frames(10);
    expect(audio.radio.talkInfo().rendering).not.toBeNull();
    sim.unseat(sim.player);
    frames(5);
    expect(audio.radio.playing).toBe(false);
    expect(audio.radio.talkInfo().rendering).toBeNull();
  });
});

// ---------------------------------------------------------------------------

/** Magnitude of an RBJ-cookbook biquad (low-pass or high-pass) at `f` Hz. */
function biquadMag(type: 'lowpass' | 'highpass', f0: number, q: number, f: number, fs = 48000): number {
  const w0 = (2 * Math.PI * f0) / fs;
  const alpha = Math.sin(w0) / (2 * q);
  const c = Math.cos(w0);
  const b = type === 'lowpass' ? [(1 - c) / 2, 1 - c, (1 - c) / 2] : [(1 + c) / 2, -(1 + c), (1 + c) / 2];
  const a = [1 + alpha, -2 * c, 1 - alpha];
  const w = (2 * Math.PI * f) / fs;
  const re = (k: number[]) => k[0]! + k[1]! * Math.cos(w) + k[2]! * Math.cos(2 * w);
  const im = (k: number[]) => -(k[1]! * Math.sin(w) + k[2]! * Math.sin(2 * w));
  return Math.hypot(re(b), im(b)) / Math.hypot(re(a), im(a));
}

describe('someone who jumps out of the way of the car shouts at its driver (round 8)', () => {
  it('six times in ten, where he stands, and never when the dice say no', () => {
    const { sim, audio } = rig();
    const p = sim.player.pos;
    const dodge = (who: number) => sim.events.emit('pedDodge', { x: p.x + 4, y: p.y + 1.6, z: p.z + 3, who });
    const voices = audio.counters.voices;
    const dice = vi.spyOn(Math, 'random');
    dice.mockReturnValue(0.61);
    dodge(7);
    expect(audio.counters.voices).toBe(voices);
    dice.mockReturnValue(0.59);
    dodge(7);
    expect(audio.counters.voices).toBe(voices + 1);
    // The same shout again at once: the kind's cooldown holds it back.
    dodge(8);
    expect(audio.counters.voices).toBe(voices + 1);
    dice.mockRestore();
  });
});

describe('a shout is made by the one it belongs to, in a voice of his or her sex', () => {
  it('someone jumping clear, a driver pulled out of his car (not his passenger, nor his car), one whose car is rammed', () => {
    const { sim, audio } = rig();
    const p = sim.player.pos;
    const say = vi.spyOn(Barks.prototype, 'say');
    const last = () => say.mock.calls[say.mock.calls.length - 1]!;
    // A man and a woman out walking.
    const people: Character[] = [];
    for (let i = 0; people.length < 2 && i < 80; i++) {
      const c = sim.spawnCharacter('civilian', p.x + 3 + i * 0.01, p.z + 3);
      if (people.every((o) => isWoman(o) !== isWoman(c))) people.push(c);
    }
    expect(people.map(isWoman).sort()).toEqual([false, true]);
    const dice = vi.spyOn(Math, 'random').mockReturnValue(0.1);
    for (const c of people) {
      sim.events.emit('pedDodge', { x: c.pos.x, y: c.pos.y + 1.6, z: c.pos.z, who: c.id });
      expect([last()[0], last()[1], last()[5]]).toEqual(['dodge', c.id, isWoman(c)]);
      // Pulled out of a car with someone else beside it: the shout is the driver's.
      const v = sim.spawnVehicle('sedan', p.x + 4, p.z + 4, 0);
      sim.spawnCharacter('civilian', v.pos.x + 1.5, v.pos.z);
      sim.events.emit('vehicleEnter', { vehicle: v, character: sim.player, jacked: true, victim: c });
      expect([last()[0], last()[1], last()[5]]).toEqual(['jacked', c.id, isWoman(c)]);
      // Rammed at the wheel.
      sim.seat(c, v, 0);
      sim.events.emit('vehicleRammed', { vehicle: v, by: sim.player, deltaV: 6 });
      expect([last()[0], last()[1], last()[5]]).toEqual(['rammed', c.id, isWoman(c)]);
      sim.unseat(c);
    }
    // Nobody known to have been pulled out (a jacked event from an older server): the car's id, any voice.
    const v = sim.spawnVehicle('taxi', p.x + 6, p.z + 6, 0);
    sim.events.emit('vehicleEnter', { vehicle: v, character: sim.player, jacked: true, victim: null });
    expect([last()[0], last()[1], last()[5]]).toEqual(['cabbie', v.id, undefined]);
    // Getting into an empty car is no shout at all.
    const n = say.mock.calls.length;
    sim.events.emit('vehicleEnter', { vehicle: v, character: sim.player, jacked: false, victim: null });
    expect(say.mock.calls.length).toBe(n);
    dice.mockRestore();
    say.mockRestore();
    void audio;
  });
});

describe('Coyote Pass generator', () => {
  it('runs without clipping or a step at the loop boundary', () => {
    const cycle = new Float32Array(16000);
    generatorCycle(cycle);
    const rms = Math.sqrt(cycle.reduce((v, x) => v + x * x, 0) / cycle.length);
    expect(rms).toBeGreaterThan(0.1);
    expect(Math.max(...cycle.map(Math.abs))).toBeLessThan(1);
    expect(Math.abs(cycle[0]! - cycle.at(-1)!)).toBeLessThan(0.16);
  });
});

describe('falling trees', () => {
  it('carries a direct strike through the car but leaves the crown and other trunks outside', () => {
    const { sim, audio, ctx, inner } = rig();
    const index = sim.world.layout.props.findIndex(p => p.kind === 'tree');
    const { x, y, z } = sim.world.layout.props[index]!;
    const car = sim.spawnVehicle('sedan', x, z - 2, 0);
    sim.seat(sim.player, car, 0);
    audio.setListener(x, y + 1.6, z - 6, 0);
    const heardOn = (action: () => void, bus: unknown) => {
      const start = ctx.nodes.length;
      action();
      expect(ctx.nodes.slice(start).some(n => n.outputs.includes(bus))).toBe(true);
    };
    const snap = () => sim.events.emit('propBroken', { index, dirX: 0, dirZ: 1 });
    heardOn(snap, inner.vehicleBus);
    heardOn(() => audio.treeLanding(x, y, z + 6, 1), inner.sfx);
    car.pos.z -= 10;
    heardOn(snap, inner.sfx);
  });

  it('ignores restored trees, places the two sounds independently and silences paused or distant impacts', () => {
    const { sim, audio, ctx } = rig();
    const index = sim.world.layout.props.findIndex(p => p.kind === 'tree');
    const { x, y, z } = sim.world.layout.props[index]!;
    audio.setListener(x, y + 1.6, z - 2, 0);
    const start = ctx.nodes.length;
    sim.events.emit('propBroken', { index, dirX: 0, dirZ: 0 });
    expect(ctx.nodes).toHaveLength(start);
    sim.events.emit('propBroken', { index, dirX: 0, dirZ: 1 });
    const snap = ctx.nodes.slice(start).filter(n => n.started);
    expect(snap.length).toBeGreaterThan(1);
    expect(snap.every(n => n.stopAt < ctx.currentTime + 0.6)).toBe(true);
    const next = ctx.nodes.length;
    audio.setListener(x, y + 1.6, z + 200, 0);
    audio.treeLanding(x, y, z + 6, 1);
    expect(ctx.nodes).toHaveLength(next);
    audio.setListener(x, y + 1.6, z + 8, 0);
    audio.treeLanding(x, y, z + 6, 1);
    const landing = ctx.nodes.slice(next).filter(n => n.started);
    expect(landing.length).toBeGreaterThan(1);
    expect(landing.every(n => n.stopAt < ctx.currentTime + 1)).toBe(true);
    audio.setPaused(true);
    const paused = ctx.nodes.length;
    audio.treeLanding(x, y, z + 6, 1);
    expect(ctx.nodes).toHaveLength(paused);
  });
});

describe('police radio barks', () => {
  it('reserves the radio while cold phrases load, then keys and closes it around the actual voice', async () => {
    const ctx = new FContext();
    const ac = ctx as unknown as BaseAudioContext;
    const bank = new SpeechBank(ac, async () => ({ duration: 0.65 } as AudioBuffer));
    const scanner = new PoliceScanner(ac, ctx.destination as unknown as AudioNode, ctx.createBuffer(1, 8) as AudioBuffer, bank);
    const pending = scanner.bark('All units, a carjacking reported in Midtown. Suspect in a red Velora.');
    expect(scanner.busy).toBe(true);
    expect(scanner.bark('SWAT is rolling.')).toBe(false);
    ctx.currentTime += 1.1;
    const t = ctx.currentTime;
    await pending;
    const keys = ctx.nodes.filter(n => n.kind === 'source');
    expect(keys).toHaveLength(5);
    expect(keys[0]!.startAt).toBe(t);
    for (let i = 0; i < 4; i++) expect(keys[1 + i]!.startAt).toBeCloseTo(t + 0.08 + i * 0.65);
    const end = keys[4]!.stopAt;
    expect(keys[0]!.stopAt).toBeCloseTo(end + 0.27);
    ctx.currentTime = end + 0.34;
    expect(scanner.busy).toBe(true);
    ctx.currentTime = end + 0.36;
    expect(scanner.busy).toBe(false);
    expect(scanner.canBark(t + BARK_MIN_GAP - 0.1)).toBe(false);
    expect(scanner.canBark(t + BARK_MIN_GAP + 0.1)).toBe(true);
  });

  it.each(['stale', 'failed'])('releases a %s transmission without a stray hiss and lets the next call play on time', async issue => {
    const ctx = new FContext();
    const ac = ctx as unknown as BaseAudioContext;
    const loader = vi.fn(async () => ({ duration: 1 } as AudioBuffer));
    if (issue === 'failed') loader.mockRejectedValueOnce(new Error('HTTP 503'));
    const scanner = new PoliceScanner(ac, ctx.destination as unknown as AudioNode, ctx.createBuffer(1, 8) as AudioBuffer, new SpeechBank(ac, loader));
    const pending = scanner.bark('SWAT is rolling.');
    if (issue === 'stale') ctx.currentTime += BARK_WAIT + 0.5;
    await pending;
    expect(scanner.busy).toBe(false);
    expect(ctx.nodes.some(n => n.kind === 'source')).toBe(false);
    ctx.currentTime += BARK_MIN_GAP + 0.1;
    await scanner.bark('SWAT is rolling.');
    const [hiss, words] = ctx.nodes.filter(n => n.kind === 'source');
    expect(hiss!.startAt).toBeCloseTo(ctx.currentTime + 0.02);
    expect(words!.startAt).toBeCloseTo(ctx.currentTime + 0.1);
  });

  it('each dispatch line starts one bark, at most one at a time and BARK_MIN_GAP apart; counted', () => {
    const { sim, audio, frames } = rig();
    const say = (text: string) => sim.events.emit('dispatch', { text });
    say('All units, shots fired reported in Downtown. Suspect on foot.');
    expect(audio.counters.barks).toBe(1);
    // A burst of lines: the radio is busy.
    say('Air unit on scene.');
    frames(30);
    say('SWAT is rolling.');
    expect(audio.counters.barks).toBe(1);
    expect(audio.counters.dispatches).toBe(3);
    frames(60 * BARK_MIN_GAP);
    // The first line is still on the air: this one waits for it.
    say('Suspect spotted heading north through Midtown.');
    expect(audio.counters.barks).toBe(2);
    // Lines for another player are not ours.
    frames(60 * BARK_MIN_GAP);
    sim.events.emit('dispatch', { text: 'Not you.', playerId: 3 });
    expect(audio.counters.dispatches).toBe(4);
    expect(audio.counters.barks).toBe(2);
  });

  it('a line that comes while a long one is on the air starts when it ends; one that would wait too long is dropped', () => {
    const { ctx } = rig();
    const scanner = new PoliceScanner(ctx as unknown as BaseAudioContext, new FNode(ctx, 'out') as unknown as AudioNode, ctx.createBuffer(1, 8) as AudioBuffer, new SpeechBank(ctx as unknown as BaseAudioContext));
    const long = 'All units, an assault on an officer reported in Port Azur Docks. Suspect in an orange Nightjar GT.';
    expect(barkLength(long)).toBeGreaterThan(6);
    const t0 = ctx.currentTime;
    expect(scanner.bark(long, t0)).not.toBe(false);
    expect(scanner.canBark(t0 + BARK_MIN_GAP)).toBe(false);
    // The dispatcher's next line, DISPATCH_GAP (6 s) later: on the air from the end of the long one.
    expect(scanner.bark('SWAT is rolling.', t0 + 6)).not.toBe(false);
    expect(scanner.busy).toBe(true);
    ctx.currentTime = t0 + 0.08 + barkLength(long) + 0.35 + 0.08 + barkLength('SWAT is rolling.') + 0.34;
    expect(scanner.busy).toBe(true);
    ctx.currentTime += 0.02;
    expect(scanner.busy).toBe(false);
    expect(BARK_WAIT).toBeLessThan(BARK_MIN_GAP);
  });

  it('the dispatch lines of a real 3-star chase each get a bark (they come 6 s apart)', () => {
    const sim = makeSim({ police: true, ambient: false, seed: 11 });
    const { audio, frames } = rig(sim);
    sim.cheats.godMode = true;
    sim.wanted.setLevel(3);
    let lines = 0;
    sim.events.on('dispatch', () => lines++);
    frames(60 * 40);
    console.log(`[barks] 40 s at 3 stars: ${lines} dispatch lines, ${audio.counters.barks} barks, live ${JSON.stringify(audio.liveNodes().live)}`);
    expect(lines).toBeGreaterThan(0);
    expect(audio.counters.barks).toBe(lines);
  });

  it("a bark is the dispatcher's phrases through two 300 Hz high-passes and two 3.4 kHz low-passes into the effects bus, with squelch", async () => {
    const { audio, ctx, inner } = rig();
    await new Promise((r) => setTimeout(r, 0));
    const n0 = ctx.nodes.length;
    const line = 'All units, a carjacking reported in Midtown. Suspect in a red Velora.';
    expect(audio.policeBark(line)).toBe(true);
    await new Promise((r) => setTimeout(r, 0));
    const made = ctx.nodes.slice(n0);
    const band = made.filter((n) => n.kind === 'biquad' && ((n as unknown as { type: string }).type === 'highpass' || (n as unknown as { type: string }).type === 'lowpass'));
    const hz = band.map((n) => [(n as unknown as { type: string }).type, (n as unknown as { frequency: FParam }).frequency.value]);
    expect(hz.filter(([t, f]) => t === 'highpass' && f === RADIO_BAND[0]).length).toBe(2);
    expect(hz.filter(([t, f]) => t === 'lowpass' && f === RADIO_BAND[1]).length).toBe(2);
    // The chain ends on the effects bus (so the Sound effects volume and the pause stage apply).
    expect(made.some((n) => n.outputs.includes(inner.sfx))).toBe(true);
    // A looping hiss source (the squelch) and one source per phrase: "All units, a carjacking reported in", "Midtown",
    // "Suspect in a red", "Velora".
    expect(dispatchClips(line).length).toBe(4);
    expect(made.filter((n) => n.kind === 'source').length).toBe(1 + 4);
    expect(made.filter((n) => n.kind === 'oscillator').length).toBe(0);
    // The band: the chain passes 1 kHz and cuts 100 Hz and 8 kHz by more than 24 dB.
    const chain = (f: number) => biquadMag('highpass', RADIO_BAND[0], 0.8, f) ** 2 * biquadMag('lowpass', RADIO_BAND[1], 0.8, f) ** 2;
    const db = (x: number) => 20 * Math.log10(x);
    expect(db(chain(1000))).toBeGreaterThan(-1.5);
    expect(db(chain(100) / chain(1000))).toBeLessThan(-24);
    expect(db(chain(8000) / chain(1000))).toBeLessThan(-24);
    // A bark lasts as long as its phrases.
    expect(barkLength(line)).toBeCloseTo(dispatchClips(line).reduce((a, id) => a + SPEECH.clips[id]!, 0), 9);
  });

  it('started bark sources end and are counted off, so barks do not pile up', async () => {
    const { audio, frames, sim } = rig();
    for (let i = 0; i < 6; i++) {
      sim.events.emit('dispatch', { text: 'Suspect spotted heading north through Midtown.' });
      await new Promise((r) => setTimeout(r, 0));
      frames(60 * (BARK_MIN_GAP + 0.1));
    }
    expect(audio.counters.barks).toBe(6);
    // The squelch and the line's two phrases, six times.
    expect(audio.nodes.started.bark).toBe(18);
    expect(audio.nodes.live.bark).toBe(0);
  });
});

// ---------------------------------------------------------------------------

describe('siren Doppler', () => {
  it('approaching raises the pitch, receding lowers it, a stationary pair is exactly 1, and it is clamped and finite', () => {
    const at = (v: number) => dopplerFactor(0, -50, 0, v, 0, 0, 0, 0);
    const rows: string[] = [];
    for (const v of [-40, -20, -10, 0, 10, 20, 40]) rows.push(`${v} m/s: ${at(v).toFixed(4)}`);
    console.log(`[doppler] source speed toward the listener -> factor: ${rows.join(', ')}`);
    const approach = at(20);
    const recede = dopplerFactor(0, 50, 0, 20, 0, 0, 0, 0);
    expect(approach).toBeGreaterThan(1);
    expect(recede).toBeLessThan(1);
    expect(approach / recede).toBeGreaterThan(1.05);
    expect(approach / recede).toBeLessThan(1.3);
    expect(dopplerFactor(10, 20, 0, 0, 0, 0, 0, 0)).toBe(1);
    // Side by side at the same speed: no shift.
    expect(dopplerFactor(0, -10, 0, 20, 0, 0, 0, 20)).toBeCloseTo(1, 12);
    // The listener moving toward the source raises it too.
    expect(dopplerFactor(0, -50, 0, 0, 0, 0, 0, -20)).toBeGreaterThan(1);
    for (const v of [1e9, -1e9, Infinity, -Infinity, NaN, 343, -343, 5000]) {
      for (const f of [dopplerFactor(0, -50, 0, v, 0, 0, 0, 0), dopplerFactor(0, -50, 0, 0, 0, 0, v, v), dopplerFactor(NaN, 0, 0, v, 0, 0, 0, 0)]) {
        expect(Number.isFinite(f)).toBe(true);
        expect(f).toBeGreaterThanOrEqual(DOPPLER_RANGE[0]);
        expect(f).toBeLessThanOrEqual(DOPPLER_RANGE[1]);
      }
    }
    expect(dopplerFactor(0, 0, 0, 20, 0, 0, 0, 0)).toBe(1);
  });

  it('a cruiser driving past the stopped player shifts the siren oscillator from above to below its pitch', () => {
    const sim = makeSim({ police: false });
    // On a long lane: the player stands at its middle, the cruiser comes down it 3 m to his side.
    // One of the square city's longest lanes, down Delorme St from the north ring road.
    const lane = legacyLane(sim, 38);
    const mid = lane.length / 2;
    teleport(sim, lane.sx + lane.dx * mid - lane.dz * 3, lane.sz + lane.dz * mid + lane.dx * 3);
    const { audio, frames } = rig(sim);
    const p = { ...sim.playerPos() };
    const cop: Vehicle = sim.spawnVehicle('police', lane.sx + lane.dx * (mid - 75), lane.sz + lane.dz * (mid - 75), lane.heading);
    cop.siren = true;
    const trace: Array<[number, number]> = [];
    const drive = () => {
      cop.vel.x = lane.dx * 20;
      cop.vel.z = lane.dz * 20;
      cop.angVel = 0;
    };
    for (let i = 0; i < 60 * 7; i++) {
      drive();
      frames(1);
      const s = audio.sirenInfo()!;
      // Along the lane, from the listener (5 m behind the player in z, as rig() places it).
      trace.push([(cop.pos.x - p.x) * lane.dx + (cop.pos.z - (p.z - 5)) * lane.dz, s.frequency]);
    }
    const before = trace.find(([dz]) => dz < -30)!;
    const after = [...trace].reverse().find(([dz]) => dz > 30)!;
    console.log(`[doppler] siren oscillator: ${before[1].toFixed(1)} Hz 30+ m before the pass, ${after[1].toFixed(1)} Hz 30+ m after`);
    expect(before[1]).toBeGreaterThan(950);
    expect(after[1]).toBeLessThan(950);
    expect(before[1] / after[1]).toBeGreaterThan(1.05);
    expect(before[1] / after[1]).toBeLessThan(1.3);
  });
});

// ---------------------------------------------------------------------------

describe('wanted-adaptive music', () => {
  it('the intensity target is non-decreasing over 0-5 stars and higher at 5 than at 0', () => {
    const v = [0, 1, 2, 3, 4, 5].map(wantedIntensity);
    console.log(`[music] intensity per wanted level: ${v.join(', ')}`);
    for (let i = 1; i < v.length; i++) expect(v[i]!).toBeGreaterThanOrEqual(v[i - 1]!);
    expect(v[5]!).toBeGreaterThan(v[0]!);
    expect(v[0]).toBe(0);
    expect(wantedIntensity(9)).toBe(1);
  });

  it('the radio glides up within 5 s of a chase and back to calm within 15 s of it ending, without a step', () => {
    const { audio, frames, sim } = rig(makeSim({ police: false }));
    const r = audio.radio;
    frames(30);
    expect(r.intensity).toBe(0);
    sim.wanted.setLevel(4);
    let last = 0;
    let maxStep = 0;
    for (let i = 0; i < 60 * 5; i++) {
      frames(1);
      maxStep = Math.max(maxStep, Math.abs(r.intensity - last));
      last = r.intensity;
    }
    expect(r.intensity).toBeGreaterThan(0.95 * wantedIntensity(4));
    sim.wanted.setLevel(0);
    for (let i = 0; i < 60 * 15; i++) {
      frames(1);
      maxStep = Math.max(maxStep, Math.abs(r.intensity - last));
      last = r.intensity;
    }
    console.log(`[music] intensity after 5 s at 4 stars then 15 s calm: ${last.toFixed(4)}, largest per-frame step ${maxStep.toFixed(4)}`);
    expect(last).toBeLessThan(0.03);
    expect(maxStep).toBeLessThan(0.05);
    expect(INTENSITY_FALL * 5).toBeLessThanOrEqual(15);
  });

  it('at five stars the music stations schedule more notes per bar than calm', () => {
    const count = (level: number) => {
      const sim = makeSim({ police: false });
      const rp = roadPoint(sim);
      placeInCar(sim, sim.spawnVehicle('sedan', rp.x, rp.z, rp.heading));
      const { ctx, frames, audio } = rig(sim);
      frames(1);
      audio.radio.tune('NEON DRIVE 88.7');
      sim.wanted.setLevel(level);
      frames(60 * 6);
      const n0 = ctx.nodes.length;
      frames(60 * 4);
      return ctx.nodes.length - n0;
    };
    const calm = count(0);
    const chase = count(5);
    console.log(`[music] nodes created in 4 s: calm ${calm}, five stars ${chase}`);
    expect(chase).toBeGreaterThan(calm * 1.2);
  });

  it('the talk station keeps talking through a chase', () => {
    const sim = makeSim({ police: false });
    const rp = roadPoint(sim);
    placeInCar(sim, sim.spawnVehicle('sedan', rp.x, rp.z, rp.heading));
    const { audio, frames } = rig(sim);
    frames(1);
    while (audio.radio.stationName !== 'AZUR TALK 104.5') audio.radio.next();
    frames(30);
    sim.wanted.setLevel(5);
    frames(60 * 3);
    expect(audio.radio.playing).toBe(true);
    expect(audio.radio.talkInfo().rendering).not.toBeNull();
    expect(audio.radio.stationName).toBe('AZUR TALK 104.5');
  });
});

// ---------------------------------------------------------------------------

describe('gunfire echo by district', () => {
  it('downtown has a longer, louder tail than the open beach; every district has finite parameters', () => {
    const d = gunEcho('downtown');
    const b = gunEcho('beach');
    const rows: string[] = [];
    for (const k of ['downtown', 'midtown', 'docks', 'southgate', 'westside', 'hillcrest', 'park', 'beachfront', 'beach', 'sea']) {
      const p = gunEcho(k);
      const [l] = echoImpulse(p, 8000, 3);
      rows.push(`${k}: ${p.space} RT60 ${p.decay} s level ${p.level} slaps ${p.slaps.length} (IR -30 dB at ${decayTime(l, 8000).toFixed(2)} s)`);
      expect(Number.isFinite(p.decay) && p.decay > 0 && Number.isFinite(p.level) && p.level > 0).toBe(true);
    }
    console.log(`[echo] ${rows.join('; ')}`);
    expect(d.decay).toBeGreaterThan(b.decay * 1.5);
    expect(d.level).toBeGreaterThan(b.level);
    expect(gunEcho('nowhere')).toEqual(gunEcho('southgate'));
  });

  it('the generated impulse responses have unit energy and decay as their RT60 says', () => {
    const rate = 8000;
    const [dl, dr] = echoImpulse(gunEcho('downtown'), rate, 1);
    const [bl] = echoImpulse(gunEcho('beach'), rate, 1);
    const energy = (x: Float32Array) => x.reduce((s, v) => s + v * v, 0);
    expect(energy(dl)).toBeCloseTo(1, 4);
    expect(energy(dr)).toBeCloseTo(1, 4);
    expect(energy(bl)).toBeCloseTo(1, 4);
    expect(decayTime(dl, rate)).toBeGreaterThan(1.5 * decayTime(bl, rate));
    expect(dl.every(Number.isFinite)).toBe(true);
  });

  it('a shot sends into the echo of what stands round the shooter, and every echo returns into the effects bus', () => {
    const sim = makeSim({ police: false });
    const { audio, ctx, inner, frames } = rig(sim);
    const shot = vi.spyOn(audio, 'gunshot');
    const p = sim.playerPos();
    sim.events.emit('weaponFired', { shooter: sim.player, weapon: 'pistol', x: p.x, y: p.y + 1.4, z: p.z, dx: 1, dy: 0, dz: 0, pellets: 1 });
    const space = measureSpace(sim.world, p.x, p.y + 1.4, p.z);
    expect(shot.mock.calls[0]![5]).toBe(space);
    expect(audio.counters.echoes).toBe(1);
    const conv = ctx.nodes.filter((n) => n.kind === 'convolver');
    expect(conv.length).toBe(1);
    expect(conv[0]!.outputs).toContain(inner.sfx);
    // A second shot in the same space reuses its convolver; one on the beach builds the beach's.
    frames(10);
    audio.gunshot('pistol', p.x, p.y + 1.4, p.z, true, space);
    frames(10);
    audio.gunshot('pistol', p.x, p.y + 1.4, p.z, true, 'beach');
    expect(ctx.nodes.filter((n) => n.kind === 'convolver').length).toBe(space === 'open' ? 1 : 2);
    // Without a district the shot is dry.
    const e0 = audio.counters.echoes;
    frames(10);
    audio.gunshot('pistol', p.x, p.y + 1.4, p.z, true);
    expect(audio.counters.echoes).toBe(e0);
  });

  it('every gun, the sniper rifle included, plays a report of real sources into its echo when it fires', () => {
    const sim = makeSim({ police: false });
    const { audio, ctx, frames } = rig(sim);
    const p = sim.playerPos();
    const district = sim.world.districtAt(p.x, p.z);
    const guns = (Object.keys(WEAPONS) as WeaponId[]).filter(isGun);
    expect(guns).toContain('sniper');
    const rows: string[] = [];
    for (const w of guns) {
      frames(10);
      const n0 = ctx.nodes.length;
      const e0 = audio.counters.echoes;
      sim.events.emit('weaponFired', { shooter: sim.player, weapon: w, x: p.x, y: p.y + 1.4, z: p.z, dx: 1, dy: 0, dz: 0, pellets: 1 });
      const fresh = ctx.nodes.slice(n0);
      const sources = fresh.filter((n) => (n.kind === 'source' || n.kind === 'oscillator') && n.started);
      rows.push(`${w}: ${sources.length} sources, echo ${audio.counters.echoes - e0}`);
      expect(sources.length, w).toBeGreaterThan(0);
      expect(audio.counters.echoes - e0, w).toBe(1);
    }
    console.log(`[echo] gun reports in ${district}: ${rows.join('; ')}`);
  });
});

// ---------------------------------------------------------------------------

describe('audio stays out of the simulation', () => {
  /** A digest of the sim after a scripted 3-star chase with gunfire. */
  function run(withAudio: boolean): unknown {
    const sim = makeSim({ police: true, ambient: true, seed: 77 });
    sim.cheats.godMode = true;
    const rp = roadPoint(sim);
    const v = sim.spawnVehicle('sedan', rp.x, rp.z, rp.heading);
    placeInCar(sim, v);
    let frames: (n: number, inp?: ReturnType<typeof input>) => void;
    if (withAudio) {
      const r = rig(sim);
      r.audio.radio.listenAt(v.id);
      while (r.audio.radio.stationName !== 'AZUR TALK 104.5') r.audio.radio.next();
      frames = r.frames;
    } else {
      frames = (n, inp = input()) => {
        for (let i = 0; i < n; i++) sim.update(1 / 60, inp);
      };
    }
    frames(60 * 2, input({ throttle: 1 }));
    sim.wanted.setLevel(3);
    frames(60 * 12, input({ throttle: 0.6, steer: 0.2 }));
    sim.unseat(sim.player);
    sim.player.inventory.give('pistol', 60);
    sim.player.inventory.current = 'pistol';
    for (let f = 0; f < 60 * 4; f++) frames(1, input({ fire: f % 15 === 0, firePressed: f % 15 === 0 }));
    const v3 = (q: { x: number; y?: number; z: number }) => [q.x, q.y, q.z];
    return {
      time: sim.time,
      wanted: sim.wanted.level,
      player: [v3(sim.player.pos), sim.player.health],
      vehicles: sim.vehicles.map((x: Vehicle) => [x.id, x.kind, x.removed, v3(x.pos), x.heading, x.siren]),
      characters: sim.characters.map((c: Character) => [c.id, c.role, c.removed, v3(c.pos), c.state, c.health]),
      rng: sim.rng.next(),
    };
  }

  it('a same-seed run with the audio engine attached (stub context) ends in the same sim state as one without', () => {
    const a = run(false);
    const b = run(true);
    expect(b).toEqual(a);
  }, 60_000);

  it('no file under src/sim, src/world or src/core imports from src/audio', () => {
    const root = join(__dirname, '../../src');
    const files = (dir: string): string[] =>
      readdirSync(dir).flatMap((f) => {
        const p = join(dir, f);
        return statSync(p).isDirectory() ? files(p) : p.endsWith('.ts') ? [p] : [];
      });
    const offenders: string[] = [];
    for (const d of ['sim', 'world', 'core']) {
      for (const f of files(join(root, d))) {
        const src = readFileSync(f, 'utf8');
        if (/from\s+['"][^'"]*\/audio(\/|['"])/.test(src) || /import\(\s*['"][^'"]*\/audio/.test(src)) offenders.push(f);
      }
    }
    expect(offenders).toEqual([]);
  });
});

describe('node tally', () => {
  it('counts sources live until they end', () => {
    const t = new NodeTally();
    const src = { onended: null as null | (() => void), disconnect: vi.fn() } as unknown as AudioScheduledSourceNode;
    t.track('talk', src);
    expect(t.live.talk).toBe(1);
    expect(t.total).toBe(1);
    (src.onended as unknown as () => void)();
    expect(t.live.talk).toBe(0);
    expect(t.started.talk).toBe(1);
  });
});
