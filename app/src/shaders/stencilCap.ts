import * as T from 'three';
import type { Shapes, LayerId } from '../scene/layers/shapes';

const solids = new Set(['FMA:9603','FMA:13890','FMA:7195','FMA:7088','FMA:7197','FMA:7148']);
// Ref: [VIO04]/[PRE13], literature/02_medical_visualization/NOTES_Medical_Visualization_Rendering.md §6.
export function stencilCaps(scene:T.Scene, clip:{value:T.Vector4}) {
  const root=new T.Group();
  scene.add(root);
  const planeGeo=new T.PlaneGeometry(4,4);
  const plane=new T.Plane(), bounds=new T.Box3(), z=new T.Vector3(0,0,1);
  function counter(side:T.Side, op:T.StencilOp) {
    return new T.ShaderMaterial({
      side, colorWrite:false, depthWrite:false, depthTest:false, stencilWrite:true,
      stencilFunc:T.AlwaysStencilFunc, stencilFail:op, stencilZFail:op, stencilZPass:op,
      uniforms:{plane:clip},
      vertexShader:'varying vec3 P; void main(){vec4 w=modelMatrix*vec4(position,1.); P=w.xyz; gl_Position=projectionMatrix*viewMatrix*w;}',
      fragmentShader:'uniform vec4 plane; varying vec3 P; void main(){if(dot(P,plane.xyz)+plane.w>0.) discard; gl_FragColor=vec4(0.);}'
    });
  }
  const back=counter(T.BackSide,T.IncrementWrapStencilOp), front=counter(T.FrontSide,T.DecrementWrapStencilOp);
  const entries: {source:T.Mesh; pass:T.Group; cap:T.Mesh<T.PlaneGeometry,T.ShaderMaterial>; id:LayerId}[]=[];
  function reset() {
    entries.forEach(e=>e.cap.material.dispose());
    entries.length=0; root.clear();
  }
  return {
    rebuild(handles:Record<LayerId,Pick<Shapes,'group'|'meshes'>>) {
      reset();
      for(const id of ['L2','L3','L5'] as const) for(const {mesh:source,color} of handles[id].meshes) {
        if((id==='L3' && !solids.has(source.userData.fmaId)) || source instanceof T.InstancedMesh) continue;
        const pass=new T.Group();
        pass.renderOrder=10+entries.length;
        const cap=new T.Mesh(planeGeo,new T.ShaderMaterial({
          side:T.DoubleSide, stencilWrite:true, stencilFunc:T.NotEqualStencilFunc, stencilRef:0,
          blending:T.CustomBlending,blendSrc:T.SrcAlphaFactor,blendDst:T.OneMinusSrcAlphaFactor,
          uniforms:{tint:{value:new T.Color(color).lerp(new T.Color(0xffdfbc),.22)},alpha:{value:1}},
          vertexShader:'varying vec2 p; void main(){p=position.xy; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
          fragmentShader:`uniform vec3 tint; uniform float alpha; varying vec2 p;
          void main(){float grain=sin(p.x*1700.+1.4*sin(p.y*820.))*cos(p.y*1380.);
          gl_FragColor=vec4(tint*(.96+.035*grain),alpha);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          }`,
        }));
        const rear=new T.Mesh(source.geometry,back), fore=new T.Mesh(source.geometry,front);
        rear.matrixAutoUpdate=fore.matrixAutoUpdate=false;
        rear.renderOrder=0; fore.renderOrder=1; cap.renderOrder=2;
        cap.onAfterRender=renderer=>renderer.clearStencil();
        pass.add(rear,fore,cap);root.add(pass);entries.push({source,pass,cap,id});
      }
    },
    update(enabled:boolean, preserve:boolean, opacity:Record<LayerId,number>) {
      root.visible=enabled;
      if(!enabled)return;
      plane.normal.set(clip.value.x,clip.value.y,clip.value.z);plane.constant=clip.value.w;
      for(const {source,pass,cap,id} of entries) {
        pass.visible=source.visible && !!source.parent?.visible && opacity[id]>0 && !(id==='L5' && preserve);
        if(!pass.visible)continue;
        source.updateWorldMatrix(true,false);
        if(!source.geometry.boundingBox)source.geometry.computeBoundingBox();
        bounds.copy(source.geometry.boundingBox!).applyMatrix4(source.matrixWorld);
        pass.visible=bounds.intersectsPlane(plane);
        if(!pass.visible)continue;
        for(const proxy of [pass.children[0],pass.children[1]]) {
          proxy.matrix.copy(source.matrixWorld); proxy.matrixWorldNeedsUpdate=true;
        }
        plane.coplanarPoint(cap.position);
        cap.quaternion.setFromUnitVectors(z,plane.normal);
        cap.material.uniforms.alpha.value=opacity[id];
        cap.material.depthWrite=opacity[id]>=1;
      }
    },
    dispose(){reset();planeGeo.dispose();back.dispose();front.dispose();root.removeFromParent();}
  };
}
