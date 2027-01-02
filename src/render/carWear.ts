// What a car shows of the way it was driven: paint scraped to primer and metal where a side ground along a wall, the scuffs
// of its knocks, the panels a crash shook loose or tore off (carPanels), panes cracked and fallen out one by one (carGlass),
// and the dust of the county's tracks or the mud of a wet field, washed off again by rain. The simulation knows none of it:
// scrapes and dirt are kept here beside each vehicle, and the rest follows from its dents and condition, which the network
// carries, so a second player sees the same car. A respray or a repair puts everything back.

import * as THREE from 'three';
import type { Vehicle } from '../sim/entities';
import { BEATEN, DENT_VERTEX, dentUniforms, FOLDED, setDents, type DentUniforms } from './carDents';
import { PANES } from './carGlass';
import { PANEL, PANEL_VERTEX, PANELS, shedsDoors, type PanelLines } from './carPanels';
import { CarRain, filmPatch } from './carRain';
import { doorKit } from './carDoors';
import { paintPatch } from './streetMirror';
import { carModel } from './vehicleModels';

/** Scrapes are kept in this many places along each side and across each end (a vec4 each: left, right, front, rear). */
export const WEAR_CELLS = 24;

/** The uniforms the worn paint, the fittings and the broken glass of one car share. */
export interface WearUniforms extends DentUniforms {
  readonly wearCells: { value: Float32Array };
  /** Dust and mud, 0..1. */
  readonly wearDirt: { value: THREE.Vector2 };
  /** Half width, half length, the front and the rear axle's z (m). */
  readonly wearSize: { value: THREE.Vector4 };
  readonly panelPose: { value: THREE.Matrix4[] };
  /** Each pane's blow and how broken it is (carGlass.breakPanes). */
  readonly paneHit: { value: THREE.Vector4[] };
}

export function wearUniforms(dust = 0): WearUniforms {
  return {
    ...dentUniforms(),
    wearCells: { value: new Float32Array(WEAR_CELLS * 4) },
    wearDirt: { value: new THREE.Vector2(dust, 0) },
    wearSize: { value: new THREE.Vector4(0.95, 2.3, 1.4, -1.4) },
    panelPose: { value: Array.from({ length: PANELS }, () => new THREE.Matrix4()) },
    paneHit: { value: Array.from({ length: PANES + 1 }, () => new THREE.Vector4()) },
  };
}

const worn = new WeakMap<THREE.Material, WearUniforms>();

/** Makes `m` (patched by wearPatch or the fittings' patch) show the wear in `u`. */
export function setWear(m: THREE.Material, u: WearUniforms): void {
  worn.set(m, u);
}

/** A copy `copy` of `from` shows the same wear (its fade copy, the player's reflective finish). */
export function shareWear(from: THREE.Material, copy: THREE.Material): void {
  const u = worn.get(from);
  if (u) worn.set(copy, u);
}

/** The uniforms `m` shows, clean when it was given none. */
export function wearOf(m: THREE.Material): WearUniforms {
  let u = worn.get(m);
  if (!u) worn.set(m, (u = wearUniforms()));
  return u;
}

