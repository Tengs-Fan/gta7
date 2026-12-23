import { describe, expect, it } from 'vitest';
import { nearestFirst, type DrawItem } from '../../src/render/drawOrder';

const item = (id: number, material: number, z: number, renderOrder = 0, groupOrder = 0): DrawItem => ({ id, groupOrder, renderOrder, z, material: { id: material } });
const order = (...items: DrawItem[]): number[] => [...items].sort(nearestFirst).map((i) => i.id);

describe('draw order of opaque things', () => {
  it('draws what is near before what is far, whatever its material', () => {
    expect(order(item(1, 1, 300), item(2, 2, 20), item(3, 1, 90))).toEqual([2, 3, 1]);
  });
  it('keeps a material together among things about as far', () => {
    expect(order(item(1, 5, 110), item(2, 4, 111), item(3, 5, 112), item(4, 4, 113))).toEqual([2, 4, 1, 3]);
  });
  it('still obeys the group and render orders: the sky last, though its middle is at the camera', () => {
    expect(order(item(1, 1, 0, 1000), item(2, 2, 500), item(3, 3, -40), item(4, 1, 5, 0, -1))).toEqual([4, 3, 2, 1]);
  });
});
