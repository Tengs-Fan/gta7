// Markers by their share of the frame: an interaction marker reads as a marker from across a street and is never a wash
// over the scene, from the foot camera (its boom, the far zoom's, the aim's), the chase camera driving through one and a
// sniper's scope, landscape and portrait; the first frames of a new game and of a loaded save at every heading; a
// weapon pickup near the lens. The share is measured on the meshes as drawn, rasterised on a coarse grid of the frame.

import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { CameraController, FOOT_BOOM, FOOT_BOOM_AIM, FOOT_BOOM_FAR } from '../../src/render/camera';
import { MARKER_ALPHA, MARKER_COVER_FULL, MARKER_DIAMOND_MAX, MARKER_DIAMOND_MIN, MarkerView, PICKUP_LENGTHS, PICKUP_MIN, PICKUP_MODEL_MAX, markerCover } from '../../src/render/markers';
import { Pickup } from '../../src/sim/entities';
import type { Marker } from '../../src/sim/interactions';
import { Sim } from '../../src/sim/sim';
import { neutralInput } from '../../src/sim/input';
import { applySave, serialize } from '../../src/sim/progress';
import { applyExt, serializeExt } from '../../src/sim/saveExt';
import { lensAt, world } from './helpers';

vi.hoisted(() => {
  const g = globalThis as Record<string, unknown>;
  const ctx2d = (): unknown => {
    const store: Record<string | symbol, unknown> = {
      getImageData: (_x: number, _y: number, w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }),
      createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }),
      measureText: () => ({ width: 100 }),
      createLinearGradient: () => ({ addColorStop: () => {} }),
      createRadialGradient: () => ({ addColorStop: () => {} }),
    };
    // Every other 2D call is a no-op; property writes are kept.
    return new Proxy(store, {
      get: (o, k) => (k in o ? o[k] : () => {}),
      set: (o, k, v) => {
        o[k] = v;
        return true;
      },
    });
  };
  const canvas = (): Record<string, unknown> => ({
    width: 300,
    height: 150,
    clientWidth: 1280,
    clientHeight: 720,
    style: {},
    getContext: (kind: string) => (kind === '2d' ? ctx2d() : null),
    addEventListener: () => {},
    removeEventListener: () => {},
  });
  g.document ??= { createElement: canvas, createElementNS: canvas };
  g.window ??= { devicePixelRatio: 1, innerWidth: 1280, innerHeight: 720, addEventListener: () => {} };
});

const DT = 1 / 60;
/**
 * The most of the frame one marker covers, as drawn, from any camera here (its ring round him from the 3.2 m boom covers
 * about 1%; the rule is kept on the view's own scale, and toward the frame's corners the projection draws a marker up to
 * half again as large), and of a portrait frame, which the ring round his feet spans from side to side. Before, the
 * column round him covered 15% of the frame, beside him on the New Game's first frame 13%, and through the scope 21%.
 */
const MARKER_MOST = 0.05;
const MARKER_MOST_PORTRAIT = 0.05;

const GW = 192;
const GH = 108;
const va = new THREE.Vector3();
const vb = new THREE.Vector3();
const vc = new THREE.Vector3();

/** `poly` (view space) clipped to in front of the near plane at -near. */
function clipNear(poly: THREE.Vector3[], near: number): THREE.Vector3[] {
  const out: THREE.Vector3[] = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i]!;
    const b = poly[(i + 1) % poly.length]!;
    const ina = a.z <= -near;
    const inb = b.z <= -near;
    if (ina) out.push(a);
    if (ina !== inb) out.push(a.clone().lerp(b, (-near - a.z) / (b.z - a.z)));
  }
  return out;
}

/**
 * The share of `cam`'s frame covered by the drawn meshes under `root` (visible, not scaled away), counted on a GW x GH
 * grid of the frame's cells by their centres, each cell by the most opaque mesh over it: a beam by its opacity against
 * a whole column's (MARKER_ALPHA), a diamond or a pickup by its own.
 */
