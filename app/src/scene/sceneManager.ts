import { stencilCaps } from '../shaders/stencilCap';
import type { TissueMaps } from '../shaders/lightingShaders';
import { effectsFor, type Tnm, type Effects } from '../config/tnmPresets';
import { ProceduralAnatomyProvider, type AnatomyLayerProvider } from './assetAdapter';
import { loadGlbLayerOverrides } from './glbAnatomyProvider';
import { layerIds, type LayerId } from './layers/shapes';
import { createUniforms } from '../shaders/commonUniforms';
import { materialFor, type Mode } from '../shaders/lightingShaders';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { TEST_SCENE_APPEARANCE } from '../config/lightingPresets';

export type CameraPresetId = 'fullBody' | 'neckThyroid' | 'microTumor' | 'metastasis';

interface CameraPreset {
  readonly label: string;
  readonly position: readonly [number, number, number];
  readonly target: readonly [number, number, number];
}

export interface SelectedAnatomyItem {
  readonly layerId: LayerId;
  readonly nameVi: string;
  readonly nameEn: string;
  readonly fmaId: string | null;
  readonly siteFmaId: string | null;
  readonly descriptionVi: string;
  readonly isPathology: boolean;
}

export interface RenderStats {
  readonly fps: number;
  readonly triangles: number;
  readonly drawCalls: number;
}

export interface SceneCallbacks {
  onHover?: (label: string, x: number, y: number) => void;
  onSelect?: (item: SelectedAnatomyItem | null) => void;
  onStats?: (stats: RenderStats) => void;
  onAssetSource?: (sourceLabel: string) => void;
}

// Y-up metres. Target the anterior thyroid lobe for the close-up.
export const CAMERA_PRESETS: Record<CameraPresetId, CameraPreset> = {
  fullBody: { label: 'Toàn thân', position: [0, 0, 2.45], target: [0, 0, 0] },
  neckThyroid: { label: 'Vùng cổ – Tuyến giáp', position: [.07, .56, .31], target: [0, .545, .012] },
  metastasis: { label: 'Di căn xa (Phổi & Xương)', position: [.19,.40,.65], target: [0,.34,0] },
  microTumor: { label: 'Cận cảnh Khối u', position: [-.054, .552, .122], target: [-.021, .547, .014] },
};

export interface SceneManager {
  readonly camera: THREE.PerspectiveCamera;
  readonly scene: THREE.Scene;
  setCameraPreset(presetId: CameraPresetId): void;
  setDisease(tnm: Tnm, effects: Effects): void;
  setDynamic(value: boolean): void;
  setMode(mode: Mode): void;
  setOpacity(layer: LayerId, value: number): void;
  setVisible(layer: LayerId, value: boolean): void;
  setLight(index: number, enabled: boolean): void;
  setClip(axis: string, offset: number): void;
  preserveTumor(value:boolean): void;
  viewThyroidSection(): void;
  capturePng(): Promise<Blob>;
  clearSelection(): void;
  dispose(): void;
}

const SELECTION_TINT = 0x5eead4;

