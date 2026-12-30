import { LIGHTING_MODEL_REFERENCES } from '../config/lightingPresets';
import { SIO_RA_ENDOSCOPY_CONFIG } from '../config/endoscopyPresets';
import type { CardiacDynamicState } from '../scene/cardiacMotionField';
import type { EndoscopyStateSnapshot } from '../scene/endoscopyRig';
import type { ProjectedMeasureLabel } from '../scene/measureTool';
import type { MultiSpotSnapshot, MultiSpotToolMode } from '../scene/multiLightRig';
import {
  SIO_HEART_SECTIONS,
  type RenderStats,
  type SceneManager,
  type SelectedAnatomyItem,
  type SioMeshVariant,
} from '../scene/sceneManager';
import { modes, type Mode } from '../shaders/lightingShaders';
import type { SourceSliceMode } from '../shaders/sourceSlicePlane';
import { mountAxisGizmo } from './axisGizmo';
import { enhanceScrubBars } from './blenderWidgets';
import { createOutlinerView } from './outlinerView';
import { attachAreaSplitters } from './splitter';
import { createTimelineBar } from './timelineBar';

export type SioWorkspaceId = 'explore' | 'lighting' | 'section' | 'endoscopy';
type PropsTabId = 'anatomy' | 'lighting' | 'shading' | 'section' | 'camera';

export interface SioWorkstationController {
  setActive(active: boolean): void;
  setWorkspace(ws: SioWorkspaceId): Promise<void>;
  getWorkspace(): SioWorkspaceId;
  setTechHudOpen(open: boolean): void;
  updateStats(stats: RenderStats): void;
  updateAssetSource(sourceLabel: string): void;
  updateSelection(item: SelectedAnatomyItem | null): void;
  updateEndoscopyState(state: EndoscopyStateSnapshot): void;
  updateCardiacState(state: CardiacDynamicState): void;
  updateMultiSpotState(state: MultiSpotSnapshot): void;
  updateMeasureLabels(labels: ProjectedMeasureLabel[]): void;
  getUiSnapshot(): Record<string, unknown>;
}

const SHADER_CITES: Record<Mode, string> = {
  Wireframe: 'Khung lưới đa giác cơ sở',
  Flat: 'Pháp tuyến mặt phẳng (dFdx × dFdy)',
  Gouraud: `${LIGHTING_MODEL_REFERENCES.gouraud} Nội suy màu đỉnh`,
  Phong: `${LIGHTING_MODEL_REFERENCES.phong} Nội suy pháp tuyến từng pixel`,
  'Blinn-Phong': `${LIGHTING_MODEL_REFERENCES.blinnPhong} Vector nửa đường H`,
  'Blinn-Phong + SSS': `${LIGHTING_MODEL_REFERENCES.blinnPhong} + ${LIGHTING_MODEL_REFERENCES.subsurfaceScattering}`,
  'Fresnel X-Ray': `${LIGHTING_MODEL_REFERENCES.fresnel} / ${LIGHTING_MODEL_REFERENCES.medicalDepthPerception}`,
};

const WORKSPACE_LABELS: Record<SioWorkspaceId, string> = {
  explore: 'Khảo sát',
  lighting: 'Chiếu sáng',
  section: 'Mặt cắt',
  endoscopy: 'Nội soi',
};

const PROPS_TAB_LABELS: Record<PropsTabId, string> = {
  anatomy: 'Giải phẫu',
  lighting: 'Đèn rọi',
  shading: 'Tô bóng GLSL',
  section: 'Mặt cắt',
  camera: 'Camera & Nội soi',
};

const WORKSPACE_DEFAULT_PROP_TAB: Record<SioWorkspaceId, PropsTabId> = {
  explore: 'anatomy',
  lighting: 'lighting',
  section: 'section',
  endoscopy: 'camera',
};

const TOOLBOX_LAB_HTML = `
  <button type="button" class="sio-tool is-active" data-tool="spot-select" title="Chọn đối tượng hoặc đèn rọi (Q / Esc) — Nhấp trực tiếp trên khung nhìn 3D">
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="m4 4 7 16 2.5-6.5L20 11 4 4Z"/></svg>
  </button>
  <button type="button" class="sio-tool" data-tool="spot-move" title="Di chuyển đèn rọi bằng Gizmo 3 trục (G) — Giữ Shift để giữ nguyên hướng chiếu">
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="M12 2v20M2 12h20m-10-10-3 3m3-3 3 3m-3 17-3-3m3 3 3-3M2 12l3-3m-3 3 3 3m17-3-3-3m3 3-3 3"/></svg>
  </button>
  <button type="button" class="sio-tool" data-tool="spot-rotate" title="Xoay hướng chiếu đèn rọi trực tiếp (R) — Kéo điểm đích của đèn trên 3D">
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="M21 12a9 9 0 1 1-2.64-6.36"/><path d="M21 3v6h-6"/></svg>
  </button>
  <button type="button" class="sio-tool" data-tool="measure" title="Thước đo 3D theo mm (M) — Nhấp 2 điểm trên bề mặt tim SIO để đo khoảng cách thực">
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="M3 17 17 3l4 4L7 21l-4-4Z"/><path d="m14 6 2 2m-5 1 2 2m-5 1 2 2"/></svg>
  </button>
  <button type="button" class="sio-tool sio-tool-clear" data-tool="measure-clear" title="Xóa tất cả các đoạn đo 3D hiện có" hidden>
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="M18 6 6 18M6 6l12 12"/></svg>
  </button>
`;

const TOOLBOX_ENDO_HTML = `
  <button type="button" class="sio-tool is-active" data-tool="endo-look" title="Nhìn &amp; di chuyển nội soi (Kéo chuột · W/S/A/D/Q/E) — Chống xuyên thành ≥ 4.0 mm">
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg>
  </button>
`;

