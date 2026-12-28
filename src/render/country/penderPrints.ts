// A block-long regatta print faces traffic arriving over Cedar Narrows.
// The artwork spans three firewalls. Keep the course and the wave crests
// on the same datum while the roof heights step down towards the water.
import { Rng } from '../../core/rng';

type Ctx = CanvasRenderingContext2D;

export function regatta(c: Ctx, rng: Rng) {
  c.save();
  c.translate(0, 1536);
  const cream = '#ffecba', ink = '#102d3a', jade = '#248574', marigold = '#ffc441', coral = '#cf462d';
  const box = (x: number, y: number, w: number, h: number, col: string) => {
    c.fillStyle = col;
    c.fillRect(x, y, w, h);
  };
  const dot = (x: number, y: number, r: number, col: string) => {
    c.fillStyle = col;
    c.beginPath();
    c.arc(x, y, r, 0, Math.PI * 2);
    c.fill();
  };
  const path = (fill: string, coords: number[]) => {
    c.beginPath();
    for (let i = 0; i < coords.length; i += 2) c.lineTo(coords[i]!, coords[i + 1]!);
    c.closePath();
    c.fillStyle = fill;
    c.fill();
  };
  box(0, 0, 1024, 320, coral);
  dot(760, 147, 133, marigold);
  for (let i = 0; i < 28; i++) {
    const x = rng.range(0, 950), y = rng.range(20, 113);
    box(x, y, rng.range(19, 142), 2, '#ffae62');
  }
  path('#904b50', [0, 42, 81, 92, 189, 19, 236, 71, 295, 35, 413, 124, 582, 53, 642, 124, 732, 88, 897, 150, 1012, 65, 1024, 82, 1024, 225, 0, 225]);
  path(ink, [0, 74, 109, 93, 143, 49, 226, 115, 355, 137, 472, 94, 517, 135, 574, 49, 599, 74, 616, 58, 731, 155, 833, 107, 890, 112, 975, 44, 1024, 79, 1024, 237, 0, 237]);
  path(cream, [542, 96, 574, 49, 599, 74, 616, 58, 677, 110, 612, 77, 606, 87, 577, 68, 574, 87, 565, 81]);
  path(cream, [928, 82, 975, 44, 1024, 79, 979, 63, 987, 76, 967, 66]);
  for (let i = 0; i < 22; i++) {
    const x = rng.range(24, 460), y = rng.range(112, 180);
    box(x, y, 16, 208 - y, jade);
    for (let j = 0; j < 3; j++) box(x + j * 6, y + 4, 1.5, 198 - y, cream);
  }
  // The two green towers and a narrow band of water.
  for (const x of [70, 308]) {
    box(x - 4, 65, 8, 165, cream);
    box(x - 1, 59, 2, 7, cream);
  }
  c.beginPath();
  c.moveTo(0, 132);
  c.quadraticCurveTo(32, 123, 70, 78);
  c.quadraticCurveTo(190, 189, 308, 78);
  c.quadraticCurveTo(360, 135, 440, 149);
  c.lineWidth = 4;
  c.strokeStyle = cream;
  c.stroke();
  for (let i = 1; i < 19; i++) {
    const t = i / 19, top = 78 + 222 * t * (1 - t);
    box(70 + t * 238, top, 1.4, 158 - top, cream);
  }
  box(0, 158, 457, 7, cream);
  box(0, 202, 1024, 118, jade);
  function wave(crest: number, amplitude: number, color: string, phase: number) {
    const pts = [0, 320];
    for (let j = 0; j <= 1024; j += 4) pts.push(j, crest + amplitude * Math.sin(j * 0.022 + phase) + 5 * Math.sin(j * 0.042));
    pts.push(1024, 320);
    path(color, pts);
  }
  wave(212, 11, cream, 0);
  wave(218, 11, '#246471', 0);
  // Eleven paddlers catch the water together under the head of the dragon.
  path(ink, [151, 166, 250, 196, 692, 199, 794, 166, 793, 110, 833, 109, 824, 205, 734, 249, 248, 244, 169, 199]);
  path(marigold, [174, 186, 255, 206, 707, 206, 801, 175, 801, 198, 710, 225, 252, 220]);
  for (let i = 0; i < 11; i++) {
    const x = 295 + i * 42;
    dot(x, 158, 10, cream);
    path(coral, [x - 23, 177, x - 6, 165, x + 6, 171, x + 1, 196, x - 34, 196]);
    path(cream, [x - 2, 171, x + 27, 179, x + 23, 187, x - 5, 178]);
    path(marigold, [x + 24, 174, x + 28, 176, x - 15, 272, x - 28, 268, x - 15, 240, x - 9, 239]);
    dot(x - 30, 260, 3.8, cream);
  }
  path(ink, [781, 167, 729, 128, 771, 132, 739, 82, 777, 102, 754, 38, 798, 91, 810, 49, 832, 106, 866, 114, 907, 98, 900, 128, 866, 142, 825, 145, 882, 160, 898, 151, 883, 201, 859, 176]);
  path(coral, [775, 143, 792, 99, 837, 121, 898, 110, 874, 135, 811, 141, 884, 167, 873, 177, 804, 159]);
  dot(810, 118, 15, cream);
  dot(813, 120, 8, ink);
  dot(817, 117, 3, cream);
  wave(262, 13, '#f0b045', 3);
  wave(269, 13, ink, 3);
  wave(288, 17, '#3bb3a2', 4);
  wave(294, 17, jade, 4);
  for (let j = 0; j < 5700; j++) box(rng.next() * 1024, rng.next() * 320, rng.range(1, 3), 1, '#ffdcad27');
  for (let i = 0; i < 40; i++) {
    box(0, i * 8, 1024, 0.95, '#442e2859');
    for (let j = i % 2 * 10; j < 1024; j += 20) box(j, i * 8, 0.7, 8, '#41272142');
  }
  c.restore();
}
