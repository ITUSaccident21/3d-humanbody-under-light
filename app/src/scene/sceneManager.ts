import { stencilCaps, type StencilSourceEntry } from '../shaders/stencilCap';
import { loadSioHeartCluster, type SioHeartClusterAsset, type SioNodeRole } from './sioHeartProvider';
import { VirtualEndoscopyRig, type EndoscopyStateSnapshot, type EndoscopyTorchState } from './endoscopyRig';
import { MeasureTool3D, type ProjectedMeasureLabel } from './measureTool';
import {
  MultiSpotlightRig,
  type MultiSpotDragState,
  type MultiSpotSnapshot,
  type MultiSpotToolMode,
} from './multiLightRig';
import {
  CardiacMotionField,
  getCardiacPhaseLabelVi,
  type CardiacDynamicState,
} from './cardiacMotionField';
import { SIO_RA_ENDOSCOPY_CONFIG, type EndoscopyTorchPreset } from '../config/endoscopyPresets';
import { createSourceSlicePlane, type SliceLoadTimings, type SourceSliceMode } from '../shaders/sourceSlicePlane';
import { createUniforms } from '../shaders/commonUniforms';
import {
  createClippedDepthMaterial,
  createShadowCatcherMaterial,
  materialFor,
  modes,
  type Mode,
} from '../shaders/lightingShaders';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { TEST_SCENE_APPEARANCE } from '../config/lightingPresets';

export type SioMeshVariant = 'display' | 'reference';

export interface SelectedAnatomyItem {
  readonly layerId: string;
  readonly nameVi: string;
  readonly nameEn: string;
  readonly fmaId: string | null;
  readonly siteFmaId: string | null;
  readonly descriptionVi: string;
  readonly isPathology: boolean;
}

export interface RenderStats {
  readonly fps: number;
  readonly frameMs: number;
  readonly triangles: number;
  readonly drawCalls: number;
}

export interface LightingTerms {
  ambient: boolean;
  diffuse: boolean;
  specular: boolean;
  sss: boolean;
}

export interface SioLabTimings {
  readonly glbLoadMs: number | null;
  readonly sliceTimings: SliceLoadTimings;
}

export interface SceneCallbacks {
  onHover?: (label: string, x: number, y: number) => void;
  onSelect?: (item: SelectedAnatomyItem | null) => void;
  onStats?: (stats: RenderStats) => void;
  onAssetSource?: (sourceLabel: string) => void;
  onEndoscopyChange?: (state: EndoscopyStateSnapshot) => void;
  onCardiacDynamicChange?: (state: CardiacDynamicState) => void;
  onMultiSpotChange?: (state: MultiSpotSnapshot) => void;
  onMeasureLabels?: (labels: ProjectedMeasureLabel[]) => void;
}

// SIO Heart Lab verified world coordinates from SIO-VHM-MASTER-YUP-METRIC-V1 (heart_sio_slices.json).
export const SIO_HEART_SECTIONS = {
  Y: { axis: 'Y' as const, offset: 0.1965, label: 'Cắt ngang 4 buồng (Y = +0.197 m · lát 1446)' },
  Z: { axis: 'Z' as const, offset: 0.0155, label: 'Cắt đứng ngang (Z = +0.016 m · j = 180)' },
  X: { axis: 'X' as const, offset: 0.0240, label: 'Cắt đứng dọc (X = +0.024 m · i = 310)' },
};

export interface SioNodeOutlinerItem {
  readonly nodeKey: string;
  readonly nameVi: string;
  readonly sioLabelText: string;
  readonly role: SioNodeRole;
  readonly visible: boolean;
  readonly selected: boolean;
}

export interface SceneManager {
  readonly camera: THREE.PerspectiveCamera;
  readonly scene: THREE.Scene;
  setMode(mode: Mode): void;
  setLight(index: number, enabled: boolean): void;
  setKeyLightAngles(azimuthDeg: number, elevationDeg: number): void;
  setPointLightAngle(angleDeg: number): void;
  setLightGains(gains: Partial<{ key: number; spot: number; point: number; ambient: number }>): void;
  setLightingTerms(terms: Partial<LightingTerms>): void;
  setShadowEnabled(enabled: boolean): void;
  setShadowParams(patch: { bias?: number; normalBias?: number; mapSize?: 1024 | 2048 }): void;
  setToneMapping(mode: 'aces' | 'linear', exposure?: number): void;
  setDebugPass(pass: 0 | 1 | 2 | 3 | 4): void;
  setWireframeOverlay(enabled: boolean): void;
  setMeasureMode(active: boolean): void;
  clearMeasurements(): void;
  getMeasurementCount(): number;
  setSplitCompare(enabled: boolean, rightMode?: Mode, ratio?: number): void;
  exportScenePreset(): Record<string, unknown>;
  importScenePreset(data: Record<string, unknown>): void;
  isLabFloorVisible(): boolean;
  setLabFloorVisible(visible: boolean): void;
  setLightGizmoVisible(visible: boolean): void;
  setStencilEnabled(enabled: boolean): void;
  setClip(axis: string, offset: number): void;
  enterSioHeartLab(): Promise<void>;
  setSioMeshVariant(variant: SioMeshVariant): Promise<void>;
  getSioMeshVariant(): SioMeshVariant;
  setSioPericardiumVisible(visible: boolean): void;
  setSioVesselsVisible(visible: boolean): void;
  getSioNodes(): SioNodeOutlinerItem[];
  setSioNodeVisible(nodeKey: string, visible: boolean): void;
  isolateSioNode(nodeKey: string | null): void;
  selectSioNode(nodeKey: string | null): void;
  isSioIsolated(): boolean;
  setSourceSlice(mode: SourceSliceMode, opacity?: number): Promise<void>;
  getSourceSliceMode(): SourceSliceMode;
  viewHeartSection(axis: 'X' | 'Y' | 'Z'): void;
  resetHeartCamera(): void;
  snapCameraToAxis(axis: '+X' | '-X' | '+Y' | '-Y' | '+Z' | '-Z'): void;
  setCameraProjection(proj: 'perspective' | 'orthographic'): void;
  getCameraProjection(): 'perspective' | 'orthographic';
  setCameraLocked(locked: boolean): void;
  isCameraLocked(): boolean;
  enterSioEndoscopy(): Promise<void>;
  exitSioEndoscopy(): void;
  isEndoscopyActive(): boolean;
  setEndoscopyPosePreset(presetId: 'poseA' | 'poseB'): void;
  moveEndoscope(forwardM: number, strafeM?: number, verticalM?: number): { moved: boolean; blocked: boolean; clearanceMm: number };
  rotateEndoscope(deltaYawDeg: number, deltaPitchDeg: number): void;
  setEndoscopyTorch(partial: Partial<EndoscopyTorchState>): void;
  applyEndoscopyTorchPreset(presetId: EndoscopyTorchPreset['id']): void;
  setEndoscopyLandmarkPinVisible(visible: boolean): void;
  getEndoscopyState(): EndoscopyStateSnapshot;
  setCardiacPlaying(playing: boolean): void;
  setCardiacPhase(phase01: number): void;
  setCardiacSpeedBpm(bpm: number): void;
  resetCardiacStatic(): void;
  getCardiacDynamicState(): CardiacDynamicState;
  getMultiSpotState(): MultiSpotSnapshot;
  addMultiSpot(): string | null;
  removeMultiSpot(id: string): boolean;
  selectMultiSpot(id: string | null): void;
  setMultiSpotName(id: string, name: string): void;
  setMultiSpotEnabled(id: string, enabled: boolean): void;
  setMultiSpotShadowCaster(id: string | null): void;
  setMultiSpotPosition(id: string, x: number, y: number, z: number, keepDirection?: boolean): void;
  setMultiSpotTarget(id: string, x: number, y: number, z: number): void;
  setMultiSpotAimAngles(id: string, azimuthDeg: number, elevationDeg: number): void;
  setMultiSpotParams(id: string, patch: { intensity?: number; coneDeg?: number; penumbra?: number; color?: string }): void;
  setMultiSpotToolMode(mode: MultiSpotToolMode): void;
  setMultiSpotConesVisible(visible: boolean): void;
  setMultiSpotOverlaysActive(active: boolean): void;
  applyTwoLightDemoPreset(): void;
  getMultiSpotScreenCoords(id: string): { head: { x: number; y: number } | null; target: { x: number; y: number } | null };
  getSioTimings(): SioLabTimings;
  capturePng(): Promise<Blob>;
  clearSelection(): void;
  dispose(): void;
}

const SELECTION_TINT = 0x5eead4;

