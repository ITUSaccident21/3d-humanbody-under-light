import * as THREE from 'three';
import type { createUniforms } from '../shaders/commonUniforms';

export const MAX_MULTI_SPOTS = 4;

export type MultiSpotToolMode = 'select' | 'move' | 'rotate';

export interface MultiSpotItem {
  id: string;
  name: string;
  enabled: boolean;
  position: [number, number, number];
  target: [number, number, number];
  azimuthDeg: number;
  elevationDeg: number;
  intensity: number; // 0.0 .. 2.2
  coneDeg: number;   // Full opening angle in degrees (15 .. 80)
  penumbra: number;  // 0.0 .. 0.8
  color: string;     // Hex color tint e.g. '#ffffff'
}

export interface MultiSpotSnapshot {
  lights: MultiSpotItem[];
  selectedId: string | null;
  shadowCasterId: string | null;
  activeShadowIndex: number; // 0..3 when designated caster is ON, -1 when OFF/deleted/unassigned
  shadowStatusText: string;
  toolMode: MultiSpotToolMode;
  conesVisible: boolean;
  maxLights: number;
}

interface InternalSpot {
  id: string;
  name: string;
  enabled: boolean;
  position: THREE.Vector3;
  target: THREE.Vector3;
  intensity: number;
  coneDeg: number;
  penumbra: number;
  color: string;
}

interface SpotVisual {
  group: THREE.Group;
  headMesh: THREE.Mesh;
  headHit: THREE.Mesh;
  haloRing: THREE.LineLoop;
  outerCone: THREE.LineSegments;
  innerCone: THREE.LineLoop;
  aimRay: THREE.Line;
  targetMesh: THREE.Mesh;
  targetHit: THREE.Mesh;
  targetRing: THREE.LineLoop;
}

export interface MultiSpotDragState {
  spotId: string;
  kind: 'head' | 'axis' | 'target';
  axis?: 'x' | 'y' | 'z';
  plane: THREE.Plane;
  startHit: THREE.Vector3;
  startPos: THREE.Vector3;
  startTarget: THREE.Vector3;
  keepDirection: boolean;
}

// Default studio spawn offsets around heartCenter so newly added spotlights illuminate distinct aspects.
const SPAWN_SLOTS: readonly {
  name: string;
  offset: readonly [number, number, number];
  intensity: number;
  coneDeg: number;
  penumbra: number;
  color: string;
}[] = [
  { name: 'Spot 01 · Trước-Phải', offset: [0.16, 0.17, 0.16], intensity: 1.35, coneDeg: 52, penumbra: 0.35, color: '#ffffff' },
  { name: 'Spot 02 · Sau-Trái', offset: [-0.17, 0.15, -0.14], intensity: 1.15, coneDeg: 54, penumbra: 0.42, color: '#ffffff' },
  { name: 'Spot 03 · Trên-Trái', offset: [-0.15, 0.20, 0.14], intensity: 0.95, coneDeg: 50, penumbra: 0.40, color: '#ffffff' },
  { name: 'Spot 04 · Phải-Ngang', offset: [0.20, 0.08, -0.13], intensity: 0.95, coneDeg: 52, penumbra: 0.40, color: '#ffffff' },
];

const COLOR_ACCENT = 0x38bdf8;
const COLOR_SHADOW_RING = 0x7dd3fc;
const COLOR_ROTATE = 0xfacc15;
const COLOR_IDLE = 0xcbd5e1;
const COLOR_MUTED = 0x475569;

function computeAngles(position: THREE.Vector3, target: THREE.Vector3): { azimuthDeg: number; elevationDeg: number } {
  const dir = target.clone().sub(position);
  if (dir.lengthSq() < 1e-8) return { azimuthDeg: 0, elevationDeg: -45 };
  dir.normalize();
  const elevationDeg = THREE.MathUtils.radToDeg(Math.asin(THREE.MathUtils.clamp(dir.y, -0.999, 0.999)));
  const rawAz = THREE.MathUtils.radToDeg(Math.atan2(dir.x, dir.z));
  const azimuthDeg = ((rawAz % 360) + 360) % 360;
  return {
    azimuthDeg: Math.round(azimuthDeg * 10) / 10,
    elevationDeg: Math.round(elevationDeg * 10) / 10,
  };
}

