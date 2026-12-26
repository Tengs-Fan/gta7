// Night Tide's Breadbox. The paint goes on before the primer, dust and rain passes.
// Use the rest position of the sheet metal, so even a crumpled door keeps its picture.
import * as THREE from 'three';
import { paintFish } from './city/fourArt';

let atlas: THREE.CanvasTexture | undefined;

function artwork(): THREE.CanvasTexture {
  if (atlas) return atlas;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1024;
  const c = canvas.getContext('2d')!;
  // Top half. A salmon facing the cab on each side, the one from Jo's photograph.
  c.save();
  c.translate(89, 20);
  c.scale(1.1, 1.1);
  paintFish(c);
  c.restore();
  // Bottom half. The back doors need to read from the chase camera. Split the
  // name over the two doors, leaving a gap for the lock and the centre seam.
  c.fillStyle = '#fff0bb';
  c.textBaseline = 'middle';
  c.textAlign = 'center';
  c.lineJoin = 'round';
  function letters(text: string, x: number, y: number, w: number, h: number): void {
    c.font = h + 'px Anton, Impact, sans-serif';
    c.save();
    c.translate(x, y);
    c.scale(w / c.measureText(text).width, 1);
    c.lineWidth = 22;
    c.strokeStyle = '#602024';
    c.strokeText(text, 0, 5);
    c.fillText(text, 0, 0);
    c.restore();
  }
  letters('NIGHT', 302, 611, 354, 111);
  letters('TIDE', 717, 611, 325, 111);
  c.save();
  c.translate(195, 901);
  c.scale(0.275, 0.245);
  paintFish(c);
  c.restore();
  letters('NOODLES', 721, 951, 317, 72);
  c.fillRect(562, 900, 317, 7);
  c.fillRect(562, 992, 317, 6);
  atlas = new THREE.CanvasTexture(canvas);
  atlas.colorSpace = THREE.SRGBColorSpace;
  atlas.anisotropy = 4;
  return atlas;
}

const LETTERING = `
vec3 panel = abs(vWearN);
bool sideDoor = panel.x > panel.z;
bool doors = sideDoor ? abs(vWearAt.x) > 0.82 : vWearAt.z < -2.31;
float uDoor = sideDoor ? (vWearAt.z + 1.11) / 2.55 : -vWearAt.x / 2.08;
float vDoor = (vWearAt.y - 1.08) / 1.21;
vec2 printUV = vec2(uDoor + 0.5, (clamp(vDoor,0.01,0.99) + (sideDoor ? 1.0 : 0.0)) * 0.5);
vec4 ink = texture2D(map, printUV);
float width = max(0.002, fwidth(vWearAt.y));
if (doors && panel.y < 0.7) {
  float stripe = 1.0 - smoothstep(0.064 - width, 0.064 + width, abs(vWearAt.y - 1.007));
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.99, 0.83, 0.54), stripe);
  if (abs(uDoor) < 0.5 && vDoor >= 0.0 && vDoor < 1.0) diffuseColor.rgb = mix(diffuseColor.rgb, ink.rgb, ink.a);
}
`;

/** A single painted body draw, with the same shader patch on its reflective and fade copies. */
export function nightTidePaint(paint: THREE.MeshPhysicalMaterial): THREE.MeshPhysicalMaterial {
  const base = paint.onBeforeCompile;
  const key = paint.customProgramCacheKey() + '-night-tide';
  paint.name = 'night-tide-van';
  paint.map = artwork();
  paint.customProgramCacheKey = () => key;
  paint.onBeforeCompile = function (shader, renderer) {
    base.call(this, shader, renderer);
    shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', LETTERING);
  };
  return paint;
}