/** Dirt, for the paint and the fittings: a film of dust low on the car, splashes of mud thrown up behind its wheels. */
export const DIRT_FRAGMENT = `
uniform vec2 wearDirt;
uniform vec4 wearSize;
varying vec3 vWearAt;
varying vec3 vWearN;
float wearHash( vec2 p ) { vec3 q = fract( p.xyx * 0.1031 ); q += dot( q, q.yzx + 33.33 ); return fract( ( q.x + q.y ) * q.z ); }
float wearNoise( vec2 p ) {
  vec2 i = floor( p );
  vec2 f = fract( p );
  f = f * f * ( 3.0 - 2.0 * f );
  return mix( mix( wearHash( i ), wearHash( i + vec2( 1.0, 0.0 ) ), f.x ), mix( wearHash( i + vec2( 0.0, 1.0 ) ), wearHash( i + vec2( 1.0, 1.0 ) ), f.x ), f.y );
}
// x: how much dust hides the finish here, y: mud.
vec2 wearFilm() {
  if ( wearDirt.x + wearDirt.y < 0.01 ) return vec2( 0.0 );
  float h = vWearAt.y;
  vec2 at = abs( vWearN.x ) > abs( vWearN.z ) ? vWearAt.zy : vWearAt.xy;
  if ( abs( vWearN.y ) > 0.8 ) at = vWearAt.xz;
  float dust = wearDirt.x * ( 1.0 - smoothstep( 0.2, 0.35 + 1.05 * wearDirt.x, h ) );
  dust = max( dust, max( 0.0, wearDirt.x - 0.4 ) * ( 0.6 + 0.5 * max( 0.0, vWearN.y ) ) );
  dust *= 0.75 + 0.5 * wearNoise( at * vec2( 3.0, 7.0 ) );
  float mud = 0.0;
  if ( wearDirt.y > 0.01 ) {
    // Behind each wheel, and low all along.
    vec2 back = vec2( wearSize.z, wearSize.w ) - 0.5 - vWearAt.z;
    vec2 fan = max( vec2( 0.0 ), 1.0 - length( vec2( back.x * 1.4, h - 0.35 ) ) ) * vec2( 1.0, 0.0 ) + max( vec2( 0.0 ), 1.0 - length( vec2( back.y * 1.2, h - 0.35 ) ) ) * vec2( 0.0, 1.0 );
    float thrown = max( 1.55 - h * 1.3, 0.95 * max( fan.x, fan.y ) + 0.6 - h * 0.35 ) * wearDirt.y;
    float spots = 0.38 * wearNoise( at * 5.0 ) + 0.27 * wearNoise( at * 17.0 ) + 0.35 * wearNoise( at * 61.0 );
    mud = smoothstep( 0.0, 0.16, thrown - 0.12 - spots * 0.95 );
  }
  return vec2( clamp( dust, 0.0, 1.0 ), mud );
}
`;
/** (Linear. Paler or stronger, a black car's lower half read as beige primer.) */
export const WEAR_DUST = 'vec3( 0.29, 0.225, 0.145 )';
export const WEAR_MUD = 'vec3( 0.105, 0.07, 0.042 )';

export const WEAR_VARYINGS = {
  pars: 'varying vec3 vWearAt;\nvarying vec3 vWearN;',
  normal: 'vWearN = objectNormal;',
  position: 'vWearAt = position;',
} as const;

