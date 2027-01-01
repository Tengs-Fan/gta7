import * as THREE from 'three';
import type { V3 } from '../../src/core/math';
import { occluderAxisPoints, occluderOpacityPath } from '../../src/render/occluderFade';
import type { PropsView } from '../../src/render/props';

/** The shader as patched by a real prop material, including any shape selection or camera dissolve. */
export function propShader(mat: THREE.Material): THREE.WebGLProgramParametersWithUniforms {
  const lib = mat instanceof THREE.MeshBasicMaterial ? THREE.ShaderLib.basic : THREE.ShaderLib.standard;
  const shader = { uniforms: {}, vertexShader: lib.vertexShader, fragmentShader: lib.fragmentShader } as THREE.WebGLProgramParametersWithUniforms;
  mat.onBeforeCompile(shader, {} as THREE.WebGLRenderer);
  return shader;
}

/** Evaluate the sight line against the same span, bend and instance transform that the vertex shader receives. */
export function dissolves(view: PropsView, index: number, camera: V3, subject: V3): boolean {
  type Instance = { mesh: THREE.InstancedMesh; index: number };
  const refs = (view as unknown as { refs: Map<number, Instance[]> }).refs.get(index);
  view.setOccluderView(camera, subject);
  for (const item of refs ?? []) {
    const u = propShader(item.mesh.material as THREE.Material).uniforms;
    if (!u.uOccSpan) continue;
    const frame = new THREE.Matrix4();
    item.mesh.getMatrixAt(item.index, frame);
    // A knocked-down lamp is hidden by shrinking its batch entry to zero.
    if (frame.determinant() === 0) return false;
    item.mesh.updateWorldMatrix(true, false);
    frame.premultiply(item.mesh.matrixWorld);
    const span = u.uOccSpan.value as THREE.Vector2;
    const axis = occluderAxisPoints({ from: span.x, to: span.y }, (u.uOccBend?.value as number | undefined) ?? 0);
    const path = axis.map(([x, y, z]) => new THREE.Vector3(x, y, z).applyMatrix4(frame));
    return occluderOpacityPath(u.uOccCam!.value, u.uOccSubject!.value, path, (u.uOccReach?.value as number | undefined) ?? (u.uTreeHabit!.value as THREE.Vector3).x) < 1;
  }
  throw new Error(`Prop ${index} has no dissolving instance`);
}
