// One little sheet of enamel transfers. All lettering and the folding wing
// over a setting sun are drawn here. The patches conform to the airfoils.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { gridSurface } from './shapeKit';
import { canvas, toTexture } from './textures/misc';

const cells = {
  name: [6, 5, 1012, 122], reg: [6, 149, 600, 145],
  roundel: [652, 141, 358, 358], float: [6, 313, 600, 70], serial: [6, 406, 600, 96],
} as const;

export interface Panel {
  id: keyof typeof cells;
  normal: THREE.Vector3;
  nx?: number;
  ny?: number;
  at: (u: number, v: number) => THREE.Vector3;
}

const ink = '#083646', accent = '#f6461b', ivory = '#fff2d6';

function artwork(): THREE.CanvasTexture {
  const [c, ctx] = canvas(1024, 512);
  function badge(x: number, y: number, r: number): void {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(r / 100, r / 100);
    const circle = (x: number, y: number, r: number, c: string) => {
      ctx.fillStyle = c;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, 2 * Math.PI);
      ctx.fill();
    };
    circle(0, 0, 100, ivory);
    circle(0, 0, 94, ink);
    circle(0, 0, 89, ivory);
    circle(11, -8, 63, '#ffb32b');
    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.arc(11, -8, 63, 0, Math.PI);
    ctx.fill();
    const fold = (color: string, ...xy: number[]) => {
      ctx.fillStyle = color;
      ctx.beginPath();
      for (let i = 0; i < xy.length; i += 2) ctx.lineTo(xy[i]!, xy[i + 1]!);
      ctx.fill();
    };
    fold(ivory, -88, -34, -18, -8, 80, -56, 66, -15, 39, 17, 7, 56, -70, 20);
    fold(ink, -83, -26, -20, -1, 11, 52, -41, 30);
    fold('#087e81', -20, -1, 76, -48, 34, 17, 11, 52);
    fold('#0ba6a0', -20, -1, 76, -48, 50, -18, -1, 16);
    fold(ivory, -70, -2, -34, 13, -59, 10);
    ctx.restore();
  }
  const text = (word: string, color: string, x: number, y: number, w: number, h: number, spacing = 2, slope = 0.18) => {
    ctx.save();
    ctx.font = '900 100px Arial, sans-serif';
    ctx.letterSpacing = spacing + 'px';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = ctx.strokeStyle = color;
    ctx.lineWidth = 2.2;
    ctx.translate(x, y + h);
    ctx.scale((w - slope * h) / ctx.measureText(word).width, h / 70);
    ctx.transform(1, 0, -slope, 1, 0, 0);
    ctx.fillText(word, 0, 0);
    ctx.strokeText(word, 0, 0);
    ctx.restore();
  };
  badge(69, 66, 56);
  text('WESTWIND', ink, 145, 24, 604, 83);
  text('AIR', accent, 768, 24, 239, 83);
  text('C-WZ07', ink, 14, 162, 562, 117, 7, 0);
  badge(831, 320, 173);
  text('WESTWIND  /  07', ivory, 18, 323, 573, 46, 7);
  text('C-WZ07', ink, 15, 414, 578, 76, 10, 0);
  return toTexture(c, true, false);
}

export function markings(panels: Panel[]): THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial> {
  const patches = panels.map(({ id, normal, at, nx = 1, ny = 1 }) => {
    const [x, y, w, h] = cells[id];
    const uv: number[] = [];
    const g = gridSurface(Array.from({ length: ny + 1 }, (_, i) =>
      Array.from({ length: nx + 1 }, (_, j) => {
        const u = j / nx, v = i / ny;
        uv.push((x + w * u) / 1024, 1 - (y + h * (1 - v)) / 512);
        return at(u, v);
      })), normal);
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    return g;
  });
  const mat = new THREE.MeshStandardMaterial({
    map: artwork(), roughness: 0.39, transparent: true, depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
  });
  const mesh = new THREE.Mesh(mergeGeometries(patches)!, mat);
  mesh.name = 'Westwind • enamel transfers';
  mesh.receiveShadow = true;
  return mesh;
}

// Upper half of the atlas is the panel itself. The artificial horizon,
// compass card and drums below it move behind cutouts in the panel.
// The radio is offset to port, leaving all five dials clear of the radar.
export const PANEL = {
  speed: 390, attitude: 526, altitude: 662, heading: 798, tach: 934,
  axis: 94, horizon: 122, compass: 304, cardY: 286, digitX: 414,
};

/** Sweep used by both the tick marks and the moving pointers. */
export const instrumentArc = (fraction: number) => 2.26 + 4.9 * fraction;

