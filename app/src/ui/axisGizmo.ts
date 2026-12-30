import * as THREE from 'three';
import type { SceneManager } from '../scene/sceneManager';

export type AxisSnapId = '+X' | '-X' | '+Y' | '-Y' | '+Z' | '-Z';

interface AxisDef {
  id: AxisSnapId;
  label: string;
  tip: string;
  vec: THREE.Vector3;
  color: string;
  positive: boolean;
}

const AXES: readonly AxisDef[] = [
  { id: '+X', label: 'X', tip: 'Mặt Trái (+X)', vec: new THREE.Vector3(1, 0, 0), color: '#ff3352', positive: true },
  { id: '-X', label: '-X', tip: 'Mặt Phải (-X)', vec: new THREE.Vector3(-1, 0, 0), color: '#ff3352', positive: false },
  { id: '+Y', label: 'Y', tip: 'Mặt Trên (+Y)', vec: new THREE.Vector3(0, 1, 0), color: '#8bdc00', positive: true },
  { id: '-Y', label: '-Y', tip: 'Mặt Dưới (-Y)', vec: new THREE.Vector3(0, -1, 0), color: '#8bdc00', positive: false },
  { id: '+Z', label: 'Z', tip: 'Mặt Trước (+Z)', vec: new THREE.Vector3(0, 0, 1), color: '#2890ff', positive: true },
  { id: '-Z', label: '-Z', tip: 'Mặt Sau (-Z)', vec: new THREE.Vector3(0, 0, -1), color: '#2890ff', positive: false },
];

export interface AxisGizmoController {
  setVisible(visible: boolean): void;
  syncStates(): void;
  dispose(): void;
}

/**
 * Blender 5.3.0-style Interactive 3D Orientation Gizmo (84x84 SVG synced live to camera quaternion).
 * Click any of the 6 anatomical axis spheres (+X/-X/+Y/-Y/+Z/-Z) to snap the view, or use Reset (F),
 * Perspective/Orthographic (5), and Lock Camera (L) controls underneath.
 */
