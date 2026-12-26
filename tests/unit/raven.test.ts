import { describe, expect, it, vi } from 'vitest';
import { CURB_H, WATER_Y } from '../../src/world/constants';
import { harbourZone } from '../../src/world/country/harbour';
import { PAVILION, RAVEN, RAVEN_BOX, ravenGround, seawallPoint, SUMMIT_TRAILS, trailEdge } from '../../src/world/country/raven';
import { ravenSurfaces } from '../../src/render/country/raven';
import { goodsRegion, roomRegion, SHOPS, shopSheet, signRegion, signShape, type ShopId } from '../../src/render/country/harbourWindows';
import { world } from './helpers';

await vi.hoisted(async () => {
  const { installCanvasStubs } = await import('../support/canvasStub');
  installCanvasStubs();
});

describe('Raven Head', () => {
  const w = world();
  it('connects Cedar Street to the paved lap and both summit walks', () => {
    expect(harbourZone(w.layout, PAVILION.x, PAVILION.z)).toBe(RAVEN);
    expect(w.groundHeight(PAVILION.x, PAVILION.z)).toBe(PAVILION.y);
    for (const dx of [-8, 8]) for (const dz of [-5, 5]) {
      expect(w.isFree(PAVILION.x + dx, PAVILION.z + dz, 0.3)).toBe(false);
    }
    for (let z = -65; z <= 11; z++) {
      expect(w.groundHeight(-3508, z)).toBeCloseTo(CURB_H, 5);
      expect(w.isFree(-3508, z, 2)).toBe(true);
    }
    for (const path of SUMMIT_TRAILS) {
      for (let j = 2; j < path.length; j += 2) {
        for (let s = 0; s <= 1; s += 0.01) {
          const x = path[j - 2]! * (1 - s) + path[j]! * s;
          const z = path[j - 1]! * (1 - s) + path[j + 1]! * s;
          expect(w.isFree(x, z, 0.5)).toBe(true);
          expect(trailEdge(x, z)).toBeLessThan(-2);
          expect(w.groundHeight(x, z)).toBeGreaterThan(WATER_Y);
        }
      }
    }
  });

  it('keeps a full kilometre of paved bends free of trees and rocks with a rideable grade', () => {
    let p = seawallPoint(0);
    let length = 0;
    let steepest = 0;
    for (let i = 1; i <= 1500; i++) {
      const q = seawallPoint(i / 1500);
      const h = w.groundHeight(q.x, q.z);
      const d = Math.hypot(p.x - q.x, p.z - q.z);
      steepest = Math.max(steepest, Math.abs(h - w.groundHeight(p.x, p.z)) / d);
      length += d;
      expect(w.isFree(q.x, q.z, 2)).toBe(true);
      expect(trailEdge(q.x, q.z)).toBeLessThan(-4);
      expect(h).toBeGreaterThan(0);
      p = q;
    }
    expect(steepest).toBeLessThan(0.12);
    expect(length).toBeCloseTo(1055, 0);
  });

  it('meets exactly at the cuts between beach, pavement and grass, at the height of the collision surface', () => {
    // Every edge on dry land must have a second triangle on its other side. Compare
    // the 32-bit positions the GPU receives, including across different materials.
    const edges = new Set<string>();
    let worst = 0;
    let minArea = Infinity;
    for (const mesh of Object.values(ravenSurfaces())) {
      const p = mesh.getAttribute('position');
      const ix = mesh.getIndex()!;
      const points = Array.from({ length: p.count }, (_, i) => {
        const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
        worst = Math.max(worst, Math.abs(y - ravenGround(x, z)));
        return [x, y, z].join();
      });
      for (let i = 0; i < ix.count; i += 3) {
        const a = ix.getX(i), b = ix.getX(i + 1), c = ix.getX(i + 2);
        const area = (p.getZ(b) - p.getZ(a)) * (p.getX(c) - p.getX(a)) - (p.getX(b) - p.getX(a)) * (p.getZ(c) - p.getZ(a));
        minArea = Math.min(minArea, area);
        for (let j = 0; j < 3; j++) {
          const u = ix.getX(i + j), v = ix.getX(i + (j + 1) % 3);
          if (Math.max(p.getY(u), p.getY(v)) <= WATER_Y) continue;
          if (p.getZ(u) === RAVEN_BOX.maxZ && p.getZ(v) === RAVEN_BOX.maxZ) continue; // joins the quay
          if (!edges.delete(points[v] + '/' + points[u])) edges.add(points[u] + '/' + points[v]);
        }
      }
      mesh.dispose();
    }
    expect(worst).toBeLessThan(0.001);
    expect(minArea).toBeGreaterThan(0);
    expect([...edges]).toEqual([]);
  });
});

describe('Cedar Harbour windows', () => {
  it('packs the displays and projecting signs into a single sheet with room for mipmapped edges', () => {
    const areas = new Set<string>();
    for (const id of Object.keys(SHOPS) as ShopId[]) {
      const regions = [roomRegion(id, 0), goodsRegion(id, 0)];
      if (signShape(id)) regions.push(signRegion(id));
      if (roomRegion(id, 0)[0] !== roomRegion(id, 1)[0]) regions.push(roomRegion(id, 1), goodsRegion(id, 1));
      for (const [x, y, u, v] of regions) {
        expect(x).toBeGreaterThan(0);
        expect(y).toBeGreaterThan(0);
        expect(u).toBeGreaterThan(x);
        expect(v).toBeGreaterThan(y);
        expect(u).toBeLessThan(1);
        expect(v).toBeLessThan(1);
        const key = [x, y, u, v].join();
        expect(areas.has(key)).toBe(false);
        areas.add(key);
      }
    }
    for (const software of [true, false]) {
      const sheet = shopSheet(software);
      const image = sheet.image as HTMLCanvasElement;
      expect(Math.max(image.width, image.height)).toBeLessThanOrEqual(software ? 2048 : 4096);
      sheet.dispose();
    }
  });
});
