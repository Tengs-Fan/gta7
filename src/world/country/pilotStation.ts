// Elevations on both buildings are relative to the crest of Pilot Rock.
import type { StaticGrid } from '../colliders';

export const PILOT_LIGHT = { x: -4004, z: 432, y: 17.6, radius: 4.18, focal: 23.65, height: 28.5, seconds: 5 };
export const PILOT_COTTAGE = {
  x: -4031, z: 410, y: PILOT_LIGHT.y, half: 7.2, depth: 5, eaves: 4.25, ridge: 7.94,
  porch: 5.86, gate: 1.28, rail: 7.62,
};

export function addPilotStation(grid: StaticGrid): void {
  const { x, z, y, radius, height } = PILOT_LIGHT;
  // Keep the gallery clear of ground-level sight lines and the camera.
  const tier = (r: number, bottom: number, top: number) => grid.addCircle(x, z, r, y + bottom, y + top, 'building');
  tier(radius, 0, 0.79);
  tier(3.52, 0.79, 6);
  tier(3.01, 6, 12);
  tier(2.55, 12, 18.9);
  tier(3.78, 18.9, 19.34);
  tier(1.88, 19.34, 25.52);
  tier(1.11, 25.52, height - 1.28);
  grid.addBox(x - 4.32, z - 1.08, x - 2.52, z + 1.08, y, y + 3.5, 'building');

  // The keeper's verandah faces east. Walk through the opening to the logbook.
  const { x: cx, z: cz, half, depth, eaves, ridge, porch, gate, rail } = PILOT_COTTAGE;
  for (const [d, bottom, top] of [[depth, 0, eaves], [3.8, eaves, 6], [1.87, 6, ridge]]) {
    grid.addBox(cx - d, cz - half, cx + d, cz + half, y + bottom, y + top, 'building');
  }
  grid.addBox(cx + depth, cz - porch, cx + rail, cz + porch, y + 2.93, y + 3.62, 'building');
  for (const side of [-1, 1]) {
    const end = cz + side * porch, start = cz + side * gate;
    grid.addBox(cx + rail - 0.08, Math.min(start, end), cx + rail + 0.08, Math.max(start, end), y, y + 1.09, 'wall');
    grid.addBox(cx + depth, end - 0.08, cx + rail, end + 0.08, y, y + 1.09, 'wall');
    for (const p of [start, (start + end) / 2, end]) grid.addCircle(cx + rail, p, 0.12, y + 1.09, y + 3, 'pillar');
  }
  grid.addBox(cx + depth, cz - 4.91, cx + depth + 0.7, cz - 2.7, y, y + 1.02, 'bench');
  grid.addCircle(cx + 5.52, cz + 4.93, 0.43, y, y + 1.15, 'pillar');
}
