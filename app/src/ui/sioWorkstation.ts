import { LIGHTING_MODEL_REFERENCES } from '../config/lightingPresets';
import { SIO_RA_ENDOSCOPY_CONFIG } from '../config/endoscopyPresets';
import type { CardiacDynamicState } from '../scene/cardiacMotionField';
import type { EndoscopyStateSnapshot } from '../scene/endoscopyRig';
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

export type SioWorkspaceId = 'explore' | 'lighting' | 'section' | 'endoscopy';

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

const TOOLBOX_HTML: Record<SioWorkspaceId, string> = {
  explore: `
    <button type="button" class="sio-tool is-active" data-tool="pick" title="Chọn cấu trúc trong cảnh (Q)">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="m4 4 7 16 2.5-6.5L20 11 4 4Z"/></svg>
      <span>Chọn</span>
    </button>
    <button type="button" class="sio-tool" data-tool="isolate" title="Cô lập cơ quan đang chọn / Hiện đủ (I)">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><circle cx="12" cy="12" r="4"/><path d="M3 12h3m12 0h3M12 3v3m0 12v3"/></svg>
      <span>Cô lập</span>
    </button>
    <button type="button" class="sio-tool" data-tool="frame" title="Đặt lại góc nhìn tim (F)">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg>
      <span>Khung</span>
    </button>
    <div class="sio-tool-sep"></div>
    <button type="button" class="sio-tool" data-tool="peri" title="Bật/Tắt màng ngoài tim (SIO 11009)">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg>
      <span>Màng</span>
    </button>
    <button type="button" class="sio-tool is-active" data-tool="vessels" title="Bật/Tắt 8 nhóm mạch máu lớn">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="M7 20V9a5 5 0 0 1 10 0v11M7 13h10"/></svg>
      <span>Mạch</span>
    </button>
  `,
  lighting: `
    <button type="button" class="sio-tool" data-tool="spot-add" title="Thêm đèn rọi mới (tối đa 4 đèn)">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="M12 5v14M5 12h14"/></svg>
      <span>+ Đèn</span>
    </button>
    <div class="sio-tool-sep"></div>
    <button type="button" class="sio-tool is-active" data-tool="spot-select" title="Chọn đèn trực tiếp trong Viewport (Q)">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="m4 4 7 16 2.5-6.5L20 11 4 4Z"/></svg>
      <span>Chọn</span>
    </button>
    <button type="button" class="sio-tool" data-tool="spot-move" title="Đặt vị trí đèn bằng Gizmo 3 trục (G)">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="M12 2v20M2 12h20m-10-10-3 3m3-3 3 3m-3 17-3-3m3 3 3-3M2 12l3-3m-3 3 3 3m17-3-3-3m3 3-3 3"/></svg>
      <span>Đặt (G)</span>
    </button>
    <button type="button" class="sio-tool" data-tool="spot-rotate" title="Xoay hướng chiếu đèn rọi trực tiếp (R)">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="M21 12a9 9 0 1 1-2.64-6.36"/><path d="M21 3v6h-6"/></svg>
      <span>Xoay (R)</span>
    </button>
    <div class="sio-tool-sep"></div>
    <button type="button" class="sio-tool is-active" data-tool="spot-cones" title="Hiện/Ẩn nón đèn rọi và gizmo trên Viewport">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="M12 3 4 19h16L12 3Z"/></svg>
      <span>Nón đèn</span>
    </button>
    <button type="button" class="sio-tool is-active" data-tool="shadow" title="Bật/Tắt lượt bóng đổ (chỉ 1 đèn rọi đã chỉ định)">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><polygon points="12 2 15 9 22 9 16.5 13.5 18.5 21 12 16.8 5.5 21 7.5 13.5 2 9 9 9"/></svg>
      <span>Bóng</span>
    </button>
  `,
  section: `
    <button type="button" class="sio-tool" data-tool="clip-off" title="Tắt mặt cắt">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><line x1="4" y1="20" x2="20" y2="4"/><circle cx="12" cy="12" r="7"/></svg>
      <span>Tắt cắt</span>
    </button>
    <button type="button" class="sio-tool" data-tool="clip-X" title="Cắt đứng dọc (Trục X)">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><line x1="12" y1="3" x2="12" y2="21"/><rect x="4" y="6" width="16" height="12" opacity="0.45"/></svg>
      <span>Trục X</span>
    </button>
    <button type="button" class="sio-tool" data-tool="clip-Y" title="Cắt ngang 4 buồng (Trục Y)">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><line x1="3" y1="12" x2="21" y2="12"/><rect x="6" y="4" width="12" height="16" opacity="0.45"/></svg>
      <span>Trục Y</span>
    </button>
    <button type="button" class="sio-tool" data-tool="clip-Z" title="Cắt đứng ngang (Trục Z)">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><rect x="4" y="4" width="16" height="16"/><line x1="4" y1="12" x2="20" y2="12" stroke-dasharray="3 2"/></svg>
      <span>Trục Z</span>
    </button>
    <div class="sio-tool-sep"></div>
    <button type="button" class="sio-tool is-active" data-tool="stencil" title="Bật/Tắt nắp tiết diện Stencil giữ rỗng 4 buồng">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><rect x="4" y="4" width="16" height="16"/><rect x="8" y="8" width="8" height="8"/></svg>
      <span>Stencil</span>
    </button>
    <button type="button" class="sio-tool" data-tool="slice-ct" title="Bật/Tắt lát Frozen CT 1 mm (Mốc tĩnh 0%)">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="12" cy="12" r="3"/></svg>
      <span>Lát CT</span>
    </button>
    <button type="button" class="sio-tool" data-tool="slice-rgb" title="Bật/Tắt lát Cryosection RGB 1 mm (Mốc tĩnh 0%)">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 14l5-4 4 4 3-2 6 4"/></svg>
      <span>Lát RGB</span>
    </button>
  `,
  endoscopy: `
    <button type="button" class="sio-tool is-active" data-tool="endo-a" title="Góc A · Mốc bị gờ cơ che">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><circle cx="12" cy="12" r="8"/><text x="9" y="16" font-size="10" fill="currentColor" stroke="none">A</text></svg>
      <span>Góc A</span>
    </button>
    <button type="button" class="sio-tool" data-tool="endo-b" title="Góc B · Lộ mốc trực tiếp">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><circle cx="12" cy="12" r="8"/><text x="9" y="16" font-size="10" fill="currentColor" stroke="none">B</text></svg>
      <span>Góc B</span>
    </button>
    <div class="sio-tool-sep"></div>
    <button type="button" class="sio-tool" data-tool="endo-fwd" title="Tiến an toàn trong lòng Nhĩ phải (W)">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="M12 19V5m0 0-5 5m5-5 5 5"/></svg>
      <span>Tiến</span>
    </button>
    <button type="button" class="sio-tool" data-tool="endo-back" title="Lùi trong lòng Nhĩ phải (S)">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="M12 5v14m0 0-5-5m5 5 5-5"/></svg>
      <span>Lùi</span>
    </button>
    <div class="sio-tool-sep"></div>
    <button type="button" class="sio-tool" data-tool="endo-graze" title="Chuyển đèn chiếu lướt (52° · Parallax 5.5mm)">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="M12 3 5 19h14L12 3Z"/></svg>
      <span>Chiếu lướt</span>
    </button>
    <button type="button" class="sio-tool is-active" data-tool="endo-pin" title="Bật/Tắt vi-ghim mốc lát 1420">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><circle cx="12" cy="10" r="3"/><path d="M12 2a8 8 0 0 0-8 8c0 5.5 8 12 8 12s8-6.5 8-12a8 8 0 0 0-8-8Z"/></svg>
      <span>Mốc</span>
    </button>
  `,
};

