// The gamepad's rumble: the player's crashes, his car grinding along something, its tyres sliding, rough ground, his own
// gunfire and blasts near him. It only reads the simulation.

import * as THREE from 'three';
import { clamp, smoothstep } from '../core/math';
import { dustAt } from '../render/fx/puffs';
import { playerOf, type PlayerView, type ViewState } from '../sim/viewState';

/** Seconds one effect asks the motors to run: longer than the gap to the next one (REFRESH), so that a steady one has no gaps. */
const HOLD = 0.14;
const REFRESH = 0.08;

/** The two motors of a pad: a heavy slow one and a light quick one, 0..1. */
interface Motors {
  strong: number;
  weak: number;
}

export class Rumble {
  enabled = true;
  private unsub: Array<() => void> = [];
  private world: object | null = null;
  private readonly dust = new THREE.Color();
  private me: () => PlayerView | null = () => null;
  /** What is left of the last knock, and how fast it dies (1/s). */
  private readonly knock: Motors = { strong: 0, weak: 0 };
  private decay = 8;
  private grind = 0;
  private wait = 0;
  private running = false;

  attach(sim: ViewState, playerId: number): void {
    for (const u of this.unsub) u();
    this.knock.strong = this.knock.weak = this.grind = 0;
    this.world = sim.world;
    this.me = () => playerOf(sim, playerId);
    const car = () => this.me()?.character.vehicle ?? null;
    const ev = sim.events;
    this.unsub = [
      ev.on('impact', (e) => {
        if (e.vehicle && e.vehicle === car()) this.hit(clamp((e.strength - 1.5) / 12, 0, 1), clamp(e.strength / 9, 0, 1), 7 - 3.5 * clamp(e.strength / 18, 0, 1));
      }),
      ev.on('scrape', (e) => {
        const own = car();
        if (own && (e.vehicle === own || e.other === own)) this.grind = Math.max(this.grind, clamp(e.speed / 22, 0.15, 0.7));
      }),
      ev.on('weaponFired', (e) => {
        if (e.shooter && e.shooter === this.me()?.character) this.hit(e.pellets > 1 ? 0.7 : 0.22, e.pellets > 1 ? 0.8 : 0.5, 14);
      }),
      ev.on('explosion', (e) => {
        const c = this.me()?.character;
        if (!c) return;
        const near = 1 - Math.hypot(e.x - c.pos.x, e.y - c.pos.y, e.z - c.pos.z) / (e.radius * 5);
        if (near > 0) this.hit(near, near * 0.8, 3);
      }),
      ev.on('damage', (e) => {
        if (e.victim === this.me()?.character) this.hit(0.25, 0.4, 9);
      }),
    ];
  }

  private hit(strong: number, weak: number, decay: number): void {
    if (strong + weak <= this.knock.strong + this.knock.weak) return;
    this.knock.strong = strong;
    this.knock.weak = weak;
    this.decay = decay;
  }

  /** What the motors do now, and `dt` seconds of the knocks dying away. */
  feel(dt: number): Motors {
    const k = Math.exp(-this.decay * dt);
    const v = this.me()?.character.vehicle;
    const drives = v && !v.destroyed && !v.airborne && v.spec.class !== 'boat';
    const slide = drives ? smoothstep(0.3, 0.9, v.skid) * smoothstep(2, 12, Math.max(v.speed, v.controls.throttle * 8)) : 0;
    const ground = drives && v.speed > 3 && dustAt(this.world, v.pos.x, v.pos.z, this.dust, v.pos.y) ? smoothstep(3, 22, v.speed) : 0;
    const out = {
      strong: clamp(Math.max(this.knock.strong, 0.5 * this.grind, 0.22 * ground), 0, 1),
      weak: clamp(Math.max(this.knock.weak, this.grind, 0.3 * slide, 0.3 * ground), 0, 1),
    };
    this.knock.strong *= k;
    this.knock.weak *= k;
    this.grind *= Math.exp(-12 * dt);
    return out;
  }

  /** Each frame of play with the pad in use (null: none, or the player does not hold it). */
  update(dt: number, pad: Gamepad | null): void {
    const m = this.feel(dt);
    const motor = this.enabled ? pad?.vibrationActuator : null;
    if (!motor) return;
    this.wait -= dt;
    if (this.wait > 0) return;
    if (m.strong < 0.02 && m.weak < 0.02) {
      if (this.running) void motor.reset().catch(() => undefined);
      this.running = false;
      return;
    }
    this.wait = REFRESH;
    this.running = true;
    void motor.playEffect('dual-rumble', { duration: HOLD * 1000, strongMagnitude: m.strong, weakMagnitude: m.weak }).catch(() => undefined);
  }
}
