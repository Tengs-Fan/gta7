import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { CityView } from '../../src/render/city';
import { CountryView } from '../../src/render/country';
import { setTideglassKey, TideglassTrees } from '../../src/render/country/tideglassLight';
import { bakedSheet } from '../../src/render/textures/misc';
import { buildCoverMap, COVER_NONE, coverAt } from '../../src/render/rainCover';
import { IDENTITY, inPlanRect, toWorld } from '../../src/world/frame';
import { CURB_H } from '../../src/world/constants';
import { STRAND } from '../../src/world/country/sunset';
import { onDowntown, cityRoadDistance } from '../../src/world/country/downtown';
import { LineIndex } from '../../src/world/outline';
import { harbourBuildings } from '../../src/world/country/harbour';
import { LANE, NOODLES } from '../../src/world/country/lanternLane';
import { GALLERY } from '../../src/world/country/tideglass';
import { GLASS_GAP, TIDEGLASS, WORKSHOPS } from '../../src/world/country/inlet';
import { smoothstep } from '../../src/core/math';
import { world } from './helpers';

await vi.hoisted(async () => {
  const m = await import('../support/canvasStub');
  m.installCanvasStubs();
});

const w = world();
const city = new CityView(w);
const view = new CountryView(w, city, city.wind);
const beds = view.group.children.filter((m): m is THREE.Mesh => m instanceof THREE.Mesh && ['cedar-bark', 'cedar-plants', 'cedar-stones'].includes(m.name));

describe('Cedar Harbour planting', () => {
  it('keeps the approaches to the pier, Raven Head and the inlet open, including the edges of each fern', () => {
    expect(new Set(beds.map((m) => m.name))).toEqual(new Set(['cedar-bark', 'cedar-plants', 'cedar-stones']));
    const route = new LineIndex([STRAND], 4);
    const stray = [];
    for (const mesh of beds) {
      const pos = mesh.geometry.getAttribute('position');
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i), z = pos.getZ(i);
        const pier = 116 + 5 * smoothstep(0, 16, -3620 - x);
        if (x < -3636 || z < -24) {
          if (!onDowntown(x, z) || cityRoadDistance(x, z) < 8 || route.dist(x, z) < 3.2) {
            stray.push({ name: mesh.name, x, z });
          }
          continue;
        }
        if (x > -3271 || z > 252 ||
            ((z <= 3 || z >= 225) && Math.abs(x + 3508) < 5) || (z >= 225 && Math.abs(x + 3308) < 11) ||
            (z > 3 && z < 225 && (x > -3620 || Math.abs(z - pier) < 2.5))) {
          stray.push({ name: mesh.name, x, z });
        }
      }
    }
    expect(stray.slice(0, 5)).toEqual([]);
  });

  it('leaves a continuous paved walk from Marine Parade to the fishing pier', () => {
    const lawn = view.group.getObjectByName('cedar-lawn')!;
    const ray = new THREE.Raycaster();
    ray.ray.direction.set(0, -1, 0);
    for (let x = -3807; x >= -3836; x--) {
      const z = 56 + 5 * smoothstep(0, 16, -3807 - x);
      expect(w.isFree(x, z, 1)).toBe(true);
      ray.ray.origin.set(x, 2, z);
      expect(ray.intersectObject(lawn)).toHaveLength(0);
    }
  });
});

describe('the furniture of its pavements', () => {
  it('is drawn for the software renderer too: one walks into every piece', () => {
    const soft = new CountryView(w, city, city.wind, true);
    soft.setTier('software');
    const bench = w.streetFurniture.find((p) => p.kind === 'bench')!;
    soft.update(bench.x + 4, 2, bench.z, 0, 0, 12, { x: 0, z: 0 }, null);
    const near = (kind: string) => w.streetFurniture.filter((p) => p.kind === kind && Math.max(Math.abs(p.x - bench.x - 4), Math.abs(p.z - bench.z)) < 25).length;
    for (const kind of ['bench', 'planter', 'bin', 'papers', 'table', 'bed', 'parasol']) {
      const mesh = soft.group.getObjectByName(`west-${kind}`) as THREE.InstancedMesh | undefined;
      expect(mesh?.count ?? 0, kind).toBeGreaterThanOrEqual(near(kind));
    }
    expect((soft.group.getObjectByName('west-bench') as THREE.InstancedMesh).count).toBeGreaterThan(0);
  });
});

