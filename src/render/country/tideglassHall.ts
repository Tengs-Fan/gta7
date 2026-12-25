// The Inside Passage projection under the globe. The curved gallery, bronze trim and
// recessed fittings share one opaque draw. The room is lit by the projection and the
// coves rather than by the outdoor sun and the headlight pool.
import * as THREE from 'three';
import { Rng } from '../../core/rng';
import { CURB_H } from '../../world/constants';
import { TIDEGLASS } from '../../world/country/inlet';
import { GALLERY } from '../../world/country/tideglass';
import { tube } from '../city/parks';
import { GeoBuilder, type RGB } from '../geo';
import { canvas, toTexture } from '../textures/misc';
import type { Camera, CountryView } from './index';
import { face, type V } from './parts';
import { galleryPlates } from './tideglassPlates';
import { buildOrcas } from './tideglassOrcas';
import { buildReef } from './tideglassReef';

const { wall, screen, ceiling, doorAngle, lintel } = GALLERY;
const TAU = Math.PI * 2;
const floor = 0.026;
const dark: RGB = [0.012, 0.024, 0.032];
const brass: RGB = [0.37, 0.182, 0.055];
const warm: RGB = [2.7, 1.56, 0.64];
const aqua: RGB = [0.09, 1.2, 1.4];
const white: RGB = [1, 1, 1];
const at = (a: number, r: number, y: number): V => [-r * Math.cos(a), y, r * Math.sin(a)];

/** Sweep a cross-section clockwise from the entrance. Climbing edges face out. */
function strip(g: GeoBuilder, r: number, h: number, t: number, k: number, color: RGB, from = 0, to = TAU, count = 128): void {
  for (let i = 0; i < count; i++) {
    const a = from + i * (to - from) / count, b = from + (i + 1) * (to - from) / count;
    g.quad(...at(a, r, h), ...at(b, r, h), ...at(b, t, k), ...at(a, t, k), [a, h, b, h, b, k, a, k], color);
  }
}

const WALL = 1, PAVING = 2, ROOF = 3, OCEAN = 4, SURFACE = 5, GLOW = 6;

// Use four different bays so the prints can be found by following the brass line round the room.
function exhibition(view: CountryView, trim: GeoBuilder): THREE.Mesh {
  const plates = galleryPlates(view.software);
  view.city.kitTextures.push(plates.map);
  const prints = new GeoBuilder();
  for (const [id, bay] of [2, 13, 23, 35].entries()) {
    const a = bay * TAU / 40;
    const local = (u: number, y: number, d: number): V =>
      [-d * Math.cos(a) - u * Math.sin(a), y, d * Math.sin(a) - u * Math.cos(a)];
    const plaque = (g: GeoBuilder, w: number, lo: number, hi: number, d: number, c: RGB, uv?: number[]) =>
      face(g, local(-w, lo, d), local(w, lo, d), local(w, hi, d), local(-w, hi, d), [Math.cos(a), 0, -Math.sin(a)], c, uv);
    const lo = 0.74, hi = lo + 3.65;
    trim.seed = 0;
    plaque(trim, 1.56, lo - 0.11, hi + 0.11, 24.28, dark);
    plaque(trim, 1.52, lo - 0.06, hi + 0.06, 24.262, brass);
    plaque(prints, 1.46, lo, hi, 24.25, white, plates.panel(id));
    for (const side of [-1, 1]) {
      const x = 1.54 * side;
      face(trim, local(x, lo - 0.11, wall), local(x, lo - 0.11, 24.28),
        local(x, hi + 0.11, 24.28), local(x, hi + 0.11, wall), [-side * Math.sin(a), 0, -side * Math.cos(a)], dark);
    }
    trim.seed = GLOW;
    tube(trim, local(-1.16, hi + 0.19, 24.13), local(1.16, hi + 0.19, 24.13), 0.016, 0.016, 6, warm);
  }
  const mesh = new THREE.Mesh(prints.build(), new THREE.MeshBasicMaterial({ map: plates.map, color: 0xfff6e9 }));
  mesh.name = 'tideglass-prints';
  return mesh;
}

