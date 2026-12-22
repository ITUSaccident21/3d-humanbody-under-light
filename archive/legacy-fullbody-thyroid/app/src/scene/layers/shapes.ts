import { Group, Mesh, SphereGeometry, TubeGeometry, CatmullRomCurve3, Vector3, type Material, type BufferGeometry } from 'three';
import { ANATOMY_METADATA } from '../../config/anatomyMetadata';

export const layerIds = ['L1','L2','L3','L4','L5'] as const;
export type LayerId = typeof layerIds[number];
type Term = keyof typeof ANATOMY_METADATA;
type Point = [number, number, number];
export type Paint = (layer: LayerId, color: number) => Material;

// Ref: [ROS03] SPEC_Thyroid_Cancer_FMA_TNM_Complications.md §1.3.
// Positions are illustration coordinates in metres, +Z anterior.
export class Shapes {
  readonly group = new Group();
  readonly meshes: {mesh: Mesh, color: number}[] = [];
  constructor(readonly id: LayerId, private paint: Paint) { this.group.name = id; }
  private mesh(term: Term, color: number, geometry: BufferGeometry) {
    const mesh = new Mesh(geometry, this.paint(this.id, color));
    mesh.userData = { layerId: this.id, ...ANATOMY_METADATA[term], isPathology: false };
    mesh.name = mesh.userData.nameEn;
    this.group.add(mesh);
    this.meshes.push({mesh, color});
    return mesh;
  }
  oval(term: Term, color: number, at: Point, size: Point) {
    const m = this.mesh(term, color, new SphereGeometry(1, 24, 16));
    m.position.set(...at);
    m.scale.set(...size);
    return m;
  }
  limb(term: Term, color: number, a: Point, b: Point, radius: number) {
    const start = new Vector3(...a), end = new Vector3(...b);
    const delta = end.clone().sub(start);
    const m = this.oval(term,color,[0,0,0],[radius,delta.length()/2 + radius*0.35,radius]);
    m.position.addVectors(start,end).multiplyScalar(0.5);
    m.quaternion.setFromUnitVectors(new Vector3(0,1,0),delta.normalize());
  }
  tube(term: Term, color: number, radius: number, points: Point[]) {
    const path = new CatmullRomCurve3(points.map(p=>new Vector3(...p)));
    this.mesh(term,color,new TubeGeometry(path,32,radius,10,false));
  }
}
