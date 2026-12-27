// Printed roof plans and short projected shadows. A cap on the projection
// keeps the narrow streets between Cedar's towers clear even at small scales.
import { harbourBlocks, harbourBuildings, PRODUCE_STANDS, QUAY } from '../world/country/harbour';
import { FREIGHT, INLET_BANK, INLET_EDGE, inletKerbs, SILOS, TIDEGLASS, WORKSHOPS } from '../world/country/inlet';
import { LANE, lanternWalk, NOODLES } from '../world/country/lanternLane';
import { CAPSTAN, MARINER } from '../world/country/inletRow';
import { MERIDIAN } from '../world/country/meridian';
import { PAVILION } from '../world/country/raven';
import { STEAM_CLOCK } from '../world/country/steamClock';
import { CANOPY, HALL_X, PASSAGE_Z, PLANTERS, ROOF_Y, WINDWARD_DECK } from '../world/country/windward';
import { insetRect, rectCX, rectCZ, type CityLayout, type Rect } from '../world/layout';
import type { Ctx } from './cityMap';

const SHADE = '#473b3948';
const EDGE = '#514235a8';
const LIGHT = '#fff6dc97';

function disc(ctx: Ctx, x: number, z: number, r: number, fill: string | CanvasGradient): void {
  ctx.beginPath();
  ctx.arc(x, z, r, 0, 2 * Math.PI);
  ctx.fillStyle = fill;
  ctx.fill();
}

function rim(ctx: Ctx, r: Rect, k: number, ink = EDGE): void {
  ctx.strokeStyle = ink;
  ctx.lineWidth = Math.min(1.45, 0.86 / k);
  ctx.strokeRect(r.minX, r.minZ, r.maxX - r.minX, r.maxZ - r.minZ);
}

export function roof(ctx: Ctx, r: Rect, k: number, height: number, colour: string, gable = false): void {
  const { minX: x, minZ: z, maxX: u, maxZ: v } = r;
  const w = u - x, d = v - z;
  const s = Math.min(0.33 * height, 0.1 * height + 4);
  ctx.beginPath();
  ctx.moveTo(u, z);
  ctx.lineTo(u + s, z + s);
  ctx.lineTo(u + s, v + s);
  ctx.lineTo(x + s, v + s);
  ctx.lineTo(x, v);
  ctx.fillStyle = SHADE;
  ctx.fill();
  ctx.fillStyle = colour;
  ctx.fillRect(x, z, w, d);
  if (gable) {
    ctx.fillStyle = '#fff4cf5c';
    ctx.fillRect(x, z, w, d / 2);
    ctx.fillStyle = LIGHT;
    ctx.fillRect(x, rectCZ(r) - 0.6, w, 0.6);
  }
  if (k > 0.45) rim(ctx, r, k);
}

export function tank(ctx: Ctx, x: number, z: number, r: number, h: number): void {
  const s = h * 0.27;
  ctx.beginPath();
  ctx.moveTo(x, z);
  ctx.lineTo(x + s, z + s);
  ctx.lineWidth = 2 * r;
  ctx.lineCap = 'round';
  ctx.strokeStyle = SHADE;
  ctx.stroke();
  ctx.lineCap = 'butt';
  disc(ctx, x, z, r, '#756652');
  disc(ctx, x - 0.1 * r, z - 0.1 * r, r * 0.76, '#cab69a');
  disc(ctx, x, z, r * 0.31, '#907563');
}

/** The same four crowns as the glass towers, in order of construction. */
function tower(ctx: Ctx, r: Rect, k: number, style: number): void {
  rim(ctx, insetRect(r, 1.6), k, LIGHT);
  const p = insetRect(r, 4.9);
  const w = p.maxX - p.minX, d = p.maxZ - p.minZ;
  if (style === 3) {
    const radius = Math.min(w, d) / 2;
    disc(ctx, rectCX(p), rectCZ(p), radius, '#507377');
    disc(ctx, rectCX(p) - 0.65, rectCZ(p) - 0.65, radius - 1, '#c2d1c6');
    return;
  }
  ctx.fillStyle = style === 1 ? '#c1c9c1' : '#93acaa';
  ctx.fillRect(p.minX, p.minZ, w, d);
  rim(ctx, p, k, '#31575cac');
  if (k < 0.9) return;
  ctx.fillStyle = LIGHT;
  if (style === 2) {
    for (let x = r.minX + 3; x < r.maxX - 1; x += 2.1) ctx.fillRect(x, r.minZ + 2, 0.62, r.maxZ - r.minZ - 4);
  } else ctx.fillRect(p.minX, p.minZ, 1.3, d);
}

