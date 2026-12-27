// A single sheet and material for the paper trail. Each piece lives on an
// existing solid, including the clipboard on the Gas & Grits porch post.
import * as THREE from 'three';
import { mailState, type MailStage } from '../../sim/letters/state';
import type { ViewState } from '../../sim/viewState';
import { SUMMIT } from '../../world/country/kestrelRoute';
import { KESTREL_CAIRN } from '../../world/country/kestrelTrail';
import type { Place } from '../../world/shops';
import { elmBookmark, LETTER_INK, letterSheet, postcard } from '../city/letterProps';
import { GeoBuilder, type RGB } from '../geo';
import { block, type V } from '../setPieceModels';
import type { Camera, CountryView } from './index';

const WHITE: RGB = [1, 1, 1];
const { ink, leather, red, gold, paper, steel, cobalt, lake, badge } = LETTER_INK;
const TOP = SUMMIT.y + 1.343;

function clipboard() {
  const g = new GeoBuilder();
  // Handwritten carbon copy, its pencil and the folded retaining clip.
  block(g, -0.052, 1.43, 0, 0.052, 1.51, 0.108, WHITE, ink);
  block(g, -0.193, 1.176, 0.102, 0.193, 1.709, 0.123, WHITE, leather);
  block(g, -0.171, 1.216, 0.122, 0.164, 1.663, 0.13, WHITE, paper, 'Z');
  g.quad(-0.171, 1.216, 0.13, 0.164, 1.216, 0.13, 0.164, 1.663, 0.13, -0.171, 1.663, 0.13, LETTER_INK.order);
  block(g, -0.081, 1.644, 0.122, 0.081, 1.687, 0.151, WHITE, steel);
  block(g, -0.071, 1.64, 0.145, 0.071, 1.651, 0.152, WHITE, ink);
  block(g, 0.172, 1.302, 0.123, 0.19, 1.537, 0.141, WHITE, gold);
  block(g, 0.172, 1.514, 0.123, 0.19, 1.541, 0.141, WHITE, red);
  // Fourth of six posts across the 20 m storefront, at 2.8 m from the glass.
  return g.build().rotateY(0.64).translate(-789.02, 0, -302.2);
}

function raisedFlag(x: number, z: number) {
  const g = new GeoBuilder();
  // farms.mailbox has the spindle already. Add the red paddle, brass
  // button and a card drooping out of the upper lip of the tin door.
  block(g, 0.143, 1.342, 0.046, 0.168, 1.458, 0.222, WHITE, red);
  block(g, 0.139, 1.375, 0.117, 0.172, 1.425, 0.183, WHITE, paper);
  block(g, 0.168, 1.13, 0.049, 0.185, 1.176, 0.095, WHITE, gold);
  block(g, -0.134, 1.222, 0.257, 0.134, 1.259, 0.275, WHITE, ink);
  block(g, -0.134, 1.254, 0.257, 0.134, 1.275, 0.309, WHITE, steel);
  postcard(g, [[-0.114, 1.142, 0.39], [0.123, 1.148, 0.395], [0.117, 1.24, 0.268], [-0.12, 1.24, 0.268]], 'back');
  return g.build().translate(x, 0, z);
}

function flask(g: GeoBuilder, x: number, y: number, z: number, enamel: number[], thermos = false) {
  const rim = (i: number, h: number, r: number): V =>
    [x + r * Math.sin(i * Math.PI / 6), y + h, z + r * Math.cos(i * Math.PI / 6)];
  function band(y0: number, r0: number, y1: number, r1: number, uv: number[], crest = false) {
    for (let i = -6; i < 6; i++) {
      let paint = uv;
      if (crest && (i === -1 || i === 0)) {
        // The two forward facets carry the ridge of Kestrel Lodge.
        const m = (badge[0] + badge[2]) / 2;
        const a = i < 0 ? badge[0] : m, b = i < 0 ? m : badge[2];
        paint = [a, badge[1], b, badge[1], b, badge[5], a, badge[5]];
      }
      g.quad(...rim(i, y0, r0), ...rim(i + 1, y0, r0), ...rim(i + 1, y1, r1), ...rim(i, y1, r1), paint);
    }
  }
  const top = thermos ? 0.338 : 0.227;
  band(-0.001, 0.047, 0.015, 0.05, ink);
  band(0.015, 0.05, 0.029, 0.051, steel);
  band(0.029, 0.051, 0.102, 0.057, enamel);
  band(0.102, 0.057, 0.137, 0.06, enamel, true);
  if (thermos) {
    band(0.137, 0.06, 0.238, 0.06, enamel);
    band(0.238, 0.06, 0.258, 0.046, steel);
    band(0.258, 0.046, 0.27, 0.046, ink);
    band(0.27, 0.054, top, 0.052, steel);
  } else {
    band(0.137, 0.06, 0.19, 0.065, enamel);
    band(0.19, 0.065, 0.201, 0.067, steel);
    band(0.201, 0.067, 0.222, 0.067, ink);
    band(0.222, 0.067, top, 0.061, ink);
    block(g, x - 0.015, y + 0.226, z - 0.04, x + 0.015, y + 0.236, z + 0.007, WHITE, enamel);
  }
  const r = thermos ? 0.052 : 0.061;
  for (let i = 0; i < 12; i++) g.tri(...rim(i, top, r), ...rim(i + 1, top, r), x, y + top, z, thermos ? steel : ink);
}

