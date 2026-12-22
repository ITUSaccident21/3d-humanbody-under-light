import * as THREE from 'three';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { ANATOMY_METADATA, type AnatomyMetadata } from '../config/anatomyMetadata';
import type { LayerId, Paint, Shapes } from './layers/shapes';

type AnatomyTerm = keyof typeof ANATOMY_METADATA;
type GlbLayerId = Exclude<LayerId, 'L5'>;

export interface BundleConfig {
  readonly url: string;
  readonly offset?: readonly [number, number, number];
  readonly scale?: number;
}

export interface AssetManifest {
  readonly source: string;
  readonly offset?: readonly [number, number, number];
  readonly scale?: number;
  readonly bundle?: BundleConfig;
  readonly layers?: Partial<Record<GlbLayerId, string | readonly string[]>>;
}

export interface GlbLoadResult {
  readonly sourceLabel: string;
  readonly loadedLayers: GlbLayerId[];
}

// Ref: [ROS03], [MIT09], SPEC_Thyroid_Cancer_FMA_TNM_Complications.md §§1.1–1.2.
// Maps Terminologia Anatomica (TA2) / Z-Anatomy / BodyParts3D mesh names to verified FMA entries.
const TERM_MATCHERS: readonly [RegExp, AnatomyTerm, number][] = [
  [/parathyroid|parathyroidea/i, 'parathyroid', 0xe6bd59],
  [/thyroid.*gland|glandula.*thyroidea|^thyroid gland$/i, 'thyroid', 0xcf7162],
  [/thyroid.*cartilage|laryngeal.*cartilage|larynx|cricoid|epiglott/i, 'larynx', 0xe2bc96],
  [/recurrent.*laryngeal|laryngeus.*recurrens/i, 'recurrentLaryngealNerve', 0xffd568],
  [/trachea/i, 'trachea', 0xdcb6a1],
  [/esophag|oesophag/i, 'esophagus', 0xce9390],
  [/carotid/i, 'carotid', 0xc85651],
  [/jugular/i, 'jugular', 0x527cac],
  [/aort/i, 'arch', 0xc85651],
  [/cava/i, 'cava', 0x527cac],
  [/pulmonary.*arter|arteria.*pulmon|pulmonary trunk/i, 'pulmonaryArtery', 0x527cac],
  [/pulmonary.*vein|vena.*pulmon/i, 'pulmonaryVein', 0xc85651],
  [/heart|atrium|ventricle|papillary|myocard|pericard|valve|coronary/i, 'heart', 0xb65556],
  [/vein|vena|venous/i, 'jugular', 0x527cac],
  [/artery|arteria|arterial/i, 'carotid', 0xc85651],
  [/lung|pulmo|bronch/i, 'lungs', 0xdd979a],
  [/liver|hepar|hepatic|gallbladder|bile/i, 'liver', 0x994f43],
  [/stomach|gaster|colon|intestin|duodenum|jejunum|ileum|cecum|rectum|pancrea|spleen|kidney|renal/i, 'stomach', 0xe2a08c],
  [/skull|cranium|parietal|frontal|occipital|temporal|mandible|maxilla|sphenoid|ethmoid|zygomatic|nasal|palatine/i, 'skull', 0xe5ddc8],
  [/cervical|atlas|axis/i, 'cervical', 0xe5ddc8],
  [/thoracic/i, 'thoracic', 0xe5ddc8],
  [/lumbar|sacrum|coccyx/i, 'lumbar', 0xe5ddc8],
  [/sternum|manubrium|xiphoid/i, 'sternum', 0xe5ddc8],
  [/rib|costa/i, 'rib', 0xe5ddc8],
  [/pelvis|hip|ilium|ischium|pubis|coxae/i, 'hip', 0xe5ddc8],
  [/humerus|clavicle|scapula/i, 'humerus', 0xe5ddc8],
  [/radius/i, 'radius', 0xe5ddc8],
  [/ulna/i, 'ulna', 0xe5ddc8],
  [/femur|patella/i, 'femur', 0xe5ddc8],
  [/tibia/i, 'tibia', 0xe5ddc8],
  [/fibula/i, 'fibula', 0xe5ddc8],
  [/head|caput/i, 'head', 0x7bc6be],
  [/neck|collum|sternothyroid|sternohyoid|sternocleidomastoid|thyrohyoid|omohyoid|cricothyroid/i, 'neck', 0x7bc6be],
  [/trunk|torso|thorax|abdomen|pectoral|latissimus|rectus|oblique|trapezius|deltoid/i, 'trunk', 0x7bc6be],
];

