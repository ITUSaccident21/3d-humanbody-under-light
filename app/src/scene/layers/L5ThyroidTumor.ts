import { Box3, Sphere, CatmullRomCurve3, InstancedMesh, Matrix4, Mesh, SphereGeometry, Vector3 } from 'three';
import { exampleDiameter, type Tnm, type Effects } from '../../config/tnmPresets';
import type { LayerId, Paint, Shapes } from './shapes';

type Point = [number,number,number];
type Handles=Record<LayerId,Pick<Shapes,'group'|'meshes'>>;
export interface DiseaseModel {
  rebind(handles:Handles):void;
  apply(tnm: Tnm, effects: Effects, visible: boolean): void;
  pose(time: number): void;
}

// Ref: [AMI17] SPEC_Thyroid_Cancer_FMA_TNM_Complications.md §§1–3.
// Ref: [LI24] NOTES_Anatomy_FMA_TNM_Standards.md §3 (shape reference).
// Coordinates, lobulation, amplitudes and timing are illustrative display choices.
export function thyroidDisease(layer: Shapes, handles: Handles, paint: Paint): DiseaseModel {
  const alert = 0xef434e;
  function register(mesh: Mesh, color: number, nameVi: string, nameEn: string, description: string, siteFmaId: string|null) {
    mesh.name = nameEn;
    mesh.userData = { layerId:'L5', isPathology:true, nameVi, nameEn, description, fmaId:null, siteFmaId };
    layer.group.add(mesh);
    layer.meshes.push({mesh,color});
  }
  function lesion(name: string, en: string, desc: string, site: string|null, at: Point, scale: Point, color=alert) {
    const mesh = new Mesh(new SphereGeometry(1,24,18),paint('L5',color));
    mesh.position.set(...at);
    mesh.scale.set(...scale);
    register(mesh,color,name,en,desc,site);
    return mesh;
  }
  const tumor = lesion('Khối u thùy phải','Primary thyroid tumor','Khối u nguyên phát bờ phân thùy','FMA:9603',[-.021,.547,.014],[1,1,1]);
  const vertices = tumor.geometry.attributes.position;
  for(let i=0;i<vertices.count;i++) {
    const x=vertices.getX(i), y=vertices.getY(i), z=vertices.getZ(i);
    const r=1+.13*Math.sin(5*x+2*z)*Math.cos(5*y-3*z)+.055*Math.cos(9*z+3*x);
    vertices.setXYZ(i,x*r,y*r,z*r);
  }
  tumor.geometry.computeVertexNormals();
  tumor.geometry.computeBoundingBox();
  const height=tumor.geometry.boundingBox!.getSize(new Vector3()).y;
  const extension = (vi:string,en:string,site:string,a:Point,b:Point,r:number) => {
    const dir=new Vector3(...b).sub(new Vector3(...a));
    const m=lesion(vi,en,vi,site,a,[r,dir.length()/2+r,r]);
    m.position.addScaledVector(dir,.5);
    m.quaternion.setFromUnitVectors(new Vector3(0,1,0),dir.normalize());
    return m;
  };
  const origin:Point=[-.021,.547,.014];
  const strap=extension('Lan ra trước tới cơ dưới móng','Anterior extension','FMA:9603',origin,[-.025,.545,.043],.006);
  const nerve=extension('Xâm lấn RLN phải','Right RLN invasion','FMA:6246',origin,[-.013,.542,-.002],.0045);
  const posterior=extension('Lan sát thực quản','Esophageal extension','FMA:7131',origin,[0,.54,-.015],.007);
  const cuff=Array.from({length:10},(_,i)=>{
    const angle=i*.61;
    return lesion('Bao bọc động mạch cảnh phải','Carotid encasement','Mô u quanh động mạch cảnh phải','FMA:3939',
      [-.039+.006*Math.cos(angle),.549,.006+.006*Math.sin(angle)],[.004,.010,.004]);
  });
  const central=[.455,.49,.518].map(y=>lesion('Hạch trung tâm VI–VII','Central cervical node','Hạch trung tâm phì đại cạnh khí quản',null,[-.016,y,.01],[.006,.009,.006]));
  const lateral=[.48,.51,.55,.586,.612].map(y=>lesion('Hạch cổ bên II–V','Lateral cervical node','Chuỗi hạch phì đại dọc tĩnh mạch cảnh',null,[-.051,y,.004],[.007,.009,.006]));
  const nodules=[[-.078,.335,.045],[.084,.361,.042],[.103,.31,.038]].map(([x,y,z])=>
    lesion('Nốt di căn phổi','Pulmonary nodule','Ổ di căn trong nhu mô phổi','FMA:7195',[x,y,z],[.009,.009,.009]));
  const bone=lesion('Ổ di căn đốt sống ngực','Vertebral metastasis','Ổ di căn xương trục','FMA:9139',[0,.334,-.034],[.012,.008,.012]);
  const rib=lesion('Ổ di căn xương sườn','Rib metastasis','Ổ di căn xương trục','FMA:7574',[-.143,.373,.004],[.009,.006,.007]);
  const path=new CatmullRomCurve3([[-.049,.55,.003],[-.041,.479,.003],[-.032,.438,0],[-.042,.393,.018],
    [-.024,.338,.023],[-.018,.306,.03],[.003,.356,.039],[.005,.389,.024],[-.047,.381,.006],[-.082,.373,-.004]].map(([x,y,z])=>new Vector3(x,y,z)));
  const cells=new InstancedMesh(new SphereGeometry(.0028,10,8),paint('L5',0xffcf6c),14);
  register(cells,0xffcf6c,'Cụm tế bào u','Circulating tumor cells','Di căn đường máu tới tuần hoàn phổi',null);
  cells.frustumCulled=false;
  const matrix=new Matrix4(), point=new Vector3();
  const matching=(shapes:Pick<Shapes,'meshes'>, id:string)=>shapes.meshes.filter(h=>h.mesh.userData.fmaId===id);
  const bounds=(mesh:Mesh)=>new Box3().setFromObject(mesh,true);
  function anatomyBounds(handles:Handles) {
    const boxes=new Map<string,Box3>();
    for(const id of ['L2','L3','L4'] as const) for(const {mesh} of handles[id].meshes) {
      const key=mesh.userData.fmaId, extent=bounds(mesh);
      const include=(k:string)=>boxes.set(k,(boxes.get(k) ?? new Box3()).union(extent));
      include(key);
      if(extent.max.x<0) include(key+'/right');
      if(extent.min.x>0) include(key+'/left');
    }
    return boxes;
  }
  // Keep only numeric rest bounds of the MVP. No replaced geometry is retained.
  const reference=anatomyBounds(handles);
  const resting=new Map([...central,...lateral,...nodules,...cuff,bone,rib].map(m=>[m,m.position.clone()]));
  const route=path.points.map(p=>p.clone());
  let moving=bindMotion(handles.L3), airway=bindAirway(handles.L3);
  function bindMotion(organs:Handles['L3']) {
    return [...matching(organs,'FMA:7195'),...matching(organs,'FMA:7088')]
      .map(({mesh})=>({mesh,base:mesh.scale.clone()}));
  }
  function bindAirway(organs:Handles['L3']) {
    return matching(organs,'FMA:7394').map(({mesh})=>({mesh,original:mesh.geometry.attributes.position.clone()}));
  }
  function bindNerve(vessels:Handles['L4']) {
    const nerves=matching(vessels,'FMA:6246').map(handle=>({handle,x:bounds(handle.mesh).getCenter(new Vector3()).x}));
    return nerves.filter(n=>n.x<0).map(({handle})=>({handle,color:handle.color}));
  }
  let rightNerves=bindNerve(handles.L4);
  let diameter=.008, lastTime=0, compressed=false;
  const airwayCenter=new Vector3(0,.54,.012);
  function rebind(current:Handles) {
    for(const {mesh,base} of moving) mesh.scale.copy(base);
    if(compressed) deformAirway(false);
    for(const {handle,color} of rightNerves) handle.color=color;
    const active=anatomyBounds(current);
    // Transfer atlas landmarks in normalized FMA bounds, including bilateral structures.
    // All provider geometry uses the same aligned metre coordinate system.
    function anchor(id:string, from:Vector3) {
      const side=id+(from.x<0?'/right':'/left');
      const key=from.x!==0 && reference.has(side) && active.has(side)?side:id;
      const a=reference.get(key), b=active.get(key);
      if(!a || !b || a.equals(b)) return from.clone();
      const size=a.getSize(new Vector3()), target=b.getSize(new Vector3());
      const p=from.clone().sub(a.min);
      for(const axis of ['x','y','z'] as const) p[axis]=size[axis]>1e-8?p[axis]/size[axis]:.5;
      return p.multiply(target).add(b.min);
    }
    // Locate a transverse section of a curved neck structure at the registered height.
    // Using a local section keeps the RLN tip and carotid cuff on the winding vessel.
    function section(layer:'L3'|'L4', id:string, from:Vector3) {
      const center=anchor(id,from);
      if(reference.get(id)?.equals(active.get(id) ?? new Box3())) return {center,radius:0};
      const slice=new Box3(), v=new Vector3();
      let closest=Infinity;
      const targets=matching(current[layer],id).filter(({mesh})=>
        from.x>=0 || bounds(mesh).min.x<0);
      for(const {mesh} of targets) {
        const pos=mesh.geometry.attributes.position;
        for(let i=0;i<pos.count;i++) {
          v.fromBufferAttribute(pos,i).applyMatrix4(mesh.matrixWorld);
          if(from.x<0 && v.x>0) continue;
          closest=Math.min(closest,Math.abs(v.y-center.y));
        }
      }
      for(const {mesh} of targets) {
        const pos=mesh.geometry.attributes.position;
        for(let i=0;i<pos.count;i++) {
          v.fromBufferAttribute(pos,i).applyMatrix4(mesh.matrixWorld);
          if((from.x>=0 || v.x<=0) && Math.abs(v.y-center.y)<=closest+.002) slice.expandByPoint(v);
        }
      }
      if(slice.isEmpty()) return {center,radius:0};
      center.x=(slice.min.x+slice.max.x)/2;
      center.z=(slice.min.z+slice.max.z)/2;
      return {center,radius:(slice.max.x-slice.min.x)/2};
    }
    tumor.position.copy(anchor('FMA:9603',new Vector3(...origin)));
    for(const [mesh,id,end] of [
      [strap,'FMA:9603',[-.025,.545,.043]], [nerve,'FMA:6246',[-.013,.542,-.002]],
      [posterior,'FMA:7131',[0,.54,-.015]]
    ] as const) {
      const target=new Vector3(...end);
      const dest=mesh===strap?anchor(id,target):section(mesh===nerve?'L4':'L3',id,target).center;
      const dir=dest.clone().sub(tumor.position);
      mesh.position.copy(tumor.position).lerp(dest,.5);
      mesh.scale.y=dir.length()/2+mesh.scale.x;
      if(dir.lengthSq()>0) mesh.quaternion.setFromUnitVectors(new Vector3(0,1,0),dir.normalize());
    }
    for(const [meshes,id] of [[central,'FMA:7394'],[lateral,'FMA:4724'],[cuff,'FMA:3939'],
      [nodules,'FMA:7195'],[[bone],'FMA:9139'],[[rib],'FMA:7574']] as const) {
      for(const m of meshes) m.position.copy(anchor(id,resting.get(m)!));
    }
    const carotid=section('L4','FMA:3939',new Vector3(-.039,.549,.006));
    if(carotid.radius>0) cuff.forEach((m,i)=>m.position.copy(carotid.center).add(
      new Vector3(Math.cos(i*.61),0,Math.sin(i*.61)).multiplyScalar(carotid.radius+.0012)));
    // Individual vertebrae and curved ribs occupy only part of the aggregate bone bounds.
    for(const [m,id] of [[rib,'FMA:7574'],[bone,'FMA:9139']] as const) {
      if(reference.get(id)?.equals(active.get(id) ?? new Box3())) continue;
      let nearest=Infinity; const vertex=new Vector3(), contact=m.position.clone();
      for(const {mesh} of matching(current.L2,id)) {
        const pos=mesh.geometry.attributes.position;
        for(let i=0;i<pos.count;i++) {
          vertex.fromBufferAttribute(pos,i).applyMatrix4(mesh.matrixWorld);
          const d=vertex.distanceToSquared(m.position);
          if(d<nearest){nearest=d;contact.copy(vertex);}
        }
      }
      m.position.copy(contact);
    }
    route.forEach((p,i)=>path.points[i].copy(anchor(i<3?'FMA:4724':i<5?'FMA:4720':i===5?'FMA:7088':'FMA:66326',p)));
    path.updateArcLengths();
    cells.boundingSphere=new Sphere().setFromPoints(path.getPoints(120));
    cells.boundingSphere.radius+=.0028;
    airwayCenter.copy(section('L3','FMA:7394',new Vector3(0,.54,.012)).center);
    moving=bindMotion(current.L3);
    airway=bindAirway(current.L3);
    rightNerves=bindNerve(current.L4);
    compressed=false;
  }
  function pose(time:number) {
    lastTime=time;
    const pulse=1+.012*Math.sin(time*2);
    tumor.scale.set(.40,.99,.39).multiplyScalar(diameter/height*pulse);
    for(const {mesh,base} of moving) {
      const lung=mesh.userData.fmaId==='FMA:7195';
      mesh.scale.copy(base).multiplyScalar(1+(lung?.025:.042)*Math.sin(time*(lung?1.6:7)));
    }
    if(cells.visible) {
      for(let i=0;i<cells.count;i++) {
        path.getPointAt((time*.14+i/cells.count)%1,point);
        cells.setMatrixAt(i,matrix.makeTranslation(point.x,point.y,point.z));
      }
      cells.instanceMatrix.needsUpdate=true;
    }
  }
  function deformAirway(compress:boolean) {
      for(const {mesh,original} of airway) {
        const pos=mesh.geometry.attributes.position;
        for(let i=0;i<pos.count;i++) {
          const y=original.getY(i), x=original.getX(i);
          const weight=compress?Math.exp(-(((y-airwayCenter.y)/.022)**2)):0;
          pos.setX(i,x-(x-airwayCenter.x)*.52*weight+.009*weight);
        }
        pos.needsUpdate=true;
        mesh.geometry.computeVertexNormals();
        mesh.geometry.computeBoundingSphere();
        mesh.geometry.computeBoundingBox();
      }
  }
  return {pose,rebind,apply({t,n},effects,visible) {
    diameter=exampleDiameter[t];
    strap.visible=t==='T3b'||t==='T4a'||t==='T4b';
    nerve.visible=effects.rlnInvasion;
    posterior.visible=effects.carotidEsophagealInvasion;
    cuff.forEach(m=>m.visible=posterior.visible && t!=='T4a');
    central.forEach(m=>m.visible=effects.lymphNodeMetastasis);
    lateral.forEach(m=>m.visible=effects.lymphNodeMetastasis && n!=='N1a');
    for(const m of [...nodules,bone,rib,cells]) m.visible=effects.distantMetastasis;
    for(const {handle,color} of rightNerves) {
      handle.color=visible && nerve.visible ? alert : color;
      handle.mesh.material=paint('L4',handle.color);
    }
    const compress=visible && effects.trachealCompression;
    if(compressed!==compress) {
      compressed=compress;
      deformAirway(compress);
    }
    pose(lastTime);
  }};
}
