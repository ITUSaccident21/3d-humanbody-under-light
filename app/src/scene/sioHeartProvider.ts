import * as THREE from 'three';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

export type SioNodeRole = 'wall' | 'envelope' | 'vessel';

export interface SioNodeManifestEntry {
  readonly sio_name: string;
  readonly sio_label_ids: readonly number[];
  readonly role: SioNodeRole;
  readonly fma_id_verified_in_literature: string | null;
  readonly full_volume_voxels: number;
  readonly roi_voxels_after_cc_filter: number;
  readonly intentional_roi_cut_planes: readonly { axis: string; side: string; voxel_coord: number }[];
}

export interface SioHeartManifest {
  readonly assembly_id: string;
  readonly provenance: string;
  readonly frame_id: string;
  readonly source_doi: string;
  readonly license: string;
  readonly glb_url: string;
  readonly glb_bytes: number;
  readonly glb_sha256: string;
  readonly slices_meta_url: string;
  readonly nodes: Record<string, SioNodeManifestEntry>;
}

export interface SioHeartMeshEntry {
  readonly nodeKey: string;
  readonly mesh: THREE.Mesh;
  readonly color: number;
  readonly role: SioNodeRole;
  readonly meta: SioNodeManifestEntry;
}

export interface SioHeartClusterAsset {
  readonly manifest: SioHeartManifest;
  readonly group: THREE.Group;
  readonly entries: readonly SioHeartMeshEntry[];
  readonly bounds: THREE.Box3;
  readonly heartCenter: THREE.Vector3;
  readonly totalTriangles: number;
  readonly loadTimeMs: number;
}

const NODE_VI_LABELS: Record<string, string> = {
  myocardium: 'Cơ tim (Myocardium — SIO 11007)',
  pericardium: 'Màng ngoài tim (Pericardium — SIO 11009)',
  ascending_aorta: 'Động mạch chủ lên (SIO 511)',
  arch_of_aorta: 'Quai động mạch chủ (SIO 512)',
  descending_aorta: 'Động mạch chủ xuống (SIO 513)',
  pulmonary_trunk: 'Thân động mạch phổi (SIO 11015)',
  pulmonary_arteries: 'Động mạch phổi (SIO 2007/2017/2032)',
  pulmonary_veins: 'Tĩnh mạch phổi (SIO 2021/2030)',
  superior_vena_cava: 'Tĩnh mạch chủ trên (SIO 510/11011)',
  inferior_vena_cava: 'Tĩnh mạch chủ dưới (SIO 4018..11013)',
};

const DEFAULT_COLORS: Record<string, number> = {
  myocardium: 0x9e343c,
  pericardium: 0xc8b4a4,
  ascending_aorta: 0xb52d30,
  arch_of_aorta: 0xba3134,
  descending_aorta: 0xb02a2d,
  pulmonary_trunk: 0x3f6ca1,
  pulmonary_arteries: 0x4574ab,
  pulmonary_veins: 0xb84a4f,
  superior_vena_cava: 0x396296,
  inferior_vena_cava: 0x345b8f,
};

function extractColor(_material: THREE.Material | THREE.Material[], fallback: number): number {
  return fallback;
}

/**
 * Loads the QA-verified SIO Visible Human Male heart cluster DRACO GLB strictly preserving
 * its SIO-VHM-MASTER-YUP-METRIC-V1 world coordinates (zero per-mesh recentering) so every node
 * matches the 1 mm Frozen CT / Cryosection RGB Slice Pack 1:1.
 * Ref: [ROS03] FMA (only FMA IDs verified in literature/03_anatomy_oncology/SPEC_Thyroid_Cancer_FMA_TNM_Complications.md).
 */
