// What Mama Lou has for Kai when he brings her Walt's car (sim/missions/lou.ts): the birthday cake that was on its back
// seat, a piece of it gone, and the keys of his own old truck. Both lie on her open palm: x to her left, y up, z on to
// whoever she shows them to, who reads the icing from there.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { write } from './ledgerPage';

const SIZE = 512;
/** The texel that is plain white, for everything the vertices colour. */
const PLAIN = 0.992;

const CAKE = { r: 0.118, h: 0.07, board: 0.145 } as const;
/** The missing piece (rad round the cake from whoever looks at it), on his right. */
const PIECE = { from: 0.3, to: 0.95 } as const;

function tint(geo: THREE.BufferGeometry, color: number, keepUv = false): THREE.BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo;
  const n = g.getAttribute('position').count;
  const c = new THREE.Color(color);
  const colors = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.toArray(colors, i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  if (!keepUv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2).fill(PLAIN), 2));
  return g;
}

const ICING = 0xf6efe2;
const SPONGE = 0xd9ab62;
const JAM = 0x9c2436;

export function cakeGeometry(): THREE.BufferGeometry {
  const { r, h, board } = CAKE;
  const base = 0.006;
  const [start, length] = [PIECE.to, Math.PI * 2 - (PIECE.to - PIECE.from)];
  const parts: THREE.BufferGeometry[] = [
    tint(new THREE.CylinderGeometry(board, board, base, 48).translate(0, base / 2, 0), 0xb9bcc0),
    tint(new THREE.CylinderGeometry(r, r, h, 56, 1, true, start, length).translate(0, base + h / 2, 0), ICING),
  ];
  // The top: a disc without the piece, its icing read with its head away from the reader.
  const top = new THREE.CircleGeometry(r, 56, start - Math.PI / 2, length).rotateX(-Math.PI / 2).translate(0, base + h, 0);
  const uv = top.getAttribute('uv');
  const at = top.getAttribute('position');
  for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.5 + (at.getX(i) / r) * 0.47, 0.5 - (at.getZ(i) / r) * 0.47);
  parts.push(tint(top, 0xffffff, true));
  // Where it is cut: sponge, jam, sponge.
  for (const [a, side] of [[PIECE.from, 1], [PIECE.to, -1]] as const) {
    for (const [y0, y1, color] of [[0, 0.44, SPONGE], [0.44, 0.54, JAM], [0.54, 0.93, SPONGE], [0.93, 1, ICING]] as const) {
      const cut = new THREE.PlaneGeometry(r, h * (y1 - y0)).translate(r / 2, base + (h * (y0 + y1)) / 2, 0);
      if (side < 0) cut.rotateY(Math.PI).translate(r, 0, 0);
      parts.push(tint(cut.rotateY(a - Math.PI / 2), color));
    }
  }
  // Piped round the rim and the foot.
  for (const [y, size, color] of [[base + h, 0.0085, 0xd9778c], [base + 0.004, 0.0075, ICING]] as const) {
    const count = 40;
    for (let k = 0; k < count; k++) {
      const a = start + (length * (k + 0.5)) / count;
      parts.push(tint(new THREE.SphereGeometry(size, 8, 6).scale(1, 0.8, 1).translate(Math.sin(a) * (r - 0.004), y, Math.cos(a) * (r - 0.004)), color));
    }
  }
  return mergeGeometries(parts)!;
}

/** The writing on the icing, or null where there is nothing to draw it on (a test without a page). */
export function cakeTexture(): THREE.Texture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = SIZE;
  const g = canvas.getContext('2d');
  if (!g) return null;
  g.fillStyle = '#f7f1e6';
  g.fillRect(0, 0, SIZE, SIZE);
  g.fillStyle = '#ffffff';
  g.fillRect(SIZE - 10, 0, 10, 10);
  g.lineCap = g.lineJoin = 'round';
  g.strokeStyle = '#a3142c';
  g.lineWidth = 9;
  write(g, 'HAPPY 60TH', 98, 112, 38, 5);
  g.lineWidth = 13;
  write(g, 'WALT', 138, 182, 62, 19);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  return map;
}

/** Two keys and a leather tag on a ring, lying flat. */
export function keysGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [tint(new THREE.TorusGeometry(0.015, 0.0013, 6, 28).rotateX(Math.PI / 2), 0xc9ccd0)];
  const key = (turn: number, brass: number): void => {
    const bits = [
      new THREE.CylinderGeometry(0.0125, 0.0125, 0.0024, 20).translate(0, 0, 0.012),
      new THREE.BoxGeometry(0.0062, 0.0022, 0.036).translate(0, 0, 0.041),
      new THREE.BoxGeometry(0.004, 0.0022, 0.005).translate(0.004, 0, 0.044),
      new THREE.BoxGeometry(0.004, 0.0022, 0.006).translate(0.004, 0, 0.054),
    ];
    for (const b of bits) parts.push(tint(b.translate(0, 0, 0.012).rotateY(turn), brass));
  };
  key(0.5, 0xc6a052);
  key(-0.15, 0xb5b8bc);
  parts.push(tint(new THREE.BoxGeometry(0.026, 0.004, 0.05).translate(0, 0, 0.041).rotateY(-1.5), 0x5c3420));
  return mergeGeometries(parts)!.translate(0, 0.004, -0.015);
}
