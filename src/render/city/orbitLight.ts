// The club is small enough to build every little halo and the two shafts
// above the mic in one batch. Depth testing keeps the walls and stage opaque.
import * as THREE from 'three';
import type { RGB } from '../geo';
import type { V } from '../setPieceModels';

export class OrbitLight {
  private readonly positions: number[] = [];
  private readonly colours: number[] = [];
  private readonly shape: number[] = [];
  private readonly indices: number[] = [];

  private quad(a: V, b: V, top: number, bottom: number, colour: RGB, lamp: boolean): void {
    const k = this.positions.length / 3;
    for (let i = 0; i < 4; i++) {
      this.positions.push(...(i > 1 ? b : a));
      this.colours.push(...colour);
      this.shape.push(i === 0 || i === 3 ? -1 : 1, i > 1 ? 1 : -1, i > 1 ? bottom : top, lamp ? 1 : 0);
    }
    this.indices.push(k, k + 1, k + 2, k, k + 2, k + 3);
  }

  halo(at: V, radius: number, colour: RGB): void {
    this.quad(at, at, radius, radius, colour, true);
  }

  spot(a: V, b: V, colour: RGB): void {
    this.quad(a, b, 0.13, 1.48, colour, false);
  }

  mesh(): THREE.Mesh {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.positions, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.colours, 3));
    g.setAttribute('shape', new THREE.Float32BufferAttribute(this.shape, 4));
    g.setIndex(this.indices);
    const material = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending, vertexColors: true,
      vertexShader: `
        attribute vec4 shape;
        varying vec3 vShape;
        varying vec3 vColour;
        void main() {
          vec4 at = modelViewMatrix * vec4(position, 1.);
          at.xy += shape.xy * vec2(1., shape.w) * shape.z;
          vColour = color;
          vShape = vec3(shape.xy, shape.w);
          gl_Position = projectionMatrix * at;
        }
      `,
      fragmentShader: `
        varying vec3 vShape;
        varying vec3 vColour;
        void main() {
          float along = (1. + vShape.y) * .5;
          float radial = length(vShape.xy);
          float bulb = pow(max(0., 1. - radial), 3.);
          float shaft = (1. - smoothstep(.3, 1., abs(vShape.x))) * (1. - along) * smoothstep(0., .16, along);
          gl_FragColor = vec4(vColour * mix(shaft, bulb, vShape.z), 1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    });
    material.forceSinglePass = true;
    const mesh = new THREE.Mesh(g, material);
    mesh.name = 'orbit-lights';
    mesh.renderOrder = 3;
    return mesh;
  }
}