function gallery(view: CountryView, details: THREE.Group): THREE.BufferGeometry {
  const g = new GeoBuilder(true, true);
  const stop = TAU - doorAngle;
  g.seed = PAVING;
  strip(g, wall + 0.05, floor, screen - 0.04, floor, white);
  g.seed = ROOF;
  strip(g, screen - 0.04, ceiling, wall + 0.04, ceiling, white);
  g.seed = WALL;
  strip(g, wall, ceiling, wall, 0, white, doorAngle, stop);
  strip(g, wall, ceiling, wall, lintel, white, -doorAngle, doorAngle, 5);
  // Behind the projection, water carries on into the blue. It is opaque on its far side.
  g.seed = OCEAN;
  strip(g, screen - 0.06, ceiling, screen - 0.06, 0, white);
  g.seed = SURFACE;
  strip(g, 0, ceiling - 0.04, screen - 0.03, ceiling - 0.04, white);
  g.seed = 0;
  strip(g, screen, 0, screen, 0.28, dark);
  strip(g, screen, 0.28, screen - 0.035, 0.28, brass);
  strip(g, screen, 7.93, screen, ceiling, dark);
  strip(g, screen - 0.035, 7.93, screen, 7.93, brass);
  strip(g, screen + 0.012, 7.98, screen + 0.012, 8.04, brass);
  strip(g, wall - 0.07, 0.26, wall - 0.07, 0, dark, doorAngle, stop);
  strip(g, wall, 0.26, wall - 0.07, 0.26, brass, doorAngle, stop);
  strip(g, wall - 0.06, 5.63, wall - 0.06, 5.54, brass);
  // Hanging timber ribs travel overhead from the lightbox into the walls.
  for (let i = 0; i < 40; i++) {
    const a = TAU * (i + 0.5) / 40;
    const x = -Math.cos(a), z = Math.sin(a);
    const rib = (angle: number, r: number, y: number) => at(a + angle, r, y);
    const u = 0.0048;
    face(g, rib(-u, screen, 8.27), rib(u, screen, 8.27), rib(u, wall, 8.27), rib(-u, wall, 8.27), [0, -1, 0], [0.115, 0.066, 0.028]);
    for (const s of [-1, 1]) {
      const b = a + s * u;
      face(g, at(b, screen, 8.27), at(b, screen, ceiling), at(b, wall, ceiling), at(b, wall, 8.27), [s * z, 0, -s * x], dark);
    }
    if (i === 0 || i === 39) continue;
    tube(g, at(a, wall - 0.035, floor), at(a, wall - 0.035, 8.31), 0.124, 0.124, 8, [0.17, 0.086, 0.032]);
    g.seed = GLOW;
    tube(g, at(a, wall - 0.154, 0.62), at(a, wall - 0.154, 4.97), 0.024, 0.024, 5, warm);
    g.seed = 0;
  }
  g.seed = GLOW;
  strip(g, screen + 0.006, 0.125, screen + 0.006, 0.153, aqua);
  strip(g, screen + 0.006, 8.35, screen + 0.006, 8.41, aqua);
  strip(g, wall - 0.076, 0.18, wall - 0.076, 0.14, warm, doorAngle, stop);
  for (const r of [16.25, 22.85]) {
    strip(g, r, 8.19, r + 0.082, 8.19, r < 20 ? aqua : warm);
    g.seed = 0;
    for (const k of [r, r + 0.083]) strip(g, k, 8.19, k, ceiling, dark);
    g.seed = GLOW;
  }
  details.add(exhibition(view, g));
  return g.build();
}

