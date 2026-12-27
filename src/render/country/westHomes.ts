// Rear walls inside the shallow cedar bays. Keep these free of type so the
// apartments can face either way along a row. The sills and glass sit in 3D.
import { Rng } from '../../core/rng';
import { Pen, plant, sleeve, spines, type Region } from './harbourWindows';
import type { Atlas } from './parts';

type Room = (p: Pen, r: Rng) => void;
const bronze = '#b8884e', pine = '#1b453e', ink = '#201f27', ivory = '#ffebc2';
const books = ['#c66038', '#855842', '#5f7a80', '#c5aa7b', '#803342', '#515444', '#b58640'];

// Stairs to the upper flats. The rail carries on behind the door divider.
const hall: Room = (p, r) => {
  p.fade(0, 0, 256, 256, '#8a674e', '#e4c197');
  p.rect(0, 163, 256, 93, '#544339');
  for (let x = 0; x < 256; x += 8) p.rect(x, 164, 2, 92, '#302d29');
  p.rect(0, 159, 256, 6, bronze);
  for (let i = 0; i < 12; i++) {
    const x = 61 + i * 18, y = 238 - i * 14;
    p.rect(x, y, 20, 256 - y, '#604032');
    p.rect(x - 2, y, 20, 3.5, '#c38a60');
    p.rect(x + 7, y - 75, 3, 75, ink);
  }
  p.line('#572e20', 7, 57, 170, 259, 13);
  p.line('#d69e64', 2, 57, 167, 259, 10);
  p.rect(3, 65, 91, 81, '#4b3730');
  for (let j = 0; j < 9; j++) {
    const x = 6 + (j % 3) * 29, y = 68 + Math.floor(j / 3) * 25;
    p.fade(x, y, 27, 23, '#e3bd7f', '#98764b');
    p.rect(x + 3, y + 4, 21, 3, ink);
    p.rect(x + 3, y + 12, 10, 6, ivory);
    p.disc(x + 21, y + 15, 2, ink);
  }
  plant(p, 30, 248, 82, pine, '#466439', 'broad', r);
  p.pendant(100, 35, 22, pine);
};

const study: Room = (p, r) => {
  p.fade(0, 0, 256, 256, '#213133', '#6a6f5d');
  p.rect(64, 15, 179, 239, '#251d1c');
  for (const y of [63, 113, 163]) {
    spines(p, 69, y === 113 ? 150 : 240, y, 40, books, r);
    p.shelf(61, y, 187, '#714331');
  }
  sleeve(p, 154, 72, 41, 4);
  sleeve(p, 198, 72, 41, 2);
  // A turntable and its speakers, the brass reading lamp in the foreground.
  p.shelf(0, 230, 256, '#994d30');
  for (const x of [64, 205]) {
    p.rect(x, 175, 36, 55, ink);
    for (const [y, radius] of [[186, 5], [211, 13]] as const) {
      p.ring(x + 18, y, radius, 2, '#906441');
      p.disc(x + 18, y, radius * 0.43, '#4f4a45');
    }
  }
  p.rect(108, 214, 90, 16, '#c78b61');
  p.oval(146, 214, 32, 6, ink);
  p.oval(146, 214, 12, 2, ivory);
  p.line('#dfd7c7', 3, 187, 214, 185, 203, 161, 210);
  p.line(ink, 5, 21, 229, 7, 141, 52, 103);
  p.glow(53, 151, 118, '255,178,87', 0.69);
  p.poly('#bf702d', 38, 111, 53, 100, 88, 113, 47, 139);
  p.oval(68, 126, 24, 4, ivory, -0.55);
  p.glow(65, 126, 42);
};