describe('Cedar Harbour towers', () => {
  const batches = (name: string) => view.group.children.filter((m): m is THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial> => m instanceof THREE.Mesh && m.name === name);
  const glass = batches('harbour-glass');
  const trim = batches('harbour-trim');

  it('fits every high balcony and crown within the solid tower, meeting the roof used for collision', () => {
    const towers = harbourBuildings.filter(b => b.kind === 'glass');
    const peaks = towers.map(() => 0);
    const stray = [];
    const aboveBrick = Math.max(...harbourBuildings.filter(b => b.kind !== 'glass').map(b => b.h));
    for (const mesh of [...glass, ...trim]) {
      const p = mesh.geometry.getAttribute('position');
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
        if (y <= aboveBrick) continue;
        const index = towers.findIndex(b => inPlanRect(b.frame ?? IDENTITY, b, x, z, 0.0002) && y <= b.h);
        if (index === -1) stray.push({ x, y, z });
        else peaks[index] = Math.max(peaks[index]!, y);
      }
    }
    expect(stray.slice(0, 5)).toEqual([]);
    expect(peaks).toEqual(towers.map(b => b.h));
  });

  it('steps back from both the bridge and Pacific Way, and carries the round bays past the hotel', () => {
    const ray = new THREE.Raycaster();
    ray.far = 95;
    const hit = (x: number, y: number, z: number, dx: number, dz: number) => {
      ray.ray.origin.set(x, y, z);
      ray.ray.direction.set(dx, 0, dz);
      return ray.intersectObjects(glass, false)[0]!;
    };
    // Look at Salal Court from each side of its stepped corner, crossing each exposed storey group.
    const levels = [18, 42, 62, 74];
    const f = harbourBuildings.find(b => b.name === 'SALAL COURT')!.frame!;
    const e = toWorld(f, -3642, 78), n = toWorld(f, -3662, 54);
    const east = levels.map(y => hit(e.x, y, e.z, -f.cos, f.sin).distance);
    const north = levels.map(y => hit(n.x, y, n.z, f.sin, f.cos).distance);
    for (const steps of [east, north]) {
      for (let i = 1; i < steps.length; i++) expect(steps[i]! - steps[i - 1]!).toBeGreaterThan(2);
    }
    const flat = hit(-3559, 20.7, 143, 1, 0);
    const bow = hit(-3559, 20.7, 130.8, 1, 0);
    expect(bow.distance).toBeGreaterThan(flat.distance + 1);
    expect(bow.face!.normal.x).toBeLessThan(-0.45);
    expect(bow.face!.normal.z).toBeLessThan(-0.45);
  });

  it('carries the real opposite building through spatial batching and keeps rails distinct from rooms', () => {
    const across = new Set<number>();
    let open = 0, rails = 0, faces = 0;
    for (const mesh of glass) {
      const box = mesh.geometry.getAttribute('aOpposite');
      const uv = mesh.geometry.getAttribute('uv');
      const normal = mesh.geometry.getAttribute('normal');
      const p = mesh.geometry.getAttribute('position');
      expect(box.count).toBe(p.count);
      for (let i = 0; i < box.count; i++) {
        const h = box.getW(i);
        if (h < 0) {
          if (uv.getY(i) > 0.016) throw new Error('A room was tagged as balcony glass');
          rails++;
          continue;
        }
        if (h === 0) { open++; continue; }
        faces++;
        const x = box.getX(i), z = box.getY(i);
        const index = harbourBuildings.findIndex(b => x === (b.minX + b.maxX) / 2 && z === (b.minZ + b.maxZ) / 2 && h === b.h);
        const ahead = (x - p.getX(i)) * normal.getX(i) + (z - p.getZ(i)) * normal.getZ(i);
        if (index < 0 || ahead <= box.getZ(i) || box.getZ(i) <= 0) throw new Error('Invalid reflection target');
        across.add(index);
      }
    }
    expect(rails).toBeGreaterThan(faces);
    expect(open).toBeGreaterThan(0);
    expect(across.size).toBeGreaterThan(10);
  });

  it('reuses the sky probe and the existing window maps, slots and batches in all weather', () => {
    expect(glass).toHaveLength(6);
    expect(trim).toHaveLength(11);
    // One atlas, including the angled shops on the point and the Expo fronts.
    expect(trim[0]!.material.map!.image).toMatchObject({ width: 1024, height: 6144 });
    const towers = [...glass, ...trim];
    expect(towers.every(m => m.castShadow && m.receiveShadow)).toBe(true);
    // The 29 towers and the low shops share the original two materials across the expanded district.
    expect(towers.reduce((n, m) => n + m.geometry.index!.count / 3, 0)).toBeLessThanOrEqual(255_000);
    const mat = glass[0]!.material;
    const shader = { ...THREE.ShaderLib.standard, uniforms: {}, defines: {} };
    mat.onBeforeCompile(shader as unknown as THREE.WebGLProgramParametersWithUniforms, null as unknown as THREE.WebGLRenderer);
    expect(shader.uniforms).toEqual({ uHarbourOcc: city.nightU.occupancy, uHarbourDepth: city.buildingU.parallax, uHarbourRain: city.nightU.rain });
    expect(shader.fragmentShader).toContain('iblRadiance');
    const samplers = (source: string) => source.match(/uniform sampler\w+ \w+/g);
    expect(samplers(shader.fragmentShader)).toEqual(samplers(THREE.ShaderLib.standard.fragmentShader));
    expect(shader.vertexShader).toContain('attribute vec4 aOpposite');
    expect(mat.map!.image).toMatchObject({ width: 1024, height: 2048 });
  });
});