function globe(ctx: Ctx, k: number): void {
  const { x, z, r } = TIDEGLASS;
  disc(ctx, x, z, 40, '#99b5ac');
  disc(ctx, x, z, 37, '#d8cfbb');
  disc(ctx, x + 5, z + 5, r, SHADE);
  disc(ctx, x, z, r, '#7f674e');
  disc(ctx, x, z, r - 1.8, '#c69763');
  const glass = ctx.createRadialGradient(x - 7, z - 8, 0, x, z, 20);
  glass.addColorStop(0, '#c2e9d8');
  glass.addColorStop(0.64, '#549ca0');
  glass.addColorStop(1, '#2f606d');
  disc(ctx, x, z, 20, glass);
  if (k < 0.67) return;
  ctx.beginPath();
  const vertex = (i: number, j: number, start: boolean) => {
    const a = (i + 0.5 * j) * Math.PI / 6;
    const radius = 20 * Math.sin(j * Math.PI / 6);
    const u = x + radius * Math.cos(a), v = z + radius * Math.sin(a);
    if (start) ctx.moveTo(u, v);
    else ctx.lineTo(u, v);
  };
  for (let j = 1; j <= 3; j++) for (let i = 0; i < 12; i++) {
    vertex(i, j - 1, true);
    vertex(i, j, false);
    vertex(i + 1, j, false);
    if (j > 1) {
      vertex(i, j, true);
      vertex(i + 1, j - 1, false);
    }
  }
  ctx.strokeStyle = '#f9eac78c';
  ctx.lineWidth = Math.min(0.6, 0.84 / k);
  ctx.stroke();
}

const kerbs = inletKerbs(8);
export function kilnPoint(ctx: Ctx, k: number): void {
  ctx.beginPath();
  for (let i = 0; i + 3 < INLET_EDGE.length; i += 2) {
    if (INLET_BANK[i / 2] !== 'rock') continue;
    ctx.moveTo(INLET_EDGE[i]!, INLET_EDGE[i + 1]!);
    ctx.lineTo(INLET_EDGE[i + 2]!, INLET_EDGE[i + 3]!);
  }
  ctx.lineWidth = 4;
  ctx.strokeStyle = '#918a71';
  ctx.stroke();
  ctx.beginPath();
  for (const p of kerbs.blocks) {
    ctx.moveTo(p[0]!, p[1]!);
    for (let i = 2; i < p.length; i += 2) ctx.lineTo(p[i]!, p[i + 1]!);
    ctx.closePath();
  }
  ctx.fillStyle = '#c9bba7';
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = '#e3dbce';
  ctx.stroke();
  for (const b of WORKSHOPS) {
    roof(ctx, b, k, b.height, '#8d8982');
    const pitch = (b.maxX - b.minX) / b.bays;
    for (let i = 0; i < b.bays; i++) {
      const x = b.minX + (i + 1) * pitch;
      ctx.fillStyle = '#c1b9a6';
      ctx.fillRect(x - pitch, b.minZ + 0.6, pitch * 0.57, b.maxZ - b.minZ - 1.2);
      ctx.fillStyle = '#436b71';
      ctx.fillRect(x - 1.5, b.minZ, 1.5, b.maxZ - b.minZ);
    }
    rim(ctx, b, k);
  }
  if (k > 0.78) for (const b of FREIGHT) roof(ctx, b, k, b.height, '#b5895f');
  for (let j = 0; j < SILOS.count; j++) {
    tank(ctx, SILOS.x + (2 * j + 1 - SILOS.count) * SILOS.r, SILOS.z, SILOS.r, 18);
  }
  globe(ctx, k);
}