function share(root: THREE.Object3D, cam: THREE.PerspectiveCamera): number {
  cam.updateMatrixWorld(true);
  root.updateMatrixWorld(true);
  const grid = new Float32Array(GW * GH);
  const meshes: THREE.Mesh[] = [];
  root.traverseVisible((o) => {
    if (o instanceof THREE.Mesh && o.scale.x > 1e-4 && o.scale.y > 1e-4 && (o.material as THREE.Material).opacity > 0.01) meshes.push(o);
  });
  for (const mesh of meshes) {
    const opacity = (mesh.material as THREE.Material).opacity;
    const weight = mesh.name === 'beam' ? opacity / MARKER_ALPHA : opacity;
    const pos = mesh.geometry.getAttribute('position');
    const index = mesh.geometry.getIndex();
    const n = index ? index.count : pos.count;
    const mv = new THREE.Matrix4().multiplyMatrices(cam.matrixWorldInverse, mesh.matrixWorld);
    for (let t = 0; t < n; t += 3) {
      const at = (k: number, v: THREE.Vector3) => v.fromBufferAttribute(pos, index ? index.getX(t + k) : t + k).applyMatrix4(mv);
      const poly = clipNear([at(0, va).clone(), at(1, vb).clone(), at(2, vc).clone()], cam.near);
      if (poly.length < 3) continue;
      const pts = poly.map((p) => p.applyMatrix4(cam.projectionMatrix));
      // Fan the clipped polygon into triangles and mark the cells whose centres fall inside.
      for (let k = 1; k + 1 < pts.length; k++) fill(grid, weight, pts[0]!, pts[k]!, pts[k + 1]!);
    }
  }
  let covered = 0;
  for (const c of grid) covered += c;
  return covered / (GW * GH);
}

function fill(grid: Float32Array, weight: number, a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3): void {
  const px = (x: number) => ((x + 1) / 2) * GW;
  const py = (y: number) => ((y + 1) / 2) * GH;
  const [ax, ay, bx, by, cx, cy] = [px(a.x), py(a.y), px(b.x), py(b.y), px(c.x), py(c.y)];
  const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
  if (Math.abs(area) < 1e-12) return;
  const x0 = Math.max(0, Math.floor(Math.min(ax, bx, cx)));
  const x1 = Math.min(GW - 1, Math.ceil(Math.max(ax, bx, cx)));
  const y0 = Math.max(0, Math.floor(Math.min(ay, by, cy)));
  const y1 = Math.min(GH - 1, Math.ceil(Math.max(ay, by, cy)));
  for (let j = y0; j <= y1; j++) {
    for (let i = x0; i <= x1; i++) {
      const x = i + 0.5;
      const y = j + 0.5;
      const w0 = ((bx - x) * (cy - y) - (by - y) * (cx - x)) / area;
      const w1 = ((cx - x) * (ay - y) - (cy - y) * (ax - x)) / area;
      if (w0 >= 0 && w1 >= 0 && w0 + w1 <= 1) grid[j * GW + i] = Math.max(grid[j * GW + i]!, weight);
    }
  }
}

/**
 * The diamond's height as a share of the frame's height at its distance from the lens (the share of the view's height it
 * spans, wherever on screen it stands; toward the frame's corners the projection draws everything a little larger).
 */
function screenHeight(o: THREE.Mesh, cam: THREE.PerspectiveCamera): number {
  o.updateWorldMatrix(true, false);
  const d = o.getWorldPosition(new THREE.Vector3()).distanceTo(cam.position);
  return (0.64 * o.scale.y) / (2 * d * Math.tan((cam.fov * Math.PI) / 360));
}

const save: Marker = { id: 'save:t', kind: 'save', x: 0, z: 0, radius: 1.5, label: '', color: 0x55ccff, ref: '' };
/** A multiplayer race start: its column stands in the middle of an 8 m circle he can be well inside. */
const race: Marker = { id: 'race:t', kind: 'streetRun', x: 0, z: 0, radius: 8, label: '', color: 0x50f1d1, ref: '' };

/** What one marker view draws: its share of the frame, its diamond's height on screen, and its form. */
function drawnOf(view: MarkerView, cam: THREE.PerspectiveCamera) {
  const g = view.group.children[0]!;
  const icon = g.getObjectByName('icon') as THREE.Mesh;
  return { share: share(g, cam), diamond: g.visible && icon.visible ? screenHeight(icon, cam) : 0, ring: g.userData.ring as number, fade: g.visible ? (g.userData.fade as number) : 0 };
}

/**
 * Walks him along +z from 30 m short of `m` to 8 m past it, `side` m off its middle, the camera `boom` m behind his head
 * on a `fov` degree lens a little down (foot views stated by the boom the camera reports); the worst share and diamond.
 */