describe('the print walk', () => {
  it('hangs four distinct prints on the two sides of the lane without sampling a neighbouring print', () => {
    const mesh = view.group.getObjectByName('kiln-print-walk') as THREE.Mesh;
    const { geometry } = mesh;
    const uv = geometry.getAttribute('uv'), pos = geometry.getAttribute('position');
    expect(geometry.index!.count).toBe(4 * 6);
    for (const [i, wall] of WORKSHOPS.slice(1, 5).entries()) {
      const d = wall.maxX < GLASS_GAP.x ? 1 : -1;
      const x = d === 1 ? wall.maxX : wall.minX;
      for (let j = i * 4; j < i * 4 + 4; j++) {
        expect((pos.getX(j) - x) * d).toBeCloseTo(0.223, 3);
        expect(pos.getZ(j)).toBeGreaterThan(wall.minZ);
        expect(pos.getZ(j)).toBeLessThan(wall.maxZ);
        expect(pos.getY(j)).toBeLessThan(wall.height);
        expect(uv.getY(j)).toBeGreaterThan(1 - (i + 1) / 4);
        expect(uv.getY(j)).toBeLessThan(1 - i / 4);
      }
    }
  });
});

describe('Tideglass courtyard lighting', () => {
  const { x, z } = TIDEGLASS;

  it('lights the lobby in amber and the tide clock in blue, fading into the lawn without borrowing the key elsewhere', () => {
    const at = new THREE.Vector3(), light = new THREE.Color();
    const aim = (dx: number, dz: number, dark = 1, exposure = 1, y = CURB_H) =>
      setTideglassKey({ x: x + dx, y, z: z + dz }, at, light, exposure, dark);
    expect(aim(-28, 0)).toBe(true);
    expect(light.r).toBeGreaterThan(light.b);
    expect(at.x).toBeGreaterThan(x - 28);
    expect(aim(0, 28)).toBe(true);
    const blue = light.b;
    expect(blue).toBeGreaterThan(light.r);
    expect(at.z).toBeLessThan(z + 28);
    aim(0, 28, 0.5, 2);
    expect(light.b).toBeCloseTo(blue * 0.25);
    expect(aim(0, 64)).toBe(true);
    expect(light.b).toBeGreaterThan(0);
    expect(light.b).toBeLessThan(blue * 0.02);
    const sky = [at.clone(), light.clone()];
    expect(aim(-26, 0, 0)).toBe(false);
    expect(aim(-26, 0, 1, 1, 8)).toBe(false);
    expect(aim(68, 0)).toBe(false);
    expect(aim(49, 49)).toBe(false);
    expect([at, light]).toEqual(sky);
  });

  it('retains the daytime tint of every tree, even for a distant pine in the same batch', () => {
    const mesh = new THREE.InstancedMesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial(), 3);
    const lights = new TideglassTrees();
    for (const [index, d] of [52, 64, 73].entries()) {
      mesh.setColorAt(index, new THREE.Color(0.6, 0.7, 0.8));
      lights.add({ x: x + d, z }, [{ mesh, index }]);
    }
    const c = mesh.instanceColor!;
    const day = c.array.slice();
    lights.update(1);
    expect(c.getZ(0)).toBeGreaterThan(c.getZ(1));
    expect(c.getZ(1)).toBeGreaterThan(c.getZ(2));
    expect(c.getZ(2)).toEqual(day[8]);
    const before = c.version;
    lights.update(1);
    expect(c.version).toBe(before);
    lights.update(0.4);
    lights.update(0);
    expect(c.array).toEqual(day);
  });

  it('keeps open-country terrain on the park and adds no samplers to any of the three lit surfaces', () => {
    const mat = (name: string) => (view.group.getObjectByName(name) as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>).material;
    const samplers = (m: THREE.Material) => {
      const shader = { ...THREE.ShaderLib.physical, uniforms: {}, defines: {} };
      m.onBeforeCompile(shader as unknown as THREE.WebGLProgramParametersWithUniforms, null as unknown as THREE.WebGLRenderer);
      return shader.fragmentShader.match(/uniform sampler\w+ \w+/g) ?? [];
    };
    const grass = mat('inlet-park');
    expect(view.land).toContain(grass);
    expect(grass).not.toBe(view.land[0]);
    expect(grass.defines).toHaveProperty('GTA7_OPEN_COUNTRY');
    expect(samplers(grass)).toEqual(samplers(view.land[0]!));
    expect(samplers(mat('inlet-trim'))).toEqual(samplers(mat('inlet-base')));
    expect(samplers(mat('inlet-pavements'))).toEqual(samplers(mat('cedar-pavements')));
  });
});

