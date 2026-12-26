// Two rows of older shopfronts on Elm, from Delorme to the far side of Sunset Ave.
// The same local frame (+z towards the kerb) lays out the shop, its pavement and the people on it.
import { CITY_SEED } from './constants';
import { frameAt, toWorld, type Frame } from './frame';
import type { CityLayout } from './layout';
import { frontKey, frontageSplit } from './shopFronts';
import type { Places } from './shops';
import { ORBIT_BUILDING } from './orbit';

export const EAST_ELM = 'East Elm';

/** Both the people and the shop fittings follow these shifts. */
export const KITCHEN_HOURS = { from: 6, until: 23 };
export const REPAIRS = { from: 8, until: 18 };
export const SUPPER = { from: REPAIRS.until, until: 20.5 };
export function elmDinner(hours: number): boolean {
  return hours >= SUPPER.from && hours < SUPPER.until;
}

// Facing the counter from the space at its end and the work mat from the front of the bench.
export const ELM_COOK = { x: -2.33, z: 0.73, yaw: Math.atan2(1, 0.4) };
// The end of the counter beside the TV shop. A waiting customer leaves the soup marker free.
export const ELM_COFFEE = { x: -2.22, z: 1.61, take: 1.82, finish: 2.88 };
export const CUP_RACK = { x: -1.922, z: 0.956, y: 1.058 };
export const ELM_TECH = { x: -1.37, z: 1.31, yaw: Math.atan2(-0.23, -0.66) };
export const ELM_POT = { x: -1.54, z: 0.61, y: 1.226 };
export const ELM_RADIO = { x: -1.686, z: 0.691, y: 0.953 };

export function onEastElm(layout: CityLayout, x: number, z: number): boolean {
  if (layout.plan.name !== 'lakefront' || layout.seed !== CITY_SEED || x < 158 || x > 335) return false;
  const road = x < 241 ? -175.2 + (x - 157) * 0.237 : -155.1 + (x - 251) * 0.07;
  return Math.abs(z - road) < 11;
}

type Stand = 'tent' | 'cart' | 'repair' | 'kitchen' | 'books' | 'vinyl' | 'bed';
export const FOOTPRINT = {
  tent: [2.18, 1.36, 1.18],
  cart: [1.02, 0.65, 1],
  kitchen: [3.6, 0.75, 0.98],
  repair: [1.89, 0.75, 0.875],
  books: [2.65, 0.85, 0.83],
  vinyl: [2.65, 0.85, 0.83],
  bed: [1.89, 0.75, 0.34],
} as const;
export interface ElmFront {
  frame: Frame;
  width: number;
  name: string;
  ink: number;
  tag: string;
  blade?: string;
  stands: [Stand, number][];
}

// Postal order along the south side, with a few working shops between them.
const fronts: [number, number, string, number, string, ElmFront['stands'], string?][] = [
  [
    357,
    0,
    'ROYAL LOANS',
    0x702925,
    'RUSH',
    [
      ['cart', -1.8],
      ['tent', 0.7],
    ],
    'LOANS',
  ],
  [358, 1, 'EAST ELM KITCHEN', 0x145050, 'HOT SOUP   •   FREE', [['kitchen', 0]]],
  [
    358,
    0,
    'NORTH STAR TV',
    0x293e58,
    'LUCK',
    [
      ['repair', -1.6],
      ['cart', 0.25],
    ],
  ],
  [
    359,
    0,
    'HÔTEL LUCERNE',
    0x77242b,
    'ELM',
    [
      ['tent', -1.9],
      ['tent', 0.55],
      ['cart', 2.7],
    ],
    'HOTEL',
  ],
  [354, 1, '7TH HAND BOOKS', 0x324737, 'PACKAGE CLUES', [['books', 0]]],
  [
    ORBIT_BUILDING,
    0,
    'CLUB ORBIT',
    0x312d4a,
    'NOVA',
    [
      ['tent', -1.6],
      ['cart', 0.55],
    ],
    'CLUB',
  ],
  [
    391,
    1,
    'ELM EXCHANGE',
    0x623b23,
    'VINYL',
    [
      ['vinyl', -0.75],
      ['cart', 1.65],
    ],
  ],
  [
    392,
    1,
    'SPARE PARTS',
    0x25494a,
    'MARS',
    [
      ['tent', -0.7],
      ['bed', 1.6],
    ],
  ],
  [
    365,
    2,
    'ROOMS BY THE WEEK',
    0x262e41,
    'ECHO',
    [
      ['tent', -1.4],
      ['tent', 1.1],
    ],
    'ROOMS',
  ],
  [
    365,
    1,
    'CAFÉ BLEU',
    0x1a4b69,
    'SOLO',
    [
      ['cart', -1.5],
      ['bed', 0.65],
    ],
  ],
];

export function elmFronts(layout: CityLayout, places: Places): Map<string, ElmFront> {
  const out = new Map<string, ElmFront>();
  if (layout.plan.name !== 'lakefront' || layout.seed !== CITY_SEED) return out;
  for (const [id, i, name, ink, tag, stands, blade] of fronts) {
    const b = layout.buildings.find((b) => b.id === id)!;
    const key = frontKey(id, 'N', i);
    if (places.behind(key) || b.special || !b.groundSides.includes('N')) continue;
    const r = b.tiers[0]!;
    const { edges } = frontageSplit(r.maxX - r.minX, null);
    const width = edges[i + 1]! - edges[i]!;
    const { x, z } = toWorld(b.frame, r.maxX - edges[i]! - width / 2, r.minZ);
    if (!onEastElm(layout, x, z)) continue;
    const frame = frameAt(0, 0, x, z, b.frame.rot + Math.PI);
    out.set(key, { frame, width, name, ink, tag, stands, blade });
  }
  return out;
}
