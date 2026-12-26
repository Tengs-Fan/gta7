// Opal Crossing. Eight lengths of red cedar, and two more without through
// bolts for the posts and long rails. Grain runs along u on every timber.
import * as THREE from 'three';
import { Rng } from '../../core/rng';
import { canvas, noise, toTexture } from '../textures/misc';
import type { CountryView } from './index';

export function cedarBand(i: number): [number, number] {
  const start = i < 8 ? i * 48 : 384 + (i - 8) * 64;
  return [1 - (start + (i < 8 ? 47 : 62)) / 512, 1 - (start + 2) / 512];
}

function cedarSheet(): THREE.Texture {
  const [sheet, c] = canvas(1024, 512);
  const rng = new Rng(721);
  for (let board = 0; board < 10; board++) {
    const deck = board < 8,
      h = deck ? 48 : 64;
    c.save();
    c.translate(0, deck ? board * h : 384 + (board - 8) * h);
    c.beginPath();
    c.rect(0, 0, 1024, h);
    c.clip();
    const knot = rng.int(198, 828),
      heart = rng.range(0.2, 0.8) * h;
    const size = [0, 1, 0.38, 0, 0.74, 0, 0.91, 0, 0.36, 0][board]!;
    c.fillStyle = deck ? rng.pick(['#966e53', '#94654c', '#956d51', '#917665', '#8c6b55']) : board === 8 ? '#985d39' : '#a86d4b';
    c.fillRect(0, 0, 1024, h);
    // Lines bend apart around the knot and close again on the far side.
    for (let i = 0; i < 50; i++) {
      const y = rng.range(0, h),
        spread = (heart < y ? 1 : -1) * (4 + 9 * size) * Math.exp(-Math.abs(y - heart) * 0.09);
      c.lineWidth = rng.range(0.45, 2.1);
      c.strokeStyle = rng.chance(0.41) ? 'rgba(250,212,148,0.14)' : 'rgba(52,23,10,0.22)';
      c.beginPath();
      for (let x = 0; x < 1046; x += 18) {
        const sway = 2.5 * Math.sin(0.005 * x + board + 0.032 * y);
        c.lineTo(x, y + sway + spread / (1 + ((x - knot) / 45) ** 2) + rng.range(-0.63, 0.63));
      }
      c.stroke();
    }
    for (let j = 0; j < 136; j++) {
      c.fillStyle = rng.chance(0.45) ? 'rgba(252,233,200,0.13)' : 'rgba(50,20,6,0.16)';
      c.fillRect(rng.int(-128, 1024), rng.int(0, h), rng.int(5, 138), rng.range(0.6, 1.5));
    }
    if (size)
      for (const r of [1.45, 1, 0.64, 0.42]) {
        c.beginPath();
        c.ellipse(knot, heart, 15 * r * size, 5 * r * size, -0.19, 0, 2 * Math.PI);
        c.fillStyle = 'rgba(52,18,5,0.25)';
        c.fill();
        c.strokeStyle = 'rgba(48,17,9,0.53)';
        c.lineWidth = 1.2;
        c.stroke();
      }
    // Fine checks follow the fibres. Shorter pale cuts cross the grain
    // where boots have scuffed the varnish away on the centre boards.
    for (let j = 0; j < 7; j++) {
      const x = rng.int(40, 843),
        y = rng.int(1, h - 1);
      c.strokeStyle = '#40221183';
      c.lineWidth = rng.range(0.4, 1.54);
      c.beginPath();
      c.moveTo(x, y);
      for (let i = 1; i < 6; i++) c.lineTo(x + 22 * i, y + rng.range(-1, 1));
      c.stroke();
    }
    if (deck) {
      for (let j = 0; j < 54; j++) {
        c.strokeStyle = j % 3 ? '#ffe6bc30' : '#42291442';
        c.lineWidth = rng.range(0.3, 1.24);
        const x = rng.range(190, 810),
          y = rng.range(0, h);
        c.beginPath();
        c.moveTo(x, y);
        c.lineTo(x + rng.range(-8, 8), y + rng.range(3, 24));
        c.stroke();
      }
      // Mud near the skirting, a silvery path through the middle.
      const wear = c.createLinearGradient(0, 0, 1024, 0);
      wear.addColorStop(0, '#242012be');
      wear.addColorStop(0.18, '#36221112');
      wear.addColorStop(0.48, '#eadac441');
      wear.addColorStop(0.82, '#36221112');
      wear.addColorStop(1, '#242012be');
      c.fillStyle = wear;
      c.fillRect(0, 0, 1024, h);
      // Bolts over the stringers, complete with stained washers and end checks.
      for (const end of [0, 1]) {
        c.save();
        c.translate(end * 1024, 0);
        c.scale(1 - 2 * end, 1);
        for (let j = 0; j < 4; j++) {
          const y = rng.range(4, 44);
          c.beginPath();
          c.moveTo(0, y);
          c.lineTo(51, y + 1);
          c.lineTo(rng.range(72, 243), y - 1);
          c.lineTo(52, y + 2);
          c.lineTo(0, y + rng.range(1, 4));
          c.fillStyle = 'rgba(38,16,8,0.63)';
          c.fill();
        }
        for (const y of [13, 35]) {
          const x = rng.range(119, 127);
          for (const [r, color] of [
            [10, '#582b1455'],
            [6, '#372215'],
            [4.5, '#777067'],
            [2.4, '#32291f'],
          ] as const) {
            c.fillStyle = color;
            c.beginPath();
            c.ellipse(x, y, r, r * 0.64, 0, 0, Math.PI * 2);
            c.fill();
          }
          c.fillStyle = '#d9cfbb';
          c.fillRect(x - 3, y - 2, 4, 1);
        }
        c.restore();
      }
    }
    c.restore();
  }
  noise(c, 1024, 512, rng, 26);
  const map = toTexture(sheet);
  map.name = 'Opal cedar';
  return map;
}