const FALLBACK_BY_LAYER: Record<GlbLayerId, [AnatomyTerm, number]> = {
  L1: ['trunk', 0x7bc6be],
  L2: ['thoracic', 0xe5ddc8],
  L3: ['thyroid', 0xcf7162],
  L4: ['carotid', 0xc85651],
};

function getExtraType(obj: THREE.Object3D): string {
  let curr: THREE.Object3D | null = obj;
  while (curr) {
    if (typeof curr.userData?.type === 'string') return curr.userData.type.toLowerCase();
    curr = curr.parent;
  }
  return '';
}

function getDisplayName(obj: THREE.Object3D): string {
  const raw =
    typeof obj.userData?.name === 'string' && obj.userData.name.trim()
      ? obj.userData.name.trim()
      : obj.name.replace(/\.\d+$/, '').trim();
  return raw;
}

function resolveMetadata(
  meshName: string,
  layerId: GlbLayerId,
  displayName?: string,
): { meta: AnatomyMetadata; color: number } {
  for (const [pattern, term, color] of TERM_MATCHERS) {
    if (pattern.test(meshName)) {
      const base = ANATOMY_METADATA[term];
      if (displayName && displayName.toLowerCase() !== base.nameEn.toLowerCase()) {
        return {
          meta: {
            fmaId: base.fmaId,
            nameVi: `${base.nameVi} (${displayName})`,
            nameEn: displayName,
            descriptionVi: base.descriptionVi,
          },
          color,
        };
      }
      return { meta: base, color };
    }
  }
  const [fallbackTerm, fallbackColor] = FALLBACK_BY_LAYER[layerId];
  const base = ANATOMY_METADATA[fallbackTerm];
  if (displayName) {
    return {
      meta: {
        fmaId: base.fmaId,
        nameVi: displayName,
        nameEn: displayName,
        descriptionVi: `Cấu trúc giải phẫu Z-Anatomy (CC BY-SA) — thuộc nhóm ${base.nameVi}.`,
      },
      color: fallbackColor,
    };
  }
  return { meta: base, color: fallbackColor };
}

function extractBaseColor(material: THREE.Material | THREE.Material[], fallback: number, layerId: GlbLayerId): number {
  if (layerId === 'L1') return 0x86cfc6;
  const mat = Array.isArray(material) ? material[0] : material;
  if (mat && 'color' in mat && mat.color instanceof THREE.Color) {
    const hex = mat.color.getHex();
    if (hex !== 0xffffff && hex !== 0x000000) return hex;
  }
  return fallback;
}

