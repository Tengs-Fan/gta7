import * as THREE from 'three';
import { cloudNoiseTexture } from './textures';
import type { Grade } from './grade';

/**
 * Software rasterisers benefit far more from simple surface lighting than from a blurry canvas.
 * Keep the art (textures, colours, window occupancy, foliage dissolve, emissive car lamps), while
 * replacing per-pixel physical BRDF / normal / roughness sampling with vertex-lit diffuse light.
 * Sources remain authoritative because the simulation-facing views animate those materials.
 */
export class SoftwareMaterials {
  private readonly replacements = new Map<THREE.MeshStandardMaterial, THREE.MeshLambertMaterial>();
  private readonly fillColor = new THREE.Color();
  private readonly light = {
    uSoftSun: { value: new THREE.Vector3() }, uSoftUp: { value: new THREE.Vector3() },
    uSoftSunColor: { value: new THREE.Color() }, uSoftSky: { value: new THREE.Color() },
    uSoftGround: { value: new THREE.Color() },
    uCloudNoise: { value: cloudNoiseTexture() }, uCloudOffset: { value: new THREE.Vector2() }, uCloudShadow: { value: 0 },
    uSoftTint: { value: new THREE.Vector3(1, 1, 1) }, uSoftSat: { value: 1 }, uSoftContrast: { value: 1 }, uSoftLift: { value: 0 }, uSoftSplit: { value: 0 },
  };

  /** Applies the time/weather grade inside LDR materials when the HDR finish stack is unavailable. */
  grade(g: Readonly<Grade>): void {
    (this.light.uSoftTint.value as THREE.Vector3).set(g.tint[0], g.tint[1], g.tint[2]);
    this.light.uSoftSat.value = g.sat;
    this.light.uSoftContrast.value = g.contrast;
    this.light.uSoftLift.value = g.lift;
    this.light.uSoftSplit.value = g.splitTone;
  }

  /** Updates the broad, animated cloud shadows used by the LDR fallback renderer. */
  clouds(cover: number, time: number, wind = { x: 1, z: 0.35 }): void {
    const k = Math.max(0, Math.min(1, cover));
    this.light.uCloudShadow.value = k * 0.42;
    const offset = this.light.uCloudOffset.value as THREE.Vector2;
    offset.set(time * wind.x * 0.00018, time * wind.z * 0.00018);
  }

  lighting(sun: THREE.DirectionalLight, hemi: THREE.HemisphereLight, fill: THREE.HemisphereLight | null, camera: THREE.Camera): void {
    camera.updateMatrixWorld();
    this.light.uSoftSun.value.subVectors(sun.position, sun.target.position).transformDirection(camera.matrixWorldInverse);
    this.light.uSoftUp.value.set(0, 1, 0).transformDirection(camera.matrixWorldInverse);
    this.light.uSoftSunColor.value.copy(sun.color).multiplyScalar(sun.intensity / Math.PI);
    this.light.uSoftSky.value.copy(hemi.color).multiplyScalar(hemi.intensity / Math.PI);
    this.light.uSoftGround.value.copy(hemi.groundColor).multiplyScalar(hemi.intensity / Math.PI);
    if (fill) {
      this.light.uSoftSky.value.add(this.fillColor.copy(fill.color).multiplyScalar(fill.intensity / Math.PI));
      this.light.uSoftGround.value.add(this.fillColor.copy(fill.groundColor).multiplyScalar(fill.intensity / Math.PI));
    }
  }

