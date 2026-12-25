// Azur Customs, centred on the rear exit. +z runs out of the shop. Keep the centre lane free all the way in.
import * as THREE from 'three';
import { Rng } from '../core/rng';
import { canvas } from './textures/misc';
import { ModelBuilder } from './furniture';
import { SERVICE_LIGHTS, SERVICE_Y } from './garageLights';

function serviceFloor(): THREE.CanvasTexture {
  const [sheet, m] = canvas(768, 1152);
  const rng = new Rng(722);
  m.fillStyle = '#656472';
  m.fillRect(0, 0, 768, 1152);
  for (let j = 0; j < 6; j++) {
    for (let i = 0; i < 4; i++) {
      m.fillStyle = rng.chance(0.5) ? '#17192519' : '#3027391d';
      m.fillRect(i * 192, j * 192, 190, 190);
      m.strokeStyle = '#242a34';
      m.strokeRect(i * 192, j * 192, 192, 192);
    }
  }
  // Recessed wheel tracks and a slotted drain along the threshold.
  for (const x of [277, 491]) {
    m.fillStyle = '#222333';
    m.fillRect(x - 44, 178, 88, 807);
    m.fillStyle = '#3e404c';
    m.fillRect(x - 39, 185, 78, 793);
    for (let i = 0; i < 84; i++) {
      m.fillStyle = '#242534';
      m.fillRect(x - 36, 191 + i * 9.3, 72, 3);
    }
  }
  m.fillStyle = '#161827';
  m.fillRect(130, 1094, 508, 24);
  m.fillStyle = '#797986';
  for (let x = 133; x < 636; x += 7) m.fillRect(x, 1095, 4, 22);
  for (const dir of [-1, 1]) {
    m.save();
    m.translate(384, 0);
    m.scale(dir, 1);
    m.fillStyle = '#41296e';
    m.fillRect(191, 0, 175, 1152);
    m.fillStyle = '#fed262';
    m.fillRect(188, 8, 8, 1138);
    m.fillStyle = '#ded4ff';
    m.fillRect(207, 8, 4, 1138);
    m.fillRect(360, 8, 4, 1138);
    for (let j = 0; j < 26; j++) {
      const y = 192 + j * 36;
      m.beginPath();
      m.moveTo(218, y);
      m.lineTo(260, y + 18);
      m.lineTo(260, y + 36);
      m.lineTo(218, y + 18);
      m.fill();
    }
    // Rubber streaks spread out as the car steers in. Scuffs and oil drops cut across the paint.
    for (let i = 0; i < 63; i++) {
      m.strokeStyle = '#18182122';
      m.lineWidth = rng.range(0.8, 3.5);
      const x = rng.range(70, 123);
      m.beginPath();
      m.moveTo(x, rng.range(185, 945));
      m.quadraticCurveTo(x, 950, x + rng.range(-65, 82), 1152);
      m.stroke();
    }
    m.restore();
  }
  m.fillStyle = '#ffdc74';
  m.fillRect(192, 141, 384, 10);
  m.font = '42px Anton, Impact, sans-serif';
  m.textAlign = 'center';
  m.fillText('SERVICE', 384, 1055);
  for (let i = 0; i < 14000; i++) {
    m.fillStyle = rng.chance(0.5) ? '#0f101635' : '#b7abb52c';
    m.fillRect(rng.range(0, 768), rng.range(0, 1152), rng.range(0.7, 3.5), rng.range(1, 6));
  }
  const map = new THREE.CanvasTexture(sheet);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  return map;
}

const steel = 0x394452, chrome = 0xbbc6ce, red = 0xc3301d, charcoal = 0x1b2029, amber = 0xffb728;