export function createSceneManager(
  container: HTMLElement,
  callbacks: SceneCallbacks = {},
  provider: AnatomyLayerProvider = new ProceduralAnatomyProvider(),
): SceneManager {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(TEST_SCENE_APPEARANCE.background);

  const camera = new THREE.PerspectiveCamera(45, 1, 0.01, 100);
  const renderer = new THREE.WebGLRenderer({ antialias: true, stencil:true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.toneMapping=THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure=1.15;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  container.append(renderer.domElement);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;

  const uniforms = createUniforms();
  const caps=stencilCaps(scene,uniforms.uClipPlane);
  let preserve=false;
  let currentMode: Mode = 'Phong';
  const opacity: Record<LayerId, number> = { L1: 0.35, L2: 1, L3: 1, L4: 1, L5: 1 };
  const materials = new Map<string, THREE.ShaderMaterial>();
  let selectedMesh: THREE.Mesh | null = null;

  const paint = (id: LayerId, color: number, highlighted = false, maps?:TissueMaps) => {
    const mode = id === 'L1' ? 'Fresnel X-Ray' : currentMode;
    const finalColor = highlighted
      ? new THREE.Color(color).lerp(new THREE.Color(SELECTION_TINT), 0.42).getHex()
      : color;
    const key = [id, mode, finalColor,maps?.normalMap?.uuid,maps?.aoMap?.uuid,maps?.thicknessMap?.uuid].join('/');
    let material = materials.get(key);
    if (!material) {
      material = materialFor(mode, uniforms, finalColor,maps);
      materials.set(key, material);
    }
    material.uniforms.uClipMask.value=!(preserve && id==='L5');
    material.uniforms.uOpacity.value = opacity[id];
    material.transparent = mode === 'Fresnel X-Ray' || opacity[id] < 1;
    material.depthWrite = !material.transparent;
    return material;
  };

  const { group, handles, disease } = provider.load((id, color) => paint(id, color, false));
  scene.add(group);
  caps.rebuild(handles);

  // Ensure dynamic InstancedMesh (circulating tumor cells) has an encompassing bounding sphere for Raycaster.
  for (const { mesh } of handles.L5.meshes) {
    if (mesh instanceof THREE.InstancedMesh) {
      mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.42, 0.01), 0.35);
    }
  }

  let tnm: Tnm = { t: 'T1a', n: 'N0', m: 'M0' };
  let effects = effectsFor(tnm);
  let dynamic = false;
  let elapsed = 0;
  let previous = performance.now();

  const refresh = (id: LayerId) => {
    for (const { mesh, color } of handles[id].meshes) {
      mesh.material = paint(id, color, mesh === selectedMesh,mesh.userData.tissueMaps);
      mesh.renderOrder = id === 'L1' ? 2 : 0;
    }
  };

  const applyDisease = () => {
    disease.apply(tnm, effects, handles.L5.group.visible);
    if (selectedMesh && !selectedMesh.visible) {
      setSelectedMesh(null);
      return;
    }
    if (selectedMesh) {
      const layerId = selectedMesh.userData.layerId as LayerId | undefined;
      if (layerId) refresh(layerId);
    }
  };
  applyDisease();
  refresh('L1');

  // Sprint 1: Automatically load DRACO .glb layers from manifest.json if present; fallback to Procedural MVP.
  const assetLoad=new AbortController();
  void loadGlbLayerOverrides(
    '/assets/processed/manifest.json',
    handles,
    (id, color) => paint(id, color, false),
    (layerId) => {
      if (selectedMesh && !selectedMesh.parent) setSelectedMesh(null);
      if (layerId !== 'L1') {
        disease.rebind(handles);
        applyDisease();
        refresh('L4');
      }
      refresh(layerId);
      caps.rebuild(handles);
    },
    assetLoad.signal,
  ).then(({ sourceLabel }) => {
    if (!assetLoad.signal.aborted) callbacks.onAssetSource?.(sourceLabel);
  });

  const setSelectedMesh = (next: THREE.Mesh | null) => {
    const prev = selectedMesh;
    selectedMesh = next;
    if (prev && prev.userData.layerId) refresh(prev.userData.layerId as LayerId);
    if (next && next.userData.layerId) refresh(next.userData.layerId as LayerId);

    if (!next) {
      callbacks.onSelect?.(null);
      return;
    }
    const data = next.userData as Record<string, unknown>;
    callbacks.onSelect?.({
      layerId: data.layerId as LayerId,
      nameVi: String(data.nameVi ?? ''),
      nameEn: String(data.nameEn ?? ''),
      fmaId: typeof data.fmaId === 'string' ? data.fmaId : null,
      siteFmaId: typeof data.siteFmaId === 'string' ? data.siteFmaId : null,
      descriptionVi: String(data.descriptionVi ?? data.description ?? ''),
      isPathology: Boolean(data.isPathology),
    });
  };

  // Ref: [VIO04] Importance-driven picking: ignore clipped fragments and prioritize internal structures (L2–L5) through X-Ray L1.
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  let pointerDownPos: { x: number; y: number } | null = null;

  const isClipped = (point: THREE.Vector3): boolean => {
    if (!uniforms.uClipEnabled.value) return false;
    const plane = uniforms.uClipPlane.value;
    return point.x * plane.x + point.y * plane.y + point.z * plane.z + plane.w > 0;
  };

  const onPointerDown = (event: PointerEvent) => {
    if (event.button !== 0) return;
    pointerDownPos = { x: event.clientX, y: event.clientY };
  };

  const onPointerUp = (event: PointerEvent) => {
    if (!pointerDownPos || event.button !== 0) return;
    const moved = Math.hypot(event.clientX - pointerDownPos.x, event.clientY - pointerDownPos.y);
    pointerDownPos = null;
    if (moved > 5) return;

    setSelectedMesh(pick(event.clientX,event.clientY));
  };

  const pick = (x:number,y:number) => {
    const rect = renderer.domElement.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return null;
    pointer.x = ((x - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((y - rect.top) / rect.height) * 2 + 1;

    raycaster.setFromCamera(pointer, camera);
    const candidates: THREE.Object3D[] = [];
    for (const id of layerIds) {
      if (!handles[id].group.visible || opacity[id] <= 0.01) continue;
      for (const { mesh } of handles[id].meshes) {
        if (mesh.visible) candidates.push(mesh);
      }
    }

    const hits = raycaster.intersectObjects(candidates, false).filter((hit) => (preserve && hit.object.userData.layerId==='L5') || !isClipped(hit.point));
    const internalHit = hits.find((hit) => hit.object.userData.layerId !== 'L1');
    const chosen = internalHit ?? hits[0];
    return chosen ? chosen.object as THREE.Mesh : null;
  };

  renderer.domElement.addEventListener('pointerdown', onPointerDown);
  renderer.domElement.addEventListener('pointerup', onPointerUp);

  let hover: PointerEvent | null = null;
  const clearHover = () => {
    hover=null;
    renderer.domElement.style.cursor='';
    callbacks.onHover?.('',0,0);
  };
  const moveHover = (e:PointerEvent) => {
    if (e.buttons || e.pointerType==='touch') clearHover();
    else hover=e;
  };
  renderer.domElement.addEventListener('pointermove',moveHover);
  renderer.domElement.addEventListener('pointerleave',clearHover);
  let flight: {start:number; from:THREE.Vector3; target:THREE.Vector3; end:THREE.Vector3; focus:THREE.Vector3} | null=null;
  const cancelFlight = () => { flight=null; clearHover(); };
  controls.addEventListener('start',cancelFlight);
  const setCameraPreset = (presetId: CameraPresetId): void => {
    const preset = CAMERA_PRESETS[presetId];
    clearHover();
    flight={start:performance.now(),from:camera.position.clone(),target:controls.target.clone(),
      end:new THREE.Vector3(...preset.position),focus:new THREE.Vector3(...preset.target)};
  };

  const resize = (): void => {
    const width = container.clientWidth;
    const height = container.clientHeight;
    if (width === 0 || height === 0) return;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  };

  let animationFrameId = 0;
  let frameCount = 0;
  let statsWindowStart = performance.now();

  const render = (): void => {
    const now = performance.now();
    if(flight) {
      const t=Math.min(1,(now-flight.start)/500), k=1-(1-t)**3;
      camera.position.lerpVectors(flight.from,flight.end,k);
      controls.target.lerpVectors(flight.target,flight.focus,k);
      if(t===1) flight=null;
    }
    controls.update();
    if (dynamic) {
      elapsed += Math.min(0.1, (now - previous) / 1000);
      disease.pose(elapsed);
    }
    previous = now;
    const angle = elapsed * 0.7;
    uniforms.uPoint.value.set(1.3 * Math.sin(angle), 0.1, 1.3 * Math.cos(angle));
    uniforms.uSpotPos.value.copy(camera.position);
    camera.getWorldDirection(uniforms.uSpotDir.value);

    caps.update(uniforms.uClipEnabled.value,preserve,opacity);
    renderer.render(scene, camera);

    if(hover) {
      const {clientX:x,clientY:y}=hover;
      hover=null;
      const data=pick(x,y)?.userData;
      renderer.domElement.style.cursor=data?'pointer':'';
      callbacks.onHover?.(data ? data.nameVi+' · '+(data.isPathology?'L5':data.fmaId) : '',x,y);
    }
    frameCount += 1;
    const windowMs = now - statsWindowStart;
    if (windowMs >= 400) {
      const fps = Math.round((frameCount * 1000) / windowMs);
      callbacks.onStats?.({
        fps,
        triangles: renderer.info.render.triangles,
        drawCalls: renderer.info.render.calls,
      });
      frameCount = 0;
      statsWindowStart = now;
    }

    animationFrameId = requestAnimationFrame(render);
  };

  camera.position.set(...CAMERA_PRESETS.fullBody.position);
  controls.update();
  resize();
  window.addEventListener('resize', resize);
  render();

  return {
    camera,
    scene,
    setCameraPreset,
    setDynamic(value) {
      dynamic = value;
      previous = performance.now();
    },
    setDisease(next, flags) {
      tnm = next;
      effects = flags;
      applyDisease();
    },
    setMode(mode) {
      currentMode = mode;
      layerIds.forEach(refresh);
    },
    setOpacity(id, value) {
      opacity[id] = value;
      refresh(id);
    },
    setVisible(id, value) {
      handles[id].group.visible = value;
      if (id === 'L5') applyDisease();
      if (!value && selectedMesh?.userData.layerId === id) {
        setSelectedMesh(null);
      }
    },
    setLight(index, enabled) {
      uniforms.uLights.value.setComponent(index, Number(enabled));
    },
    setClip(axis, offset) {
      uniforms.uClipEnabled.value = axis !== 'off';
      uniforms.uClipPlane.value.set(Number(axis === 'X'), Number(axis === 'Y'), Number(axis === 'Z'), -offset);
    },
    preserveTumor(value) { preserve=value;refresh('L5'); },
    viewThyroidSection() {
      cancelFlight();
      controls.target.set(0,.54,.011); camera.position.set(.008,.708,.065); controls.update();
    },
    capturePng() {
      renderer.render(scene,camera);
      return new Promise((resolve,reject)=>renderer.domElement.toBlob(blob=>blob?resolve(blob):reject(new Error('Không thể tạo PNG.')),'image/png'));
    },
    clearSelection() {
      setSelectedMesh(null);
    },
    dispose: () => {
      assetLoad.abort();
      cancelAnimationFrame(animationFrameId);
      window.removeEventListener('resize', resize);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      caps.dispose();
      renderer.domElement.removeEventListener('pointermove',moveHover);
      renderer.domElement.removeEventListener('pointerleave',clearHover);
      controls.removeEventListener('start',cancelFlight);
      controls.dispose();
      const textures=new Set<THREE.Texture>();
      for (const id of layerIds) for (const {mesh} of handles[id].meshes) {
        for(const texture of Object.values(mesh.userData.tissueMaps ?? {})) {
          if(texture instanceof THREE.Texture) textures.add(texture);
        }
        mesh.geometry.dispose();
        if(mesh instanceof THREE.InstancedMesh) mesh.dispose();
      }
      textures.forEach(texture=>texture.dispose());
      materials.forEach((material) => material.dispose());
      renderer.dispose();
      renderer.domElement.remove();
    },
  };
}
