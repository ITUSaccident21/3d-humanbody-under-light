import * as THREE from 'three';
import { SIO_RA_ENDOSCOPY_CONFIG, type EndoscopyTorchPreset } from '../config/endoscopyPresets';

export interface EndoscopyTorchState {
  yawOffsetDeg: number;
  pitchOffsetDeg: number;
  coneDeg: number;
  intensity: number;
  parallaxMm: number;
  ambientGain: number;
}

export interface EndoscopyStateSnapshot {
  readonly active: boolean;
  readonly position: [number, number, number];
  readonly forward: [number, number, number];
  readonly yawDeg: number;
  readonly pitchDeg: number;
  readonly fovDeg: number;
  readonly nearM: number;
  readonly wallClearanceMm: number;
  readonly lastMoveBlocked: boolean;
  readonly landmarkVisibleFromCamera: boolean;
  readonly landmarkDistanceMm: number;
  readonly occluderHitDistanceMm: number | null;
  readonly torch: EndoscopyTorchState;
  readonly landmarkPinVisible: boolean;
}

// 14 normalized spherical directions (6 cardinal + 8 diagonal) for live runtime wall-clearance protection.
const CLEARANCE_DIRS: readonly THREE.Vector3[] = [
  new THREE.Vector3(1, 0, 0),
  new THREE.Vector3(-1, 0, 0),
  new THREE.Vector3(0, 1, 0),
  new THREE.Vector3(0, -1, 0),
  new THREE.Vector3(0, 0, 1),
  new THREE.Vector3(0, 0, -1),
  new THREE.Vector3(1, 1, 1).normalize(),
  new THREE.Vector3(-1, 1, 1).normalize(),
  new THREE.Vector3(1, -1, 1).normalize(),
  new THREE.Vector3(-1, -1, 1).normalize(),
  new THREE.Vector3(1, 1, -1).normalize(),
  new THREE.Vector3(-1, 1, -1).normalize(),
  new THREE.Vector3(1, -1, -1).normalize(),
  new THREE.Vector3(-1, -1, -1).normalize(),
];

/**
 * Encapsulates Stage 1 Virtual Cardiac Endoscopy inside SIO Right Atrium (11012):
 * - Finite-FOV endoscopic camera (near=1.2mm) with live multi-ray anti-wall-penetration guard
 * - Shadow-casting endoscopic SpotLight with parallax light-channel offset & aim/cone controls
 * - Synchronized 3D Overview PiP camera, endoscope probe frustum cone & landmark pin (PMC1767040)
 */
export class VirtualEndoscopyRig {
  readonly camera: THREE.PerspectiveCamera;
  readonly overviewCamera: THREE.PerspectiveCamera;
  readonly spotLight: THREE.SpotLight;
  readonly probeGroup: THREE.Group;
  readonly landmarkMarker: THREE.Group;
  readonly overviewLandmarkMarker: THREE.Mesh;

  private readonly raycaster = new THREE.Raycaster();
  private readonly safeMin = new THREE.Vector3(...SIO_RA_ENDOSCOPY_CONFIG.safeBoundsMin);
  private readonly safeMax = new THREE.Vector3(...SIO_RA_ENDOSCOPY_CONFIG.safeBoundsMax);
  private readonly landmarkPos = new THREE.Vector3(...SIO_RA_ENDOSCOPY_CONFIG.landmark.position);

  private readonly position = new THREE.Vector3(...SIO_RA_ENDOSCOPY_CONFIG.poses.poseA.position);
  private yawRad = 0;
  private pitchRad = 0;
  private wallClearanceMm = SIO_RA_ENDOSCOPY_CONFIG.poses.poseA.verifiedClearanceMm;
  private lastMoveBlocked = false;
  private landmarkPinVisible = true;
  private hasCachedEval = false;
  private readonly cachedEvalPos = new THREE.Vector3();
  private cachedLandmarkVis: { visible: boolean; landmarkDistanceMm: number; occluderHitDistanceMm: number | null } = {
    visible: false,
    landmarkDistanceMm: 0,
    occluderHitDistanceMm: null,
  };
  private dirtyShadow = true;