function walk(m: Marker, boom: number, fov: number, side: number, aspect: number, aiming = false) {
  const view = new MarkerView();
  let most = 0;
  let diamond = 0;
  let t = 0;
  for (let pz = -30; pz <= 8; pz += 0.1) {
    const cam = lensAt(side - 0.42, 2.0, pz - boom, 0, -0.08, 1, fov, aspect);
    t += DT;
    view.syncMarkers([m], t, cam, { x: side, z: pz }, aiming, Infinity, { dx: 0, dz: 1, boom });
    const d = drawnOf(view, cam);
    most = Math.max(most, d.share);
    diamond = Math.max(diamond, d.diamond);
  }
  return { most, diamond };
}

describe('a marker is a marker from across the street and no wash over the frame near it', () => {
  it('same-colour locations have their own readable signs which turn with the camera', () => {
    const view = new MarkerView();
    const cam = lensAt(-10, 2, -8, 1, -0.1, 1);
    view.syncMarkers([{ ...save, id: 'garage', kind: 'garage' }, { ...save, id: 'arcade', kind: 'business' }, { ...save, id: 'lou', kind: 'mission', color: 0xff4fa3 }], 0, cam);
    const signs = view.group.children.map((g) => g.getObjectByName('icon') as THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>);
    expect(signs.map((s) => s.material.map?.name)).toEqual(['location-garage', 'location-$', 'location-L']);
    for (const sign of signs) expect(sign.quaternion.equals(cam.quaternion)).toBe(true);
  });

  it('walking up to one, through it and out of it, on the foot boom, the far zoom and aiming, landscape and portrait', () => {
    for (const m of [save, race]) {
      for (const [boom, fov, aiming] of [[FOOT_BOOM, 60, false], [FOOT_BOOM_FAR, 68, false], [FOOT_BOOM_AIM, 52, true]] as const) {
        for (const side of [0, 1, 2.5]) {
          for (const aspect of [16 / 9, 390 / 844]) {
            const r = walk(m, boom, fov, side, aspect, aiming);
            const label = `${m.kind}, boom ${boom}, ${side} m off, aspect ${aspect.toFixed(2)}: ${JSON.stringify(r)}`;
            expect(r.most, label).toBeLessThanOrEqual(aspect > 1 ? MARKER_MOST : MARKER_MOST_PORTRAIT);
            expect(r.diamond, label).toBeLessThanOrEqual(MARKER_DIAMOND_MAX + 1e-9);
          }
        }
      }
    }
  });

  it('through a sniper scope (a quarter and an eighth of the lens) from 5 to 60 m, and from the chase camera driving through one', () => {
    for (const zoom of [4, 8]) {
      for (let d = 5; d <= 60; d += 0.5) {
        const view = new MarkerView();
        // From his eye, aimed at the marker's foot.
        const cam = lensAt(0, 1.6, -d, 0, (0.3 - 1.6) / d, 1, 68 / zoom);
        view.syncMarkers([save], 0, cam, { x: 0, z: -d }, true);
        const r = drawnOf(view, cam);
        expect(r.share, `scope x${zoom} at ${d} m`).toBeLessThanOrEqual(MARKER_MOST);
        expect(r.diamond, `scope x${zoom} at ${d} m`).toBeLessThanOrEqual(MARKER_DIAMOND_MAX + 1e-9);
      }
    }
    // The chase camera 6 m behind and 2.6 m over a car's middle, a 70 degree lens a little down, the car driven over it
    // (in a vehicle the camera reports no foot view) at 36 m/s, 60 frames a second: the column sinks to its ring over
    // metres of the approach, never more than 0.75 m of its height for each metre the camera travels (three frames or more at that speed).
    for (const side of [0, 1.5, 3]) {
      const view = new MarkerView();
      let prev: { h: number; z: number } | null = null;
      let steepest = 0;
      for (let cz = -30; cz <= 10; cz += 36 / 60) {
        const cam = lensAt(side, 2.6, cz - 6, 0, -0.15, 1, 70);
        view.syncMarkers([race], 0, cam, { x: side, z: cz });
        const r = drawnOf(view, cam);
        expect(r.share, `chase ${side} m off at ${cz.toFixed(1)}`).toBeLessThanOrEqual(MARKER_MOST);
        const h = view.group.children[0]!.getObjectByName('beam')!.scale.y;
        if (prev) steepest = Math.max(steepest, Math.abs(h - prev.h) / Math.abs(cz - prev.z));
        prev = { h, z: cz };
      }
      expect(steepest, `chase ${side} m off`).toBeLessThan(0.75);
    }
  });

  it('it keeps its form and size as the view pans across it: nothing of it depends on where on screen it stands', () => {
    for (const [dist, fov] of [[6.5, 60], [4, 60], [10, 68], [12, 17]] as const) {
      const view = new MarkerView();
      let first: { h: number; a: number; icon: number } | null = null;
      for (let deg = -50; deg <= 50; deg += 0.5) {
        const a = (deg * Math.PI) / 180;
        const cam = lensAt(0, 2.0, -dist, Math.sin(a), -0.08, Math.cos(a), fov);
        view.syncMarkers([save], 0, cam, { x: 0, z: -dist + FOOT_BOOM }, false, Infinity, { dx: 0, dz: 1, boom: FOOT_BOOM });
        const g = view.group.children[0]!;
        const now = { h: g.getObjectByName('beam')!.scale.y, a: ((g.getObjectByName('beam') as THREE.Mesh).material as THREE.Material).opacity, icon: g.getObjectByName('icon')!.scale.x };
        first ??= now;
        const label = `${dist} m, ${fov} degrees, panned ${deg}`;
        expect(now.h, label).toBeCloseTo(first.h, 9);
        expect(now.a, label).toBeCloseTo(first.a, 9);
        expect(now.icon, label).toBeCloseTo(first.icon, 9);
      }
    }
  });

  it('from across a street and from 30 m its column stands whole, and its diamond is at least MARKER_DIAMOND_MIN of the frame', () => {
    for (const d of [12, 20, 30, 45]) {
      const view = new MarkerView();
      const cam = lensAt(-0.42, 2.0, -d - FOOT_BOOM, 0, -0.05, 1, 60);
      view.syncMarkers([save], 0, cam, { x: 0, z: -d }, false, Infinity, { dx: 0, dz: 1, boom: FOOT_BOOM });
      const r = drawnOf(view, cam);
      expect(r.fade, `${d} m`).toBe(1);
      expect(r.ring, `${d} m`).toBe(0);
      expect(markerCover(cam, 0, 0.15, 0), `${d} m`).toBeLessThan(MARKER_COVER_FULL);
      expect(r.diamond, `${d} m`).toBeGreaterThanOrEqual(MARKER_DIAMOND_MIN - 1e-3);
    }
  });

  it('standing in it, he sees a ring round his feet and a small diamond over his head, not a column round him', () => {
    for (const m of [save, race]) {
      const view = new MarkerView();
      const cam = lensAt(-0.42, 2.0, -FOOT_BOOM, 0, -0.1, 1, 60);
      view.syncMarkers([m], 0, cam, { x: 0, z: 0 }, false, Infinity, { dx: 0, dz: 1, boom: FOOT_BOOM });
      const r = drawnOf(view, cam);
      expect(r.fade).toBe(1);
      expect(r.ring).toBe(1);
      expect(r.share).toBeLessThan(0.015);
      // Clear of his head (1.8 m over the column's foot).
      const icon = view.group.children[0]!.getObjectByName('icon')!;
      expect(icon.position.y - 0.32 * icon.scale.y).toBeGreaterThan(1.85);
    }
  });

  it('at every heading round the New Game spawn and a loaded save, no marker covers more than MARKER_MOST of the frame', () => {
    // A save from further on (Wheels done, money and a pistol), loaded as Game.startSim loads one: other contacts' markers.
    const played = new Sim({ world: world(), ambient: false, police: false, startHour: 11 });
    played.progress.markDone('wheels');
    played.progress.money = 4200;
    const save = serialize(played.progress, [{ id: 'pistol', ammo: 60 }], 0, 14.25, 3, serializeExt(played));
    for (const [w, h, loaded] of [[1600, 900, false], [390, 844, false], [1600, 900, true], [390, 844, true]] as const) {
      const sim = new Sim({ world: world(), ambient: false, police: false, startHour: loaded ? save.hours : 11 });
      if (loaded) {
        applySave(sim.progress, save);
        sim.clock.day = save.day;
        for (const wpn of save.weapons) sim.player.inventory.give(wpn.id, wpn.ammo);
        sim.pickupSys.syncCollected();
        applyExt(sim, save.ext);
        sim.missions.refreshMarkers();
      }
      const cam = new CameraController(w / h);
      cam.mode = 'play';
      cam.reset(sim);
      const view = new MarkerView();
      let worst = 0;
      for (let deg = 0; deg < 360; deg += 10) {
        cam.yaw = (deg * Math.PI) / 180;
        cam.pitch = -0.05;
        for (let k = 0; k < 30; k++) cam.update(DT, sim, false);
        view.syncMarkers(sim.interactions.markers, 0, cam.camera, sim.playerPos(), false, Infinity, cam.markerView() ?? undefined, (x, z) => sim.world.groundHeight(x, z));
        for (const g of view.group.children) {
          const s = share(g, cam.camera);
          worst = Math.max(worst, s);
          expect(s, `${w}x${h}${loaded ? ', loaded' : ''}, heading ${deg}`).toBeLessThanOrEqual(w > h ? MARKER_MOST : MARKER_MOST_PORTRAIT);
        }
      }
      // The save point beside him is in the frame at some of those headings.
      expect(worst, `${w}x${h}`).toBeGreaterThan(0.001);
    }
  });
});