/** The worn paint's shader patch: the street it mirrors, loose panels, dirt, and scrapes down to primer and metal. */
function wearPatch(this: THREE.Material, shader: THREE.WebGLProgramParametersWithUniforms, dents: typeof BEATEN | typeof FOLDED): void {
  paintPatch.call(this, shader);
  const { wearCells, wearDirt, wearSize, panelPose, dentCount, dentAt, dentIn, dentBy, dentSeed, dentSides } = wearOf(this);
  Object.assign(shader.uniforms, { wearCells, wearDirt, wearSize, panelPose, dentCount, dentAt, dentIn, dentBy, dentSeed, dentSides });
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', `#include <common>\n${PANEL_VERTEX.pars}\n${WEAR_VARYINGS.pars}\n${DENT_VERTEX.pars}`)
    .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>\n${WEAR_VARYINGS.normal}\n${DENT_VERTEX.normal}\n${PANEL_VERTEX.normal}`)
    .replace('#include <begin_vertex>', `#include <begin_vertex>\n${WEAR_VARYINGS.position}\n${DENT_VERTEX.position}\n${PANEL_VERTEX.position}`);
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', `#include <common>\nuniform vec4 wearCells[ ${WEAR_CELLS} ];\nuniform mat4 panelPose[ ${PANELS} ];\n${DIRT_FRAGMENT}\n${dents.pars}`)
    .replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>\n${dents.normal}`)
    .replace(
      '#include <color_fragment>',
      `#include <color_fragment>
vec2 wearScraped = vec2( 0.0 );
vec2 wearDirty = vec2( 0.0 );
#ifdef USE_COLOR
if ( vColor.r > 0.5 ) {
  vec3 facing = abs( vWearN );
  bool side = facing.x > facing.z;
  float u = clamp( ( ( side ? vWearAt.z / wearSize.y : vWearAt.x / wearSize.x ) * 0.5 + 0.5 ) * ${WEAR_CELLS}.0 - 0.5, 0.0, ${WEAR_CELLS - 1}.0 - 0.001 );
  int cell = int( u );
  vec4 near = mix( wearCells[ cell ], wearCells[ cell + 1 ], fract( u ) );
  float level = side ? ( vWearN.x > 0.0 ? near.x : near.y ) : ( vWearN.z > 0.0 ? near.z : near.w );
  if ( level > 0.01 ) {
    // What stands out furthest touches: the sides below the windows, not the sills nor what faces up.
    level *= smoothstep( 0.45, 0.85, side ? facing.x : facing.z ) * smoothstep( 0.22, 0.4, vWearAt.y ) * ( 1.0 - smoothstep( wearSize.x * 0.85, wearSize.x * 1.15, vWearAt.y ) );
    // Streaks drawn out along the way it slid, a fresh depth every couple of centimetres of height.
    float run = side ? vWearAt.z : vWearAt.x;
    float streak = 0.5 * wearNoise( vec2( run * 1.1, vWearAt.y * 26.0 ) ) + 0.3 * wearNoise( vec2( run * 2.7 + 9.0, vWearAt.y * 90.0 ) ) + 0.2 * wearNoise( vec2( run * 9.0, vWearAt.y * 240.0 ) );
    streak = smoothstep( 0.18, 0.82, streak );
    float floorAt = 1.0 - level * 1.05;
    wearScraped = vec2( smoothstep( floorAt, floorAt + 0.1, streak ), smoothstep( floorAt + 0.3, floorAt + 0.38, streak ) );
    diffuseColor.rgb = mix( diffuseColor.rgb, mix( vec3( 0.32, 0.32, 0.31 ), diffuseColor.rgb, 0.25 ), wearScraped.x );
    diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.42, 0.42, 0.43 ), wearScraped.y );
  }
  ${dents.color}
  wearDirty = wearFilm();
  diffuseColor.rgb = mix( diffuseColor.rgb, ${WEAR_DUST}, wearDirty.x * 0.82 );
  diffuseColor.rgb = mix( diffuseColor.rgb, ${WEAR_MUD}, wearDirty.y );
}
#endif
float wearDull = max( wearDirty.x, wearDirty.y );`,
    )
    .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix( mix( mix( roughnessFactor, 0.7, wearScraped.x ), 0.38, wearScraped.y ), 0.88, wearDull );')
    .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = mix( mix( mix( metalnessFactor, 0.0, wearScraped.x ), 0.9, wearScraped.y ), 0.0, wearDull );')
    .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n#ifdef USE_CLEARCOAT\nmaterial.clearcoat *= ( 1.0 - wearScraped.x ) * ( 1.0 - 0.9 * wearDull );\n#endif');
}

export const WORN_PROGRAM = 'vehicle-paint-worn';

/** Medium's and Low's: its own program, which holds none of the beaten metal's code (about 8 ms with three wrecks close by). */
export const WORN_PROGRAM_FOLDED = 'vehicle-paint-worn-folded';

function wearBeaten(this: THREE.Material, shader: THREE.WebGLProgramParametersWithUniforms): void {
  wearPatch.call(this, shader, BEATEN);
  filmPatch(shader, this);
}
function wearFolded(this: THREE.Material, shader: THREE.WebGLProgramParametersWithUniforms): void {
  wearPatch.call(this, shader, FOLDED);
}

/** Makes the paint `m` a worn one, showing `u`; `beaten`: with High's dents. */
export function asWornPaint<T extends THREE.Material>(m: T, u: WearUniforms, beaten: boolean): T {
  setWear(m, u);
  m.onBeforeCompile = beaten ? wearBeaten : wearFolded;
  m.customProgramCacheKey = () => (beaten ? WORN_PROGRAM : WORN_PROGRAM_FOLDED);
  return m;
}

/** A panel's state: shut, loose (ajar or hanging), or gone. */
export const LOOSE = { fast: 0, loose: 1, gone: 2 } as const;

/** How bad the damage at a car's end is when its bumper hangs and comes off, and when its lid springs open and comes off. */
const HANGS = 0.19;
const FALLS = 0.42;
const SPRINGS = 0.23;
const FLIES = 0.5;
/** ... and a front door and a mirror, by how deep their side is dented beside them. */
const SWINGS = 0.15;
const TORN = 0.33;
const SNAPS = 0.1;
/** A blow this bad on the nose breaks the radiator; it boils its worst at BOILS. */
const LEAKS = 0.13;
const BOILS = 0.33;
/** A dent this shallow (m) is a parking knock: it scuffs nothing. */
const SCUFF = 0.05;

/** A number 0..1 of vehicle `id`'s own. */
function own(id: number, k: number): number {
  return (Math.imul((id * 31 + k) ^ 0x2545f491, 0x9e3779b1) >>> 16) / 65536;
}

/** A length as it crosses to the other players (net/protocol.ts: places to 1 cm, depths to 0.1 mm), so every machine counts the same damage. */
const sent = (x: number, per: number): number => Math.round(x * per) / per;
/** The condition in steps of 2 %, from the health as it crosses (32 bits): 1 only at full health. */
const conditionOf = (v: Vehicle): number => Math.floor((Math.max(0, Math.fround(v.health)) / v.spec.health) * 50) / 50;

const clamp01 = (x: number): number => Math.min(1, Math.max(0, x));

const states = new WeakMap<Vehicle, CarWear>();

/** What `v` shows of its wear (kept while the vehicle lives). */
export function carWear(v: Vehicle, dust = 0): CarWear {
  let w = states.get(v);
  if (!w) states.set(v, (w = new CarWear(v, dust)));
  return w;
}

export class CarWear {
  readonly water = new CarRain();
  dust: number;
  mud = 0;
  /** Counts every change to what is shown. */
  version = 0;
  /** Scrapes and scuffs as shown (WearUniforms.wearCells), and the scrapes alone. */
  readonly cells = new Float32Array(WEAR_CELLS * 4);
  private readonly scraped = new Float32Array(WEAR_CELLS * 4);
  /** Each panel's state (LOOSE), how far a loose one has come (0..1), and the end a bumper still hangs by (1: the left). */
  readonly panel = new Uint8Array(PANELS);
  readonly give = new Float32Array(PANELS);
  readonly held = new Int8Array(PANELS).fill(1);
  /** Panels that came off, and panes that fell out, since the renderer last asked (takeShed). */
  private shed: number[] = [];
  /** Panes gone, as last drawn (-1: never drawn). */
  panes = -1;
  private color: number;
  private condition: number;
  private dentVersion = -1;

  constructor(private readonly v: Vehicle, dust: number) {
    this.dust = dust;
    this.color = v.color;
    this.condition = conditionOf(v);
    this.follow();
    this.shed = [];
  }

  /** Whether the car shows more than a clean one with `dust` on it. */
  marked(dust: number): boolean {
    return this.mud > 0.01 || Math.abs(this.dust - dust) > 0.02 || this.hurt;
  }

  /** Whether any scrape, scuff or loose panel shows. */
  hurt = false;
  /** Whether any panel is loose or gone. */
  get open(): boolean {
    return this.panel.some((p) => p !== LOOSE.fast);
  }

  /** Whether a front door or a mirror is. */
  get sidesOpen(): boolean {
    for (let id: number = PANEL.doorL; id < PANELS; id++) if (this.panel[id] !== LOOSE.fast) return true;
    return false;
  }

  /** Follows the vehicle's dents, condition and colour (once a frame while it is drawn). */
  follow(): void {
    const v = this.v;
    // A respray, or a repair to full health: as good as new.
    const condition = conditionOf(v);
    const renewed = v.color !== this.color || (condition >= 1 && this.condition < 1);
    this.color = v.color;
    if (!renewed && v.dentVersion === this.dentVersion && condition === this.condition) return;
    this.condition = condition;
    this.dentVersion = v.dentVersion;
    if (renewed) this.renew();
    else this.recount();
  }

  /** Clean and whole again. */
  renew(): void {
    this.scraped.fill(0);
    this.dust = 0;
    this.mud = 0;
    this.panes = -1;
    this.recount();
  }

  private recount(): void {
    const v = this.v;
    const [hw, hl] = [v.halfW, v.halfL];
    this.cells.set(this.scraped);
    // The worst knock at each end, a share of the others there, and a little for the car's condition.
    const ends = [0, 0];
    const sum = [0, 0];
    const lean = [0, 0];
    for (const dent of v.dents) {
      if (dent.nx === 0 && dent.nz === 0) continue;
      const d = { lx: sent(dent.lx, 100), lz: sent(dent.lz, 100), nx: dent.nx, nz: dent.nz, depth: sent(dent.depth, 1e4) };
      const side = Math.abs(d.nx) > Math.abs(d.nz);
      const face = side ? (d.nx < 0 ? 0 : 1) : d.nz < 0 ? 2 : 3;
      const reach = 0.35 + d.depth;
      const [at, half] = side ? [d.lz, hl] : [d.lx, hw];
      const worst = Math.min(0.75, (d.depth - SCUFF) * 3);
      for (let i = 0; i < WEAR_CELLS && worst > 0; i++) {
        const c = (((i + 0.5) / WEAR_CELLS) * 2 - 1) * half;
        const k = worst * (1 - Math.abs(c - at) / reach);
        if (k > this.cells[i * 4 + face]!) this.cells[i * 4 + face] = k;
      }
      // (A knock on the side near an end pulls at its bumper too, by half.)
      const e = d.lz > 0 ? 0 : 1;
      const share = clamp01((Math.abs(d.lz) - hl * 0.45) / (hl * 0.3)) * (side ? 0.5 : 1);
      ends[e] = Math.max(ends[e]!, d.depth * share);
      sum[e]! += d.depth * share;
      lean[e]! += d.depth * share * Math.sign(d.lx || own(v.id, 5) - 0.5);
    }
    for (const [e, lid, bumper] of [[0, PANEL.bonnet, PANEL.front], [1, PANEL.boot, PANEL.rear]] as const) {
      const bad = ends[e]! > 0.08 ? ends[e]! + 0.35 * (sum[e]! - ends[e]!) + 0.12 * (1 - this.condition) : 0;
      // (No two cars give at quite the same blow.)
      this.place(bumper, bad / (0.9 + 0.2 * own(v.id, bumper)), HANGS, FALLS);
      this.place(lid, bad / (0.9 + 0.2 * own(v.id, lid)), SPRINGS, FLIES);
      // The end that was hit comes away; the other holds.
      this.held[bumper] = lean[e]! > 0 ? -1 : 1;
    }
    this.boil = v.isElectric ? 0 : clamp01((ends[0]! - LEAKS) / (BOILS - LEAKS));
    this.sides();
    this.hurt = this.open || v.dents.length > 0 || this.cells.some((c) => c > 0.01);
    this.version++;
  }

  /** How hard the broken radiator steams, 0..1. */
  boil = 0;

  /** The front doors and the mirrors, by the dents beside them and the scrapes along them. */
  private sides(): void {
    const v = this.v;
    const model = carModel(v.kind);
    const door = shedsDoors(model) ? doorKit(model, 0, 1)?.place : null;
    if (!door) return;
    for (const [side, id, mirror] of [[1, PANEL.doorL, PANEL.mirrorL], [-1, PANEL.doorR, PANEL.mirrorR]] as const) {
      let bad = 0;
      let knock = 0;
      for (const d of v.dents) {
        if (d.lx * side < v.halfW * 0.4) continue;
        const gap = Math.max(0, d.lz - door.hingeZ, door.rearZ - d.lz);
        // (A blow on the nose's corner springs the door behind it too, by less.)
        bad = Math.max(bad, d.depth * Math.max(0, 1 - gap / 1.3) * (Math.abs(d.nx) > Math.abs(d.nz) ? 1 : 1.2));
        knock = Math.max(knock, Math.abs(d.lz - door.hingeZ) < 0.9 ? d.depth : 0);
      }
      const at = Math.floor(((door.hingeZ / v.halfL + 1) / 2) * WEAR_CELLS);
      knock += 0.16 * this.scraped[at * 4 + (side > 0 ? 0 : 1)]!;
      this.place(id, bad / (0.9 + 0.2 * own(v.id, id)), SWINGS, TORN);
      const k = knock / (0.85 + 0.3 * own(v.id, mirror));
      // (It goes with its door.)
      this.place(mirror, this.panel[id] === LOOSE.gone ? SNAPS * 2 : k, SNAPS, SNAPS * 1.5);
    }
  }

  private place(id: number, bad: number, loose: number, gone: number): void {
    const next = bad >= gone ? LOOSE.gone : bad >= loose ? LOOSE.loose : LOOSE.fast;
    if (next === LOOSE.gone && this.panel[id] !== next) this.shed.push(id);
    this.panel[id] = next;
    this.give[id] = clamp01((bad - loose) / (gone - loose));
  }

  /** Notes that `out` panes are gone (carGlass.breakPanes: -1 when all are whole). */
  lose(out: number): void {
    if (this.panes >= 0 && out > this.panes) this.fallen += out - this.panes;
    this.panes = Math.max(0, out);
  }
  private fallen = 0;

  /** How many panes fell out since the last call. */
  takeFallen(): number {
    const n = this.fallen;
    this.fallen = 0;
    return n;
  }

  /** The panels that came off since the last call. */
  takeShed(): readonly number[] {
    if (!this.shed.length) return NONE;
    const s = this.shed;
    this.shed = [];
    return s;
  }

  /**
   * The car ground along something at the world point (x, z) at `speed` for about a fifteenth of a second: the paint goes
   * from there back, the way the wall ran along it.
   */
  scrape(x: number, z: number, speed: number): void {
    const v = this.v;
    const [fx, fz] = [Math.sin(v.heading), Math.cos(v.heading)];
    const [ox, oz] = [x - v.pos.x, z - v.pos.z];
    const long = ox * fx + oz * fz;
    const across = ox * fz - oz * fx;
    const side = Math.abs(across) / v.halfW > Math.abs(long) / v.halfL;
    const face = side ? (across > 0 ? 0 : 1) : long > 0 ? 2 : 3;
    const [at, half] = side ? [long, v.halfL] : [across, v.halfW];
    const slide = side ? v.vel.x * fx + v.vel.z * fz : v.vel.x * fz - v.vel.z * fx;
    const by = Math.min(0.12, 0.004 * speed);
    for (let i = 0; i < WEAR_CELLS; i++) {
      const d = (((i + 0.5) / WEAR_CELLS) * 2 - 1) * half - at;
      // (Behind the point of contact, seen along the way it slides: up to a metre and a half; ahead of it a hand's breadth.)
      const k = 1 - Math.abs(d) / (d * slide < 0 ? 1.5 : 0.25);
      if (k <= 0) continue;
      const o = i * 4 + face;
      this.scraped[o] = Math.min(1, this.scraped[o]! + by * k);
      if (this.scraped[o]! > this.cells[o]!) this.cells[o] = this.scraped[o]!;
    }
    this.sides();
    this.hurt = true;
    this.version++;
  }

  /**
   * `dt` seconds at `speed` over the ground: `loose` earth or a paved road, `wet` 0..1, `rain` 0..1 falling on it, `inWater`
   * the sea over its wheels.
   */
  soil(dt: number, speed: number, loose: boolean, wet: number, rain: number, inWater: boolean): void {
    const [d0, m0] = [this.dust, this.mud];
    const go = clamp01((speed - 2) / 18) * dt;
    if (loose && wet > 0.25) {
      this.mud = Math.min(1, this.mud + go / 14);
      this.dust = Math.max(0, this.dust - go / 25);
    } else if (loose) this.dust = Math.min(1, this.dust + go / 28);
    // Rain takes the dust in under a minute and the mud in about two; a dip washes it off.
    const wash = inWater ? 1 : loose ? 0 : rain * 0.05;
    this.dust = Math.max(0, this.dust - wash * dt * 0.6);
    this.mud = Math.max(0, this.mud - wash * dt * 0.25);
    this.drift += Math.abs(this.dust - d0) + Math.abs(this.mud - m0);
    if (this.drift > 0.004) {
      this.drift = 0;
      this.version++;
    }
  }
  private drift = 0;

  /** Writes what is shown into `u` (the panels' places apart: see pose); `beaten`: the dents as High's paint reads them. */
  show(u: WearUniforms, beaten: boolean): void {
    u.wearCells.value.set(this.cells);
    u.wearDirt.value.set(this.dust, this.mud);
    setDents(u, this.v.dents, beaten);
  }

  /** Places the panels at `time` (s), the car moving at `speed`; `low` is how high the bumpers' undersides stand off the road. */
  pose(u: WearUniforms, lines: PanelLines, time: number, speed: number, low: number): void {
    const hw = this.v.halfW;
    const wind = Math.min(1, Math.abs(speed) / 28);
    const t = time + (this.v.id % 7);
    const dt = Math.min(0.1, Math.max(0, time - this.posedAt));
    this.posedAt = time;
    for (let id = 1; id < PANELS; id++) {
      const m = u.panelPose.value[id]!;
      const state = this.panel[id];
      if (state === LOOSE.fast && !(id >= PANEL.mirrorL && this.panel[id - 2] === LOOSE.loose)) {
        m.identity();
        continue;
      }
      if (state === LOOSE.gone) {
        // (Every corner in one point under the road: nothing is drawn.)
        m.makeScale(0, 0, 0);
        continue;
      }
      const give = this.give[id]!;
      // A rattle of two notes, quicker and wider the faster it goes.
      const shake = wind * wind * (Math.sin(t * 37) + 0.6 * Math.sin(t * 61 + 1)) + 0.25 * wind * Math.sin(t * 17);
      if (id === PANEL.bonnet || id === PANEL.boot) {
        const lid = id === PANEL.bonnet ? lines.bonnet : lines.boot;
        if (!lid) continue;
        const end = id === PANEL.bonnet ? -1 : 1;
        // (The wind gets under a badly sprung bonnet and throws it up against the windscreen.)
        const up = id === PANEL.bonnet && give > 0.55 ? 0.95 * clamp01((speed - 14) / 9) : 0;
        this.blown[id] = this.blown[id]! + (up - this.blown[id]!) * (1 - Math.exp(-dt * (up > this.blown[id]! ? 7 : 2)));
        const lift = 0.055 + 0.13 * give + this.blown[id]! + (id === PANEL.bonnet ? 0.05 * wind * (0.4 + give) : 0) + 0.014 * (0.5 + give) * shake;
        about(m, 0, lid.hinge[0], lid.hinge[1], E.set(end * Math.max(0.02, lift), 0, 0.03 * give * (own(this.v.id, id) - 0.5) + 0.004 * shake));
      } else if (id >= PANEL.doorL) {
        this.swing(m, id, give, shake, wind, dt);
      } else {
        const line = id === PANEL.front ? lines.front : lines.rear;
        if (!line?.length) continue;
        const end = id === PANEL.front ? 1 : -1;
        const held = this.held[id]!;
        const last = line[line.length - 1]!;
        // It hangs no lower than a hand off the road.
        const most = Math.max(0.03, (low - 0.05) / (1.85 * hw));
        const drop = Math.min(most, (0.05 + 0.07 * give) * (1 + 0.12 * shake) + 0.004 * shake);
        about(m, held * last[0], last[1], last[2], E.set(0, held * end * (0.025 + 0.05 * give + 0.006 * shake), held * drop));
      }
    }
    this.pace = speed;
  }

  private posedAt = 0;
  /** How far the wind has a lid up, and how far a door stands open and how fast it swings (rad). */
  private readonly blown = new Float32Array(PANELS);
  private readonly ajar = new Float32Array(PANELS);
  private readonly swinging = new Float32Array(PANELS);
  private pace = 0;
  /** How far someone getting in or out holds a loose door open (rad; 0: nobody does). */
  readonly pulled = new Float32Array(PANELS);

  /**
   * A loose door on its hinges (they are at its front): the wind pushes it to, the brakes and a turn the other way throw it
   * open, and it droops by its bent hinge. A loose mirror hangs down by its wire.
   */
  private swing(m: THREE.Matrix4, id: number, give: number, shake: number, wind: number, dt: number): void {
    const v = this.v;
    const model = carModel(v.kind)!;
    const side = id === PANEL.doorL || id === PANEL.mirrorL ? 1 : -1;
    const door = doorKit(model, 0, side)!.place;
    const leaf = side > 0 ? PANEL.doorL : PANEL.doorR;
    const loose = this.panel[leaf] === LOOSE.loose;
    if (id === leaf && this.pulled[id]! > 0) {
      this.ajar[id] = this.pulled[id]!;
      this.pulled[id] = 0;
    }
    else if (id === leaf && dt > 0) {
      const rest = (0.1 + 0.42 * this.give[leaf]!) * (1 - 0.65 * wind);
      const slowing = clamp01((this.pace - v.forwardSpeed) / dt / 12);
      const aside = side * v.angVel * v.forwardSpeed * 0.16;
      this.swinging[id] = (this.swinging[id]! + (26 * (rest - this.ajar[id]!) + 14 * slowing - aside) * dt) * Math.exp(-3.2 * dt);
      this.ajar[id] = Math.min(1.05, Math.max(0.05, this.ajar[id]! + this.swinging[id]! * dt));
      if (this.ajar[id] === Math.fround(0.05) || this.ajar[id] === Math.fround(1.05)) this.swinging[id] = -0.3 * this.swinging[id]!;
    }
    if (loose) about(m, side * door.hingeX, door.sillY, door.hingeZ, E.set(-0.012 - 0.05 * this.give[leaf]!, -side * (this.ajar[leaf]! + 0.01 * shake), 0));
    else m.identity();
    if (id === leaf || this.panel[id] !== LOOSE.loose) return;
    // (Turned down about its foot, on the door as it stands.)
    about(HANG, side * (door.outX - 0.02), v.spec.height * 0.68, door.hingeZ - 0.15, E.set(0.25 + 0.1 * shake, side * 0.5, -side * (0.9 + 0.3 * give + 0.12 * shake)));
    m.multiply(HANG);
  }
}

/** What `dust` and `mud` make of a dark tyre, a bright rim and a whole body seen from afar: factors on their colours. */
export function dirtTints(dust: number, mud: number, tyre: THREE.Color, rim: THREE.Color, body: THREE.Color): void {
  const d = 0.7 * dust * (1 - mud);
  tyre.setRGB(1 + 3 * d + mud, 1 + 2.3 * d + 0.4 * mud, 1 + 1.5 * d);
  rim.setRGB((1 - 0.4 * d) * (1 - 0.72 * mud), (1 - 0.5 * d) * (1 - 0.8 * mud), (1 - 0.62 * d) * (1 - 0.86 * mud));
  // (Afar the paint's own colour is mixed, not multiplied: see drawParts.)
  body.setRGB(0.29, 0.225, 0.145).lerp(MUD, mud);
}
const MUD = new THREE.Color(0.105, 0.07, 0.042);

const NONE: readonly number[] = [];
const E = new THREE.Euler();
const Q = new THREE.Matrix4();
const HANG = new THREE.Matrix4();

/** `m`: turned by `e` about the point (x, y, z). */
function about(m: THREE.Matrix4, x: number, y: number, z: number, e: THREE.Euler): void {
  m.makeTranslation(x, y, z).multiply(Q.makeRotationFromEuler(e)).multiply(Q.makeTranslation(-x, -y, -z));
}