function buildWrappedMesh(
  child: THREE.Mesh,
  layerId: GlbLayerId,
  paint: Paint,
  extraMatrix?: THREE.Matrix4,
): { mesh: THREE.Mesh; color: number } {
  const displayName = getDisplayName(child);
  const { meta, color: defaultColor } = resolveMetadata(displayName || child.name, layerId, displayName);
  const color = extractBaseColor(child.material, defaultColor, layerId);

  const geometry = child.geometry.clone();
  geometry.applyMatrix4(child.matrixWorld);
  if (extraMatrix) geometry.applyMatrix4(extraMatrix);
  if (!geometry.attributes.normal) geometry.computeVertexNormals();

  const mesh = new THREE.Mesh(geometry, paint(layerId, color));
  // Baked GLB coordinates need a local pivot for breathing and heartbeat.
  if (meta.fmaId === 'FMA:7195' || meta.fmaId === 'FMA:7088') {
    geometry.computeBoundingBox();
    geometry.boundingBox!.getCenter(mesh.position);
    geometry.translate(-mesh.position.x, -mesh.position.y, -mesh.position.z);
  }
  mesh.name = displayName || child.name || meta.nameEn;
  mesh.userData = { layerId, ...meta, isPathology: false };

  const source = Array.isArray(child.material) ? child.material[0] : child.material;
  if (source instanceof THREE.MeshStandardMaterial) {
    const maps: Record<string, THREE.Texture> = {};
    for (const [slot, attr, tex] of [
      ['normalMap', 'normalUv', source.normalMap],
      ['aoMap', 'aoUv', source.aoMap],
      ['thicknessMap', 'thickUv', source instanceof THREE.MeshPhysicalMaterial ? source.thicknessMap : null],
    ] as const) {
      if (!tex) continue;
      const uv = geometry.getAttribute(tex.channel ? 'uv' + tex.channel : 'uv');
      if (!uv) continue;
      geometry.setAttribute(attr, uv);
      maps[slot] = tex;
    }
    if (Object.keys(maps).length) mesh.userData.tissueMaps = maps;
  }
  mesh.renderOrder = layerId === 'L1' ? 2 : 0;
  return { mesh, color };
}

function makeAlignMatrix(offset?: readonly [number, number, number], scale = 1): THREE.Matrix4 | undefined {
  if (!offset && scale === 1) return undefined;
  const [ox, oy, oz] = offset ?? [0, 0, 0];
  return new THREE.Matrix4().makeTranslation(ox, oy, oz).multiply(new THREE.Matrix4().makeScale(scale, scale, scale));
}

function commitLayerMeshes(
  handle: Pick<Shapes, 'group' | 'meshes'>,
  collected: { mesh: THREE.Mesh; color: number }[],
  preserveFmaIds: readonly string[] = [],
) {
  const presentFma = new Set(collected.map((e) => String(e.mesh.userData.fmaId ?? '')));
  const keep = new Set(preserveFmaIds.filter((id) => !presentFma.has(id)));
  const preserved: { mesh: THREE.Mesh; color: number }[] = [];

  for (const entry of handle.meshes) {
    if (keep.has(String(entry.mesh.userData.fmaId ?? ''))) {
      preserved.push(entry);
    } else {
      entry.mesh.removeFromParent();
      entry.mesh.geometry.dispose();
    }
  }
  handle.meshes.length = 0;
  for (const entry of [...preserved, ...collected]) {
    if (!entry.mesh.parent) handle.group.add(entry.mesh);
    handle.meshes.push(entry);
  }
}

/**
 * Loads DRACO-compressed Z-Anatomy / BodyParts3D .glb assets declared in manifest.json
 * (combined bundle + single or multi-file per-layer .glb overrides)
 * and swaps them into AnatomyLayerProvider handles while preserving custom GLSL shaders.
 */
