// When a ground-floor front is lit, by the hour: one rule for its glass (storefronts.ts), the lamp in its doorway
// (facadeShader.ts, the trim's glow) and the light on the pavement before it (lightSprites.ts), so none burns without
// the others.

import { BANK_OPEN } from '../../world/shops';

/** A front's hours: from `open` to `close` (past 24 runs into the next morning; 24 hours or more never shuts). */
export interface FrontHours {
  open: number;
  close: number;
}

/** Never shuts: the diner, the gun shop, loading bays. */
export const ALWAYS_OPEN: FrontHours = { open: 0, close: 24 };
/** The bank's hall is lit in banking hours only (world/shops.ts). */
export const BANK_HOURS: FrontHours = BANK_OPEN;

/** Whether a front of these hours is open at `hours` (any number, wrapped to a day). */
export function openAt(h: FrontHours, hours: number): boolean {
  if (h.close - h.open >= 24) return true;
  let t = ((hours % 24) + 24) % 24;
  if (t < h.open) t += 24;
  return t < h.close;
}

/** `openAt` in GLSL: 1 while a front of hours `h` (open, close) is open at `hour` (0 to 24). */
export const OPEN_AT_GLSL = /* glsl */ `
float openAt(vec2 h, float hour) {
  if (h.y - h.x >= 24.0) return 1.0;
  return (hour < h.x ? hour + 24.0 : hour) < h.y ? 1.0 : 0.0;
}`;

/** How a lobby's light goes down after the evening, from full to 0.3 with the building's occupancy. */
export const LOBBY_DIM_GLSL = /* glsl */ `
float lobbyDim(float occ) {
  return 0.3 + 0.7 * clamp(occ / 0.6, 0.0, 1.0);
}`;

/** Whose light a lamp or a pool on the pavement is, and so when it burns (`frontLit`). */
export const FRONT_LIGHT = { shop: 0, lobby: 1, home: 2, lamp: 3, porch: 4 } as const;
export type FrontLight = keyof typeof FRONT_LIGHT;

/** A shop's hours packed in a whole number under 10,000 (half hours: opening x 100 + closing), as its lamps and pools carry them. */
export function packHours(h: FrontHours): number {
  return Math.round(h.open * 2) * 100 + Math.round(h.close * 2);
}

/**
 * How bright (0 to 1) a front's lamp and the light before it are at `hour` with window occupancy `occ`: a shop's by its
 * packed hours `sd` (out when it shuts), a lobby's dimming after the evening, a house's windows and porch by their seed
 * `sd` (0 to 1) against the occupancy, a plain lamp always.
 */
export function frontLit(kind: FrontLight, sd: number, hour: number, occ: number): number {
  switch (kind) {
    case 'shop':
      return openAt({ open: Math.floor(sd / 100) / 2, close: (sd % 100) / 2 }, hour) ? 1 : 0;
    case 'lobby':
      return 0.75 * (0.3 + 0.7 * Math.min(Math.max(occ / 0.6, 0), 1));
    case 'home':
      return sd <= occ * 1.3 ? 1 : 0;
    case 'porch':
      return sd <= 0.45 + occ ? 1 : 0;
    case 'lamp':
      return 1;
  }
}

/** `frontLit` in GLSL; `cls` is FRONT_LIGHT's number. */
export const FRONT_LIT_GLSL = /* glsl */ `${OPEN_AT_GLSL}${LOBBY_DIM_GLSL}
float frontLit(float cls, float sd, float hour, float occ) {
  if (cls < 0.5) return openAt(vec2(floor(sd / 100.0), mod(sd, 100.0)) * 0.5, hour);
  if (cls < 1.5) return 0.75 * lobbyDim(occ);
  if (cls < 2.5) return step(sd, occ * 1.3);
  if (cls < 3.5) return 1.0;
  return step(sd, 0.45 + occ);
}`;