/** The deck sits over open water. Keep the cross-hall arcade readable through the middle sail. */
export function windward(ctx: Ctx, k: number): void {
  rim(ctx, insetRect(WINDWARD_DECK, 1.2), k, LIGHT);
  roof(ctx, CANOPY, k, ROOF_Y, '#447279');
  const l = HALL_X - 16.2, r = HALL_X + 16.2;
  for (let i = -2; i <= 2; i++) {
    const z = PASSAGE_Z + 11 * i;
    for (const side of [-1, 1]) {
      const v = z + side * 5.5;
      ctx.beginPath();
      ctx.moveTo(l, z - 1.3);
      ctx.quadraticCurveTo(HALL_X, z + 0.8, r, z - 1.3);
      ctx.quadraticCurveTo(r - 4, z + 2 * side, r - 0.52, v);
      ctx.lineTo(l + 0.52, v);
      ctx.quadraticCurveTo(l + 4, z + 2 * side, l, z - 1.3);
      ctx.fillStyle = side === -1 ? '#fffbea' : '#b9d2ce';
      ctx.fill();
    }
    if (k > 1) for (const x of [l, r]) disc(ctx, x, z - 1.3, 0.86, '#cf9861');
  }
  ctx.fillStyle = '#ffedc655';
  ctx.fillRect(WINDWARD_DECK.minX, PASSAGE_Z - 2, CANOPY.minX - WINDWARD_DECK.minX, 4);
  ctx.fillRect(CANOPY.maxX, PASSAGE_Z - 2, WINDWARD_DECK.maxX - CANOPY.maxX, 4);
  if (k > 0.7) for (const { x, z } of PLANTERS) disc(ctx, x, z, 1.6, '#668459');
}

function lookout(ctx: Ctx, k: number): void {
  // Contract the observation ring to the tower footprint to keep Pacific Way clear.
  const { x, z } = MERIDIAN;
  disc(ctx, x + 3, z + 3, 13, SHADE);
  disc(ctx, x, z, 13, '#3d6368');
  disc(ctx, x, z, 11.7, '#e7e7d4');
  disc(ctx, x, z, 9.9, '#82abaa');
  if (k > 0.9) {
    ctx.beginPath();
    for (let i = 0; i < 20; ++i) {
      const a = i * Math.PI / 10;
      ctx.moveTo(x, z);
      ctx.lineTo(x + 10 * Math.cos(a), z + 10 * Math.sin(a));
    }
    ctx.lineWidth = 0.74;
    ctx.strokeStyle = LIGHT;
    ctx.stroke();
  }
  disc(ctx, x, z, 6.2, '#41666d');
  disc(ctx, x - 0.3, z - 0.4, 4.4, '#e3b77a');
  disc(ctx, x - 0.4, z - 0.5, 1.8, '#fff9cf');
}

