// The scanned people (src/assets/people, built by scripts/assets/people): everyone the cast names is there, whole and
// light enough, posed on the skeleton avatars.ts knows, and credited.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import MOVES from '../../src/assets/people/moves.json';
import { CAST, CONTACT_CAST } from '../../src/render/avatars';
import { BATHERS, PEOPLE_AT } from '../../src/render/people/places';
import type { RawMoves } from '../../src/render/people/motions';
import { BONES, FACE, FINGERS, SOFT } from '../../src/render/people/rig';

const ALL = [...BONES, ...FACE, ...SOFT, ...FINGERS];

const ROOT = join(process.cwd(), 'src/assets/people');
const files = readdirSync(ROOT).filter((f) => f.endsWith('.glb'));
const cast = new Set([...Object.values(CAST).flatMap((v) => ('m' in v ? [...v.m, ...v.f] : [...v])), ...Object.values(CONTACT_CAST).flat(), ...[...Object.values(PEOPLE_AT), BATHERS].flatMap((v) => [...v.m, ...v.f])]);

function header(file: string) {
  const buf = readFileSync(join(ROOT, file));
  expect(buf.readUInt32LE(0)).toBe(0x46546c67);
  return JSON.parse(buf.subarray(20, 20 + buf.readUInt32LE(12)).toString('utf8'));
}

describe('people assets', () => {
  it('has a body for everyone the cast names', () => {
    for (const name of cast) expect(existsSync(join(ROOT, `${name}.glb`)), name).toBe(true);
  });

  it('ships nobody the cast does not name', () => {
    for (const f of files) expect(cast.has(f.replace('.glb', '')), f).toBe(true);
  });

  it('keeps each body under 650 KB and the whole cast under 22.5 MB', () => {
    let total = 0;
    for (const f of files) {
      const size = statSync(join(ROOT, f)).size;
      expect(size, f).toBeLessThan(650_000);
      total += size;
    }
    expect(total).toBeLessThan(22_500_000);
  });

  it('gives each body three levels of detail and the skeleton in its order, parents first', () => {
    for (const f of files) {
      const json = header(f);
      const names = (json.nodes as Array<{ name?: string }>).map((n) => n.name);
      for (const l of ['lod0', 'lod1', 'lod2']) expect(names, f).toContain(l);
      const rest = json.scenes[0].extras.rest as Array<{ name: string; parent: number; q: number[]; p: number[] }>;
      expect(rest.length, f).toBe(ALL.length);
      rest.forEach((r, i) => {
        expect(r.name.replace('Bip01 ', ''), f).toBe(ALL[i]);
        expect(r.parent, `${f} ${r.name}`).toBeLessThan(i);
        expect(Math.hypot(...r.q), `${f} ${r.name}`).toBeCloseTo(1, 2);
      });
      expect(rest[5]!.p[1], `${f} head height`).toBeGreaterThan(1.4);
    }
  });

  it('has every motion whole: a turn for each bone in each frame', () => {
    const { clips, hands } = MOVES as RawMoves;
    for (const [name, m] of Object.entries(clips)) {
      // (Three of a turn's four numbers: the fourth is what makes it whole.)
      expect(Buffer.from(m.q, 'base64').length, name).toBe(m.frames * BONES.length * 3 * 2);
      expect(m.p.length, name).toBe(m.frames * 3);
      expect(m.stride > 0, name).toBe(/_(walk|run)_/.test(name));
    }
    for (const [name, h] of Object.entries(hands)) expect(h.length, name).toBe(FINGERS.length * 4);
  });

  it('ships the licence notice its terms ask for', () => {
    for (const f of [join(ROOT, 'LICENSE.md'), 'public/licenses/rocketbox.txt']) expect(readFileSync(f, 'utf8'), f).toMatch(/Copyright \(c\) \d* ?Microsoft[\s\S]*Permission is hereby granted/);
    expect(readFileSync('LICENSES-ASSETS.md', 'utf8')).toContain('Microsoft Rocketbox');
  });
});