export function mountAxisGizmo(
  host: HTMLElement,
  sceneManager: SceneManager,
  onStateChange?: () => void,
): AxisGizmoController {
  const SIZE = 84;
  const CX = SIZE / 2;
  const CY = SIZE / 2;
  const RADIUS = 28;

  host.innerHTML = `
    <div class="bl-gizmo-wrap" aria-label="Gizmo định hướng 3D chuẩn SIO-VHM-YUP-METRIC-V1">
      <svg class="bl-gizmo-svg" viewBox="0 0 ${SIZE} ${SIZE}" width="${SIZE}" height="${SIZE}"></svg>
      <div class="bl-gizmo-nav">
        <button type="button" class="bl-gizmo-btn" id="bl-gizmo-reset" title="Đặt lại góc nhìn mặt trước cụm tim (F)">
          <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M2.5 6V2.5H6M13.5 6V2.5H10M2.5 10v3.5H6M13.5 10v3.5H10"/></svg>
        </button>
        <button type="button" class="bl-gizmo-btn" id="bl-gizmo-proj" title="Chuyển Phối cảnh ↔ Trực giao 1:1 (Phím 5) — Tối ưu đối chiếu lát CT/RGB">
          <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.35"><rect x="2.5" y="2.5" width="11" height="11" rx="1"/><path d="M2.5 6.2h11M2.5 9.8h11M6.2 2.5v11M9.8 2.5v11"/></svg>
        </button>
        <button type="button" class="bl-gizmo-btn" id="bl-gizmo-lock" title="Khóa / Mở khóa Camera (Phím L) — Giữ góc nhìn cố định khi chạy 3D động (ADR-09)">
          <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.45"><rect x="3.5" y="7.2" width="9" height="6.3" rx="1.2"/><path d="M5.5 7.2V5.3a2.5 2.5 0 0 1 5 0v1.9"/></svg>
        </button>
      </div>
    </div>
  `;

  const svg = host.querySelector<SVGSVGElement>('.bl-gizmo-svg')!;
  const resetBtn = host.querySelector<HTMLButtonElement>('#bl-gizmo-reset')!;
  const projBtn = host.querySelector<HTMLButtonElement>('#bl-gizmo-proj')!;
  const lockBtn = host.querySelector<HTMLButtonElement>('#bl-gizmo-lock')!;

  const syncStates = () => {
    const isOrtho = sceneManager.getCameraProjection() === 'orthographic';
    const isLocked = sceneManager.isCameraLocked();
    projBtn.classList.toggle('is-active', isOrtho);
    projBtn.setAttribute('aria-pressed', String(isOrtho));
    lockBtn.classList.toggle('is-active', isLocked);
    lockBtn.setAttribute('aria-pressed', String(isLocked));
  };

  resetBtn.addEventListener('click', () => sceneManager.resetHeartCamera());
  projBtn.addEventListener('click', () => {
    const next = sceneManager.getCameraProjection() === 'perspective' ? 'orthographic' : 'perspective';
    sceneManager.setCameraProjection(next);
    syncStates();
    onStateChange?.();
  });
  lockBtn.addEventListener('click', () => {
    sceneManager.setCameraLocked(!sceneManager.isCameraLocked());
    syncStates();
    onStateChange?.();
  });
  syncStates();

  const invQ = new THREE.Quaternion();
  const tmpV = new THREE.Vector3();
  const lastQ = new THREE.Quaternion(99, 99, 99, 99);
  let visible = true;
  let rafId = 0;

  const draw = () => {
    invQ.copy(sceneManager.camera.quaternion).invert();
    const projected = AXES.map((a) => {
      tmpV.copy(a.vec).applyQuaternion(invQ);
      return {
        axis: a,
        x: CX + tmpV.x * RADIUS,
        y: CY - tmpV.y * RADIUS,
        z: tmpV.z,
      };
    }).sort((a, b) => a.z - b.z);

    const lines: string[] = [];
    const nodes: string[] = [];
    for (const p of projected) {
      if (p.axis.positive) {
        lines.push(
          `<line x1="${CX}" y1="${CY}" x2="${p.x.toFixed(1)}" y2="${p.y.toFixed(1)}" stroke="${p.axis.color}" stroke-width="2" stroke-linecap="round" opacity="${p.z < -0.15 ? '0.45' : '0.92'}"/>`,
        );
      }
      const r = p.axis.positive ? 8.2 : 6.2;
      const fill = p.axis.positive ? p.axis.color : 'rgba(26, 26, 26, 0.85)';
      const stroke = p.axis.positive ? 'rgba(0,0,0,0.35)' : p.axis.color;
      const op = p.z < -0.2 ? 0.52 : 1;
      nodes.push(`
        <g class="bl-gizmo-axis" data-snap="${p.axis.id}" opacity="${op}">
          <title>Xoay về ${p.axis.tip}</title>
          <circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${r}" fill="${fill}" stroke="${stroke}" stroke-width="1.35"/>
          ${
            p.axis.positive
              ? `<text x="${p.x.toFixed(1)}" y="${(p.y + 3.2).toFixed(1)}" text-anchor="middle" font-size="9" font-weight="700" fill="#141414">${p.axis.label}</text>`
              : ''
          }
        </g>
      `);
    }

    svg.innerHTML = `<circle cx="${CX}" cy="${CY}" r="${RADIUS + 11}" class="bl-gizmo-bg"/>` + lines.join('') + nodes.join('');
  };

  svg.addEventListener('click', (ev) => {
    const target = (ev.target as Element | null)?.closest<SVGGElement>('[data-snap]');
    if (!target) return;
    ev.stopPropagation();
    sceneManager.snapCameraToAxis(target.dataset.snap as AxisSnapId);
  });

  const tick = () => {
    if (visible) {
      const q = sceneManager.camera.quaternion;
      if (
        Math.abs(q.x - lastQ.x) > 1e-4 ||
        Math.abs(q.y - lastQ.y) > 1e-4 ||
        Math.abs(q.z - lastQ.z) > 1e-4 ||
        Math.abs(q.w - lastQ.w) > 1e-4
      ) {
        lastQ.copy(q);
        draw();
      }
    }
    rafId = requestAnimationFrame(tick);
  };
  draw();
  rafId = requestAnimationFrame(tick);

  return {
    setVisible(v: boolean) {
      visible = v;
      host.hidden = !v;
    },
    syncStates,
    dispose() {
      cancelAnimationFrame(rafId);
    },
  };
}