export function cedarHarbour(ctx: Ctx, layout: CityLayout, k: number): void {
  for (const b of harbourBlocks) rim(ctx, insetRect(b, 4), k, '#8b775a65');
  for (const z of [16, 116, 211]) {
    ctx.fillStyle = '#cec8b7';
    ctx.fillRect(-3639, z - 3, 25, 6);
  }
  ctx.fillRect(-3319, 225, 22, 27);
  if (k > 0.85) {
    ctx.beginPath();
    ctx.moveTo(lanternWalk[0]!, lanternWalk[1]!);
    for (let i = 2; i < lanternWalk.length; i += 2) ctx.lineTo(lanternWalk[i]!, lanternWalk[i + 1]!);
    ctx.lineWidth = 6.5;
    ctx.strokeStyle = '#eee4cb';
    ctx.stroke();
  }
  let n = 0;
  for (const b of harbourBuildings) {
    const { minX: x, minZ: z } = b;
    const w = b.maxX - x;
    if (b.kind === 'glass') {
      roof(ctx, b, k, b.h, b.h > 82 ? '#4c676e' : '#688284');
      tower(ctx, b, k, n++ % 4);
    } else if (b.kind === 'market') {
      roof(ctx, b, k, b.h, '#ad6042', true);
      roof(ctx, { ...b, minZ: rectCZ(b) - 7, maxZ: rectCZ(b) + 7 }, k, 3, '#8d463b', true);
      ctx.fillStyle = '#ce9d69';
      for (const u of PRODUCE_STANDS) ctx.fillRect(u - 2, 106, 4, 4);
    } else {
      roof(ctx, b, k, b.h, b.h > 15 ? '#a77a67' : '#b39074');
      if (k > 0.7) {
        rim(ctx, insetRect(b, 1.6), k, LIGHT);
        ctx.fillStyle = LIGHT;
        for (const f of [0.22, 0.5, 0.78]) ctx.fillRect(x + w * f - 1.1, rectCZ(b) - 2.2, 2.2, 4.4);
        if (b.h > 15) tank(ctx, x + w * 0.24, z + 3.6, 1.6, 3.6);
      }
    }
  }

  const h = CAPSTAN, m = MARINER;
  roof(ctx, m, k, m.h, '#597771');
  ctx.fillStyle = '#ddad57';
  ctx.fillRect(m.minX + 4.5, m.maxZ - 0.45, 15, 2.9);
  ctx.beginPath();
  ctx.moveTo(h.minX, h.minZ);
  ctx.lineTo(h.maxX, h.minZ);
  ctx.arc(h.x, h.z, h.radius, 0, Math.PI / 2);
  ctx.lineTo(h.minX, h.maxZ);
  ctx.closePath();
  ctx.fillStyle = '#996647';
  ctx.fill();
  ctx.strokeStyle = EDGE;
  ctx.lineWidth = Math.min(1.1, 0.85 / k);
  ctx.stroke();
  if (k > 1) {
    rim(ctx, insetRect(m, 1.5), k, LIGHT);
    ctx.fillStyle = LIGHT;
    for (const u of [4, 16]) ctx.fillRect(h.minX + u, h.minZ + 1.6, 3.2, 2.2);
  }
  lookout(ctx, k);
  if (k > 1.2) {
    const { x, z } = STEAM_CLOCK;
    disc(ctx, x, z, 3.4, '#927351');
    disc(ctx, x, z, 2.7, '#f9e2b0');
    disc(ctx, x, z, 1.5, '#65453a');
    roof(ctx, LANE.loftRoof, k, 3.2, '#517673');
    roof(ctx, NOODLES.canopy, k, NOODLES.clearance, '#326965');
    // Two red gates across the lighter stone. The lanterns span this walk.
    ctx.fillStyle = '#b05636';
    ctx.fillRect(-3561.24, 101.27, 10.39, 0.86);
    ctx.fillRect(-3567.15, 29.57, 14.3, 0.86);
  }

  // The five permanent moorings, independent of the player's speedboat.
  if (k < 0.7) return;
  for (let i = layout.country.firstProp; i < layout.props.length; i++) {
    const p = layout.props[i]!;
    if (p.kind !== 'boat' || p.x > QUAY.minX) continue;
    ctx.beginPath();
    ctx.moveTo(p.x - 1.5, p.z + 5);
    ctx.lineTo(p.x - 1.5, p.z - 3);
    ctx.lineTo(p.x, p.z - 7);
    ctx.lineTo(p.x + 1.5, p.z - 3);
    ctx.lineTo(p.x + 1.5, p.z + 5);
    ctx.fillStyle = '#f0ebd4';
    ctx.fill();
    ctx.fillStyle = '#46707b';
    ctx.fillRect(p.x - 1, p.z - 1.2, 2, 3.4);
  }
}

/** Two overlapping cedar sails on the summit, meeting off centre. */
export function pavilion(ctx: Ctx, k: number): void {
  ctx.save();
  ctx.translate(PAVILION.x, PAVILION.z);
  for (const side of [1, -1]) {
    ctx.beginPath();
    ctx.moveTo(10.7 * side, -6.9);
    ctx.quadraticCurveTo(12.5 * side, 0, 10.7 * side, 6.9);
    ctx.lineTo(0.7, 8.2);
    ctx.lineTo(2.1, -8.2);
    ctx.closePath();
    ctx.fillStyle = side === 1 ? '#725442' : '#ac7550';
    ctx.fill();
    ctx.lineWidth = Math.min(1.4, 0.9 / k);
    ctx.strokeStyle = EDGE;
    ctx.stroke();
  }
  ctx.restore();
}