export function mountSioWorkstation(
  shell: HTMLElement,
  viewport: HTMLElement,
  sceneManager: SceneManager,
): SioWorkstationController {
  const topbar = shell.querySelector<HTMLElement>('#sio-topbar')!;
  const toolbox = shell.querySelector<HTMLElement>('#sio-toolbox')!;
  const rightDock = shell.querySelector<HTMLElement>('#sio-right-dock')!;
  const timeline = shell.querySelector<HTMLElement>('#sio-timeline')!;

  // Viewport Flat HUD overlays (only shown when SIO Workstation is active)
  const hudPill = viewport.querySelector<HTMLElement>('#sio-hud-pill')!;
  const techDrawer = viewport.querySelector<HTMLElement>('#sio-tech-drawer')!;
  const axisTriad = viewport.querySelector<HTMLElement>('#sio-axis-triad')!;
  const endoPipFrame = viewport.querySelector<HTMLElement>('#endo-pip-frame')!;
  const endoPipBadge = viewport.querySelector<HTMLElement>('#endo-pip-badge')!;
  const endoPipMeta = viewport.querySelector<HTMLElement>('#endo-pip-meta')!;
  const cardHost = viewport.querySelector<HTMLElement>('.fma-card')!;

  let active = false;
  let workspace: SioWorkspaceId = 'explore';
  let lastNonEndoWorkspace: SioWorkspaceId = 'explore';
  let techHudOpen = false;
  let dockCollapsed = false;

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
  let periVisible = true;
  let vesselsVisible = true;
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
      <button type="button" class="sio-btn" id="sio-tech-hud-btn" aria-expanded="false" aria-controls="sio-tech-drawer">
        <span id="sio-fps-pill">HUD Kỹ thuật ▾</span>
      </button>
      <button type="button" class="sio-btn" id="sio-png-btn" title="Xuất ảnh chụp khung nhìn hiện tại (PNG)">PNG</button>
      <button type="button" class="sio-btn" id="sio-dock-toggle" aria-expanded="true" aria-controls="sio-right-dock" title="Thu gọn/Mở rộng bảng Cây cảnh & Thuộc tính">Dock</button>
    </div>
  `;

  rightDock.innerHTML = `
    <section class="sio-pane sio-outliner-pane" aria-label="Cây cảnh">
      <header class="sio-pane-hd">
        <span id="sio-outliner-title">Cây cảnh (Outliner)</span>
        <span id="sio-outliner-badge" class="sio-hd-meta">10 nút</span>
      </header>
      <div class="sio-pane-body" id="sio-outliner-body"></div>
    </section>
    <section class="sio-pane sio-props-pane" aria-label="Thuộc tính theo ngữ cảnh">
      <header class="sio-pane-hd">
        <span id="sio-props-title">Thuộc tính</span>
        <span id="sio-props-badge" class="sio-hd-meta">Khảo sát</span>
      </header>
      <div class="sio-pane-body">
        <!-- PROPS 1: EXPLORE -->
        <div class="sio-prop-view" data-prop-ws="explore">
          <div class="sio-prop-sec">Cấu trúc đang chọn &amp; Cô lập</div>
          <p class="sio-note" id="sio-exp-selected">Nhấp vào cơ tim/mạch trên 3D hoặc Cây cảnh để chọn.</p>
          <div class="sio-grid-2">
            <button type="button" class="sio-btn" id="sio-btn-isolate">Cô lập (I)</button>
            <button type="button" class="sio-btn" id="sio-btn-showall">Hiện đủ ngữ cảnh</button>
          </div>
          <div class="sio-prop-sec">Nhóm cấu trúc nhanh</div>
          <label class="sio-check"><input type="checkbox" id="ws-peri-chk" checked><span>Màng ngoài tim (SIO 11009)</span></label>
          <label class="sio-check"><input type="checkbox" id="ws-vessels-chk" checked><span>8 nhóm mạch máu lớn</span></label>
          <div class="sio-prop-sec">Góc nhìn nhanh &amp; Tô bóng</div>
          <div class="sio-grid-2">
            <button type="button" class="sio-btn" id="ws-cam-front">Mặt trước Tim</button>
            <button type="button" class="sio-btn" id="ws-cam-4ch">Cắt 4 buồng (Y)</button>
          </div>
          <label class="sio-field">
            <span>Mô hình tô bóng GLSL</span>
            <select id="ws-exp-shader">${modes.map((m) => `<option value="${m}" ${m === currentShader ? 'selected' : ''}>${m}</option>`).join('')}</select>
          </label>
          <div class="sio-prop-sec">Nguồn dữ liệu giải phẫu</div>
          <div class="sio-kv-row"><span>Bộ dữ liệu</span><strong>SIO VHM (Zenodo 15882019)</strong></div>
          <div class="sio-kv-row"><span>Hệ tọa độ</span><strong>SIO-VHM-YUP-METRIC-V1</strong></div>
          <div class="sio-kv-row"><span>Mã FMA</span><strong>Giữ nguyên nhãn SIO gốc</strong></div>
        </div>

        <!-- PROPS 2: MULTI-SPOTLIGHT LIGHTING STUDIO (max 4 spotlights, manual single shadow caster) -->
        <div class="sio-prop-view" data-prop-ws="lighting" hidden>
          <div class="sio-prop-sec">Đèn rọi đang chọn</div>
          <div id="ws-spot-empty" class="sio-note" hidden>Chưa có đèn rọi nào được chọn. Bấm <strong>+ Thêm</strong> ở Cây cảnh hoặc chọn đèn trên Viewport.</div>
          <div id="ws-spot-editor">
            <div class="sio-spot-head-row">
              <input type="text" id="ws-sp-name" class="sio-text-input" maxlength="36" aria-label="Tên đèn rọi đang chọn" placeholder="Tên đèn rọi">
              <button type="button" class="sio-btn" id="ws-sp-toggle" title="Bật hoặc tắt đèn rọi này">Bật</button>
              <button type="button" class="sio-btn is-danger" id="ws-sp-delete" title="Xóa đèn rọi đang chọn">Xóa</button>
            </div>
            <div class="sio-shadow-card" id="ws-sp-shadow-card">
              <div class="sio-shadow-role" id="ws-sp-shadow-role">Vai trò: Góp sáng</div>
              <button type="button" class="sio-btn" id="ws-sp-shadow-btn">★ Đặt làm đèn đổ bóng chính</button>
            </div>
            <div class="sio-grid-3">
              <button type="button" class="sio-btn is-accent" data-sp-tool="select">Chọn (Q)</button>
              <button type="button" class="sio-btn" data-sp-tool="move">Đặt (G)</button>
              <button type="button" class="sio-btn" data-sp-tool="rotate">Xoay (R)</button>
            </div>
            <label class="sio-slider">
              <span class="sio-slider-top"><span>Vị trí X (Trái/Phải)</span><output id="ws-sp-x-val">+0.000 m</output></span>
              <input type="range" id="ws-sp-x" min="-0.45" max="0.50" step="0.005" value="0.21">
            </label>
            <label class="sio-slider">
              <span class="sio-slider-top"><span>Vị trí Y (Cao độ)</span><output id="ws-sp-y-val">+0.000 m</output></span>
              <input type="range" id="ws-sp-y" min="0.12" max="0.68" step="0.005" value="0.41">
            </label>
            <label class="sio-slider">
              <span class="sio-slider-top"><span>Vị trí Z (Trước/Sau)</span><output id="ws-sp-z-val">+0.000 m</output></span>
              <input type="range" id="ws-sp-z" min="-0.45" max="0.48" step="0.005" value="0.22">
            </label>
            <label class="sio-slider">
              <span class="sio-slider-top"><span>Hướng chiếu ngang (Azimuth)</span><output id="ws-sp-az-val">0°</output></span>
              <input type="range" id="ws-sp-az" min="0" max="360" step="1" value="220">
            </label>
            <label class="sio-slider">
              <span class="sio-slider-top"><span>Góc chúi / ngẩng (Elevation)</span><output id="ws-sp-el-val">-35°</output></span>
              <input type="range" id="ws-sp-el" min="-85" max="85" step="1" value="-35">
            </label>
            <label class="sio-slider">
              <span class="sio-slider-top"><span>Cường độ đèn rọi</span><output id="ws-sp-int-val">135%</output></span>
              <input type="range" id="ws-sp-int" min="0" max="2.2" step="0.05" value="1.35">
            </label>
            <label class="sio-slider">
              <span class="sio-slider-top"><span>Góc mở chùm sáng (Cone)</span><output id="ws-sp-cone-val">48°</output></span>
              <input type="range" id="ws-sp-cone" min="15" max="80" step="1" value="48">
            </label>
            <label class="sio-slider">
              <span class="sio-slider-top"><span>Độ mềm viền (Penumbra)</span><output id="ws-sp-pen-val">35%</output></span>
              <input type="range" id="ws-sp-pen" min="0" max="0.8" step="0.02" value="0.35">
            </label>
          </div>
          <div class="sio-prop-sec">Tô bóng GLSL &amp; Bóng toàn cục</div>
          <label class="sio-field">
            <span>Shader tô bóng</span>
            <select id="ws-lit-shader">${modes.map((m) => `<option value="${m}" ${m === currentShader ? 'selected' : ''}>${m}</option>`).join('')}</select>
          </label>
          <p class="sio-note" id="ws-lit-cite">${SHADER_CITES[currentShader]}</p>
          <label class="sio-slider">
            <span class="sio-slider-top"><span>Ánh sáng môi trường (Ambient)</span><output id="ws-again-val">100%</output></span>
            <input type="range" id="ws-again" min="0" max="1.5" step="0.05" value="1">
          </label>
          <label class="sio-check"><input type="checkbox" id="ws-shadow-chk" checked><span>Bật lượt bóng đổ (Shadow Map 2048 · 1 đèn)</span></label>
          <label class="sio-check"><input type="checkbox" id="ws-cones-chk" checked><span>Hiển thị nón đèn &amp; gizmo trên Viewport</span></label>
          <div class="sio-prop-sec">Tách thành phần phản xạ (Ablation)</div>
          <div class="sio-grid-2">
            <label class="sio-check"><input type="checkbox" id="ws-t-amb" checked><span>Ambient</span></label>
            <label class="sio-check"><input type="checkbox" id="ws-t-diff" checked><span>Diffuse</span></label>
            <label class="sio-check"><input type="checkbox" id="ws-t-spec" checked><span>Specular</span></label>
            <label class="sio-check"><input type="checkbox" id="ws-t-sss" checked><span>SSS</span></label>
          </div>
        </div>

        <!-- PROPS 3: SECTION & SOURCE SLICES -->
        <div class="sio-prop-view" data-prop-ws="section" hidden>
          <div class="sio-prop-sec">Mặt cắt giải phẫu [VIO04]</div>
          <div class="sio-grid-4">
            <button type="button" class="sio-btn is-accent" data-clip-axis="off">Tắt</button>
            <button type="button" class="sio-btn" data-clip-axis="X">Trục X</button>
            <button type="button" class="sio-btn" data-clip-axis="Y">Trục Y</button>
            <button type="button" class="sio-btn" data-clip-axis="Z">Trục Z</button>
          </div>
          <label class="sio-slider">
            <span class="sio-slider-top"><span>Vị trí mặt cắt (Offset)</span><output id="ws-clip-val">Tắt</output></span>
            <input type="range" id="ws-clip-off" min="-0.085" max="0.330" step="0.001" value="0.1965" disabled>
          </label>
          <div class="sio-prop-sec">Lát cắt nhanh qua 4 buồng tim</div>
          <div class="sio-grid-2">
            <button type="button" class="sio-btn" id="ws-qsec-y">Cắt ngang (Y)</button>
            <button type="button" class="sio-btn" id="ws-qsec-z">Đứng ngang (Z)</button>
            <button type="button" class="sio-btn" id="ws-qsec-x">Đứng dọc (X)</button>
            <button type="button" class="sio-btn" id="ws-qsec-cam">Góc nhìn Tim</button>
          </div>
          <label class="sio-check"><input type="checkbox" id="ws-stencil-chk" checked><span>Nắp tiết diện Stencil (giữ rỗng 4 buồng)</span></label>
          <div class="sio-prop-sec">Lát ảnh nguồn SIO (1 mm · Unlit)</div>
          <div class="sio-grid-3">
            <button type="button" class="sio-btn is-accent" data-slice-mode="off">Tắt</button>
            <button type="button" class="sio-btn" data-slice-mode="ct">Frozen CT</button>
            <button type="button" class="sio-btn" data-slice-mode="rgb">Cryo RGB</button>
          </div>
          <label class="sio-slider">
            <span class="sio-slider-top"><span>Độ mờ đục lát ảnh nguồn</span><output id="ws-slice-op-val">92%</output></span>
            <input type="range" id="ws-slice-op" min="0.1" max="1" step="0.02" value="0.92">
          </label>
          <p class="sio-note" id="ws-slice-note">${sliceStatus}</p>
        </div>

        <!-- PROPS 4: ENDOSCOPY STAGE 1 -->
        <div class="sio-prop-view" data-prop-ws="endoscopy" hidden>
          <div class="sio-prop-sec">Nội soi Nhĩ phải · SIO 11012 (GĐ 1 Tĩnh)</div>
          <p class="sio-note" id="ws-endo-tel">FOV ${SIO_RA_ENDOSCOPY_CONFIG.fovDeg}° · Near 1.2 mm · Kéo chuột hoặc phím W/S/A/D/Q/E.</p>
          <div class="sio-prop-sec">Ca đối chiếu che khuất &amp; lộ mốc (Lát 1420)</div>
          <div class="sio-grid-2">
            <button type="button" class="sio-btn" id="ws-endo-a">Góc A · Bị che</button>
            <button type="button" class="sio-btn" id="ws-endo-b">Góc B · Lộ mốc</button>
          </div>
          <div class="sio-prop-sec">Di chuyển an toàn (chống xuyên thành)</div>
          <div class="sio-grid-3">
            <button type="button" class="sio-btn" id="ws-endo-fwd">↑ Tiến</button>
            <button type="button" class="sio-btn" id="ws-endo-back">↓ Lùi</button>
            <button type="button" class="sio-btn" id="ws-endo-yl">↺ Trái</button>
            <button type="button" class="sio-btn" id="ws-endo-yr">↻ Phải</button>
            <button type="button" class="sio-btn" id="ws-endo-pu">⤴ Ngẩng</button>
            <button type="button" class="sio-btn" id="ws-endo-pd">⤵ Cúi</button>
          </div>
          <div class="sio-prop-sec">Đèn rọi nội soi (giữ camera cố định)</div>
          <div class="sio-grid-2">
            <button type="button" class="sio-btn" id="ws-endo-coax">Đồng trục (44°)</button>
            <button type="button" class="sio-btn" id="ws-endo-graze">Chiếu lướt (52°)</button>
          </div>
          <label class="sio-slider">
            <span class="sio-slider-top"><span>Lệch ngang tia đèn (Yaw)</span><output id="ws-ety-val">0°</output></span>
            <input type="range" id="ws-ety" min="-28" max="28" step="1" value="0">
          </label>
          <label class="sio-slider">
            <span class="sio-slider-top"><span>Lệch dọc tia đèn (Pitch)</span><output id="ws-etp-val">0°</output></span>
            <input type="range" id="ws-etp" min="-24" max="24" step="1" value="0">
          </label>
          <label class="sio-slider">
            <span class="sio-slider-top"><span>Góc mở chùm sáng (Cone)</span><output id="ws-etc-val">44°</output></span>
            <input type="range" id="ws-etc" min="18" max="64" step="1" value="44">
          </label>
          <label class="sio-slider">
            <span class="sio-slider-top"><span>Cường độ đèn soi</span><output id="ws-eti-val">125%</output></span>
            <input type="range" id="ws-eti" min="0.4" max="2.4" step="0.05" value="1.25">
          </label>
          <label class="sio-slider">
            <span class="sio-slider-top"><span>Kênh quang (Parallax · Tạo bóng)</span><output id="ws-etpar-val">0.4 mm</output></span>
            <input type="range" id="ws-etpar" min="0" max="6.0" step="0.1" value="0.4">
          </label>
          <label class="sio-check"><input type="checkbox" id="ws-endo-pin" checked><span>Đánh dấu mốc lát 1420 trong buồng</span></label>
        </div>
      </div>
    </section>
  `;

  timeline.innerHTML = `
    <div class="sio-tl-active" id="sio-tl-active">
      <div class="sio-tl-controls">
        <button type="button" class="sio-btn is-accent" id="tl-play" aria-pressed="false">▶ Phát</button>
        <button type="button" class="sio-btn" id="tl-static">↺ Tĩnh 0%</button>
        <button type="button" class="sio-btn" id="tl-ed">ED 0%</button>
        <button type="button" class="sio-btn" id="tl-es">ES 40%</button>
        <select id="tl-bpm" class="sio-select-compact" aria-label="Tốc độ nhịp tim minh họa">
          <option value="36">36 bpm</option>
          <option value="60" selected>60 bpm</option>
          <option value="90">90 bpm</option>
        </select>
      </div>
      <div class="sio-tl-scrubber">
        <div class="sio-tl-ticks" aria-hidden="true">
          <span class="is-key">0% ED</span><span>20%</span><span class="is-key">40% ES</span><span>60%</span><span>80%</span><span>100%</span>
        </div>
        <input type="range" id="tl-phase" aria-label="Tua pha chu kỳ tim CONRAD 10 pha" min="0" max="0.99" step="0.01" value="0">
      </div>
      <div class="sio-tl-readout" id="tl-readout"><strong>0% ED</strong> · Tĩnh tham chiếu (CONRAD 0.0/10)</div>
    </div>
    <div class="sio-tl-locked" id="sio-tl-locked" hidden>
      <span class="sio-tl-lock-badge" id="sio-tl-lock-text">🔒 Đang giữ mốc tĩnh tham chiếu (0% · ED)</span>
      <button type="button" class="sio-btn is-accent" id="sio-tl-unlock">Quay về chế độ động</button>
    </div>
  `;

  // Query wired elements
  const wsTabs = Array.from(topbar.querySelectorAll<HTMLButtonElement>('.sio-ws-tab'));
  const topVariant = topbar.querySelector<HTMLSelectElement>('#sio-top-variant')!;
  const techHudBtn = topbar.querySelector<HTMLButtonElement>('#sio-tech-hud-btn')!;
  const fpsPill = topbar.querySelector<HTMLElement>('#sio-fps-pill')!;
  const pngBtn = topbar.querySelector<HTMLButtonElement>('#sio-png-btn')!;
  const dockToggle = topbar.querySelector<HTMLButtonElement>('#sio-dock-toggle')!;

  const outlinerTitle = rightDock.querySelector<HTMLElement>('#sio-outliner-title')!;
  const outlinerBadge = rightDock.querySelector<HTMLElement>('#sio-outliner-badge')!;
  const outlinerBody = rightDock.querySelector<HTMLElement>('#sio-outliner-body')!;
  const propsTitle = rightDock.querySelector<HTMLElement>('#sio-props-title')!;
  const propsBadge = rightDock.querySelector<HTMLElement>('#sio-props-badge')!;
  const propViews = Array.from(rightDock.querySelectorAll<HTMLElement>('.sio-prop-view'));

  // Explore controls
  const expSelected = rightDock.querySelector<HTMLElement>('#sio-exp-selected')!;
  const btnIsolate = rightDock.querySelector<HTMLButtonElement>('#sio-btn-isolate')!;
  const btnShowAll = rightDock.querySelector<HTMLButtonElement>('#sio-btn-showall')!;
  const periChk = rightDock.querySelector<HTMLInputElement>('#ws-peri-chk')!;
  const vesselsChk = rightDock.querySelector<HTMLInputElement>('#ws-vessels-chk')!;
  const expShader = rightDock.querySelector<HTMLSelectElement>('#ws-exp-shader')!;

  // Lighting / Multi-Spotlight controls
  const spotEmpty = rightDock.querySelector<HTMLElement>('#ws-spot-empty')!;
  const spotEditor = rightDock.querySelector<HTMLElement>('#ws-spot-editor')!;
  const spName = rightDock.querySelector<HTMLInputElement>('#ws-sp-name')!;
  const spToggle = rightDock.querySelector<HTMLButtonElement>('#ws-sp-toggle')!;
  const spDelete = rightDock.querySelector<HTMLButtonElement>('#ws-sp-delete')!;
  const spShadowCard = rightDock.querySelector<HTMLElement>('#ws-sp-shadow-card')!;
  const spShadowRole = rightDock.querySelector<HTMLElement>('#ws-sp-shadow-role')!;
  const spShadowBtn = rightDock.querySelector<HTMLButtonElement>('#ws-sp-shadow-btn')!;
  const spToolBtns = Array.from(rightDock.querySelectorAll<HTMLButtonElement>('[data-sp-tool]'));
  const spX = rightDock.querySelector<HTMLInputElement>('#ws-sp-x')!;
  const spXVal = rightDock.querySelector<HTMLOutputElement>('#ws-sp-x-val')!;
  const spY = rightDock.querySelector<HTMLInputElement>('#ws-sp-y')!;
  const spYVal = rightDock.querySelector<HTMLOutputElement>('#ws-sp-y-val')!;
  const spZ = rightDock.querySelector<HTMLInputElement>('#ws-sp-z')!;
  const spZVal = rightDock.querySelector<HTMLOutputElement>('#ws-sp-z-val')!;
  const spAz = rightDock.querySelector<HTMLInputElement>('#ws-sp-az')!;
  const spAzVal = rightDock.querySelector<HTMLOutputElement>('#ws-sp-az-val')!;
  const spEl = rightDock.querySelector<HTMLInputElement>('#ws-sp-el')!;
  const spElVal = rightDock.querySelector<HTMLOutputElement>('#ws-sp-el-val')!;
  const spInt = rightDock.querySelector<HTMLInputElement>('#ws-sp-int')!;
  const spIntVal = rightDock.querySelector<HTMLOutputElement>('#ws-sp-int-val')!;
  const spCone = rightDock.querySelector<HTMLInputElement>('#ws-sp-cone')!;
  const spConeVal = rightDock.querySelector<HTMLOutputElement>('#ws-sp-cone-val')!;
  const spPen = rightDock.querySelector<HTMLInputElement>('#ws-sp-pen')!;
  const spPenVal = rightDock.querySelector<HTMLOutputElement>('#ws-sp-pen-val')!;

  const litShader = rightDock.querySelector<HTMLSelectElement>('#ws-lit-shader')!;
  const litCite = rightDock.querySelector<HTMLElement>('#ws-lit-cite')!;
  const again = rightDock.querySelector<HTMLInputElement>('#ws-again')!;
  const againVal = rightDock.querySelector<HTMLOutputElement>('#ws-again-val')!;
  const shadowChk = rightDock.querySelector<HTMLInputElement>('#ws-shadow-chk')!;
  const conesChk = rightDock.querySelector<HTMLInputElement>('#ws-cones-chk')!;
  const tAmb = rightDock.querySelector<HTMLInputElement>('#ws-t-amb')!;
  const tDiff = rightDock.querySelector<HTMLInputElement>('#ws-t-diff')!;
  const tSpec = rightDock.querySelector<HTMLInputElement>('#ws-t-spec')!;
  const tSss = rightDock.querySelector<HTMLInputElement>('#ws-t-sss')!;

  // Section controls
  const clipAxisBtns = Array.from(rightDock.querySelectorAll<HTMLButtonElement>('[data-clip-axis]'));
  const clipOffInput = rightDock.querySelector<HTMLInputElement>('#ws-clip-off')!;
  const clipOffVal = rightDock.querySelector<HTMLOutputElement>('#ws-clip-val')!;
  const stencilChk = rightDock.querySelector<HTMLInputElement>('#ws-stencil-chk')!;
  const sliceModeBtns = Array.from(rightDock.querySelectorAll<HTMLButtonElement>('[data-slice-mode]'));
  const sliceOpInput = rightDock.querySelector<HTMLInputElement>('#ws-slice-op')!;
  const sliceOpVal = rightDock.querySelector<HTMLOutputElement>('#ws-slice-op-val')!;
  const sliceNote = rightDock.querySelector<HTMLElement>('#ws-slice-note')!;

  // Endoscopy controls
  const endoTel = rightDock.querySelector<HTMLElement>('#ws-endo-tel')!;
  const endoBtnA = rightDock.querySelector<HTMLButtonElement>('#ws-endo-a')!;
  const endoBtnB = rightDock.querySelector<HTMLButtonElement>('#ws-endo-b')!;
  const endoCoax = rightDock.querySelector<HTMLButtonElement>('#ws-endo-coax')!;
  const endoGraze = rightDock.querySelector<HTMLButtonElement>('#ws-endo-graze')!;
  const ety = rightDock.querySelector<HTMLInputElement>('#ws-ety')!;
  const etyVal = rightDock.querySelector<HTMLOutputElement>('#ws-ety-val')!;
  const etp = rightDock.querySelector<HTMLInputElement>('#ws-etp')!;
  const etpVal = rightDock.querySelector<HTMLOutputElement>('#ws-etp-val')!;
  const etc = rightDock.querySelector<HTMLInputElement>('#ws-etc')!;
  const etcVal = rightDock.querySelector<HTMLOutputElement>('#ws-etc-val')!;
  const eti = rightDock.querySelector<HTMLInputElement>('#ws-eti')!;
  const etiVal = rightDock.querySelector<HTMLOutputElement>('#ws-eti-val')!;
  const etpar = rightDock.querySelector<HTMLInputElement>('#ws-etpar')!;
  const etparVal = rightDock.querySelector<HTMLOutputElement>('#ws-etpar-val')!;
  const endoPin = rightDock.querySelector<HTMLInputElement>('#ws-endo-pin')!;

  // Timeline controls
  const tlActive = timeline.querySelector<HTMLElement>('#sio-tl-active')!;
  const tlLocked = timeline.querySelector<HTMLElement>('#sio-tl-locked')!;
  const tlLockText = timeline.querySelector<HTMLElement>('#sio-tl-lock-text')!;
  const tlUnlockBtn = timeline.querySelector<HTMLButtonElement>('#sio-tl-unlock')!;
  const tlPlay = timeline.querySelector<HTMLButtonElement>('#tl-play')!;
  const tlStatic = timeline.querySelector<HTMLButtonElement>('#tl-static')!;
  const tlEd = timeline.querySelector<HTMLButtonElement>('#tl-ed')!;
  const tlEs = timeline.querySelector<HTMLButtonElement>('#tl-es')!;
  const tlBpm = timeline.querySelector<HTMLSelectElement>('#tl-bpm')!;
  const tlPhase = timeline.querySelector<HTMLInputElement>('#tl-phase')!;
  const tlReadout = timeline.querySelector<HTMLElement>('#tl-readout')!;

  const syncShader = (mode: Mode) => {
    currentShader = mode;
    expShader.value = mode;
    litShader.value = mode;
    litCite.textContent = SHADER_CITES[mode];
    sceneManager.setMode(mode);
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

    hudPill.innerHTML = `
      <span class="sio-hud-dot"></span>
      <span>Workspace: <strong>${WORKSPACE_LABELS[workspace]}</strong></span>
      <span class="sio-hud-sep">|</span>
      <span>Shader: <strong>${shaderName}</strong></span>
      ${
        workspace === 'endoscopy'
          ? ''
          : `<span class="sio-hud-sep">|</span><span>Đèn: <strong>${enabledSpots}/${lastSpots.lights.length}</strong> · ${shadowHudText}</span>`
      }
      <span class="sio-hud-sep">|</span>
      <span>${clipText}</span>
      <span class="sio-hud-sep">|</span>
      <span class="sio-hud-acc">${phaseText}</span>
    `;

    fpsPill.textContent = `${lastStats.fps || '—'} FPS · ${lastStats.frameMs.toFixed(1)} ms ${techHudOpen ? '▴' : '▾'}`;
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
    conesChk.checked = lastSpots.conesVisible;
    spToolBtns.forEach((b) => b.classList.toggle('is-accent', b.dataset.spTool === lastSpots.toolMode));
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
    spXVal.textContent = `${sel.position[0] >= 0 ? '+' : ''}${sel.position[0].toFixed(3)} m`;
    spY.value = String(sel.position[1]);
    spYVal.textContent = `${sel.position[1] >= 0 ? '+' : ''}${sel.position[1].toFixed(3)} m`;
    spZ.value = String(sel.position[2]);
    spZVal.textContent = `${sel.position[2] >= 0 ? '+' : ''}${sel.position[2].toFixed(3)} m`;
    spAz.value = String(Math.round(sel.azimuthDeg));
    spAzVal.textContent = `${Math.round(sel.azimuthDeg)}°`;
    spEl.value = String(Math.round(sel.elevationDeg));
    spElVal.textContent = `${Math.round(sel.elevationDeg)}°`;
    spInt.value = String(sel.intensity);
    spIntVal.textContent = `${Math.round(sel.intensity * 100)}%`;
    spCone.value = String(sel.coneDeg);
    spConeVal.textContent = `${sel.coneDeg}°`;
    spPen.value = String(sel.penumbra);
    spPenVal.textContent = `${Math.round(sel.penumbra * 100)}%`;
  };

  const renderOutliner = () => {
    if (!active) return;
    if (workspace === 'endoscopy') {
      outlinerTitle.textContent = 'Cây cảnh · Nội soi Nhĩ phải';
      outlinerBadge.textContent = 'GĐ 1 Tĩnh';
      const lmTxt = lastEndo?.landmarkVisibleFromCamera
        ? `${lastEndo.landmarkDistanceMm.toFixed(1)} mm`
        : `Che ${lastEndo?.occluderHitDistanceMm?.toFixed(1) ?? '—'} mm`;
      outlinerBody.innerHTML = `
        <div class="sio-tree-row is-selected"><span>● Camera nội soi (FOV 68°)</span><span class="sio-tag">≥4.0 mm</span></div>
        <div class="sio-tree-row is-indent is-selected"><span>● Đèn rọi nội soi (Spot)</span><span class="sio-tag">★ Bóng</span></div>
        <div class="sio-tree-row"><span>● Mốc thành trước-trong (Lát 1420)</span><span class="sio-tag-muted">${lmTxt}</span></div>
        <div class="sio-tree-row"><span>● Tổng quan đồng bộ (PiP)</span><span class="sio-tag-muted">1:1</span></div>
        <div class="sio-tree-row"><span>● Buồng Nhĩ phải · SIO 11012</span><span class="sio-tag-muted">Tĩnh 0%</span></div>
      `;
      return;
    }

    const nodes = sceneManager.getSioNodes();
    const visCount = nodes.filter((n) => n.visible).length;
    outlinerTitle.textContent =
      workspace === 'lighting'
        ? 'Cây cảnh · Đèn & Cấu trúc'
        : workspace === 'section'
          ? 'Cây cảnh · Mặt cắt & Ảnh nguồn'
          : 'Cây cảnh · Cụm Tim SIO';
    outlinerBadge.textContent = `${visCount}/${nodes.length} nút`;

    const canAddSpot = lastSpots.lights.length < lastSpots.maxLights;
    const lightRows = `
      <div class="sio-tree-sec-row">
        <div class="sio-tree-sec">Đèn rọi tương tác (${lastSpots.lights.length}/${lastSpots.maxLights})</div>
        <div class="sio-mini-actions">
          <button type="button" class="sio-mini-btn" id="outliner-preset-2" title="Tải ca đối chiếu 2 đèn từ 2 hướng">Ca 2 đèn</button>
          <button type="button" class="sio-mini-btn is-accent" id="outliner-add-spot" ${canAddSpot ? '' : 'disabled'} title="Thêm đèn rọi mới (tối đa 4)">+ Thêm</button>
        </div>
      </div>
      ${
        lastSpots.lights.length === 0
          ? `<div class="sio-tree-row"><span class="sio-tree-label">Chưa có đèn rọi (chỉ còn Ambient)</span></div>`
          : lastSpots.lights
              .map((l) => {
                const isSel = l.id === lastSpots.selectedId;
                const isSh = l.id === lastSpots.shadowCasterId;
                const roleBadge = isSh
                  ? l.enabled && shadowOn
                    ? '<span class="sio-tag">★ Đổ bóng</span>'
                    : '<span class="sio-tag-warn">★ Tắt bóng</span>'
                  : l.enabled
                    ? '<span class="sio-tag-muted">Góp sáng</span>'
                    : '<span class="sio-tag-muted">Tắt</span>';
                return `
                  <div class="sio-tree-row ${isSel ? 'is-selected' : ''}" data-spot-row="${l.id}">
                    <button type="button" class="sio-tree-pick" data-pick-spot="${l.id}" title="Chọn ${l.name}">
                      <span>${l.enabled ? '●' : '○'} ${l.name}</span>
                    </button>
                    <span class="sio-tree-actions">
                      ${roleBadge}
                      <button type="button" class="sio-star-btn ${isSh ? 'is-on' : ''}" data-shadow-spot="${l.id}" title="${isSh ? 'Bỏ chỉ định đèn đổ bóng' : 'Chỉ định làm đèn đổ bóng duy nhất'}" aria-label="Chỉ định đổ bóng cho ${l.name}">★</button>
                      <button type="button" class="sio-eye-btn ${l.enabled ? '' : 'is-off'}" data-eye-spot="${l.id}" aria-label="Bật/tắt ${l.name}">${l.enabled ? 'ON' : 'OFF'}</button>
                    </span>
                  </div>`;
              })
              .join('')
      }
    `;

    const sectionRows = `
      <div class="sio-tree-sec">Mặt cắt &amp; Lát ảnh nguồn</div>
      <div class="sio-tree-row ${workspace === 'section' && clipAxis !== 'off' ? 'is-selected' : ''}">
        <span class="sio-tree-label">● Mặt cắt giải phẫu</span>
        <span class="sio-tag-muted">${clipAxis === 'off' ? 'Tắt' : `${clipAxis} ${clipOffset.toFixed(3)}m`}</span>
      </div>
      <div class="sio-tree-row">
        <span class="sio-tree-label">○ Lát ảnh nguồn (1 mm)</span>
        <span class="${sliceMode !== 'off' ? 'sio-tag' : 'sio-tag-muted'}">${sliceMode === 'off' ? 'Tắt' : sliceMode.toUpperCase()}</span>
      </div>
    `;

    const nodeRows = `
      <div class="sio-tree-sec">Cụm Tim SIO (${nodes.length} cấu trúc)</div>
      ${nodes
        .map(
          (n) => `
        <div class="sio-tree-row ${n.selected ? 'is-selected' : ''}" data-select-node="${n.nodeKey}">
          <button type="button" class="sio-tree-pick" data-pick-node="${n.nodeKey}" title="Chọn ${n.nameVi}">
            <span>${n.visible ? '●' : '○'} ${n.nameVi.split(' (')[0]}</span>
          </button>
          <span class="sio-tree-actions">
            <span class="sio-tag-muted">${n.sioLabelText.split('/')[0]}</span>
            <button type="button" class="sio-eye-btn ${n.visible ? '' : 'is-off'}" data-eye-node="${n.nodeKey}" aria-label="Ẩn/hiện ${n.nameVi}">${n.visible ? 'ON' : 'OFF'}</button>
          </span>
        </div>`,
        )
        .join('')}
    `;

    outlinerBody.innerHTML =
      workspace === 'lighting'
        ? lightRows + sectionRows + nodeRows
        : workspace === 'section'
          ? sectionRows + nodeRows + lightRows
          : nodeRows + lightRows;

    outlinerBody.querySelectorAll<HTMLButtonElement>('[data-pick-node]').forEach((btn) => {
      btn.addEventListener('click', () => {
        sceneManager.selectSioNode(btn.dataset.pickNode!);
        renderOutliner();
      });
    });
    outlinerBody.querySelectorAll<HTMLButtonElement>('[data-eye-node]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const key = btn.dataset.eyeNode!;
        const cur = sceneManager.getSioNodes().find((x) => x.nodeKey === key);
        if (!cur) return;
        sceneManager.setSioNodeVisible(key, !cur.visible);
        if (key === 'pericardium') {
          periVisible = !cur.visible;
          periChk.checked = periVisible;
        }
        renderOutliner();
        syncToolboxStates();
      });
    });
    outlinerBody.querySelector<HTMLButtonElement>('#outliner-add-spot')?.addEventListener('click', () => {
      sceneManager.addMultiSpot();
    });
    outlinerBody.querySelector<HTMLButtonElement>('#outliner-preset-2')?.addEventListener('click', () => {
      sceneManager.applyTwoLightDemoPreset();
    });
    outlinerBody.querySelectorAll<HTMLButtonElement>('[data-pick-spot]').forEach((btn) => {
      btn.addEventListener('click', () => {
        sceneManager.selectMultiSpot(btn.dataset.pickSpot!);
      });
    });
    outlinerBody.querySelectorAll<HTMLButtonElement>('[data-shadow-spot]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.shadowSpot!;
        // Strictly manual: clicking current shadow caster clears it (null), clicking another assigns it.
        sceneManager.setMultiSpotShadowCaster(lastSpots.shadowCasterId === id ? null : id);
      });
    });
    outlinerBody.querySelectorAll<HTMLButtonElement>('[data-eye-spot]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.eyeSpot!;
        const cur = lastSpots.lights.find((x) => x.id === id);
        if (!cur) return;
        sceneManager.setMultiSpotEnabled(id, !cur.enabled);
      });
    });
  };

  const renderTimeline = () => {
    if (!active) return;
    const isRef = sceneManager.getSioMeshVariant() === 'reference';
    const isEndo = workspace === 'endoscopy';
    const hasSlice = sliceMode !== 'off';
    const locked = isEndo || hasSlice || isRef;

    tlActive.hidden = locked;
    tlLocked.hidden = !locked;
    if (locked) {
      if (isEndo) {
        tlLockText.textContent = '🔒 Nội soi GĐ 1 giữ trạng thái hình học tĩnh đã xác minh (0% · ED · chống xuyên thành ≥ 4.0 mm)';
        tlUnlockBtn.textContent = 'Thoát Nội soi → Lab';
      } else if (hasSlice) {
        tlLockText.textContent = `🔒 Đang giữ mốc tĩnh tham chiếu (0% · ED) để đối chiếu lát ${sliceMode.toUpperCase()} 1:1`;
        tlUnlockBtn.textContent = 'Tắt lát nguồn → 3D Động';
      } else {
        tlLockText.textContent = '🔒 Lưới Tham chiếu gốc (Reference · 1.81M tris) giữ trạng thái tĩnh nguyên vẹn';
        tlUnlockBtn.textContent = 'Chuyển Display → 3D Động';
      }
      return;
    }

    tlPlay.disabled = !lastCardiac.loaded;
    tlPhase.disabled = !lastCardiac.loaded;
    tlEs.disabled = !lastCardiac.loaded;
    tlPlay.setAttribute('aria-pressed', String(lastCardiac.playing));
    tlPlay.classList.toggle('is-accent', lastCardiac.playing);
    tlPlay.textContent = lastCardiac.playing ? '⏸ Tạm dừng' : '▶ Phát';
    tlPhase.value = String(Math.min(0.99, Math.round(lastCardiac.phase * 100) / 100));
    tlEd.classList.toggle('is-accent', !lastCardiac.activeDeformation);
    tlEs.classList.toggle('is-accent', Math.abs(lastCardiac.phasePct - 40) < 2);
    tlReadout.innerHTML = lastCardiac.activeDeformation
      ? `<strong>${Math.round(lastCardiac.phasePct)}%</strong> · ${lastCardiac.phaseLabelVi} (CONRAD ${lastCardiac.conradPhaseIndex.toFixed(1)}/10)`
      : `<strong>0% ED</strong> · Tĩnh tham chiếu (CONRAD 0.0/10 · Minh họa)`;
  };

  const syncToolboxStates = () => {
    const setActiveTool = (name: string, on: boolean) => {
      toolbox.querySelector<HTMLButtonElement>(`[data-tool="${name}"]`)?.classList.toggle('is-active', on);
    };
    if (workspace === 'explore') {
      setActiveTool('isolate', sceneManager.isSioIsolated());
      setActiveTool('peri', periVisible);
      setActiveTool('vessels', vesselsVisible);
    } else if (workspace === 'lighting') {
      const addBtn = toolbox.querySelector<HTMLButtonElement>('[data-tool="spot-add"]');
      if (addBtn) addBtn.disabled = lastSpots.lights.length >= lastSpots.maxLights;
      setActiveTool('spot-select', lastSpots.toolMode === 'select');
      setActiveTool('spot-move', lastSpots.toolMode === 'move');
      setActiveTool('spot-rotate', lastSpots.toolMode === 'rotate');
      setActiveTool('spot-cones', lastSpots.conesVisible);
      setActiveTool('shadow', shadowOn && lastSpots.activeShadowIndex >= 0);
    } else if (workspace === 'section') {
      setActiveTool('clip-off', clipAxis === 'off');
      setActiveTool('clip-X', clipAxis === 'X');
      setActiveTool('clip-Y', clipAxis === 'Y');
      setActiveTool('clip-Z', clipAxis === 'Z');
      setActiveTool('stencil', stencilOn && sliceMode === 'off');
      setActiveTool('slice-ct', sliceMode === 'ct');
      setActiveTool('slice-rgb', sliceMode === 'rgb');
    } else if (workspace === 'endoscopy') {
      const poseIsB = Boolean(lastEndo?.landmarkVisibleFromCamera);
      setActiveTool('endo-a', !poseIsB);
      setActiveTool('endo-b', poseIsB);
      setActiveTool('endo-pin', Boolean(lastEndo?.landmarkPinVisible ?? true));
      setActiveTool('endo-graze', (lastEndo?.torch.parallaxMm ?? 0) > 2.0);
    }
  };

  const applyClipState = (axis: 'off' | 'X' | 'Y' | 'Z', offsetVal?: number, focusCamera = false) => {
    clipAxis = axis;
    if (offsetVal !== undefined) clipOffset = offsetVal;
    clipAxisBtns.forEach((b) => b.classList.toggle('is-accent', b.dataset.clipAxis === axis));
    clipOffInput.disabled = axis === 'off';
    if (axis === 'off') {
      clipOffVal.textContent = 'Tắt';
      sceneManager.setClip('off', clipOffset);
    } else {
      clipOffInput.value = String(clipOffset);
      clipOffVal.textContent = `${clipOffset >= 0 ? '+' : ''}${clipOffset.toFixed(3)} m`;
      if (focusCamera) {
        sceneManager.viewHeartSection(axis);
      } else {
        sceneManager.setClip(axis, clipOffset);
      }
    }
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

  const bindToolbox = () => {
    toolbox.innerHTML = TOOLBOX_HTML[workspace];
    syncToolboxStates();
    toolbox.querySelectorAll<HTMLButtonElement>('.sio-tool').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const t = btn.dataset.tool!;
        if (t === 'isolate') {
          toggleIsolate();
        } else if (t === 'frame') {
          sceneManager.resetHeartCamera();
        } else if (t === 'peri') {
          periVisible = !periVisible;
          periChk.checked = periVisible;
          sceneManager.setSioPericardiumVisible(periVisible);
          renderOutliner();
          syncToolboxStates();
        } else if (t === 'vessels') {
          vesselsVisible = !vesselsVisible;
          vesselsChk.checked = vesselsVisible;
          sceneManager.setSioVesselsVisible(vesselsVisible);
          renderOutliner();
          syncToolboxStates();
        } else if (t === 'spot-add') {
          sceneManager.addMultiSpot();
        } else if (t === 'spot-select') {
          sceneManager.setMultiSpotToolMode('select');
        } else if (t === 'spot-move') {
          sceneManager.setMultiSpotToolMode('move');
        } else if (t === 'spot-rotate') {
          sceneManager.setMultiSpotToolMode('rotate');
        } else if (t === 'spot-cones') {
          sceneManager.setMultiSpotConesVisible(!lastSpots.conesVisible);
        } else if (t === 'shadow') {
          shadowOn = !shadowOn;
          shadowChk.checked = shadowOn;
          sceneManager.setShadowEnabled(shadowOn);
          renderOutliner();
          renderSpotInspector();
          syncToolboxStates();
          renderHud();
        } else if (t.startsWith('clip-')) {
          const ax = t.slice(5) as 'off' | 'X' | 'Y' | 'Z';
          applyClipState(ax, ax === 'off' ? clipOffset : SIO_HEART_SECTIONS[ax].offset, ax !== 'off');
        } else if (t === 'stencil') {
          stencilOn = !stencilOn;
          stencilChk.checked = stencilOn;
          sceneManager.setStencilEnabled(stencilOn);
          syncToolboxStates();
        } else if (t === 'slice-ct') {
          await applySliceMode(sliceMode === 'ct' ? 'off' : 'ct');
        } else if (t === 'slice-rgb') {
          await applySliceMode(sliceMode === 'rgb' ? 'off' : 'rgb');
        } else if (t === 'endo-a') {
          sceneManager.setEndoscopyPosePreset('poseA');
        } else if (t === 'endo-b') {
          sceneManager.setEndoscopyPosePreset('poseB');
        } else if (t === 'endo-fwd') {
          sceneManager.moveEndoscope(0.0025);
        } else if (t === 'endo-back') {
          sceneManager.moveEndoscope(-0.0025);
        } else if (t === 'endo-graze') {
          const isGraze = (lastEndo?.torch.parallaxMm ?? 0) > 2.0;
          sceneManager.applyEndoscopyTorchPreset(isGraze ? 'coaxialNarrow' : 'grazingOffset');
        } else if (t === 'endo-pin') {
          sceneManager.setEndoscopyLandmarkPinVisible(!(lastEndo?.landmarkPinVisible ?? true));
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
    propViews.forEach((v) => {
      v.hidden = v.dataset.propWs !== next;
    });
    propsBadge.textContent = WORKSPACE_LABELS[next];
    propsTitle.textContent =
      next === 'explore'
        ? 'Thuộc tính · Khảo sát'
        : next === 'lighting'
          ? 'Thuộc tính · Chiếu sáng'
          : next === 'section'
            ? 'Thuộc tính · Mặt cắt'
            : 'Thuộc tính · Nội soi';

    cardHost.hidden = next === 'endoscopy';
    axisTriad.hidden = !active || next === 'endoscopy';
    sceneManager.setMultiSpotOverlaysActive(active && next === 'lighting');
    if (prev !== next || toolbox.childElementCount === 0) {
      bindToolbox();
    } else {
      syncToolboxStates();
    }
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
  dockToggle.addEventListener('click', () => {
    dockCollapsed = !dockCollapsed;
    shell.classList.toggle('is-dock-collapsed', dockCollapsed);
    dockToggle.setAttribute('aria-expanded', String(!dockCollapsed));
    dockToggle.classList.toggle('is-accent', !dockCollapsed);
  });
  pngBtn.addEventListener('click', async () => {
    const blob = await sceneManager.capturePng();
    const url = URL.createObjectURL(blob);
    const a = Object.assign(document.createElement('a'), { href: url, download: `sio-heart-${workspace}-${Date.now()}.png` });
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });

  // Wire Explore controls
  btnIsolate.addEventListener('click', toggleIsolate);
  btnShowAll.addEventListener('click', () => {
    sceneManager.isolateSioNode(null);
    periVisible = true;
    vesselsVisible = true;
    periChk.checked = true;
    vesselsChk.checked = true;
    sceneManager.setSioPericardiumVisible(true);
    sceneManager.setSioVesselsVisible(true);
    btnIsolate.classList.remove('is-accent');
    renderOutliner();
    syncToolboxStates();
  });
  periChk.addEventListener('change', () => {
    periVisible = periChk.checked;
    sceneManager.setSioPericardiumVisible(periVisible);
    renderOutliner();
    syncToolboxStates();
  });
  vesselsChk.addEventListener('change', () => {
    vesselsVisible = vesselsChk.checked;
    sceneManager.setSioVesselsVisible(vesselsVisible);
    renderOutliner();
    syncToolboxStates();
  });
  rightDock.querySelector<HTMLButtonElement>('#ws-cam-front')!.addEventListener('click', () => sceneManager.resetHeartCamera());
  rightDock.querySelector<HTMLButtonElement>('#ws-cam-4ch')!.addEventListener('click', () => {
    applyClipState('Y', SIO_HEART_SECTIONS.Y.offset, true);
  });
  expShader.addEventListener('change', () => syncShader(expShader.value as Mode));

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
  spToolBtns.forEach((b) => {
    b.addEventListener('click', () => {
      sceneManager.setMultiSpotToolMode(b.dataset.spTool as MultiSpotToolMode);
    });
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
  again.addEventListener('input', () => {
    ambGain = again.valueAsNumber;
    againVal.textContent = `${Math.round(ambGain * 100)}%`;
    sceneManager.setLightGains({ ambient: ambGain });
  });
  shadowChk.addEventListener('change', () => {
    shadowOn = shadowChk.checked;
    sceneManager.setShadowEnabled(shadowOn);
    renderOutliner();
    renderSpotInspector();
    syncToolboxStates();
    renderHud();
  });
  conesChk.addEventListener('change', () => {
    sceneManager.setMultiSpotConesVisible(conesChk.checked);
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
    clipOffVal.textContent = `${clipOffset >= 0 ? '+' : ''}${clipOffset.toFixed(3)} m`;
    if (clipAxis !== 'off') sceneManager.setClip(clipAxis, clipOffset);
    renderOutliner();
    renderHud();
  });
  rightDock.querySelector<HTMLButtonElement>('#ws-qsec-y')!.addEventListener('click', () => applyClipState('Y', SIO_HEART_SECTIONS.Y.offset, true));
  rightDock.querySelector<HTMLButtonElement>('#ws-qsec-z')!.addEventListener('click', () => applyClipState('Z', SIO_HEART_SECTIONS.Z.offset, true));
  rightDock.querySelector<HTMLButtonElement>('#ws-qsec-x')!.addEventListener('click', () => applyClipState('X', SIO_HEART_SECTIONS.X.offset, true));
  rightDock.querySelector<HTMLButtonElement>('#ws-qsec-cam')!.addEventListener('click', () => sceneManager.resetHeartCamera());
  stencilChk.addEventListener('change', () => {
    stencilOn = stencilChk.checked;
    sceneManager.setStencilEnabled(stencilOn);
    syncToolboxStates();
  });
  sliceModeBtns.forEach((b) => {
    b.addEventListener('click', () => void applySliceMode(b.dataset.sliceMode as SourceSliceMode));
  });
  sliceOpInput.addEventListener('input', () => {
    sliceOpacity = sliceOpInput.valueAsNumber;
    sliceOpVal.textContent = `${Math.round(sliceOpacity * 100)}%`;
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
  endoPin.addEventListener('change', () => sceneManager.setEndoscopyLandmarkPinVisible(endoPin.checked));

  // Wire Timeline controls
  tlPlay.addEventListener('click', () => sceneManager.setCardiacPlaying(!lastCardiac.playing));
  tlStatic.addEventListener('click', () => sceneManager.resetCardiacStatic());
  tlEd.addEventListener('click', () => sceneManager.resetCardiacStatic());
  tlEs.addEventListener('click', () => sceneManager.setCardiacPhase(0.4));
  tlBpm.addEventListener('change', () => sceneManager.setCardiacSpeedBpm(Number(tlBpm.value)));
  tlPhase.addEventListener('input', () => sceneManager.setCardiacPhase(tlPhase.valueAsNumber));
  tlUnlockBtn.addEventListener('click', async () => {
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
  });

  // Global keyboard shortcuts inside SIO Workstation (ignores inputs/selects/textareas)
  window.addEventListener('keydown', (ev) => {
    if (!active) return;
    const tag = (ev.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
    if (ev.key === '1') void setWorkspace('explore');
    else if (ev.key === '2') void setWorkspace('lighting');
    else if (ev.key === '3') void setWorkspace('section');
    else if (ev.key === '4') void setWorkspace('endoscopy');
    else if (workspace === 'lighting' && ev.key.toLowerCase() === 'q') sceneManager.setMultiSpotToolMode('select');
    else if (workspace === 'lighting' && ev.key.toLowerCase() === 'g') sceneManager.setMultiSpotToolMode('move');
    else if (workspace === 'lighting' && ev.key.toLowerCase() === 'r') sceneManager.setMultiSpotToolMode('rotate');
    else if (ev.key.toLowerCase() === 'i' && workspace !== 'endoscopy') toggleIsolate();
    else if (ev.key.toLowerCase() === 'h') {
      techHudOpen = !techHudOpen;
      renderHud();
    } else if (ev.key === ' ' && workspace !== 'endoscopy' && sliceMode === 'off' && sceneManager.getSioMeshVariant() === 'display') {
      ev.preventDefault();
      sceneManager.setCardiacPlaying(!lastCardiac.playing);
    } else if (ev.key === 'Escape') {
      if (techHudOpen) {
        techHudOpen = false;
        renderHud();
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
      toolbox.hidden = !isActive;
      rightDock.hidden = !isActive;
      timeline.hidden = !isActive;
      hudPill.hidden = !isActive;
      axisTriad.hidden = !isActive || workspace === 'endoscopy';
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
      expSelected.textContent = item
        ? `${item.nameVi} (${item.nameEn}) — ${item.descriptionVi}`
        : 'Nhấp vào cơ tim/mạch trên 3D hoặc Cây cảnh để chọn.';
      renderOutliner();
    },
    updateEndoscopyState(state) {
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
        etyVal.textContent = `${Math.round(state.torch.yawOffsetDeg)}°`;
        etp.value = String(Math.round(state.torch.pitchOffsetDeg));
        etpVal.textContent = `${Math.round(state.torch.pitchOffsetDeg)}°`;
        etc.value = String(Math.round(state.torch.coneDeg));
        etcVal.textContent = `${Math.round(state.torch.coneDeg)}°`;
        eti.value = String(state.torch.intensity);
        etiVal.textContent = `${Math.round(state.torch.intensity * 100)}%`;
        etpar.value = String(state.torch.parallaxMm);
        etparVal.textContent = `${state.torch.parallaxMm.toFixed(1)} mm`;
        endoPin.checked = state.landmarkPinVisible;
        endoBtnA.classList.toggle('is-accent', !state.landmarkVisibleFromCamera);
        endoBtnB.classList.toggle('is-accent', state.landmarkVisibleFromCamera);
        const isGraze = state.torch.parallaxMm > 2.0;
        endoCoax.classList.toggle('is-accent', !isGraze);
        endoGraze.classList.toggle('is-accent', isGraze);
      }
      renderOutliner();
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
