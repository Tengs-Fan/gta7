// The browser backend with fetch and createImageBitmap stubbed: relative hashed URLs, streamed byte progress, and
// textures that keep their ImageBitmap for re-upload after a lost context.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { browserBackend, playAsset } from '../../src/render/assets/browser';
import { fetchFirstPeople } from '../../src/render/assets/people';
import type { ManifestEntry } from '../../src/render/assets/types';
import { STREET_TEXTURES } from '../../src/render/city/streetFacade';

const manifest = JSON.parse(readFileSync(join(process.cwd(), 'src/assets/manifest.json'), 'utf8')).entries as ManifestEntry[];
const entry = (id: string) => manifest.find((e) => e.id === id)!;

afterEach(() => vi.unstubAllGlobals());

describe('browser backend', () => {
  it('keeps the player and motion data ahead of crowd models that can stream in later', async () => {
    const requests: { url: string; priority?: RequestPriority }[] = [];
    vi.stubGlobal('fetch', async (url: string, opts?: RequestInit) => {
      requests.push({ url, priority: opts?.priority });
      return Response.json({});
    });
    const ready = fetchFirstPeople();
    expect(requests).toHaveLength(2);
    await ready;
    const primary = requests.filter(r => r.priority !== 'low');
    expect(primary).toHaveLength(2);
    expect(primary.some(r => r.url.includes('moves'))).toBe(true);
    expect(primary.some(r => r.url.includes('male_adult_12'))).toBe(true);
    expect(requests.length).toBeGreaterThan(primary.length);
  });

  it('keeps superseded assets available to tools but out of the game download and GPU warmup', () => {
    const active = manifest.filter(playAsset).map(e => e.id);
    expect(active).toEqual(expect.arrayContaining([...STREET_TEXTURES, 'veh.car.sports', 'veh.bike.scooter', 'veh.bike.sportbike',
      'street.hydrant', 'street.hydrant_far', 'tex.white_plaster_02.albedo', 'tex.brick_pavement_02.albedo']));
    const archive = manifest.filter(e => !playAsset(e));
    expect(archive.map(e => e.id)).toContain('prop.q.hydrant');
    expect(archive.reduce((n, e) => n + e.bytes, 0)).toBeGreaterThan(2_500_000);
  });

  it('puts the traffic bodies and complete street kit ahead of secondary scenery on a cold boot', async () => {
    vi.stubGlobal('fetch', async () => Response.json({ version: 1, entries: manifest }));
    const { entries } = await browserBackend.manifest(new AbortController().signal);
    const ids = entries.map(e => e.id);
    expect(ids.slice(0, 2)).toEqual(['veh.car.sedan', 'veh.car.sports']);
    expect(ids.slice(0, 8).sort()).toEqual(['bus', 'compact', 'muscle', 'pickup', 'police', 'sedan', 'sports', 'van'].map(kind => 'veh.car.' + kind));
    const cars = manifest.filter(e => e.id.startsWith('veh.car.'));
    expect(ids.slice(0, cars.length)).toEqual(expect.arrayContaining(cars.map(e => e.id)));
    expect(ids.slice(cars.length, cars.length + STREET_TEXTURES.length).sort()).toEqual([...STREET_TEXTURES].sort());
    const bikes = manifest.filter(e => e.kind === 'bike').map(e => e.id);
    expect(ids.slice(cars.length + STREET_TEXTURES.length, cars.length + STREET_TEXTURES.length + bikes.length)).toEqual(bikes);
    expect(ids.sort()).toEqual(manifest.map(e => e.id).sort());
  });

  it('gives the first cars priority over queued scenery', async () => {
    const requests: RequestPriority[] = [];
    vi.stubGlobal('fetch', async (_: string, opts: RequestInit) => {
      requests.push(opts.priority!);
      return new Response(new Uint8Array(4));
    });
    for (const id of ['veh.car.sports', 'veh.car.sedan', 'tex.conifer.albedo']) {
      await browserBackend.fetch(entry(id), () => {}, new AbortController().signal);
    }
    expect(requests).toEqual(['high', 'high', 'auto']);
  });

  it('requests every file at a URL that is not root-absolute under /assets/', async () => {
    const urls: string[] = [];
    vi.stubGlobal('fetch', async (url: string) => (urls.push(url), new Response(new Uint8Array(4))));
    await browserBackend.manifest(new AbortController().signal).catch(() => undefined);
    for (const e of manifest) await browserBackend.fetch(e, () => {}, new AbortController().signal);
    expect(urls).toHaveLength(manifest.length + 1);
    for (const u of urls) {
      expect(u.startsWith('/assets/'), u).toBe(false);
      expect(u).toMatch(/\.(glb|webp|hdr|json)(\?.*)?$/);
    }
    expect(new Set(urls).size).toBe(urls.length);
  });

  it('reports bytes as the body streams in and throws on a non-200 answer', async () => {
    const chunks = [new Uint8Array(30), new Uint8Array(30), new Uint8Array(40)];
    vi.stubGlobal('fetch', async () => new Response(new ReadableStream({ start(c) { chunks.forEach((x) => c.enqueue(x)); c.close(); } })));
    const seen: number[] = [];
    const buf = await browserBackend.fetch(entry('prop.q.bench'), (n) => seen.push(n), new AbortController().signal);
    expect(seen).toEqual([30, 60, 100]);
    expect(buf.byteLength).toBe(100);
    vi.stubGlobal('fetch', async () => new Response('missing', { status: 404 }));
    await expect(browserBackend.fetch(entry('prop.q.bench'), () => {}, new AbortController().signal)).rejects.toThrow('HTTP 404');
  });

  it('rejects a file that is not part of the build', async () => {
    await expect(browserBackend.fetch({ ...entry('prop.q.bench'), file: 'models/props/nope.glb' }, () => {}, new AbortController().signal)).rejects.toThrow('not part of this build');
  });

  it('keeps the ImageBitmap of a texture: it is never closed, so the texture can be uploaded again', async () => {
    const close = vi.fn();
    const bitmap = { width: 512, height: 512, close } as unknown as ImageBitmap;
    const create = vi.fn(async () => bitmap);
    vi.stubGlobal('createImageBitmap', create);
    const albedo = await browserBackend.decode(entry('tex.asphalt_02.albedo'), new ArrayBuffer(8));
    const orm = await browserBackend.decode(entry('tex.asphalt_02.orm'), new ArrayBuffer(8));
    if (albedo.type !== 'texture' || orm.type !== 'texture') throw new Error('expected textures');
    expect(albedo.texture.image).toBe(bitmap);
    expect(albedo.texture.flipY).toBe(false);
    expect(albedo.texture.colorSpace).toBe(THREE.SRGBColorSpace);
    expect(orm.texture.colorSpace).toBe(THREE.NoColorSpace);
    expect(albedo.texture.wrapS).toBe(THREE.RepeatWrapping);
    expect(close).not.toHaveBeenCalled();
    expect(create).toHaveBeenCalledWith(expect.any(Blob), expect.objectContaining({ imageOrientation: 'flipY' }));
  });

  it('decodes the sky as an equirectangular half-float texture', async () => {
    const hdr = readFileSync(join(process.cwd(), 'src/assets/env/sky_1k.hdr'));
    const sky = await browserBackend.decode(entry('env.sky'), hdr.buffer.slice(hdr.byteOffset, hdr.byteOffset + hdr.byteLength) as ArrayBuffer);
    if (sky.type !== 'texture') throw new Error('expected a texture');
    expect(sky.texture.mapping).toBe(THREE.EquirectangularReflectionMapping);
    const image = sky.texture.image as { width: number; height: number };
    expect([image.width, image.height]).toEqual([1024, 512]);
  });
});
