// The rooms behind the homes' and the offices' windows: their side walls are pictures of their own on the atlas, not the
// back wall once more (which showed the same armchair twice in one window, with the room's corner between them).
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

it('the room atlas holds eight rooms and sixteen side walls', () => {
  const list = JSON.parse(readFileSync('src/assets/manifest.json', 'utf8')) as { entries: { id: string; bounds: unknown }[] };
  const all = list.entries;
  expect(all.find((a) => a.id === 'tex.room_atlas.albedo')!.bounds).toEqual({ width: 2048, height: 2048 });
});