  private readonly frustumCone: THREE.Mesh;
  private readonly sightLine: THREE.Line;
  private readonly disposables: Array<{ dispose(): void }> = [];

  readonly torch: EndoscopyTorchState = {
    yawOffsetDeg: SIO_RA_ENDOSCOPY_CONFIG.torchPresets.coaxialNarrow.yawOffsetDeg,
    pitchOffsetDeg: SIO_RA_ENDOSCOPY_CONFIG.torchPresets.coaxialNarrow.pitchOffsetDeg,
    coneDeg: SIO_RA_ENDOSCOPY_CONFIG.torchPresets.coaxialNarrow.coneDeg,
    intensity: SIO_RA_ENDOSCOPY_CONFIG.torchPresets.coaxialNarrow.intensity,
    parallaxMm: SIO_RA_ENDOSCOPY_CONFIG.torchPresets.coaxialNarrow.parallaxMm,
    ambientGain: SIO_RA_ENDOSCOPY_CONFIG.torchPresets.coaxialNarrow.ambientGain,
  };

  constructor(scene: THREE.Scene) {
    this.camera = new THREE.PerspectiveCamera(
      SIO_RA_ENDOSCOPY_CONFIG.fovDeg,
      16 / 9,
      SIO_RA_ENDOSCOPY_CONFIG.nearM,
      SIO_RA_ENDOSCOPY_CONFIG.farM,
    );

    // Synchronized overview camera framed on the SIO heart & Right Atrium (PMC1767040)
    this.overviewCamera = new THREE.PerspectiveCamera(40, 340 / 220, 0.01, 5);
    this.overviewCamera.position.set(-0.075, 0.345, 0.145);
    this.overviewCamera.lookAt(0.01, 0.205, 0.015);

    // Real perspective shadow-casting SpotLight for endoscopic illumination & cast shadows inside the chamber
    this.spotLight = new THREE.SpotLight(0xffffff, 1, 0.16, THREE.MathUtils.degToRad(34), 0.35, 1);
    this.spotLight.castShadow = false;
    this.spotLight.shadow.mapSize.set(1024, 1024);
    this.spotLight.shadow.camera.near = 0.0018;
    this.spotLight.shadow.camera.far = 0.14;
    this.spotLight.shadow.bias = -0.00006;
    this.spotLight.shadow.normalBias = 0.00018;
    scene.add(this.spotLight, this.spotLight.target);

    // 3D Endoscope Probe & FOV Frustum Cone (shown ONLY in the synchronized Overview PiP)
    this.probeGroup = new THREE.Group();
    this.probeGroup.name = 'EndoscopeOverviewProbe';
    this.probeGroup.visible = false;

    const tipGeo = new THREE.SphereGeometry(0.0032, 16, 12);
    const tipMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, depthTest: false });
    const tipMesh = new THREE.Mesh(tipGeo, tipMat);
    tipMesh.renderOrder = 30;

    // Cone aligned along -Z (camera forward), apex at origin extending 32 mm forward
    const coneLen = 0.032;
    const coneRad = Math.tan(THREE.MathUtils.degToRad(SIO_RA_ENDOSCOPY_CONFIG.fovDeg * 0.42)) * coneLen;
    const coneGeo = new THREE.ConeGeometry(coneRad, coneLen, 20, 1, true);
    coneGeo.translate(0, -coneLen * 0.5, 0);
    coneGeo.rotateX(-Math.PI / 2);
    const coneMat = new THREE.MeshBasicMaterial({
      color: 0xfde047,
      transparent: true,
      opacity: 0.28,
      side: THREE.DoubleSide,
      depthWrite: false,
      depthTest: false,
    });
    this.frustumCone = new THREE.Mesh(coneGeo, coneMat);
    this.frustumCone.renderOrder = 29;

    const lineGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0, 0, -0.036),
    ]);
    const lineMat = new THREE.LineBasicMaterial({ color: 0x67e8f9, depthTest: false });
    this.sightLine = new THREE.Line(lineGeo, lineMat);
    this.sightLine.renderOrder = 31;

    this.probeGroup.add(this.frustumCone, this.sightLine, tipMesh);
    scene.add(this.probeGroup);

    // Verifiable Endoscopic Micro-Landmark Pin (0.55mm dot + 1.18mm ring, fully occluded behind ridge from Pose A)
    this.landmarkMarker = new THREE.Group();
    this.landmarkMarker.name = 'EndoscopyLandmarkPin';
    this.landmarkMarker.position.copy(this.landmarkPos);
    this.landmarkMarker.visible = false;

    const pinGeo = new THREE.SphereGeometry(0.00055, 14, 12);
    const pinMat = new THREE.MeshBasicMaterial({ color: 0x4ade80 });
    const pinMesh = new THREE.Mesh(pinGeo, pinMat);
    pinMesh.renderOrder = 15;

    const haloGeo = new THREE.RingGeometry(0.00085, 0.00118, 24);
    const haloMat = new THREE.MeshBasicMaterial({
      color: 0x86efac,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.9,
    });
    const haloMesh = new THREE.Mesh(haloGeo, haloMat);
    haloMesh.renderOrder = 16;

    this.landmarkMarker.add(pinMesh, haloMesh);
    scene.add(this.landmarkMarker);

    // Dedicated Overview PiP Landmark Marker (always visible through cutaway roof inside bottom-right Overview PiP)
    const ovPinGeo = new THREE.SphereGeometry(0.0028, 14, 12);
    const ovPinMat = new THREE.MeshBasicMaterial({ color: 0x4ade80, depthTest: false });
    this.overviewLandmarkMarker = new THREE.Mesh(ovPinGeo, ovPinMat);
    this.overviewLandmarkMarker.name = 'OverviewLandmarkPin';
    this.overviewLandmarkMarker.position.copy(this.landmarkPos);
    this.overviewLandmarkMarker.renderOrder = 32;
    this.overviewLandmarkMarker.visible = false;
    scene.add(this.overviewLandmarkMarker);

    this.disposables.push(tipGeo, tipMat, coneGeo, coneMat, lineGeo, lineMat, pinGeo, pinMat, haloGeo, haloMat, ovPinGeo, ovPinMat);
    this.setPoseFromLookAt(SIO_RA_ENDOSCOPY_CONFIG.poses.poseA.position, SIO_RA_ENDOSCOPY_CONFIG.poses.poseA.lookAt);
  }

  getForward(out = new THREE.Vector3()): THREE.Vector3 {
    const cp = Math.cos(this.pitchRad);
    return out.set(Math.sin(this.yawRad) * cp, Math.sin(this.pitchRad), -Math.cos(this.yawRad) * cp).normalize();
  }

  getRight(out = new THREE.Vector3()): THREE.Vector3 {
    const fwd = this.getForward(new THREE.Vector3());
    return out.crossVectors(fwd, THREE.Object3D.DEFAULT_UP).normalize();
  }

  setPoseFromLookAt(pos: readonly [number, number, number], target: readonly [number, number, number]): void {
    this.position.set(pos[0], pos[1], pos[2]);
    const dir = new THREE.Vector3(target[0] - pos[0], target[1] - pos[1], target[2] - pos[2]).normalize();
    this.pitchRad = Math.asin(THREE.MathUtils.clamp(dir.y, -0.96, 0.96));
    this.yawRad = Math.atan2(dir.x, -dir.z);
    this.lastMoveBlocked = false;
    this.syncTransforms();
  }

  setPoseDirect(pos: readonly [number, number, number], yawDeg: number, pitchDeg: number): void {
    this.position.set(pos[0], pos[1], pos[2]);
    this.yawRad = THREE.MathUtils.degToRad(yawDeg);
    this.pitchRad = THREE.MathUtils.degToRad(THREE.MathUtils.clamp(pitchDeg, -78, 78));
    this.lastMoveBlocked = false;
    this.syncTransforms();
  }

  rotate(deltaYawDeg: number, deltaPitchDeg: number): void {
    this.yawRad += THREE.MathUtils.degToRad(deltaYawDeg);
    this.pitchRad = THREE.MathUtils.clamp(
      this.pitchRad + THREE.MathUtils.degToRad(deltaPitchDeg),
      THREE.MathUtils.degToRad(-78),
      THREE.MathUtils.degToRad(78),
    );
    this.syncTransforms();
  }

  setTorch(partial: Partial<EndoscopyTorchState>): void {
    Object.assign(this.torch, partial);
    this.syncTransforms();
  }

  applyTorchPreset(preset: EndoscopyTorchPreset): void {
    this.setTorch({
      yawOffsetDeg: preset.yawOffsetDeg,
      pitchOffsetDeg: preset.pitchOffsetDeg,
      coneDeg: preset.coneDeg,
      intensity: preset.intensity,
      parallaxMm: preset.parallaxMm,
      ambientGain: preset.ambientGain,
    });
  }

  setLandmarkPinVisible(visible: boolean): void {
    this.landmarkPinVisible = visible;
  }

  isLandmarkPinVisible(): boolean {
    return this.landmarkPinVisible;
  }

  /**
   * Computes minimum Euclidean distance (mm) from `pt` to any triangle of `colliders`
   * using 14 spherical rays (6 cardinal + 8 diagonal).
   */
  measureClearanceMm(pt: THREE.Vector3, colliders: readonly THREE.Object3D[]): number {
    if (colliders.length === 0) return 999;
    let minD = 0.08;
    this.raycaster.near = 0.0001;
    this.raycaster.far = minD;
    for (const dir of CLEARANCE_DIRS) {
      this.raycaster.set(pt, dir);
      const hits = this.raycaster.intersectObjects(colliders as THREE.Object3D[], false);
      if (hits.length > 0 && hits[0].distance < minD) {
        minD = hits[0].distance;
        this.raycaster.far = minD;
      }
    }
    return Math.round(minD * 10000) / 10;
  }

  /**
   * Advances or retreats along the camera forward/right axes with strict geometric anti-wall-penetration:
   * 1. Clamps inside the verified Right Atrium safe lumen bounding volume.
   * 2. Ray-casts along the movement vector to reject crossing any wall triangle.
   * 3. Verifies 14-direction spherical clearance >= MIN_WALL_CLEARANCE_M (4.0 mm > 3.3x camera near).
   */
  tryMove(forwardM: number, strafeM: number, verticalM: number, colliders: readonly THREE.Object3D[]): {
    moved: boolean;
    blocked: boolean;
    clearanceMm: number;
  } {
    const fwd = this.getForward();
    const right = this.getRight();
    const delta = new THREE.Vector3()
      .addScaledVector(fwd, forwardM)
      .addScaledVector(right, strafeM)
      .addScaledVector(THREE.Object3D.DEFAULT_UP, verticalM);

    const stepLen = delta.length();
    if (stepLen < 1e-6) {
      this.wallClearanceMm = this.measureClearanceMm(this.position, colliders);
      this.lastMoveBlocked = false;
      return { moved: false, blocked: false, clearanceMm: this.wallClearanceMm };
    }

    const candidate = this.position.clone().add(delta);
    // 1. Check verified RA safe lumen bounds
    const insideBounds =
      candidate.x >= this.safeMin.x && candidate.x <= this.safeMax.x &&
      candidate.y >= this.safeMin.y && candidate.y <= this.safeMax.y &&
      candidate.z >= this.safeMin.z && candidate.z <= this.safeMax.z;

    if (!insideBounds) {
      this.lastMoveBlocked = true;
      this.wallClearanceMm = this.measureClearanceMm(this.position, colliders);
      return { moved: false, blocked: true, clearanceMm: this.wallClearanceMm };
    }

    // 2. Ray-cast along travel direction so step can never tunnel through a thin wall
    const minClearM = SIO_RA_ENDOSCOPY_CONFIG.minWallClearanceM;
    if (colliders.length > 0) {
      const travelDir = delta.clone().divideScalar(stepLen);
      this.raycaster.set(this.position, travelDir);
      this.raycaster.near = 0.0001;
      this.raycaster.far = stepLen + minClearM;
      const hits = this.raycaster.intersectObjects(colliders as THREE.Object3D[], false);
      if (hits.length > 0 && hits[0].distance <= stepLen + minClearM) {
        this.lastMoveBlocked = true;
        this.wallClearanceMm = this.measureClearanceMm(this.position, colliders);
        return { moved: false, blocked: true, clearanceMm: this.wallClearanceMm };
      }

      // 3. Spherical wall-clearance check at destination
      const destClearanceMm = this.measureClearanceMm(candidate, colliders);
      if (destClearanceMm < minClearM * 1000) {
        this.lastMoveBlocked = true;
        this.wallClearanceMm = this.measureClearanceMm(this.position, colliders);
        return { moved: false, blocked: true, clearanceMm: this.wallClearanceMm };
      }
      this.wallClearanceMm = destClearanceMm;
    }

    this.position.copy(candidate);
    this.lastMoveBlocked = false;
    this.syncTransforms();
    return { moved: true, blocked: false, clearanceMm: this.wallClearanceMm };
  }

  /** Evaluates true line-of-sight from the current endoscope camera to the verified RA landmark. */
  checkLandmarkVisibility(colliders: readonly THREE.Object3D[]): {
    visible: boolean;
    landmarkDistanceMm: number;
    occluderHitDistanceMm: number | null;
  } {
    const toLm = this.landmarkPos.clone().sub(this.position);
    const dist = toLm.length();
    if (colliders.length === 0 || dist < 1e-5) {
      return { visible: true, landmarkDistanceMm: Math.round(dist * 10000) / 10, occluderHitDistanceMm: null };
    }
    this.raycaster.set(this.position, toLm.divideScalar(dist));
    this.raycaster.near = 0.0005;
    this.raycaster.far = dist + 0.005;
    const hits = this.raycaster.intersectObjects(colliders as THREE.Object3D[], false);
    if (hits.length === 0) {
      return { visible: true, landmarkDistanceMm: Math.round(dist * 10000) / 10, occluderHitDistanceMm: null };
    }
    const firstHitDist = hits[0].distance;
    const isClear = Math.abs(firstHitDist - dist) <= 0.0018;
    return {
      visible: isClear,
      landmarkDistanceMm: Math.round(dist * 10000) / 10,
      occluderHitDistanceMm: isClear ? null : Math.round(firstHitDist * 10000) / 10,
    };
  }

  /** Syncs endoscopic camera, real shadow-casting SpotLight (with light-channel parallax), and Overview probe gizmo. */
  syncTransforms(): void {
    const fwd = this.getForward();
    const right = this.getRight();
    const up = new THREE.Vector3().crossVectors(right, fwd).normalize();

    this.camera.position.copy(this.position);
    this.camera.lookAt(this.position.clone().add(fwd));
    this.camera.updateMatrixWorld();

    // Update Overview 3D probe gizmo to match endoscope camera 1:1
    this.probeGroup.position.copy(this.position);
    this.probeGroup.quaternion.copy(this.camera.quaternion);
    this.probeGroup.updateMatrixWorld();

    // Billboard landmark halo toward endoscopic camera
    this.landmarkMarker.children[1].lookAt(this.position);

    // Position endoscopic SpotLight with small physical fiberoptic light-channel parallax offset (<= 6.0 mm inside safe lumen)
    const offsetM = THREE.MathUtils.clamp(this.torch.parallaxMm, 0, 6.0) * 0.001;
    const azOff = THREE.MathUtils.degToRad(this.torch.yawOffsetDeg);
    const elOff = THREE.MathUtils.degToRad(this.torch.pitchOffsetDeg);
    const latSign = this.torch.yawOffsetDeg >= 0 ? 1 : -1;
    const spotPos = this.position
      .clone()
      .addScaledVector(right, latSign * offsetM)
      .addScaledVector(up, -0.35 * offsetM)
      .addScaledVector(fwd, 0.0006);

    const torchDir = fwd
      .clone()
      .addScaledVector(right, Math.sin(azOff))
      .addScaledVector(up, Math.sin(elOff))
      .normalize();

    this.spotLight.position.copy(spotPos);
    this.spotLight.target.position.copy(spotPos).addScaledVector(torchDir, 0.05);
    const halfConeRad = THREE.MathUtils.degToRad(THREE.MathUtils.clamp(this.torch.coneDeg, 16, 70) * 0.5);
    this.spotLight.angle = halfConeRad;
    this.spotLight.shadow.camera.fov = THREE.MathUtils.clamp(this.torch.coneDeg + 8, 28, 86);
    this.spotLight.shadow.camera.updateProjectionMatrix();
    this.spotLight.updateMatrixWorld();
    this.spotLight.target.updateMatrixWorld();
    this.dirtyShadow = true;
  }

  consumeShadowDirty(): boolean {
    const d = this.dirtyShadow;
    this.dirtyShadow = false;
    return d;
  }

  invalidateShadow(): void {
    this.dirtyShadow = true;
  }

  getTorchPosition(out = new THREE.Vector3()): THREE.Vector3 {
    return out.copy(this.spotLight.position);
  }

  getTorchDirection(out = new THREE.Vector3()): THREE.Vector3 {
    return out.copy(this.spotLight.target.position).sub(this.spotLight.position).normalize();
  }

  getConeCosines(): [number, number] {
    const outerHalf = THREE.MathUtils.degToRad(THREE.MathUtils.clamp(this.torch.coneDeg, 16, 70) * 0.5);
    const innerHalf = outerHalf * 0.62;
    return [Math.cos(outerHalf), Math.cos(innerHalf)];
  }

  getSnapshot(active: boolean, colliders: readonly THREE.Object3D[]): EndoscopyStateSnapshot {
    // Only re-run expensive multi-ray clearance & LOS raycasts when camera position actually changes!
    const posMoved = !this.hasCachedEval || this.position.distanceToSquared(this.cachedEvalPos) > 1e-10;
    if (posMoved && colliders.length > 0) {
      this.wallClearanceMm = this.measureClearanceMm(this.position, colliders);
      this.cachedLandmarkVis = this.checkLandmarkVisibility(colliders);
      this.cachedEvalPos.copy(this.position);
      this.hasCachedEval = true;
    }
    const vis = this.cachedLandmarkVis;
    const fwd = this.getForward();
    return {
      active,
      position: [
        Math.round(this.position.x * 1e6) / 1e6,
        Math.round(this.position.y * 1e6) / 1e6,
        Math.round(this.position.z * 1e6) / 1e6,
      ],
      forward: [
        Math.round(fwd.x * 1e4) / 1e4,
        Math.round(fwd.y * 1e4) / 1e4,
        Math.round(fwd.z * 1e4) / 1e4,
      ],
      yawDeg: Math.round(THREE.MathUtils.radToDeg(this.yawRad) * 10) / 10,
      pitchDeg: Math.round(THREE.MathUtils.radToDeg(this.pitchRad) * 10) / 10,
      fovDeg: this.camera.fov,
      nearM: this.camera.near,
      wallClearanceMm: this.wallClearanceMm,
      lastMoveBlocked: this.lastMoveBlocked,
      landmarkVisibleFromCamera: vis.visible,
      landmarkDistanceMm: vis.landmarkDistanceMm,
      occluderHitDistanceMm: vis.occluderHitDistanceMm,
      torch: { ...this.torch },
      landmarkPinVisible: this.landmarkPinVisible,
    };
  }

  dispose(): void {
    this.probeGroup.removeFromParent();
    this.landmarkMarker.removeFromParent();
    this.overviewLandmarkMarker.removeFromParent();
    this.spotLight.target.removeFromParent();
    this.spotLight.removeFromParent();
    this.disposables.forEach((d) => d.dispose());
  }
}