describe('Inside Passage', () => {
  const { x, z } = TIDEGLASS;
  const hall = view.group.getObjectByName('tideglass-hall')!;
  const move = (cx: number, cz: number, time = 0) => view.update(cx, 2, cz, 0, time, 14, { x: 0, z: 0 }, null);

  it('keeps the lowest globe panes and joints above the ceiling and clears a view through the entrance', () => {
    const portal = new THREE.Raycaster(new THREE.Vector3(x - 30, 1.65, z), new THREE.Vector3(1, 0, 0), 0, 13);
    for (const name of ['tideglass-shell', 'tideglass-globe', 'tideglass-gallery']) {
      const mesh = view.group.getObjectByName(name) as THREE.Mesh;
      expect(portal.intersectObject(mesh), name).toHaveLength(0);
      const pos = mesh.geometry.getAttribute('position');
      let bottom = Infinity;
      for (let i = 0; i < pos.count; i++) {
        if (Math.hypot(pos.getX(i) - x, pos.getZ(i) - z) < GALLERY.screen) bottom = Math.min(bottom, pos.getY(i));
      }
      expect(bottom, name).toBeGreaterThan(CURB_H + GALLERY.ceiling);
    }
  });

  it('stops drawing the projection when hidden and animates the two animals independently on approach', () => {
    move(180, -164);
    expect(hall.visible).toBe(false);
    move(x + 60, z);
    expect(hall.visible).toBe(false);
    move(x - 30, z);
    expect(hall.visible).toBe(true);
    const mother = hall.getObjectByName('Mother')!, calf = hall.getObjectByName('Calf')!;
    const start = mother.position.clone();
    const offset = start.clone().sub(calf.position);
    move(x - 21, z, 4);
    expect(mother.position.distanceTo(start)).toBeGreaterThan(1);
    expect(mother.position.clone().sub(calf.position).distanceTo(offset)).toBeGreaterThan(0.02);
    move(180, -164, 5);
    expect(hall.visible).toBe(false);
  });
});

describe('the western approach to Coyote Pass', () => {
  it('keeps each RGBA row intact when preparing a window sheet in upload order', () => {
    const bytes = Uint8ClampedArray.from({ length: 24 }, (_, i) => i * 10);
    const sheet = bakedSheet({
      width: 2, height: 3,
      getContext: () => ({ getImageData: () => ({ data: bytes }) }),
    } as unknown as HTMLCanvasElement);
    expect(Array.from(sheet.image.data!)).toEqual([
      160, 170, 180, 190, 200, 210, 220, 230,
      80, 90, 100, 110, 120, 130, 140, 150,
      0, 10, 20, 30, 40, 50, 60, 70,
    ]);
    expect(sheet.flipY).toBe(false);
    expect(sheet.colorSpace).toBe(THREE.SRGBColorSpace);
    expect(sheet.generateMipmaps).toBe(true);
    expect(sheet.minFilter).toBe(THREE.LinearMipmapLinearFilter);
    expect(sheet.magFilter).toBe(THREE.LinearFilter);
    sheet.dispose();
  });

  it('spreads the harbour sheets over separate frames, keeping city players out of the upload queue', () => {
    expect(view.nextHarbourMap(222, 1)).toBeUndefined();
    expect(view.nextHarbourMap(-840, 2)).toBeUndefined();
    const maps = new Set<THREE.Texture>();
    for (let i = 0; i < 60; i++) {
      const t = 3 + i * 0.2;
      const sheet = view.nextHarbourMap(-1150, t);
      if (!sheet) break;
      expect(maps.has(sheet)).toBe(false);
      maps.add(sheet);
      expect(view.nextHarbourMap(-1150, t + 1 / 30)).toBeUndefined();
    }
    for (const name of ['harbour-glass', 'harbour-brick', 'harbour-shops', 'harbour-trim', 'kiln-windows', 'kiln-displays', 'kiln-print-walk', 'mural-silos', 'tideglass-prints']) {
      const material = (view.group.getObjectByName(name) as THREE.Mesh).material as THREE.MeshStandardMaterial;
      expect(maps.has(material.map!), name).toBe(true);
      if (name === 'harbour-shops' || name === 'kiln-displays') expect(material.map).toBeInstanceOf(THREE.DataTexture);
    }
    expect(view.nextHarbourMap(-1525, 20)).toBeUndefined();
    view.resetHarbourMaps();
    expect(view.nextHarbourMap(-1150, 21)).toBe(maps.values().next().value);
    view.setTier('high');
    expect(view.nextHarbourMap(-1150, 22)).toBe(maps.values().next().value);
  });
});