export function mountSioWorkstation(
  shell: HTMLElement,
  viewport: HTMLElement,
  sceneManager: SceneManager,
): SioWorkstationController {
  const topbar = shell.querySelector<HTMLElement>('#sio-topbar')!;
  const vpHeader = viewport.querySelector<HTMLElement>('#vp-header')!;
  const toolbox = viewport.querySelector<HTMLElement>('#sio-toolbox')!;
  const dockSplitter = shell.querySelector<HTMLElement>('#sio-dock-splitter')!;
  const rightDock = shell.querySelector<HTMLElement>('#sio-right-dock')!;
  const timeline = shell.querySelector<HTMLElement>('#sio-timeline')!;
  const statusKeys = shell.querySelector<HTMLElement>('#bl-status-keys')!;
  const statusStatsBtn = shell.querySelector<HTMLButtonElement>('#bl-status-stats')!;

  // Viewport Flat HUD overlays (only shown when SIO Workstation is active)
  const hudPill = viewport.querySelector<HTMLElement>('#sio-hud-pill')!;
  const techDrawer = viewport.querySelector<HTMLElement>('#sio-tech-drawer')!;
  const axisTriad = viewport.querySelector<HTMLElement>('#sio-axis-triad')!;
  const measureLayer = viewport.querySelector<HTMLElement>('#bl-measure-layer')!;
  const splitCurtain = viewport.querySelector<HTMLElement>('#bl-split-curtain')!;
  const splitLeftLbl = viewport.querySelector<HTMLElement>('#bl-split-left-lbl')!;
  const splitBar = viewport.querySelector<HTMLElement>('#bl-split-bar')!;
  const splitRightSel = viewport.querySelector<HTMLSelectElement>('#bl-split-right-sel')!;
  splitRightSel.innerHTML = modes
    .map((m) => `<option value="${m}" ${m === 'Blinn-Phong + SSS' ? 'selected' : ''}>${m}</option>`)
    .join('');

  let active = false;
  let workspace: SioWorkspaceId = 'explore';
  let activePropsTab: PropsTabId = 'anatomy';
  let propsPinned = false;
  let lastNonEndoWorkspace: SioWorkspaceId = 'explore';
  let techHudOpen = false;
  let dockCollapsed = false;
  let tPanelVisible = true;
  let overlaysPopOpen = false;
  let shadingPopOpen = false;
  let measureActive = false;
  let splitEnabled = false;
  let splitRatio = 0.5;
  let splitRightMode: Mode = 'Blinn-Phong + SSS';
  let selectedAnatomyLabel = 'Cụm Tim SIO (Scene)';
  const undoStack: Array<Record<string, unknown>> = [];
  const redoStack: Array<Record<string, unknown>> = [];

  const axisGizmo = mountAxisGizmo(axisTriad, sceneManager, () => renderHud());
  const endoPipFrame = viewport.querySelector<HTMLElement>('#endo-pip-frame')!;
  const endoPipBadge = viewport.querySelector<HTMLElement>('#endo-pip-badge')!;
  const endoPipMeta = viewport.querySelector<HTMLElement>('#endo-pip-meta')!;
  const cardHost = viewport.querySelector<HTMLElement>('.fma-card')!;

  // Mirrored Lab state for instant consistent UI across all 4 workspaces
  let currentShader: Mode = 'Phong';
  let assetSource = 'SIO Heart Display (CC BY 4.0)';
  let lastStats: RenderStats = { fps: 0, frameMs: 0, triangles: 0, drawCalls: 0 };
  let ambGain = 1.0;
  let shadowOn = true;
  let terms = { ambient: true, diffuse: true, specular: true, sss: true };
  let lastSpots: MultiSpotSnapshot = sceneManager.getMultiSpotState();
  let clipAxis: 'off' | 'X' | 'Y' | 'Z' = 'off';
  let clipOffset = SIO_HEART_SECTIONS.Y.offset;
  let stencilOn = true;
  let sliceMode: SourceSliceMode = 'off';
  let sliceOpacity = 0.92;
  let sliceStatus = 'Chưa bật lát ảnh nguồn (chọn trục cắt X/Y/Z rồi bật CT hoặc RGB).';
  let lastEndo: EndoscopyStateSnapshot | null = null;
  let lastCardiac: CardiacDynamicState = {
    loaded: false,
    playing: false,
    phase: 0,
    phasePct: 0,
    phaseLabelVi: 'Tĩnh tham chiếu · Cuối tâm trương (ED)',
    conradPhaseIndex: 0,
    speedBpm: 60,
    activeDeformation: false,
    maxAbsDispMm: 0,
  };

  topbar.innerHTML = `
    <div class="sio-brand-left">
      <div class="sio-brand-mark">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
          <path d="M12 21s-7-4.5-9-9.5A5.5 5.5 0 0 1 12 6a5.5 5.5 0 0 1 9 5.5c-2 5-9 9.5-9 9.5Z"/>
          <path d="M8 12h2.5l1.5-3 2 6 1.5-3H18"/>
        </svg>
        <span>SIO CARDIAC LAB</span>
      </div>
    </div>
    <nav class="sio-ws-tabs" role="tablist" aria-label="Bốn workspace Lab Tim SIO">
      <button type="button" class="sio-ws-tab is-active" role="tab" aria-selected="true" data-ws="explore">Khảo sát <kbd>1</kbd></button>
      <button type="button" class="sio-ws-tab" role="tab" aria-selected="false" data-ws="lighting">Chiếu sáng <kbd>2</kbd></button>
      <button type="button" class="sio-ws-tab" role="tab" aria-selected="false" data-ws="section">Mặt cắt <kbd>3</kbd></button>
      <button type="button" class="sio-ws-tab" role="tab" aria-selected="false" data-ws="endoscopy">Nội soi <kbd>4</kbd></button>
    </nav>
    <div class="sio-top-actions">
      <select id="sio-top-variant" class="sio-select-compact" aria-label="Phiên bản lưới SIO">
        <option value="display" selected>Display · 375k</option>
        <option value="reference">Reference · 1.81M</option>
      </select>
      <button type="button" class="sio-btn" id="sio-tech-hud-btn" aria-expanded="false" aria-controls="sio-tech-drawer" title="Bật/Tắt HUD Kỹ thuật (F3)">
        <span id="sio-fps-pill">HUD Kỹ thuật ▾</span>
      </button>
      <button type="button" class="sio-btn" id="sio-png-btn" title="Xuất ảnh chụp khung nhìn hiện tại (F12)">PNG</button>
      <button type="button" class="sio-btn" id="sio-dock-toggle" aria-expanded="true" aria-controls="sio-right-dock" title="Thu gọn hoặc mở rộng bảng Cây cảnh &amp; Thuộc tính (N)">Dock</button>
    </div>
  `;

  vpHeader.innerHTML = `
    <div class="vp-hd-left">
      <button type="button" class="vp-hd-btn is-active" id="vp-toggle-t" title="Ẩn/Hiện thanh công cụ thao tác 3D nổi (T)">
        <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="2" y="2.5" width="3.5" height="11" rx="0.8"/><rect x="7.5" y="2.5" width="6.5" height="11" rx="0.8" opacity="0.45"/></svg>
      </button>
      <span class="vp-hd-mode" id="vp-mode-label">Khảo sát 3D</span>
    </div>
    <div class="vp-hd-right">
      <div class="vp-pop-anchor">
        <button type="button" class="vp-hd-btn" id="vp-overlays-btn" aria-expanded="false" title="Bật/Tắt các lớp hiển thị phụ trợ trên Viewport (Overlays)">
          <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4"><circle cx="6.2" cy="8" r="3.6"/><circle cx="10.2" cy="8" r="3.6" fill="currentColor" fill-opacity="0.22"/></svg>
          <span>Overlays ▾</span>
        </button>
        <div class="vp-popover" id="vp-overlays-pop" hidden>
          <div class="vp-pop-title">Viewport Overlays</div>
          <label class="sio-check"><input type="checkbox" id="ov-cones" checked><span>Nón đèn &amp; Gizmo 3 trục</span></label>
          <label class="sio-check"><input type="checkbox" id="ov-floor" checked><span>Sàn hứng bóng (Lab Floor)</span></label>
          <label class="sio-check"><input type="checkbox" id="ov-stencil" checked><span>Nắp tiết diện Stencil (4 buồng)</span></label>
          <label class="sio-check"><input type="checkbox" id="ov-pin" checked><span>Vi-ghim mốc lát 1420</span></label>
          <label class="sio-check"><input type="checkbox" id="ov-wireframe"><span>Phủ lưới tam giác (Wireframe Overlay)</span></label>
        </div>
      </div>
      <button type="button" class="vp-hd-btn" id="vp-split-btn" aria-pressed="false" title="Bật/Tắt rèm so sánh trực tiếp 2 mô hình tô bóng A/B trên cùng 1 khung hình">A/B</button>
      <div class="vp-pop-anchor">
        <button type="button" class="vp-hd-btn is-active" id="vp-shading-btn" aria-expanded="false" title="Chuyển nhanh 7 mô hình tô bóng GLSL (Z)">
          <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4"><circle cx="8" cy="8" r="5.2"/><path d="M8 2.8A5.2 5.2 0 0 1 8 13.2Z" fill="currentColor" opacity="0.4"/></svg>
          <span id="vp-shading-label">Phong ▾</span>
        </button>
        <div class="vp-popover vp-shading-pop" id="vp-shading-pop" hidden>
          <div class="vp-pop-title">Viewport Shading (Z)</div>
          ${modes
            .map(
              (m) =>
                `<button type="button" class="vp-pop-item ${m === currentShader ? 'is-active' : ''}" data-vp-shader="${m}">${m}</button>`,
            )
            .join('')}
        </div>
      </div>
    </div>
  `;

  rightDock.innerHTML = `
    <section class="sio-pane sio-outliner-pane" id="sio-outliner-pane" aria-label="Cây cảnh"></section>
    <div id="sio-pane-splitter" class="bl-splitter bl-splitter-h" role="separator" aria-orientation="horizontal" title="Kéo để thay đổi tỷ lệ Cây cảnh &amp; Thuộc tính · Nhấp đúp để đặt lại mặc định"></div>
    <section class="sio-pane sio-props-pane" id="sio-props-pane" aria-label="Thuộc tính theo miền">
      <header class="sio-pane-hd ol-hd-compact">
        <span id="sio-props-title" class="bl-props-hd-lbl">Thuộc tính</span>
        <div class="ol-search-inline">
          <svg class="ol-search-ic" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true">
            <circle cx="7" cy="7" r="4.5"/><path d="m10.5 10.5 3 3"/>
          </svg>
          <input type="search" id="bl-props-search" class="ol-search-input" placeholder="Tìm thuộc tính..." aria-label="Tìm nhanh thuộc tính">
        </div>
        <span id="sio-props-badge" class="sio-hd-meta">Giải phẫu</span>
      </header>
      <div class="bl-props-crumb-bar">
        <span id="bl-props-crumb" class="bl-props-crumb">Scene · Cụm Tim SIO</span>
        <button type="button" id="bl-props-pin" class="ol-hd-btn" aria-pressed="false" title="Ghim tab thuộc tính hiện tại (không tự chuyển khi chọn đối tượng khác)">📌</button>
      </div>
      <div class="bl-props-shell">
        <nav class="bl-props-nav" role="tablist" aria-label="5 miền thuộc tính chuẩn Blender">
          <button type="button" class="bl-ptab" data-ptab="shading" data-color="coral" role="tab" aria-selected="false" title="Toàn cảnh · Tô bóng GLSL, Bóng đổ, Render Pass &amp; Quản lý màu">
            <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="8" cy="8" r="5.5"/><path d="M8 2.5A5.5 5.5 0 0 1 8 13.5Z" fill="currentColor" opacity="0.35"/></svg>
          </button>
          <button type="button" class="bl-ptab" data-ptab="section" data-color="teal" role="tab" aria-selected="false" title="Toàn cảnh · Mặt cắt giải phẫu &amp; Lát ảnh nguồn CT/RGB">
            <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="2.2" y="2.2" width="11.6" height="11.6" rx="1.2" opacity="0.5"/><line x1="1.8" y1="8" x2="14.2" y2="8" stroke-width="1.8"/></svg>
          </button>
          <div class="bl-ptab-sep" aria-hidden="true"></div>
          <button type="button" class="bl-ptab is-active" data-ptab="anatomy" data-color="orange" role="tab" aria-selected="true" title="Đối tượng · Giải phẫu đang chọn, Cô lập &amp; Metadata SIO">
            <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5"><polygon points="8,2.2 13.8,12.8 2.2,12.8"/></svg>
          </button>
          <button type="button" class="bl-ptab" data-ptab="lighting" data-color="yellow" role="tab" aria-selected="false" title="Đối tượng · Đèn rọi (Spotlight): Vị trí, hướng, chùm sáng &amp; màu sắc">
            <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="8" cy="7" r="3"/><path d="M8 1.5v1.3M8 11.5v2.2M3.2 7H1.8M14.2 7h-1.4M4.5 3.5l1 1M11.5 3.5l-1 1"/></svg>
          </button>
          <button type="button" class="bl-ptab" data-ptab="camera" data-color="blue" role="tab" aria-selected="false" title="Đối tượng · Camera Lab &amp; Nội soi Nhĩ phải">
            <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="1.8" y="4.2" width="8.6" height="7.6" rx="1.2"/><path d="m10.4 6.6 3.8-2v6.8l-3.8-2"/></svg>
          </button>
        </nav>
        <div class="sio-pane-body bl-props-body">
          <!-- TAB 1: ANATOMY / OBJECT ONLY (Zero visibility duplication — Outliner owns visibility!) -->
          <div class="sio-prop-view" data-prop-tab="anatomy">
            <details class="bl-acc" open>
              <summary class="bl-acc-hd">Cấu trúc đang chọn &amp; Cô lập</summary>
              <div class="bl-acc-body">
                <p class="sio-note" id="sio-exp-selected">Nhấp vào cơ tim/mạch trên 3D hoặc Cây cảnh để chọn.</p>
                <div class="sio-grid-2">
                  <button type="button" class="sio-btn" id="sio-btn-isolate" title="Cô lập cấu trúc đang chọn (/ hoặc I)">Cô lập (/)</button>
                  <button type="button" class="sio-btn" id="sio-btn-showall" title="Hiện lại toàn bộ cấu trúc tim (Alt+H)">Hiện đủ (Alt+H)</button>
                </div>
              </div>
            </details>
            <details class="bl-acc" open>
              <summary class="bl-acc-hd">Nguồn dữ liệu giải phẫu SIO</summary>
              <div class="bl-acc-body">
                <div class="sio-kv-row"><span>Bộ dữ liệu</span><strong>SIO VHM (Zenodo 15882019)</strong></div>
                <div class="sio-kv-row"><span>Hệ tọa độ</span><strong>SIO-VHM-YUP-METRIC-V1</strong></div>
                <div class="sio-kv-row"><span>Mã FMA</span><strong>Giữ nguyên nhãn SIO gốc</strong></div>
              </div>
            </details>
          </div>

          <!-- TAB 2: SPOTLIGHT DATA ONLY (Zero tool buttons, zero overlays, zero shaders!) -->
          <div class="sio-prop-view" data-prop-tab="lighting" hidden>
            <div id="ws-spot-empty" class="sio-note" hidden>Chưa có đèn rọi nào được chọn. Bấm <strong>+</strong> ở Cây cảnh hoặc chọn đèn trên Viewport.</div>
            <div id="ws-spot-editor">
              <div class="sio-spot-head-row">
                <input type="text" id="ws-sp-name" class="sio-text-input" maxlength="36" aria-label="Tên đèn rọi đang chọn" placeholder="Tên đèn rọi">
                <button type="button" class="sio-btn" id="ws-sp-toggle" title="Bật hoặc tắt đèn rọi đang chọn">Bật</button>
                <button type="button" class="sio-btn is-danger" id="ws-sp-delete" title="Xóa đèn rọi đang chọn (Delete)">Xóa</button>
              </div>
              <div class="sio-shadow-card" id="ws-sp-shadow-card">
                <div class="sio-shadow-role" id="ws-sp-shadow-role">Vai trò: Góp sáng</div>
                <button type="button" class="sio-btn" id="ws-sp-shadow-btn">★ Đặt làm đèn đổ bóng chính</button>
              </div>
              <details class="bl-acc" open>
                <summary class="bl-acc-hd">Vị trí &amp; Hướng chiếu</summary>
                <div class="bl-acc-body">
                  <div class="bl-stack">
                    <div class="bl-num-field" data-label="Vị trí X" data-unit="m" data-decimals="3" data-sign="1">
                      <input type="range" id="ws-sp-x" min="-0.45" max="0.50" step="0.005" value="0.21">
                    </div>
                    <div class="bl-num-field" data-label="Y" data-unit="m" data-decimals="3" data-sign="1">
                      <input type="range" id="ws-sp-y" min="0.12" max="0.68" step="0.005" value="0.41">
                    </div>
                    <div class="bl-num-field" data-label="Z" data-unit="m" data-decimals="3" data-sign="1">
                      <input type="range" id="ws-sp-z" min="-0.45" max="0.48" step="0.005" value="0.22">
                    </div>
                  </div>
                  <div class="bl-stack">
                    <div class="bl-num-field" data-label="Azimuth" data-unit="°" data-decimals="0">
                      <input type="range" id="ws-sp-az" min="0" max="360" step="1" value="220">
                    </div>
                    <div class="bl-num-field" data-label="Elevation" data-unit="°" data-decimals="0">
                      <input type="range" id="ws-sp-el" min="-85" max="85" step="1" value="-35">
                    </div>
                  </div>
                </div>
              </details>
              <details class="bl-acc" open>
                <summary class="bl-acc-hd">Chùm sáng (Beam)</summary>
                <div class="bl-acc-body">
                  <div class="bl-stack">
                    <div class="bl-num-field" data-label="Cường độ" data-unit="%" data-decimals="0" data-scale="100">
                      <input type="range" id="ws-sp-int" min="0" max="2.2" step="0.05" value="1.35">
                    </div>
                    <div class="bl-num-field" data-label="Góc mở" data-unit="°" data-decimals="0">
                      <input type="range" id="ws-sp-cone" min="15" max="80" step="1" value="48">
                    </div>
                    <div class="bl-num-field" data-label="Penumbra" data-unit="%" data-decimals="0" data-scale="100">
                      <input type="range" id="ws-sp-pen" min="0" max="0.8" step="0.02" value="0.35">
                    </div>
                  </div>
                  <div class="bl-color-row">
                    <span class="bl-num-label">Màu đèn</span>
                    <div class="bl-color-ctrls">
                      <input type="color" id="ws-sp-color" value="#ffffff" aria-label="Màu đèn rọi đang chọn" title="Chọn màu sắc đèn rọi">
                      <button type="button" class="sio-mini-btn" data-kelvin="#ffffff" title="Trắng phẫu thuật 6000K">6000K</button>
                      <button type="button" class="sio-mini-btn" data-kelvin="#fff1d6" title="Trắng ấm 3500K">3500K</button>
                      <button type="button" class="sio-mini-btn" data-kelvin="#cfe8ff" title="Xanh lạnh đối chiếu">Lạnh</button>
                    </div>
                  </div>
                </div>
              </details>
            </div>
          </div>

          <!-- TAB 3: SHADING & GLOBAL RENDERING ONLY (Blender EEVEE Render Tree) -->
          <div class="sio-prop-view" data-prop-tab="shading" hidden>
            <details class="bl-acc" open>
              <summary class="bl-acc-hd">Mô hình tô bóng GLSL</summary>
              <div class="bl-acc-body">
                <label class="sio-field">
                  <span>Shader tô bóng</span>
                  <select id="ws-lit-shader">${modes.map((m) => `<option value="${m}" ${m === currentShader ? 'selected' : ''}>${m}</option>`).join('')}</select>
                </label>
                <p class="sio-note" id="ws-lit-cite">${SHADER_CITES[currentShader]}</p>
                <div class="bl-num-field" data-label="Ambient" data-unit="%" data-decimals="0" data-scale="100">
                  <input type="range" id="ws-again" min="0" max="1.5" step="0.05" value="1">
                </div>
              </div>
            </details>
            <details class="bl-acc" open>
              <summary class="bl-acc-hd bl-acc-chk-hd">
                <input type="checkbox" id="ws-shadow-chk" checked aria-label="Bật tắt lượt bóng đổ">
                <span>Bóng đổ (Shadow Map)</span>
              </summary>
              <div class="bl-acc-body">
                <div class="sio-grid-2">
                  <button type="button" class="sio-btn" data-sh-res="1024" title="Shadow Map 1024×1024 (nhẹ GPU hơn)">1024 px</button>
                  <button type="button" class="sio-btn is-accent" data-sh-res="2048" title="Shadow Map 2048×2048 (viền bóng sắc nét)">2048 px</button>
                </div>
                <details class="bl-acc bl-acc-sub">
                  <summary class="bl-acc-hd">Nâng cao · Shadow Bias [WIL78]</summary>
                  <div class="bl-acc-body">
                    <div class="bl-stack">
                      <div class="bl-num-field" data-label="Depth Bias" data-unit="" data-decimals="4">
                        <input type="range" id="ws-sh-bias" min="0" max="0.005" step="0.0001" value="0.0011">
                      </div>
                      <div class="bl-num-field" data-label="Normal Bias" data-unit="" data-decimals="4">
                        <input type="range" id="ws-sh-nbias" min="0" max="0.004" step="0.0001" value="0.0004">
                      </div>
                    </div>
                  </div>
                </details>
              </div>
            </details>
            <details class="bl-acc">
              <summary class="bl-acc-hd">Render Pass chẩn đoán</summary>
              <div class="bl-acc-body">
                <label class="sio-field">
                  <span>Kênh xuất (Pass)</span>
                  <select id="ws-debug-pass">
                    <option value="0" selected>Combined (Tổng hợp)</option>
                    <option value="1">World Normals (Pháp tuyến RGB)</option>
                    <option value="2">Shadow Only (Vùng bóng [WIL78])</option>
                    <option value="3">Depth Z (Bản đồ độ sâu)</option>
                    <option value="4">Face Orientation (Ngoài Xanh / Trong Đỏ)</option>
                  </select>
                </label>
              </div>
            </details>
            <details class="bl-acc">
              <summary class="bl-acc-hd">Tách thành phần phản xạ (Ablation)</summary>
              <div class="bl-acc-body">
                <div class="sio-grid-2">
                  <label class="sio-check"><input type="checkbox" id="ws-t-amb" checked><span>Ambient</span></label>
                  <label class="sio-check"><input type="checkbox" id="ws-t-diff" checked><span>Diffuse</span></label>
                  <label class="sio-check"><input type="checkbox" id="ws-t-spec" checked><span>Specular</span></label>
                  <label class="sio-check"><input type="checkbox" id="ws-t-sss" checked><span>SSS</span></label>
                </div>
              </div>
            </details>
            <details class="bl-acc">
              <summary class="bl-acc-hd">Quản lý màu (Color Management)</summary>
              <div class="bl-acc-body">
                <div class="sio-grid-2">
                  <button type="button" class="sio-btn is-accent" data-tm-mode="aces" title="Tone mapping ACES Filmic chống cháy sáng">ACES Filmic</button>
                  <button type="button" class="sio-btn" data-tm-mode="linear" title="Linear Raw (không nén sáng)">Linear Raw</button>
                </div>
                <div class="bl-num-field" data-label="Exposure" data-unit="EV" data-decimals="2">
                  <input type="range" id="ws-exposure" min="0.4" max="2.2" step="0.05" value="1.15">
                </div>
              </div>
            </details>
            <details class="bl-acc">
              <summary class="bl-acc-hd">Kịch bản Thực nghiệm (JSON)</summary>
              <div class="bl-acc-body">
                <div class="sio-grid-2">
                  <button type="button" class="sio-btn" id="ws-preset-save" title="Lưu toàn bộ cấu hình Camera/Đèn/Shader/Pha ra tệp JSON">Lưu JSON</button>
                  <button type="button" class="sio-btn" id="ws-preset-load" title="Nạp lại kịch bản thực nghiệm từ tệp JSON">Nạp JSON</button>
                </div>
                <input type="file" id="ws-preset-file" accept=".json,application/json" hidden>
              </div>
            </details>
          </div>

          <!-- TAB 4: SECTION & SOURCE SLICES ONLY -->
          <div class="sio-prop-view" data-prop-tab="section" hidden>
            <details class="bl-acc" open>
              <summary class="bl-acc-hd">Mặt cắt giải phẫu [VIO04]</summary>
              <div class="bl-acc-body">
                <div class="sio-grid-4">
                  <button type="button" class="sio-btn is-accent" data-clip-axis="off">Tắt</button>
                  <button type="button" class="sio-btn" data-clip-axis="X">Trục X</button>
                  <button type="button" class="sio-btn" data-clip-axis="Y">Trục Y</button>
                  <button type="button" class="sio-btn" data-clip-axis="Z">Trục Z</button>
                </div>
                <div class="bl-num-field" data-label="Vị trí cắt" data-unit="m" data-decimals="3" data-sign="1">
                  <input type="range" id="ws-clip-off" min="-0.085" max="0.330" step="0.001" value="0.1965" disabled>
                </div>
              </div>
            </details>
            <details class="bl-acc" open>
              <summary class="bl-acc-hd">Lát cắt nhanh qua 4 buồng</summary>
              <div class="bl-acc-body">
                <div class="sio-grid-3">
                  <button type="button" class="sio-btn" id="ws-qsec-y">Ngang (Y)</button>
                  <button type="button" class="sio-btn" id="ws-qsec-z">Trán (Z)</button>
                  <button type="button" class="sio-btn" id="ws-qsec-x">Dọc (X)</button>
                </div>
              </div>
            </details>
            <details class="bl-acc" open>
              <summary class="bl-acc-hd">Lát ảnh nguồn SIO (1 mm · Unlit)</summary>
              <div class="bl-acc-body">
                <div class="sio-grid-3">
                  <button type="button" class="sio-btn is-accent" data-slice-mode="off">Tắt</button>
                  <button type="button" class="sio-btn" data-slice-mode="ct">Frozen CT</button>
                  <button type="button" class="sio-btn" data-slice-mode="rgb">Cryo RGB</button>
                </div>
                <div class="bl-num-field" data-label="Độ mờ đục" data-unit="%" data-decimals="0" data-scale="100">
                  <input type="range" id="ws-slice-op" min="0.1" max="1" step="0.02" value="0.92">
                </div>
                <p class="sio-note" id="ws-slice-note">${sliceStatus}</p>
              </div>
            </details>
          </div>

          <!-- TAB 5: CAMERA & STAGE 1 ENDOSCOPY ONLY -->
          <div class="sio-prop-view" data-prop-tab="camera" hidden>
            <details class="bl-acc" open>
              <summary class="bl-acc-hd">Camera Lab chính (FOV 45°)</summary>
              <div class="bl-acc-body">
                <div class="sio-grid-2">
                  <button type="button" class="sio-btn" id="ws-cam-front" title="Đặt lại góc nhìn mặt trước cụm tim">Mặt trước Tim</button>
                  <button type="button" class="sio-btn" id="ws-cam-4ch" title="Mở lát cắt ngang 4 buồng (Y) và hướng camera trực diện">Cắt 4 buồng (Y)</button>
                </div>
              </div>
            </details>
            <details class="bl-acc" open>
              <summary class="bl-acc-hd">Nội soi Nhĩ phải · SIO 11012</summary>
              <div class="bl-acc-body">
                <p class="sio-note" id="ws-endo-tel">FOV ${SIO_RA_ENDOSCOPY_CONFIG.fovDeg}° · Near 1.2 mm · Kéo chuột hoặc phím W/S/A/D/Q/E.</p>
                <div class="sio-grid-2">
                  <button type="button" class="sio-btn" id="ws-endo-a">Góc A · Bị che</button>
                  <button type="button" class="sio-btn" id="ws-endo-b">Góc B · Lộ mốc</button>
                </div>
                <div class="sio-grid-3">
                  <button type="button" class="sio-btn" id="ws-endo-fwd">↑ Tiến</button>
                  <button type="button" class="sio-btn" id="ws-endo-back">↓ Lùi</button>
                  <button type="button" class="sio-btn" id="ws-endo-yl">↺ Trái</button>
                  <button type="button" class="sio-btn" id="ws-endo-yr">↻ Phải</button>
                  <button type="button" class="sio-btn" id="ws-endo-pu">⤴ Ngẩng</button>
                  <button type="button" class="sio-btn" id="ws-endo-pd">⤵ Cúi</button>
                </div>
              </div>
            </details>
            <details class="bl-acc" id="ws-endo-torch-acc" open>
              <summary class="bl-acc-hd">Đèn rọi nội soi (Torch)</summary>
              <div class="bl-acc-body">
                <div class="sio-grid-2">
                  <button type="button" class="sio-btn" id="ws-endo-coax">Đồng trục (44°)</button>
                  <button type="button" class="sio-btn" id="ws-endo-graze">Chiếu lướt (52°)</button>
                </div>
                <div class="bl-stack">
                  <div class="bl-num-field" data-label="Lệch ngang" data-unit="°" data-decimals="0">
                    <input type="range" id="ws-ety" min="-28" max="28" step="1" value="0">
                  </div>
                  <div class="bl-num-field" data-label="Lệch dọc" data-unit="°" data-decimals="0">
                    <input type="range" id="ws-etp" min="-24" max="24" step="1" value="0">
                  </div>
                  <div class="bl-num-field" data-label="Góc mở" data-unit="°" data-decimals="0">
                    <input type="range" id="ws-etc" min="18" max="64" step="1" value="44">
                  </div>
                  <div class="bl-num-field" data-label="Cường độ" data-unit="%" data-decimals="0" data-scale="100">
                    <input type="range" id="ws-eti" min="0.4" max="2.4" step="0.05" value="1.25">
                  </div>
                  <div class="bl-num-field" data-label="Parallax" data-unit="mm" data-decimals="1">
                    <input type="range" id="ws-etpar" min="0" max="6.0" step="0.1" value="0.4">
                  </div>
                </div>
              </div>
            </details>
          </div>
        </div>
      </div>
    </section>
  `;

  const timelineBar = createTimelineBar(timeline, {
    onTogglePlay: () => sceneManager.setCardiacPlaying(!lastCardiac.playing),
    onJumpStaticEd: () => sceneManager.resetCardiacStatic(),
    onJumpEs: () => sceneManager.setCardiacPhase(0.4),
    onSetBpm: (bpm) => sceneManager.setCardiacSpeedBpm(bpm),
    onScrubPhase: (phase01) => sceneManager.setCardiacPhase(phase01),
    onUnlock: () => {
      void (async () => {
        if (workspace === 'endoscopy') {
          await setWorkspace(lastNonEndoWorkspace);
        } else if (sliceMode !== 'off') {
          await applySliceMode('off');
        } else if (sceneManager.getSioMeshVariant() === 'reference') {
          topVariant.value = 'display';
          await sceneManager.setSioMeshVariant('display');
          renderTimeline();
          renderHud();
        }
      })();
    },
  });

  // Wire Blender Area Splitters (Viewport <-> Dock & Outliner <-> Properties)
  const paneSplitter = rightDock.querySelector<HTMLElement>('#sio-pane-splitter')!;
  attachAreaSplitters(shell, dockSplitter, rightDock, paneSplitter);

  // Query wired elements
  const wsTabs = Array.from(topbar.querySelectorAll<HTMLButtonElement>('.sio-ws-tab'));
  const topVariant = topbar.querySelector<HTMLSelectElement>('#sio-top-variant')!;
  const techHudBtn = topbar.querySelector<HTMLButtonElement>('#sio-tech-hud-btn')!;
  const fpsPill = topbar.querySelector<HTMLElement>('#sio-fps-pill')!;
  const pngBtn = topbar.querySelector<HTMLButtonElement>('#sio-png-btn')!;
  const dockToggle = topbar.querySelector<HTMLButtonElement>('#sio-dock-toggle')!;

  const outlinerPane = rightDock.querySelector<HTMLElement>('#sio-outliner-pane')!;
  const propsPane = rightDock.querySelector<HTMLElement>('#sio-props-pane')!;
  const propsBadge = rightDock.querySelector<HTMLElement>('#sio-props-badge')!;
  const propsSearchInput = rightDock.querySelector<HTMLInputElement>('#bl-props-search')!;
  const propsCrumb = rightDock.querySelector<HTMLElement>('#bl-props-crumb')!;
  const propsPinBtn = rightDock.querySelector<HTMLButtonElement>('#bl-props-pin')!;
  const propTabs = Array.from(rightDock.querySelectorAll<HTMLButtonElement>('[data-ptab]'));
  const propViews = Array.from(rightDock.querySelectorAll<HTMLElement>('[data-prop-tab]'));
  const scrubBars = enhanceScrubBars(propsPane);

  // Viewport Header controls
  const vpToggleT = vpHeader.querySelector<HTMLButtonElement>('#vp-toggle-t')!;
  const vpModeLabel = vpHeader.querySelector<HTMLElement>('#vp-mode-label')!;
  const vpOverlaysBtn = vpHeader.querySelector<HTMLButtonElement>('#vp-overlays-btn')!;
  const vpOverlaysPop = vpHeader.querySelector<HTMLElement>('#vp-overlays-pop')!;
  const ovCones = vpHeader.querySelector<HTMLInputElement>('#ov-cones')!;
  const ovFloor = vpHeader.querySelector<HTMLInputElement>('#ov-floor')!;
  const ovStencil = vpHeader.querySelector<HTMLInputElement>('#ov-stencil')!;
  const ovPin = vpHeader.querySelector<HTMLInputElement>('#ov-pin')!;
  const ovWireframe = vpHeader.querySelector<HTMLInputElement>('#ov-wireframe')!;
  const vpSplitBtn = vpHeader.querySelector<HTMLButtonElement>('#vp-split-btn')!;
  const vpShadingBtn = vpHeader.querySelector<HTMLButtonElement>('#vp-shading-btn')!;
  const vpShadingLabel = vpHeader.querySelector<HTMLElement>('#vp-shading-label')!;
  const vpShadingPop = vpHeader.querySelector<HTMLElement>('#vp-shading-pop')!;
  const vpShaderItems = Array.from(vpHeader.querySelectorAll<HTMLButtonElement>('[data-vp-shader]'));

  // Explore controls
  const expSelected = rightDock.querySelector<HTMLElement>('#sio-exp-selected')!;
  const btnIsolate = rightDock.querySelector<HTMLButtonElement>('#sio-btn-isolate')!;
  const btnShowAll = rightDock.querySelector<HTMLButtonElement>('#sio-btn-showall')!;

  // Lighting / Multi-Spotlight controls
  const spotEmpty = rightDock.querySelector<HTMLElement>('#ws-spot-empty')!;
  const spotEditor = rightDock.querySelector<HTMLElement>('#ws-spot-editor')!;
  const spName = rightDock.querySelector<HTMLInputElement>('#ws-sp-name')!;
  const spToggle = rightDock.querySelector<HTMLButtonElement>('#ws-sp-toggle')!;
  const spDelete = rightDock.querySelector<HTMLButtonElement>('#ws-sp-delete')!;
  const spShadowCard = rightDock.querySelector<HTMLElement>('#ws-sp-shadow-card')!;
  const spShadowRole = rightDock.querySelector<HTMLElement>('#ws-sp-shadow-role')!;
  const spShadowBtn = rightDock.querySelector<HTMLButtonElement>('#ws-sp-shadow-btn')!;
  const spX = rightDock.querySelector<HTMLInputElement>('#ws-sp-x')!;
  const spY = rightDock.querySelector<HTMLInputElement>('#ws-sp-y')!;
  const spZ = rightDock.querySelector<HTMLInputElement>('#ws-sp-z')!;
  const spAz = rightDock.querySelector<HTMLInputElement>('#ws-sp-az')!;
  const spEl = rightDock.querySelector<HTMLInputElement>('#ws-sp-el')!;
  const spInt = rightDock.querySelector<HTMLInputElement>('#ws-sp-int')!;
  const spCone = rightDock.querySelector<HTMLInputElement>('#ws-sp-cone')!;
  const spPen = rightDock.querySelector<HTMLInputElement>('#ws-sp-pen')!;
  const spColor = rightDock.querySelector<HTMLInputElement>('#ws-sp-color')!;
  const kelvinBtns = Array.from(rightDock.querySelectorAll<HTMLButtonElement>('[data-kelvin]'));

  const litShader = rightDock.querySelector<HTMLSelectElement>('#ws-lit-shader')!;
  const litCite = rightDock.querySelector<HTMLElement>('#ws-lit-cite')!;
  const again = rightDock.querySelector<HTMLInputElement>('#ws-again')!;
  const shadowChk = rightDock.querySelector<HTMLInputElement>('#ws-shadow-chk')!;
  const shResBtns = Array.from(rightDock.querySelectorAll<HTMLButtonElement>('[data-sh-res]'));
  const shBiasInput = rightDock.querySelector<HTMLInputElement>('#ws-sh-bias')!;
  const shNBiasInput = rightDock.querySelector<HTMLInputElement>('#ws-sh-nbias')!;
  const debugPassSel = rightDock.querySelector<HTMLSelectElement>('#ws-debug-pass')!;
  const tmModeBtns = Array.from(rightDock.querySelectorAll<HTMLButtonElement>('[data-tm-mode]'));
  const exposureInput = rightDock.querySelector<HTMLInputElement>('#ws-exposure')!;
  const presetSaveBtn = rightDock.querySelector<HTMLButtonElement>('#ws-preset-save')!;
  const presetLoadBtn = rightDock.querySelector<HTMLButtonElement>('#ws-preset-load')!;
  const presetFileInput = rightDock.querySelector<HTMLInputElement>('#ws-preset-file')!;
  const tAmb = rightDock.querySelector<HTMLInputElement>('#ws-t-amb')!;
  const tDiff = rightDock.querySelector<HTMLInputElement>('#ws-t-diff')!;
  const tSpec = rightDock.querySelector<HTMLInputElement>('#ws-t-spec')!;
  const tSss = rightDock.querySelector<HTMLInputElement>('#ws-t-sss')!;

  // Section controls
  const clipAxisBtns = Array.from(rightDock.querySelectorAll<HTMLButtonElement>('[data-clip-axis]'));
  const clipOffInput = rightDock.querySelector<HTMLInputElement>('#ws-clip-off')!;
  const sliceModeBtns = Array.from(rightDock.querySelectorAll<HTMLButtonElement>('[data-slice-mode]'));
  const sliceOpInput = rightDock.querySelector<HTMLInputElement>('#ws-slice-op')!;
  const sliceNote = rightDock.querySelector<HTMLElement>('#ws-slice-note')!;

  // Endoscopy controls
  const endoTel = rightDock.querySelector<HTMLElement>('#ws-endo-tel')!;
  const endoBtnA = rightDock.querySelector<HTMLButtonElement>('#ws-endo-a')!;
  const endoBtnB = rightDock.querySelector<HTMLButtonElement>('#ws-endo-b')!;
  const endoCoax = rightDock.querySelector<HTMLButtonElement>('#ws-endo-coax')!;
  const endoGraze = rightDock.querySelector<HTMLButtonElement>('#ws-endo-graze')!;
  const ety = rightDock.querySelector<HTMLInputElement>('#ws-ety')!;
  const etp = rightDock.querySelector<HTMLInputElement>('#ws-etp')!;
  const etc = rightDock.querySelector<HTMLInputElement>('#ws-etc')!;
  const eti = rightDock.querySelector<HTMLInputElement>('#ws-eti')!;
  const etpar = rightDock.querySelector<HTMLInputElement>('#ws-etpar')!;

  const updatePropsCrumb = () => {
    if (activePropsTab === 'lighting') {
      const sel = lastSpots.lights.find((l) => l.id === lastSpots.selectedId);
      propsCrumb.textContent = sel ? `☀ ${sel.name}` : '☀ Chưa chọn đèn rọi';
    } else if (activePropsTab === 'anatomy') {
      propsCrumb.textContent = `△ ${selectedAnatomyLabel}`;
    } else if (activePropsTab === 'shading') {
      propsCrumb.textContent = `◐ Scene · ${currentShader}`;
    } else if (activePropsTab === 'section') {
      propsCrumb.textContent = `⊟ Mặt cắt · ${clipAxis === 'off' ? 'Tắt' : clipAxis}`;
    } else {
      propsCrumb.textContent = workspace === 'endoscopy' ? '🎥 Camera Nội soi (FOV 68°)' : '🎥 Camera Lab (FOV 45°)';
    }
  };

  const setPropsTab = (tab: PropsTabId, force = false) => {
    if (propsPinned && !force) {
      updatePropsCrumb();
      return;
    }
    activePropsTab = tab;
    propTabs.forEach((btn) => {
      const isAct = btn.dataset.ptab === tab;
      btn.classList.toggle('is-active', isAct);
      btn.setAttribute('aria-selected', String(isAct));
    });
    propViews.forEach((v) => {
      v.hidden = v.dataset.propTab !== tab;
    });
    propsBadge.textContent = PROPS_TAB_LABELS[tab];
    updatePropsCrumb();
    scrubBars.syncAll();
  };

  propTabs.forEach((btn) => {
    btn.addEventListener('click', () => setPropsTab(btn.dataset.ptab as PropsTabId, true));
  });

  propsPinBtn.addEventListener('click', () => {
    propsPinned = !propsPinned;
    propsPinBtn.classList.toggle('is-active', propsPinned);
    propsPinBtn.setAttribute('aria-pressed', String(propsPinned));
  });

  propsSearchInput.addEventListener('input', () => {
    const q = propsSearchInput.value.toLowerCase().trim();
    const allAccs = Array.from(propsPane.querySelectorAll<HTMLDetailsElement>('.bl-acc'));
    if (!q) {
      allAccs.forEach((acc) => { acc.hidden = false; });
      setPropsTab(activePropsTab, true);
      return;
    }
    let firstMatchTab: PropsTabId | null = null;
    for (const view of propViews) {
      const tabId = view.dataset.propTab as PropsTabId;
      let tabHasMatch = false;
      view.querySelectorAll<HTMLDetailsElement>('.bl-acc').forEach((acc) => {
        const hit = (acc.textContent ?? '').toLowerCase().includes(q);
        acc.hidden = !hit;
        if (hit) {
          acc.open = true;
          tabHasMatch = true;
        }
      });
      if (tabHasMatch && !firstMatchTab) firstMatchTab = tabId;
    }
    if (firstMatchTab) setPropsTab(firstMatchTab, true);
  });

  const pushUndoSnapshot = () => {
    undoStack.push(sceneManager.exportScenePreset());
    if (undoStack.length > 25) undoStack.shift();
    redoStack.length = 0;
  };

  const closeViewportPopovers = () => {
    overlaysPopOpen = false;
    shadingPopOpen = false;
    vpOverlaysPop.hidden = true;
    vpShadingPop.hidden = true;
    vpOverlaysBtn.setAttribute('aria-expanded', 'false');
    vpShadingBtn.setAttribute('aria-expanded', 'false');
  };

  const syncOverlaysUi = () => {
    ovCones.checked = lastSpots.conesVisible;
    ovFloor.checked = sceneManager.isLabFloorVisible();
    ovStencil.checked = stencilOn;
    ovPin.checked = lastEndo?.landmarkPinVisible ?? true;
  };

  const syncTPanelVisibility = () => {
    toolbox.hidden = !active || !tPanelVisible;
    viewport.classList.toggle('is-tpanel-hidden', !tPanelVisible);
    vpToggleT.classList.toggle('is-active', tPanelVisible);
  };

  const syncShader = (mode: Mode) => {
    currentShader = mode;
    litShader.value = mode;
    litCite.textContent = SHADER_CITES[mode];
    vpShadingLabel.textContent = `${mode} ▾`;
    splitLeftLbl.textContent = mode;
    vpShaderItems.forEach((b) => b.classList.toggle('is-active', b.dataset.vpShader === mode));
    sceneManager.setMode(mode);
    updatePropsCrumb();
    renderHud();
  };

  const renderHud = () => {
    if (!active) return;
    const shaderName = workspace === 'endoscopy' ? 'Blinn-Phong' : currentShader;
    const phaseText =
      workspace === 'endoscopy'
        ? `FOV 68° · Cách thành ${lastEndo ? lastEndo.wallClearanceMm.toFixed(1) : '—'} mm`
        : sliceMode !== 'off'
          ? `Lát ${sliceMode.toUpperCase()} · Khóa tĩnh 0%`
          : lastCardiac.activeDeformation
            ? `3D Động · Pha ${Math.round(lastCardiac.phasePct)}%`
            : 'Tĩnh tham chiếu 0% (ED)';
    const clipText =
      workspace === 'endoscopy'
        ? `Mốc lát 1420: ${lastEndo?.landmarkVisibleFromCamera ? 'Lộ trực tiếp' : 'Bị che'}`
        : clipAxis === 'off'
          ? 'Cắt: Tắt'
          : `Cắt ${clipAxis} (${clipOffset >= 0 ? '+' : ''}${clipOffset.toFixed(3)}m)`;

    const enabledSpots = lastSpots.lights.filter((l) => l.enabled).length;
    const shadowCaster = lastSpots.shadowCasterId
      ? lastSpots.lights.find((l) => l.id === lastSpots.shadowCasterId) ?? null
      : null;
    const shadowHudText = !shadowOn
      ? 'Bóng: Tắt'
      : shadowCaster
        ? shadowCaster.enabled
          ? `★ Bóng: ${shadowCaster.name.split(' ·')[0]}`
          : `Bóng dừng (${shadowCaster.name.split(' ·')[0]} tắt)`
        : 'Bóng: Chưa chỉ định';

    const projTag = sceneManager.getCameraProjection() === 'orthographic' ? ' · Ortho 1:1' : '';
    const lockTag = sceneManager.isCameraLocked() ? ' · 🔒 Khóa góc' : '';
    hudPill.innerHTML = `
      <div class="sio-hud-line-1">
        <span class="sio-hud-dot"></span>
        <strong>${WORKSPACE_LABELS[workspace]}</strong>
        <span class="sio-hud-sep">·</span>
        <span>${shaderName}${projTag}${lockTag}</span>
        ${
          workspace === 'endoscopy'
            ? ''
            : `<span class="sio-hud-sep">·</span><span>Đèn ${enabledSpots}/${lastSpots.lights.length} (${shadowHudText})</span>`
        }
      </div>
      <div class="sio-hud-line-2">
        <span>${clipText}</span>
        <span class="sio-hud-sep">·</span>
        <span class="sio-hud-acc">${phaseText}</span>
      </div>
    `;

    fpsPill.textContent = `${lastStats.fps || '—'} FPS · ${lastStats.frameMs.toFixed(1)} ms ${techHudOpen ? '▴' : '▾'}`;
    const triK = lastStats.triangles >= 1000 ? `${Math.round(lastStats.triangles / 1000)}k` : String(lastStats.triangles);
    statusStatsBtn.textContent = `${lastStats.fps || '—'} FPS | ${lastStats.frameMs.toFixed(1)} ms | ${triK} Tris | ${lastStats.drawCalls} Draws`;
    statusStatsBtn.classList.toggle('is-active', techHudOpen);
    statusKeys.textContent =
      workspace === 'endoscopy'
        ? '[Kéo] Nhìn · [W/S] Tiến/Lùi · [A/D] Trái/Phải · [Q/E] Ngẩng/Cúi · [1–3] Thoát'
        : workspace === 'lighting' || lastSpots.toolMode !== 'select'
          ? '[G] Đặt đèn · [R] Xoay đèn · [Shift+Kéo] Giữ hướng · [Del] Xóa · [Z] Shader'
          : workspace === 'section'
            ? '[LMB] Xoay · [F] Khung · [Z] Shader · [T/N] Ẩn bảng · [Space] Phát/Dừng'
            : '[LMB] Xoay · [F] Khung · [H/Alt+H] Ẩn/Hiện · [/] Cô lập · [Z] Shader · [Space] Phát';
    techHudBtn.setAttribute('aria-expanded', String(techHudOpen));
    techHudBtn.classList.toggle('is-accent', techHudOpen);
    techDrawer.hidden = !techHudOpen;
    if (techHudOpen) {
      const shLabel =
        workspace === 'endoscopy'
          ? 'Endo Spot 1024'
          : shadowOn && lastSpots.activeShadowIndex >= 0 && shadowCaster
            ? `${shadowCaster.name.split(' ·')[0]} · 2048`
            : 'Tắt (0 pass)';
      techDrawer.innerHTML = `
        <div class="sio-drawer-hd">
          <span>HUD KỸ THUẬT</span>
          <button type="button" class="sio-mini-x" id="sio-close-hud" aria-label="Đóng HUD kỹ thuật">×</button>
        </div>
        <div class="sio-drawer-grid">
          <div class="sio-m"><label>FPS / Frame</label><strong>${lastStats.fps} / ${lastStats.frameMs.toFixed(1)} ms</strong></div>
          <div class="sio-m"><label>Draw Calls</label><strong>${lastStats.drawCalls}</strong></div>
          <div class="sio-m"><label>Triangles</label><strong>${lastStats.triangles.toLocaleString('en-US')}</strong></div>
          <div class="sio-m"><label>Shadow Map</label><strong>${shLabel}</strong></div>
          <div class="sio-m"><label>Đèn rọi bật</label><strong>${enabledSpots}/${lastSpots.lights.length} (tối đa ${lastSpots.maxLights})</strong></div>
          <div class="sio-m"><label>Nguồn dữ liệu</label><strong>${assetSource}</strong></div>
        </div>
      `;
      techDrawer.querySelector<HTMLButtonElement>('#sio-close-hud')?.addEventListener('click', () => {
        techHudOpen = false;
        renderHud();
      });
    }
  };

  const renderSpotInspector = () => {
    const sel = lastSpots.selectedId
      ? lastSpots.lights.find((l) => l.id === lastSpots.selectedId) ?? null
      : null;
    spotEmpty.hidden = sel !== null;
    spotEditor.hidden = sel === null;
    syncOverlaysUi();
    if (!sel) return;

    if (document.activeElement !== spName) {
      spName.value = sel.name;
    }
    spToggle.textContent = sel.enabled ? 'Đang bật' : 'Đang tắt';
    spToggle.classList.toggle('is-accent', sel.enabled);

    const isDesignated = lastSpots.shadowCasterId === sel.id;
    spShadowCard.classList.toggle('is-caster', isDesignated && sel.enabled && shadowOn);
    spShadowCard.classList.toggle('is-muted-caster', isDesignated && (!sel.enabled || !shadowOn));
    if (isDesignated) {
      if (!shadowOn) {
        spShadowRole.textContent = '★ Đèn đổ bóng đã chỉ định (lượt bóng tổng đang tắt)';
      } else if (sel.enabled) {
        spShadowRole.textContent = '★ Đang giữ vai trò Đổ bóng chính (1 đèn duy nhất)';
      } else {
        spShadowRole.textContent = '★ Đã chỉ định đổ bóng nhưng đang TẮT → bóng đã dừng (không tự chuyển)';
      }
      spShadowBtn.textContent = 'Bỏ chỉ định đổ bóng';
      spShadowBtn.classList.remove('is-accent');
    } else {
      spShadowRole.textContent = sel.enabled
        ? 'Vai trò: Góp sáng (không đổ bóng)'
        : 'Vai trò: Đang tắt (không góp sáng, không đổ bóng)';
      spShadowBtn.textContent = '★ Đặt làm đèn đổ bóng chính';
      spShadowBtn.classList.add('is-accent');
    }

    spX.value = String(sel.position[0]);
    spY.value = String(sel.position[1]);
    spZ.value = String(sel.position[2]);
    spAz.value = String(Math.round(sel.azimuthDeg));
    spEl.value = String(Math.round(sel.elevationDeg));
    spInt.value = String(sel.intensity);
    spCone.value = String(sel.coneDeg);
    spPen.value = String(sel.penumbra);
    spColor.value = sel.color;
    updatePropsCrumb();
    scrubBars.syncAll();
  };

  const outliner = createOutlinerView(outlinerPane, sceneManager, {
    onSelectAnatomyNode: (nodeKey) => {
      sceneManager.selectSioNode(nodeKey);
      if (workspace !== 'explore') void setWorkspace('explore');
      else renderOutliner();
    },
    onToggleAnatomyNode: (nodeKey) => {
      const cur = sceneManager.getSioNodes().find((x) => x.nodeKey === nodeKey);
      if (!cur) return;
      sceneManager.setSioNodeVisible(nodeKey, !cur.visible);
      renderOutliner();
    },
    onToggleVesselsGroup: (visible) => {
      sceneManager.setSioVesselsVisible(visible);
      renderOutliner();
    },
    onSelectSpot: (id) => {
      sceneManager.selectMultiSpot(id);
      if (workspace !== 'lighting') void setWorkspace('lighting');
    },
    onToggleSpot: (id) => {
      const cur = lastSpots.lights.find((x) => x.id === id);
      if (cur) sceneManager.setMultiSpotEnabled(id, !cur.enabled);
    },
    onToggleSpotShadow: (id) => {
      sceneManager.setMultiSpotShadowCaster(lastSpots.shadowCasterId === id ? null : id);
    },
    onAddSpot: () => {
      sceneManager.addMultiSpot();
      if (workspace !== 'lighting') void setWorkspace('lighting');
    },
    onApplyTwoLightPreset: () => {
      sceneManager.applyTwoLightDemoPreset();
      if (workspace !== 'lighting') void setWorkspace('lighting');
    },
    onToggleLabFloor: () => {
      sceneManager.setLabFloorVisible(!sceneManager.isLabFloorVisible());
      syncOverlaysUi();
      renderOutliner();
    },
    onFocusLabCamera: () => {
      if (workspace === 'endoscopy') {
        void setWorkspace(lastNonEndoWorkspace).then(() => sceneManager.resetHeartCamera());
      } else {
        sceneManager.resetHeartCamera();
      }
    },
    onActivateWorkspace: (ws) => {
      void setWorkspace(ws);
    },
    onToggleStencil: () => {
      stencilOn = !stencilOn;
      sceneManager.setStencilEnabled(stencilOn);
      syncOverlaysUi();
      renderOutliner();
    },
    onToggleLandmarkPin: () => {
      sceneManager.setEndoscopyLandmarkPinVisible(!(lastEndo?.landmarkPinVisible ?? true));
      syncOverlaysUi();
      renderOutliner();
    },
  });

  const renderOutliner = () => {
    if (!active) return;
    outliner.render({
      workspace,
      nodes: sceneManager.getSioNodes(),
      spots: lastSpots,
      shadowOn,
      labFloorVisible: sceneManager.isLabFloorVisible(),
      clipAxis,
      clipOffset,
      stencilOn,
      sliceMode,
      endoscopy: lastEndo,
      cardiac: lastCardiac,
    });
  };

  const renderTimeline = () => {
    if (!active) return;
    const isRef = sceneManager.getSioMeshVariant() === 'reference';
    const lockedReason =
      workspace === 'endoscopy'
        ? 'endoscopy'
        : sliceMode !== 'off'
          ? 'slice'
          : isRef
            ? 'reference'
            : 'none';
    timelineBar.render({
      cardiac: lastCardiac,
      lockedReason,
      sliceModeLabel: sliceMode !== 'off' ? sliceMode.toUpperCase() : undefined,
    });
  };

  const syncToolboxStates = () => {
    if (workspace === 'endoscopy') return;
    const setActiveTool = (name: string, on: boolean) => {
      toolbox.querySelector<HTMLButtonElement>(`[data-tool="${name}"]`)?.classList.toggle('is-active', on);
    };
    setActiveTool('spot-select', !measureActive && lastSpots.toolMode === 'select');
    setActiveTool('spot-move', !measureActive && lastSpots.toolMode === 'move');
    setActiveTool('spot-rotate', !measureActive && lastSpots.toolMode === 'rotate');
    setActiveTool('measure', measureActive);
    const clrBtn = toolbox.querySelector<HTMLButtonElement>('[data-tool="measure-clear"]');
    if (clrBtn) clrBtn.hidden = sceneManager.getMeasurementCount() === 0;
  };

  const applyClipState = (axis: 'off' | 'X' | 'Y' | 'Z', offsetVal?: number, focusCamera = false) => {
    clipAxis = axis;
    if (offsetVal !== undefined) clipOffset = offsetVal;
    clipAxisBtns.forEach((b) => b.classList.toggle('is-accent', b.dataset.clipAxis === axis));
    clipOffInput.disabled = axis === 'off';
    if (axis === 'off') {
      sceneManager.setClip('off', clipOffset);
    } else {
      clipOffInput.value = String(clipOffset);
      if (focusCamera) {
        sceneManager.viewHeartSection(axis);
      } else {
        sceneManager.setClip(axis, clipOffset);
      }
    }
    scrubBars.syncAll();
    syncToolboxStates();
    renderOutliner();
    renderHud();
  };

  const applySliceMode = async (mode: SourceSliceMode) => {
    sliceMode = mode;
    sliceModeBtns.forEach((b) => b.classList.toggle('is-accent', b.dataset.sliceMode === mode));
    if (mode !== 'off' && clipAxis === 'off') {
      applyClipState('Y', SIO_HEART_SECTIONS.Y.offset, false);
    }
    sliceNote.textContent =
      mode === 'off'
        ? 'Đã tắt lát ảnh nguồn (nắp Stencil & 3D động sẵn sàng hoạt động lại).'
        : `Đang nạp lát ${mode === 'ct' ? 'Frozen CT' : 'Cryosection RGB'} (1 mm · Unlit)...`;
    await sceneManager.setSourceSlice(mode, sliceOpacity);
    if (mode !== 'off') {
      sliceNote.textContent = `Đang hiển thị ${mode === 'ct' ? 'Frozen CT' : 'Cryosection RGB'} đồng phẳng 1:1 tại mốc tĩnh 0% (ED).`;
    }
    syncToolboxStates();
    renderOutliner();
    renderTimeline();
    renderHud();
  };

  const activateSpotTool = (mode: MultiSpotToolMode) => {
    if (workspace === 'endoscopy') return;
    measureActive = false;
    sceneManager.setMeasureMode(false);
    if (mode !== 'select') {
      sceneManager.setMultiSpotOverlaysActive(true);
    } else {
      sceneManager.setMultiSpotOverlaysActive(active && workspace === 'lighting');
    }
    sceneManager.setMultiSpotToolMode(mode);
    syncToolboxStates();
  };

  const setMeasureToolActive = (on: boolean) => {
    if (workspace === 'endoscopy') return;
    measureActive = on;
    if (on) {
      sceneManager.setMultiSpotToolMode('select');
      sceneManager.setMultiSpotOverlaysActive(false);
    }
    sceneManager.setMeasureMode(on);
    syncToolboxStates();
  };

  const bindToolbox = () => {
    toolbox.innerHTML = workspace === 'endoscopy' ? TOOLBOX_ENDO_HTML : TOOLBOX_LAB_HTML;
    syncToolboxStates();
    toolbox.querySelectorAll<HTMLButtonElement>('.sio-tool').forEach((btn) => {
      btn.addEventListener('click', () => {
        const t = btn.dataset.tool!;
        if (t === 'spot-select') activateSpotTool('select');
        else if (t === 'spot-move') activateSpotTool('move');
        else if (t === 'spot-rotate') activateSpotTool('rotate');
        else if (t === 'measure') setMeasureToolActive(!measureActive);
        else if (t === 'measure-clear') {
          sceneManager.clearMeasurements();
          syncToolboxStates();
        }
      });
    });
  };

  const toggleIsolate = () => {
    if (sceneManager.isSioIsolated()) {
      sceneManager.isolateSioNode(null);
    } else {
      const selNode = sceneManager.getSioNodes().find((n) => n.selected);
      sceneManager.isolateSioNode(selNode ? selNode.nodeKey : 'myocardium');
    }
    btnIsolate.classList.toggle('is-accent', sceneManager.isSioIsolated());
    renderOutliner();
    syncToolboxStates();
  };

  const setWorkspace = async (next: SioWorkspaceId): Promise<void> => {
    const prev = workspace;
    workspace = next;
    if (next !== 'endoscopy') lastNonEndoWorkspace = next;

    // Synchronize Stage 1 Endoscopy lifecycle cleanly (keeping Lab camera/clip/phase on exit!)
    if (next === 'endoscopy' && !sceneManager.isEndoscopyActive()) {
      await sceneManager.enterSioEndoscopy();
    } else if (next !== 'endoscopy' && sceneManager.isEndoscopyActive()) {
      sceneManager.exitSioEndoscopy();
      // Sync sliceMode back from sceneManager if restored
      sliceMode = sceneManager.getSourceSliceMode();
      sliceModeBtns.forEach((b) => b.classList.toggle('is-accent', b.dataset.sliceMode === sliceMode));
    }

    wsTabs.forEach((tab) => {
      const isAct = tab.dataset.ws === next;
      tab.classList.toggle('is-active', isAct);
      tab.setAttribute('aria-selected', String(isAct));
    });
    if (
      document.activeElement instanceof HTMLElement &&
      document.activeElement.classList.contains('sio-ws-tab') &&
      document.activeElement.dataset.ws !== next
    ) {
      document.activeElement.blur();
    }
    setPropsTab(WORKSPACE_DEFAULT_PROP_TAB[next]);

    cardHost.hidden = next === 'endoscopy';
    axisGizmo.setVisible(active && next !== 'endoscopy');
    vpModeLabel.textContent =
      next === 'explore'
        ? 'Khảo sát 3D'
        : next === 'lighting'
          ? 'Studio Đèn rọi'
          : next === 'section'
            ? 'Mặt cắt Giải phẫu'
            : 'Nội soi Nhĩ phải';
    vpShadingBtn.disabled = next === 'endoscopy';
    vpSplitBtn.disabled = next === 'endoscopy';
    if (next === 'endoscopy' && measureActive) {
      measureActive = false;
      sceneManager.setMeasureMode(false);
    }
    syncSplitCompare();
    closeViewportPopovers();
    sceneManager.setMultiSpotOverlaysActive(active && next === 'lighting');
    if (prev !== next || toolbox.childElementCount === 0) {
      bindToolbox();
    } else {
      syncToolboxStates();
    }
    syncOverlaysUi();
    renderOutliner();
    renderSpotInspector();
    renderTimeline();
    renderHud();
  };

  // Wire Top Bar events
  wsTabs.forEach((tab, idx) => {
    tab.addEventListener('click', () => void setWorkspace(tab.dataset.ws as SioWorkspaceId));
    tab.addEventListener('keydown', (ev) => {
      if (ev.key === 'ArrowRight' || ev.key === 'ArrowLeft') {
        ev.preventDefault();
        const dir = ev.key === 'ArrowRight' ? 1 : -1;
        const nextTab = wsTabs[(idx + dir + wsTabs.length) % wsTabs.length];
        nextTab.focus();
        void setWorkspace(nextTab.dataset.ws as SioWorkspaceId);
      }
    });
  });

  topVariant.addEventListener('change', async () => {
    topVariant.disabled = true;
    try {
      await sceneManager.setSioMeshVariant(topVariant.value as SioMeshVariant);
      renderOutliner();
      renderTimeline();
      renderHud();
    } finally {
      topVariant.disabled = false;
    }
  });
  techHudBtn.addEventListener('click', () => {
    techHudOpen = !techHudOpen;
    renderHud();
  });
  statusStatsBtn.addEventListener('click', () => {
    techHudOpen = !techHudOpen;
    renderHud();
  });
  dockToggle.addEventListener('click', () => {
    dockCollapsed = !dockCollapsed;
    shell.classList.toggle('is-dock-collapsed', dockCollapsed);
    dockToggle.setAttribute('aria-expanded', String(!dockCollapsed));
    dockToggle.classList.toggle('is-accent', !dockCollapsed);
  });
  const triggerPngExport = async () => {
    const blob = await sceneManager.capturePng();
    const url = URL.createObjectURL(blob);
    const a = Object.assign(document.createElement('a'), { href: url, download: `sio-heart-${workspace}-${Date.now()}.png` });
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  pngBtn.addEventListener('click', () => void triggerPngExport());

  // Wire Viewport Header events
  vpToggleT.addEventListener('click', () => {
    tPanelVisible = !tPanelVisible;
    syncTPanelVisibility();
  });
  vpOverlaysBtn.addEventListener('click', (ev) => {
    ev.stopPropagation();
    const next = !overlaysPopOpen;
    closeViewportPopovers();
    overlaysPopOpen = next;
    vpOverlaysPop.hidden = !next;
    vpOverlaysBtn.setAttribute('aria-expanded', String(next));
    syncOverlaysUi();
  });
  vpShadingBtn.addEventListener('click', (ev) => {
    ev.stopPropagation();
    if (workspace === 'endoscopy') return;
    const next = !shadingPopOpen;
    closeViewportPopovers();
    shadingPopOpen = next;
    vpShadingPop.hidden = !next;
    vpShadingBtn.setAttribute('aria-expanded', String(next));
  });
  vpShaderItems.forEach((btn) => {
    btn.addEventListener('click', () => {
      syncShader(btn.dataset.vpShader as Mode);
      closeViewportPopovers();
    });
  });
  ovCones.addEventListener('change', () => sceneManager.setMultiSpotConesVisible(ovCones.checked));
  ovFloor.addEventListener('change', () => {
    sceneManager.setLabFloorVisible(ovFloor.checked);
    renderOutliner();
  });
  ovStencil.addEventListener('change', () => {
    stencilOn = ovStencil.checked;
    sceneManager.setStencilEnabled(stencilOn);
    renderOutliner();
  });
  ovPin.addEventListener('change', () => {
    sceneManager.setEndoscopyLandmarkPinVisible(ovPin.checked);
    renderOutliner();
  });
  ovWireframe.addEventListener('change', () => {
    sceneManager.setWireframeOverlay(ovWireframe.checked);
  });

  const syncSplitCompare = () => {
    const show = splitEnabled && workspace !== 'endoscopy';
    splitCurtain.hidden = !show;
    vpSplitBtn.classList.toggle('is-active', show);
    vpSplitBtn.setAttribute('aria-pressed', String(show));
    splitCurtain.style.setProperty('--split-pct', `${(splitRatio * 100).toFixed(2)}%`);
    splitLeftLbl.textContent = currentShader;
    sceneManager.setSplitCompare(show, splitRightMode, splitRatio);
  };
  vpSplitBtn.addEventListener('click', () => {
    if (workspace === 'endoscopy') return;
    splitEnabled = !splitEnabled;
    syncSplitCompare();
  });
  splitRightSel.addEventListener('change', () => {
    splitRightMode = splitRightSel.value as Mode;
    syncSplitCompare();
  });
  splitBar.addEventListener('pointerdown', (ev) => {
    if (ev.button !== 0) return;
    ev.preventDefault();
    splitBar.setPointerCapture(ev.pointerId);
    const onMove = (me: PointerEvent) => {
      const rect = viewport.getBoundingClientRect();
      splitRatio = Math.max(0.1, Math.min(0.9, (me.clientX - rect.left) / Math.max(1, rect.width)));
      syncSplitCompare();
    };
    const onUp = (ue: PointerEvent) => {
      splitBar.releasePointerCapture(ue.pointerId);
      splitBar.removeEventListener('pointermove', onMove);
      splitBar.removeEventListener('pointerup', onUp);
      splitBar.removeEventListener('pointercancel', onUp);
    };
    splitBar.addEventListener('pointermove', onMove);
    splitBar.addEventListener('pointerup', onUp);
    splitBar.addEventListener('pointercancel', onUp);
  });
  window.addEventListener('pointerdown', (ev) => {
    if (!overlaysPopOpen && !shadingPopOpen) return;
    if (!vpHeader.contains(ev.target as Node)) closeViewportPopovers();
  });

  // Wire Explore controls
  const showAllAnatomy = () => {
    sceneManager.isolateSioNode(null);
    sceneManager.setSioPericardiumVisible(true);
    sceneManager.setSioVesselsVisible(true);
    sceneManager.getSioNodes().forEach((n) => {
      if (!n.visible) sceneManager.setSioNodeVisible(n.nodeKey, true);
    });
    btnIsolate.classList.remove('is-accent');
    renderOutliner();
  };
  btnIsolate.addEventListener('click', toggleIsolate);
  btnShowAll.addEventListener('click', showAllAnatomy);
  rightDock.querySelector<HTMLButtonElement>('#ws-cam-front')!.addEventListener('click', () => sceneManager.resetHeartCamera());
  rightDock.querySelector<HTMLButtonElement>('#ws-cam-4ch')!.addEventListener('click', () => {
    applyClipState('Y', SIO_HEART_SECTIONS.Y.offset, true);
  });

  // Wire Multi-Spotlight & Lighting controls
  litShader.addEventListener('change', () => syncShader(litShader.value as Mode));
  spName.addEventListener('change', () => {
    if (lastSpots.selectedId) sceneManager.setMultiSpotName(lastSpots.selectedId, spName.value);
  });
  spToggle.addEventListener('click', () => {
    if (!lastSpots.selectedId) return;
    const cur = lastSpots.lights.find((l) => l.id === lastSpots.selectedId);
    if (cur) sceneManager.setMultiSpotEnabled(cur.id, !cur.enabled);
  });
  spDelete.addEventListener('click', () => {
    if (lastSpots.selectedId) sceneManager.removeMultiSpot(lastSpots.selectedId);
  });
  spShadowBtn.addEventListener('click', () => {
    if (!lastSpots.selectedId) return;
    const nextId = lastSpots.shadowCasterId === lastSpots.selectedId ? null : lastSpots.selectedId;
    sceneManager.setMultiSpotShadowCaster(nextId);
  });
  const syncSpotPosFromSliders = () => {
    if (!lastSpots.selectedId) return;
    sceneManager.setMultiSpotPosition(
      lastSpots.selectedId,
      spX.valueAsNumber,
      spY.valueAsNumber,
      spZ.valueAsNumber,
      false,
    );
  };
  [spX, spY, spZ].forEach((el) => el.addEventListener('input', syncSpotPosFromSliders));
  const syncSpotAimFromSliders = () => {
    if (!lastSpots.selectedId) return;
    sceneManager.setMultiSpotAimAngles(lastSpots.selectedId, spAz.valueAsNumber, spEl.valueAsNumber);
  };
  [spAz, spEl].forEach((el) => el.addEventListener('input', syncSpotAimFromSliders));
  spInt.addEventListener('input', () => {
    if (lastSpots.selectedId) sceneManager.setMultiSpotParams(lastSpots.selectedId, { intensity: spInt.valueAsNumber });
  });
  spCone.addEventListener('input', () => {
    if (lastSpots.selectedId) sceneManager.setMultiSpotParams(lastSpots.selectedId, { coneDeg: spCone.valueAsNumber });
  });
  spPen.addEventListener('input', () => {
    if (lastSpots.selectedId) sceneManager.setMultiSpotParams(lastSpots.selectedId, { penumbra: spPen.valueAsNumber });
  });
  spColor.addEventListener('input', () => {
    if (lastSpots.selectedId) sceneManager.setMultiSpotParams(lastSpots.selectedId, { color: spColor.value });
  });
  kelvinBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const hex = btn.dataset.kelvin!;
      spColor.value = hex;
      if (lastSpots.selectedId) sceneManager.setMultiSpotParams(lastSpots.selectedId, { color: hex });
    });
  });
  again.addEventListener('input', () => {
    ambGain = again.valueAsNumber;
    sceneManager.setLightGains({ ambient: ambGain });
  });
  shadowChk.addEventListener('click', (ev) => ev.stopPropagation());
  shadowChk.addEventListener('change', () => {
    pushUndoSnapshot();
    shadowOn = shadowChk.checked;
    sceneManager.setShadowEnabled(shadowOn);
    renderOutliner();
    renderSpotInspector();
    syncToolboxStates();
    renderHud();
  });
  shResBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const size = Number(btn.dataset.shRes) as 1024 | 2048;
      shResBtns.forEach((b) => b.classList.toggle('is-accent', b === btn));
      sceneManager.setShadowParams({ mapSize: size });
    });
  });
  shBiasInput.addEventListener('input', () => sceneManager.setShadowParams({ bias: shBiasInput.valueAsNumber }));
  shNBiasInput.addEventListener('input', () => sceneManager.setShadowParams({ normalBias: shNBiasInput.valueAsNumber }));
  debugPassSel.addEventListener('change', () => {
    sceneManager.setDebugPass(Number(debugPassSel.value) as 0 | 1 | 2 | 3 | 4);
  });
  let currentTmMode: 'aces' | 'linear' = 'aces';
  tmModeBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      currentTmMode = btn.dataset.tmMode as 'aces' | 'linear';
      tmModeBtns.forEach((b) => b.classList.toggle('is-accent', b === btn));
      sceneManager.setToneMapping(currentTmMode, exposureInput.valueAsNumber);
    });
  });
  exposureInput.addEventListener('input', () => {
    sceneManager.setToneMapping(currentTmMode, exposureInput.valueAsNumber);
  });
  presetSaveBtn.addEventListener('click', () => {
    const json = JSON.stringify(sceneManager.exportScenePreset(), null, 2);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = Object.assign(document.createElement('a'), { href: url, download: `sio-heart-preset-${Date.now()}.json` });
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
  presetLoadBtn.addEventListener('click', () => presetFileInput.click());
  presetFileInput.addEventListener('change', async () => {
    const file = presetFileInput.files?.[0];
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text()) as Record<string, unknown>;
      pushUndoSnapshot();
      sceneManager.importScenePreset(parsed);
      axisGizmo.syncStates();
      renderHud();
    } catch {
      // Ignore malformed JSON gracefully
    } finally {
      presetFileInput.value = '';
    }
  });
  const syncTerms = () => {
    terms = { ambient: tAmb.checked, diffuse: tDiff.checked, specular: tSpec.checked, sss: tSss.checked };
    sceneManager.setLightingTerms(terms);
  };
  [tAmb, tDiff, tSpec, tSss].forEach((c) => c.addEventListener('change', syncTerms));

  // Wire Section controls
  clipAxisBtns.forEach((b) => {
    b.addEventListener('click', () => {
      const ax = b.dataset.clipAxis as 'off' | 'X' | 'Y' | 'Z';
      applyClipState(ax, ax === 'off' ? clipOffset : SIO_HEART_SECTIONS[ax].offset, false);
    });
  });
  clipOffInput.addEventListener('input', () => {
    clipOffset = clipOffInput.valueAsNumber;
    if (clipAxis !== 'off') sceneManager.setClip(clipAxis, clipOffset);
    renderOutliner();
    renderHud();
  });
  rightDock.querySelector<HTMLButtonElement>('#ws-qsec-y')!.addEventListener('click', () => applyClipState('Y', SIO_HEART_SECTIONS.Y.offset, true));
  rightDock.querySelector<HTMLButtonElement>('#ws-qsec-z')!.addEventListener('click', () => applyClipState('Z', SIO_HEART_SECTIONS.Z.offset, true));
  rightDock.querySelector<HTMLButtonElement>('#ws-qsec-x')!.addEventListener('click', () => applyClipState('X', SIO_HEART_SECTIONS.X.offset, true));
  sliceModeBtns.forEach((b) => {
    b.addEventListener('click', () => void applySliceMode(b.dataset.sliceMode as SourceSliceMode));
  });
  sliceOpInput.addEventListener('input', () => {
    sliceOpacity = sliceOpInput.valueAsNumber;
    if (sliceMode !== 'off') void sceneManager.setSourceSlice(sliceMode, sliceOpacity);
  });

  // Wire Endoscopy controls
  rightDock.querySelector<HTMLButtonElement>('#ws-endo-a')!.addEventListener('click', () => sceneManager.setEndoscopyPosePreset('poseA'));
  rightDock.querySelector<HTMLButtonElement>('#ws-endo-b')!.addEventListener('click', () => sceneManager.setEndoscopyPosePreset('poseB'));
  rightDock.querySelector<HTMLButtonElement>('#ws-endo-fwd')!.addEventListener('click', () => sceneManager.moveEndoscope(0.0025));
  rightDock.querySelector<HTMLButtonElement>('#ws-endo-back')!.addEventListener('click', () => sceneManager.moveEndoscope(-0.0025));
  rightDock.querySelector<HTMLButtonElement>('#ws-endo-yl')!.addEventListener('click', () => sceneManager.rotateEndoscope(6, 0));
  rightDock.querySelector<HTMLButtonElement>('#ws-endo-yr')!.addEventListener('click', () => sceneManager.rotateEndoscope(-6, 0));
  rightDock.querySelector<HTMLButtonElement>('#ws-endo-pu')!.addEventListener('click', () => sceneManager.rotateEndoscope(0, 5));
  rightDock.querySelector<HTMLButtonElement>('#ws-endo-pd')!.addEventListener('click', () => sceneManager.rotateEndoscope(0, -5));
  rightDock.querySelector<HTMLButtonElement>('#ws-endo-coax')!.addEventListener('click', () => sceneManager.applyEndoscopyTorchPreset('coaxialNarrow'));
  rightDock.querySelector<HTMLButtonElement>('#ws-endo-graze')!.addEventListener('click', () => sceneManager.applyEndoscopyTorchPreset('grazingOffset'));
  const syncEndoTorch = () => {
    sceneManager.setEndoscopyTorch({
      yawOffsetDeg: ety.valueAsNumber,
      pitchOffsetDeg: etp.valueAsNumber,
      coneDeg: etc.valueAsNumber,
      intensity: eti.valueAsNumber,
      parallaxMm: etpar.valueAsNumber,
    });
  };
  [ety, etp, etc, eti, etpar].forEach((el) => el.addEventListener('input', syncEndoTorch));

  // Unified Blender-standard keyboard shortcuts (zero ghost shortcuts, zero conflicts)
  window.addEventListener('keydown', (ev) => {
    if (!active) return;
    const tag = (ev.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
    const k = ev.key.toLowerCase();
    if (ev.key === '1') void setWorkspace('explore');
    else if (ev.key === '2') void setWorkspace('lighting');
    else if (ev.key === '3') void setWorkspace('section');
    else if (ev.key === '4') void setWorkspace('endoscopy');
    else if (ev.ctrlKey && k === 'z') {
      ev.preventDefault();
      if (ev.shiftKey) {
        const nextSnap = redoStack.pop();
        if (nextSnap) {
          undoStack.push(sceneManager.exportScenePreset());
          sceneManager.importScenePreset(nextSnap);
          axisGizmo.syncStates();
          renderHud();
        }
      } else {
        const prevSnap = undoStack.pop();
        if (prevSnap) {
          redoStack.push(sceneManager.exportScenePreset());
          sceneManager.importScenePreset(prevSnap);
          axisGizmo.syncStates();
          renderHud();
        }
      }
    } else if (ev.key === '5' && workspace !== 'endoscopy') {
      const next = sceneManager.getCameraProjection() === 'perspective' ? 'orthographic' : 'perspective';
      sceneManager.setCameraProjection(next);
      axisGizmo.syncStates();
      renderHud();
    } else if (k === 'l' && workspace !== 'endoscopy') {
      sceneManager.setCameraLocked(!sceneManager.isCameraLocked());
      axisGizmo.syncStates();
      renderHud();
    } else if (k === 'm' && workspace !== 'endoscopy') {
      setMeasureToolActive(!measureActive);
    } else if (k === 't') {
      tPanelVisible = !tPanelVisible;
      syncTPanelVisibility();
    } else if (k === 'n') {
      dockCollapsed = !dockCollapsed;
      shell.classList.toggle('is-dock-collapsed', dockCollapsed);
      dockToggle.setAttribute('aria-expanded', String(!dockCollapsed));
      dockToggle.classList.toggle('is-accent', !dockCollapsed);
    } else if ((k === 'f' || ev.key === 'Home') && workspace !== 'endoscopy') {
      ev.preventDefault();
      sceneManager.resetHeartCamera();
    } else if (k === 'h' && ev.altKey && workspace !== 'endoscopy') {
      ev.preventDefault();
      showAllAnatomy();
    } else if (k === 'h' && !ev.altKey && workspace !== 'endoscopy') {
      const selNode = sceneManager.getSioNodes().find((n) => n.selected);
      if (selNode) {
        sceneManager.setSioNodeVisible(selNode.nodeKey, false);
        renderOutliner();
      }
    } else if ((k === 'i' || ev.key === '/') && workspace !== 'endoscopy') {
      ev.preventDefault();
      toggleIsolate();
    } else if (workspace !== 'endoscopy' && k === 'q') {
      activateSpotTool('select');
    } else if (workspace !== 'endoscopy' && k === 'g') {
      activateSpotTool('move');
    } else if (workspace !== 'endoscopy' && k === 'r') {
      activateSpotTool('rotate');
    } else if (ev.key === 'Delete' && workspace === 'lighting' && lastSpots.selectedId) {
      sceneManager.removeMultiSpot(lastSpots.selectedId);
    } else if (k === 'z' && workspace !== 'endoscopy') {
      const next = !shadingPopOpen;
      closeViewportPopovers();
      shadingPopOpen = next;
      vpShadingPop.hidden = !next;
      vpShadingBtn.setAttribute('aria-expanded', String(next));
    } else if (ev.key === 'F3') {
      ev.preventDefault();
      techHudOpen = !techHudOpen;
      renderHud();
    } else if (ev.key === 'F12') {
      ev.preventDefault();
      void triggerPngExport();
    } else if (ev.key === ' ' && workspace !== 'endoscopy' && sliceMode === 'off' && sceneManager.getSioMeshVariant() === 'display') {
      ev.preventDefault();
      sceneManager.setCardiacPlaying(!lastCardiac.playing);
    } else if (ev.key === 'Escape') {
      if (overlaysPopOpen || shadingPopOpen) {
        closeViewportPopovers();
      } else if (techHudOpen) {
        techHudOpen = false;
        renderHud();
      } else if (lastSpots.toolMode !== 'select') {
        activateSpotTool('select');
      } else {
        sceneManager.clearSelection();
      }
    }
  });

  const controller: SioWorkstationController = {
    setActive(isActive) {
      active = isActive;
      shell.classList.toggle('is-sio-workstation', isActive);
      topbar.hidden = !isActive;
      syncTPanelVisibility();
      rightDock.hidden = !isActive;
      timeline.hidden = !isActive;
      hudPill.hidden = !isActive;
      axisGizmo.setVisible(isActive && workspace !== 'endoscopy');
      if (!isActive) {
        techHudOpen = false;
        techDrawer.hidden = true;
        endoPipFrame.hidden = true;
        workspace = 'explore';
        lastNonEndoWorkspace = 'explore';
        return;
      }
      topVariant.value = sceneManager.getSioMeshVariant();
      sliceMode = sceneManager.getSourceSliceMode();
      void setWorkspace('explore');
    },
    setWorkspace,
    getWorkspace: () => workspace,
    setTechHudOpen(open) {
      techHudOpen = open;
      renderHud();
    },
    updateStats(stats) {
      lastStats = stats;
      renderHud();
    },
    updateAssetSource(src) {
      assetSource = src;
      renderHud();
    },
    updateSelection(item) {
      selectedAnatomyLabel = item ? item.nameVi.split(' (')[0] : 'Cụm Tim SIO (Scene)';
      expSelected.textContent = item
        ? `${item.nameVi} (${item.nameEn}) — ${item.descriptionVi}`
        : 'Nhấp vào cơ tim/mạch trên 3D hoặc Cây cảnh để chọn.';
      updatePropsCrumb();
      renderOutliner();
    },
    updateMeasureLabels(labels) {
      if (labels.length === 0) {
        if (measureLayer.childElementCount > 0) measureLayer.innerHTML = '';
        return;
      }
      measureLayer.innerHTML = labels
        .map((l) => `<span class="bl-measure-pill" style="left:${l.x.toFixed(1)}px;top:${l.y.toFixed(1)}px">${l.text}</span>`)
        .join('');
      syncToolboxStates();
    },
    updateEndoscopyState(state) {
      const prevActive = lastEndo?.active;
      const prevPin = lastEndo?.landmarkPinVisible;
      lastEndo = state;
      endoPipFrame.hidden = !active || !state.active;
      cardHost.hidden = active && state.active;
      if (state.active) {
        const lmStatus = state.landmarkVisibleFromCamera
          ? `Lộ trực tiếp (${state.landmarkDistanceMm.toFixed(1)} mm)`
          : `Bị che ở ${state.occluderHitDistanceMm?.toFixed(1) ?? '—'} mm`;
        const guardText = state.lastMoveBlocked ? 'Đã chặn xuyên thành' : 'Trong lòng buồng';
        endoTel.textContent = `Cách thành: ${state.wallClearanceMm.toFixed(1)} mm (${guardText}) · Mốc lát 1420: ${lmStatus}`;
        endoPipBadge.textContent = state.lastMoveBlocked ? 'Chặn thành!' : `${state.wallClearanceMm.toFixed(1)} mm`;
        endoPipBadge.classList.toggle('is-warn', state.lastMoveBlocked);
        endoPipMeta.textContent = `Yaw ${state.yawDeg.toFixed(0)}° · Pitch ${state.pitchDeg.toFixed(0)}° · Mốc: ${lmStatus}`;
        ety.value = String(Math.round(state.torch.yawOffsetDeg));
        etp.value = String(Math.round(state.torch.pitchOffsetDeg));
        etc.value = String(Math.round(state.torch.coneDeg));
        eti.value = String(state.torch.intensity);
        etpar.value = String(state.torch.parallaxMm);
        scrubBars.syncAll();
        syncOverlaysUi();
        endoBtnA.classList.toggle('is-accent', !state.landmarkVisibleFromCamera);
        endoBtnB.classList.toggle('is-accent', state.landmarkVisibleFromCamera);
        const isGraze = state.torch.parallaxMm > 2.0;
        endoCoax.classList.toggle('is-accent', !isGraze);
        endoGraze.classList.toggle('is-accent', isGraze);
      }
      // Avoid thrashing full Outliner DOM on every mouse-drag rotation pixel
      if (prevActive !== state.active || prevPin !== state.landmarkPinVisible) {
        renderOutliner();
      }
      syncToolboxStates();
      renderHud();
    },
    updateCardiacState(state) {
      lastCardiac = state;
      renderTimeline();
      renderHud();
    },
    updateMultiSpotState(state) {
      lastSpots = state;
      renderOutliner();
      renderSpotInspector();
      syncToolboxStates();
      renderHud();
    },
    getUiSnapshot: () => ({
      active,
      workspace,
      activePropsTab,
      techHudOpen,
      dockCollapsed,
      clipAxis,
      clipOffset,
      sliceMode,
      stencilOn,
      shadowOn,
      currentShader,
      isolated: sceneManager.isSioIsolated(),
      cardiacPhase: lastCardiac.phase,
      cardiacPlaying: lastCardiac.playing,
      endoscopyActive: Boolean(lastEndo?.active),
      spotCount: lastSpots.lights.length,
      spotSelectedId: lastSpots.selectedId,
      spotShadowCasterId: lastSpots.shadowCasterId,
      spotActiveShadowIndex: lastSpots.activeShadowIndex,
      spotToolMode: lastSpots.toolMode,
    }),
  };

  // Attach workspace QA hooks onto window.__ANATOMY_LAB__
  const hook = (window as unknown as Record<string, Record<string, unknown>>).__ANATOMY_LAB__;
  if (hook) {
    hook.setWorkspace = (ws: SioWorkspaceId) => controller.setWorkspace(ws);
    hook.setTechHudOpen = (open: boolean) => controller.setTechHudOpen(open);
    hook.getUiSnapshot = () => controller.getUiSnapshot();
  }

  return controller;
}
