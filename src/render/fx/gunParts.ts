// The parts of a modelled gun (weaponModels.ts) that move on their own, picked out of its merged geometry: the action
// (a pistol's slide, an SMG's cocking knob, a shotgun's pump, a sniper rifle's bolt) and the magazine. Each vertex
// gets `aPart` (0 the gun, 1 the action, 2 the magazine), and the crowd's gun material moves them per instance
// (`instanceAction`: back and up in the weapon frame; `instanceMag`: an offset in the weapon frame), so the slide
// slams back, the pump is worked and a magazine leaves in the hand and comes back in one draw per gun kind, as before.
//
// The parts are found by their colour and where their triangles lie, against the palette and the part outlines of
// weaponModels.ts (tests/unit/gunfight.test.ts counts each so that a change there shows up here).

import * as THREE from 'three';
import type { GunId } from '../weaponModels';

export const PART_GUN = 0;
export const PART_ACTION = 1;
export const PART_MAG = 2;

// weaponModels.ts's palette, as its merge() writes it (linear rgb of the hex).
const STEEL = 0xa2a6ad;
const BLUED = 0x41454c;
const POLYMER = 0x2b2c2f;
const WOOD = 0x9a6436;
const WOOD_DARK = 0x5d3a1e;
const BORE = 0x050505;

interface Tri {
  /** Centroid, normal and area of the triangle, and its colour. */
  c: THREE.Vector3;
  n: THREE.Vector3;
  area: number;
  is(hex: number): boolean;
}

type Rule = (t: Tri) => number;

const RULES: Readonly<Record<GunId, Rule>> = {
  // The slide is everything over the frame's top (y -0.0155), its own underside included (the frame's top faces up),
  // but the barrel's crown and bore standing out of its front, which stay with the muzzle.
  pistol: (t) => {
    if ((t.is(STEEL) || t.is(BORE)) && t.c.z > 0.19) return PART_GUN;
    return t.c.y > -0.0153 || (Math.abs(t.c.y + 0.0155) < 3e-4 && t.n.y < -0.5) ? PART_ACTION : PART_GUN;
  },
  smg: (t) => {
    if (t.is(BLUED) && t.c.x > 0.02 && t.c.z > 0.196 && t.c.z < 0.214 && t.c.y > 0.009 && t.c.y < 0.023) return PART_ACTION;
    if (t.is(BLUED) && t.c.z > 0.155 && t.c.z < 0.215 && t.c.y > -0.17 && t.c.y < -0.035 && Math.abs(t.c.x) < 0.014) return PART_MAG;
    if (t.is(POLYMER) && t.c.y < -0.165 && t.c.z > 0.16 && t.c.z < 0.22) return PART_MAG;
    return PART_GUN;
  },
  shotgun: (t) => ((t.is(WOOD) || t.is(WOOD_DARK)) && t.c.z > 0.2 ? PART_ACTION : PART_GUN),
  rifle: (t) => (t.is(BLUED) && t.c.y < -0.058 && t.c.z > 0.14 && t.c.z < 0.25 ? PART_MAG : PART_GUN),
  sniper: (t) => {
    if (t.is(STEEL) && t.c.x < -0.008 && t.c.z > 0.008 && t.c.z < 0.032) return PART_ACTION;
    if (t.is(BLUED) && Math.abs(t.c.x) < 0.0152 && t.c.y > -0.086 && t.c.y < -0.034 && t.c.z > 0.114 && t.c.z < 0.186 && t.area > 3e-4) return PART_MAG;
    return PART_GUN;
  },
  rocket: () => PART_GUN,
};

/** `aPart` for each vertex of gun `id`'s merged geometry (non-indexed: three vertices a triangle). */
export function gunPartMask(id: GunId, geo: THREE.BufferGeometry): Float32Array {
  const p = geo.getAttribute('position');
  const nor = geo.getAttribute('normal');
  const col = geo.getAttribute('color');
  const out = new Float32Array(p.count);
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const d = new THREE.Vector3();
  const tint = new THREE.Color();
  const lin = new THREE.Color();
  const t: Tri = {
    c: new THREE.Vector3(),
    n: new THREE.Vector3(),
    area: 0,
    is: (hex) => {
      lin.setHex(hex);
      return Math.abs(lin.r - tint.r) + Math.abs(lin.g - tint.g) + Math.abs(lin.b - tint.b) < 1e-4;
    },
  };
  const rule = RULES[id];
  for (let i = 0; i + 2 < p.count; i += 3) {
    a.fromBufferAttribute(p, i);
    b.fromBufferAttribute(p, i + 1);
    d.fromBufferAttribute(p, i + 2);
    t.c.copy(a).add(b).add(d).divideScalar(3);
    b.sub(a);
    d.sub(a);
    t.area = b.cross(d).length() / 2;
    t.n.fromBufferAttribute(nor, i).add(a.fromBufferAttribute(nor, i + 1)).add(a.fromBufferAttribute(nor, i + 2)).normalize();
    tint.setRGB(col.getX(i), col.getY(i), col.getZ(i));
    out.fill(rule(t), i, i + 3);
  }
  return out;
}

/**
 * Where the spent case leaves each gun (its ejection port, weapon frame: x to the gun's left, so the port on its right
 * is at -x), and where the off hand takes the magazine (its base), or null.
 */
export const EJECT_PORT: Readonly<Record<GunId, readonly [number, number, number] | null>> = {
  pistol: [-0.014, 0.01, 0.096],
  smg: [-0.022, 0.008, 0.12],
  shotgun: [-0.022, 0.004, 0.075],
  rifle: [-0.017, 0.003, 0.09],
  sniper: [-0.018, 0.008, 0.11],
  rocket: null,
};

export const MAG_GRAB: Readonly<Record<GunId, readonly [number, number, number] | null>> = {
  pistol: null,
  smg: [0, -0.165, 0.19],
  shotgun: null,
  rifle: [0, -0.19, 0.215],
  sniper: [0, -0.085, 0.15],
  rocket: null,
};

/** Moves a gun's action and magazine by their per-instance offsets (see the file comment). */
export function gunPartsShader(shader: THREE.WebGLProgramParametersWithUniforms): void {
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nattribute float aPart;\nattribute vec2 instanceAction;\nattribute vec3 instanceMag;')
    .replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
transformed += ( 1.0 - step( 0.5, abs( aPart - 1.0 ) ) ) * vec3( 0.0, instanceAction.y, - instanceAction.x ) + ( 1.0 - step( 0.5, abs( aPart - 2.0 ) ) ) * instanceMag;`,
    );
}
