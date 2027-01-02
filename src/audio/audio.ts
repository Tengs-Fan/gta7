// Synthesised sound effects, the player's vehicle, sirens, the ambience bed and the mix (mixer.ts), and the recorded
// speech: dialogue, the police scanner and the voices in the street (speech.ts). Everything but the speech is
// generated with WebAudio nodes.

import { clamp } from '../core/math';
import { isWoman } from '../sim/appearance';
import { GENERATOR, MAST } from '../world/country/passWatch';
import { PassGenerator } from './passGenerator';
import { COOK } from '../sim/elmKitchen';
import { BUS_DOOR } from '../sim/streetLife';
import type { Character, LampSwitch, Vehicle } from '../sim/entities';
import { BARISTA } from '../sim/kestrelLodge';
import { MECHANIC } from '../sim/gasGrits';
import { CONTACTS, speaksAs } from '../sim/missions/contacts';
import { hollister } from '../sim/farm';
import { dairyman } from '../sim/farms';
import type { SimEvents } from '../sim/events';
import { lampDarkness, lampsLit } from '../sim/lamps';
import { PAYPHONE_SPEAKER } from '../sim/payphone';
import { playerOf, type PlayerView, type ViewState } from '../sim/viewState';
import { STREETCAR_DOORS, type VehicleKind, type WeaponId } from '../sim/specs';
import { attractionOf } from '../world/attractions';
import { isTrunk } from '../world/colliders';
import { CURB_H, WATER_Y } from '../world/constants';
import { rectCentre } from '../world/frame';
import { LAKE_CENTRE } from '../world/country';
import { inCrown, OPAL_LAKE } from '../world/country/crown';
import { atGrottoMouth, grottoDepth } from '../world/country/grotto';
import { insideClub } from '../world/country/pender';
import { TIDEGLASS } from '../world/country/inlet';
import { quarterAge, STEAM_CLOCK } from '../world/country/steamClock';
import { isKestrel, LODGE } from '../world/country/kestrel';
import { lakeGap } from '../world/country/lakeland';
import type { Rect } from '../world/layout';
import type { StaticWorld } from '../world/staticWorld';
import { Ambience, listenerShore, opalGap, shoreInfo, whisperDue, type AmbienceFrame, type ShoreInfo } from './ambience';
import { Barks, nearestCharacter } from './barks';
import { Dialogue } from './dialogue';
import { dopplerFactor } from './doppler';
import { DriverCabinSound, type CabinSample } from './driverCabin';
import { EchoBank } from './echo';
import { EngineVoice } from './engineVoice';
import { TrafficEngines } from './trafficEngines';
import { FieldVoices } from './fieldVoices';
import { HEARTH_Z, KestrelSound, type StrideSource } from './kestrel';
import type { Mouth } from './lips';
import { lifeSounds } from './lifeSounds';
import { distanceCutoff, EXPLOSION_DUCK_RANGE, Glider, Mixer, mixTargets, OPEN_HZ, withinParam, type MixTargets } from './mixer';
import { Newsroom } from './newsroom';
import { FallsVoice, hearsFalls } from './opalFalls';
import { Radio } from './radio';
import { PoliceScanner } from './scanner';
import { playClip, SpeechBank } from './speech';
import { voiceLoader } from './voiceFiles';
import { inOrbit } from '../world/orbit';
import { SPEECH, type BarkKind } from '../sim/speech';
import { NodeTally } from './tally';
import { galleryLevel, InsidePassage } from './tideglass';
import { SkyTramVoice } from './skyTram';
import { SwimmerSounds, type Stroke } from './swimmer';
import { SoundlineVoice } from './soundline';
import { soundlineAt } from '../world/coastalFerry';
import { hopAt } from '../world/harbourHop';
import { WestwindVoice } from './westwind';
import { softGroundAt } from '../render/city/verges';
import { PA_RANGE, TrainVoice, type Hearing } from './trainVoice';
import { StreetcarVoice, strikeBell } from './streetcarVoice';
import { DEFAULT_HORN, engineProfile } from './vehicleProfiles';

interface Listener {
  x: number;
  y: number;
  z: number;
  yaw: number;
}

export type HitConfirm = 'hit' | 'kill' | 'head';
const CONFIRM_RANK: Readonly<Record<HitConfirm, number>> = { hit: 0, head: 1, kill: 2 };

/** The pan (-1..1) toward (dx, dz) of a listener whose right is (rx, rz); 0 when it is right on top of him. */
function bearingPan(dx: number, dz: number, rx: number, rz: number): number {
  const d = Math.hypot(dx, dz);
  return d > 1 ? (dx * rx + dz * rz) / d : 0;
}

/** AudioParams throw on NaN / Infinity, so every computed value is checked before use. */
function finite(...xs: number[]): boolean {
  for (const x of xs) if (!Number.isFinite(x)) return false;
  return true;
}

/** Peak gain of the player's held horn. */
/** How often someone who has jumped out of the player's way shouts at him (the 'dodge' barks). */
const DODGE_SHOUT = 0.6;
const HORN_LEVEL = 0.15;
/** Peak gain of the nearest police siren (a square wave: about as loud as the old triangle at 0.4). */
const SIREN_LEVEL = 0.25;
/** Siren pitch and wail depth (Hz) before the Doppler shift. */
const SIREN_HZ = 950;
const SIREN_SWEEP = 380;
/** Time constant of the Doppler glide: the pitch slides through a pass-by instead of stepping. */
const DOPPLER_TAU = 0.06;
/** Scream peak: 14 dB above the old 0.12. */
const SCREAM_LEVEL = 0.12 * Math.pow(10, 14 / 20);
/** Formants of a screamed "ah" (centre Hz, Q, level). */
const SCREAM_FORMANTS: ReadonlyArray<readonly [number, number, number]> = [
  [950, 6, 1.05],
  [1450, 7, 0.8],
  [2900, 8, 0.45],
];
/** Modes of a struck car panel (ratios to the lowest) and their levels: a clank, not a chord. */
const PANEL_MODES: ReadonlyArray<readonly [number, number]> = [
  [1, 0.5],
  [2.32, 0.35],
  [4.25, 0.22],
];
/** Seconds an explosion keeps the music ducked before it recovers. */
const EXPLOSION_HOLD = 0.15;
/**
 * Music volume from which the car radio is fully present in the mix (the default is 0.6).
 * Below it the engine steps back under the radio only as far as the radio can be heard; at 0 not at all.
 */
const RADIO_FULL = 0.3;

export class AudioEngine {
  ctx: AudioContext | null = null;
  /** The bus graph and master chain; null until unlock(). */
  mixer: Mixer | null = null;
  private paused = false;
  /** World one-shots (gunfire, impacts, explosions...). */
  private sfx!: GainNode;
  /** Menu clicks and HUD stings: bypass the pause stage and every duck. */
  private uiBus!: GainNode;
  private musicBus!: GainNode;
  /** The player's engine, tyres, wind and horn. */
  private vehicleBus!: GainNode;
  private noise!: AudioBuffer;
  private engine: EngineVoice | null = null;
  private trafficEngines?: TrafficEngines;
  private cabin?: DriverCabinSound;
  private ambience: Ambience | null = null;
  private falls: FallsVoice | null = null;
  private gallery: InsidePassage | null = null;
  private ferry: SoundlineVoice | null = null;
  private westwind: WestwindVoice | null = null;
  private skyTram: SkyTramVoice | null = null;
  private kestrel: KestrelSound | null = null;
  private swimmers?: SwimmerSounds;
  private hornNodes: { osc1: OscillatorNode; osc2: OscillatorNode; gain: GainNode } | null = null;
  private hornKind: VehicleKind | null = null;
  /** The player's vehicle (id, -1: none) and where its headlight switch stood at the last frame: a click when that moves, not on getting into another. */
  private switchCar = -1;
  private switchState: LampSwitch = 'auto';
  private sirenNodes: { osc: OscillatorNode; gain: GainNode; lfo: OscillatorNode; lfoGain: GainNode } | null = null;
  /** Doppler factor last applied to the siren. */
  private sirenDoppler = 1;
  /** AzurLink's train, and where the listener hears it from. */
  private train: TrainVoice | null = null;
  /** The nearest streetcar's, from the first one there is (a city without any has none). */
  private streetcar: StreetcarVoice | null = null;
  private gongAt = -Infinity;
  /** The countryside's engines, caws and barks (fieldVoices.ts). */
  private field: FieldVoices | null = null;
  private readonly ear: Hearing = { x: 0, y: 0, z: 0, yaw: 0, vx: 0, vz: 0 };
  readonly radio = new Radio();
  /** AZUR TALK's newsdesk on the local player's record and the weather: a new one for every game it is attached to. */
  newsroom: Newsroom | null = null;
  /** Sources started by the talk station, the barks and the echoes, and how many still play. */
  readonly nodes = new NodeTally();
  private scanner: PoliceScanner | null = null;
  private speech?: SpeechBank;
  private dialogue: Dialogue | null = null;
  private barks: Barks | null = null;
  /** Seconds until the next look for someone to greet the player or a cruiser to call on him to pull over. */
  private barkScan = 0;
  private echo: EchoBank | null = null;
  private readonly listener: Listener = { x: 0, y: 0, z: 0, yaw: 0 };
  private unsub: Array<() => void> = [];
  /** Id of the player slot this listener belongs to: player-scoped events about others are not for it. */
  private localPlayerId = 0;

  private me(sim: ViewState): PlayerView {
    return playerOf(sim, this.localPlayerId);
  }

  /** An event about the local player; one without a playerId is about slot 0. */
  private mine(e: { playerId?: number }): boolean {
    return (e.playerId ?? 0) === this.localPlayerId;
  }
  private volumes = { master: 0.8, music: 0.6, sfx: 0.85 };
  private lastShot = new Map<WeaponId, number>();
  /**
   * The strongest of the player's hits this frame (kill over headshot over hit), played once by update():
   * one blast that drops six people is one kill confirmation, not six identical thumps in phase.
   */
  /** When the last partKnock sounded. */
  private partAt = 0;
  private confirm: HitConfirm | null = null;
  /** Frame of the player's last shot per weapon: one trigger pull plays one gunshot. */
  private playerShotFrame = new Map<WeaponId, number>();
  /** Counts update() calls. */
  private frame = 0;
  private subtitleTimer = 0;
  /** The payphone's bell as it sounds now (payphoneRing): its two oscillators and the gain they share, so that an answer can cut it off. */
  private bell: { oscillators: OscillatorNode[]; cut: GainNode } | null = null;
  /** Seconds left of the result-card duck: the passed / wasted / busted cards', and the MISSION FAILED cards' apart. */
  private bigTimer = 0;
  private failTimer = 0;
  private explosionTimer = 0;
  private explosionDist = Infinity;
  private inVehicle = false;
  private readonly mix = {} as MixTargets;
  private readonly glide = new Glider();
  private generator?: PassGenerator;
  private readonly ambFrame = {} as AmbienceFrame;
  private readonly shore = {} as ShoreInfo;
  /** The water cut into the city (cove, basin, canal), for the surf bed. */
  private waterWorld: StaticWorld | null = null;
  private water: Rect[] = [];
  /** The game day the whisper by the Bramble crypt was last heard on (once a night). */
  private whisperDay = -1;
  private lastQuarter = -1;
  /** Instrumentation for tests: sounds started since the page loaded. */
  readonly counters = { gunshots: 0, doorThunks: 0, scrapes: 0, dispatches: 0, barks: 0, voices: 0, echoes: 0, switchClicks: 0 };
  private failed = false;
  private warned = false;

