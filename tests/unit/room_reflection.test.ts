// A shop's room draws the picture its looking glass and its gloss show once, into a cube map that only the graphics card
// holds: a lost WebGL context takes it along.

import * as THREE from 'three';
import { expect, it, vi } from 'vitest';
import type { PlaceFront } from '../../src/render/city/shopKit';
import { GeoBuilder } from '../../src/render/geo';
import { world } from './helpers';

await vi.hoisted(async () => {
  const m = await import('../support/canvasStub');
  m.installCanvasStubs();
});
const { assets } = await import('../../src/render/assets');
const { PlaceViews } = await import('../../src/render/city/placeView');

it('draws the room’s reflection once, and again after the WebGL context was lost', () => {
  vi.spyOn(assets, 'texture').mockReturnValue(new THREE.Texture());
  const place = world().places.rooms.find((p) => p.spec.kind === 'clothes')!;
  const front: PlaceFront = { place, far: new GeoBuilder(), near: new GeoBuilder(), doors: [] };
  const v = { value: 0 };
  const rooms = new PlaceViews({ group: new THREE.Group(), buildingU: { parallax: v, skyline: v, blotch: v }, nightU: { night: v, occupancy: v, hour: v, time: v, rain: v } }, [front], new THREE.Material());
  // The room's files, as loaded.
  const box = new THREE.BoxGeometry();
  const sheet = new THREE.Texture();
  (rooms as unknown as { kinds: Map<string, unknown> }).kinds.set('clothes', { goods: sheet, surfaces: sheet, room: box, glass: box, parts: null, keepsakes: [], light: sheet });

  const faces: Array<THREE.Texture | null> = [];
  const room = () => (rooms as unknown as { views: Array<{ u: { uRoomCube: { value: THREE.Texture | null }; uMirror: { value: number } } }> }).views[0]!.u;
  const renderer = {
    shadowMap: { autoUpdate: true }, xr: { enabled: false }, coordinateSystem: THREE.WebGLCoordinateSystem, state: { buffers: { depth: { getReversed: () => false } } },
    getRenderTarget: () => null, getActiveCubeFace: () => 0, getActiveMipmapLevel: () => 0, setRenderTarget: vi.fn(), clear: vi.fn(),
    render: () => faces.push(room().uRoomCube.value),
  } as unknown as THREE.WebGLRenderer;
  const cam = new THREE.PerspectiveCamera();
  cam.position.set(place.door.x, 1.6, place.door.z);
  const frame = () => rooms.update(1 / 60, cam, null, renderer, [], () => null);

  frame();
  frame();
  expect(faces).toHaveLength(6);
  expect(room().uMirror.value).toBe(1);
  rooms.contextRestored();
  frame();
  frame();
  expect(faces).toHaveLength(12);
  // Never read while it is drawn: WebGL refuses that.
  expect(faces.every((t) => t === null)).toBe(true);
  expect(room().uRoomCube.value).not.toBeNull();
  rooms.dispose();
});
