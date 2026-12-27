// Pilot Rock carries a pair of white flashes, separated by 0.75 s on every
// five-second turn. Both beams and the lens flare share the same rotating mesh.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { smoothstep } from '../../core/math';
import type { ViewState } from '../../sim/viewState';
import { PILOT_COTTAGE, PILOT_LIGHT } from '../../world/country/pilotStation';
import { frame } from '../city/parks';
import { GeoBuilder } from '../geo';
import { stallMaterial } from './cedarStalls';
import type { Camera, CountryView } from './index';
import { PAINT, pilotSheet } from './pilotLightArt';
import { pilotCottage } from './pilotLightCottage';
import { TAU } from './pilotLightParts';
import { pilotTower } from './pilotLightTower';

const { x, y, z, focal, seconds } = PILOT_LIGHT;
const gap = TAU * 0.75 / seconds;
const reach = 214;

function beacon() {
  // Cone normals give the distance across a ray of light, so the edge is
  // feathered from every angle. A third piece faces the viewer at the lens.
  const beam = new THREE.CylinderGeometry(8.6, 0.405, reach, 28, 1, true);
  beam.translate(0, reach / 2 + 0.69, 0).rotateX(Math.PI / 2);
  const second = beam.clone().rotateY(gap);
  const flare = new THREE.PlaneGeometry(1, 1);
  const uv = flare.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) + 2);
  const geo = mergeGeometries([beam, second, flare], false)!;
  beam.dispose();
  second.dispose();
  flare.dispose();
  const uniforms = { intensity: { value: 0 }, flash: { value: 0 }, haze: { value: 0 } };
  const material = new THREE.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      varying vec3 eye, n;
      varying vec2 st;
      uniform float flash;
      void main() {
        vec4 p = modelViewMatrix * vec4(position, 1.);
        if (uv.x > 1.5) {
          p = modelViewMatrix[3];
          float size = (12. + 0.026 * length(p.xyz)) * (1. + 0.74 * flash);
          p.xy += position.xy * size;
          p.z += 1.83;
        }
        eye = -p.xyz;
        // Interpolate the radial vector, then normalize in the fragment.
        // Unit normals would carry the little end's facets all the way out.
        n = normalMatrix * normal * mix(0.405, 8.6, uv.y);
        st = uv;
        gl_Position = projectionMatrix * p;
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 eye, n;
      varying vec2 st;
      uniform float intensity, flash, haze;
      void main() {
        float a;
        if (st.x > 1.5) {
          vec2 q = abs((st - vec2(2.5, 0.5)) * 2.);
          float r = length(q);
          float star = exp(-q.x * 98. - q.y * 5.) + exp(-q.y * 145. - q.x * 3.);
          float halo = exp(-r * 5.8) * (0.57 + 1.11 * flash);
          a = (halo + 2.2 * star * flash + 4.2 * exp(-r*r * 128.)) * (1. - smoothstep(0.7, 1., r));
        } else {
          float t = st.y;
          float w = max(0., dot(normalize(n), normalize(eye)));
          a = w*w * (0.4 + 1.21 * w*w*w*w) * (0.413 + 0.611 * haze);
          a *= (1. - smoothstep(0.06, 1. - 0.29 * haze, t)) / (1. + 8.7 * t);
        }
        gl_FragColor = vec4(vec3(1., 0.901, 0.698), a * intensity);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(geo, material);
  mesh.name = 'pilot-rock-flashes';
  mesh.position.set(x, y + focal, z);
  mesh.visible = false;
  return mesh;
}

// Shallow silver reflections on the lantern glazing and soft lamplight on
// the gravel. Depth testing keeps the pools under the porch and the apron.
function glazing(map: THREE.Texture) {
  const g = new GeoBuilder(true, true);
  const w = 1.68 * Math.sin(TAU / 24), d = 1.68 * Math.cos(TAU / 24);
  for (let i = 0; i < 12; i++) {
    const at = frame(0, 0, 0, (i + 0.5) * TAU / 12);
    const point = (a: number, h: number) => at(w * a, 22.42 + 2.5 * h, d);
    g.seed = 0.13;
    g.quad(...point(-1, 0), ...point(1, 0), ...point(1, 1), ...point(-1, 1), PAINT.white, [0.207, 0.482, 0.592]);
    g.seed = 0.21;
    g.quad(...point(-1, 0.428), ...point(-1, 0.348), ...point(1, 0.76), ...point(1, 0.84), PAINT.white, [0.72, 0.863, 0.92]);
  }
  const first = g.vertexCount;
  const pool = (a: number, b: number, r: number, opacity: number) => {
    g.seed = opacity;
    g.quad(a - r, 0.041, b + r, a + r, 0.041, b + r, a + r, 0.041, b - r, a - r, 0.041, b - r, PAINT.spill);
  };
  const house = PILOT_COTTAGE;
  for (const s of [-1, 1]) {
    pool(house.x - x + house.rail + 0.889, house.z - z + s * house.gate, 3.28, 0.144);
    pool(house.x - x + s * 2.48, house.z - z + house.half + 0.47, 2.531, 0.066);
  }
  pool(-5.33, -0.937, 2.941, 0.154);
  const geo = g.build(), c = geo.getAttribute('color'), alpha = geo.getAttribute('aSeed');
  const color = new THREE.BufferAttribute(new Float32Array(c.count * 4), 4).setUsage(THREE.DynamicDrawUsage);
  for (let i = 0; i < c.count; i++) color.setXYZW(i, c.getX(i), c.getY(i), c.getZ(i), alpha.getX(i));
  geo.setAttribute('color', color);
  geo.deleteAttribute('aSeed');
  const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map, vertexColors: true, transparent: true, depthWrite: false }));
  mesh.name = 'pilot-lantern-glass';
  mesh.position.set(x, y, z);
  let previous = -1;
  function update(night: number): void {
    if (previous === night) return;
    previous = night;
    for (let i = first; i < color.count; i++) color.setW(i, alpha.getX(i) * night);
    color.needsUpdate = true;
  }
  return { mesh, update };
}

