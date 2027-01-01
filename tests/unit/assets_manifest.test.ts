// The committed assets under src/assets: optimised formats, a complete manifest and sockets.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { atlases, SPEC_DIMS } from '../../scripts/assets/catalog.mjs';
import { bakedMaps } from '../../scripts/assets/street.mjs';
import { BREAKWATER, NACRE } from '../../src/audio/sessions';
import { VEHICLE_SPECS } from '../../src/sim/specs';
import { parseManifest, WHEEL_SOCKETS, type ManifestEntry } from '../../src/render/assets/types';

const ROOT = join(process.cwd(), 'src/assets');
const manifest = parseManifest(JSON.parse(readFileSync(join(ROOT, 'manifest.json'), 'utf8')));

function filesUnder(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    return statSync(full).isDirectory() ? filesUnder(full) : [relative(ROOT, full).split(sep).join('/')];
  });
}

interface Glb {
  json: { extensionsUsed?: string[]; extensionsRequired?: string[]; images?: Array<{ mimeType?: string; bufferView?: number; uri?: string }>; bufferViews?: Array<{ byteOffset?: number; byteLength: number }>; nodes?: Array<{ name?: string }>; };
  bin: Buffer;
}

function readGlb(file: string): Glb {
  const buf = readFileSync(join(ROOT, file));
  expect(buf.readUInt32LE(0)).toBe(0x46546c67);
  const jsonLen = buf.readUInt32LE(12);
  const json = JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8'));
  const binStart = 20 + jsonLen;
  const bin = binStart < buf.length ? buf.subarray(binStart + 8, binStart + 8 + buf.readUInt32LE(binStart)) : Buffer.alloc(0);
  return { json, bin };
}

const glbEntries = manifest.entries.filter((e) => e.file.endsWith('.glb'));
/** The street kit's atlases (single maps, 2048 px wide, the shops' five rows 2560 high): windows, rooms and shops, each tile seen from close by. */
const baked = new Set(bakedMaps.filter((m) => m.set !== 'leaf_atlas').map((m) => m.set));
const dims = (e: ManifestEntry) => e.bounds as { width: number; height: number };

describe('manifest', () => {
  it('has a unique id and an existing file for every entry, and an entry for every file', () => {
    const ids = new Set<string>();
    for (const e of manifest.entries) {
      expect(ids.has(e.id), `duplicate ${e.id}`).toBe(false);
      ids.add(e.id);
      expect(typeof e.file).toBe('string');
      expect(typeof e.kind).toBe('string');
      expect(e.bounds, e.id).toBeTruthy();
      expect(typeof e.license, e.id).toBe('string');
      expect(statSync(join(ROOT, e.file)).size, `${e.id} bytes`).toBe(e.bytes);
    }
    // speech/ is the speech build's, checked by speech.test.ts; people/ is the people build's, checked by people_assets.test.ts.
    const files = filesUnder(ROOT).filter((f) => !f.startsWith('places/') && !f.startsWith('landmarks/') && f !== 'manifest.json' && !f.startsWith('sessions/') && !f.startsWith('speech/') && !f.startsWith('people/')).sort();
    // places/ is built by scripts/assets/places: its budget.
    expect(filesUnder(ROOT).filter((f) => f.startsWith('places/')).reduce((n, f) => n + statSync(join(ROOT, f)).size, 0)).toBeLessThan(6e6);
    // landmarks/ is built by scripts/assets/landmarks: its budget.
    expect(filesUnder(ROOT).filter((f) => f.startsWith('landmarks/')).reduce((n, f) => n + statSync(join(ROOT, f)).size, 0)).toBeLessThan(3e6);
    expect(files).toEqual(manifest.entries.map((e) => e.file).sort());
    console.log(`manifest check: ${manifest.entries.length} entries, ${files.length} files`);
  });

  it('ships only the recordings on the two music-only stations outside the startup manifest', () => {
    const discs = [...BREAKWATER, ...NACRE].map(r => 'sessions/' + r.src.split('/').at(-1)!);
    expect(filesUnder(join(ROOT, 'sessions')).sort()).toEqual(discs.sort());
    for (const file of discs) expect(statSync(join(ROOT, file)).size).toBeLessThan(3_000_000);
  });

  it('keeps every file under 5 MB and the whole set within the budget', () => {
    let total = 0;
    for (const e of manifest.entries) {
      expect(e.bytes, e.id).toBeLessThan(5_000_000);
      total += e.bytes;
    }
    expect(total).toBeLessThan(30_000_000);
  });

  it('is sorted and has only models, textures and the sky in their folders', () => {
    const ids = manifest.entries.map((e) => e.id);
    expect(ids).toEqual([...ids].sort());
    for (const e of manifest.entries) {
      if (e.kind === 'texture') expect(e.file).toMatch(/^textures\/[^/]+\/[a-z]+\.webp$/);
      else if (e.kind === 'env') expect(e.file).toMatch(/^env\/.+\.hdr$/);
      else expect(e.file).toMatch(/^models\/.+\.glb$/);
    }
  });
});