describe('a marker at arm\'s length beside him is drawn whole and small, as the camera reports the view', () => {
  /** Building faces with open ground 6 m out in front of their middle (camera_wall.test.ts's openFaces, the first few). */
  function faces(): Array<{ x: number; z: number; ox: number; oz: number }> {
    const w = world();
    const out: Array<{ x: number; z: number; ox: number; oz: number }> = [];
    for (const b of w.layout.buildings) {
      const t = b.tiers[0];
      if (!t || out.length >= 4) continue;
      for (const side of ['N', 'S', 'E', 'W'] as const) {
        const alongX = side === 'N' || side === 'S';
        if ((alongX ? t.maxX - t.minX : t.maxZ - t.minZ) < 8) continue;
        const x = side === 'W' ? t.minX : side === 'E' ? t.maxX : (t.minX + t.maxX) / 2;
        const z = side === 'N' ? t.minZ : side === 'S' ? t.maxZ : (t.minZ + t.maxZ) / 2;
        const ox = side === 'W' ? -1 : side === 'E' ? 1 : 0;
        const oz = side === 'N' ? -1 : side === 'S' ? 1 : 0;
        let open = true;
        for (let o = 0.36; o <= 7 && open; o += 0.4) for (const a of [-4, -2, 0, 2, 4]) if (!w.isFree(x + ox * o + (alongX ? a : 0), z + oz * o + (alongX ? 0 : a), 0.35)) open = false;
        if (open && !w.layout.props.some((q) => Math.hypot(q.x - x, q.z - z) < 8)) {
          out.push({ x, z, ox, oz });
          break;
        }
      }
    }
    return out;
  }

  it('at rest, looking up and down, aiming, on the far zoom and halfway to it, and with a wall 1.2 to 2.4 m behind him', () => {
    let cases = 0;
    for (const f of faces()) {
      for (const [label, gap, pitch, aim, zoom, frames] of [
        ['at rest', 6, -0.12, false, 0, 60],
        ['looking up', 6, 0.35, false, 0, 60],
        ['looking down', 6, -0.5, false, 0, 60],
        ['aiming', 6, -0.12, true, 0, 60],
        ['far zoom', 6, -0.12, false, 1, 60],
        ['halfway to the far zoom', 6, -0.12, false, 1, 6],
        ['a wall 2.4 m behind', 2.4, -0.12, false, 0, 60],
        ['a wall 1.2 m behind', 1.2, -0.12, false, 0, 60],
      ] as const) {
        for (const sideways of [-2.5, 2.5]) {
          const sim = new Sim({ world: world(), ambient: false, police: false, startHour: 12 });
          const p = sim.player;
          const heading = Math.atan2(f.ox, f.oz);
          p.pos.x = f.x + f.ox * gap;
          p.pos.z = f.z + f.oz * gap;
          p.pos.y = sim.world.groundHeight(p.pos.x, p.pos.z);
          p.heading = heading;
          p.inventory.give('pistol', 50);
          p.inventory.current = 'pistol';
          const cam = new CameraController(16 / 9);
          cam.mode = 'play';
          cam.reset(sim);
          cam.yaw = heading;
          cam.pitch = pitch;
          for (let k = 0; k < frames; k++) {
            if (k === frames - 6 || (frames === 6 && k === 0)) cam.zoomLevel = zoom;
            const ray = cam.rayFor();
            sim.update(DT, { ...neutralInput(), aim, cameraYaw: cam.yaw, aimOrigin: ray.origin, aimDir: ray.dir });
            cam.update(DT, sim, aim);
          }
          // 2.5 m to his side, as deep in the view as he stands.
          const m: Marker = { ...save, x: p.pos.x - Math.cos(heading) * sideways, z: p.pos.z + Math.sin(heading) * sideways };
          const view = new MarkerView();
          view.syncMarkers([m], 0, cam.camera, { x: p.pos.x, z: p.pos.z }, aim, Infinity, cam.markerView() ?? undefined);
          const r = drawnOf(view, cam.camera);
          const what = `${label}, ${sideways} m to his side: ${JSON.stringify(r)}`;
          expect(r.fade, what).toBe(1);
          expect(r.share, what).toBeLessThanOrEqual(MARKER_MOST);
          expect(r.diamond, what).toBeLessThanOrEqual(MARKER_DIAMOND_MAX + 1e-9);
          cases++;
        }
      }
    }
    expect(cases).toBeGreaterThanOrEqual(48);
  });
});