const VERT = /* glsl */ `
attribute float aSeed;
varying vec3 vP, vC, vN;
varying float vAngle;
flat varying float vPart;
void main(){
  vP=position; vN=normal; vC=color; vAngle=uv.x; vPart=aSeed;
  gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);
}`;

const GROUND = /* glsl */ `
uniform float uTime;
varying vec3 vP, vC, vN;
varying float vAngle;
flat varying float vPart;
float grain(vec2 p) {
  vec3 a = fract(p.xyx * vec3(0.1031,0.11369,0.13787));
  a += dot(a, a.yzx + 19.19);
  return fract((a.x+a.y)*a.z);
}
float band(float p,float stepWidth) {
  float aa = fwidth(p) + 0.0001;
  return 1.0-smoothstep(stepWidth,stepWidth+aa,abs(p));
}
float caustic(vec2 p) {
  vec2 q=p+0.45*vec2(sin(1.84*p.y+uTime*0.69),sin(1.37*p.x-uTime*0.5));
  vec2 c=sin(q*2.6+0.65*cos(q.yx*3.31+uTime*vec2(0.58,-0.53)));
  float v=max(0.0,1.0-abs(c.x+c.y));
  return v*v*v;
}
void main(){
  float a = vAngle, y=vP.y, r=length(vP.xz);
  float az = a * 0.159154943;
  float arc=fract(az*40.0);
  float q = grain(gl_FragCoord.xy);
  float rib=2.0*abs(arc-0.5);
  vec3 c=vC;
  if (vPart==${PAVING}.0) {
    float stone=grain(floor(vP.xz*1.1));
    float noise=grain(floor(vP.xz*98.0));
    vec2 st=abs(fract(vP.xz*1.1)-0.5);
    float seam=smoothstep(0.483,0.5,max(st.x,st.y));
    float edge=exp(-0.49*abs(r-15.0));
    float glow=exp(-0.84*(24.4-r));
    float sky=caustic(vP.xz*0.71);
    float door=(1.0-smoothstep(0.0,4.2,abs(vP.z))) * smoothstep(18.0,24.42,-vP.x);
    c=vec3(0.018,0.049,0.078)+edge*vec3(0.01,0.255,0.34)*(0.64+0.48*sky);
    c+=vec3(0.39,0.162,0.046)*glow*(0.33+0.7*pow(1.0-rib,4.0));
    c+=vec3(0.06,0.105,0.13)*door;
    c*=0.77+0.22*noise+0.18*stone-0.37*seam;
    float inlay=band(r-17.0,0.023)+band(r-17.14,0.012)+band(r-22.4,0.023);
    float tick=(1.0-smoothstep(0.06,0.1,abs(r-16.86))) * band(fract(az*240.0)-0.5,0.019);
    c=mix(c,vec3(0.55,0.305,0.088),clamp(inlay+tick,0.0,1.0));
  } else if(vPart==${WALL}.0) {
    float bay=fract(az*640.0);
    float wood=grain(vec2(floor(az*640.0),0.0));
    float slat=0.7+0.46*wood+0.04*sin(24.0*bay+sin(y*3.0));
    float sconce=exp(-6.4*rib)*(1.0-smoothstep(1.5,3.42,abs(y-2.9)));
    float base=exp(-1.65*y);
    c=vec3(0.17,0.07,0.027)*(0.52+0.12*cos(y)+base+2.8*sconce);
    c+=vec3(0.004,0.02,0.028)*(1.0+caustic(vP.xz*0.27+vec2(y*0.2,0.0)));
    c*=slat*(1.0-0.71*band(bay-0.5,0.043));
  } else if(vPart==${ROOF}.0) {
    c=vec3(0.025,0.039,0.048)+vec3(0.004,0.16,0.21)*exp(-abs(r-16.3)*1.47);
    c+=vec3(0.28,0.12,0.042)*exp(-abs(r-22.9)*1.85);
  } else if(vPart==${OCEAN}.0) {
    float top=smoothstep(-1.1,8.35,y);
    float waves=a*7.0+0.24*(y-3.0)+sin(a*6.0+uTime*0.18);
    float shafts=pow(0.5+0.5*cos(waves*3.0+0.45*sin(waves*2.0+uTime*0.32)),4.0);
    shafts+=pow(0.5+0.5*sin(waves*6.0+0.36*sin(uTime*0.41+a)),9.0)*0.54;
    float bands=0.5+0.5*sin(2.0*a-uTime*0.13);
    c=mix(vec3(0.002,0.025,0.072),vec3(0.01,0.43,0.53),top*top);
    c+=vec3(0.019,0.125,0.12)*(shafts+0.35*bands)*top;
    float depth=1.0-smoothstep(0.4,1.51+0.30*sin(16.0*a)+0.22*sin(42.0*a),y);
    c=mix(c,vec3(0.002,0.026,0.062),0.7*depth);
  } else if(vPart==${SURFACE}.0) {
    vec2 p=vP.xz*0.89;
    float ca=caustic(p+0.84*sin(p.yx*0.63+uTime*0.37));
    float light=clamp(0.84-length(vP.xz+vec2(5.0,2.0))*0.047,0.0,1.0);
    c=vec3(0.026,0.37,0.49)+vec3(0.31,0.47,0.47)*(0.32+0.65*light)*ca;
    c+=vec3(0.27,0.74,0.6)*light*light;
  } else if(vPart!=${GLOW}.0) {
    c*=0.75 + 0.32*abs(vN.y) + 0.46*max(dot(vN,normalize(vec3(0.33,0.4,-0.68))),0.0);
  }
  gl_FragColor=vec4(c+(q-0.5)*0.003,1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

// An extremely light glaze on the near face. Reconstruct the two suspended ceiling
// rings in the reflection rather than running a second camera through the world.
function glass(): THREE.Mesh {
  const geo = new THREE.CylinderGeometry(screen - 0.02, screen - 0.02, 7.7, 128, 1, true);
  geo.translate(0, 4.1, 0);
  const mat = new THREE.ShaderMaterial({
    name: 'Projection glass', transparent: true, depthWrite: false,
    vertexShader: /* glsl */ `
      varying vec3 vP, vLook;
      void main(){
        vP=position;
        vLook=(modelMatrix*vec4(position,1.0)).xyz-cameraPosition;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vP, vLook;
      void main(){
        vec3 n=normalize(vec3(vP.x,0.0,vP.z));
        vec3 d=normalize(vLook);
        float edge=pow(1.0-abs(dot(n,d)),3.0);
        float az=atan(n.x,n.z)*2.546479089;
        float joint=abs(fract(az)-0.5);
        float seam=1.0-smoothstep(0.001,0.001+fwidth(az),joint);
        vec3 refl=reflect(d,n);
        vec2 hit=vP.xz+refl.xz*((8.19-vP.y)/max(0.008,refl.y));
        float r=length(hit);
        float cool=1.0-smoothstep(0.0,0.28,abs(r-16.3));
        float amber=1.0-smoothstep(0.0,0.32,abs(r-22.9));
        float a=0.032+0.43*edge+0.22*seam;
        vec3 c=vec3(0.07,0.47,0.53)*a+amber*vec3(0.145,0.073,0.027)+cool*vec3(0.009,0.062,0.074);
        gl_FragColor=vec4(c/a, a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'tideglass-sheen';
  return mesh;
}

function signs(): THREE.Texture {
  const [sheet, c] = canvas(1536, 384);
  c.fillStyle = '#10262e'; c.fillRect(0, 0, sheet.width, sheet.height);
  c.textAlign = 'center'; c.textBaseline = 'middle';
  const type = (text: string, y: number, size: number, tone: string, spacing = 0) => {
    c.font = 'bold ' + size + 'px "Helvetica Neue", Arial, sans-serif';
    c.letterSpacing = spacing + 'px';
    c.fillStyle = tone;
    c.fillText(text, 768 + spacing / 2, y);
  };
  type('I N S I D E   P A S S A G E', 95, 95, '#fff0cc', 3);
  type('TIDEGLASS    /    360°   PROJECTION', 204, 38, '#88eee3', 8);
  type('EXIT    /    SORTIE', 318, 73, '#f6ecd5', 9);
  for (const s of [-1, 1]) {
    for (let i = 0; i < 6; i++) {
      c.lineWidth = 4;
      c.beginPath();
      c.strokeStyle = ['#51c7c2', '#3c8b9a', '#fab674'][i % 3]!;
      for (let j = 0; j < 145; j++) {
        const x = 768 + (577 + j) * s, y = 69 + 14 * i + Math.sin(i * 0.46 + j * 0.045) * 10;
        if (j === 0) c.moveTo(x, y);
        else c.lineTo(x, y);
      }
      c.stroke();
    }
  }
  return toTexture(sheet, true, false);
}

function captions(): THREE.BufferGeometry {
  const g = new GeoBuilder();
  const line = (a0: number, a1: number, r: number, low: number, high: number, v0: number, v1: number) => {
    for (let i = 0; i < 10; i++) {
      const u = i / 10, v = (i + 1) / 10;
      const a = a0 + (a1 - a0) * u, b = a0 + (a1 - a0) * v;
      g.quad(...at(a, r, low), ...at(b, r, low), ...at(b, r, high), ...at(a, r, high), [u, v0, v, v0, v, v1, u, v1]);
    }
  };
  line(0.09, -0.09, wall - 0.045, 3.33, 3.87, 0.036, 0.32);
  for (let k = 0; k < 4; k++) {
    const a = k * TAU / 4;
    line(a - 0.19, a + 0.19, screen + 0.04, 7.50, 8.31, 0.346, 0.994);
  }
  return g.build();
}

/** Whitebait in two shoals. The two schools turn at different speeds and depths,
 * with a travelling lateral wave growing from the head to the forked tail. */
function shoals(time: THREE.IUniform<number>, pod: THREE.Vector4[]): THREE.Mesh {
  const g = new GeoBuilder(true, true), rng = new Rng(0x42b7);
  const seed: number[] = [];
  for (let i = 0; i < 176; i++) {
    const side = i < 108 ? 1 : -1;
    const angle = (rng.next() + rng.next() - 1) * 0.88 + 1.47 * side;
    const level = (side === 1 ? 2.15 : 5.96) + 0.57 * Math.sin(angle * 3.0) + (rng.next() + rng.next() - 1) * 0.47;
    const radius = (side === 1 ? 7.12 : 10.64) + rng.range(-1.5, 1.5);
    const size = rng.range(0.29, 0.52);
    const back: RGB = [0.072, 0.312, 0.35], silver: RGB = [0.58, 0.87, 0.88];
    const nose: V = [0, 0, 0.49], tail: V = [0, 0, -0.32];
    const shoulder: V[] = [[-0.073, 0, 0.19], [0, 0.113, 0.19], [0.073, 0, 0.19], [0, -0.104, 0.19]];
    g.seed = side * size;
    for (let j = 0; j < 4; j++) {
      const a = shoulder[j]!, b = shoulder[(j + 1) % 4]!;
      g.tri(...a, ...nose, ...b, [0, 0, 0, 0, 0, 0], j < 2 ? back : silver);
      g.tri(...b, ...tail, ...a, [0, 0, 0, 0, 0, 0], j < 2 ? back : silver);
    }
    for (const d of [-1, 1]) g.tri(...tail, 0, 0.119 * d, -0.57, 0, 0, -0.46, [0, 0, 0, 0, 0, 0], silver);
    for (let v = 0; v < 30; v++) seed.push(angle, radius, level);
  }
  const geo = g.build();
  geo.setAttribute('aSchool', new THREE.Float32BufferAttribute(seed, 3));
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 4, 0), 14);
  const mat = new THREE.ShaderMaterial({
    name: 'Whitebait', vertexColors: true, side: THREE.DoubleSide, uniforms: { uTime: time, uPod: { value: pod } },
    vertexShader: /* glsl */ `
      uniform float uTime;
      uniform vec4 uPod[2];
      attribute float aSeed;
      attribute vec3 aSchool;
      varying vec3 vColorFish;
      void main(){
        float d=sign(aSeed);
        float ph=2.1*aSchool.y+uTime*0.63;
        float a=aSchool.x+uTime*(d>0.0?0.283:-0.154)+0.15*sin(ph);
        float y=aSchool.z+0.28*sin(uTime*0.74+aSchool.y*0.5+a*4.0);
        float r=aSchool.y+0.53*sin(a*3.0+0.6*ph);
        // Part the two schools around the swimming pair. Keep the near shoal
        // inside the mother's turn and the upper shoal outside the calf's.
        vec2 side=vec2(-cos(a),sin(a));
        float approach=max(dot(side,normalize(uPod[0].xy)),dot(side,normalize(uPod[1].xy)));
        float apart=smoothstep(0.56,0.91,approach);
        r=mix(r,d>0.0 ? 4.6+0.39*(r-7.12) : 13.17+0.20*(r-10.64),apart);
        float bend=0.17*sin(uTime*16.3+ph+position.z*4.0);
        vec3 p=position;
        p.x+=bend*pow(max(0.0,0.5-p.z),2.0);
        p*=abs(aSeed);
        vec2 xz=(r+p.x)*side+vec2(side.y,-side.x)*p.z*d;
        float gleam=pow(0.5+0.5*cos(a*4.0+uTime*0.85+aSeed*9.0),10.0);
        vColorFish=color*(0.54+gleam*1.33)+vec3(0.0,0.068,0.097);
        gl_Position=projectionMatrix*modelViewMatrix*vec4(xz.x,p.y+y,xz.y,1.0);
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vColorFish;
      void main(){
        gl_FragColor=vec4(vColorFish,1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const group = new THREE.Mesh(geo, mat);
  group.name = 'tideglass-shoals';
  return group;
}

export function buildHall(view: CountryView): (night: number, time: number, sim: unknown, camera: Camera) => void {
  const group = new THREE.Group();
  group.name = 'tideglass-hall';
  group.position.set(TIDEGLASS.x, CURB_H, TIDEGLASS.z);
  group.visible = false;
  const seconds = { value: 0 };
  const details = new THREE.Group();
  const room = new THREE.Mesh(gallery(view, details), new THREE.ShaderMaterial({
    name: 'Inside Passage', vertexColors: true, uniforms: { uTime: seconds },
    vertexShader: VERT, fragmentShader: GROUND,
  }));
  room.name = 'tideglass-walk';
  const sign = signs();
  view.city.kitTextures.push(sign);
  const text = new THREE.Mesh(captions(), new THREE.MeshBasicMaterial({ map: sign }));
  const pod = buildOrcas();
  const reef = buildReef(pod.casters);
  details.add(text, glass(), reef.group, pod.group, shoals(seconds, pod.casters));
  group.add(room, details);
  view.moving.add(group);

  // The only line of sight from outdoors is through the entrance on the west face.
  return (_night, time, _sim, camera) => {
    const dx = camera.x - TIDEGLASS.x, dz = camera.z - TIDEGLASS.z;
    const dist = dx * dx + dz * dz;
    // Keep the opaque background across the doorway until it disappears in the fog.
    group.visible = dist < 28 * 28 || (dx < -22 && dist < 460 * 460);
    if (!group.visible) return;
    seconds.value = time;
    details.visible = dist < 115 * 115;
    if (!details.visible) return;
    pod.update(time);
    reef.update(time);
  };
}