function buildConeUnitSegments(segments = 20): THREE.BufferGeometry {
  // Unit cone from apex (0,0,0) to base ring at z = +1, radius = 1 (scaled dynamically per light)
  const pts: number[] = [];
  for (let i = 0; i < segments; i++) {
    const a0 = (i / segments) * Math.PI * 2;
    const a1 = ((i + 1) / segments) * Math.PI * 2;
    pts.push(Math.cos(a0), Math.sin(a0), 1, Math.cos(a1), Math.sin(a1), 1);
    if (i % 5 === 0) {
      pts.push(0, 0, 0, Math.cos(a0), Math.sin(a0), 1);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  return geo;
}

function buildUnitRing(segments = 24): THREE.BufferGeometry {
  const pts: number[] = [];
  for (let i = 0; i < segments; i++) {
    const a = (i / segments) * Math.PI * 2;
    pts.push(Math.cos(a), Math.sin(a), 0);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  return geo;
}

/**
 * Interactive Multi-Spotlight Rig for SIO Heart Lab (`MAX_MULTI_SPOTS = 4`).
 * - Supports add, select (Outliner or Viewport), direct 3D move (G) & rotate/aim (R),
 *   editable name, cone overlay, intensity, opening angle, penumbra, toggle, and delete.
 * - Enforces STRICT manual single shadow-caster ownership: when the designated shadow
 *   spotlight is turned OFF or DELETED, shadow stops immediately without auto-transferring.
 * Ref: [PHO75]/[BLI77]/[BAR11], Three.js r181 Spot Light cone (NOTES_Lighting_Shading_Models.md §§2,3,5,6).
 */
export class MultiSpotlightRig {
  readonly shadowSpotLight: THREE.SpotLight;
  readonly overlayGroup = new THREE.Group();

  private readonly heartCenter = new THREE.Vector3(0.026, 0.208, 0.014);
  private readonly lights: InternalSpot[] = [];
  private readonly visuals = new Map<string, SpotVisual>();
  private readonly moveGizmoGroup = new THREE.Group();
  private readonly axisPickables: THREE.Object3D[] = [];
  private readonly headGeo = new THREE.SphereGeometry(0.010, 14, 10);
  private readonly hitGeo = new THREE.SphereGeometry(0.022, 10, 8);
  private readonly targetGeo = new THREE.SphereGeometry(0.007, 12, 10);
  private readonly coneGeo = buildConeUnitSegments(20);
  private readonly ringGeo = buildUnitRing(24);

  private selectedId: string | null = null;
  private shadowCasterId: string | null = null;
  private toolMode: MultiSpotToolMode = 'select';
  private conesVisible = true;
  private nextSeq = 1;
  private initialized = false;

  constructor(scene: THREE.Scene) {
    this.overlayGroup.name = 'MultiSpotlightOverlays';
    this.overlayGroup.visible = false;
    scene.add(this.overlayGroup);

    // Single real shadow-casting SpotLight (2048x2048) synchronized with the single user-designated shadow spotlight.
    // Shares clippedDepthMatWall/Env/clippedDepthMat so clipping, stencil, and CONRAD cardiac deformation stay 1:1.
    this.shadowSpotLight = new THREE.SpotLight(0xffffff, 1.0, 1.5, Math.PI / 6, 0.35, 1.0);
    this.shadowSpotLight.castShadow = false;
    this.shadowSpotLight.shadow.mapSize.set(2048, 2048);
    this.shadowSpotLight.shadow.camera.near = 0.06;
    this.shadowSpotLight.shadow.camera.far = 0.95;
    scene.add(this.shadowSpotLight);
    scene.add(this.shadowSpotLight.target);

    this.buildMoveGizmo();
    this.overlayGroup.add(this.moveGizmoGroup);
  }

  private buildMoveGizmo(): void {
    this.moveGizmoGroup.name = 'MultiSpotMoveGizmo';
    this.moveGizmoGroup.visible = false;
    const len = 0.064;
    const axes: readonly { key: 'x' | 'y' | 'z'; dir: THREE.Vector3; color: number }[] = [
      { key: 'x', dir: new THREE.Vector3(1, 0, 0), color: 0xf87171 },
      { key: 'y', dir: new THREE.Vector3(0, 1, 0), color: 0x4ade80 },
      { key: 'z', dir: new THREE.Vector3(0, 0, 1), color: 0x38bdf8 },
    ];
    const up = new THREE.Vector3(0, 1, 0);
    for (const a of axes) {
      const q = new THREE.Quaternion().setFromUnitVectors(up, a.dir);
      const shaft = new THREE.Mesh(
        new THREE.CylinderGeometry(0.0018, 0.0018, len, 8),
        new THREE.MeshBasicMaterial({ color: a.color, depthTest: false, transparent: true, opacity: 0.92 }),
      );
      shaft.position.copy(a.dir).multiplyScalar(len * 0.5);
      shaft.quaternion.copy(q);
      shaft.renderOrder = 20;

      const tip = new THREE.Mesh(
        new THREE.ConeGeometry(0.0055, 0.014, 10),
        new THREE.MeshBasicMaterial({ color: a.color, depthTest: false }),
      );
      tip.position.copy(a.dir).multiplyScalar(len + 0.005);
      tip.quaternion.copy(q);
      tip.renderOrder = 21;

      const hit = new THREE.Mesh(
        new THREE.CylinderGeometry(0.012, 0.012, len + 0.02, 8),
        new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, colorWrite: false }),
      );
      hit.position.copy(a.dir).multiplyScalar((len + 0.01) * 0.5);
      hit.quaternion.copy(q);
      hit.userData = { multiSpotRole: 'axis', gizmoAxis: a.key };

      this.moveGizmoGroup.add(shaft, tip, hit);
      this.axisPickables.push(hit);
    }
  }

  private createVisual(spot: InternalSpot): SpotVisual {
    const group = new THREE.Group();
    group.name = `SpotVis_${spot.id}`;

    const headMesh = new THREE.Mesh(
      this.headGeo,
      new THREE.MeshBasicMaterial({ color: COLOR_ACCENT }),
    );
    headMesh.renderOrder = 14;
    headMesh.userData = { multiSpotId: spot.id, multiSpotRole: 'head' };

    const headHit = new THREE.Mesh(
      this.hitGeo,
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, colorWrite: false }),
    );
    headHit.userData = { multiSpotId: spot.id, multiSpotRole: 'head' };

    const haloRing = new THREE.LineLoop(
      this.ringGeo,
      new THREE.LineBasicMaterial({ color: COLOR_SHADOW_RING, transparent: true, opacity: 0.85 }),
    );
    haloRing.scale.setScalar(0.016);
    haloRing.renderOrder = 14;

    const outerCone = new THREE.LineSegments(
      this.coneGeo,
      new THREE.LineBasicMaterial({ color: COLOR_ACCENT, transparent: true, opacity: 0.78 }),
    );
    outerCone.renderOrder = 12;

    const innerCone = new THREE.LineLoop(
      this.ringGeo,
      new THREE.LineBasicMaterial({ color: COLOR_SHADOW_RING, transparent: true, opacity: 0.45 }),
    );
    innerCone.renderOrder = 12;

    const rayGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(0, 0, 0.1)]);
    const aimRay = new THREE.Line(
      rayGeo,
      new THREE.LineBasicMaterial({ color: COLOR_ACCENT, transparent: true, opacity: 0.72 }),
    );
    aimRay.renderOrder = 13;

    const targetMesh = new THREE.Mesh(
      this.targetGeo,
      new THREE.MeshBasicMaterial({ color: COLOR_ROTATE, depthTest: false }),
    );
    targetMesh.renderOrder = 18;
    targetMesh.userData = { multiSpotId: spot.id, multiSpotRole: 'target' };

    const targetHit = new THREE.Mesh(
      this.hitGeo,
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, colorWrite: false }),
    );
    targetHit.userData = { multiSpotId: spot.id, multiSpotRole: 'target' };

    const targetRing = new THREE.LineLoop(
      this.ringGeo,
      new THREE.LineBasicMaterial({ color: COLOR_ROTATE, depthTest: false, transparent: true, opacity: 0.9 }),
    );
    targetRing.scale.setScalar(0.015);
    targetRing.renderOrder = 18;

    group.add(headMesh, headHit, haloRing, outerCone, innerCone, aimRay, targetMesh, targetHit, targetRing);
    this.overlayGroup.add(group);
    const vis: SpotVisual = {
      group,
      headMesh,
      headHit,
      haloRing,
      outerCone,
      innerCone,
      aimRay,
      targetMesh,
      targetHit,
      targetRing,
    };
    this.visuals.set(spot.id, vis);
    return vis;
  }

  private disposeVisual(id: string): void {
    const vis = this.visuals.get(id);
    if (!vis) return;
    vis.aimRay.geometry.dispose();
    (vis.headMesh.material as THREE.Material).dispose();
    (vis.headHit.material as THREE.Material).dispose();
    (vis.haloRing.material as THREE.Material).dispose();
    (vis.outerCone.material as THREE.Material).dispose();
    (vis.innerCone.material as THREE.Material).dispose();
    (vis.aimRay.material as THREE.Material).dispose();
    (vis.targetMesh.material as THREE.Material).dispose();
    (vis.targetHit.material as THREE.Material).dispose();
    (vis.targetRing.material as THREE.Material).dispose();
    vis.group.removeFromParent();
    this.visuals.delete(id);
  }

  ensureInitialized(heartCenter: THREE.Vector3): void {
    this.heartCenter.copy(heartCenter);
    if (this.initialized) return;
    this.initialized = true;
    const s0 = SPAWN_SLOTS[0];
    const id = this.createInternalSpot(
      s0.name,
      new THREE.Vector3(
        heartCenter.x + s0.offset[0],
        heartCenter.y + s0.offset[1],
        heartCenter.z + s0.offset[2],
      ),
      heartCenter.clone(),
      s0.intensity,
      s0.coneDeg,
      s0.penumbra,
      true,
    );
    this.selectedId = id;
    this.shadowCasterId = id;
  }

  private createInternalSpot(
    name: string,
    position: THREE.Vector3,
    target: THREE.Vector3,
    intensity: number,
    coneDeg: number,
    penumbra: number,
    enabled: boolean,
    color = '#ffffff',
  ): string {
    const id = `spot-${this.nextSeq++}`;
    const spot: InternalSpot = { id, name, enabled, position, target, intensity, coneDeg, penumbra, color };
    this.lights.push(spot);
    this.createVisual(spot);
    return id;
  }

  addSpot(): string | null {
    if (this.lights.length >= MAX_MULTI_SPOTS) return null;
    // Choose a spawn slot whose position is farthest from existing lights to prevent overlap
    let bestSlot = SPAWN_SLOTS[this.lights.length % SPAWN_SLOTS.length];
    let bestMinDist = -1;
    for (const slot of SPAWN_SLOTS) {
      const candidate = new THREE.Vector3(
        this.heartCenter.x + slot.offset[0],
        this.heartCenter.y + slot.offset[1],
        this.heartCenter.z + slot.offset[2],
      );
      let minD = Infinity;
      for (const l of this.lights) {
        minD = Math.min(minD, l.position.distanceTo(candidate));
      }
      if (minD > bestMinDist) {
        bestMinDist = minD;
        bestSlot = slot;
      }
    }
    const labelNum = String(this.nextSeq).padStart(2, '0');
    const suffix = bestSlot.name.includes('·') ? bestSlot.name.split('·')[1].trim() : 'Rọi';
    const name = `Spot ${labelNum} · ${suffix}`;
    const pos = new THREE.Vector3(
      this.heartCenter.x + bestSlot.offset[0],
      this.heartCenter.y + bestSlot.offset[1],
      this.heartCenter.z + bestSlot.offset[2],
    );
    // Newly added light defaults to "Góp sáng" — NEVER steals shadowCasterId!
    const id = this.createInternalSpot(name, pos, this.heartCenter.clone(), bestSlot.intensity, bestSlot.coneDeg, bestSlot.penumbra, true);
    this.selectedId = id;
    return id;
  }

  /**
   * Reproducible 2-light demonstration setup from two opposite directions aimed at the heart cross-section center.
   */
  applyTwoLightPreset(targetY = 0.1965): void {
    for (const l of this.lights) this.disposeVisual(l.id);
    this.lights.length = 0;
    this.nextSeq = 1;
    const t = new THREE.Vector3(this.heartCenter.x, targetY, this.heartCenter.z);
    const id1 = this.createInternalSpot(
      'Spot 01 · Trước-Phải',
      new THREE.Vector3(t.x + 0.16, t.y + 0.17, t.z + 0.17),
      t.clone(),
      1.35,
      50,
      0.34,
      true,
    );
    this.createInternalSpot(
      'Spot 02 · Sau-Trái',
      new THREE.Vector3(t.x - 0.17, t.y + 0.15, t.z - 0.15),
      t.clone(),
      1.15,
      52,
      0.40,
      true,
    );
    this.selectedId = id1;
    this.shadowCasterId = id1;
  }

  selectSpot(id: string | null): void {
    if (id === null) {
      this.selectedId = null;
      return;
    }
    if (this.lights.some((l) => l.id === id)) {
      this.selectedId = id;
    }
  }

  setName(id: string, name: string): void {
    const l = this.lights.find((x) => x.id === id);
    if (!l) return;
    const trimmed = name.trim();
    if (trimmed.length > 0) l.name = trimmed.slice(0, 36);
  }

  /**
   * Toggle a spotlight ON/OFF.
   * STRICT RULE: Turning OFF the designated shadow caster stops shadow immediately
   * and NEVER auto-transfers shadow ownership to another light.
   */
  setEnabled(id: string, enabled: boolean): void {
    const l = this.lights.find((x) => x.id === id);
    if (!l) return;
    l.enabled = enabled;
  }

  /**
   * Explicitly designate a single spotlight to cast shadows (or null for no shadow caster).
   */
  setShadowCaster(id: string | null): void {
    if (id === null) {
      this.shadowCasterId = null;
      return;
    }
    if (this.lights.some((l) => l.id === id)) {
      this.shadowCasterId = id;
    }
  }

  /**
   * Delete a spotlight.
   * STRICT RULE: Deleting the designated shadow caster clears shadowCasterId to null
   * so shadow stops immediately and NEVER auto-transfers to another light.
   */
  removeSpot(id: string): boolean {
    const idx = this.lights.findIndex((x) => x.id === id);
    if (idx < 0) return false;
    this.lights.splice(idx, 1);
    this.disposeVisual(id);
    if (this.shadowCasterId === id) {
      this.shadowCasterId = null;
    }
    if (this.selectedId === id) {
      this.selectedId = this.lights[0]?.id ?? null;
    }
    return true;
  }

  private clampPosition(pos: THREE.Vector3): THREE.Vector3 {
    const offset = pos.clone().sub(this.heartCenter);
    const len = offset.length();
    if (len < 0.13) {
      if (len < 1e-5) offset.set(0, 0.2, 0.2);
      offset.setLength(0.13);
    } else if (len > 0.72) {
      offset.setLength(0.72);
    }
    const out = this.heartCenter.clone().add(offset);
    out.y = Math.max(this.heartCenter.y - 0.09, Math.min(this.heartCenter.y + 0.55, out.y));
    return out;
  }

  setPosition(id: string, x: number, y: number, z: number, keepDirection = false): void {
    const l = this.lights.find((s) => s.id === id);
    if (!l) return;
    const prevPos = l.position.clone();
    const clamped = this.clampPosition(new THREE.Vector3(x, y, z));
    if (keepDirection) {
      const delta = clamped.clone().sub(prevPos);
      l.target.add(delta);
    }
    l.position.copy(clamped);
  }

  setTarget(id: string, x: number, y: number, z: number): void {
    const l = this.lights.find((s) => s.id === id);
    if (!l) return;
    const t = new THREE.Vector3(
      THREE.MathUtils.clamp(x, this.heartCenter.x - 0.25, this.heartCenter.x + 0.25),
      THREE.MathUtils.clamp(y, this.heartCenter.y - 0.22, this.heartCenter.y + 0.25),
      THREE.MathUtils.clamp(z, this.heartCenter.z - 0.25, this.heartCenter.z + 0.25),
    );
    if (t.distanceTo(l.position) >= 0.04) {
      l.target.copy(t);
    }
  }

  setAimAngles(id: string, azimuthDeg: number, elevationDeg: number): void {
    const l = this.lights.find((s) => s.id === id);
    if (!l) return;
    const dist = Math.max(0.08, l.position.distanceTo(l.target));
    const az = THREE.MathUtils.degToRad(azimuthDeg);
    const el = THREE.MathUtils.degToRad(THREE.MathUtils.clamp(elevationDeg, -85, 85));
    const dir = new THREE.Vector3(Math.cos(el) * Math.sin(az), Math.sin(el), Math.cos(el) * Math.cos(az)).normalize();
    l.target.copy(l.position).addScaledVector(dir, dist);
  }

  setParams(id: string, patch: { intensity?: number; coneDeg?: number; penumbra?: number; color?: string }): void {
    const l = this.lights.find((s) => s.id === id);
    if (!l) return;
    if (patch.intensity !== undefined) l.intensity = THREE.MathUtils.clamp(patch.intensity, 0, 2.2);
    if (patch.coneDeg !== undefined) l.coneDeg = THREE.MathUtils.clamp(patch.coneDeg, 15, 80);
    if (patch.penumbra !== undefined) l.penumbra = THREE.MathUtils.clamp(patch.penumbra, 0, 0.8);
    if (patch.color !== undefined && /^#[0-9a-fA-F]{6}$/.test(patch.color)) l.color = patch.color;
  }

  setToolMode(mode: MultiSpotToolMode): void {
    this.toolMode = mode;
  }

  getToolMode(): MultiSpotToolMode {
    return this.toolMode;
  }

  setConesVisible(visible: boolean): void {
    this.conesVisible = visible;
  }

  isConesVisible(): boolean {
    return this.conesVisible;
  }

  getActiveShadowIndex(): number {
    if (!this.shadowCasterId) return -1;
    const idx = this.lights.findIndex((l) => l.id === this.shadowCasterId);
    if (idx < 0) return -1;
    return this.lights[idx].enabled ? idx : -1;
  }

  getSnapshot(): MultiSpotSnapshot {
    const activeIdx = this.getActiveShadowIndex();
    let shadowStatusText = 'Chưa chỉ định đèn đổ bóng';
    if (this.shadowCasterId) {
      const sh = this.lights.find((l) => l.id === this.shadowCasterId);
      if (!sh) shadowStatusText = 'Chưa chỉ định đèn đổ bóng';
      else if (sh.enabled) shadowStatusText = `★ ${sh.name}`;
      else shadowStatusText = `Tắt (${sh.name} đang tắt — không tự chuyển)`;
    }
    return {
      lights: this.lights.map((l) => {
        const { azimuthDeg, elevationDeg } = computeAngles(l.position, l.target);
        return {
          id: l.id,
          name: l.name,
          enabled: l.enabled,
          position: [
            Math.round(l.position.x * 1000) / 1000,
            Math.round(l.position.y * 1000) / 1000,
            Math.round(l.position.z * 1000) / 1000,
          ],
          target: [
            Math.round(l.target.x * 1000) / 1000,
            Math.round(l.target.y * 1000) / 1000,
            Math.round(l.target.z * 1000) / 1000,
          ],
          azimuthDeg,
          elevationDeg,
          intensity: Math.round(l.intensity * 100) / 100,
          coneDeg: Math.round(l.coneDeg),
          penumbra: Math.round(l.penumbra * 100) / 100,
          color: l.color,
        };
      }),
      selectedId: this.selectedId,
      shadowCasterId: this.shadowCasterId,
      activeShadowIndex: activeIdx,
      shadowStatusText,
      toolMode: this.toolMode,
      conesVisible: this.conesVisible,
      maxLights: MAX_MULTI_SPOTS,
    };
  }

  /**
   * Synchronize GLSL uniforms, single active shadow-casting SpotLight, and 3D overlays.
   * Returns true if a real shadow pass is active this frame.
   */
  syncUniformsAndVisuals(
    uniforms: ReturnType<typeof createUniforms>,
    masterShadowEnabled: boolean,
    showOverlays: boolean,
    camera: THREE.Camera,
  ): boolean {
    uniforms.uMultiSpotMode.value = 1.0;
    uniforms.uMultiSpotCount.value = this.lights.length;

    const activeShadowIdx = masterShadowEnabled ? this.getActiveShadowIndex() : -1;
    uniforms.uMultiSpotShadowIdx.value = activeShadowIdx;

    const dirTmp = new THREE.Vector3();
    const zAxis = new THREE.Vector3(0, 0, 1);

    for (let i = 0; i < MAX_MULTI_SPOTS; i++) {
      if (i < this.lights.length) {
        const l = this.lights[i];
        dirTmp.copy(l.target).sub(l.position);
        const dist = Math.max(0.05, dirTmp.length());
        dirTmp.divideScalar(dist);

        const outerHalfRad = THREE.MathUtils.degToRad(l.coneDeg * 0.5);
        const innerHalfRad = outerHalfRad * (1.0 - l.penumbra);
        const outerCos = Math.cos(outerHalfRad);
        const innerCos = Math.cos(innerHalfRad);

        uniforms.uMultiSpotPos.value[i].copy(l.position);
        uniforms.uMultiSpotDir.value[i].copy(dirTmp);
        uniforms.uMultiSpotCone.value[i].set(outerCos, innerCos);
        uniforms.uMultiSpotMeta.value[i].set(l.enabled ? 1.0 : 0.0, l.intensity, 0.0);
        const cObj = new THREE.Color(l.color);
        uniforms.uMultiSpotColor.value[i].set(cObj.r, cObj.g, cObj.b);

        if (i === activeShadowIdx) {
          uniforms.uSpotPos.value.copy(l.position);
          uniforms.uSpotDir.value.copy(dirTmp);
          uniforms.uCone.value.set(outerCos, innerCos);

          this.shadowSpotLight.position.copy(l.position);
          this.shadowSpotLight.target.position.copy(l.target);
          this.shadowSpotLight.angle = THREE.MathUtils.clamp(outerHalfRad, 0.12, 1.25);
          this.shadowSpotLight.penumbra = l.penumbra;
          const distToCenter = l.position.distanceTo(this.heartCenter);
          this.shadowSpotLight.shadow.camera.near = Math.max(0.05, distToCenter - 0.24);
          this.shadowSpotLight.shadow.camera.far = distToCenter + 0.30;
          this.shadowSpotLight.shadow.camera.fov = THREE.MathUtils.clamp(l.coneDeg, 16, 115);
          this.shadowSpotLight.shadow.camera.updateProjectionMatrix();
          this.shadowSpotLight.updateMatrixWorld();
          this.shadowSpotLight.target.updateMatrixWorld();
          this.shadowSpotLight.shadow.updateMatrices(this.shadowSpotLight);
        }

        // Update 3D visual overlay for this spotlight
        const vis = this.visuals.get(l.id);
        if (vis) {
          const isSelected = l.id === this.selectedId;
          const isShadow = l.id === this.shadowCasterId;
          const headColor = !l.enabled
            ? COLOR_MUTED
            : isSelected || isShadow
              ? COLOR_ACCENT
              : COLOR_IDLE;
          (vis.headMesh.material as THREE.MeshBasicMaterial).color.setHex(headColor);
          vis.headMesh.position.copy(l.position);
          vis.headHit.position.copy(l.position);

          vis.haloRing.position.copy(l.position);
          vis.haloRing.quaternion.copy(camera.quaternion);
          vis.haloRing.visible = isSelected || isShadow;
          (vis.haloRing.material as THREE.LineBasicMaterial).color.setHex(
            isShadow && l.enabled ? COLOR_ACCENT : COLOR_IDLE,
          );
          (vis.haloRing.material as THREE.LineBasicMaterial).opacity = isSelected ? 0.95 : 0.65;

          const q = new THREE.Quaternion().setFromUnitVectors(zAxis, dirTmp);
          const coneLen = Math.min(dist * 0.36, 0.105);
          const outerRadius = Math.tan(outerHalfRad) * coneLen;
          const innerRadius = Math.tan(innerHalfRad) * coneLen;

          vis.outerCone.position.copy(l.position);
          vis.outerCone.quaternion.copy(q);
          vis.outerCone.scale.set(outerRadius, outerRadius, coneLen);
          vis.outerCone.visible = this.conesVisible && (isSelected || l.enabled);
          (vis.outerCone.material as THREE.LineBasicMaterial).color.setHex(
            !l.enabled ? COLOR_MUTED : isSelected || isShadow ? COLOR_ACCENT : 0x94a3b8,
          );
          (vis.outerCone.material as THREE.LineBasicMaterial).opacity = isSelected ? 0.85 : l.enabled ? 0.28 : 0.22;

          vis.innerCone.position.copy(l.position).addScaledVector(dirTmp, coneLen);
          vis.innerCone.quaternion.copy(q);
          vis.innerCone.scale.set(innerRadius, innerRadius, 1);
          vis.innerCone.visible = this.conesVisible && isSelected && l.enabled;

          const rayPos = vis.aimRay.geometry.attributes.position as THREE.BufferAttribute;
          rayPos.setXYZ(0, l.position.x, l.position.y, l.position.z);
          rayPos.setXYZ(1, l.target.x, l.target.y, l.target.z);
          rayPos.needsUpdate = true;
          vis.aimRay.visible = this.conesVisible && isSelected;
          (vis.aimRay.material as THREE.LineBasicMaterial).color.setHex(
            this.toolMode === 'rotate' ? COLOR_ROTATE : COLOR_ACCENT,
          );

          const showTarget = this.conesVisible && isSelected;
          vis.targetMesh.position.copy(l.target);
          vis.targetHit.position.copy(l.target);
          vis.targetRing.position.copy(l.target);
          vis.targetRing.quaternion.copy(camera.quaternion);
          vis.targetMesh.visible = showTarget;
          vis.targetHit.visible = showTarget;
          vis.targetRing.visible = showTarget && this.toolMode === 'rotate';
        }
      } else {
        uniforms.uMultiSpotMeta.value[i].set(0.0, 0.0, 0.0);
      }
    }

    // Move gizmo tracks selected spotlight when toolMode === 'move'
    const sel = this.lights.find((l) => l.id === this.selectedId);
    this.moveGizmoGroup.visible = Boolean(showOverlays && this.conesVisible && sel && this.toolMode === 'move');
    if (sel && this.moveGizmoGroup.visible) {
      this.moveGizmoGroup.position.copy(sel.position);
      for (const hit of this.axisPickables) {
        hit.userData.multiSpotId = sel.id;
      }
    }

    this.overlayGroup.visible = showOverlays;
    const shadowActive = activeShadowIdx >= 0;
    this.shadowSpotLight.castShadow = shadowActive;
    uniforms.uShadowEnabled.value = shadowActive ? 1.0 : 0.0;
    uniforms.uShadowSource.value = 1.0;
    uniforms.uShadowBias.value = 0.00085;
    uniforms.uShadowNormalBias.value = 0.00045;
    uniforms.uShadowTexel.value.set(1 / 2048, 1 / 2048);
    if (shadowActive) {
      uniforms.uShadowMatrix.value.copy(this.shadowSpotLight.shadow.matrix);
      if (this.shadowSpotLight.shadow.map) {
        uniforms.uShadowMap.value = this.shadowSpotLight.shadow.map.texture;
      }
    }
    return shadowActive;
  }

  /**
   * Raycast against spotlight heads, target handle, and move gizmo axes in the viewport.
   */
  hitTest(raycaster: THREE.Raycaster): { spotId: string; role: 'axis' | 'target' | 'head'; axis?: 'x' | 'y' | 'z'; point: THREE.Vector3 } | null {
    if (!this.overlayGroup.visible) return null;

    if (this.moveGizmoGroup.visible) {
      const axisHits = raycaster.intersectObjects(this.axisPickables, false);
      if (axisHits[0]) {
        const d = axisHits[0].object.userData;
        return { spotId: String(d.multiSpotId), role: 'axis', axis: d.gizmoAxis, point: axisHits[0].point.clone() };
      }
    }

    const targets: THREE.Object3D[] = [];
    const heads: THREE.Object3D[] = [];
    for (const vis of this.visuals.values()) {
      if (vis.targetHit.visible) targets.push(vis.targetHit);
      heads.push(vis.headHit);
    }

    if (targets.length > 0) {
      const tHits = raycaster.intersectObjects(targets, false);
      if (tHits[0]) {
        return { spotId: String(tHits[0].object.userData.multiSpotId), role: 'target', point: tHits[0].point.clone() };
      }
    }
    const hHits = raycaster.intersectObjects(heads, false);
    if (hHits[0]) {
      return { spotId: String(hHits[0].object.userData.multiSpotId), role: 'head', point: hHits[0].point.clone() };
    }
    return null;
  }

  beginDrag(
    hit: { spotId: string; role: 'axis' | 'target' | 'head'; axis?: 'x' | 'y' | 'z' },
    raycaster: THREE.Raycaster,
    camera: THREE.Camera,
    shiftKey: boolean,
  ): MultiSpotDragState | null {
    const spot = this.lights.find((l) => l.id === hit.spotId);
    if (!spot) return null;
    this.selectedId = spot.id;

    const camDir = new THREE.Vector3();
    camera.getWorldDirection(camDir);

    const anchor = hit.role === 'target' ? spot.target : spot.position;
    const plane = new THREE.Plane();
    if (hit.role === 'axis' && hit.axis) {
      const axisVec = new THREE.Vector3(
        Number(hit.axis === 'x'),
        Number(hit.axis === 'y'),
        Number(hit.axis === 'z'),
      );
      const planeNormal = new THREE.Vector3().crossVectors(axisVec, camDir).cross(axisVec);
      if (planeNormal.lengthSq() < 1e-5) planeNormal.copy(camDir);
      planeNormal.normalize();
      plane.setFromNormalAndCoplanarPoint(planeNormal, anchor);
    } else {
      plane.setFromNormalAndCoplanarPoint(camDir.clone().negate(), anchor);
    }

    const startHit = new THREE.Vector3();
    if (!raycaster.ray.intersectPlane(plane, startHit)) return null;

    return {
      spotId: spot.id,
      kind: hit.role,
      axis: hit.axis,
      plane,
      startHit,
      startPos: spot.position.clone(),
      startTarget: spot.target.clone(),
      keepDirection: shiftKey,
    };
  }

  updateDrag(drag: MultiSpotDragState, raycaster: THREE.Raycaster): boolean {
    const spot = this.lights.find((l) => l.id === drag.spotId);
    if (!spot) return false;
    const curHit = new THREE.Vector3();
    if (!raycaster.ray.intersectPlane(drag.plane, curHit)) return false;
    const delta = curHit.clone().sub(drag.startHit);

    if (drag.kind === 'axis' && drag.axis) {
      const next = drag.startPos.clone();
      if (drag.axis === 'x') next.x += delta.x;
      else if (drag.axis === 'y') next.y += delta.y;
      else next.z += delta.z;
      const clamped = this.clampPosition(next);
      const applied = clamped.clone().sub(drag.startPos);
      spot.position.copy(clamped);
      if (drag.keepDirection) {
        spot.target.copy(drag.startTarget).add(applied);
      }
      return true;
    }

    if (drag.kind === 'head') {
      if (this.toolMode === 'rotate') {
        // Dragging on head while in Rotate mode orbits target around head gently
        const nextTarget = drag.startTarget.clone().add(delta);
        this.setTarget(spot.id, nextTarget.x, nextTarget.y, nextTarget.z);
        return true;
      }
      const next = drag.startPos.clone().add(delta);
      const clamped = this.clampPosition(next);
      const applied = clamped.clone().sub(drag.startPos);
      spot.position.copy(clamped);
      if (drag.keepDirection) {
        spot.target.copy(drag.startTarget).add(applied);
      }
      return true;
    }

    if (drag.kind === 'target') {
      const nextTarget = drag.startTarget.clone().add(delta);
      this.setTarget(spot.id, nextTarget.x, nextTarget.y, nextTarget.z);
      return true;
    }
    return false;
  }

  getLightScreenPosition(id: string, camera: THREE.Camera, viewportEl: HTMLElement): { x: number; y: number } | null {
    const l = this.lights.find((s) => s.id === id);
    if (!l) return null;
    const v = l.position.clone().project(camera);
    const rect = viewportEl.getBoundingClientRect();
    return {
      x: rect.left + (v.x * 0.5 + 0.5) * rect.width,
      y: rect.top + (-v.y * 0.5 + 0.5) * rect.height,
    };
  }

  getTargetScreenPosition(id: string, camera: THREE.Camera, viewportEl: HTMLElement): { x: number; y: number } | null {
    const l = this.lights.find((s) => s.id === id);
    if (!l) return null;
    const v = l.target.clone().project(camera);
    const rect = viewportEl.getBoundingClientRect();
    return {
      x: rect.left + (v.x * 0.5 + 0.5) * rect.width,
      y: rect.top + (-v.y * 0.5 + 0.5) * rect.height,
    };
  }

  dispose(): void {
    for (const l of this.lights) this.disposeVisual(l.id);
    this.lights.length = 0;
    this.headGeo.dispose();
    this.hitGeo.dispose();
    this.targetGeo.dispose();
    this.coneGeo.dispose();
    this.ringGeo.dispose();
    this.overlayGroup.removeFromParent();
    this.shadowSpotLight.target.removeFromParent();
    this.shadowSpotLight.removeFromParent();
  }
}