describe('a weapon pickup: its own model at its kind\'s size over a ring, opaque, findable far off and never filling the frame', () => {
  /** The pickup's model's longest side, as a share of the frame's height at its distance from the lens. */
  function drawnSize(view: MarkerView, cam: THREE.PerspectiveCamera): number {
    const g = view.group.children[0]!;
    const model = g.children[0] as THREE.Mesh;
    model.geometry.computeBoundingBox();
    const size = model.geometry.boundingBox!.getSize(new THREE.Vector3());
    const world = Math.max(size.x, size.y, size.z) * model.scale.x;
    const at = model.getWorldPosition(new THREE.Vector3()).distanceTo(cam.position);
    return world / (2 * at * Math.tan((cam.fov * Math.PI) / 360));
  }

  it('from 1 to 45 m from the lens: within PICKUP_MODEL_MAX near, at least PICKUP_MIN out to 30 m, its own length between', () => {
    for (const weapon of ['pistol', 'knife', 'grenade', 'smg', 'rifle', 'sniper', 'rocket'] as const) {
      const view = new MarkerView();
      const p = new Pickup(1, 'weapon', { x: 0, y: 0, z: 0 }, 1, weapon, 0, '');
      for (let d = 1; d <= 45; d += 0.25) {
        const cam = lensAt(0.6, 2.0, -d, 0, -0.25, 1, 60);
        view.syncPickups([p], 0, cam.position.x, cam.position.z, cam);
        view.group.updateMatrixWorld(true);
        const h = drawnSize(view, cam);
        expect(h, `${weapon} at ${d} m`).toBeLessThanOrEqual(PICKUP_MODEL_MAX + 1e-6);
        // (Kept at the depth of its middle at rest: its bob moves it a little.)
        if (d >= 4 && d <= 30) expect(h, `${weapon} at ${d} m`).toBeGreaterThanOrEqual(PICKUP_MIN * 0.97);
      }
      // A plain opaque model over a ring: no sphere of light round it to wash its far half out.
      const g = view.group.children[0]!;
      expect(g.children.some((o) => o instanceof THREE.Sprite)).toBe(false);
      expect(((g.children[0] as THREE.Mesh).material as THREE.Material).transparent).toBe(false);
      expect(g.getObjectByName('ring')).toBeDefined();
    }
  });

  it('a pistol is drawn smaller than a rifle at every distance, near the lens too, and the long guns no longer than PICKUP_LENGTHS', () => {
    const length = (weapon: 'pistol' | 'smg' | 'rifle' | 'sniper' | 'rocket' | 'shotgun', d: number) => {
      const view = new MarkerView();
      const cam = lensAt(0.6, 2.0, -d, 0, -0.25, 1, 60);
      view.syncPickups([new Pickup(1, 'weapon', { x: 0, y: 0, z: 0 }, 1, weapon, 0, '')], 0, 0, -d, cam);
      const model = view.group.children[0]!.children[0] as THREE.Mesh;
      model.geometry.computeBoundingBox();
      const size = model.geometry.boundingBox!.getSize(new THREE.Vector3());
      return Math.max(size.x, size.y, size.z) * model.scale.x;
    };
    expect(length('pistol', 8)).toBeCloseTo(PICKUP_LENGTHS.pistol, 6);
    for (const w of ['shotgun', 'rifle', 'sniper', 'rocket'] as const) expect(length(w, 8), w).toBeCloseTo(PICKUP_LENGTHS[w], 6);
    // From the lens out to 8 m (shrunk near it, every kind by the one factor), the kinds keep their lengths' ratios.
    for (let d = 1; d <= 8; d += 0.25) {
      const rifle = length('rifle', d);
      expect(length('pistol', d) / rifle, `${d} m`).toBeCloseTo(PICKUP_LENGTHS.pistol / PICKUP_LENGTHS.rifle, 6);
      expect(length('smg', d) / rifle, `${d} m`).toBeCloseTo(PICKUP_LENGTHS.smg / PICKUP_LENGTHS.rifle, 6);
      expect(length('sniper', d) / rifle, `${d} m`).toBeCloseTo(PICKUP_LENGTHS.sniper / PICKUP_LENGTHS.rifle, 6);
    }
  });

  it('one he stands at (he cannot take it) settles to the ground at his feet and stops turning, and rises again as he leaves', () => {
    const view = new MarkerView();
    const p = new Pickup(1, 'weapon', { x: 0, y: 0, z: 0 }, 1, 'sniper', 0, '');
    const cam = lensAt(-0.42, 2.0, -FOOT_BOOM, 0, -0.1, 1, 60);
    let t = 0;
    const frame = (px: number) => {
      t += DT;
      view.syncPickups([p], t, 0, 0, cam, { x: px, z: 0 });
      const model = view.group.children[0]!.children[0]!;
      return { y: model.position.y, turn: model.rotation.y };
    };
    for (let i = 0; i < 10; i++) frame(0);
    const a = frame(0);
    const b = frame(0);
    // Low (half its height over the ground: under his knees), and still.
    expect(a.y).toBeLessThan(0.15);
    expect(b.turn).toBe(a.turn);
    // Stepping away it eases up into the air, turning again, with no jump.
    let prev = b.y;
    for (let x = 0; x <= 2; x += 0.05) {
      const f = frame(x);
      expect(Math.abs(f.y - prev), `${x} m`).toBeLessThan(0.08);
      prev = f.y;
    }
    expect(prev).toBeGreaterThan(0.6);
  });
});

