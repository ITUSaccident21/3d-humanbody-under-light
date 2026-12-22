import * as T from 'three';
import { cardiacDeformVertexChunk } from './cardiacDeformChunk';
import type { createUniforms } from './commonUniforms';

export interface StencilSourceEntry {
  mesh: T.Mesh;
  color: number;
  dynMask?: number;
}

// Ref: [VIO04]/[PRE13], literature/02_medical_visualization/NOTES_Medical_Visualization_Rendering.md §6.
// Three-pass stencil capping: for a watertight wall shell (such as SIO myocardium 11007),
// back-face increment + front-face decrement fills ONLY the solid wall thickness while keeping
// internal hollow heart chambers (stencil == 0) completely open and readable.
// Shares exact `sampleCardiacDisp` with lightingShaders.ts & ClippedDepth so stencil caps track 3D dynamic contraction 1:1.
export function stencilCaps(scene: T.Scene, shared: ReturnType<typeof createUniforms>) {
  const clip = shared.uClipPlane;
  const root = new T.Group();
  scene.add(root);
  const planeGeo = new T.PlaneGeometry(4, 4);
  const plane = new T.Plane();
  const bounds = new T.Box3();
  const z = new T.Vector3(0, 0, 1);

  function counter(side: T.Side, op: T.StencilOp, dynMask: number) {
    return new T.ShaderMaterial({
      side,
      colorWrite: false,
      depthWrite: false,
      depthTest: false,
      stencilWrite: true,
      stencilFunc: T.AlwaysStencilFunc,
      stencilFail: op,
      stencilZFail: op,
      stencilZPass: op,
      uniforms: {
        plane: clip,
        uDynTex: shared.uDynTex,
        uDynBoundsMin: shared.uDynBoundsMin,
        uDynBoundsMax: shared.uDynBoundsMax,
        uDynMaxAbs: shared.uDynMaxAbs,
        uDynAmount: shared.uDynAmount,
        uDynMask: { value: dynMask },
      },
      vertexShader: `
        varying vec3 P;
        ${cardiacDeformVertexChunk}
        void main() {
          vec3 baseWorld = (modelMatrix * vec4(position, 1.0)).xyz;
          P = baseWorld + sampleCardiacDisp(baseWorld);
          gl_Position = projectionMatrix * viewMatrix * vec4(P, 1.0);
        }`,
      fragmentShader: 'uniform vec4 plane; varying vec3 P; void main(){if(dot(P,plane.xyz)+plane.w>0.) discard; gl_FragColor=vec4(0.);}',
    });
  }

  const counterPairs = new Map<number, { back: T.ShaderMaterial; front: T.ShaderMaterial }>();
  function getCounters(dynMask: number) {
    let pair = counterPairs.get(dynMask);
    if (!pair) {
      pair = {
        back: counter(T.BackSide, T.IncrementWrapStencilOp, dynMask),
        front: counter(T.FrontSide, T.DecrementWrapStencilOp, dynMask),
      };
      counterPairs.set(dynMask, pair);
    }
    return pair;
  }
  const entries: { source: T.Mesh; pass: T.Group; cap: T.Mesh<T.PlaneGeometry, T.ShaderMaterial> }[] = [];

  function reset() {
    entries.forEach((e) => e.cap.material.dispose());
    entries.length = 0;
    root.clear();
  }

  function addEntry(source: T.Mesh, color: number, dynMask = 0.0) {
    const pass = new T.Group();
    const baseOrder = 10 + entries.length * 3;
    const capTint = new T.Color(color).lerp(new T.Color(0x52181d), 0.18);
    const cap = new T.Mesh(
      planeGeo,
      new T.ShaderMaterial({
        side: T.DoubleSide,
        stencilWrite: true,
        stencilFunc: T.NotEqualStencilFunc,
        stencilRef: 0,
        blending: T.CustomBlending,
        blendSrc: T.SrcAlphaFactor,
        blendDst: T.OneMinusSrcAlphaFactor,
        uniforms: {
          tint: { value: capTint },
          alpha: { value: 1 },
        },
        vertexShader: 'varying vec2 p; void main(){p=position.xy; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
        fragmentShader: `uniform vec3 tint; uniform float alpha; varying vec2 p;
          void main(){float grain=sin(p.x*1700.+1.4*sin(p.y*820.))*cos(p.y*1380.);
          gl_FragColor=vec4(tint*(.96+.035*grain),alpha);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          }`,
      }),
    );
    const { back, front } = getCounters(dynMask);
    const rear = new T.Mesh(source.geometry, back);
    const fore = new T.Mesh(source.geometry, front);
    rear.matrixAutoUpdate = fore.matrixAutoUpdate = false;
    rear.renderOrder = baseOrder;
    fore.renderOrder = baseOrder + 1;
    cap.renderOrder = baseOrder + 2;
    cap.onAfterRender = (renderer) => renderer.clearStencil();
    pass.add(rear, fore, cap);
    root.add(pass);
    entries.push({ source, pass, cap });
  }

  return {
    rebuildFromEntries(sources: readonly StencilSourceEntry[]) {
      reset();
      for (const { mesh, color, dynMask } of sources) {
        if (mesh instanceof T.InstancedMesh) continue;
        addEntry(mesh, color, dynMask ?? 0.0);
      }
    },
    update(enabled: boolean, sioOpacity = 1) {
      root.visible = enabled;
      if (!enabled) return;
      plane.normal.set(clip.value.x, clip.value.y, clip.value.z);
      plane.constant = clip.value.w;
      for (const { source, pass, cap } of entries) {
        let ancestorsVisible = source.visible;
        let cur = source.parent;
        while (ancestorsVisible && cur) {
          ancestorsVisible = cur.visible;
          cur = cur.parent;
        }
        pass.visible = ancestorsVisible && sioOpacity > 0;
        if (!pass.visible) continue;
        source.updateWorldMatrix(true, false);
        if (!source.geometry.boundingBox) source.geometry.computeBoundingBox();
        bounds.copy(source.geometry.boundingBox!).applyMatrix4(source.matrixWorld);
        bounds.expandByScalar(0.015);
        pass.visible = bounds.intersectsPlane(plane);
        if (!pass.visible) continue;
        for (const proxy of [pass.children[0], pass.children[1]]) {
          proxy.matrix.copy(source.matrixWorld);
          proxy.matrixWorldNeedsUpdate = true;
        }
        plane.coplanarPoint(cap.position);
        cap.quaternion.setFromUnitVectors(z, plane.normal);
        cap.material.uniforms.alpha.value = sioOpacity;
        cap.material.depthWrite = sioOpacity >= 1;
      }
    },
    dispose() {
      reset();
      planeGeo.dispose();
      counterPairs.forEach(({ back, front }) => {
        back.dispose();
        front.dispose();
      });
      counterPairs.clear();
      root.removeFromParent();
    },
  };
}