// A half-finished print of the Narrows crossing, bottles and jars of brushes.
const studio: Room = (p, r) => {
  p.fade(0, 0, 256, 256, '#616779', '#bac2bc');
  for (let i = 0; i < 6; i++) {
    const x = 13 + i % 3 * 72, y = 29 + Math.floor(i / 3) * 85;
    p.rect(x, y, 59, 76, '#283240');
    p.rect(x + 4, y + 4, 51, 68, '#d1c7a6');
    p.disc(x + 24, y + 29, 15, i % 2 ? '#ae4b33' : '#456e6d');
  }
  p.line('#75412a', 8, 32, 259, 108, 39, 188, 259);
  p.rect(25, 77, 166, 130, '#ad9b7d');
  p.rect(25, 77, 166, 127, ivory);
  p.fade(32, 84, 152, 112, '#427489', '#e7e3b0');
  p.disc(139, 111, 20, '#f6be52');
  p.hills(32, 157, 152, 48, ['#669795', '#246364'], r);
  p.rect(32, 157, 152, 39, '#599493');
  for (let i = 0; i < 38; i++) p.rect(r.int(36, 161), r.int(159, 193), r.int(4, 21), 2, '#bad2b2');
  const coral = '#bd4029';
  p.line(coral, 3, 32, 139, 64, 113, 90, 132, 120, 132, 145, 113, 184, 140);
  p.rect(32, 142, 152, 6, coral);
  for (const x of [61, 142]) p.rect(x, 106, 6, 67, coral);
  p.shelf(19, 206, 179, '#603627');
  p.shelf(0, 238, 256, '#513529');
  for (const x of [136, 167, 214]) {
    for (let i = 0; i < 6; i++) {
      const u = x + r.int(-25, 25), v = r.int(150, 189);
      p.line(bronze, 2, x, 221, u, v);
      p.oval(u, v, 3, 7, r.pick(books));
    }
    p.fade(x - 13, 199, 26, 39, '#b6c1bd', '#5a807c');
  }
  p.pendant(183, 36, 24, '#464451', '242,222,171');
};

const kitchen: Room = (p, r) => {
  p.fade(0, 0, 256, 256, '#364941', '#8d9a82');
  for (let i = 0; i < 7; i++) {
    for (let x = i % 2 === 1 ? -17 : 0; x < 256; x += 34) {
      p.rect(x, 91 + i * 17, 32, 15, r.pick(['#afa384', '#bbac8f', '#998e78']));
    }
  }
  for (let j = 0; j < 4; j++) {
    const x = 74 * j - 16;
    p.rect(x, 15, 71, 77, '#485850');
    p.rect(x + 6, 21, 59, 65, '#384c45');
    p.rect(x + 12 + (j % 2) * 39, 65, 4, 16, bronze);
  }
  p.fade(0, 92, 256, 112, '#ffe1a3da', '#fbc06305');
  p.rect(0, 107, 172, 4, '#46352c');
  for (const [x, y, rad] of [[20, 153, 25], [69, 146, 18], [111, 159, 23]] as const) {
    p.rect(x - 3, 104, 6, y - 103, ink);
    p.disc(x, y, rad, '#83401d');
    p.disc(x, y - 3, rad - 2, '#c47435');
    p.ring(x, y - 3, rad - 5, 2, '#f9bc75');
    p.ring(x, y - 2, rad - 9, 5, '#994923');
  }
  p.shelf(0, 210, 256, '#643b2d');
  for (let i = 0; i < 5; i++) p.oval(52, 207 - i * 4, 32, 4, i % 2 ? '#9a8b72' : ivory);
  plant(p, 204, 210, 71, '#005561', '#557a41', 'spike', r);
  p.pendant(160, 64, 22, '#d29b62');
};