function mugs() {
  const g = new GeoBuilder();
  // Both bases fit outside the bronze socket and above the brass plaque.
  flask(g, 0.313, TOP, 0.452, cobalt);
  flask(g, 0.49, TOP, 0.386, lake);
  g.stand(KESTREL_CAIRN);
  return g.build();
}

/** The kitchen in flat_room.py faces across the room toward plan -x.
 * Match PlaceViews' 15 mm floor lift and the room's width adjustment. */
function kitchen(flat: Place<'flat'>, sent: boolean) {
  const g = new GeoBuilder();
  const solid = flat.plan.solids.find(s => s.id === (sent ? 'fridge' : 'kitchen'))!;
  const at = flat.at(solid.x0, solid.d1);
  if (sent) {
    // Above the old note (top at 1.437), below the raised maker’s badge at 1.62.
    postcard(g, [[0.253, 1.461, 0.012], [0.499, 1.448, 0.009], [0.507, 1.6, 0.005], [0.261, 1.613, 0.005]], 'summit');
    const edge = (i: number, z: number): V =>
      [0.29 + Math.cos(i * Math.PI / 6) * 0.019, 1.586 + Math.sin(i * Math.PI / 6) * 0.019, z];
    for (let i = 0; i < 12; i++) {
      g.quad(...edge(i, 0), ...edge(i + 1, 0), ...edge(i + 1, 0.021), ...edge(i, 0.021), red);
      g.tri(...edge(i, 0.021), ...edge(i + 1, 0.021), 0.29, 1.586, 0.027, red);
    }
  } else {
    // Clear of the stove on the right-hand run, in front of the packets.
    flask(g, 2.627, solid.h, -0.107, cobalt, true);
  }
  return g.build().scale(1, 1, flat.scale).rotateY(flat.heading(-Math.PI / 2)).translate(at.x, flat.floor + 0.015, at.z);
}

function lastCard() {
  const g = new GeoBuilder();
  // Tuck the far edge beneath the circular bronze foot. The nearer edge
  // just clears the snow cap, leaving the plaque and approach untouched.
  postcard(g, [[-0.235, TOP + 0.014, 0.592], [0.06, TOP + 0.007, 0.58], [0.05, TOP + 0.003, 0.392], [-0.245, TOP + 0.003, 0.404]], 'summit');
  g.stand(KESTREL_CAIRN);
  return g.build();
}

export function buildCountryLetters(view: CountryView) {
  const first = elmBookmark(view.world);
  if (!first) return () => {};
  const map = letterSheet();
  view.city.kitTextures.push(map);
  const material = new THREE.MeshStandardMaterial({ map, emissiveMap: map, emissive: 0xffedd0, roughness: 0.83 });
  function prop(stage: MailStage, geometry: THREE.BufferGeometry, name = 'letter-' + stage) {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = name;
    mesh.matrixAutoUpdate = mesh.visible = false;
    geometry.computeBoundingSphere();
    view.moving.add(mesh);
    return { mesh, stage, at: geometry.boundingSphere!.center };
  }
  const box = view.world.layout.country.farms.farmsteads.find(f => f.id === 'bottoms')!.mailbox;
  const pieces = [
    prop('books', first), prop('tess', clipboard()), prop('hollister', raisedFlag(box.x, box.z)),
    prop('summit', mugs()), prop('kept', lastCard()),
  ];
  const flat = view.world.places.home;
  if (flat) pieces.push(prop('sent', kitchen(flat, true), 'letter-fridge'), prop('kept', kitchen(flat, false), 'letter-thermos'));
  return (night: number, _time: number, sim: ViewState | null, cam: Camera) => {
    material.emissiveIntensity = 0.2 + 0.16 * night;
    for (const { mesh, stage, at } of pieces) {
      mesh.visible = false;
      if (!sim || (cam.x - at.x) ** 2 + (cam.z - at.z) ** 2 > 36 ** 2) continue;
      const next = mailState(sim)?.stage;
      mesh.visible = stage === next || (stage === 'summit' && next === 'decide');
    }
  };
}