  private material(source: THREE.Material): THREE.Material {
    if (!(source instanceof THREE.MeshStandardMaterial)) return source;
    let material = this.replacements.get(source);
    if (!material) {
      material = new THREE.MeshLambertMaterial({
        map: source.map, emissiveMap: source.emissiveMap, alphaMap: source.alphaMap,
        color: source.color, emissive: source.emissive, emissiveIntensity: source.emissiveIntensity,
        vertexColors: source.vertexColors, side: source.side, shadowSide: source.shadowSide,
        transparent: source.transparent, opacity: source.opacity, alphaTest: source.alphaTest, alphaHash: source.alphaHash,
        depthTest: source.depthTest, depthWrite: source.depthWrite, blending: source.blending,
        polygonOffset: source.polygonOffset, polygonOffsetFactor: source.polygonOffsetFactor,
        polygonOffsetUnits: source.polygonOffsetUnits, flatShading: source.flatShading,
        fog: source.fog, toneMapped: source.toneMapped,
      });
      material.name = `${source.name || 'surface'}-software`;
      // Some views keep a source reference, others mutate mesh.material directly. Sharing colour
      // objects makes both routes update the same surface (weapons change colour when equipped).
      material.color = source.color;
      material.emissive = source.emissive;
      material.onBeforeCompile = (shader, renderer) => {
        // Current three Lambert still evaluates normals/lights per fragment. Move the diffuse
        // work into the vertices: flat city faces keep exactly the same directional shading.
        Object.assign(shader.uniforms, this.light);
        shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>
          varying vec3 vSoftLight;
          varying vec3 vSoftWorld;
          uniform vec3 uSoftSun, uSoftUp, uSoftSunColor, uSoftSky, uSoftGround;
          uniform sampler2D uCloudNoise;
          uniform vec2 uCloudOffset;
          uniform float uCloudShadow;
          uniform vec3 uSoftTint;
          uniform float uSoftSat, uSoftContrast, uSoftLift, uSoftSplit;`)
          .replace('#include <normal_vertex>', `#include <normal_vertex>
            vec3 softN = normalize(transformedNormal);
            float softSun = dot(softN, uSoftSun);
            #ifdef DOUBLE_SIDED
              softSun = abs(softSun);
            #endif
            // normal_vertex runs before three declares transformed, so use the source
            // position here. This keeps the software shader valid on SwiftShader and LDR GPUs.
            vec4 softWorld = vec4(position, 1.0);
            #ifdef USE_INSTANCING
              softWorld = instanceMatrix * softWorld;
            #endif
            vec3 softWorldPosition = (modelMatrix * softWorld).xyz;
            float softRim = pow(1.0 - max(dot(softN, normalize(cameraPosition - softWorldPosition)), 0.0), 3.0);
            vSoftLight = mix(uSoftGround, uSoftSky, dot(softN, uSoftUp) * 0.5 + 0.5)
              + uSoftSunColor * max(softSun, 0.0) + uSoftSky * softRim * 0.08;
            vSoftWorld = softWorldPosition;`)
        shader.fragmentShader = shader.fragmentShader
          .replace('#include <common>', '#include <common>\nvarying vec3 vSoftLight;\nvarying vec3 vSoftWorld;\nuniform sampler2D uCloudNoise;\nuniform vec2 uCloudOffset;\nuniform float uCloudShadow;\nuniform vec3 uSoftTint;\nuniform float uSoftSat, uSoftContrast, uSoftLift, uSoftSplit;')
          .replace('#include <normal_fragment_begin>', '')
          .replace('#include <normal_fragment_maps>', '')
          .replace('#include <lights_lambert_fragment>', '')
          .replace('#include <lights_fragment_begin>', `float cloud = texture2D( uCloudNoise, fract( vSoftWorld.xz * 0.0025 + uCloudOffset ) ).r;
            float cloudLight = mix( 1.0, mix( 0.78, 1.0, smoothstep( 0.34, 0.68, cloud ) ), uCloudShadow );
            vec3 softColour = diffuseColor.rgb * vSoftLight * cloudLight;
            const vec3 softLumaWeights = vec3( 0.2126, 0.7152, 0.0722 );
            softColour *= uSoftTint / max( dot( uSoftTint, softLumaWeights ), 1e-4 );
            float softLuma = dot( softColour, softLumaWeights );
            softColour = max( mix( vec3( softLuma ), softColour, uSoftSat ), 0.0 );
            softColour = 0.18 * pow( max( softColour, 1e-6 ) / 0.18, vec3( uSoftContrast ) );
            float splitK = smoothstep( -2.5, 2.5, log2( max( softLuma, 1e-6 ) / 0.18 ) );
            vec3 splitTone = mix( vec3( 0.92, 0.98, 1.1 ), vec3( 1.08, 1.0, 0.9 ), splitK );
            softColour *= mix( vec3( 1.0 ), splitTone / dot( splitTone, softLumaWeights ), clamp( uSoftSplit * 1.7, 0.0, 1.0 ) );
            softColour += uSoftLift * vec3( 0.92, 0.98, 1.1 );
            reflectedLight.directDiffuse = softColour;`)
          .replace('#include <lights_fragment_maps>', '')
          .replace('#include <lights_fragment_end>', '');
        source.onBeforeCompile(shader, renderer);
      };
      material.customProgramCacheKey = () => `software-vertex:${source.customProgramCacheKey()}`;
      this.replacements.set(source, material);
    }
    return material;
  }

  /** Safe to repeat: vehicle damage swaps original material references during sync. */
  apply(root: THREE.Object3D): void {
    root.traverse((o) => {
      // Vehicle parts are drawn by the part batches, whose own meshes get software materials.
      if (!(o instanceof THREE.Mesh) || o.userData.batched) return;
      o.material = Array.isArray(o.material) ? o.material.map((m) => this.material(m)) : this.material(o.material);
      if (Array.isArray(o.material) && o.material.every((m) => m === o.material[0])) o.material = o.material[0]!;
    });
  }

  sync(): void {
    for (const [source, material] of this.replacements) {
      material.color.copy(source.color);
      material.emissive.copy(source.emissive);
      material.emissiveIntensity = source.emissiveIntensity;
      material.opacity = source.opacity;
      material.visible = source.visible;
    }
  }

  /** Drops (and disposes) the stand-ins of materials that are going away (a faded-out car's fade copies). */
  forget(sources: readonly THREE.Material[]): void {
    for (const s of sources) {
      if (!(s instanceof THREE.MeshStandardMaterial)) continue;
      const m = this.replacements.get(s);
      if (!m) continue;
      m.dispose();
      this.replacements.delete(s);
    }
  }

  dispose(): void {
    for (const material of this.replacements.values()) material.dispose();
    this.replacements.clear();
  }
}
