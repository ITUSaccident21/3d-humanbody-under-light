import * as THREE from 'three';

export interface MeasureSegment {
  readonly id: number;
  readonly a: THREE.Vector3;
  readonly b: THREE.Vector3;
  readonly distMm: number;
  readonly group: THREE.Group;
}

export interface ProjectedMeasureLabel {
  id: number;
  text: string;
  x: number;
  y: number;
}

/**
 * Blender T-Panel Measure Tool adapted for SIO-VHM-YUP-METRIC-V1 (1 unit = 1 meter -> 1000 mm).
 * Click two points on any SIO heart mesh to measure exact physical distance in millimeters.
 */
export class MeasureTool3D {
  readonly group = new THREE.Group();
  private readonly segments: MeasureSegment[] = [];
  private pendingStart: THREE.Vector3 | null = null;
  private pendingDot: THREE.Mesh | null = null;
  private nextId = 1;

  private readonly dotGeo = new THREE.SphereGeometry(0.0022, 12, 10);
  private readonly dotMat = new THREE.MeshBasicMaterial({ color: 0xfacc15, depthTest: false });
  private readonly lineMat = new THREE.LineBasicMaterial({ color: 0xfde047, depthTest: false });

  constructor(scene: THREE.Scene) {
    this.group.name = 'MeasureTool3D';
    scene.add(this.group);
  }

  addPoint(worldPt: THREE.Vector3): { completed: boolean; distMm?: number; count: number } {
    if (!this.pendingStart) {
      this.pendingStart = worldPt.clone();
      const dot = new THREE.Mesh(this.dotGeo, this.dotMat);
      dot.position.copy(worldPt);
      dot.renderOrder = 30;
      this.pendingDot = dot;
      this.group.add(dot);
      return { completed: false, count: this.segments.length };
    }

    const a = this.pendingStart.clone();
    const b = worldPt.clone();
    const distMm = Math.round(a.distanceTo(b) * 1000 * 10) / 10;

    if (this.pendingDot) {
      this.group.remove(this.pendingDot);
      this.pendingDot = null;
    }
    this.pendingStart = null;

    const segGroup = new THREE.Group();
    const d1 = new THREE.Mesh(this.dotGeo, this.dotMat);
    d1.position.copy(a);
    d1.renderOrder = 30;
    const d2 = new THREE.Mesh(this.dotGeo, this.dotMat);
    d2.position.copy(b);
    d2.renderOrder = 30;
    const lineGeo = new THREE.BufferGeometry().setFromPoints([a, b]);
    const line = new THREE.Line(lineGeo, this.lineMat);
    line.renderOrder = 29;
    segGroup.add(line, d1, d2);
    this.group.add(segGroup);

    this.segments.push({ id: this.nextId++, a, b, distMm, group: segGroup });
    return { completed: true, distMm, count: this.segments.length };
  }

  hasPending(): boolean {
    return this.pendingStart !== null;
  }

  getCount(): number {
    return this.segments.length;
  }

  clearAll(): void {
    if (this.pendingDot) {
      this.group.remove(this.pendingDot);
      this.pendingDot = null;
    }
    this.pendingStart = null;
    for (const seg of this.segments) {
      this.group.remove(seg.group);
      seg.group.traverse((obj) => {
        if (obj instanceof THREE.Line) obj.geometry.dispose();
      });
    }
    this.segments.length = 0;
  }

  projectLabels(camera: THREE.Camera, width: number, height: number): ProjectedMeasureLabel[] {
    const out: ProjectedMeasureLabel[] = [];
    const mid = new THREE.Vector3();
    for (const seg of this.segments) {
      mid.addVectors(seg.a, seg.b).multiplyScalar(0.5);
      mid.project(camera);
      if (mid.z < -1 || mid.z > 1) continue;
      out.push({
        id: seg.id,
        text: `${seg.distMm.toFixed(1)} mm`,
        x: (mid.x * 0.5 + 0.5) * width,
        y: (-mid.y * 0.5 + 0.5) * height,
      });
    }
    return out;
  }

  dispose(): void {
    this.clearAll();
    this.dotGeo.dispose();
    this.dotMat.dispose();
    this.lineMat.dispose();
  }
}