export function buildPilotLight(view: CountryView) {
  const signal = beacon();
  const tower = pilotTower(), cottage = pilotCottage();
  const { x: cx, z: cz, depth, porch, rail } = PILOT_COTTAGE;
  view.city.overhangs.add(cx + depth, cz - porch - 0.36, cx + rail + 0.425, cz + porch + 0.36, y + 2.97);
  function batch(part: 'shell' | 'trim') {
    const a = tower.finish(tower[part]).rotateY(-Math.PI / 2);
    const b = cottage.finish(cottage[part]).rotateY(Math.PI / 2).translate(cx - x, 0, cz - z);
    const geometry = mergeGeometries([a, b], false)!;
    a.dispose();
    b.dispose();
    return geometry;
  }
  const sheet = pilotSheet(), glass = glazing(sheet);
  const material = stallMaterial(view, 'pilot-rock', sheet);
  const shell = batch('shell').translate(x, y, z);
  view.add(shell, material, { name: 'pilot-light-station', split: false, shadow: true });
  const trim = new THREE.Mesh(batch('trim'), material);
  trim.position.set(x, y, z);
  trim.name = 'pilot-light-fittings';
  trim.castShadow = trim.receiveShadow = true;
  view.moving.add(trim, glass.mesh, signal);
  return (night: number, time: number, sim: ViewState | null, cam: Camera) => {
    const dx = cam.x - x, dz = cam.z - z, d2 = dx * dx + dz * dz;
    trim.visible = d2 < 214 * 214;
    glass.mesh.visible = trim.visible;
    if (trim.visible) glass.update(night);
    const rain = sim?.weather.state.rain ?? 0;
    signal.visible = d2 < 1120 * 1120 && (rain > 0.02 || night > 0.01);
    if (!signal.visible) return;
    const angle = TAU * time / seconds;
    signal.rotation.y = angle;
    const d = Math.max(1, Math.sqrt(d2));
    const facing = (a: number) => (dx * Math.sin(a) + dz * Math.cos(a)) / d;
    const flash = smoothstep(0.96, 1, Math.max(facing(angle), facing(angle + gap)));
    const u = signal.material.uniforms;
    u.haze.value = rain;
    u.flash.value = flash * flash * smoothstep(0.56, 0.91, d / Math.hypot(d, cam.y - y - focal));
    u.intensity.value = Math.max(0.52 * rain, smoothstep(0, 0.32, night)) * (1 - smoothstep(320, 1120 - 560 * rain, d));
  };
}