const lounge: Room = (p, r) => {
  p.fade(0, 0, 256, 256, '#222033', '#464664');
  p.glow(139, 115, 126, '96,170,255', 0.54);
  // A late hockey game. Leave one concentrated pool of blue in the row.
  p.rect(48, 62, 172, 100, '#191826');
  p.fade(53, 67, 162, 90, '#679bb4', '#abcbce');
  p.rect(53, 67, 162, 19, '#244069');
  for (let j = 0; j < 38; j++) p.disc(r.int(55, 212), r.int(68, 83), 2, r.pick(books));
  p.rect(53, 86, 162, 6, '#deecf7');
  p.rect(53, 92, 162, 2, '#f1c366');
  p.oval(140, 127, 33, 16, '#a67283');
  p.oval(140, 127, 30, 14, '#9abccf');
  p.rect(139, 94, 2, 63, '#a86f7e');
  for (const [x, y, team] of [[72, 121, 0], [108, 145, 0], [120, 109, 0], [159, 127, 1], [190, 140, 1], [174, 108, 1]] as const) {
    const t = team ? -1 : 1;
    p.line(ink, 2, x - 5, y, x, y - 8, x + 3, y);
    p.line(ink, 1.5, x + t, y - 14, x + t * 9, y, x + t * 14, y);
    p.line(team ? '#d53b3f' : '#10387a', 7, x, y - 7, x + t * 3, y - 14);
    p.disc(x + t * 3, y - 18, 3, team ? ivory : ink);
  }
  p.oval(127, 144, 2, 1.5, ink);
  p.line('#252639', 4, 21, 256, 21, 183, 226, 183, 226, 256);
  p.fade(25, 183, 198, 73, '#537486', '#262437');
  for (const x of [121, 207]) p.rect(x, 184, 2, 72, '#212732');
  p.poly('#b4654a', 40, 222, 57, 176, 98, 191, 77, 235);
  p.poly('#b8a78c', 14, 238, 22, 196, 72, 204, 72, 247);
};

const sunroom: Room = (p, r) => {
  p.fade(0, 0, 256, 256, '#3a4a43', '#6d7874');
  for (let i = 0; i < 22; i++) p.rect(i * 12, 0, 2, 256, '#13161544');
  p.disc(157, 87, 43, '#1b2825');
  p.disc(157, 87, 38, '#ebd7ad');
  for (let j = 0; j < 12; j++) p.disc(157 + 31 * Math.sin(j * Math.PI / 6), 87 + 31 * Math.cos(j * Math.PI / 6), 2.5, ink);
  p.line(ink, 4, 143, 75, 157, 87, 158, 111);
  p.line('#c35236', 1.5, 150, 84, 181, 99);
  p.shelf(0, 211, 256, '#683a2c');
  plant(p, 62, 211, 152, '#955f3d', '#38623a', 'broad', r);
  plant(p, 201, 211, 99, '#af7551', '#5e7c37', 'fern', r);
  plant(p, 128, 211, 61, '#a48d69', '#678042', 'bloom', r, '#c15239');
  plant(p, 98, 269, 102, ink, '#436738', 'spike', r);
};

// The first 256 pixels hold a steel roller shutter. The rooms share
// its strip so the whole block still fits on a single 4096-high sheet.
export function homeBand(atlas: Atlas, shutter: (c: CanvasRenderingContext2D) => void): Region[] {
  const walls: [Room, number][] = [[hall, 0.47], [study, 0.61], [studio, 0.23], [kitchen, 0.51], [lounge, 0.72], [sunroom, 0.06]];
  const [v, v1] = atlas.band(224, c => {
    const glow = c.canvas.width < 1024;
    if (!glow) {
      c.save();
      c.scale(0.25, 1);
      shutter(c);
      c.restore();
    }
    walls.forEach(([draw, lamp], i) => {
      c.save();
      c.translate(256 + i * 128, 0);
      c.scale(128 / 256, 224 / 256);
      c.beginPath();
      c.rect(0, 0, 256, 256);
      c.clip();
      const pen = new Pen(c, 256, 256);
      draw(pen, new Rng(3701 + i));
      pen.dusk();
      if (glow) pen.rect(0, 0, 256, 256, 'rgba(0,0,0,' + (1 - lamp) + ')');
      c.restore();
    });
  }, true);
  return walls.map((_, i) => [(260 + i * 128) / 1024, v + 4 / atlas.canvas.height, (380 + i * 128) / 1024, v1 - 4 / atlas.canvas.height]);
}