export async function loadSioHeartCluster(
  createMaterial: (color: number, role: SioNodeRole) => THREE.Material,
  depthMaterial: THREE.Material,
  manifestUrl = '/assets/sio/heart_sio_manifest.json',
): Promise<SioHeartClusterAsset> {
  const t0 = performance.now();
  const res = await fetch(manifestUrl, { cache: 'no-cache' });
  if (!res.ok) {
    throw new Error(`Không thể tải manifest cụm tim SIO từ ${manifestUrl} (HTTP ${res.status}).`);
  }
  const manifest = (await res.json()) as SioHeartManifest;

  const dracoLoader = new DRACOLoader();
  dracoLoader.setDecoderPath('/draco/');
  const gltfLoader = new GLTFLoader();
  gltfLoader.setDRACOLoader(dracoLoader);

  const group = new THREE.Group();
  group.name = 'SIO_Heart_Cluster';
  const entries: SioHeartMeshEntry[] = [];
  let totalTriangles = 0;

  try {
    const gltf = await gltfLoader.loadAsync(manifest.glb_url);
    gltf.scene.updateMatrixWorld(true);

    gltf.scene.traverse((child) => {
      if (!(child instanceof THREE.Mesh)) return;
      const nodeKey = child.name.split('.')[0];
      const meta = manifest.nodes[nodeKey];
      if (!meta) return;

      // Bake world transform into geometry while keeping SIO Master origin (0,0,0) untouched!
      const geometry = child.geometry.clone();
      geometry.applyMatrix4(child.matrixWorld);
      if (!geometry.attributes.normal) geometry.computeVertexNormals();
      geometry.computeBoundingBox();
      geometry.computeBoundingSphere();

      const fallback = DEFAULT_COLORS[nodeKey] ?? 0xb53d3d;
      const color = extractColor(child.material, fallback);
      const mesh = new THREE.Mesh(geometry, createMaterial(color, meta.role));
      mesh.name = nodeKey;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.customDepthMaterial = depthMaterial;

      const cutsNote = meta.intentional_roi_cut_planes.length
        ? ` Cắt chủ ý tại biên ROI (${meta.intentional_roi_cut_planes.map((c) => `${c.axis}_${c.side}=${c.voxel_coord}`).join(', ')}).`
        : '';
      mesh.userData = {
        layerId: meta.role === 'wall' ? 'L3' : 'L4',
        isSioHeart: true,
        sioNodeKey: nodeKey,
        sioRole: meta.role,
        sioLabelIds: meta.sio_label_ids,
        fmaId: meta.fma_id_verified_in_literature,
        siteFmaId: null,
        nameVi: NODE_VI_LABELS[nodeKey] ?? meta.sio_name,
        nameEn: meta.sio_name,
        descriptionVi: `Cụm tim SIO Visible Human Male (DOI ${manifest.source_doi}, ${manifest.license}) · Nhãn 16-bit: [${meta.sio_label_ids.join(', ')}] · Vai trò: ${meta.role} · ${meta.roi_voxels_after_cc_filter.toLocaleString('en-US')} voxel.${cutsNote}`,
        isPathology: false,
      };

      const triCount = geometry.index
        ? geometry.index.count / 3
        : geometry.attributes.position.count / 3;
      totalTriangles += Math.round(triCount);

      group.add(mesh);
      entries.push({ nodeKey, mesh, color, role: meta.role, meta });
    });
  } finally {
    dracoLoader.dispose();
  }

  const bounds = new THREE.Box3();
  const myoBounds = new THREE.Box3();
  for (const e of entries) {
    if (e.mesh.geometry.boundingBox) {
      bounds.union(e.mesh.geometry.boundingBox);
      if (e.nodeKey === 'myocardium') myoBounds.copy(e.mesh.geometry.boundingBox);
    }
  }
  const heartCenter = new THREE.Vector3();
  if (!myoBounds.isEmpty()) myoBounds.getCenter(heartCenter);
  else bounds.getCenter(heartCenter);

  return {
    manifest,
    group,
    entries,
    bounds,
    heartCenter,
    totalTriangles,
    loadTimeMs: Math.round(performance.now() - t0),
  };
}