describe('GLB files', () => {
  it('are meshopt-compressed and carry only WebP images no larger than 1024 px', async () => {
    let images = 0;
    for (const e of glbEntries) {
      const { json, bin } = readGlb(e.file);
      // The street kit's props come finished from Blender, small enough to go uncompressed.
      if (e.id.startsWith('street.')) expect(e.bytes, e.id).toBeLessThan(e.id === 'street.crags' ? 300_000 : 250_000);
      else expect(json.extensionsUsed, e.id).toContain('EXT_meshopt_compression');
      for (const img of json.images ?? []) {
        images++;
        expect(img.uri, `${e.id} external image`).toBeUndefined();
        expect(img.mimeType, e.id).toBe('image/webp');
        const view = json.bufferViews![img.bufferView!]!;
        const meta = await sharp(bin.subarray(view.byteOffset ?? 0, (view.byteOffset ?? 0) + view.byteLength)).metadata();
        expect(meta.format, e.id).toBe('webp');
        expect(Math.max(meta.width!, meta.height!), e.id).toBeLessThanOrEqual(1024);
      }
    }
    expect(glbEntries.length).toBeGreaterThan(50);
    expect(images).toBeGreaterThan(20);
  });

  it('standalone textures are WebP, at most 1024 px (the street kit\'s atlases 2048, the mountains\' seven layers 1024 each), with the size the manifest records', async () => {
    const textures = manifest.entries.filter((e) => e.kind === 'texture');
    expect(textures.length).toBeGreaterThan(30);
    for (const e of textures) {
      expect(e.file.endsWith('.webp')).toBe(true);
      const meta = await sharp(join(ROOT, e.file)).metadata();
      expect(meta.format, e.id).toBe('webp');
      expect(meta.width!, e.id).toBeLessThanOrEqual(e.set === 'ranges' ? 4096 : baked.has(e.set!) ? 2048 : 1024);
      expect(meta.height!, e.id).toBeLessThanOrEqual(e.set === 'alpine' ? 7168 : e.set === 'shop_atlas' ? 4096 : baked.has(e.set!) ? 2048 : 1024);
      expect([meta.width, meta.height], e.id).toEqual([dims(e).width, dims(e).height]);
    }
  });

  it('every PBR set has albedo, normal and orm maps of one size (the orm may be half of it)', () => {
    const sets = new Map<string, ManifestEntry[]>();
    // Alpha atlases (the leaf cards) are a single albedo-with-alpha map, not PBR sets; checked below.
    const alpha = new Set([...atlases.map((a) => a.set), ...baked]);
    for (const e of manifest.entries.filter((x) => x.kind === 'texture' && !alpha.has(x.set!))) sets.set(e.set!, [...(sets.get(e.set!) ?? []), e]);
    for (const [set, maps] of sets) {
      const names = maps.map((m) => m.map);
      expect(names, set).toEqual(expect.arrayContaining(['albedo', 'normal', 'orm']));
      expect(new Set(maps.filter((m) => m.map !== 'orm').map((m) => `${dims(m).width}x${dims(m).height}`)).size, set).toBe(1);
      const side = (map: string) => dims(maps.find((m) => m.map === map)!).width;
      expect([side('albedo'), side('albedo') / 2], set).toContain(side('orm'));
    }
  });

  it('every alpha atlas is one square albedo map with an alpha channel', () => {
    for (const a of atlases) {
      const maps = manifest.entries.filter((e) => e.kind === 'texture' && e.set === a.set);
      expect(maps.map((m) => m.map), a.set).toEqual(['albedo']);
      expect(dims(maps[0]!).width, a.set).toBe(dims(maps[0]!).height);
      // WebP "VP8X" header with the alpha flag (0x10).
      const head = readFileSync(join(ROOT, maps[0]!.file)).subarray(0, 21);
      expect(head.subarray(12, 16).toString('latin1'), a.set).toBe('VP8X');
      expect(head[20]! & 0x10, a.set).toBe(0x10);
    }
  });

  it('the sky is a 2:1 Radiance HDR', () => {
    const sky = manifest.entries.find((e) => e.kind === 'env')!;
    expect(sky.id).toBe('env.sky');
    expect(dims(sky).width).toBe(dims(sky).height * 2);
    expect(readFileSync(join(ROOT, sky.file)).subarray(0, 10).toString('latin1')).toBe('#?RADIANCE');
  });
});

describe('vehicles and boats', () => {
  const vehicles = manifest.entries.filter((e) => e.kind === 'vehicle');

  it('every vehicle has four wheel sockets, wheel nodes and a radius', () => {
    expect(vehicles.length).toBeGreaterThanOrEqual(15);
    for (const e of vehicles) {
      for (const s of WHEEL_SOCKETS) expect(e.sockets?.[s], `${e.id} ${s}`).toHaveLength(3);
      expect(e.wheelRadius, e.id).toBeGreaterThan(0.2);
      const { json } = readGlb(e.file);
      const names = new Set((json.nodes ?? []).map((n) => n.name));
      for (const node of Object.values(e.wheelNodes ?? {})) expect(names.has(node), `${e.id} ${node}`).toBe(true);
    }
  });

  it('the fit table matches VEHICLE_SPECS and every fitted model has a length equal to its spec', () => {
    for (const [kind, [w, h, l]] of Object.entries(SPEC_DIMS)) {
      const spec = VEHICLE_SPECS[kind as keyof typeof VEHICLE_SPECS];
      expect([spec.width, spec.height, spec.length], kind).toEqual([w, h, l]);
    }
    for (const e of manifest.entries.filter((x) => x.spec)) {
      const spec = VEHICLE_SPECS[e.spec as keyof typeof VEHICLE_SPECS];
      const b = e.bounds as { min: number[]; max: number[] };
      // (With a rear step, or the bus's mirrors on their arms, up to 10 cm more; the bikes keep their wheels and seats, not the last centimetres.)
      expect(Math.abs(b.max[2]! - b.min[2]! - spec.length), e.id).toBeLessThan(/^veh\.(car|bike)\./.test(e.id) ? 0.1 : 0.05);
    }
  });
});