  /** Creates / resumes the AudioContext. Must be called from a user gesture. */
  unlock(): void {
    if (this.failed) return;
    try {
      if (!this.ctx) {
        const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!AC) {
          this.failed = true;
          return;
        }
        const ctx = new AC();
        this.ctx = ctx;
        const mixer = new Mixer(ctx, this.paused);
        this.mixer = mixer;
        this.sfx = mixer.sfx;
        this.uiBus = mixer.uiBus;
        this.musicBus = mixer.musicBus;
        this.vehicleBus = mixer.vehicleBus;
        const len = ctx.sampleRate * 2;
        this.noise = ctx.createBuffer(1, len, ctx.sampleRate);
        const d = this.noise.getChannelData(0);
        for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
        this.radio.init(ctx, this.musicBus, this.noise, this.nodes);
        const speech = new SpeechBank(ctx, voiceLoader(), 32 * 1024 * 1024);
        this.speech = speech;
        this.scanner = new PoliceScanner(ctx, this.sfx, this.noise, speech, this.nodes);
        this.dialogue = new Dialogue(ctx, this.uiBus, speech, this.nodes);
        this.barks = new Barks(ctx, speech, (x, y, z, ref, max) => this.spatial(x, y, z, ref, max), (pan, cutoff) => this.out(pan, cutoff), this.nodes);
        this.echo = new EchoBank(ctx, this.sfx, this.nodes);
        this.engine = new EngineVoice(ctx, this.vehicleBus, this.noise);
        this.trafficEngines = new TrafficEngines(ctx, mixer.ambBus, this.noise, this.nodes);
        this.ambience = new Ambience(ctx, mixer.ambBus);
        this.buildHorn();
        this.buildSiren();
        this.train = new TrainVoice(ctx, this.sfx, this.noise, this.glide);
        this.field = new FieldVoices(ctx, this.sfx, this.noise, this.glide, (x, y, z, ref, max) => this.spatial(x, y, z, ref, max), (pan, cutoff) => this.out(pan, cutoff), this.nodes);
        this.applyVolumes();
      }
      if (this.ctx.state === 'suspended') void this.ctx.resume().catch(() => undefined);
    } catch {
      this.failed = true;
      this.ctx = null;
      this.mixer = null;
    }
  }

  setVolumes(master: number, music: number, sfx: number): void {
    const v = this.volumes;
    const vol = (x: number, old: number) => (Number.isFinite(x) ? clamp(x, 0, 1) : old);
    this.volumes = { master: vol(master, v.master), music: vol(music, v.music), sfx: vol(sfx, v.sfx) };
    this.applyVolumes();
  }

  private applyVolumes(): void {
    if (!this.mixer) return;
    this.mixer.setVolumes(this.volumes.master, this.volumes.music, this.volumes.sfx);
    this.radio.setStreamMuted(!this.volumes.master || !this.volumes.music);
    if (!this.volumes.master || !this.volumes.sfx) this.stopLocationVoices();
  }

  /** Mutes the world (effects, vehicle, ambience, radio) under the pause menu, map, shop or crash screen without stopping the radio clock. */
  setPaused(paused: boolean): void {
    if (paused === this.paused) return;
    // Remembered even without a context yet, so unlock() starts in the right state.
    this.paused = paused;
    this.radio.setPaused(paused);
    this.mixer?.setPaused(paused);
    this.dialogue?.setPaused(paused);
    if (paused) this.stopLocationVoices();
  }

  /** Runs a sound routine; an audio bug is logged once and never reaches the game loop. */
  private safely(fn: () => void): void {
    try {
      fn();
    } catch (err) {
      if (!this.warned) {
        this.warned = true;
        console.warn('GTA7 audio error', err);
      }
    }
  }

  attach(sim: ViewState, localPlayerId = 0): void {
    this.localPlayerId = localPlayerId;
    this.radio.resetReceivers();
    this.stopLocationVoices();
    for (const u of this.unsub) u();
    this.unsub = [];
    this.subtitleTimer = 0;
    this.dialogue?.cut();
    this.bigTimer = 0;
    this.failTimer = 0;
    this.explosionTimer = 0;
    this.explosionDist = Infinity;
    const newsroom = new Newsroom(this.radio, sim.world);
    this.newsroom = newsroom;
    // Sound handlers run inside sim.update(): isolate them from it.
    const on = <K extends keyof SimEvents>(type: K, fn: (e: SimEvents[K]) => void) => sim.events.on(type, (e) => this.safely(() => fn(e)));
    this.confirm = null;
    this.unsub.push(
      // One bang per trigger pull; helicopter rounds come only as 'shot' events.
      on('weaponFired', (e) => this.gunshot(e.weapon, e.x, e.y, e.z, !!e.shooter && e.shooter === this.me(sim).character, sim.world.districtAt(e.x, e.z, e.y))),
      on('shot', (e) => {
        if (!e.shooter) this.gunshot(e.weapon, e.fx, e.fy, e.fz, false, sim.world.districtAt(e.fx, e.fz, e.fy));
      }),
      on('dispatch', (e) => {
        if (!this.mine(e)) return;
        this.counters.dispatches++;
        this.policeBark(e.text);
      }),
      on('damage', (e) => {
        const v = e.victim;
        if (!e.killed && !v.isPlayer) {
          const kind = v.role === 'cop' || v.role === 'swat' ? (e.attacker?.isPlayer ? 'shots' : null) : v.role === 'gang' ? 'turf' : 'hurt';
          if (kind) this.shout(kind, v);
        }
        // The player's weapon hits: bullets, fists and explosions, not people run over.
        if (!e.attacker || e.attacker !== this.me(sim).character || e.victim.isPlayer || !(e.kind === 'bullet' || e.kind === 'melee' || e.kind === 'explosion')) return;
        const kind: HitConfirm = e.killed ? 'kill' : e.zone === 'head' ? 'head' : 'hit';
        if (this.confirm === null || CONFIRM_RANK[kind] > CONFIRM_RANK[this.confirm]) this.confirm = kind;
      }),
      on('explosion', (e) => this.explosion(e.x, e.y, e.z, e.radius)),
      on('firework', (e) => this.firework(e)),
      // The player's own crashes (his car hitting something, landing, running someone over) sound inside the car,
      // not through the in-car muffling of the world outside.
      on('impact', (e) => this.impact(e.x, e.y, e.z, e.strength, !!e.vehicle && e.vehicle === this.me(sim).character.vehicle, !e.vehicle || sim.vehicles.some((v) => v !== e.vehicle && !v.removed && Math.hypot(v.pos.x - e.x, v.pos.z - e.z) < v.halfL + 0.6))),
      // His car grinding along something, or a faster car grinding along his (reported as that car's scrape, his as `other`).
      on('scrape', (e) => {
        const own = this.me(sim).character.vehicle;
        this.scrape(e.x, e.y, e.z, e.speed, !!own && (e.vehicle === own || e.other === own), !!e.other);
      }),
      on('melee', (e) => this.punch(e.x, e.y, e.z, e.hit)),
      on('horn', (e) => {
        // The player's own horn is a continuous voice (updateHorn); AI taps play here.
        if (e.vehicle === this.me(sim).character.vehicle) return;
        if (e.vehicle.kind === 'streetcar') this.gong(e.vehicle);
        else this.horn(e.vehicle.pos.x, e.vehicle.pos.y, e.vehicle.pos.z, e.vehicle.spec.police);
      }),
      on('pickup', (e) => this.chime(e.kind === 'money' ? 'cash' : 'pickup')),
      on('streetRunCountdown', (e) => this.chime(e.count === 0 ? 'go' : 'countdown')),
      on('streetRunCheckpoint', (e) => {
        if (e.index < e.total) this.chime('checkpoint');
      }),
      on('money', (e) => {
        if (this.mine(e) && e.amount >= 500) this.chime('cash');
      }),
      on('splash', (e) => this.splash(e.x, e.y, e.z, e.big)),
      // From the nearest of the cars round the horn at the drive-in (each car its own voice).
      on('driveInShush', (e) => {
        let best: Vehicle | null = null;
        let bd = 20 * 20;
        for (const v of sim.vehicles) {
          const d = (v.pos.x - e.x) ** 2 + (v.pos.z - e.z) ** 2;
          if (v.owner === 'parked' && !v.removed && d < bd) {
            bd = d;
            best = v;
          }
        }
        this.bark('shush', best?.id ?? -2, best?.pos.x ?? e.x, 1.2, best?.pos.z ?? e.z);
      }),
      on('propBroken', (e) => {
        const p = sim.world.layout.props[e.index]!;
        if (p.kind === 'roadSign' || p.kind === 'delineator') {
          // The vehicle already supplies the low impact. Add one short, hollow snap
          // for plastic or a narrower steel rattle. A late join restores silently.
          if ((!e.dirX && !e.dirZ) || !this.ready() || this.paused || !this.volumes.master || !this.volumes.sfx) return;
          const s = this.spatial(p.x, p.y + 0.65, p.z, 8, 62);
          if (!s) return;
          const out = this.out(s.pan, s.cutoff), t = this.ctx!.currentTime;
          if (p.kind === 'roadSign') this.noiseBurst(out, t, 0.22, 'bandpass', 1730, 4.8, 0.42 * s.gain, 1350);
          else this.noiseBurst(out, t, 0.09, 'bandpass', 2200, 1.1, 0.19 * s.gain, 530);
          return;
        }
        const collider = sim.world.grid.colliders[sim.world.propColliders[e.index]!];
        if (collider && isTrunk(collider)) {
          // A zero direction restores an already fallen tree for a late joiner.
          if (e.dirX || e.dirZ) this.treeSnap(p.x, p.y + 0.7, p.z, p.scale, this.me(sim).character.vehicle);
          return;
        }
        // Corn rustles as it goes down, a cow moos; the rest thuds.
        if (p.kind === 'corn') this.rustle(p.x, p.y, p.z);
        else if (p.kind === 'cow') this.moo(p.x, p.y + 1.1, p.z, 1);
        else this.thud(0.5);
        // Old Man Hollister sees a car in his corn or his pumpkins, the dairy's farmer a cow go over.
        const h = hollister(sim);
        if (h && h.alive && (p.kind === 'corn' || p.kind === 'pumpkin') && Math.hypot(h.pos.x - p.x, h.pos.z - p.z) < 90) this.bark('farmerAngry', h.id, h.pos.x, h.pos.y + 1.6, h.pos.z);
        const cud = p.kind === 'cow' ? dairyman(sim) : null;
        if (cud && cud.alive && Math.hypot(cud.pos.x - p.x, cud.pos.z - p.z) < 90) this.bark('dairyman', cud.id, cud.pos.x, cud.pos.y + 1.6, cud.pos.z);
      }),
      // The payphone at the end of Hollister Lane, ringing for whoever is within earshot.
      on('payphoneRing', (e) => this.payphoneRing(e.x, e.y, e.z)),
      on('ferrySignal', (e) => this.ferrySignal(e)),
      on('stillhousePower', e => this.stillhousePower(e)),
      on('generatorCut', (e) => this.generatorCut(e)),
      on('ratchet', (e) => this.ratchet(e)),
      on('coffee', ({ speaker, line }) => {
        if (this.subtitleTimer <= 0 && !this.me(sim).wanted.level) this.shout(line, speaker);
      }),
      // The shops one walks into: the bell over the door, the till, the alarm of one just robbed.
      on('orbitCrowd', ({ kind }) => {
        if (!this.ready() || !this.speech) return;
        if (kind === 'prepare') return this.speech.preload(['orbit-chuckle', 'orbit-laugh']);
        const ctx = this.ctx!;
        const at = ctx.currentTime + this.sample;
        void playClip({
          ctx, bank: this.speech, id: 'orbit-' + kind, dest: this.sfx, at,
          level: kind === 'chuckle' ? 0.28 : 0.69, still: () => !this.paused, tally: this.nodes, kind: 'club',
        });
        if (kind === 'laugh') {
          // The last line earns a few hands, joining and falling away at different speeds.
          for (let seat = 0; seat < 5; seat++) {
            const out = this.out(seat * 0.31 - 0.62);
            for (let j = 0; j < 5 + seat; j++) {
              const t = at + 0.16 + seat * 0.117 + j * (0.289 - seat * 0.013) + Math.random() * 0.061;
              this.noiseBurst(out, t, 0.079, 'bandpass', 1320 + seat * 216, 1, 0.064 + Math.random() * 0.055, 780);
            }
          }
        }
      }),
      on('shopSound', (e) => this.shopSound(e.x, e.y, e.z, e.kind)),
      on('shopAlarm', (e) => {
        if (this.ctx) this.alarms.push({ x: e.x, y: e.y, z: e.z, next: this.ctx.currentTime, until: this.ctx.currentTime + e.seconds });
      }),
      // Dawn in Les Collines County: the first cow back on her feet says so.
      on('propsRestored', (e) => {
        const p = sim.world.layout.props[e.indices[0]!]!;
        this.moo(p.x, p.y + 1.1, p.z, 0.8);
      }),
      on('reload', (e) => {
        if (e.character === this.me(sim).character) this.reloadClick();
      }),
      on('wanted', (e) => {
        if (this.mine(e) && e.level > e.previous) this.chime('alert');
      }),
      on('big', (e) => {
        if (!this.mine(e)) return;
        if (e.style === 'passed') this.chime('passed');
        else if (e.style === 'failed' || e.style === 'wasted' || e.style === 'busted') this.chime('fail');
        else if (e.style === 'stunt') this.chime('stunt');
        // Result cards duck everything but the UI bus (where their sting plays) while they show.
        if (!finite(e.duration)) return;
        if (e.style === 'failed') this.failTimer = Math.max(this.failTimer, e.duration);
        else if (e.style === 'passed' || e.style === 'wasted' || e.style === 'busted') this.bigTimer = Math.max(this.bigTimer, e.duration);
      }),
      // A mission starting (a retry above all) takes a MISSION FAILED card down, showing or waiting (as the HUD does),
      // and its duck with it.
      on('missionStarted', (e) => {
        if (this.mine(e)) this.failTimer = 0;
      }),
      on('missionEnded', (e) => {
        if (this.mine(e) && e.passed) newsroom.mission(e.news ?? e.id, sim);
      }),
      on('vehicleDestroyed', (e) => newsroom.wreck(e.vehicle, sim, this.me(sim))),
      on('subtitle', (e) => {
        if (!this.mine(e)) return;
        // Dialogue ducks the music and the ambience for as long as the line shows (as in the HUD).
        this.subtitleTimer = e.duration;
        if (e.speaker === PAYPHONE_SPEAKER) this.cutBell();
        if (e.speaker === COOK) {
          const jo = sim.characters.find(c => !c.removed && c.brain?.elmJob === 'cook' && !c.brain.windowCook);
          if (jo) this.barks?.silence(jo.id);
        }
        void this.dialogue?.say(e.speaker, e.text);
      }),
      on('scream', (e) => {
        this.scream(e.x, e.y, e.z);
        if (Math.random() < 0.5) this.bark('panic', (Math.random() * 0xffff) | 0, e.x, e.y, e.z);
      }),
      // Someone who has jumped out of the car's way has a word for its driver, more often than not.
      on('pedDodge', (e) => {
        if (Math.random() < DODGE_SHOUT) {
          const c = sim.characters.find((c) => c.id === e.who);
          this.bark('dodge', e.who, e.x, e.y, e.z, c && isWoman(c));
        }
      }),
      // One he has walked into on the pavement says so every time (the sim spaces them).
      on('pedBumped', (e) => {
        const c = sim.characters.find((c) => c.id === e.who);
        this.bark('dodge', e.who, e.x, e.y, e.z, c && isWoman(c));
      }),
      on('vehicleEnter', (e) => {
        if (e.character === this.me(sim).character) this.boardSound(e.vehicle, true);
        // The driver pulled out of the car shouts after it (a cabbie has his own lines).
        if (e.jacked) {
          const v = e.vehicle;
          const out = e.victim;
          this.bark(v.kind === 'taxi' ? 'cabbie' : 'jacked', out?.id ?? v.id, v.pos.x, v.pos.y + 1, v.pos.z, out ? isWoman(out) : undefined);
        }
      }),
      on('vehicleExit', (e) => {
        if (e.character === this.me(sim).character) this.boardSound(e.vehicle, false);
      }),
      on('witnessCall', (e) => {
        if (e.started) this.shout('witness', e.caller);
      }),
      on('taxiHail', (e) => {
        // (In the voice of the fare he or she will be: among the hails' voices of his or her sex the id picks the
        // same one as fareOf does among the fares of it.)
        if (e.started || e.missed) this.bark(e.started ? 'hail' : 'hailMissed', e.caller.id, e.x, e.y, e.z, isWoman(e.caller));
      }),
      on('vehicleRammed', (e) => {
        const d = e.vehicle.driver;
        if (d && !d.isPlayer && !e.vehicle.spec.police) this.bark('rammed', d.id, e.vehicle.pos.x, e.vehicle.pos.y + 1, e.vehicle.pos.z, isWoman(d));
      }),
      on('driverShoved', (e) => {
        const d = e.vehicle.driver;
        if (d) this.bark('rammed', d.id, e.vehicle.pos.x, e.vehicle.pos.y + 1, e.vehicle.pos.z, isWoman(d));
      }),
      on('characterKilled', (e) => {
        const v = e.victim;
        if (v.role !== 'cop' && v.role !== 'swat') return;
        const c = nearestCharacter(sim.characters, v.pos.x, v.pos.z, 40, (c) => c !== v && (c.role === 'cop' || c.role === 'swat'));
        if (c) this.shout('officerDown', c);
      }),
      on('wanted', (e) => {
        if (!this.mine(e) || e.level <= e.previous) return;
        const p = this.me(sim).pos();
        const c = nearestCharacter(sim.characters, p.x, p.z, 35, (c) => (c.role === 'cop' || c.role === 'swat') && !c.vehicle);
        if (c) this.shout('freeze', c);
      }),
      on('busted', (e) => {
        if (!this.mine(e)) return;
        const p = this.me(sim).pos();
        const c = nearestCharacter(sim.characters, p.x, p.z, 15, (c) => c.role === 'cop' || c.role === 'swat');
        if (c) this.shout('arrest', c);
      }),
      on('gangWar', (e) => {
        if (e.started) this.bark('turf', (e.x * 31 + e.z) | 0, e.x, 1.6, e.z);
      }),
    );
  }

  setListener(x: number, y: number, z: number, yaw: number): void {
    this.listener.x = x;
    this.listener.y = y;
    this.listener.z = z;
    this.listener.yaw = yaw;
  }

  /** Gain, pan, distance low-pass and distance for a sound at (x, y, z). Returns null when inaudible. */
  private spatial(x: number, y: number, z: number, ref: number, max: number): { gain: number; pan: number; cutoff: number; dist: number } | null {
    const L = this.listener;
    const dx = x - L.x;
    const dy = y - L.y;
    const dz = z - L.z;
    const d = Math.hypot(dx, dy, dz);
    if (!(d <= max)) return null; // also drops NaN positions
    const gain = 1 / (1 + Math.pow(d / ref, 1.6));
    const rx = -Math.cos(L.yaw);
    const rz = Math.sin(L.yaw);
    const hd = Math.hypot(dx, dz) || 1;
    const pan = clamp(((dx * rx + dz * rz) / hd) * 0.8, -1, 1);
    return finite(pan) ? { gain, pan, cutoff: distanceCutoff(d), dist: d } : null;
  }

  /** Entry point of a one-shot: a panner and its distance low-pass into `bus` (world effects by default). */
  private out(pan: number, cutoff: number = OPEN_HZ, bus: AudioNode = this.sfx): AudioNode {
    const ctx = this.ctx!;
    let dest = bus;
    if (finite(cutoff) && cutoff < OPEN_HZ) {
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = withinParam(f.frequency, cutoff);
      f.connect(dest);
      dest = f;
    }
    if (typeof ctx.createStereoPanner === 'function') {
      const p = ctx.createStereoPanner();
      p.pan.value = finite(pan) ? pan : 0;
      p.connect(dest);
      return p;
    }
    return dest;
  }

  /** A gain for a one-shot envelope: silent from creation until its automation starts. */
  private envGain(): GainNode {
    const g = this.ctx!.createGain();
    g.gain.value = 0;
    g.gain.setValueAtTime(0, this.ctx!.currentTime);
    return g;
  }

  /** One sample: sources start this long after their envelope's first event. */
  private get sample(): number {
    return 1 / this.ctx!.sampleRate;
  }

  private noiseBurst(dest: AudioNode, t: number, dur: number, type: BiquadFilterType, freq: number, q: number, gain: number, freqEnd?: number): void {
    if (!(gain > 0)) return;
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    // Loop so a long burst (explosion rumble) can't run off the end of the 2 s buffer from its
    // random start offset; stop() below ends it.
    src.loop = true;
    src.playbackRate.value = 0.8 + Math.random() * 0.4;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.setValueAtTime(freq, t);
    if (freqEnd !== undefined) f.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), t + dur);
    f.Q.value = q;
    const g = this.envGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.002);
    g.gain.exponentialRampToValueAtTime(Math.min(0.0008, gain * 0.05), t + dur);
    g.gain.linearRampToValueAtTime(0, t + dur + 0.02);
    src.connect(f);
    f.connect(g);
    g.connect(dest);
    src.start(t + this.sample, Math.random() * 1.5);
    src.stop(t + dur + 0.05);
  }

  private tone(dest: AudioNode, t: number, type: OscillatorType, f0: number, f1: number, dur: number, gain: number, attack = 0.002): void {
    // The exponential ramp below rejects a zero peak.
    if (!(gain > 0)) return;
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    const g = this.envGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    g.gain.linearRampToValueAtTime(0, t + dur + 0.02);
    o.connect(g);
    g.connect(dest);
    o.start(t + this.sample);
    o.stop(t + dur + 0.05);
  }

  private ready(): boolean {
    return !!this.ctx && this.ctx.state === 'running';
  }

  /** A police radio bark for a dispatch line (rate-limited: one at a time, BARK_MIN_GAP apart). */
  policeBark(text: string): boolean {
    if (!this.ready() || !this.scanner) return false;
    if (!this.scanner.bark(text)) return false;
    this.counters.barks++;
    return true;
  }

  /** Someone in the street shouts (barks.ts); counted in counters.voices. `woman`: whose voice, when it is a person's. */
  private bark(kind: BarkKind, who: number, x: number, y: number, z: number, woman?: boolean): void {
    if (this.ready() && this.barks!.say(kind, who, x, y, z, woman)) this.counters.voices++;
  }

  /** What `c`'s mouth does this moment (lips.ts), into `out`: false when no clip that plays is his. `ridesWith`: the car the player is in. */
  mouthOf(c: Character, ridesWith: Vehicle | null, out: Mouth): boolean {
    if (!this.ready()) return false;
    if (this.barks!.mouth(c.id, out)) return true;
    // Counter staff have a speaking gesture but no story contact or mission dialogue partner.
    const staff = c.shopAct === 3 ? c.brain : null;
    const name = c.brain?.mechanic ? MECHANIC
      : staff?.elmJob === 'cook' ? (staff.windowCook ?? COOK)
      : staff?.kestrel === 'barista' ? BARISTA : speaksAs(c);
    const met = !!c.talk?.speaks && c.talk.to.isPlayer;
    if (c.isPlayer || (!name && !met && !(c.vehicle && c.vehicle === ridesWith))) return false;
    const speaker = this.dialogue!.mouth(out);
    return speaker !== null && (name ? name === speaker : !CONTACTS.some((k) => k.name === speaker));
  }

  /** `c` shouts from where he or she stands, in a voice of his or her own sex (sim/appearance.ts isWoman). */
  private shout(kind: BarkKind, c: Character): void {
    this.bark(kind, c.id, c.pos.x, c.pos.y + 1.6, c.pos.z, isWoman(c));
  }

  /**
   * Twice a second: a cruiser behind the wanted player's car calls on him to pull over, a passer-by he walks up to
   * (no stars, on foot, slowly) says hello, and the hand at the Marina calls a Gull Regatta's boat up on its radio
   * through the countdown.
   */
  private updateBarks(step: number, sim: ViewState): void {
    this.barkScan -= step;
    if (this.barkScan > 0) return;
    this.barkScan = 0.5;
    const me = this.me(sim);
    const pc = me.character;
    if (me.down) return;
    const job = sim.activities.job;
    if (job?.kind === 'regatta' && job.stage === 'countdown') {
      // Over the boat's own radio: the start line is 50 m off the deck, too far to shout. No character in the sim is the
      // hand on duty, so the boat's id picks which of them it is.
      this.bark('marina', job.boat.id, job.boat.pos.x, job.boat.pos.y + 1.2, job.boat.pos.z);
    } else if (pc.vehicle && me.wanted.level > 0) {
      let best: Vehicle | null = null;
      let bd = 45 * 45;
      for (const v of sim.vehicles) {
        if (!v.spec.police || v.destroyed || !v.driver || v === pc.vehicle) continue;
        const d = (v.pos.x - pc.vehicle.pos.x) ** 2 + (v.pos.z - pc.vehicle.pos.z) ** 2;
        if (d < bd) {
          bd = d;
          best = v;
        }
      }
      if (best) this.bark('pullOver', best.id, best.pos.x, best.pos.y + 1.5, best.pos.z, best.driver ? isWoman(best.driver) : undefined);
    } else if (!pc.vehicle && me.wanted.level === 0 && Math.hypot(pc.vel.x, pc.vel.z) < 2.5) {
      const h = hollister(sim);
      const c = nearestCharacter(sim.characters, pc.pos.x, pc.pos.z, 3, (c) => c.role === 'civilian' && c.state === 'normal' && c !== pc);
      if (h && h.alive && Math.hypot(h.pos.x - pc.pos.x, h.pos.z - pc.pos.z) < 6) this.bark('farmer', h.id, h.pos.x, h.pos.y + 1.6, h.pos.z);
      else if (c && c.brain?.elmJob !== 'cook' && c.brain?.elm !== 'coffee') this.shout('greet', c);
    }
    // At three in the morning, by the Bramble family crypt, once a night.
    const crypt = attractionOf(sim.world.layout, 'cemetery').anchors.crypt;
    if (this.whisperDay !== sim.clock.day && whisperDue(sim.clock.hours, Math.hypot(pc.pos.x - crypt.x, pc.pos.z - crypt.z)) && this.ready() && this.barks!.say('whisper', -1, crypt.x, 1.4, crypt.z)) {
      this.whisperDay = sim.clock.day;
      this.counters.voices++;
    }
  }

  /**
   * A gunshot at (x, y, z). `district` (where the shooter stands) picks the echo: a downtown canyon rings on, the open
   * beach hardly at all; without it the shot is dry.
   */
  gunshot(w: WeaponId, x: number, y: number, z: number, player: boolean, district?: string): void {
    if (!this.ready()) return;
    const ctx = this.ctx!;
    const now = ctx.currentTime;
    if (player) {
      // A shotgun reports nine pellets in the same frame: one trigger pull, one bang.
      if (this.playerShotFrame.get(w) === this.frame) return;
      this.playerShotFrame.set(w, this.frame);
    } else if (now - (this.lastShot.get(w) ?? -Infinity) < 0.04) {
      // Rate-limit overlapping shots of the same weapon (SMG crowds, NPC shotgun pellets).
      return;
    }
    this.lastShot.set(w, now);
    const s = this.spatial(x, y, z, 14, 260);
    if (!s) return;
    // The player's own shots from a car ring inside it, not through the in-car muffling.
    const dry = this.out(s.pan, s.cutoff, player && this.inVehicle ? this.vehicleBus : this.sfx);
    const out = ctx.createGain();
    out.connect(dry);
    const g = s.gain * (player ? 1 : 0.8);
    // Far shots are mostly echo: the send rises as the direct sound falls with distance.
    if (district !== undefined && this.echo?.send(out, district, clamp(1 / Math.sqrt(Math.max(0.05, s.gain)), 1, 2.5))) this.counters.echoes++;
    const t = now + 0.005;
    this.counters.gunshots++;
    switch (w) {
      // Every report opens with the muzzle blast's crack: a few milliseconds of bright noise.
      case 'pistol':
        this.noiseBurst(out, t, 0.16, 'lowpass', 4200, 0.7, 0.9 * g, 900);
        this.noiseBurst(out, t, 0.025, 'highpass', 2400, 0.7, 0.5 * g);
        this.tone(out, t, 'sine', 160, 50, 0.12, 0.5 * g);
        break;
      case 'smg':
        this.noiseBurst(out, t, 0.09, 'lowpass', 5200, 0.6, 0.75 * g, 1200);
        this.noiseBurst(out, t, 0.018, 'highpass', 2800, 0.7, 0.4 * g);
        this.tone(out, t, 'sine', 180, 60, 0.07, 0.35 * g);
        break;
      case 'shotgun':
        this.noiseBurst(out, t, 0.42, 'lowpass', 2600, 0.6, 1.1 * g, 300);
        this.noiseBurst(out, t, 0.035, 'highpass', 1800, 0.7, 0.6 * g);
        this.tone(out, t, 'sine', 110, 38, 0.3, 0.8 * g);
        break;
      case 'sniper':
        // A heavier crack than the rifle's, with a longer, deeper boom under it.
        this.noiseBurst(out, t, 0.24, 'lowpass', 5600, 0.6, 1.05 * g, 900);
        this.noiseBurst(out, t, 0.04, 'highpass', 3400, 0.7, 0.6 * g);
        this.tone(out, t, 'sine', 125, 36, 0.2, 0.75 * g);
        break;
      case 'rocket':
        this.noiseBurst(out, t, 0.9, 'bandpass', 600, 1.2, 0.8 * g, 2400);
        this.tone(out, t, 'sine', 90, 40, 0.25, 0.7 * g);
        break;
      case 'rifle':
      default:
        // Also the report of any gun without its own, so a fired gun is never silent.
        this.noiseBurst(out, t, 0.14, 'lowpass', 6000, 0.6, 0.85 * g, 1400);
        this.noiseBurst(out, t, 0.03, 'highpass', 3000, 0.7, 0.4 * g);
        this.tone(out, t, 'sine', 150, 45, 0.1, 0.5 * g);
        break;
    }
  }

  explosion(x: number, y: number, z: number, radius: number): void {
    if (!this.ready()) return;
    const s = this.spatial(x, y, z, 30, 700);
    if (!s) return;
    if (s.dist <= EXPLOSION_DUCK_RANGE) {
      this.explosionDist = Math.min(this.explosionTimer > 0 ? this.explosionDist : Infinity, s.dist);
      this.explosionTimer = EXPLOSION_HOLD;
    }
    const out = this.out(s.pan, s.cutoff);
    // Far blasts arrive late: sound covers 343 m/s.
    const delay = s.dist > 80 ? Math.min(0.8, s.dist / 343) : 0;
    const t = this.ctx!.currentTime + 0.01 + delay;
    const k = clamp(radius / 7.5, 0.5, 1.4) * s.gain;
    // The crack of the blast front, the fireball's roar, and a low rumble that rolls on for seconds.
    this.noiseBurst(out, t, 0.06, 'highpass', 800, 0.6, 0.9 * k);
    this.noiseBurst(out, t, 1.6, 'lowpass', 2200, 0.5, 1.4 * k, 120);
    this.noiseBurst(out, t, 0.25, 'highpass', 1500, 0.5, 0.6 * k);
    this.noiseBurst(out, t + 0.03, 3.2, 'lowpass', 220, 0.7, 0.9 * k, 50);
    this.tone(out, t, 'sine', 70, 28, 1.2, 1.2 * k, 0.005);
    // Debris pattering down, close by only: short bright ticks thinning out over a second and a half.
    if (s.dist < 120) {
      for (let i = 0; i < 9; i++) {
        const dt = 0.15 + Math.pow(Math.random(), 1.6) * 1.4;
        this.noiseBurst(out, t + dt, 0.015 + Math.random() * 0.03, 'bandpass', 1400 + Math.random() * 3000, 2, 0.22 * k * (1 - dt / 1.8));
      }
    }
  }

  /** A firework's whistle on its way up, the thump of its burst when the sound gets here, and the crackle after it. */
  private firework(e: SimEvents['firework']): void {
    if (!this.ready()) return;
    const t = this.ctx!.currentTime + 0.01;
    const up = this.spatial(e.x, e.y, e.z, 25, 260);
    if (up) {
      const out = this.out(up.pan, up.cutoff);
      this.noiseBurst(out, t, e.flight, 'bandpass', 1500, 1.2, 0.3 * up.gain, 3800);
      this.tone(out, t, 'sine', 950 + 400 * e.size, 2300 + 500 * Math.random(), e.flight, 0.07 * up.gain, 0.05);
    }
    const s = this.spatial(e.tx, e.ty, e.tz, 45, 700);
    if (!s) return;
    const out = this.out(s.pan, s.cutoff);
    const b = t + e.flight + s.dist / 343;
    const k = s.gain * (0.45 + 0.55 * e.size);
    this.noiseBurst(out, b, 0.05, 'highpass', 900, 0.6, 0.5 * k);
    this.noiseBurst(out, b, 0.55, 'lowpass', 1100, 0.6, 0.95 * k, 90);
    this.tone(out, b, 'sine', 120, 42, 0.5, 0.8 * k, 0.004);
    for (let i = 0; i < 10; i++) this.noiseBurst(out, b + 0.55 + Math.random() * 0.75, 0.018, 'highpass', 2600 + Math.random() * 2600, 0.8, 0.22 * k);
  }

  /**
   * A collision at (x, y, z); `own` is one of the player's car, which plays on the vehicle bus; `metal`: with another
   * vehicle, else with stone or a building, which does not ring.
   */
  impact(x: number, y: number, z: number, strength: number, own = false, metal = true): void {
    if (!this.ready() || strength < 2.2) return;
    const s = this.spatial(x, y, z, 12, 160);
    if (!s) return;
    const out = this.out(s.pan, s.cutoff, own ? this.vehicleBus : this.sfx);
    const t = this.ctx!.currentTime + 0.005;
    const k = clamp(strength / 14, 0.15, 1) * s.gain;
    // The body's thud, then sheet metal crumpling: a few short grains of noise, each in its own band.
    // Both grow with the square of the hit, so a nudge stays a knock and a crash lands.
    const k2 = k * clamp(strength / 14, 0.15, 1);
    this.tone(out, t, 'sine', 95, 42, 0.16 + k * 0.1, 0.7 * k2, 0.003);
    this.noiseBurst(out, t, 0.12 + k * 0.2, 'bandpass', 700 + Math.random() * 400, 0.9, 0.8 * k, 200);
    const grains = 2 + Math.round(3 * k);
    for (let i = 0; i < grains; i++) {
      this.noiseBurst(out, t + Math.random() * 0.07, 0.03 + Math.random() * 0.06, 'bandpass', 500 + Math.random() * 2200, 1.6, 0.5 * k2);
    }
    if (strength > 9) {
      // A crash at speed: a long low blow under it, and the body going on crumpling for a moment.
      const big = clamp((strength - 9) / 9, 0.25, 1) * s.gain;
      this.tone(out, t, 'sine', 62, 27, 0.32 + 0.2 * big, 0.85 * big, 0.004);
      this.noiseBurst(out, t + 0.02, 0.3 + 0.25 * big, 'lowpass', 900, 0.7, 0.6 * big, 140);
      for (let i = 0; i < 5; i++) this.noiseBurst(out, t + 0.06 + Math.random() * 0.4, 0.04 + Math.random() * 0.08, 'bandpass', 300 + Math.random() * 1400, 2, 0.4 * big);
    }
    if (!metal) {
      // Stone: a dry crack and a dull slap, and grit falling.
      this.noiseBurst(out, t, 0.045, 'highpass', 1500, 0.7, 0.7 * k2);
      this.noiseBurst(out, t, 0.16, 'lowpass', 520, 0.8, 0.9 * k2, 160);
      for (let i = Math.round(5 * k); i > 0; i--) this.noiseBurst(out, t + 0.08 + Math.random() * 0.45, 0.015 + Math.random() * 0.02, 'bandpass', 1400 + Math.random() * 1800, 1.5, 0.16 * k2);
    }
    if (strength > 4.5) {
      // Bumpers and lamp housings: hard plastic cracks in a few dry snaps, hollower than metal.
      const snaps = 1 + Math.round(3 * clamp((strength - 4.5) / 9, 0, 1));
      for (let i = 0; i < snaps; i++) {
        const at = t + 0.004 + Math.random() * 0.09;
        this.noiseBurst(out, at, 0.012 + Math.random() * 0.012, 'bandpass', 1500 + Math.random() * 1400, 1.1, 0.55 * k);
        this.tone(out, at, 'triangle', 310 + Math.random() * 190, 150, 0.035, 0.16 * k, 0.001);
      }
    }
    if (strength > 8 && metal) {
      // A panel rings at a few inharmonic modes (a struck plate, not a note).
      const f = 380 + Math.random() * 260;
      for (const [m, a] of PANEL_MODES) this.noiseBurst(out, t, 0.25 + 0.2 * k, 'bandpass', f * m, 28, a * k);
    }
    // A hard hit breaks glass: a bright burst as the pane goes, then crumbs tinkling down on the road, more of them the harder.
    if (strength > 9) {
      const pane = clamp((strength - 9) / 8, 0.2, 1) * s.gain;
      this.noiseBurst(out, t + 0.015, 0.09 + 0.08 * pane, 'highpass', 4200, 0.7, 0.45 * pane, 6500);
      for (let n = 5 + Math.round(11 * pane); n > 0; n--) {
        const late = Math.random();
        this.noiseBurst(out, t + 0.03 + 0.75 * late * late, 0.008 + Math.random() * 0.022, 'bandpass', 3200 + Math.random() * 5200, 9, 0.32 * pane * (1 - 0.6 * late));
      }
    }
  }

  /** A part knocked off a car meets the road, or a wheel meets it, at `speed` m/s: `sheet` metal clangs, a bumper clatters. */
  partKnock(x: number, y: number, z: number, speed: number, sheet: boolean): void {
    if (!this.ready() || this.ctx!.currentTime - this.partAt < 0.05) return;
    const s = this.spatial(x, y, z, 7, 70);
    if (!s) return;
    this.partAt = this.ctx!.currentTime;
    const out = this.out(s.pan, s.cutoff);
    const t = this.partAt + 0.003;
    const k = clamp(speed / 8, 0.12, 1) * s.gain;
    this.noiseBurst(out, t, 0.03, 'bandpass', sheet ? 1900 : 1100, 1, 0.5 * k, 500);
    if (sheet) {
      const f = 300 + Math.random() * 180;
      for (const [m, a] of PANEL_MODES) this.noiseBurst(out, t, 0.18 + 0.2 * k, 'bandpass', f * m, 26, 0.8 * a * k);
    } else this.tone(out, t, 'triangle', 260 + Math.random() * 120, 120, 0.05, 0.25 * k, 0.001);
  }

  /**
   * Metal grinding along a wall or another car at (x, y, z), sliding at `speed` (m/s): a short band-passed noise burst
   * whose loudness and pitch rise with the speed, and a faint metallic ring over it. The sim reports a grinding vehicle
   * up to 15 times a second, so a long scrape is a run of overlapping bursts. `own`: the player's car (vehicle bus); `metal`:
   * along another vehicle, which squeals; stone grates.
   */
  scrape(x: number, y: number, z: number, speed: number, own = false, metal = false): void {
    if (!this.ready() || !(speed > 0)) return;
    const s = this.spatial(x, y, z, 10, 120);
    if (!s) return;
    const out = this.out(s.pan, s.cutoff, own ? this.vehicleBus : this.sfx);
    const t = this.ctx!.currentTime + 0.003;
    // Scrapes start at 4 m/s: quiet and low there, full and bright from 20 m/s.
    const k = clamp((speed - 2) / 18, 0.15, 1) * s.gain;
    const hz = 800 + 85 * Math.min(speed, 36);
    this.noiseBurst(out, t, 0.11, 'bandpass', hz * (0.9 + Math.random() * 0.2), 3, 0.55 * k, hz * 0.75);
    // The metal rings in a narrow band that lands somewhere new every burst, so a long grind never repeats a chirp.
    this.noiseBurst(out, t, 0.1, 'bandpass', hz * (1.8 + Math.random() * 1.2), 20, (metal ? 0.42 : 0.16) * k);
    if (!metal) this.noiseBurst(out, t, 0.12, 'bandpass', 420 + Math.random() * 260, 0.8, 0.4 * k);
    this.counters.scrapes++;
  }

  punch(x: number, y: number, z: number, hit: boolean): void {
    if (!this.ready()) return;
    const s = this.spatial(x, y, z, 6, 50);
    if (!s) return;
    const out = this.out(s.pan, s.cutoff);
    const t = this.ctx!.currentTime;
    if (hit) {
      this.tone(out, t, 'sine', 140, 55, 0.12, 0.9 * s.gain);
      this.noiseBurst(out, t, 0.07, 'lowpass', 1800, 0.6, 0.6 * s.gain);
    } else {
      this.noiseBurst(out, t, 0.12, 'bandpass', 900, 0.8, 0.25 * s.gain, 2400);
    }
  }

  /** A streetcar's bell: two strokes. */
  private gong(v: Vehicle, own = false): void {
    if (!this.ready()) return;
    const s = own ? { gain: 1, pan: 0, cutoff: 20000 } : this.spatial(v.pos.x, v.pos.y, v.pos.z, 18, 170);
    if (s) strikeBell(this.ctx!, this.out(s.pan, s.cutoff), this.ctx!.currentTime + 0.005, 0.16 * s.gain, () => this.envGain());
  }

  /** An AI driver's horn tap (the player's own horn is the continuous voice in updateHorn). */
  horn(x: number, y: number, z: number, police: boolean): void {
    if (!this.ready() || police) return;
    const s = this.spatial(x, y, z, 14, 140);
    if (!s) return;
    const ctx = this.ctx!;
    const out = this.out(s.pan, s.cutoff);
    const t = ctx.currentTime;
    for (const f of DEFAULT_HORN) {
      const o = ctx.createOscillator();
      o.type = 'square';
      o.frequency.value = f;
      const filt = ctx.createBiquadFilter();
      filt.type = 'lowpass';
      filt.frequency.value = 1800;
      const g = this.envGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.18 * s.gain, t + 0.02);
      g.gain.setValueAtTime(0.18 * s.gain, t + 0.38);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.45);
      g.gain.linearRampToValueAtTime(0, t + 0.47);
      o.connect(filt);
      filt.connect(g);
      g.connect(out);
      o.start(t + this.sample);
      o.stop(t + 0.5);
    }
  }

  private swimmerSounds(): SwimmerSounds {
    return this.swimmers ??= new SwimmerSounds(this.ctx!,
      (x, y, z, ref, max) => this.spatial(x, y, z, ref, max),
      (pan, cutoff) => this.out(pan, cutoff), this.nodes);
  }

  swimContact(id: number, kind: Stroke, x: number, y: number, z: number, strength: number): void {
    if (!this.ready() || this.paused || !this.volumes.master || !this.volumes.sfx) return;
    this.swimmerSounds().touch(id, kind, x, y, z, strength);
  }

  splash(x: number, y: number, z: number, big: boolean): void {
    if (!this.ready()) return;
    const s = this.spatial(x, y, z, 12, 140);
    if (!s) return;
    this.swimmerSounds().splash(x, z, big);
    this.noiseBurst(this.out(s.pan, s.cutoff), this.ctx!.currentTime, big ? 1.1 : 0.5, 'lowpass', 1800, 0.5, (big ? 1 : 0.5) * s.gain, 300);
  }

  thud(k: number): void {
    if (!this.ready()) return;
    const t = this.ctx!.currentTime;
    this.noiseBurst(this.sfx, t, 0.2, 'lowpass', 900, 0.6, 0.4 * k, 200);
  }

  private stopGenerator(switchedOff = false): void {
    if (!this.generator) return;
    this.glide.forget(this.generator.volume);
    this.glide.forget(this.generator.pan);
    this.generator.stop(this.ctx!.currentTime, switchedOff);
    this.generator = undefined;
  }

  /** Load comes off the socket. The pawl runs over the teeth faster at mid stroke. */
  private ratchet({ x, y, z }: SimEvents['ratchet']): void {
    if (!this.ready()) return;
    const s = this.spatial(x, y, z, 4, 17);
    if (!s) return;
    const out = this.out(s.pan, s.cutoff);
    const t = this.ctx!.currentTime;
    this.noiseBurst(out, t, 0.048, 'bandpass', 1430, 1.1, 0.38 * s.gain, 740);
    this.tone(out, t, 'sine', 642, 574, 0.082, 0.078 * s.gain);
    for (const delay of [0.044, 0.102, 0.144, 0.18, 0.219, 0.268]) {
      const click = t + delay;
      this.noiseBurst(out, click, 0.019, 'bandpass', 4530, 1.8, 0.18 * s.gain, 3060);
      this.tone(out, click, 'sine', 2360, 1820, 0.024, 0.033 * s.gain, 0.0006);
    }
  }

  private stillhousePower({ wheel, latch, y }: SimEvents['stillhousePower']): void {
    if (!this.ready()) return;
    const t = this.ctx!.currentTime;
    const arm = this.spatial(wheel.x, y, wheel.z, 3, 16);
    if (arm) {
      const out = this.out(arm.pan, arm.cutoff);
      this.noiseBurst(out, t, 0.6, 'bandpass', 780, 2.1, 0.21 * arm.gain, 2600);
      for (const dt of [0.08, 0.16, 0.23, 0.29, 0.35, 0.42, 0.51, 0.64]) {
        this.noiseBurst(out, t + dt, 0.043, 'bandpass', 3170, 1.45, 0.19 * arm.gain, 820);
        this.tone(out, t + dt, 'sine', 740, 550, 0.061, 0.041 * arm.gain);
      }
    }
    // Give away which side of the chamber to check next, even when it is off screen.
    const lock = this.spatial(latch.x, y, latch.z, 8, 24);
    if (lock) {
      const out = this.out(lock.pan, lock.cutoff);
      this.noiseBurst(out, t + 0.77, 0.073, 'highpass', 2480, 0.8, 0.13 * lock.gain);
      this.tone(out, t + 0.84, 'sine', 287, 113, 0.24, 0.18 * lock.gain);
      this.noiseBurst(out, t + 0.84, 0.23, 'bandpass', 1630, 2.4, 0.29 * lock.gain, 705);
    }
  }

  private generatorCut({ x, y, z }: SimEvents['generatorCut']): void {
    if (!this.ready()) return;
    const now = this.ctx!.currentTime;
    this.stopGenerator(true);
    const s = this.spatial(x, y, z, 5, 38);
    if (!s) return;
    // The handle takes up the slack, hits its stop, then the contactor drops.
    const out = this.out(s.pan, s.cutoff);
    this.noiseBurst(out, now + 0.12, 0.083, 'bandpass', 2500, 1.4, 0.14 * s.gain, 814);
    this.noiseBurst(out, now + 0.295, 0.13, 'bandpass', 1240, 0.83, 0.61 * s.gain, 379);
    this.tone(out, now + 0.296, 'sine', 248, 118, 0.42, 0.23 * s.gain);
    this.tone(out, now + 0.297, 'sine', 786, 650, 0.27, 0.085 * s.gain);
    this.noiseBurst(out, now + 0.361, 0.071, 'highpass', 1890, 0.65, 0.098 * s.gain);
  }

  /** A single steam pipe. Its odd partials catch as the valve opens and fall away into the hiss. */
  private steamWhistle(): void {
    const { x, z, whistle } = STEAM_CLOCK;
    const s = this.spatial(x, CURB_H + whistle, z, 10, 56);
    if (!s) return;
    const ctx = this.ctx!, out = this.out(s.pan, s.cutoff);
    const t = ctx.currentTime + this.sample + s.dist / 343;
    this.noiseBurst(out, t, 1.4, 'bandpass', 2340, 0.78, 0.24 * s.gain, 1180);
    for (const [hz, level] of [[423, 0.094], [1269, 0.016], [2117, 0.005]] as const) {
      const pipe = ctx.createOscillator(), env = this.envGain();
      pipe.frequency.setValueAtTime(0.89 * hz, t);
      pipe.frequency.exponentialRampToValueAtTime(hz, t + 0.15);
      pipe.frequency.exponentialRampToValueAtTime(1.003 * hz, t + 0.57);
      pipe.frequency.exponentialRampToValueAtTime(0.918 * hz, t + 0.89);
      env.gain.setValueAtTime(0, t);
      env.gain.linearRampToValueAtTime(level * s.gain, t + 0.14);
      env.gain.linearRampToValueAtTime(level * s.gain * 0.75, t + 0.56);
      env.gain.exponentialRampToValueAtTime(0.0001, t + 0.97);
      pipe.connect(env).connect(out);
      pipe.start(t + this.sample);
      pipe.stop(t + 1);
    }
  }

  /** A close bronze strike and the deep whistle that answers from out on the water. */
  private ferrySignal({ kind, x, y, z }: SimEvents['ferrySignal']): void {
    if (!this.ready()) return;
    const bell = kind === 'bell';
    const s = this.spatial(x, y, z, bell ? 6 : 87, bell ? 130 : 420);
    if (!s) return;
    const ctx = this.ctx!, out = this.out(s.pan, s.cutoff);
    const t = ctx.currentTime + this.sample + (bell ? 0.17 : s.dist / 343);
    if (bell) {
      this.noiseBurst(out, t, 0.076, 'bandpass', 1690, 0.8, 0.17 * s.gain);
      // Pairs of slightly split modes beat together in the long tail.
      for (const [hz, gain, length] of [
        [316, 0.055, 4.9], [639, 0.082, 4.3], [642, 0.056, 4.6],
        [775, 0.043, 2.5], [985, 0.029, 2.7], [1317, 0.068, 1.6],
        [1324, 0.025, 1.4], [1882, 0.052, 0.94], [2706, 0.03, 0.54],
      ] as const) this.tone(out, t, 'sine', hz, hz, length, gain * s.gain);
      return;
    }
    // Air pressure builds, holds for two seconds and drops away. A quieter
    // reflection follows from the bluffs behind the other side of the inlet.
    for (const [delay, level] of [[0, 1], [0.73, 0.19]] as const) {
      const at = t + delay;
      this.noiseBurst(out, at, 1.7, 'bandpass', 315, 1.8, 0.16 * level * s.gain);
      for (const [hz, gain] of [[109, 0.2], [164.5, 0.12], [218, 0.075], [327, 0.06], [436, 0.036], [654, 0.024]] as const) {
        const v = gain * level * s.gain;
        const o = ctx.createOscillator(), env = this.envGain();
        o.frequency.setValueAtTime(hz * 0.941, at);
        o.frequency.exponentialRampToValueAtTime(hz, at + 0.18);
        o.frequency.exponentialRampToValueAtTime(hz * 0.989, at + 1.84);
        o.frequency.exponentialRampToValueAtTime(hz * 0.93, at + 2.18);
        env.gain.setValueAtTime(0, at);
        env.gain.linearRampToValueAtTime(v, at + 0.18);
        env.gain.linearRampToValueAtTime(v * 0.77, at + 1.8);
        env.gain.exponentialRampToValueAtTime(0.0001, at + 2.7);
        o.connect(env).connect(out);
        o.start(at + this.sample);
        o.stop(at + 2.73);
      }
    }
  }

  /**
   * A payphone's bell: two struck in turn sixteen times a second for a second and a half, each strike a thin ring that dies
   * in a few hundredths of a second, so that it rattles like an old telephone's. It carries across the fields.
   */
  private payphoneRing(x: number, y: number, z: number): void {
    if (!this.ready()) return;
    const s = this.spatial(x, y, z, 8, 220);
    if (!s) return;
    const ctx = this.ctx!;
    const out = this.out(s.pan, s.cutoff);
    const t = ctx.currentTime + this.sample;
    const len = 1.5;
    const strikes = Math.round(len * 16);
    const cut = ctx.createGain();
    cut.connect(out);
    const bell = { oscillators: [] as OscillatorNode[], cut };
    this.bell = bell;
    for (const [hz, parity] of [[1180, 0], [1490, 1]] as const) {
      const o = ctx.createOscillator();
      o.type = 'triangle';
      o.frequency.value = withinParam(o.frequency, hz);
      const g = this.envGain();
      for (let k = parity; k < strikes; k += 2) {
        const at = t + k / 16;
        g.gain.setValueAtTime(0.0001, at);
        g.gain.linearRampToValueAtTime(0.32 * s.gain, at + 0.004);
        g.gain.exponentialRampToValueAtTime(0.0001, at + 0.07);
      }
      g.gain.linearRampToValueAtTime(0, t + len + 0.02);
      o.connect(g);
      g.connect(cut);
      o.start(t);
      o.stop(t + len + 0.05);
      bell.oscillators.push(o);
    }
  }

  private alarms: Array<{ x: number; y: number; z: number; next: number; until: number }> = [];

  /** The alarms that ring now, half a second of bell at a time from where each hangs: an electric gong struck 22 times a second. */
  private ringAlarms(t: number): void {
    if (!this.alarms.length) return;
    this.alarms = this.alarms.filter((a) => a.until > t);
    for (const a of this.alarms) {
      if (a.next > t + 0.15) continue;
      const at = Math.max(a.next, t);
      a.next = at + 0.5;
      const s = this.spatial(a.x, a.y, a.z, 9, 160);
      if (!s) continue;
      const out = this.out(s.pan, s.cutoff);
      for (let k = 0; k < 11; k++) {
        for (const [hz, g] of [[1960, 0.11], [2790, 0.07], [4130, 0.035]] as const) this.tone(out, at + k / 22, 'sine', hz, hz * 0.998, 0.09, g * s.gain);
      }
    }
  }

  private shopSound(x: number, y: number, z: number, kind: 'bell' | 'till'): void {
    if (!this.ready()) return;
    const s = this.spatial(x, y, z, 4, 30);
    if (!s) return;
    const out = this.out(s.pan, s.cutoff);
    const t = this.ctx!.currentTime + this.sample;
    if (kind === 'bell') {
      for (const [at, hz] of [[0, 2350], [0.09, 2790], [0.21, 2350]] as const) for (const [m, g] of [[1, 0.09], [2.7, 0.03]] as const) this.tone(out, t + at, 'sine', hz * m, hz * m, 0.5, g * s.gain);
      return;
    }
    this.tone(out, t, 'sine', 3100, 3100, 0.7, 0.1 * s.gain);
    this.noiseBurst(out, t + 0.03, 0.16, 'bandpass', 1500, 0.8, 0.22 * s.gain, 500);
  }

  /** The bell stops (the phone is answered and the stranger speaks): the shared gain let down in a few milliseconds, so that the cut does not click. */
  private cutBell(): void {
    if (!this.bell) return;
    const t = this.ctx!.currentTime;
    this.bell.cut.gain.setTargetAtTime(0, t, 0.004);
    for (const o of this.bell.oscillators) o.stop(t + 0.03);
    this.bell = null;
  }

  /**
   * A cow mooing where she stands (a tipped one, indignant; the first up at dawn): a low sawtooth swelling and sagging
   * through an "oo" and an "ah", `k` her loudness.
   */
  private moo(x: number, y: number, z: number, k: number): void {
    if (!this.ready()) return;
    const s = this.spatial(x, y, z, 10, 140);
    if (!s) return;
    const ctx = this.ctx!;
    const out = this.out(s.pan, s.cutoff);
    const t = ctx.currentTime;
    const len = 1.4;
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(115, t);
    o.frequency.linearRampToValueAtTime(150, t + 0.45);
    o.frequency.linearRampToValueAtTime(95, t + len);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(350, t);
    bp.frequency.linearRampToValueAtTime(700, t + 0.5);
    bp.frequency.linearRampToValueAtTime(320, t + len);
    bp.Q.value = 1.8;
    const g = this.envGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.5 * k * s.gain, t + 0.12);
    g.gain.setValueAtTime(0.5 * k * s.gain, t + 0.9);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    g.gain.linearRampToValueAtTime(0, t + len + 0.02);
    o.connect(bp);
    bp.connect(g);
    g.connect(out);
    o.start(t + this.sample);
    o.stop(t + len + 0.05);
  }

  /** Dry fracture over the car's own impact, then fibres tearing in quick, uneven succession. */
  private treeSnap(x: number, y: number, z: number, scale: number, car: Vehicle | null): void {
    if (!this.ready() || this.paused || !this.volumes.master || !this.volumes.sfx) return;
    const s = this.spatial(x, y, z, 13, 120);
    if (!s) return;
    // A trunk against the bumper transmits the crack through the car. The falling crown and
    // other trees outside the cabin still pass through the windows' low-pass filter.
    const contact = car && Math.hypot(car.pos.x - x, car.pos.z - z) <= car.spec.length * 0.5 + 1;
    const out = this.out(s.pan, s.cutoff, contact ? this.vehicleBus : this.sfx);
    const t = this.ctx!.currentTime + 0.003;
    const k = s.gain;
    const pitch = (0.9 + Math.random() * 0.2) / clamp(scale, 0.75, 1.5);
    this.tone(out, t, 'triangle', 265 * pitch, 98 * pitch, 0.12, 0.22 * k);
    this.noiseBurst(out, t, 0.12, 'bandpass', 2250 * pitch, 1.4, 0.66 * k, 620);
    this.noiseBurst(out, t + 0.018, 0.18, 'bandpass', 640 * pitch, 3.8, 0.63 * k, 350);
    this.noiseBurst(out, t + 0.054, 0.42, 'bandpass', 430 * pitch, 4, 0.52 * k, 120);
    for (let i = 1; i <= 4; i++) {
      const at = t + 0.013 * i * i + 0.012 * Math.random();
      this.noiseBurst(out, at, 0.05 + 0.04 * Math.random(), 'bandpass', 1900 + 2300 * Math.random(), 1.6, (0.5 - 0.08 * i) * k, 850);
    }
  }

  /** At the crown's actual landing, heard from where the listener has driven by then. */
  treeLanding(x: number, y: number, z: number, scale: number): void {
    if (!this.ready() || this.paused || !this.volumes.master || !this.volumes.sfx) return;
    const s = this.spatial(x, y, z, 16, 140);
    if (!s) return;
    const out = this.out(s.pan, s.cutoff);
    const t = this.ctx!.currentTime + 0.003;
    const k = s.gain * clamp(scale, 0.7, 1.25);
    this.tone(out, t, 'sine', 101, 38, 0.32, 0.29 * k, 0.008);
    this.noiseBurst(out, t, 0.52, 'lowpass', 720, 0.7, 0.62 * k, 140);
    this.noiseBurst(out, t + 0.014, 0.06, 'bandpass', 2700, 1.4, 0.26 * k, 800);
    this.noiseBurst(out, t + 0.03, 0.55, 'bandpass', 3200, 0.8, 0.15 * k, 1150);
    this.noiseBurst(out, t + 0.09, 0.09, 'bandpass', 2200, 1.8, 0.17 * k, 670);
    this.noiseBurst(out, t + 0.13, 0.36, 'bandpass', 880, 1.5, 0.23 * k, 370);
    this.noiseBurst(out, t + 0.23, 0.62, 'bandpass', 2600, 0.7, 0.088 * k, 940);
  }

  /** Stalks swept down: a dry, bright swish of leaves where corn falls. */
  private rustle(x: number, y: number, z: number): void {
    if (!this.ready()) return;
    const s = this.spatial(x, y, z, 6, 60);
    if (!s) return;
    const t = this.ctx!.currentTime;
    const out = this.out(s.pan, s.cutoff);
    this.noiseBurst(out, t, 0.32, 'bandpass', 3600, 0.8, 0.22 * s.gain, 1800);
    this.noiseBurst(out, t + 0.05, 0.22, 'highpass', 5200, 0.7, 0.1 * s.gain);
  }

  /**
   * A scream: a strained voice whose pitch jumps up and sags with a 6-7 Hz vibrato, and the breath under it,
   * both through the formants of an open "ah".
   */
  scream(x: number, y: number, z: number): void {
    if (!this.ready()) return;
    const s = this.spatial(x, y, z, 8, 70);
    if (!s) return;
    const ctx = this.ctx!;
    const out = this.out(s.pan, s.cutoff);
    const t = ctx.currentTime;
    const end = t + 0.7;
    const envelope = (peak: number) => {
      const g = this.envGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(peak, t + 0.04);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.65);
      g.gain.linearRampToValueAtTime(0, t + 0.67);
      return g;
    };
    const voice = envelope(SCREAM_LEVEL * s.gain);
    const air = envelope(0.25 * SCREAM_LEVEL * s.gain);
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    const base = 520 + Math.random() * 300;
    const vib = 6 + Math.random();
    for (let i = 0; i <= 26; i++) {
      const u = i * 0.025;
      const contour = u < 0.15 ? 1 + 0.35 * (u / 0.15) : 1.35 - 0.55 * Math.min(1, (u - 0.15) / 0.45);
      const f = base * contour * (1 + 0.03 * Math.sin(2 * Math.PI * vib * u));
      if (i === 0) o.frequency.setValueAtTime(f, t);
      else o.frequency.linearRampToValueAtTime(f, t + u);
    }
    const breath = ctx.createBufferSource();
    breath.buffer = this.noise;
    breath.loop = true;
    o.connect(voice);
    breath.connect(air);
    for (const [hz, q, level] of SCREAM_FORMANTS) {
      const f = ctx.createBiquadFilter();
      f.type = 'bandpass';
      f.frequency.value = hz;
      f.Q.value = q;
      const fg = ctx.createGain();
      fg.gain.value = level;
      voice.connect(f);
      air.connect(f);
      f.connect(fg);
      fg.connect(out);
    }
    o.start(t + this.sample);
    breath.start(t + this.sample, Math.random() * 1.5);
    o.stop(end);
    breath.stop(end);
  }

  /**
   * Confirms a hit by the player on the UI bus with a 2.2 kHz tick.
   * A kill adds a 90 Hz thump, a headshot a 3-5 kHz crack.
   */
  hitConfirm(kind: HitConfirm): void {
    if (!this.ready()) return;
    const t = this.ctx!.currentTime + 0.005;
    const d = this.uiBus;
    this.tone(d, t, 'square', 2200, 2150, 0.025, 0.07, 0.001);
    if (kind === 'kill') this.tone(d, t, 'sine', 90, 55, 0.12, 0.5, 0.004);
    else if (kind === 'head') this.noiseBurst(d, t, 0.04, 'bandpass', 4000, 2, 0.35);
  }

  reloadClick(): void {
    if (!this.ready()) return;
    const t = this.ctx!.currentTime;
    this.noiseBurst(this.sfx, t, 0.04, 'highpass', 3000, 1, 0.3);
    this.noiseBurst(this.sfx, t + 0.25, 0.05, 'highpass', 2500, 1, 0.35);
  }

  /** The headlight switch: a short, quiet click, a little higher going on than off. */
  switchClick(on: boolean): void {
    if (!this.ready()) return;
    const t = this.ctx!.currentTime + 0.005;
    const d = this.uiBus;
    this.tone(d, t, 'sine', on ? 1500 : 1100, on ? 1450 : 1050, 0.03, 0.05, 0.002);
    this.noiseBurst(d, t, 0.015, 'highpass', 3500, 1, 0.1);
    this.counters.switchClicks++;
  }

  private boardSound(v: Vehicle, entering: boolean): void {
    if (v.kind !== 'dinghy' && v.kind !== 'speedboat') return this.doorThunk(v);
    if (!this.ready() || this.paused || !this.volumes.master || !this.volumes.sfx || v.destroyed) return;
    this.swimmerSounds().board(v.kind, v.pos.x, v.pos.y + 0.5, v.pos.z, entering);
  }

  /** A bus exhales at the front entrance, then the rubber seals meet with a double knock. */
  busEntrance(v: Vehicle, cue: 'open' | 'close' | 'latch' | 'tread' | 'kerb'): void {
    if (!this.ready() || this.paused || !this.volumes.master || !this.volumes.sfx) return;
    const sin = Math.sin(v.heading), cos = Math.cos(v.heading);
    const across = cue === 'kerb' ? -2.12 : -v.halfW;
    const x = v.pos.x + across * cos + BUS_DOOR.z * sin;
    const z = v.pos.z - across * sin + BUS_DOOR.z * cos;
    const s = this.spatial(x, v.pos.y + 0.46, z, 5, 38);
    if (!s) return;
    const out = this.out(s.pan, s.cutoff);
    const t = this.ctx!.currentTime + 0.005;
    const g = s.gain;
    if (cue === 'open' || cue === 'close') {
      const open = cue === 'open';
      this.noiseBurst(out, t, 0.42, 'bandpass', open ? 3700 : 2500, 0.85, 0.28 * g, open ? 950 : 1200);
      this.noiseBurst(out, t + 0.04, 0.33, 'bandpass', 720, 1.6, 0.18 * g, 470);
      this.tone(out, t + 0.05, 'sine', open ? 126 : 182, open ? 172 : 109, 0.32, 0.045 * g, 0.07);
    } else if (cue === 'latch') {
      this.tone(out, t, 'sine', 139, 61, 0.16, 0.23 * g);
      this.noiseBurst(out, t, 0.075, 'lowpass', 1340, 0.75, 0.41 * g, 340);
      this.noiseBurst(out, t + 0.045, 0.052, 'bandpass', 1850, 1.3, 0.18 * g, 620);
    } else {
      const metal = cue === 'tread';
      this.noiseBurst(out, t, 0.085, 'lowpass', metal ? 1350 : 860, 1, 0.31 * g, 320);
      this.tone(out, t, 'sine', metal ? 171 : 108, metal ? 101 : 61, metal ? 0.15 : 0.09, 0.17 * g);
      this.noiseBurst(out, t + 0.019, 0.076, 'bandpass', metal ? 2190 : 1460, 1.9, 0.11 * g);
    }
  }

  /** The player's car door shutting as they get in or out. */
  doorThunk(v: Vehicle): void {
    if (!this.ready() || v.destroyed || v.inWater) return;
    // The driver's door is on the vehicle's left (local +X).
    const x = v.pos.x + Math.cos(v.heading) * v.halfW;
    const z = v.pos.z - Math.sin(v.heading) * v.halfW;
    const s = this.spatial(x, v.pos.y + 0.8, z, 6, 60);
    if (!s) return;
    const out = this.out(s.pan, s.cutoff);
    const t = this.ctx!.currentTime + 0.005;
    this.tone(out, t, 'sine', 120, 52, 0.16, 0.55 * s.gain, 0.004);
    this.noiseBurst(out, t, 0.08, 'lowpass', 1000, 0.7, 0.45 * s.gain, 250);
    // The latch.
    this.noiseBurst(out, t + 0.012, 0.025, 'bandpass', 2600, 1.4, 0.14 * s.gain);
    this.counters.doorThunks++;
  }

  chime(kind: 'pickup' | 'cash' | 'passed' | 'fail' | 'alert' | 'stunt' | 'ui' | 'countdown' | 'go' | 'checkpoint'): void {
    if (!this.ready()) return;
    const t = this.ctx!.currentTime + 0.01;
    // HUD stings are not in the world: no in-car muffling, and the result-card duck leaves them on top.
    const d = this.uiBus;
    const seq = (notes: number[], step: number, type: OscillatorType, len: number, gain: number) =>
      notes.forEach((n, i) => this.tone(d, t + i * step, type, n, n * 0.999, len, gain, 0.01));
    switch (kind) {
      case 'countdown':
        seq([440], 0, 'sine', 0.15, 0.2);
        break;
      case 'go':
        seq([880, 1320], 0.06, 'triangle', 0.35, 0.22);
        break;
      case 'checkpoint':
        seq([660, 990], 0.045, 'sine', 0.16, 0.18);
        break;
      case 'pickup':
        seq([660, 880, 1320], 0.06, 'triangle', 0.18, 0.25);
        break;
      case 'cash':
        seq([1568, 2093], 0.07, 'square', 0.12, 0.08);
        break;
      case 'passed':
        seq([523, 659, 784, 1047], 0.12, 'triangle', 0.5, 0.25);
        seq([262, 330, 392], 0, 'sawtooth', 1.4, 0.05);
        break;
      case 'fail':
        seq([392, 311, 233], 0.22, 'sawtooth', 0.5, 0.09);
        break;
      case 'alert':
        seq([880, 660], 0.1, 'square', 0.12, 0.06);
        break;
      case 'stunt':
        seq([523, 784, 1047, 1568], 0.07, 'triangle', 0.3, 0.2);
        break;
      case 'ui':
        seq([1200], 0, 'sine', 0.05, 0.12);
        break;
    }
  }

  // ---------------------------------------------------------------------------
  // Continuous voices: the player's horn and the police siren (the engine is engineVoice.ts).

  private buildHorn(): void {
    const ctx = this.ctx!;
    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    osc1.type = 'square';
    osc2.type = 'square';
    osc1.frequency.value = DEFAULT_HORN[0];
    osc2.frequency.value = DEFAULT_HORN[1];
    const filt = ctx.createBiquadFilter();
    filt.type = 'lowpass';
    filt.frequency.value = 1800;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    osc1.connect(filt);
    osc2.connect(filt);
    filt.connect(gain);
    gain.connect(this.vehicleBus);
    osc1.start();
    osc2.start();
    this.hornNodes = { osc1, osc2, gain };
  }

  private buildSiren(): void {
    const ctx = this.ctx!;
    // An electronic siren drives a square wave into a horn speaker, which rolls off the top: bright, not a flute.
    const osc = ctx.createOscillator();
    osc.type = 'square';
    osc.frequency.value = SIREN_HZ;
    const horn = ctx.createBiquadFilter();
    horn.type = 'lowpass';
    horn.frequency.value = 3200;
    horn.Q.value = 1.2;
    const lfo = ctx.createOscillator();
    lfo.type = 'sine';
    lfo.frequency.value = 0.32;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = SIREN_SWEEP;
    lfo.connect(lfoGain);
    lfoGain.connect(osc.frequency);
    const gain = ctx.createGain();
    gain.gain.value = 0;
    osc.connect(horn);
    horn.connect(gain);
    gain.connect(this.sfx);
    osc.start();
    lfo.start();
    this.sirenNodes = { osc, gain, lfo, lfoGain };
  }

  /** Called after the local driver's windscreen has moved, null in any other view. */
  updateCabin(sample: CabinSample | null): void {
    if (!sample || !this.ready() || this.paused || !this.volumes.master || !this.volumes.sfx) {
      this.cabin?.close();
      return;
    }
    if (!this.cabin && sample.stroke >= 2 && !sample.rain) return;
    this.safely(() => {
      this.cabin ??= new DriverCabinSound(this.ctx!, this.vehicleBus, this.noise, this.nodes);
      this.cabin.update(sample, this.subtitleTimer > 0);
    });
  }

  update(dt: number, sim: ViewState, inGame: boolean, strides?: StrideSource): void {
    this.frame++;
    // One confirmation per frame, the strongest (a shotgun blast is one tick, a multi-kill one thump).
    const confirm = this.confirm;
    if (confirm !== null) {
      this.confirm = null;
      if (this.ready()) this.safely(() => this.hitConfirm(confirm));
    }
    if (!this.ready()) return this.stopLocationVoices();
    this.safely(() => this.updateVoices(dt, sim, inGame, strides));
  }

  private updateVoices(dt: number, sim: ViewState, inGame: boolean, strides?: StrideSource): void {
    const t = this.ctx!.currentTime;
    const step = finite(dt) && dt > 0 ? Math.min(dt, 0.25) : 0;
    const pv = inGame ? this.me(sim).character.vehicle : null;
    // A wreck or a sinking car has no engine; the radio dies with a wreck.
    const live = pv && !pv.destroyed && !pv.inWater && !pv.removed ? pv : null;
    if (!live) this.cabin?.close();
    const job = inGame && this.localPlayerId === 0 ? sim.activities.job : null;
    const flight = job?.kind === 'westwind' ? job.pose : null;
    const tram = job?.kind === 'skyTram' ? job : null;
    const aboard = job?.kind === 'coastalFerry';
    this.inVehicle = !!pv || !!flight || !!tram || aboard;
    const audible = !this.paused && this.volumes.master && this.volumes.sfx;
    const lamp = sim.missions.active?.lamp;
    const nearGenerator = inGame && audible && lamp?.x === MAST.x && lamp.z === MAST.z &&
      Math.abs(this.listener.x - GENERATOR.x) < 56 &&
      this.spatial(GENERATOR.x, sim.world.groundHeight(GENERATOR.x, GENERATOR.z) + 0.86, GENERATOR.z, 8, 56);
    if (nearGenerator) {
      const motor = this.generator ??= new PassGenerator(this.ctx!, this.sfx, this.nodes);
      this.glide.set(motor.volume, nearGenerator.gain * (this.subtitleTimer > 0 ? 0.18 : 0.31), t, 0.12);
      this.glide.set(motor.pan, nearGenerator.pan, t, 0.06);
    } else if (this.generator) this.stopGenerator();
    if (this.swimmers?.pending) {
      if (inGame && audible) this.swimmers.play(this.me(sim).character.id, this.subtitleTimer > 0);
      else this.swimmers.clear();
    }
    const epoch = sim.activities.ferryEpoch;
    const local = this.listener.x < -3400 && sim.activities.hopEpoch !== undefined;
    const coast = this.listener.x < -30 && this.listener.z > (local ? -30 : 140);
    // The two routes never come within earshot of each other.
    const vessel = inGame && audible && epoch !== undefined && (aboard || coast)
      ? (aboard ? job : local ? hopAt(sim.time - sim.activities.hopEpoch!) : soundlineAt(sim.time - epoch)) : null;
    const ear = vessel && this.spatial(vessel.pose.x, vessel.pose.y + 2, vessel.pose.z, 20, 158);
    if (vessel && ear) {
      this.ferry ??= new SoundlineVoice(this.ctx!, this.vehicleBus, this.noise, this.nodes, vessel);
      this.ferry.update(t, vessel, ear, aboard, this.subtitleTimer > 0);
    } else if (this.ferry) this.leaveFerry();
    if (tram && audible) {
      this.skyTram ??= new SkyTramVoice(this.ctx!, this.vehicleBus, this.noise, this.nodes);
      this.skyTram.update(t, tram, this.listener.yaw, this.subtitleTimer > 0);
    } else if (this.skyTram) this.leaveTram();
    if (flight && audible) {
      this.westwind ??= new WestwindVoice(this.ctx!, this.vehicleBus, this.noise, this.nodes, flight.throttle);
      this.westwind.update(t, flight, this.subtitleTimer > 0);
    } else if (this.westwind) this.leaveFlight();
    // (A streetcar has motors, which are the streetcar's own voice, and no radio.)
    const rails = live !== null && STREETCAR_DOORS[live.kind] !== undefined;
    if (rails || sim.vehicles.some((v) => v.kind === 'streetcar')) this.streetcar ??= new StreetcarVoice(this.ctx!, this.sfx, this.noise, this.glide);
    this.engine!.update(rails ? null : live, t, live ? this.softGround(sim.world, live.pos.x, live.pos.z) : false, this.subtitleTimer > 0);
    this.updateHorn(rails ? null : live, t);
    if (live?.kind === 'streetcar' && live.horn && t - this.gongAt > 0.55) {
      this.gongAt = t;
      this.gong(live, true);
    }
    this.ringAlarms(t);
    this.updateSwitch(sim, live);
    this.updateSiren(sim, inGame, t);
    this.hear(sim);
    this.updateTrain(sim, inGame, t);
    this.streetcar?.update(inGame ? sim.vehicles : [], this.ear, rails ? live : null, t);
    this.field!.update(lifeSounds, this.ear, t);
    this.radio.setWanted(inGame ? this.me(sim).wanted.level : 0);
    this.radio.setScene(sim.clock.hours, sim.weather.state.kind, !inGame || this.me(sim).down);
    const at = inGame && !pv ? this.me(sim).character.pos : null;
    const passenger = live?.cedarLoop && live.passengers[0] === this.me(sim).character;
    const receiver = live && !rails && !passenger ? live.id :
      at && sim.world.places.home?.contains(at.x, at.z) ? 'home' :
      at && sim.world.layout.plan.name === 'lakefront' && insideClub(at) ? 'club' : null;
    const privateCar = live?.spec.class === 'car' && !live.spec.police &&
      live.kind !== 'bus' && live.kind !== 'ambulance' && live.kind !== 'firetruck';
    this.radio.listenAt(receiver, privateCar);
    this.radio.update(dt, receiver !== null);
    this.subtitleTimer = Math.max(0, this.subtitleTimer - step);
    this.bigTimer = Math.max(0, this.bigTimer - step);
    this.failTimer = Math.max(0, this.failTimer - step);
    if (this.explosionTimer > 0) {
      this.explosionTimer -= step;
      if (this.explosionTimer <= 0) this.explosionDist = Infinity;
    }
    this.updateAmbience(step, sim, inGame, t, audible && !tram && !flight ? strides : undefined);
    const listener = inGame ? this.me(sim).character.pos : null;
    const club = sim.world.orbit;
    const indoors = listener && club && listener.y < 2.6 && inOrbit(club, listener.x, listener.z);
    if (inGame && !indoors) this.updateBarks(step, sim);
    if (inGame) this.newsroom!.update(step, sim, this.me(sim));
    // The radio is as present in the mix as the music volume lets it be heard (switched off or at 0: not at all).
    const radio = this.radio.playing ? clamp(this.volumes.music / RADIO_FULL, 0, 1) : 0;
    const m = mixTargets(
      { inVehicle: this.inVehicle, radio, subtitleActive: this.subtitleTimer > 0, explosionDist: this.explosionDist, paused: this.paused, bigScreen: this.bigTimer > 0 || this.failTimer > 0 },
      this.mix,
    );
    if (indoors) {
      // Keep the dull rumble of Elm outside the hall, below the comic and audience.
      m.amb *= 0.21;
      m.ambLowpass = 780;
    }
    this.mixer!.update(m, t, this.explosionTimer > 0);
  }

  /** The player's held horn: one continuous voice at the vehicle's horn notes. */
  private updateHorn(v: Vehicle | null, t: number): void {
    const h = this.hornNodes!;
    if (v && v.kind !== this.hornKind) {
      this.hornKind = v.kind;
      const [f1, f2] = engineProfile(v.kind).horn;
      h.osc1.frequency.setValueAtTime(f1, t);
      h.osc2.frequency.setValueAtTime(f2, t);
    }
    const on = !!v && v.horn;
    // 15 ms attack, 60 ms release (three time constants each).
    this.glide.set(h.gain.gain, on ? HORN_LEVEL : 0, t, on ? 0.005 : 0.02);
  }

  /** A click when the switch of the car the player is in moves (from his own press, or in multiplayer the server's word of it), higher if the lamps are lit now. */
  private updateSwitch(sim: ViewState, v: Vehicle | null): void {
    if (v && v.id === this.switchCar && v.lights !== this.switchState) this.switchClick(lampsLit(v, lampDarkness(sim.clock.hours, sim.weather.state.dim)));
    this.switchCar = v ? v.id : -1;
    this.switchState = v ? v.lights : 'auto';
  }

  /** Siren loudness from the closest police car with its siren on, its pitch shifted by their relative motion. */
  private updateSiren(sim: ViewState, inGame: boolean, t: number): void {
    const s = this.sirenNodes!;
    let best = Infinity;
    let near: Vehicle | null = null;
    if (inGame) {
      for (const u of sim.vehicles) {
        if (!u.siren || u.removed || u.destroyed) continue;
        const d = Math.hypot(u.pos.x - this.listener.x, u.pos.z - this.listener.z);
        if (d < best) {
          best = d;
          near = u;
        }
      }
    }
    const sg = best < 260 ? (1 / (1 + Math.pow(best / 35, 1.5))) * SIREN_LEVEL : 0;
    this.glide.set(s.gain.gain, sg, t, 0.2);
    let f = 1;
    if (near && sg > 0) {
      // The listener moves with the player (the camera follows him).
      const me = this.me(sim).character;
      const lv = me.vehicle ? me.vehicle.vel : me.vel;
      f = dopplerFactor(near.pos.x, near.pos.z, near.vel.x, near.vel.z, this.listener.x, this.listener.z, lv.x, lv.z);
    }
    this.sirenDoppler = f;
    this.glide.set(s.osc.frequency, SIREN_HZ * f, t, DOPPLER_TAU, 0.0005);
    this.glide.set(s.lfoGain.gain, SIREN_SWEEP * f, t, DOPPLER_TAU, 0.0005);
    this.glide.set(s.lfo.frequency, this.me(sim).wanted.level >= 3 ? 1.6 : 0.32, t, 0.3);
  }

  /** Where the listener is and how it moves (he moves with the player), for the voices that shift in pitch: the train's, the countryside's. */
  private hear(sim: ViewState): void {
    const me = this.me(sim).character;
    const lv = me.vehicle ? me.vehicle.vel : me.vel;
    const L = this.listener;
    const ear = this.ear;
    ear.x = L.x;
    ear.y = L.y;
    ear.z = L.z;
    ear.yaw = L.yaw;
    ear.vx = lv.x;
    ear.vz = lv.z;
  }

  /** AzurLink's train where it is, and a station's loudspeaker announcing a departure to the player at its foot. */
  private updateTrain(sim: ViewState, inGame: boolean, t: number): void {
    const me = this.me(sim);
    const m = sim.world.layout.monorail;
    const pa = this.train!.update(m, sim.time, this.ear, t);
    if (pa < 0 || !inGame) return;
    const st = m.stations[pa]!;
    const p = me.pos();
    if (Math.hypot(p.x - st.foot.x, p.z - st.foot.z) > PA_RANGE) return;
    const lines = SPEECH.pa[m.stations[1 - pa]!.name]!;
    if (this.barks!.announce(lines[Math.floor(Math.random() * lines.length)]!, st.x + st.side * 4 * st.frame.cos, m.beamY + 3, st.z - st.side * 4 * st.frame.sin)) this.counters.voices++;
  }

  /** The siren voice now: its pitch before the wail (Doppler-shifted), the factor, its gain and wail rate. */
  sirenInfo(): { frequency: number; doppler: number; gain: number; wail: number } | null {
    const s = this.sirenNodes;
    if (!s) return null;
    return { frequency: s.osc.frequency.value, doppler: this.sirenDoppler, gain: s.gain.gain.value, wail: s.lfo.frequency.value };
  }

  /** Sources the new voices (talk station, barks) still have playing, per kind and in total; echo sends started. */
  liveNodes(): { live: Record<string, number>; started: Record<string, number>; total: number; echoSpaces: number } {
    return { live: { ...this.nodes.live }, started: { ...this.nodes.started }, total: this.nodes.total, echoSpaces: this.echo?.built ?? 0 };
  }

  /** Sand, grass, yards, the verges and dirt make the tyres roar louder than asphalt and paving. */
  private softGround(world: StaticWorld, x: number, z: number): boolean {
    if (!finite(x, z)) return false;
    if (x >= world.bounds.beachStartX) return true;
    if (world.isOnRoad(x, z)) return false;
    return softGroundAt(world.layout, x, z);
  }

  private waterRects(world: StaticWorld): Rect[] {
    if (this.waterWorld !== world) {
      this.waterWorld = world;
      this.water = world.layout.water.flatMap((w) => w.rects);
    }
    return this.water;
  }

  private stopLocationVoices(): void {
    this.trafficEngines?.clear();
    this.stopGenerator();
    this.cabin?.close();
    this.swimmers?.clear();
    this.leaveFalls();
    this.leaveGallery();
    this.leaveFlight();
    this.leaveFerry();
    this.leaveTram();
    this.leaveKestrel();
  }

  private leaveKestrel(): void {
    this.kestrel?.close();
    this.kestrel = null;
    this.ambFrame.kestrel = undefined;
  }

  private leaveFerry(): void {
    this.ferry?.close();
    this.ferry = null;
  }

  private leaveTram(): void {
    this.skyTram?.close();
    this.skyTram = null;
  }

  private leaveFlight(): void {
    this.westwind?.close();
    this.westwind = null;
  }

  private leaveGallery(): void {
    if (!this.gallery) return;
    this.gallery.close();
    this.gallery = null;
  }

  private leaveFalls(): void {
    this.falls?.close();
    this.falls = null;
  }

  private updateAmbience(dt: number, sim: ViewState, inGame: boolean, t: number, strides?: StrideSource): void {
    const L = this.listener;
    // A broken camera pose keeps the bed as it was rather than reading NaN places.
    if (!finite(L.x, L.y, L.z, L.yaw)) return;
    const world = sim.world;
    const shore = world.layout.shape ? listenerShore(world, L.x, L.y, L.z, this.shore) : shoreInfo(world.bounds, L.x, L.z, this.shore, this.waterRects(world), world.layout.country);
    const rx = -Math.cos(L.yaw);
    const rz = Math.sin(L.yaw);
    // Moving traffic within 120 m (in 3D: rooftops and the title flyover hear the street from afar), speed-weighted, and where it is.
    let w = 0;
    let sx = 0;
    let sz = 0;
    const me = this.me(sim);
    const { pos: p, vehicle: own } = me.character;
    const audible = inGame && !this.paused && this.volumes.master && this.volumes.sfx;
    const quarter = Math.floor(sim.clock.hours * 4);
    if (quarter !== this.lastQuarter) {
      if (audible && this.lastQuarter >= 0 && quarterAge(sim.clock.hours) < 0.6 && world.layout.plan.name === 'lakefront') this.steamWhistle();
      this.lastQuarter = quarter;
    }
    const engines = audible ? this.trafficEngines : null;
    for (const v of sim.vehicles) {
      if (v === own || v.removed || v.destroyed || (!v.driver && !(v.speed > 1))) continue;
      const dx = v.pos.x - L.x;
      const dz = v.pos.z - L.z;
      const d = Math.hypot(dx, v.pos.y - L.y, dz);
      if (!(d < 120)) continue;
      engines?.consider(v, d);
      if (!(v.speed > 1)) continue;
      const k = Math.min(1, v.speed / 20) * (1 - d / 120);
      const hd = Math.hypot(dx, dz) || 1;
      w += k;
      sx += (dx / hd) * k;
      sz += (dz / hd) * k;
    }
    if (engines) engines.mix(this.ear, t);
    else this.trafficEngines?.clear();
    const f = this.ambFrame;
    f.district = world.districtAt(L.x, L.z, L.y);
    f.hours = sim.clock.hours;
    f.shoreDist = shore.dist;
    f.height = inGame ? p.y : L.y;
    f.traffic = clamp(w / 2.5, 0, 1);
    f.inVehicle = this.inVehicle;
    f.wanted = me.wanted.level;
    f.seaPan = shore.dirX * rx + shore.dirZ * rz;
    f.trafficPan = w > 0 ? (sx * rx + sz * rz) / w : 0;
    const cemetery = attractionOf(world.layout, 'cemetery');
    const tower = rectCentre(cemetery.frame, cemetery.anchors.tower.rect);
    const bx = tower.x - L.x;
    const bz = tower.z - L.z;
    f.bell = { dist: Math.hypot(bx, bz), pan: bearingPan(bx, bz, rx, rz) };
    // One waterfowl source at the nearer lake. The campground stays at Lake Collines.
    const fire = world.layout.country.lakeland.camp.fire;
    const collines = lakeGap(L.x, L.z);
    const lakefront = world.layout.plan.name === 'lakefront';
    const opal = lakefront ? opalGap(L.x, L.y, L.z) : Infinity;
    const lake = opal < collines ? OPAL_LAKE : LAKE_CENTRE;
    f.lakeDist = Math.min(collines, opal);
    f.lakePan = bearingPan(lake.x - L.x, lake.z - L.z, rx, rz);
    f.fireDist = Math.hypot(fire.x - L.x, fire.z - L.z);
    f.firePan = bearingPan(fire.x - L.x, fire.z - L.z, rx, rz);
    // Follow the player through apertures. Orbiting the camera past the
    // entrance should change the stereo bearing without revealing the room.
    const grotto = inGame && lakefront ? grottoDepth(p.x, p.y, p.z) : 0;
    if (strides && lakefront && (isKestrel(p.x, p.z) || inCrown(p.x, p.z))) {
      this.kestrel ??= new KestrelSound(this.ctx!, this.sfx, this.mixer!.ambBus, this.nodes);
      // inCrown sees the upper terrain. Keep the rain-on-rock layer off
      // the water as the lake continues into the narrow mouth below it.
      const underRock = grotto > 0 || (p.y <= WATER_Y && atGrottoMouth(p.x, p.z));
      this.kestrel.update(t, dt, me.character, strides, sim.weather.state.rain, !!sim.interactions.lookout, this.subtitleTimer > 0, underRock);
      f.kestrel = this.kestrel.bed;
      f.firePan = bearingPan(LODGE.x - p.x, HEARTH_Z - p.z, rx, rz);
    } else if (this.kestrel) this.leaveKestrel();
    const gallery = inGame && !own && lakefront ? galleryLevel(p.x, p.y, p.z) : 0;
    f.shelter = gallery || grotto;
    if (gallery > 0 && audible) {
      this.gallery ??= new InsidePassage(this.ctx!, this.mixer!.ambBus, this.noise, this.nodes);
      this.gallery.update(t, gallery, bearingPan(TIDEGLASS.x - p.x, TIDEGLASS.z - p.z, rx, rz));
    } else if (this.gallery) this.leaveGallery();
    const nearFalls = audible && lakefront && hearsFalls(L);
    const room = nearFalls && world.places.containing(p.x, p.z);
    if (nearFalls && (!room || p.y >= room.ceiling)) {
      this.falls ??= new FallsVoice(this.ctx!, this.mixer!.ambBus, this.noise, this.nodes);
      this.falls.update(t, L, rx, rz, f.kestrel?.outside ?? 1, grotto);
    } else if (this.falls) this.leaveFalls();
    this.ambience!.update(dt, t, f);
  }
}