describe('the meshes a marker and a pickup draw have sound normals', () => {
  it('every vertex normal of the beam, the diamond, the pickup ring and the weapon models is finite, of unit length, and faces its triangle\'s way', () => {
    const view = new MarkerView();
    const cam = lensAt(0, 2, -8, 0, -0.1, 1);
    view.syncMarkers([save], 0, cam);
    const weapons = ['pistol', 'smg', 'shotgun', 'rifle', 'sniper', 'rocket', 'bat', 'knife', 'grenade', 'molotov'] as const;
    view.syncPickups(weapons.map((w, i) => new Pickup(i + 1, 'weapon', { x: i, y: 0, z: 0 }, 1, w, 0, '')), 0, 0, -8, cam);
    let checked = 0;
    const [a, b, c, n, face] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
    view.group.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      const pos = o.geometry.getAttribute('position');
      const nor = o.geometry.getAttribute('normal');
      const index = o.geometry.getIndex();
      const count = index ? index.count : pos.count;
      let against = 0;
      for (let t = 0; t < count; t += 3) {
        const ids = [0, 1, 2].map((k) => (index ? index.getX(t + k) : t + k));
        a.fromBufferAttribute(pos, ids[0]!);
        b.fromBufferAttribute(pos, ids[1]!);
        c.fromBufferAttribute(pos, ids[2]!);
        face.subVectors(b, a).cross(c.sub(a));
        if (face.lengthSq() < 1e-12) continue;
        face.normalize();
        for (const i of ids) {
          n.fromBufferAttribute(nor, i);
          const len = n.length();
          expect(Number.isFinite(len) && Math.abs(len - 1) < 1e-3, `${o.name} vertex ${i}: ${len}`).toBe(true);
          // A smooth normal may lean from its triangle's, never turn away from it.
          if (n.dot(face) <= 0) against++;
        }
      }
      expect(against, `${o.name}: normals turned away from their triangle`).toBe(0);
      checked++;
    });
    expect(checked).toBe(2 + weapons.length * 2);
  });
});
