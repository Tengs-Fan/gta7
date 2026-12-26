import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { ContactShadows } from '../../src/render/contactShadows';

describe('contact shadow scene isolation', () => {
  it('releases the occlusion and blending shaders without disposing the shared scene depth', () => {
    const pass = new ContactShadows(new THREE.Scene(), new THREE.PerspectiveCamera());
    const sceneDepth = new THREE.DepthTexture(640, 360);
    pass.prepare(sceneDepth);
    const ao = vi.spyOn(pass.gtaoMaterial, 'dispose');
    const filter = vi.spyOn(pass.pdMaterial, 'dispose');
    const blend = vi.spyOn(pass.blendMaterial, 'dispose');
    const depth = vi.spyOn(sceneDepth, 'dispose');
    pass.dispose();
    expect(ao).toHaveBeenCalledOnce();
    expect(filter).toHaveBeenCalledOnce();
    expect(blend).toHaveBeenCalledOnce();
    expect(depth).not.toHaveBeenCalled();
    sceneDepth.dispose();
  });

  it('follows depth changes, including the first frame after a target reset', () => {
    const pass = new ContactShadows(new THREE.Scene(), new THREE.PerspectiveCamera());
    const before = new THREE.DepthTexture(1920, 1080);
    const after = new THREE.DepthTexture(1365, 767);
    expect(pass.enabled).toBe(false);
    for (const depth of [before, after]) {
      pass.prepare(null);
      expect(pass.enabled).toBe(false);
      pass.setSize(depth.image.width!, depth.image.height!);
      pass.prepare(depth);
      expect(pass.enabled).toBe(true);
      expect(pass.needsSwap).toBe(false);
      expect(pass.gtaoMaterial.uniforms.tDepth!.value).toBe(depth);
      expect(pass.gtaoMaterial.defines.NORMAL_VECTOR_TYPE).toBe(0);
      expect(pass.gtaoMaterial.uniforms.tNormal!.value).toBeUndefined();
      expect(pass.texture).toBe(pass.pdRenderTarget.texture);
      for (const target of [pass.gtaoRenderTarget, pass.pdRenderTarget]) {
        expect(target.width).toBe(Math.ceil(depth.image.width! / 2));
        expect(target.height).toBe(Math.ceil(depth.image.height! / 2));
      }
    }
    pass.dispose();
    before.dispose();
    after.dispose();
  });

  it.each([false, true])('only draws two screen quads, leaving the scene untouched even during the pass (error=%s)', fail => {
    const scene = new THREE.Scene();
    const background = scene.background = new THREE.Color(0x123456);
    const override = scene.overrideMaterial = new THREE.MeshBasicMaterial();
    const glass = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false });
    const points = new THREE.PointsMaterial();
    const geometry = new THREE.BoxGeometry(400, 1, 4);
    scene.add(new THREE.Mesh(geometry, glass), new THREE.Points(geometry, points), new THREE.InstancedMesh(geometry, override, 2));
    const walk = vi.spyOn(scene, 'traverse');
    const pass = new ContactShadows(scene, new THREE.PerspectiveCamera());
    const buffer = new THREE.WebGLRenderTarget(32, 32, { depthTexture: new THREE.DepthTexture(32, 32) });
    pass.prepare(buffer.depthTexture);
    const draws: THREE.Material[] = [];
    const renderer = {
      shadowMap: { autoUpdate: true },
      getClearColor: (c: THREE.Color) => c,
      getClearAlpha: () => 1,
      setClearColor: () => {},
      setClearAlpha: () => {},
      setRenderTarget: () => {},
      clear: () => {},
      render: (mesh: THREE.Mesh<THREE.BufferGeometry, THREE.Material>) => {
        expect(mesh.isMesh).toBe(true);
        expect(scene.background).toBe(background);
        expect(scene.overrideMaterial).toBe(override);
        expect(renderer.shadowMap.autoUpdate).toBe(true);
        draws.push(mesh.material);
        if (fail) throw new Error('context unavailable');
      },
    } as unknown as THREE.WebGLRenderer;
    if (fail) expect(() => pass.render(renderer, buffer, buffer, 0, false)).toThrow('context unavailable');
    else pass.render(renderer, buffer, buffer, 0, false);
    expect(draws).toEqual(fail ? [pass.gtaoMaterial] : [pass.gtaoMaterial, pass.pdMaterial]);
    expect(walk).not.toHaveBeenCalled();
    expect(scene.background).toBe(background);
    expect(scene.overrideMaterial).toBe(override);
    expect(renderer.shadowMap.autoUpdate).toBe(true);
    expect(scene.children.every(o => o.visible)).toBe(true);
    pass.dispose();
    buffer.dispose();
    override.dispose();
    glass.dispose();
    points.dispose();
    geometry.dispose();
  });
});
