import { thyroidDisease, type DiseaseModel } from './layers/L5ThyroidTumor';
import { Group } from 'three';
import { Shapes, type LayerId, type Paint } from './layers/shapes';
import { body } from './layers/L1BodyShell';
import { skeleton } from './layers/L2Skeleton';
import { organs } from './layers/L3Organs';
import { vessels } from './layers/L4VascularNerves';

export interface AnatomyLayerProvider {
  load(paint: Paint): { group: Group; disease: DiseaseModel; handles: Record<LayerId, Pick<Shapes,'group'|'meshes'>> };
}
export class ProceduralAnatomyProvider implements AnatomyLayerProvider {
  load(paint: Paint) {
    const group = new Group();
    const make = (id: LayerId, build: (s: Shapes)=>void) => {
      const layer = new Shapes(id,paint);
      build(layer);
      group.add(layer.group);
      return layer;
    };
    const handles = { L1: make('L1',body), L2: make('L2',skeleton), L3: make('L3',organs),
      L4: make('L4',vessels), L5: new Shapes('L5',paint) };
    group.add(handles.L5.group);
    const disease = thyroidDisease(handles.L5, handles, paint);
    return { group, handles, disease };
  }
}