describe('Lantern Lane', () => {
  const lane = view.group.getObjectByName('lantern-lane')!;
  const shop = lane.getObjectByName('lantern-kitchen') as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  const shutter = lane.getObjectByName('lantern-shutter') as THREE.Mesh;
  const wet = view.group.getObjectByName('lantern-paving') as THREE.Mesh;
  const light = lane.getObjectByName('lantern-light') as THREE.Mesh;

  it('keeps the diners and the nets dry while the open paving beside them catches rain', () => {
    const cover = buildCoverMap(w);
    for (const at of [NOODLES.customer, NOODLES.cook, NOODLES.photo]) {
      expect(coverAt(cover, at.x, at.z)).toBeCloseTo(NOODLES.clearance + 0.55);
    }
    expect(coverAt(cover, LANE.loft.minX + 0.3, 44)).toBeCloseTo(CURB_H + 3.37);
    expect(coverAt(cover, NOODLES.canopy.minX - 0.25, 92)).toBe(COVER_NONE);
    expect(coverAt(cover, NOODLES.canopy.minX + 0.25, 92)).toBeCloseTo(NOODLES.clearance + 0.55);
  });

  it('rolls up the blind at seven even in rain and lets the broth steam through midnight', () => {
    const set = (hour: number, time: number) => {
      city.update(1, hour, time, 1);
      city.detail(-3554, 92);
      const position = light.geometry.getAttribute('position');
      return position.getY(position.count - 1);
    };
    set(18.8, 1);
    expect(shop.visible).toBe(false);
    expect(shutter.visible).toBe(true);
    const lower = shutter.geometry.getAttribute('position');
    const down = lower.getY(0);
    set(18.9625, 1.5);
    expect(lower.getY(0)).toBeCloseTo((down + lower.getY(2)) / 2);
    expect(lower.getY(4)).toBeCloseTo(lower.getY(0));
    const opening = set(19, 2);
    expect(shop.visible).toBe(true);
    expect(shutter.visible).toBe(false);
    expect(set(0.05, 3)).not.toBe(opening);
    const closed = set(3.1, 4);
    expect(lower.getY(0)).toBeCloseTo(down, 6);
    expect(shop.visible).toBe(false);
    expect(shutter.visible).toBe(true);
    expect(set(5, 5)).toBe(closed);
    city.detail(-1500, 84);
    expect(lane.visible).toBe(false);
  });

  it('shares the market shader, leaves room for the cook and keeps moisture on the bricks', () => {
    const { cook, photo } = NOODLES;
    const stalls = view.group.getObjectByName('cedar-stalls') as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
    expect(shop.material.customProgramCacheKey()).toBe(stalls.material.customProgramCacheKey());
    expect(shop.material.map).toBe((shutter.material as THREE.MeshStandardMaterial).map);
    expect(city.wet.materials).toContain(wet.material);
    const blocked: number[] = [];
    for (const obj of [shop, lane.getObjectByName('lantern-arcade') as THREE.Mesh]) {
      const g = obj.geometry, p = g.getAttribute('position');
      expect(g.getAttribute('uv').count).toBe(p.count);
      expect(g.getAttribute('aGlow').count).toBe(p.count);
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
        if (Math.abs(x - cook.x) < 0.35 && y < CURB_H + 1.8 && Math.abs(z - cook.z) < 2) blocked.push(i);
        if (Math.abs(x - photo.x) < 0.2 && Math.abs(z - photo.z) < photo.width / 2 && y > photo.y + 0.001 && y < photo.y + 0.42) blocked.push(i);
      }
    }
    expect(blocked).toEqual([]);
  });
});
