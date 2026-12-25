// The back patch of the denim jacket. Drawn once in thread colours, then shaded with the folds of the cloth.
import * as THREE from 'three';
import { canvas } from './misc';

export function azurPatch(): THREE.CanvasTexture {
  const [image, m] = canvas(512, 512);
  const navy = '#111b29', cream = '#f8e7b9', flame = '#e74527', gold = '#ffb43f';
  m.lineJoin = 'round';
  m.lineCap = 'round';
  m.translate(256, 246);

  function panel(shape: string, fill: string, border: number): void {
    const path = new Path2D(shape);
    m.strokeStyle = navy;
    m.lineWidth = border;
    m.stroke(path);
    m.fillStyle = fill;
    m.fill(path);
  }

  // The two wings, in three overlapping bands of satin stitch.
  for (const dir of [-1, 1]) {
    m.save();
    m.scale(dir, 1);
    for (let i = 2; i >= 0; i--) {
      m.save();
      m.translate(-25 * i, 45 * i);
      panel('M75 -44 Q161 -53 242 -103 Q224 -39 179 -28 L76 7 Z', [cream, gold, flame][i]!, 14);
      m.restore();
    }
    m.restore();
  }

  for (const [r, fill] of [[126, navy], [116, cream], [107, navy], [97, flame]] as const) {
    m.fillStyle = fill;
    m.beginPath();
    m.arc(0, 0, r, 0, Math.PI * 2);
    m.fill();
  }
  m.strokeStyle = cream;
  m.lineWidth = 2.8;
  m.setLineDash([5, 6]);
  m.beginPath();
  m.arc(0, 0, 103, 0, Math.PI * 2);
  m.stroke();
  m.setLineDash([]);
  panel('M-50 -64 L73 -64 L66 -30 Q20 16 7 77 L-46 77 Q-30 16 16 -23 L-62 -23 Z', cream, 13);
  // Curved name tape and a small, swallow-tailed club banner.
  panel('M-188 -133 Q0 -284 188 -133 L151 -84 Q0 -201 -151 -84 Z', navy, 14);
  m.textAlign = 'center';
  m.textBaseline = 'middle';
  m.fillStyle = cream;
  m.font = '900 66px Arial, sans-serif';
  for (const [i, letter] of [...'AZUR'].entries()) {
    m.save();
    m.translate(0, 96);
    m.rotate((i - 1.5) * 0.252);
    m.fillText(letter, 0, -267);
    m.restore();
  }
  panel('M-149 110 Q0 177 149 110 L136 155 L144 182 Q0 239 -144 182 L-136 155 Z', cream, 13);
  m.fillStyle = navy;
  m.font = '900 italic 41px Arial, sans-serif';
  for (const [i, letter] of [...'CUSTOMS'].entries()) {
    m.save();
    m.translate(0, -179);
    m.rotate((3 - i) * 0.096);
    m.fillText(letter, 0, 356);
    m.restore();
  }
  // A ridged thread catches alternating lines of light and dark only at close range.
  m.globalCompositeOperation = 'source-atop';
  m.rotate(-0.54);
  for (let i = -320; i < 320; i += 4) {
    m.fillStyle = '#30112050';
    m.fillRect(i, -320, 1, 640);
    m.fillStyle = '#fffbd52e';
    m.fillRect(i + 1, -320, 1, 640);
  }
  const map = new THREE.CanvasTexture(image);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  map.name = 'azur-customs';
  return map;
}