export function instrumentFaces(): THREE.CanvasTexture {
  const [c, ctx] = canvas(1024, 384);
  const { speed, attitude, altitude, heading, tach, axis, horizon, compass, cardY, digitX } = PANEL;
  const tau = 2 * Math.PI;
  const light = '#fff3d3', amber = '#ffc453', black = '#09151d';
  ctx.fillStyle = '#313b40';
  ctx.fillRect(0, 0, 1024, 384);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const circle = (x: number, y: number, r: number, color: string) => {
    ctx.beginPath();
    ctx.fillStyle = color;
    ctx.arc(x, y, r, 0, tau);
    ctx.fill();
  };
  const text = (word: string, x: number, y: number, size: number, color = light) => {
    ctx.fillStyle = color;
    ctx.font = 'bold ' + size + 'px Arial, sans-serif';
    ctx.fillText(word, x, y);
  };
  const tick = (x: number, y: number, a: number, r: number, l: number, w: number, color: string) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(a);
    ctx.fillStyle = color;
    ctx.fillRect(r - l, -w / 2, l, w);
    ctx.restore();
  };
  for (const x of [speed, attitude, altitude, heading, tach]) {
    circle(x, axis + 3, 67, '#181e21');
    circle(x, axis, 66, '#819296');
    circle(x, axis, 64, '#1b262d');
    circle(x, axis, 60, black);
    for (const s of [-1, 1]) for (const t of [-1, 1]) {
      circle(x + s * 56, axis + t * 55, 3.4, '#101e27');
      circle(x + s * 56, axis + t * 55, 2.3, '#829296');
    }
  }
  for (const x of [speed, tach]) {
    const rpm = x === tach, count = rpm ? 25 : 32;
    for (let i = 0; i <= count; i++) {
      const angle = instrumentArc(i / count), major = i % (rpm ? 5 : 8) === 0;
      const tint = rpm ? i >= 23 ? '#ff5f34' : '#50ce9b' : i >= 28 ? '#ffba3a' : '#64cfd1';
      tick(x, axis, angle, 59, 3, 7.5, tint);
      tick(x, axis, angle, 54, major ? 9 : 5, major ? 2.9 : 1.6, light);
      if (major) text(String(i * (rpm ? 1 : 5)), x + 35 * Math.cos(angle), axis + 35 * Math.sin(angle), 13);
    }
    text(rpm ? 'RPM' : 'KTS', x, axis + (rpm ? 21 : 38), 12, rpm ? amber : '#8aeeea');
  }
  text('×100', tach, axis + 37, 11);
  for (let i = 0; i < 50; i++) {
    const angle = (i / 50 - 0.25) * tau;
    tick(altitude, axis, angle, 56, i % 5 ? 4 : 8, i % 5 ? 1.4 : 3, light);
    if (i % 5 === 0) text(String(i / 5), altitude + 38 * Math.cos(angle), axis + 38 * Math.sin(angle), 13);
  }
  text('FT', altitude, axis - 16, 12, '#b6ffea');

  // A bank scale stays fixed around the horizon. The compass lubber mark
  // indicates the current track as the numbered card rotates below it.
  for (const i of [-60, -45, -30, -20, -10, 0, 10, 20, 30, 45, 60]) {
    tick(attitude, axis, (i - 90) * Math.PI / 180, 61, i % 30 ? 4 : 8, i === 0 ? 4 : 2, light);
  }
  tick(heading, axis, -Math.PI / 2, 64, 9, 6, amber);
  ctx.fillStyle = '#269dc5';
  ctx.fillRect(horizon - 74, cardY - 90, 148, 90);
  ctx.fillStyle = '#aa5734';
  ctx.fillRect(horizon - 74, cardY, 148, 90);
  ctx.fillStyle = light;
  ctx.fillRect(horizon - 74, cardY - 1, 148, 2);
  for (let i = -4; i <= 4; i++) {
    const len = i % 2 ? 10 : 21;
    ctx.fillRect(horizon - len / 2, cardY + i * 8, len, 1.8);
  }
  circle(compass, cardY, 62, black);
  for (let i = 0; i < 36; i++) {
    const angle = (i / 36 - 0.25) * tau;
    tick(compass, cardY, angle, 53, i % 3 ? 4 : 7, i % 3 ? 1.4 : 2.6, light);
    if (i % 3 === 0) {
      const cardinal = 'NESW'[i / 9];
      ctx.save();
      ctx.translate(compass, cardY);
      ctx.rotate(angle + Math.PI / 2);
      text(cardinal ?? String(i), 0, -35, cardinal ? 16 : 11, i === 0 ? '#ff8b47' : light);
      ctx.restore();
    }
  }
  for (let i = 0; i < 10; i++) {
    const x = digitX + i * 36;
    ctx.fillStyle = black;
    ctx.fillRect(x, cardY - 25, 36, 50);
    text(String(i), x + 18, cardY, 37, '#a0ffe1');
  }

  // Left end of the radio stack, brass switches and the master volume.
  ctx.fillStyle = '#172835';
  ctx.fillRect(15, 29, 289, 133);
  ctx.fillStyle = black;
  ctx.fillRect(39, 48, 242, 54);
  text('127.75', 103, 76, 31, amber);
  text('WESTWIND', 216, 76, 17, amber);
  for (const x of [51, 267]) {
    circle(x, 131, 18, '#809698');
    circle(x, 131, 15, '#202527');
    tick(x, 131, -1.3, 14, 9, 2.7, light);
  }
  for (let i = 0; i < 5; i++) {
    circle(95 + i * 32, 132, 11, black);
    tick(95 + i * 32, 132, i === 1 ? 1.57 : -1.57, 10, 13, 7, i === 1 ? '#f05826' : '#c4ded9');
  }
  // Solid white texels for the vertex-coloured upholstery, pilot and pointers.
  ctx.fillStyle = '#fff';
  ctx.fillRect(854, 227, 148, 134);
  return toTexture(c, true, false);
}