export function createSceneManager(
  container: HTMLElement,
  callbacks: SceneCallbacks = {},
): SceneManager {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(TEST_SCENE_APPEARANCE.background);

  const camera = new THREE.PerspectiveCamera(45, 1, 0.005, 100);
  const orthoCamera = new THREE.OrthographicCamera(-0.15, 0.15, 0.15, -0.15, 0.005, 100);
  let cameraProjection: 'perspective' | 'orthographic' = 'perspective';
  let cameraLocked = false;
  const syncOrthoCamera = () => {
    const dist = Math.max(0.05, camera.position.distanceTo(controls.target));
    const halfH = dist * Math.tan(THREE.MathUtils.degToRad(camera.fov * 0.5));
    const halfW = halfH * Math.max(0.2, camera.aspect);
    orthoCamera.left = -halfW;
    orthoCamera.right = halfW;
    orthoCamera.top = halfH;
    orthoCamera.bottom = -halfH;
    orthoCamera.position.copy(camera.position);
    orthoCamera.quaternion.copy(camera.quaternion);
    orthoCamera.updateProjectionMatrix();
    orthoCamera.updateMatrixWorld(true);
  };
  const getActiveLabCamera = (): THREE.Camera => {
    if (cameraProjection === 'orthographic') {
      syncOrthoCamera();
      return orthoCamera;
    }
    return camera;
  };
  const renderer = new THREE.WebGLRenderer({ antialias: true, stencil: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  // BasicShadowMap paired with manual 3x3 PCF + packDepthToRGBA in lightingShaders.ts for cross-GPU determinism.
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.BasicShadowMap;
  container.append(renderer.domElement);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;

  const uniforms = createUniforms();
  const clippedDepthMat = createClippedDepthMaterial(uniforms, true, 0.0);
  const clippedDepthMatWall = createClippedDepthMaterial(uniforms, true, 1.0);
  const clippedDepthMatEnv = createClippedDepthMaterial(uniforms, true, 0.45);
  const caps = stencilCaps(scene, uniforms);
  const sourceSlice = createSourceSlicePlane(scene, '/assets/sio');
  const cardiacMotion = new CardiacMotionField(uniforms);
  const measureTool = new MeasureTool3D(scene);
  let measureMode = false;
  let wireframeOverlayUserOn = false;
  const wireframeOverlayGroup = new THREE.Group();
  wireframeOverlayGroup.name = 'WireframeOverlayGroup';
  wireframeOverlayGroup.visible = false;
  scene.add(wireframeOverlayGroup);
  const wireframeOverlayMat = new THREE.MeshBasicMaterial({
    color: 0x111111,
    wireframe: true,
    transparent: true,
    opacity: 0.22,
    depthWrite: false,
  });
  const splitCompare: { enabled: boolean; rightMode: Mode; ratio: number } = {
    enabled: false,
    rightMode: 'Blinn-Phong + SSS',
    ratio: 0.5,
  };
  let cardiacPlaying = false;
  let cardiacPhase = 0;
  let cardiacSpeedBpm = 60;
  let lastCardiacUiEmit = 0;
  let currentSourceSliceMode: SourceSliceMode = 'off';
  let savedPhaseBeforeSlice: number | null = null;
  let sioIsolatedKey: string | null = null;
  const sioNodeVisOverrides = new Map<string, boolean>();

  // Real Key DirectionalLight generating the clipped shadow map synchronized with uDirection & uClipPlane.
  const keyLight = new THREE.DirectionalLight(0xffffff, 1.0);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(2048, 2048);
  keyLight.shadow.camera.near = 0.08;
  keyLight.shadow.camera.far = 1.4;
  keyLight.shadow.camera.left = -0.15;
  keyLight.shadow.camera.right = 0.15;
  keyLight.shadow.camera.top = 0.15;
  keyLight.shadow.camera.bottom = -0.15;
  scene.add(keyLight);
  scene.add(keyLight.target);

  // Visual Key Light Gizmo (direction indicator ray + bulb, unlit, never casts shadows)
  const gizmoGroup = new THREE.Group();
  gizmoGroup.name = 'KeyLightGizmo';
  gizmoGroup.visible = false;
  const gizmoBulb = new THREE.Mesh(
    new THREE.SphereGeometry(0.009, 16, 12),
    new THREE.MeshBasicMaterial({ color: 0xfde68a }),
  );
  const gizmoLineGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(0, 0.1, 0)]);
  const gizmoLineMat = new THREE.LineBasicMaterial({ color: 0xfcd34d, transparent: true, opacity: 0.78 });
  const gizmoLine = new THREE.Line(gizmoLineGeo, gizmoLineMat);
  gizmoBulb.castShadow = false;
  gizmoBulb.receiveShadow = false;
  gizmoGroup.add(gizmoBulb, gizmoLine);
  scene.add(gizmoGroup);

  // Neutral shadow-catcher lab floor positioned beneath SIO heart (y = 0.105 m)
  let labFloorUserVisible = true;
  const floorGeo = new THREE.PlaneGeometry(0.54, 0.54);
  const floorMat = createShadowCatcherMaterial(uniforms);
  const labFloor = new THREE.Mesh(floorGeo, floorMat);
  labFloor.name = 'LabShadowCatcherFloor';
  labFloor.rotation.x = -Math.PI / 2;
  labFloor.position.set(0.026, 0.105, 0.012);
  labFloor.castShadow = false;
  labFloor.receiveShadow = true;
  labFloor.visible = false;
  scene.add(labFloor);

  let currentMode: Mode = 'Phong';
  let shadowEnabled = true;
  let lightGizmoVisible = true;
  let stencilEnabled = true;
  let keyAzimuthDeg = 32;
  let keyElevationDeg = 46;
  let pointAngleDeg = 0;
  const lightingTerms: LightingTerms = { ambient: true, diffuse: true, specular: true, sss: true };
  const materials = new Map<string, THREE.ShaderMaterial>();
  let selectedMesh: THREE.Mesh | null = null;

  // SIO Heart Lab, Multi-Spotlight Rig & Stage 1 Virtual Endoscopy state
  const endoRig = new VirtualEndoscopyRig(scene);
  const multiSpotRig = new MultiSpotlightRig(scene);
  let multiSpotOverlaysActive = false;
  let activeSpotDrag: MultiSpotDragState | null = null;
  const emitMultiSpotState = () => {
    callbacks.onMultiSpotChange?.(multiSpotRig.getSnapshot());
  };
  let endoscopyActive = false;
  let savedLabBeforeEndo: {
    pericardium: boolean;
    isolatedKey: string | null;
    clipEnabled: boolean;
    clipPlane: THREE.Vector4;
    lights: THREE.Vector3;
    lightGain: THREE.Vector4;
    cone: THREE.Vector2;
    shader: Mode;
    cardiacPhase: number;
    sliceMode: SourceSliceMode;
  } | null = null;
  let sioMeshVariant: SioMeshVariant = 'display';
  const sioAssets: Partial<Record<SioMeshVariant, SioHeartClusterAsset>> = {};
  const sioLoadPromises: Partial<Record<SioMeshVariant, Promise<SioHeartClusterAsset>>> = {};
  let sioAsset: SioHeartClusterAsset | null = null;
  let sioPericardiumVisible = true;
  let sioVesselsVisible = true;

  const syncKeyLight = () => {
    const az = THREE.MathUtils.degToRad(keyAzimuthDeg);
    const el = THREE.MathUtils.degToRad(keyElevationDeg);
    const dir = new THREE.Vector3(
      Math.cos(el) * Math.sin(az),
      Math.sin(el),
      Math.cos(el) * Math.cos(az),
    ).normalize();
    uniforms.uDirection.value.copy(dir);

    const target = sioAsset ? sioAsset.heartCenter : new THREE.Vector3(0.026, 0.196, 0.012);
    const dist = 0.44;
    // Evidence-driven shadow frustum tightening (SIO heart cluster bounds ~0.183x0.201x0.164m)
    const halfSpan = 0.135;

    keyLight.target.position.copy(target);
    keyLight.position.copy(target).addScaledVector(dir, dist);
    keyLight.shadow.camera.left = -halfSpan;
    keyLight.shadow.camera.right = halfSpan;
    keyLight.shadow.camera.top = halfSpan;
    keyLight.shadow.camera.bottom = -halfSpan;
    keyLight.shadow.camera.near = 0.08;
    keyLight.shadow.camera.far = dist + halfSpan * 2.5;
    keyLight.shadow.camera.updateProjectionMatrix();
    keyLight.updateMatrixWorld();
    keyLight.target.updateMatrixWorld();

    // Update visual gizmo
    const gizmoDist = 0.19;
    const bulbPos = target.clone().addScaledVector(dir, gizmoDist);
    gizmoBulb.position.copy(bulbPos);
    const posAttr = gizmoLineGeo.attributes.position as THREE.BufferAttribute;
    posAttr.setXYZ(0, bulbPos.x, bulbPos.y, bulbPos.z);
    posAttr.setXYZ(1, target.x, target.y, target.z);
    posAttr.needsUpdate = true;
    gizmoGroup.visible = lightGizmoVisible && uniforms.uLights.value.x > 0.5;
  };

  const syncPointLight = () => {
    const rad = THREE.MathUtils.degToRad(pointAngleDeg);
    const c = sioAsset ? sioAsset.heartCenter : new THREE.Vector3(0.026, 0.196, 0.012);
    uniforms.uPoint.value.set(c.x + 0.24 * Math.sin(rad), c.y + 0.03, c.z + 0.24 * Math.cos(rad));
  };

  // Illustrative per-role optical presets for SIO Heart tissues (not clinical reflectance measurements;
  // Ref: [BLI77]/[COO82]/[BAR11], literature/01_lighting_rendering/NOTES_Lighting_Shading_Models.md §§3,4,5,7).
  const SIO_ROLE_OPTICAL: Record<SioNodeRole, readonly [number, number, number]> = {
    wall: [22.0, 0.22, 0.72],     // moist myocardium: soft continuous grazing highlight
    envelope: [10.0, 0.08, 0.30], // fibrous pericardial sac: matte serous finish
    vessel: [26.0, 0.24, 0.62],   // smooth elastic great vessels
  };

  const sioDynMaskForRole = (role: SioNodeRole): number =>
    role === 'wall' ? 1.0 : role === 'envelope' ? 0.45 : 0.0;

  const paintSio = (color: number, role: SioNodeRole, highlighted = false) => {
    const finalColor = highlighted
      ? new THREE.Color(color).lerp(new THREE.Color(SELECTION_TINT), 0.42).getHex()
      : color;
    // Keep pericardium opaque (depthWrite=true) in standard shaded modes to avoid DoubleSide transparency self-sorting blotches.
    const alpha = 1.0;
    const key = ['SIO', currentMode, role, finalColor, alpha].join('/');
    let material = materials.get(key);
    if (!material) {
      material = materialFor(currentMode, uniforms, finalColor, undefined, {
        optical: SIO_ROLE_OPTICAL[role],
        proceduralBump: false,
        dynMask: sioDynMaskForRole(role),
      });
      materials.set(key, material);
    }
    material.uniforms.uClipMask.value = true;
    material.uniforms.uOpacity.value = alpha;
    material.transparent = currentMode === 'Fresnel X-Ray';
    material.depthWrite = !material.transparent;
    return material;
  };

  let previous = performance.now();

  const refreshSioMaterials = () => {
    if (!sioAsset) return;
    for (const entry of sioAsset.entries) {
      entry.mesh.material = paintSio(entry.color, entry.role, entry.mesh === selectedMesh);
      entry.mesh.customDepthMaterial =
        entry.role === 'wall'
          ? clippedDepthMatWall
          : entry.role === 'envelope'
            ? clippedDepthMatEnv
            : clippedDepthMat;
      entry.mesh.renderOrder = entry.role === 'envelope' ? 1 : 0;
    }
  };

  const rebuildActiveStencil = () => {
    if (!sioAsset) return;
    const list: StencilSourceEntry[] = sioAsset.entries.map((e) => ({
      mesh: e.mesh,
      color: e.color,
      dynMask: sioDynMaskForRole(e.role),
    }));
    caps.rebuildFromEntries(list);
  };

  const canDeformSio = (): boolean =>
    !endoscopyActive && sioMeshVariant === 'display' && cardiacMotion.isLoaded();

  const buildCardiacState = (): CardiacDynamicState => {
    const wrapped = (((cardiacPhase % 1) + 1) % 1);
    const activeDef = canDeformSio() && wrapped >= 1e-5 && wrapped <= 1 - 1e-5;
    return {
      loaded: cardiacMotion.isLoaded(),
      playing: cardiacPlaying && canDeformSio(),
      phase: Math.round(wrapped * 10000) / 10000,
      phasePct: Math.round(wrapped * 1000) / 10,
      phaseLabelVi: getCardiacPhaseLabelVi(wrapped),
      conradPhaseIndex: Math.round(wrapped * 1000) / 100,
      speedBpm: cardiacSpeedBpm,
      activeDeformation: activeDef,
      maxAbsDispMm: cardiacMotion.getMetadata()?.max_abs_disp_mm ?? 0,
    };
  };

  const emitCardiacState = () => {
    callbacks.onCardiacDynamicChange?.(buildCardiacState());
  };

  const resetCardiacStatic = () => {
    cardiacPlaying = false;
    cardiacPhase = 0;
    cardiacMotion.applyPhase(0, false);
    emitCardiacState();
  };

  const applySioVisibility = () => {
    if (!sioAsset) return;
    for (const entry of sioAsset.entries) {
      if (sioIsolatedKey !== null) {
        entry.mesh.visible = entry.nodeKey === sioIsolatedKey;
      } else if (sioNodeVisOverrides.has(entry.nodeKey)) {
        entry.mesh.visible = sioNodeVisOverrides.get(entry.nodeKey)!;
      } else if (entry.role === 'envelope') {
        entry.mesh.visible = sioPericardiumVisible;
      } else if (entry.role === 'vessel') {
        entry.mesh.visible = sioVesselsVisible;
      } else {
        entry.mesh.visible = true;
      }
    }
    if (selectedMesh && !selectedMesh.visible) setSelectedMesh(null);
  };

  const setSelectedMesh = (next: THREE.Mesh | null) => {
    const prev = selectedMesh;
    selectedMesh = next;
    if (prev || next) {
      refreshSioMaterials();
    }

    if (!next) {
      callbacks.onSelect?.(null);
      return;
    }
    const data = next.userData as Record<string, unknown>;
    callbacks.onSelect?.({
      layerId: String(data.layerId ?? 'SIO'),
      nameVi: String(data.nameVi ?? ''),
      nameEn: String(data.nameEn ?? ''),
      fmaId: typeof data.fmaId === 'string' ? data.fmaId : null,
      siteFmaId: typeof data.siteFmaId === 'string' ? data.siteFmaId : null,
      descriptionVi: String(data.descriptionVi ?? data.description ?? ''),
      isPathology: Boolean(data.isPathology),
    });
  };

  // Ref: [VIO04] Importance-driven picking: ignore clipped fragments and prioritize internal structures.
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  let pointerDownPos: { x: number; y: number } | null = null;

  const isClipped = (point: THREE.Vector3): boolean => {
    if (!uniforms.uClipEnabled.value) return false;
    const plane = uniforms.uClipPlane.value;
    return point.x * plane.x + point.y * plane.y + point.z * plane.z + plane.w > 0;
  };

  const updateRaycasterFromEvent = (clientX: number, clientY: number): boolean => {
    const rect = renderer.domElement.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return false;
    pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointer, getActiveLabCamera());
    return true;
  };

  const onPointerDown = (event: PointerEvent) => {
    if (event.button !== 0) return;
    if (!endoscopyActive && multiSpotOverlaysActive && updateRaycasterFromEvent(event.clientX, event.clientY)) {
      const spotHit = multiSpotRig.hitTest(raycaster);
      if (spotHit) {
        event.stopPropagation();
        multiSpotRig.selectSpot(spotHit.spotId);
        activeSpotDrag = multiSpotRig.beginDrag(spotHit, raycaster, camera, event.shiftKey);
        controls.enabled = false;
        renderer.domElement.style.cursor = 'grabbing';
        emitMultiSpotState();
        pointerDownPos = null;
        return;
      }
    }
    pointerDownPos = { x: event.clientX, y: event.clientY };
  };

  const onSpotDragMove = (event: PointerEvent) => {
    if (!activeSpotDrag) return;
    if (!updateRaycasterFromEvent(event.clientX, event.clientY)) return;
    if (multiSpotRig.updateDrag(activeSpotDrag, raycaster)) {
      emitMultiSpotState();
    }
  };

  const onPointerUp = (event: PointerEvent) => {
    if (activeSpotDrag) {
      activeSpotDrag = null;
      if (!endoscopyActive) controls.enabled = !cameraLocked;
      renderer.domElement.style.cursor = '';
      emitMultiSpotState();
      return;
    }
    if (!pointerDownPos || event.button !== 0) return;
    const moved = Math.hypot(event.clientX - pointerDownPos.x, event.clientY - pointerDownPos.y);
    pointerDownPos = null;
    if (moved > 5 || endoscopyActive) return;
    if (measureMode && !endoscopyActive) {
      const hit = pickHit(event.clientX, event.clientY);
      if (hit) {
        measureTool.addPoint(hit.point);
      }
      return;
    }
    setSelectedMesh(pick(event.clientX, event.clientY));
  };

  const pickHit = (x: number, y: number): THREE.Intersection | null => {
    const rect = renderer.domElement.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return null;
    pointer.x = ((x - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((y - rect.top) / rect.height) * 2 + 1;

    raycaster.setFromCamera(pointer, getActiveLabCamera());
    const candidates: THREE.Object3D[] = [];
    if (!sioAsset) return null;
    for (const { mesh } of sioAsset.entries) {
      if (mesh.visible) candidates.push(mesh);
    }
    const hits = raycaster.intersectObjects(candidates, false).filter((hit) => !isClipped(hit.point));
    return hits[0] ?? null;
  };

  const pick = (x: number, y: number) => {
    const hit = pickHit(x, y);
    return hit ? (hit.object as THREE.Mesh) : null;
  };

  renderer.domElement.addEventListener('pointerdown', onPointerDown, true);
  window.addEventListener('pointermove', onSpotDragMove);
  window.addEventListener('pointerup', onPointerUp);

  let hover: PointerEvent | null = null;
  const clearHover = () => {
    hover = null;
    renderer.domElement.style.cursor = '';
    callbacks.onHover?.('', 0, 0);
  };
  const moveHover = (e: PointerEvent) => {
    if (e.buttons || e.pointerType === 'touch') clearHover();
    else hover = e;
  };
  renderer.domElement.addEventListener('pointermove', moveHover);
  renderer.domElement.addEventListener('pointerleave', clearHover);

  let flight: { start: number; from: THREE.Vector3; target: THREE.Vector3; end: THREE.Vector3; focus: THREE.Vector3 } | null = null;
  const cancelFlight = () => {
    flight = null;
    clearHover();
  };
  controls.addEventListener('start', cancelFlight);

  const resetHeartCamera = () => {
    if (!sioAsset) return;
    cancelFlight();
    const c = sioAsset.heartCenter;
    controls.target.copy(c);
    camera.position.set(c.x + 0.055, c.y + 0.042, c.z + 0.255);
    controls.update();
  };

  const snapCameraToAxis = (axis: '+X' | '-X' | '+Y' | '-Y' | '+Z' | '-Z') => {
    if (!sioAsset || endoscopyActive) return;
    cancelFlight();
    const c = sioAsset.heartCenter;
    const dist = Math.max(0.18, Math.min(0.45, camera.position.distanceTo(controls.target) || 0.265));
    const dirs: Record<typeof axis, [number, number, number]> = {
      '+X': [1, 0, 0],
      '-X': [-1, 0, 0],
      '+Y': [0, 1, 0.002],
      '-Y': [0, -1, 0.002],
      '+Z': [0, 0, 1],
      '-Z': [0, 0, -1],
    };
    const [dx, dy, dz] = dirs[axis];
    controls.target.copy(c);
    camera.position.set(c.x + dx * dist, c.y + dy * dist, c.z + dz * dist);
    controls.update();
  };

  const viewHeartSection = (axis: 'X' | 'Y' | 'Z') => {
    if (!sioAsset) return;
    const sec = SIO_HEART_SECTIONS[axis];
    uniforms.uClipEnabled.value = true;
    uniforms.uClipPlane.value.set(Number(axis === 'X'), Number(axis === 'Y'), Number(axis === 'Z'), -sec.offset);
    cancelFlight();
    const c = sioAsset.heartCenter.clone();
    if (axis === 'Y') {
      controls.target.set(c.x, sec.offset, c.z);
      camera.position.set(c.x + 0.015, sec.offset + 0.22, c.z + 0.075);
      keyAzimuthDeg = 28;
      keyElevationDeg = 58;
    } else if (axis === 'Z') {
      controls.target.set(c.x, c.y, sec.offset);
      camera.position.set(c.x + 0.025, c.y + 0.035, sec.offset + 0.23);
      keyAzimuthDeg = 36;
      keyElevationDeg = 38;
    } else {
      controls.target.set(sec.offset, c.y, c.z);
      camera.position.set(sec.offset + 0.23, c.y + 0.03, c.z + 0.045);
      keyAzimuthDeg = 72;
      keyElevationDeg = 42;
    }
    syncKeyLight();
    controls.update();
  };

  async function ensureSioLoaded(variant: SioMeshVariant = sioMeshVariant): Promise<SioHeartClusterAsset> {
    const cached = sioAssets[variant];
    if (cached) return cached;
    if (!sioLoadPromises[variant]) {
      const manifestUrl =
        variant === 'display'
          ? '/assets/sio/heart_sio_display_manifest.json'
          : '/assets/sio/heart_sio_manifest.json';
      sioLoadPromises[variant] = loadSioHeartCluster(
        (color, role) => paintSio(color, role, false),
        clippedDepthMat,
        manifestUrl,
      ).then((asset) => {
        sioAssets[variant] = asset;
        asset.group.visible = false;
        scene.add(asset.group);
        labFloor.position.set(asset.heartCenter.x, asset.bounds.min.y - 0.014, asset.heartCenter.z);
        return asset;
      });
    }
    return sioLoadPromises[variant]!;
  }

  const setSioMeshVariant = async (variant: SioMeshVariant) => {
    sioMeshVariant = variant;
    if (variant !== 'display') {
      resetCardiacStatic();
    }
    const asset = await ensureSioLoaded(variant);
    if (sioAsset && sioAsset !== asset) {
      sioAsset.group.visible = false;
    }
    sioAsset = asset;
    setSelectedMesh(null);
    asset.group.visible = true;
    applySioVisibility();
    refreshSioMaterials();
    rebuildActiveStencil();
    syncKeyLight();
    const tag = variant === 'display' ? 'Display' : 'Reference';
    callbacks.onAssetSource?.(`SIO Heart ${tag} (${asset.manifest.license})`);
  };

  const enterSioHeartLab = async () => {
    const asset = await ensureSioLoaded(sioMeshVariant);
    sioAsset = asset;
    await Promise.all([sourceSlice.ensureMeta(), cardiacMotion.load().catch(() => {})]);
    cardiacPlaying = false;
    cardiacPhase = 0;
    cardiacMotion.applyPhase(0, false);
    setSelectedMesh(null);
    for (const a of Object.values(sioAssets)) {
      if (a) a.group.visible = false;
    }
    asset.group.visible = true;
    labFloor.visible = labFloorUserVisible;
    shadowEnabled = true;
    uniforms.uShadowEnabled.value = 1.0;
    uniforms.uShadowBias.value = 0.0011;
    uniforms.uShadowNormalBias.value = 0.0004;
    applySioVisibility();
    refreshSioMaterials();
    rebuildActiveStencil();
    multiSpotRig.ensureInitialized(asset.heartCenter);
    syncKeyLight();
    syncPointLight();
    resetHeartCamera();
    const tag = sioMeshVariant === 'display' ? 'Display' : 'Reference';
    callbacks.onAssetSource?.(`SIO Heart ${tag} (${asset.manifest.license})`);
    emitCardiacState();
    emitMultiSpotState();
  };

  const getEndoscopyColliders = (): THREE.Object3D[] => {
    if (!sioAsset) return [];
    // Right Atrium lumen walls belong to myocardium (SIO 11007); skip distant great vessels for 2x+ faster raycasts.
    const walls = sioAsset.entries.filter((e) => e.role === 'wall' && e.mesh.visible).map((e) => e.mesh);
    if (walls.length > 0) return walls;
    return sioAsset.entries
      .filter((e) => e.role !== 'envelope' && e.mesh.visible)
      .map((e) => e.mesh);
  };

  const emitEndoscopyState = () => {
    callbacks.onEndoscopyChange?.(endoRig.getSnapshot(endoscopyActive, getEndoscopyColliders()));
  };

  const enterSioEndoscopy = async () => {
    if (!sioAsset) {
      await enterSioHeartLab();
    }
    if (endoscopyActive) return;
    // Snapshot active Lab state including cardiac phase & clip plane, then enforce verified static 0% inside RA (ADR-09).
    const phaseSnapshot = cardiacPhase;
    const sliceSnapshot = currentSourceSliceMode;
    resetCardiacStatic();
    savedLabBeforeEndo = {
      pericardium: sioPericardiumVisible,
      isolatedKey: sioIsolatedKey,
      clipEnabled: uniforms.uClipEnabled.value,
      clipPlane: uniforms.uClipPlane.value.clone(),
      lights: uniforms.uLights.value.clone(),
      lightGain: uniforms.uLightGain.value.clone(),
      cone: uniforms.uCone.value.clone(),
      shader: currentMode,
      cardiacPhase: phaseSnapshot,
      sliceMode: sliceSnapshot,
    };
    sioIsolatedKey = null;
    endoscopyActive = true;
    controls.enabled = false;
    setSelectedMesh(null);
    sioPericardiumVisible = false;
    applySioVisibility();
    // Blinn-Phong gives smooth grazing specular highlights inside the endocardial lumen ([BLI77]/[COO82])
    currentMode = 'Blinn-Phong';
    refreshSioMaterials();
    labFloor.visible = false;
    wireframeOverlayGroup.visible = false;
    gizmoGroup.visible = false;
    multiSpotRig.overlayGroup.visible = false;
    multiSpotRig.shadowSpotLight.castShadow = false;
    uniforms.uMultiSpotMode.value = 0.0;
    uniforms.uMultiSpotShadowIdx.value = -1;
    currentSourceSliceMode = 'off';
    void sourceSlice.setMode('off');
    uniforms.uClipEnabled.value = false;
    shadowEnabled = true;
    endoRig.setPoseFromLookAt(
      SIO_RA_ENDOSCOPY_CONFIG.poses.poseA.position,
      SIO_RA_ENDOSCOPY_CONFIG.poses.poseA.lookAt,
    );
    endoRig.applyTorchPreset(SIO_RA_ENDOSCOPY_CONFIG.torchPresets.coaxialNarrow);
    endoRig.setLandmarkPinVisible(true);
    endoRig.invalidateShadow();
    renderer.shadowMap.autoUpdate = false;
    renderer.shadowMap.needsUpdate = true;
    emitEndoscopyState();
  };

  const exitSioEndoscopy = () => {
    if (!endoscopyActive) return;
    endoscopyActive = false;
    renderer.shadowMap.autoUpdate = true;
    renderer.shadowMap.needsUpdate = true;
    controls.enabled = !cameraLocked;
    endoRig.spotLight.castShadow = false;
    endoRig.probeGroup.visible = false;
    endoRig.landmarkMarker.visible = false;
    endoRig.overviewLandmarkMarker.visible = false;
    uniforms.uShadowSource.value = 0.0;
    uniforms.uSpotRange.value = 0.0;
    uniforms.uShadowBias.value = 0.0011;
    uniforms.uShadowNormalBias.value = 0.0004;
    uniforms.uShadowTexel.value.set(1 / 2048, 1 / 2048);
    let restorePhase = 0;
    let restoreSlice: SourceSliceMode = 'off';
    if (savedLabBeforeEndo) {
      sioPericardiumVisible = savedLabBeforeEndo.pericardium;
      sioIsolatedKey = savedLabBeforeEndo.isolatedKey;
      uniforms.uClipEnabled.value = savedLabBeforeEndo.clipEnabled;
      uniforms.uClipPlane.value.copy(savedLabBeforeEndo.clipPlane);
      uniforms.uLights.value.copy(savedLabBeforeEndo.lights);
      uniforms.uLightGain.value.copy(savedLabBeforeEndo.lightGain);
      uniforms.uCone.value.copy(savedLabBeforeEndo.cone);
      currentMode = savedLabBeforeEndo.shader;
      restorePhase = savedLabBeforeEndo.cardiacPhase;
      restoreSlice = savedLabBeforeEndo.sliceMode;
      savedLabBeforeEndo = null;
    }
    labFloor.visible = labFloorUserVisible;
    wireframeOverlayGroup.visible = wireframeOverlayUserOn;
    applySioVisibility();
    refreshSioMaterials();
    rebuildActiveStencil();
    syncKeyLight();
    syncPointLight();
    if (restoreSlice !== 'off') {
      currentSourceSliceMode = restoreSlice;
      void sourceSlice.setMode(restoreSlice);
      cardiacPhase = 0;
      cardiacMotion.applyPhase(0, false);
    } else if (restorePhase >= 1e-5 && canDeformSio()) {
      cardiacPhase = restorePhase;
      cardiacMotion.applyPhase(cardiacPhase, true);
    }
    emitCardiacState();
    emitMultiSpotState();
    emitEndoscopyState();
  };

  // Endoscopy pointer-drag look & WASD/QE keyboard navigation while inside chamber
  let endoDrag: { x: number; y: number } | null = null;
  let endoEmitScheduled = false;
  const scheduleEndoEmit = () => {
    if (endoEmitScheduled) return;
    endoEmitScheduled = true;
    requestAnimationFrame(() => {
      endoEmitScheduled = false;
      if (endoscopyActive) emitEndoscopyState();
    });
  };
  const onEndoDown = (ev: PointerEvent) => {
    if (!endoscopyActive || ev.button !== 0) return;
    endoDrag = { x: ev.clientX, y: ev.clientY };
  };
  const onEndoMove = (ev: PointerEvent) => {
    if (!endoscopyActive || !endoDrag) return;
    const dx = ev.clientX - endoDrag.x;
    const dy = ev.clientY - endoDrag.y;
    endoDrag = { x: ev.clientX, y: ev.clientY };
    endoRig.rotate(-dx * 0.24, -dy * 0.24);
    scheduleEndoEmit();
  };
  const onEndoUp = () => {
    if (endoDrag) {
      endoDrag = null;
      endoRig.invalidateShadow();
      if (endoscopyActive) emitEndoscopyState();
    }
  };
  const onEndoKey = (ev: KeyboardEvent) => {
    if (!endoscopyActive) return;
    const tag = (ev.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
    const k = ev.key.toLowerCase();
    if (k === 'w') { endoRig.tryMove(0.0025, 0, 0, getEndoscopyColliders()); emitEndoscopyState(); }
    else if (k === 's') { endoRig.tryMove(-0.0025, 0, 0, getEndoscopyColliders()); emitEndoscopyState(); }
    else if (k === 'a') { endoRig.rotate(5, 0); emitEndoscopyState(); }
    else if (k === 'd') { endoRig.rotate(-5, 0); emitEndoscopyState(); }
    else if (k === 'q') { endoRig.rotate(0, 4); emitEndoscopyState(); }
    else if (k === 'e') { endoRig.rotate(0, -4); emitEndoscopyState(); }
  };
  renderer.domElement.addEventListener('pointerdown', onEndoDown);
  window.addEventListener('pointermove', onEndoMove);
  window.addEventListener('pointerup', onEndoUp);
  window.addEventListener('keydown', onEndoKey);

  const resize = (): void => {
    const width = container.clientWidth;
    const height = container.clientHeight;
    if (width === 0 || height === 0) return;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    endoRig.camera.aspect = width / height;
    endoRig.camera.updateProjectionMatrix();
  };

  let animationFrameId = 0;
  let frameCount = 0;
  let statsWindowStart = performance.now();
  let lastStats: RenderStats = { fps: 0, frameMs: 0, triangles: 0, drawCalls: 0 };

  const renderOnce = (now: number): void => {
    if (endoscopyActive && sioAsset) {
      const width = container.clientWidth || 1280;
      const height = container.clientHeight || 720;
      const needShadowRefresh = endoRig.consumeShadowDirty();
      endoRig.probeGroup.visible = false;
      endoRig.overviewLandmarkMarker.visible = false;
      endoRig.landmarkMarker.visible = endoRig.isLandmarkPinVisible();
      keyLight.castShadow = false;
      multiSpotRig.shadowSpotLight.castShadow = false;
      multiSpotRig.overlayGroup.visible = false;
      uniforms.uMultiSpotMode.value = 0.0;
      uniforms.uMultiSpotShadowIdx.value = -1;
      const endoShadow = shadowEnabled;
      endoRig.spotLight.castShadow = endoShadow;
      // Keep shadow map 1:1 synchronized with uShadowMatrix on every dirty frame (0ms cost when idle, 0 tearing while dragging).
      const willRenderShadow = endoShadow && (!endoRig.spotLight.shadow.map || needShadowRefresh);
      if (willRenderShadow) {
        renderer.shadowMap.needsUpdate = true;
      }

      // Cull external great vessels during internal RA view & shadow pass (invisible inside closed atrium -> ~40% fewer tris!)
      const savedVesselVis: boolean[] = [];
      for (const e of sioAsset.entries) {
        if (e.role === 'vessel') {
          savedVesselVis.push(e.mesh.visible);
          e.mesh.visible = false;
        }
      }

      // Configure endoscopic headlamp + perspective shadow map inside Right Atrium
      uniforms.uLights.value.set(0, 1, 0);
      uniforms.uLightGain.value.set(0, endoRig.torch.intensity, 0, endoRig.torch.ambientGain);
      endoRig.getTorchPosition(uniforms.uSpotPos.value);
      endoRig.getTorchDirection(uniforms.uSpotDir.value);
      const [cOuter, cInner] = endoRig.getConeCosines();
      uniforms.uCone.value.set(cOuter, cInner);
      uniforms.uSpotRange.value = 0.056;
      uniforms.uShadowSource.value = 1.0;
      uniforms.uShadowEnabled.value = endoShadow ? 1.0 : 0.0;
      uniforms.uShadowBias.value = 0.00035;
      uniforms.uShadowNormalBias.value = 0.00016;
      uniforms.uShadowTexel.value.set(1 / 1024, 1 / 1024);
      uniforms.uClipEnabled.value = false;
      sourceSlice.update(false, uniforms.uClipPlane.value);
      caps.update(false, 1);

      if (willRenderShadow) {
        endoRig.spotLight.shadow.updateMatrices(endoRig.spotLight);
        uniforms.uShadowMatrix.value.copy(endoRig.spotLight.shadow.matrix);
      }
      if (endoShadow && endoRig.spotLight.shadow.map) {
        uniforms.uShadowMap.value = endoRig.spotLight.shadow.map.texture;
      }

      // 1. Main Finite-FOV Endoscopic Viewport
      renderer.setScissorTest(false);
      renderer.setViewport(0, 0, width, height);
      renderer.render(scene, endoRig.camera);
      if (endoShadow && endoRig.spotLight.shadow.map && uniforms.uShadowMap.value !== endoRig.spotLight.shadow.map.texture) {
        uniforms.uShadowMap.value = endoRig.spotLight.shadow.map.texture;
        endoRig.spotLight.shadow.updateMatrices(endoRig.spotLight);
        uniforms.uShadowMatrix.value.copy(endoRig.spotLight.shadow.matrix);
        renderer.render(scene, endoRig.camera);
      }

      // 2. Synchronized Overview Picture-in-Picture (bottom-right of central viewport, PMC1767040)
      let vi = 0;
      for (const e of sioAsset.entries) {
        if (e.role === 'vessel') {
          e.mesh.visible = savedVesselVis[vi++] ?? true;
        }
      }
      const pipW = Math.min(300, Math.floor(width * 0.34));
      const pipH = Math.round((pipW * 196) / 300);
      const pipX = width - pipW - 12;
      const pipY = 12;
      if (pipW > 80 && pipH > 60 && pipX > 0) {
        endoRig.overviewCamera.aspect = pipW / pipH;
        endoRig.overviewCamera.updateProjectionMatrix();
        endoRig.spotLight.castShadow = false;
        endoRig.probeGroup.visible = true;
        endoRig.landmarkMarker.visible = false;
        endoRig.overviewLandmarkMarker.visible = true;

        // Open superior heart roof just above the RA landmark so the probe & landmark inside RA are clearly visible
        uniforms.uClipEnabled.value = true;
        uniforms.uClipPlane.value.set(0, 1, 0, -(SIO_RA_ENDOSCOPY_CONFIG.landmark.position[1] + 0.012));
        uniforms.uShadowEnabled.value = 0.0;
        uniforms.uShadowSource.value = 0.0;
        uniforms.uSpotRange.value = 0.0;
        uniforms.uLights.value.set(1, 0.35, 0);
        uniforms.uLightGain.value.set(1.05, 0.35, 0, 0.85);
        uniforms.uDirection.value.set(0.35, 0.85, 0.4).normalize();

        renderer.setScissorTest(true);
        renderer.setViewport(pipX, pipY, pipW, pipH);
        renderer.setScissor(pipX, pipY, pipW, pipH);
        renderer.clearDepth();
        renderer.render(scene, endoRig.overviewCamera);

        renderer.setScissorTest(false);
        renderer.setViewport(0, 0, width, height);
        endoRig.probeGroup.visible = false;
        endoRig.overviewLandmarkMarker.visible = false;
        uniforms.uClipEnabled.value = false;
      }
      return;
    }

    if (flight) {
      const t = Math.min(1, (now - flight.start) / 500);
      const k = 1 - (1 - t) ** 3;
      camera.position.lerpVectors(flight.from, flight.end, k);
      controls.target.lerpVectors(flight.target, flight.focus, k);
      if (t === 1) flight = null;
    }
    controls.update();
    const dt = Math.min(0.1, Math.max(0, (now - previous) / 1000));
    if (cardiacPlaying && canDeformSio()) {
      cardiacPhase = (cardiacPhase + dt * (cardiacSpeedBpm / 60)) % 1;
      if (now - lastCardiacUiEmit >= 65) {
        lastCardiacUiEmit = now;
        emitCardiacState();
      }
    }
    cardiacMotion.applyPhase(cardiacPhase, canDeformSio());
    previous = now;
    syncPointLight();
    uniforms.uSpotPos.value.copy(camera.position);
    camera.getWorldDirection(uniforms.uSpotDir.value);

    // Sync real shadow pass toggle and update shadow matrix BEFORE main draw (0-frame lag).
    let activeShadow = false;
    let activeShadowLight: THREE.DirectionalLight | THREE.SpotLight = keyLight;
    if (sioAsset) {
      keyLight.castShadow = false;
      gizmoGroup.visible = false;
      activeShadow = multiSpotRig.syncUniformsAndVisuals(uniforms, shadowEnabled, multiSpotOverlaysActive, camera);
      activeShadowLight = multiSpotRig.shadowSpotLight;
    }

    // Update source slice plane & auto-pause stencil cap while unlit source slice is visible to avoid Z-fighting.
    sourceSlice.update(uniforms.uClipEnabled.value, uniforms.uClipPlane.value);
    const sliceVisible = sourceSlice.mesh.visible;
    const showStencil = uniforms.uClipEnabled.value && stencilEnabled && !sliceVisible;
    caps.update(showStencil, 1);

    const renderCam = getActiveLabCamera();
    if (wireframeOverlayGroup.visible && sioAsset) {
      for (let i = 0; i < wireframeOverlayGroup.children.length; i++) {
        const src = sioAsset.entries[i];
        if (src) wireframeOverlayGroup.children[i].visible = src.mesh.visible;
      }
    }

    if (splitCompare.enabled && !endoscopyActive && sioAsset) {
      const w = container.clientWidth;
      const h = container.clientHeight;
      const splitX = Math.max(1, Math.min(w - 1, Math.round(w * splitCompare.ratio)));
      renderer.setScissorTest(true);
      renderer.setScissor(0, 0, splitX, h);
      renderer.setViewport(0, 0, w, h);
      renderer.render(scene, renderCam);

      const savedMats = sioAsset.entries.map((e) => e.mesh.material);
      const savedMode = currentMode;
      currentMode = splitCompare.rightMode;
      refreshSioMaterials();
      renderer.setScissor(splitX, 0, w - splitX, h);
      renderer.render(scene, renderCam);
      currentMode = savedMode;
      sioAsset.entries.forEach((e, idx) => {
        e.mesh.material = savedMats[idx];
      });
      renderer.setScissorTest(false);
    } else {
      renderer.render(scene, renderCam);
    }

    // On the very first shadowed frame, shadow.map is allocated during renderer.render -> bind immediately & re-render once.
    if (activeShadow && activeShadowLight.shadow.map && uniforms.uShadowMap.value !== activeShadowLight.shadow.map.texture) {
      uniforms.uShadowMap.value = activeShadowLight.shadow.map.texture;
      activeShadowLight.shadow.updateMatrices(activeShadowLight);
      uniforms.uShadowMatrix.value.copy(activeShadowLight.shadow.matrix);
      renderer.render(scene, renderCam);
    }

    if (callbacks.onMeasureLabels) {
      const labels = !endoscopyActive && measureTool.getCount() > 0
        ? measureTool.projectLabels(renderCam, container.clientWidth, container.clientHeight)
        : [];
      callbacks.onMeasureLabels(labels);
    }
  };

  const render = (): void => {
    const now = performance.now();
    renderOnce(now);

    if (hover) {
      const { clientX: x, clientY: y } = hover;
      hover = null;
      if (!endoscopyActive) {
        const data = pick(x, y)?.userData;
        renderer.domElement.style.cursor = data ? 'pointer' : '';
        const suffix = data?.isPathology ? 'L5' : data?.fmaId ?? (data?.isSioHeart ? `SIO:${String(data.sioLabelIds)}` : '');
        callbacks.onHover?.(data ? `${data.nameVi}${suffix ? ' · ' + suffix : ''}` : '', x, y);
      }
    }

    frameCount += 1;
    const windowMs = now - statsWindowStart;
    if (windowMs >= 400) {
      const fps = Math.round((frameCount * 1000) / windowMs);
      const frameMs = Math.round((windowMs / frameCount) * 10) / 10;
      lastStats = {
        fps,
        frameMs,
        triangles: renderer.info.render.triangles,
        drawCalls: renderer.info.render.calls,
      };
      callbacks.onStats?.(lastStats);
      frameCount = 0;
      statsWindowStart = now;
    }

    animationFrameId = requestAnimationFrame(render);
  };

  camera.position.set(0.081, 0.238, 0.267);
  controls.target.set(0.026, 0.196, 0.012);
  controls.update();
  syncKeyLight();
  syncPointLight();
  resize();
  const resizeObserver = new ResizeObserver(() => resize());
  resizeObserver.observe(container);
  window.addEventListener('resize', resize);
  render();

  const manager: SceneManager = {
    camera,
    scene,
    setMode(mode) {
      currentMode = mode;
      refreshSioMaterials();
    },
    setLight(index, enabled) {
      uniforms.uLights.value.setComponent(index, Number(enabled));
      syncKeyLight();
    },
    setKeyLightAngles(azimuthDeg, elevationDeg) {
      keyAzimuthDeg = azimuthDeg;
      keyElevationDeg = elevationDeg;
      syncKeyLight();
    },
    setPointLightAngle(angleDeg) {
      pointAngleDeg = angleDeg;
      syncPointLight();
    },
    setLightGains(gains) {
      const g = uniforms.uLightGain.value;
      if (gains.key !== undefined) g.x = gains.key;
      if (gains.spot !== undefined) g.y = gains.spot;
      if (gains.point !== undefined) g.z = gains.point;
      if (gains.ambient !== undefined) g.w = gains.ambient;
    },
    setLightingTerms(terms) {
      Object.assign(lightingTerms, terms);
      uniforms.uTerms.value.set(
        Number(lightingTerms.ambient),
        Number(lightingTerms.diffuse),
        Number(lightingTerms.specular),
        Number(lightingTerms.sss),
      );
    },
    setShadowEnabled(enabled) {
      shadowEnabled = enabled;
      uniforms.uShadowEnabled.value = enabled ? 1.0 : 0.0;
    },
    setShadowParams(patch) {
      if (patch.bias !== undefined) uniforms.uShadowBias.value = patch.bias;
      if (patch.normalBias !== undefined) uniforms.uShadowNormalBias.value = patch.normalBias;
      if (patch.mapSize !== undefined) {
        const s = patch.mapSize;
        if (multiSpotRig.shadowSpotLight.shadow.map) {
          multiSpotRig.shadowSpotLight.shadow.map.dispose();
          multiSpotRig.shadowSpotLight.shadow.map = null;
        }
        multiSpotRig.shadowSpotLight.shadow.mapSize.set(s, s);
        uniforms.uShadowTexel.value.set(1 / s, 1 / s);
      }
    },
    setToneMapping(mode, exposure) {
      const nextTm = mode === 'aces' ? THREE.ACESFilmicToneMapping : THREE.NoToneMapping;
      if (renderer.toneMapping !== nextTm) {
        renderer.toneMapping = nextTm;
        materials.forEach((m) => {
          m.needsUpdate = true;
        });
      }
      if (exposure !== undefined) {
        renderer.toneMappingExposure = THREE.MathUtils.clamp(exposure, 0.4, 2.2);
      }
    },
    setDebugPass(pass) {
      uniforms.uDebugPass.value = pass;
    },
    setWireframeOverlay(enabled) {
      wireframeOverlayUserOn = enabled;
      wireframeOverlayGroup.visible = enabled && !endoscopyActive;
      if (enabled && sioAsset && wireframeOverlayGroup.children.length === 0) {
        for (const e of sioAsset.entries) {
          const wf = new THREE.Mesh(e.mesh.geometry, wireframeOverlayMat);
          wf.visible = e.mesh.visible;
          wf.renderOrder = 8;
          wireframeOverlayGroup.add(wf);
        }
      }
    },
    setMeasureMode(active) {
      measureMode = active;
      renderer.domElement.style.cursor = active ? 'crosshair' : '';
    },
    clearMeasurements() {
      measureTool.clearAll();
      callbacks.onMeasureLabels?.([]);
    },
    getMeasurementCount: () => measureTool.getCount(),
    setSplitCompare(enabled, rightMode, ratio) {
      splitCompare.enabled = enabled;
      if (rightMode !== undefined) splitCompare.rightMode = rightMode;
      if (ratio !== undefined) splitCompare.ratio = THREE.MathUtils.clamp(ratio, 0.1, 0.9);
    },
    exportScenePreset: () => ({
      schema: 'sio-cardiac-lab-preset-v1',
      camera: {
        position: camera.position.toArray().map((v) => Math.round(v * 10000) / 10000),
        target: controls.target.toArray().map((v) => Math.round(v * 10000) / 10000),
        projection: cameraProjection,
      },
      shader: currentMode,
      debugPass: uniforms.uDebugPass.value,
      toneMapping: renderer.toneMapping === THREE.ACESFilmicToneMapping ? 'aces' : 'linear',
      exposure: Math.round(renderer.toneMappingExposure * 100) / 100,
      ambientGain: uniforms.uLightGain.value.w,
      shadowEnabled,
      shadowBias: uniforms.uShadowBias.value,
      shadowNormalBias: uniforms.uShadowNormalBias.value,
      cardiacPhase: Math.round(cardiacPhase * 100) / 100,
      spots: multiSpotRig.getSnapshot(),
    }),
    importScenePreset: (data) => {
      const cam = data.camera as { position?: [number, number, number]; target?: [number, number, number]; projection?: 'perspective' | 'orthographic' } | undefined;
      if (cam?.position && cam?.target) {
        cancelFlight();
        camera.position.set(...cam.position);
        controls.target.set(...cam.target);
        controls.update();
      }
      if (cam?.projection) {
        cameraProjection = cam.projection;
        if (cam.projection === 'orthographic') syncOrthoCamera();
      }
      if (typeof data.shader === 'string' && modes.includes(data.shader as Mode)) {
        currentMode = data.shader as Mode;
        refreshSioMaterials();
      }
      if (typeof data.debugPass === 'number') uniforms.uDebugPass.value = data.debugPass;
      if (typeof data.ambientGain === 'number') uniforms.uLightGain.value.w = data.ambientGain;
      if (typeof data.cardiacPhase === 'number' && canDeformSio()) {
        cardiacPlaying = false;
        cardiacPhase = Math.max(0, Math.min(0.99, data.cardiacPhase));
        cardiacMotion.applyPhase(cardiacPhase, cardiacPhase >= 1e-5);
        emitCardiacState();
      }
      emitMultiSpotState();
    },
    setLightGizmoVisible(visible) {
      lightGizmoVisible = visible;
      syncKeyLight();
    },
    setStencilEnabled(enabled) {
      stencilEnabled = enabled;
    },
    setClip(axis, offset) {
      uniforms.uClipEnabled.value = axis !== 'off';
      uniforms.uClipPlane.value.set(Number(axis === 'X'), Number(axis === 'Y'), Number(axis === 'Z'), -offset);
    },
    enterSioHeartLab,
    setSioMeshVariant,
    getSioMeshVariant: () => sioMeshVariant,
    setSioPericardiumVisible(visible) {
      sioPericardiumVisible = visible;
      sioNodeVisOverrides.delete('pericardium');
      applySioVisibility();
    },
    setSioVesselsVisible(visible) {
      sioVesselsVisible = visible;
      if (sioAsset) {
        for (const e of sioAsset.entries) {
          if (e.role === 'vessel') sioNodeVisOverrides.delete(e.nodeKey);
        }
      }
      applySioVisibility();
    },
    getSioNodes() {
      if (!sioAsset) return [];
      return sioAsset.entries.map((e) => ({
        nodeKey: e.nodeKey,
        nameVi: String(e.mesh.userData.nameVi ?? e.nodeKey),
        sioLabelText: Array.isArray(e.meta.sio_label_ids) ? e.meta.sio_label_ids.join('/') : '',
        role: e.role,
        visible: e.mesh.visible,
        selected: e.mesh === selectedMesh,
      }));
    },
    setSioNodeVisible(nodeKey, visible) {
      sioIsolatedKey = null;
      sioNodeVisOverrides.set(nodeKey, visible);
      if (nodeKey === 'pericardium') sioPericardiumVisible = visible;
      applySioVisibility();
    },
    isolateSioNode(nodeKey) {
      sioIsolatedKey = nodeKey;
      applySioVisibility();
    },
    selectSioNode(nodeKey) {
      if (!sioAsset || !nodeKey) {
        setSelectedMesh(null);
        return;
      }
      const hit = sioAsset.entries.find((e) => e.nodeKey === nodeKey);
      setSelectedMesh(hit ? hit.mesh : null);
    },
    isSioIsolated: () => sioIsolatedKey !== null,
    async setSourceSlice(mode, alpha) {
      if (mode !== 'off') {
        // CT/RGB source slices are registered strictly to static reference geometry (phase 0%); snapshot phase for restore on off.
        if (currentSourceSliceMode === 'off' && cardiacPhase >= 1e-5) {
          savedPhaseBeforeSlice = cardiacPhase;
        }
        resetCardiacStatic();
      } else if (currentSourceSliceMode !== 'off' && savedPhaseBeforeSlice !== null && canDeformSio()) {
        const restoreP = savedPhaseBeforeSlice;
        savedPhaseBeforeSlice = null;
        cardiacPhase = restoreP;
        cardiacMotion.applyPhase(cardiacPhase, true);
        emitCardiacState();
      }
      currentSourceSliceMode = mode;
      if (alpha !== undefined) sourceSlice.setOpacity(alpha);
      await sourceSlice.setMode(mode);
    },
    getSourceSliceMode: () => currentSourceSliceMode,
    viewHeartSection,
    resetHeartCamera,
    snapCameraToAxis,
    setCameraProjection: (proj) => {
      cameraProjection = proj;
      if (proj === 'orthographic') syncOrthoCamera();
    },
    getCameraProjection: () => cameraProjection,
    setCameraLocked: (locked) => {
      cameraLocked = locked;
      if (!endoscopyActive) controls.enabled = !locked;
    },
    isCameraLocked: () => cameraLocked,
    enterSioEndoscopy,
    exitSioEndoscopy,
    isEndoscopyActive: () => endoscopyActive,
    setEndoscopyPosePreset(presetId) {
      const p = SIO_RA_ENDOSCOPY_CONFIG.poses[presetId];
      endoRig.setPoseFromLookAt(p.position, p.lookAt);
      emitEndoscopyState();
    },
    moveEndoscope(forwardM, strafeM = 0, verticalM = 0) {
      const r = endoRig.tryMove(forwardM, strafeM, verticalM, getEndoscopyColliders());
      emitEndoscopyState();
      return r;
    },
    rotateEndoscope(deltaYawDeg, deltaPitchDeg) {
      endoRig.rotate(deltaYawDeg, deltaPitchDeg);
      emitEndoscopyState();
    },
    setEndoscopyTorch(partial) {
      endoRig.setTorch(partial);
      emitEndoscopyState();
    },
    applyEndoscopyTorchPreset(presetId) {
      endoRig.applyTorchPreset(SIO_RA_ENDOSCOPY_CONFIG.torchPresets[presetId]);
      emitEndoscopyState();
    },
    setEndoscopyLandmarkPinVisible(visible) {
      endoRig.setLandmarkPinVisible(visible);
      emitEndoscopyState();
    },
    getEndoscopyState: () => endoRig.getSnapshot(endoscopyActive, getEndoscopyColliders()),
    setCardiacPlaying(playing) {
      if (!canDeformSio()) {
        cardiacPlaying = false;
        emitCardiacState();
        return;
      }
      if (playing && sourceSlice.mesh.visible) {
        void sourceSlice.setMode('off');
      }
      cardiacPlaying = playing;
      previous = performance.now();
      emitCardiacState();
    },
    setCardiacPhase(phase01) {
      if (!canDeformSio()) {
        resetCardiacStatic();
        return;
      }
      const wrapped = (((phase01 % 1) + 1) % 1);
      if (wrapped >= 1e-5 && sourceSlice.mesh.visible) {
        void sourceSlice.setMode('off');
      }
      cardiacPlaying = false;
      cardiacPhase = wrapped;
      cardiacMotion.applyPhase(cardiacPhase, true);
      emitCardiacState();
    },
    setCardiacSpeedBpm(bpm) {
      cardiacSpeedBpm = THREE.MathUtils.clamp(bpm, 20, 120);
      emitCardiacState();
    },
    resetCardiacStatic,
    getCardiacDynamicState: buildCardiacState,
    getMultiSpotState: () => multiSpotRig.getSnapshot(),
    addMultiSpot() {
      const id = multiSpotRig.addSpot();
      emitMultiSpotState();
      return id;
    },
    removeMultiSpot(id) {
      const ok = multiSpotRig.removeSpot(id);
      emitMultiSpotState();
      return ok;
    },
    selectMultiSpot(id) {
      multiSpotRig.selectSpot(id);
      emitMultiSpotState();
    },
    setMultiSpotName(id, name) {
      multiSpotRig.setName(id, name);
      emitMultiSpotState();
    },
    setMultiSpotEnabled(id, enabled) {
      multiSpotRig.setEnabled(id, enabled);
      emitMultiSpotState();
    },
    setMultiSpotShadowCaster(id) {
      multiSpotRig.setShadowCaster(id);
      emitMultiSpotState();
    },
    setMultiSpotPosition(id, x, y, z, keepDirection = false) {
      multiSpotRig.setPosition(id, x, y, z, keepDirection);
      emitMultiSpotState();
    },
    setMultiSpotTarget(id, x, y, z) {
      multiSpotRig.setTarget(id, x, y, z);
      emitMultiSpotState();
    },
    setMultiSpotAimAngles(id, azimuthDeg, elevationDeg) {
      multiSpotRig.setAimAngles(id, azimuthDeg, elevationDeg);
      emitMultiSpotState();
    },
    setMultiSpotParams(id, patch) {
      multiSpotRig.setParams(id, patch);
      emitMultiSpotState();
    },
    setMultiSpotToolMode(mode) {
      multiSpotRig.setToolMode(mode);
      emitMultiSpotState();
    },
    setMultiSpotConesVisible(visible) {
      multiSpotRig.setConesVisible(visible);
      emitMultiSpotState();
    },
    setMultiSpotOverlaysActive(active) {
      multiSpotOverlaysActive = active;
      emitMultiSpotState();
    },
    applyTwoLightDemoPreset() {
      multiSpotRig.applyTwoLightPreset(SIO_HEART_SECTIONS.Y.offset);
      emitMultiSpotState();
    },
    getMultiSpotScreenCoords(id) {
      return {
        head: multiSpotRig.getLightScreenPosition(id, camera, renderer.domElement),
        target: multiSpotRig.getTargetScreenPosition(id, camera, renderer.domElement),
      };
    },
    getSioTimings: () => ({
      glbLoadMs: sioAsset?.loadTimeMs ?? null,
      sliceTimings: { ...sourceSlice.timings },
    }),
    capturePng() {
      renderOnce(performance.now());
      return new Promise((resolve, reject) =>
        renderer.domElement.toBlob(
          (blob) => (blob ? resolve(blob) : reject(new Error('Không thể tạo PNG.'))),
          'image/png',
        ),
      );
    },
    clearSelection() {
      setSelectedMesh(null);
    },
    isLabFloorVisible: () => labFloorUserVisible,
    setLabFloorVisible: (visible: boolean) => {
      labFloorUserVisible = visible;
      if (!endoscopyActive) labFloor.visible = visible;
    },
    dispose: () => {
      cancelAnimationFrame(animationFrameId);
      resizeObserver.disconnect();
      window.removeEventListener('resize', resize);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('pointermove', onSpotDragMove);
      window.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('pointerdown', onEndoDown);
      window.removeEventListener('pointermove', onEndoMove);
      window.removeEventListener('pointerup', onEndoUp);
      window.removeEventListener('keydown', onEndoKey);
      multiSpotRig.dispose();
      measureTool.dispose();
      wireframeOverlayMat.dispose();
      endoRig.dispose();
      cardiacMotion.dispose();
      caps.dispose();
      sourceSlice.dispose();
      renderer.domElement.removeEventListener('pointermove', moveHover);
      renderer.domElement.removeEventListener('pointerleave', clearHover);
      controls.removeEventListener('start', cancelFlight);
      controls.dispose();
      for (const a of Object.values(sioAssets)) {
        if (!a) continue;
        for (const { mesh } of a.entries) mesh.geometry.dispose();
      }
      materials.forEach((material) => material.dispose());
      clippedDepthMat.dispose();
      clippedDepthMatWall.dispose();
      clippedDepthMatEnv.dispose();
      floorGeo.dispose();
      floorMat.dispose();
      gizmoBulb.geometry.dispose();
      (gizmoBulb.material as THREE.Material).dispose();
      gizmoLineGeo.dispose();
      gizmoLineMat.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    },
  };

  // Expose reproducible read/control hook for browser QA (GPU renderer, timings, frame sampling, exact camera/light/clip).
  const gl = renderer.getContext();
  const dbgExt = gl.getExtension('WEBGL_debug_renderer_info');
  const gpuRenderer = dbgExt ? String(gl.getParameter(dbgExt.UNMASKED_RENDERER_WEBGL)) : String(gl.getParameter(gl.RENDERER));
  const gpuVendor = dbgExt ? String(gl.getParameter(dbgExt.UNMASKED_VENDOR_WEBGL)) : String(gl.getParameter(gl.VENDOR));

  (window as unknown as Record<string, unknown>).__ANATOMY_LAB__ = {
    manager,
    getGpuInfo: () => ({
      renderer: gpuRenderer,
      vendor: gpuVendor,
      webglVersion: String(gl.getParameter(gl.VERSION)),
      viewport: [renderer.domElement.clientWidth, renderer.domElement.clientHeight],
      dpr: renderer.getPixelRatio(),
    }),
    getStats: () => ({ ...lastStats }),
    getTimings: () => manager.getSioTimings(),
    getSioInfo: () =>
      sioAsset
        ? {
            variant: sioMeshVariant,
            assemblyId: sioAsset.manifest.assembly_id,
            frameId: sioAsset.manifest.frame_id,
            glbUrl: sioAsset.manifest.glb_url,
            glbSha256: sioAsset.manifest.glb_sha256,
            totalTriangles: sioAsset.totalTriangles,
            nodeCount: sioAsset.entries.length,
            heartCenter: sioAsset.heartCenter.toArray(),
            boundsMin: sioAsset.bounds.min.toArray(),
            boundsMax: sioAsset.bounds.max.toArray(),
          }
        : null,
    getWebglError: () => gl.getError(),
    setCamera: (pos: [number, number, number], target: [number, number, number]) => {
      cancelFlight();
      camera.position.set(...pos);
      controls.target.set(...target);
      controls.update();
    },
    setEndoPoseDirect: (pos: [number, number, number], yawDeg: number, pitchDeg: number) => {
      endoRig.setPoseDirect(pos, yawDeg, pitchDeg);
      emitEndoscopyState();
    },
    setEndoLookAt: (pos: [number, number, number], target: [number, number, number]) => {
      endoRig.setPoseFromLookAt(pos, target);
      emitEndoscopyState();
    },
    getEndoState: () => endoRig.getSnapshot(endoscopyActive, getEndoscopyColliders()),
    setCardiacPhase: (phase01: number) => manager.setCardiacPhase(phase01),
    setCardiacPlaying: (playing: boolean) => manager.setCardiacPlaying(playing),
    resetCardiacStatic: () => manager.resetCardiacStatic(),
    getCardiacDynamicState: () => manager.getCardiacDynamicState(),
    getMultiSpotState: () => manager.getMultiSpotState(),
    getMultiSpotScreenCoords: (id: string) => manager.getMultiSpotScreenCoords(id),
    forceRender: () => renderOnce(performance.now()),
    measureFrames: (count = 20) =>
      new Promise<{ frames: number; meanMs: number; medianMs: number; fps: number; triangles: number; drawCalls: number }>((resolve) => {
        const samples: number[] = [];
        let last = performance.now();
        const step = () => {
          const now = performance.now();
          samples.push(now - last);
          last = now;
          if (samples.length >= count) {
            const sorted = [...samples].sort((a, b) => a - b);
            const meanMs = samples.reduce((a, b) => a + b, 0) / samples.length;
            const medianMs = sorted[Math.floor(sorted.length / 2)];
            resolve({
              frames: samples.length,
              meanMs: Math.round(meanMs * 100) / 100,
              medianMs: Math.round(medianMs * 100) / 100,
              fps: Math.round((1000 / Math.max(medianMs, 0.1)) * 10) / 10,
              triangles: renderer.info.render.triangles,
              drawCalls: renderer.info.render.calls,
            });
            return;
          }
          requestAnimationFrame(step);
        };
        requestAnimationFrame(() => {
          last = performance.now();
          requestAnimationFrame(step);
        });
      }),
  };

  return manager;
}