export function workshop(): THREE.Group {
  const scene = new THREE.Group();
  scene.name = 'azur-customs';
  const metal = new ModelBuilder(), lamps = new ModelBuilder();
  const box = (part: string, x: number, y: number, z: number, width: number, height: number, depth: number, color: number, batch = metal) =>
    batch.add(part, new THREE.BoxGeometry(width, height, depth).translate(x, y, z), color);

  const map = serviceFloor();
  const floor = new THREE.Mesh(new THREE.BoxGeometry(7.92, 0.024, 11.84), new THREE.MeshStandardMaterial({
    // Ground asphalt has this depth offset too. Without it the floor disappears at a shallow driving angle.
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
    map, roughness: 0.52, emissiveMap: map, emissive: 0x10121b,
  }));
  floor.name = 'service-floor';
  floor.position.set(0, 0.016, 6);
  floor.receiveShadow = true;
  scene.add(floor);

  // The centre is a drive-through. Mount the cabinets on the two long sides with the door open above the exit.
  box('shutter', 0, 3.75, 0.1, 7.75, 0.56, 0.13, steel);
  for (let i = 0; i < 5; i++) box('slat', 0, 3.54 + i * 0.1, 0.18, 7.68, 0.022, 0.025, chrome);
  box('shutter-edge', 0, 3.475, 0.14, 7.72, 0.087, 0.24, amber);
  for (const d of [-1, 1]) {
    const tool = (part: string, geo: THREE.BufferGeometry, color: number, batch = metal) =>
      batch.add(part, geo.rotateY(-d * Math.PI / 2).translate(d * 4, 0, 2.91), color);
    const sideBox = (part: string, x: number, y: number, z: number, w: number, h: number, depth: number, color: number, batch = metal) =>
      tool(part, new THREE.BoxGeometry(w, h, depth).translate(x, y, z), color, batch);
    sideBox('wall-panel', 0, 1.95, 0.11, 4.68, 3.9, 0.2, steel);
    for (const [y, h, color] of [[2.42, 0.24, red], [2.63, 0.092, amber], [2.77, 0.068, chrome]] as const)
      sideBox('band', 0, y, 0.22, 4.68, h, 0.032, color);
    sideBox('bench', 0, 0.97, 0.525, 4.08, 0.082, 0.69, chrome);
    for (const x of [-1.49, -0.5, 0.5, 1.49]) {
      sideBox('chest', x, 0.5, 0.505, 0.965, 0.875, 0.605, red);
      for (const y of [0.23, 0.43, 0.63, 0.83]) {
        sideBox('drawer', x, y, 0.815, 0.9, 0.15, 0.04, 0x99221a);
        sideBox('pull', x, y + 0.036, 0.842, 0.77, 0.024, 0.028, chrome);
      }
      sideBox('cabinet', x, 2.02, 0.38, 0.966, 0.52, 0.41, charcoal);
      sideBox('cabinet', x, 2, 0.598, 0.93, 0.46, 0.035, red);
      sideBox('pull', x, 1.83, 0.623, 0.49, 0.034, 0.039, chrome);
    }
    sideBox('work-light', 0, 1.734, 0.55, 3.85, 0.038, 0.066, 0xffedbc, lamps);
    // Combination wrenches hung in size order.
    for (let i = 0; i < 11; i++) {
      const x = -1.73 + i * 0.168, h = 0.38 - i * 0.017;
      sideBox('wrench', x, 1.57 - h / 2, 0.26, 0.028, h, 0.023, chrome);
      tool('ring', new THREE.TorusGeometry(0.036, 0.012, 4, 8).translate(x, 1.59, 0.26), chrome);
    }
    for (let i = 0; i < 8; i++) {
      const x = 0.41 + i * 0.19;
      const h = i % 3 === 0 ? 0.29 : 0.2;
      tool('oil', new THREE.CylinderGeometry(0.072, 0.072, h, 8).translate(x, 1.011 + h / 2, 0.49), [red, amber, chrome][i % 3]!);
      tool('cap', new THREE.CylinderGeometry(0.038, 0.038, 0.045, 8).translate(x, 1.034 + h, 0.49), charcoal);
    }
    // Slim wheel towers flank the rear opening, each facing the incoming traffic.
    const centre = 3.51 * d;
    box('jamb', centre, 1.96, 0.12, 0.96, 3.92, 0.26, charcoal);
    for (const x of [3.1, 3.92]) box('rack', x * d, 1.87, 0.43, 0.065, 3.74, 0.44, steel);
    for (let i = 0; i < 4; i++) {
      const y = 0.508 + i * 0.85;
      box('rack', centre, y - 0.388, 0.43, 0.87, 0.071, 0.52, amber);
      metal.add('tyre', new THREE.TorusGeometry(0.272, 0.086, 8, 20).translate(centre, y, 0.51), 0x15171c);
      metal.add('rim', new THREE.TorusGeometry(0.209, 0.021, 5, 20).translate(centre, y, 0.574), chrome);
      for (let j = 0; j < 3; j++)
        metal.add('spoke', new THREE.BoxGeometry(0.417, 0.04, 0.035).rotateZ(j * Math.PI / 3 + 0.2).translate(centre, y, 0.553), chrome);
    }
    // Lift columns at the edges of the canopy, strip lights on the uprights.
    for (const z of [5.4, 11.92]) {
      const x = d * 3.83;
      box('column', x, 1.99, z, 0.29, 3.98, 0.34, steel);
      box('base', x, 0.43, z, 0.32, 0.86, 0.4, red);
      for (const h of [0.21, 0.59]) box('warning', x, h, z, 0.34, 0.11, 0.42, 0xffc12e);
      box('trim', x, 2.24, z + 0.179, 0.17, 2.49, 0.04, charcoal);
      box('light', x, 2.24, z + 0.21, 0.082, 2.31, 0.031, 0xc1dfff, lamps);
    }
    box('rail', 3.8 * d, 3.83, 6, 0.19, 0.26, 11.95, red);
    box('light', 3.8 * d, 3.67, 6, 0.06, 0.05, 11.86, 0xff7040, lamps);
    for (const z of SERVICE_LIGHTS) {
      box('rod', d * 1.69, 3.99, z, 0.024, 0.42, 0.024, steel);
    }
  }
  for (const z of SERVICE_LIGHTS) {
    box('shade', 0, SERVICE_Y + 0.11, z, 4.11, 0.134, 0.44, steel);
    for (const dz of [-0.111, 0.111]) box('tube', 0, SERVICE_Y, z + dz, 3.96, 0.075, 0.104, 0xe3f2ff, lamps);
  }
  box('fascia', 0, 4.058, 12.21, 8.36, 0.15, 0.06, red);
  box('lip', 0, 3.953, 12.21, 8.36, 0.049, 0.07, 0xff995a, lamps);
  const parts = new THREE.Mesh(metal.build('workshop'), new THREE.MeshStandardMaterial({
    vertexColors: true, roughness: 0.44, metalness: 0.23,
  }));
  parts.castShadow = parts.receiveShadow = true;
  const tubes = new THREE.Mesh(lamps.build('workshop-lights'), new THREE.MeshBasicMaterial({
    vertexColors: true, color: new THREE.Color(3.4, 3.4, 3.4),
  }));
  scene.add(parts, tubes);
  return scene;
}