// The glass, deck and dark hardware take the same dusk cue. Lantern pools
// are baked per vertex so there is no row of point lights over the gorge.
export function crossingMaterial(view: CountryView, timber: boolean): THREE.MeshStandardMaterial {
  const map = timber ? cedarSheet() : null;
  if (map) view.city.kitTextures.push(map);
  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    map,
    bumpMap: map,
    bumpScale: 0.0019,
    roughness: timber ? 0.86 : 0.52,
    metalness: timber ? 0 : 0.36,
  });
  mat.onBeforeCompile = shader => {
    const u = view.city.nightU;
    Object.assign(shader.uniforms, {
      uDusk: u.night,
      uWindClock: u.time,
      uDamp: view.city.wet.uniforms.uWet,
      uOxide: view.city.wet.uniforms.uPuddleTex,
    });
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute float aSeed, aWarm;
        uniform float uWindClock;
        varying vec2 vGlow;
        #ifndef USE_MAP
          varying vec3 vPattern;
          varying vec2 vWear;
        #endif`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vGlow = vec2(aWarm, aSeed == 1.0 ? 1.0 : 0.0);
        #ifndef USE_MAP
          vPattern = vec3(uv,aSeed);
          vWear = vec2(position.x + 0.61 * position.z, position.y + 0.49 * position.x - 0.41 * position.z);
        #endif
        if (aSeed > 1.5) {
          float wave = 4.8 * uWindClock - 8.2 * uv.x + aSeed;
          transformed.x += uv.x * (0.16 * sin(wave) + 0.056 * sin(2.1 * wave + uv.y));
          transformed.y += uv.x * (0.042 * sin(wave + 1.2) + 0.08 * sin(uWindClock * 1.52 + aSeed));
        }`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uDusk, uDamp, uWindClock;
        uniform sampler2D uOxide;
        varying vec2 vGlow;
        #ifndef USE_MAP
          varying vec3 vPattern;
          varying vec2 vWear;
        #endif`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        diffuseColor.rgb *= 1.0 - 0.28 * uDamp;
        roughnessFactor *= 1.0 - 0.47 * uDamp;
        #ifndef USE_MAP
          // The concrete aggregate, zinc and old painted steel all
          // weather differently. Borrow the wet ground's tile of noise.
          float flake = texture2D(uOxide,vWear*6.2).r - 0.5;
          float worn = texture2D(uOxide,vWear*0.19).r - 0.5;
          float stone = step(vPattern.z,-1.5);
          diffuseColor.rgb *= 1.0 + (0.24 + 0.39*stone) * flake + 0.28*worn;
          roughnessFactor += 0.13 * flake + 0.29 * stone;
          // Each cable segment ends on a full turn of its lay. Fade
          // the thin ribs once several turns fall inside one pixel.
          float turn = vPattern.x + vPattern.y;
          float ribs = 1.0 - smoothstep(0.19,0.67,fwidth(turn));
          if (vPattern.z < -0.5 && vPattern.z > -1.5) {
            float strand = cos(6.2831853 * turn);
            diffuseColor.rgb *= 1.0 + ribs * (0.33 * strand - 0.12 * cos(12.56637 * turn));
          }
          if (vPattern.z > 1.5) diffuseColor.rgb *= 0.84 + 0.16*sin(4.8*uWindClock - vPattern.x*8.2 + vPattern.z);
        #endif`,
      )
      .replace(
        '#include <metalnessmap_fragment>',
        `#include <metalnessmap_fragment>
        #ifndef USE_MAP
          if (vPattern.z < -1.5 || vPattern.z > 0.5) metalnessFactor = 0.0;
        #endif`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        totalEmissiveRadiance += smoothstep(0.01,0.74,uDusk) * vec3(1.0,0.53,0.19)
          * (vGlow.x * (diffuseColor.rgb + 0.024) + 4.6 * vGlow.y);`,
      );
  };
  mat.customProgramCacheKey = () => 'opal-crossing';
  return mat;
}

// Fine cable mesh and the lamps' soft haloes share one transparent pass.
// Filter the diagonals analytically and let them disappear at long range.
export function crossingNet(view: CountryView): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uDusk: view.city.nightU.night },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    forceSinglePass: true,
    fog: true,
    vertexShader: /* glsl */ `
      #include <fog_pars_vertex>
      attribute float aSeed;
      varying vec2 vGrid;
      varying float vSize;
      void main() {
        vGrid = uv;
        vSize = aSeed;
        vec4 mvPosition = modelViewMatrix * vec4(position,1.0);
        mvPosition.xy += aSeed * uv;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */ `
      #include <common>
      #include <fog_pars_fragment>
      uniform float uDusk;
      varying vec2 vGrid;
      varying float vSize;
      void main() {
        if (vSize > 0.0) {
          float d = dot(vGrid,vGrid);
          float haze = (0.21 * exp(-6.0*d) + 0.45 * exp(-41.0*d)) * smoothstep(0.02,0.68,uDusk);
          gl_FragColor = vec4(1.56,0.59,0.12,haze);
        } else {
          vec2 q = vGrid * vec2(6.3,8.1);
          vec2 pitch = vec2(q.x+q.y,q.x-q.y);
          vec2 pixel = max(fwidth(pitch), vec2(0.0001));
          vec2 d = abs(fract(pitch+0.5)-0.5);
          vec2 wire = clamp((0.019-d)/pixel + 0.5,0.0,1.0) - clamp((-0.019-d)/pixel + 0.5,0.0,1.0);
          wire *= 1.0 - smoothstep(vec2(0.42),vec2(1.46),pixel);
          vec3 zinc = mix(vec3(0.088,0.12,0.129),vec3(0.025,0.037,0.048),uDusk);
          gl_FragColor = vec4(zinc, max(wire.x,wire.y) * 0.91);
        }
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  });
}