export async function loadGlbLayerOverrides(
  manifestUrl: string,
  handles: Record<LayerId, Pick<Shapes, 'group' | 'meshes'>>,
  paint: Paint,
  onLayerSwapped?: (layerId: GlbLayerId) => void,
  signal?: AbortSignal,
): Promise<GlbLoadResult> {
  let manifest: AssetManifest;
  try {
    const response = await fetch(manifestUrl, { cache: 'no-cache' });
    if (!response.ok) return { sourceLabel: 'Procedural (MVP)', loadedLayers: [] };
    manifest = (await response.json()) as AssetManifest;
  } catch {
    return { sourceLabel: 'Procedural (MVP)', loadedLayers: [] };
  }

  const entries = Object.entries(manifest.layers ?? {}) as [GlbLayerId, string | readonly string[]][];
  if (!manifest.bundle && entries.length === 0) {
    return { sourceLabel: manifest.source || 'Procedural (MVP)', loadedLayers: [] };
  }

  const dracoLoader = new DRACOLoader();
  dracoLoader.setDecoderPath('/draco/');
  const gltfLoader = new GLTFLoader();
  gltfLoader.setDRACOLoader(dracoLoader);

  const loadedLayers = new Set<GlbLayerId>();
  const defaultAlign = makeAlignMatrix(manifest.offset, manifest.scale ?? 1);

  try {
    // 1. Optional combined Z-Anatomy bundle (e.g., full-body real skeleton + muscular system)
    if (manifest.bundle?.url && !signal?.aborted) {
      const gltf = await gltfLoader.loadAsync(manifest.bundle.url);
      if (!signal?.aborted) {
        gltf.scene.updateMatrixWorld(true);
        const alignMatrix = makeAlignMatrix(manifest.bundle.offset ?? manifest.offset, manifest.bundle.scale ?? 1);

        const buckets: Record<GlbLayerId, { mesh: THREE.Mesh; color: number }[]> = {
          L1: [],
          L2: [],
          L3: [],
          L4: [],
        };

        gltf.scene.traverse((child) => {
          if (!(child instanceof THREE.Mesh)) return;
          const kind = getExtraType(child);
          let target: GlbLayerId | null = null;
          if (kind === 'muscle') target = 'L1';
          else if (kind === 'bone') target = 'L2';
          else if (/muscle/i.test(child.name)) target = 'L1';
          else if (/bone|rib|sternum|vertebra|cartilage|skull|femur|tibia|humerus/i.test(child.name)) target = 'L2';
          if (!target) return;
          buckets[target].push(buildWrappedMesh(child, target, paint, alignMatrix));
        });

        for (const layerId of ['L1', 'L2', 'L3', 'L4'] as const) {
          if (buckets[layerId].length === 0) continue;
          commitLayerMeshes(handles[layerId], buckets[layerId]);
          loadedLayers.add(layerId);
          onLayerSwapped?.(layerId);
        }
      }
    }

    // 2. Per-layer .glb overrides (single URL or array of system GLBs per layer)
    for (const [layerId, urlsOrOne] of entries) {
      if (signal?.aborted) break;
      if (!urlsOrOne || !handles[layerId]) continue;
      const urls = typeof urlsOrOne === 'string' ? [urlsOrOne] : urlsOrOne;
      const collected: { mesh: THREE.Mesh; color: number }[] = [];

      for (const url of urls) {
        if (signal?.aborted || !url) break;
        const gltf = await gltfLoader.loadAsync(url);
        if (signal?.aborted) break;
        gltf.scene.updateMatrixWorld(true);
        gltf.scene.traverse((child) => {
          if (!(child instanceof THREE.Mesh)) return;
          collected.push(buildWrappedMesh(child, layerId, paint, defaultAlign));
        });
      }

      if (!collected.length) continue;
      // Preserve procedural Trachea (FMA:7394) / Parathyroid (FMA:13890) in L3 and RLN (FMA:6246) in L4 if absent in GLB
      const preserve =
        layerId === 'L3'
          ? ['FMA:7394', 'FMA:13890']
          : layerId === 'L4'
            ? ['FMA:6246']
            : [];
      commitLayerMeshes(handles[layerId], collected, preserve);
      loadedLayers.add(layerId);
      onLayerSwapped?.(layerId);
    }
  } finally {
    dracoLoader.dispose();
  }

  return {
    sourceLabel: loadedLayers.size > 0 ? manifest.source || 'Z-Anatomy GLB' : 'Procedural (MVP)',
    loadedLayers: Array.from(loadedLayers),
  };
}
