import type { CardiacDynamicState } from '../scene/cardiacMotionField';
import type { EndoscopyStateSnapshot } from '../scene/endoscopyRig';
import type { MultiSpotSnapshot } from '../scene/multiLightRig';
import type { SceneManager, SioNodeOutlinerItem } from '../scene/sceneManager';
import type { SourceSliceMode } from '../shaders/sourceSlicePlane';
import type { SioWorkspaceId } from './sioWorkstation';

export interface OutlinerStateView {
  workspace: SioWorkspaceId;
  nodes: SioNodeOutlinerItem[];
  spots: MultiSpotSnapshot;
  shadowOn: boolean;
  labFloorVisible: boolean;
  clipAxis: 'off' | 'X' | 'Y' | 'Z';
  clipOffset: number;
  stencilOn: boolean;
  sliceMode: SourceSliceMode;
  endoscopy: EndoscopyStateSnapshot | null;
  cardiac: CardiacDynamicState;
}

export interface OutlinerActions {
  onSelectAnatomyNode(nodeKey: string): void;
  onToggleAnatomyNode(nodeKey: string): void;
  onToggleVesselsGroup(visible: boolean): void;
  onSelectSpot(id: string): void;
  onToggleSpot(id: string): void;
  onToggleSpotShadow(id: string): void;
  onAddSpot(): void;
  onApplyTwoLightPreset(): void;
  onToggleLabFloor(): void;
  onFocusLabCamera(): void;
  onActivateWorkspace(ws: SioWorkspaceId): void;
  onToggleStencil(): void;
  onToggleLandmarkPin(): void;
}

export interface OutlinerController {
  render(state: OutlinerStateView): void;
  focusSearch(): void;
}

type CollectionKey = 'anatomy' | 'vessels' | 'lighting' | 'cameras' | 'section';

const ICON_EYE_OPEN = `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" aria-hidden="true"><path d="M1.5 8s2.4-4.2 6.5-4.2S14.5 8 14.5 8s-2.4 4.2-6.5 4.2S1.5 8 1.5 8Z"/><circle cx="8" cy="8" r="1.8"/></svg>`;
const ICON_EYE_OFF = `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" aria-hidden="true"><path d="M2 2l12 12M6.5 4.1A6.8 6.8 0 0 1 8 3.8c4.1 0 6.5 4.2 6.5 4.2a11.3 11.3 0 0 1-2.1 2.5M9.5 11.9A6.8 6.8 0 0 1 8 12.2C3.9 12.2 1.5 8 1.5 8a11.3 11.3 0 0 1 2.3-2.6"/></svg>`;
const ICON_MESH = `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" aria-hidden="true"><polygon points="8,2.2 13.8,12.8 2.2,12.8"/></svg>`;
const ICON_LIGHT = `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" aria-hidden="true"><circle cx="8" cy="7" r="3"/><path d="M8 1.5v1.3M8 11.5v2.2M3.2 7H1.8M14.2 7h-1.4M4.5 3.5l1 1M11.5 3.5l-1 1"/></svg>`;
const ICON_CAMERA = `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" aria-hidden="true"><rect x="1.8" y="4.2" width="8.6" height="7.6" rx="1.2"/><path d="m10.4 6.6 3.8-2v6.8l-3.8-2"/></svg>`;
const ICON_SECTION = `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" aria-hidden="true"><rect x="2.2" y="2.2" width="11.6" height="11.6" rx="1.2" opacity="0.45"/><line x1="1.8" y1="8" x2="14.2" y2="8" stroke-width="1.8"/></svg>`;
const ICON_COLLECTION = `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" aria-hidden="true"><path d="M2 4.5h4.2l1.2 1.5H14v6.5a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V4.5Z"/></svg>`;
const ICON_FLOOR = `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.3" aria-hidden="true"><path d="M2 11.5 8 14l6-2.5L8 9 2 11.5Z"/><path d="M2 8.2 8 10.7l6-2.5" opacity="0.5"/></svg>`;
const ICON_PIN = `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" aria-hidden="true"><circle cx="8" cy="6.5" r="2"/><path d="M8 2a4.5 4.5 0 0 0-4.5 4.5C3.5 10 8 14 8 14s4.5-4 4.5-7.5A4.5 4.5 0 0 0 8 2Z"/></svg>`;

function escapeHtml(raw: string): string {
  return raw.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function normalizeQuery(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

function matchesSearch(query: string, ...fields: string[]): boolean {
  if (!query) return true;
  return fields.some((f) => normalizeQuery(f).includes(query));
}

export function createOutlinerView(
  host: HTMLElement,
  _sceneManager: SceneManager,
  actions: OutlinerActions,
): OutlinerController {
  // Immutable default expand states: 8 great vessels & Cameras collapsed by default → 0px overflow!
  const expanded: Record<CollectionKey, boolean> = {
    anatomy: true,
    vessels: false,
    lighting: true,
    cameras: false,
    section: true,
  };
  let searchQuery = '';
  let lastState: OutlinerStateView | null = null;

  host.innerHTML = `
    <header class="sio-pane-hd ol-hd-compact">
      <span class="ol-hd-title" title="Cây đối tượng cảnh 3D (Outliner)">
        <span class="ol-ic ol-ic-col">${ICON_COLLECTION}</span>
      </span>
      <div class="ol-search-inline">
        <svg class="ol-search-ic" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true">
          <circle cx="7" cy="7" r="4.5"/><path d="m10.5 10.5 3 3"/>
        </svg>
        <input type="search" id="ol-search-input" class="ol-search-input" placeholder="Tìm đối tượng / mã SIO..." aria-label="Tìm đối tượng trong Cây cảnh">
        <button type="button" id="ol-search-clear" class="ol-search-clear" title="Xóa từ khóa tìm kiếm" hidden>×</button>
      </div>
      <span class="ol-hd-right">
        <span id="ol-count-badge" class="sio-hd-meta">10/10</span>
        <button type="button" class="ol-hd-btn" id="ol-expand-all" title="Thu gọn hoặc mở rộng tất cả nhóm đối tượng">▾</button>
      </span>
    </header>
    <div class="sio-pane-body ol-tree-body" id="sio-outliner-body" role="tree" aria-label="Cây đối tượng cảnh 3D Tim SIO"></div>
  `;

  const countBadge = host.querySelector<HTMLElement>('#ol-count-badge')!;
  const expandAllBtn = host.querySelector<HTMLButtonElement>('#ol-expand-all')!;
  const searchInput = host.querySelector<HTMLInputElement>('#ol-search-input')!;
  const searchClear = host.querySelector<HTMLButtonElement>('#ol-search-clear')!;
  const treeBody = host.querySelector<HTMLElement>('#sio-outliner-body')!;

  const rerender = () => {
    if (lastState) render(lastState);
  };

  searchInput.addEventListener('input', () => {
    searchQuery = normalizeQuery(searchInput.value);
    searchClear.hidden = searchInput.value.length === 0;
    rerender();
  });

  searchClear.addEventListener('click', () => {
    searchInput.value = '';
    searchQuery = '';
    searchClear.hidden = true;
    searchInput.focus();
    rerender();
  });

  expandAllBtn.addEventListener('click', () => {
    const anyCollapsed = Object.values(expanded).some((v) => !v);
    (Object.keys(expanded) as CollectionKey[]).forEach((k) => {
      expanded[k] = anyCollapsed;
    });
    expandAllBtn.textContent = anyCollapsed ? '▾' : '▸';
    rerender();
  });

  const renderEyeBtn = (visible: boolean, attr: string, label: string): string => `
    <button type="button" class="ol-icon-btn ${visible ? '' : 'is-off'}" ${attr}
      title="${visible ? 'Ẩn' : 'Hiện'} ${escapeHtml(label)}"
      aria-label="${visible ? 'Ẩn' : 'Hiện'} ${escapeHtml(label)}"
      aria-pressed="${visible}">${visible ? ICON_EYE_OPEN : ICON_EYE_OFF}</button>
  `;

  const render = (state: OutlinerStateView): void => {
    lastState = state;
    const q = searchQuery;
    const nodes = state.nodes;
    const visNodes = nodes.filter((n) => n.visible).length;
    countBadge.textContent = `${visNodes}/${nodes.length}`;

    const myoNode = nodes.find((n) => n.nodeKey === 'myocardium') ?? null;
    const periNode = nodes.find((n) => n.nodeKey === 'pericardium') ?? null;
    const vesselNodes = nodes.filter((n) => n.role === 'vessel');
    const visVessels = vesselNodes.filter((n) => n.visible).length;
    const anyVesselVisible = visVessels > 0;

    // Filter helpers
    const matchNode = (n: SioNodeOutlinerItem) =>
      matchesSearch(q, n.nameVi, n.nodeKey.replace(/_/g, ' '), n.sioLabelText, 'tim', 'giai phau');
    const matchedPrimary = [myoNode, periNode].filter((n): n is SioNodeOutlinerItem => Boolean(n && matchNode(n)));
    const matchedVessels = vesselNodes.filter(matchNode);
    const showAnatomyCol = !q || matchedPrimary.length > 0 || matchedVessels.length > 0 || matchesSearch(q, 'cum tim sio', 'mach mau lon', 'conrad');

    const matchedSpots = state.spots.lights.filter((l) =>
      matchesSearch(q, l.name, l.id, 'den roi', 'spotlight', 'bong'),
    );
    const matchFloor = matchesSearch(q, 'san hung bong', 'lab floor', 'mat san', 'chieu sang');
    const showLightingCol = !q || matchedSpots.length > 0 || matchFloor || matchesSearch(q, 'chieu sang', 'lighting');

    const camItems = [
      { id: 'cam-lab', name: 'Camera Lab (FOV 45°)', keys: 'camera lab chinh fov 45', active: state.workspace !== 'endoscopy', badge: state.workspace !== 'endoscopy' ? 'Chính' : '' },
      { id: 'cam-endo', name: 'Camera Nội soi (FOV 68°)', keys: 'camera noi soi nhi phai 11012 fov 68', active: state.workspace === 'endoscopy', badge: state.workspace === 'endoscopy' ? 'Đang mở' : 'GĐ 1' },
      { id: 'cam-pip', name: 'Tổng quan PiP (1:1)', keys: 'tong quan pip overview camera', active: Boolean(state.endoscopy?.active), badge: state.endoscopy?.active ? '1:1' : 'Chờ' },
    ];
    const matchedCams = camItems.filter((c) => matchesSearch(q, c.name, c.keys));
    const showCamCol = !q || matchedCams.length > 0 || matchesSearch(q, 'camera');

    const clipBadge =
      state.clipAxis === 'off'
        ? 'Tắt'
        : `${state.clipAxis} ${state.clipOffset >= 0 ? '+' : ''}${state.clipOffset.toFixed(3)}m`;
    const sliceBadge = state.sliceMode === 'off' ? 'Tắt' : state.sliceMode.toUpperCase();
    const pinVisible = state.endoscopy?.landmarkPinVisible ?? true;
    const sectionItems = [
      { id: 'sec-clip', match: matchesSearch(q, 'mat phang cat', 'clipping', 'cat 4 buong', state.clipAxis) },
      { id: 'sec-stencil', match: matchesSearch(q, 'nap stencil', 'tiet dien', '4 buong') },
      { id: 'sec-slice', match: matchesSearch(q, 'lat anh nguon', 'frozen ct', 'cryo rgb', 'ct', 'rgb') },
      { id: 'sec-pin', match: matchesSearch(q, 'moc lat 1420', 'nhi phai', 'landmark', '1420') },
    ];
    const showSectionCol = !q || sectionItems.some((s) => s.match) || matchesSearch(q, 'mat cat', 'doi chieu');

    const isAnatomyOpen = q ? true : expanded.anatomy;
    const isVesselsOpen = q ? matchedVessels.length > 0 : expanded.vessels;
    const isLightingOpen = q ? true : expanded.lighting;
    const isCamerasOpen = q ? true : expanded.cameras || state.workspace === 'endoscopy';
    const isSectionOpen = q ? true : expanded.section;

    const renderNodeRow = (n: SioNodeOutlinerItem, depthClass: string): string => `
      <div class="ol-row ${depthClass} ${n.selected ? 'is-selected' : ''}" role="treeitem">
        <button type="button" class="ol-pick" data-ol-node="${n.nodeKey}" title="Chọn ${escapeHtml(n.nameVi)} — Mở thuộc tính cấu trúc">
          <span class="ol-ic ol-ic-mesh">${ICON_MESH}</span>
          <span class="ol-name">${escapeHtml(n.nameVi.split(' (')[0])}</span>
        </button>
        <span class="ol-cols">
          <span class="sio-tag-muted">${escapeHtml(n.sioLabelText.split('/')[0])}</span>
          ${renderEyeBtn(n.visible, `data-ol-eye-node="${n.nodeKey}"`, n.nameVi)}
        </span>
      </div>
    `;

    const parts: string[] = [];

    // 1. COLLECTION: CỤM TIM SIO (10 cấu trúc + CONRAD badge)
    if (showAnatomyCol) {
      parts.push(`
        <div class="ol-col-row ${state.workspace === 'explore' ? 'is-ws-focus' : ''}">
          <button type="button" class="ol-caret" data-ol-col="anatomy" aria-expanded="${isAnatomyOpen}" title="Thu gọn hoặc mở rộng Cụm Tim SIO">${isAnatomyOpen ? '▾' : '▸'}</button>
          <span class="ol-ic ol-ic-col">${ICON_COLLECTION}</span>
          <span class="ol-col-name">Cụm Tim SIO</span>
          <span class="ol-cols">
            ${state.cardiac.loaded ? `<span class="sio-tag-muted" title="Trường chuyển vị động CONRAD v1.1 (10 pha)">CONRAD</span>` : ''}
            <span class="ol-col-cnt">${visNodes}/${nodes.length}</span>
          </span>
        </div>
      `);
      if (isAnatomyOpen) {
        for (const n of matchedPrimary) {
          parts.push(renderNodeRow(n, 'ol-d1'));
        }
        if (!q || matchedVessels.length > 0 || matchesSearch(q, 'mach mau lon')) {
          parts.push(`
            <div class="ol-row ol-d1 ol-subcol">
              <button type="button" class="ol-caret" data-ol-col="vessels" aria-expanded="${isVesselsOpen}" title="Thu gọn hoặc mở rộng 8 nhóm mạch máu lớn">${isVesselsOpen ? '▾' : '▸'}</button>
              <button type="button" class="ol-pick" data-ol-col="vessels" title="Mở rộng danh sách 8 nhóm mạch máu lớn">
                <span class="ol-ic ol-ic-col">${ICON_COLLECTION}</span>
                <span class="ol-name">Mạch máu lớn (${visVessels}/${vesselNodes.length})</span>
              </button>
              <span class="ol-cols">
                ${renderEyeBtn(anyVesselVisible, `data-ol-eye-vessels="1"`, '8 nhóm mạch máu lớn')}
              </span>
            </div>
          `);
          if (isVesselsOpen) {
            for (const v of matchedVessels) {
              parts.push(renderNodeRow(v, 'ol-d2'));
            }
          }
        }
      }
    }

    // 2. COLLECTION: CHIẾU SÁNG (1–4 Spotlight + Sàn hứng bóng)
    if (showLightingCol) {
      const canAddSpot = state.spots.lights.length < state.spots.maxLights;
      parts.push(`
        <div class="ol-col-row ${state.workspace === 'lighting' ? 'is-ws-focus' : ''}">
          <button type="button" class="ol-caret" data-ol-col="lighting" aria-expanded="${isLightingOpen}" title="Thu gọn hoặc mở rộng Hệ thống Chiếu sáng">${isLightingOpen ? '▾' : '▸'}</button>
          <span class="ol-ic ol-ic-light">${ICON_LIGHT}</span>
          <span class="ol-col-name">Chiếu sáng (${state.spots.lights.length}/${state.spots.maxLights})</span>
          <span class="ol-cols">
            <button type="button" class="sio-mini-btn" id="ol-preset-2" title="Tải ca đối chiếu 2 đèn từ 2 hướng">2 đèn</button>
            <button type="button" class="sio-mini-btn is-accent" id="ol-add-spot" ${canAddSpot ? '' : 'disabled'} title="Thêm đèn rọi mới (tối đa ${state.spots.maxLights} đèn)">+</button>
          </span>
        </div>
      `);
      if (isLightingOpen) {
        if (matchedSpots.length === 0 && !q) {
          parts.push(`<div class="ol-row ol-d1"><span class="ol-empty">Chưa có đèn rọi (chỉ còn Ambient)</span></div>`);
        }
        for (const l of matchedSpots) {
          const isSel = l.id === state.spots.selectedId;
          const isSh = l.id === state.spots.shadowCasterId;
          parts.push(`
            <div class="ol-row ol-d1 ${isSel ? 'is-selected' : ''}" role="treeitem">
              <button type="button" class="ol-pick" data-ol-spot="${l.id}" title="Chọn ${escapeHtml(l.name)} — Mở thuộc tính đèn rọi">
                <span class="ol-ic ol-ic-light">${ICON_LIGHT}</span>
                <span class="ol-name">${escapeHtml(l.name)}</span>
                <span class="ol-ic ol-ic-data" title="Dữ liệu đèn rọi (Light Data)">${ICON_LIGHT}</span>
              </button>
              <span class="ol-cols">
                <button type="button" class="sio-star-btn ${isSh ? 'is-on' : ''}" data-ol-shadow="${l.id}"
                  title="${isSh ? 'Bỏ chỉ định đèn đổ bóng chính' : 'Chỉ định làm đèn đổ bóng chính duy nhất'}"
                  aria-label="Chỉ định đổ bóng cho ${escapeHtml(l.name)}">★</button>
                ${renderEyeBtn(l.enabled, `data-ol-eye-spot="${l.id}"`, l.name)}
              </span>
            </div>
          `);
        }
        if (matchFloor) {
          parts.push(`
            <div class="ol-row ol-d1" role="treeitem">
              <span class="ol-pick ol-static-pick" title="Mặt sàn hứng bóng đổ trong phòng lab">
                <span class="ol-ic ol-ic-muted">${ICON_FLOOR}</span>
                <span class="ol-name">Sàn hứng bóng</span>
              </span>
              <span class="ol-cols">
                ${renderEyeBtn(state.labFloorVisible, `data-ol-eye-floor="1"`, 'Sàn hứng bóng')}
              </span>
            </div>
          `);
        }
      }
    }

    // 3. COLLECTION: CAMERA (3 Camera thật trong scene)
    if (showCamCol) {
      parts.push(`
        <div class="ol-col-row ${state.workspace === 'endoscopy' ? 'is-ws-focus' : ''}">
          <button type="button" class="ol-caret" data-ol-col="cameras" aria-expanded="${isCamerasOpen}" title="Thu gọn hoặc mở rộng Hệ thống Camera">${isCamerasOpen ? '▾' : '▸'}</button>
          <span class="ol-ic ol-ic-cam">${ICON_CAMERA}</span>
          <span class="ol-col-name">Camera (${camItems.length})</span>
          <span class="ol-cols"><span class="ol-col-cnt">${state.workspace === 'endoscopy' ? 'Nội soi' : 'Lab'}</span></span>
        </div>
      `);
      if (isCamerasOpen) {
        for (const c of matchedCams) {
          parts.push(`
            <div class="ol-row ol-d1 ${c.active ? 'is-selected' : ''}" role="treeitem">
              <button type="button" class="ol-pick" data-ol-cam="${c.id}" title="Kích hoạt hoặc đặt lại ${escapeHtml(c.name)}">
                <span class="ol-ic ol-ic-cam">${ICON_CAMERA}</span>
                <span class="ol-name">${escapeHtml(c.name)}</span>
              </button>
              <span class="ol-cols">
                ${c.badge ? `<span class="${c.active ? 'sio-tag' : 'sio-tag-muted'}">${escapeHtml(c.badge)}</span>` : ''}
              </span>
            </div>
          `);
        }
      }
    }

    // 4. COLLECTION: MẶT CẮT & ĐỐI CHIẾU
    if (showSectionCol) {
      parts.push(`
        <div class="ol-col-row ${state.workspace === 'section' ? 'is-ws-focus' : ''}">
          <button type="button" class="ol-caret" data-ol-col="section" aria-expanded="${isSectionOpen}" title="Thu gọn hoặc mở rộng Mặt cắt & Đối chiếu">${isSectionOpen ? '▾' : '▸'}</button>
          <span class="ol-ic ol-ic-sec">${ICON_SECTION}</span>
          <span class="ol-col-name">Mặt cắt &amp; Đối chiếu</span>
          <span class="ol-cols"><span class="ol-col-cnt">${state.clipAxis === 'off' ? 'Tắt' : state.clipAxis}</span></span>
        </div>
      `);
      if (isSectionOpen) {
        if (sectionItems[0].match) {
          parts.push(`
            <div class="ol-row ol-d1 ${state.clipAxis !== 'off' ? 'is-selected' : ''}" role="treeitem">
              <button type="button" class="ol-pick" data-ol-ws="section" title="Mở thuộc tính Mặt phẳng cắt (3)">
                <span class="ol-ic ol-ic-sec">${ICON_SECTION}</span>
                <span class="ol-name">Mặt phẳng cắt</span>
              </button>
              <span class="ol-cols"><span class="${state.clipAxis !== 'off' ? 'sio-tag' : 'sio-tag-muted'}">${escapeHtml(clipBadge)}</span></span>
            </div>
          `);
        }
        if (sectionItems[1].match) {
          parts.push(`
            <div class="ol-row ol-d1" role="treeitem">
              <button type="button" class="ol-pick" data-ol-ws="section" title="Mở thuộc tính Nắp tiết diện Stencil (3)">
                <span class="ol-ic ol-ic-sec">${ICON_SECTION}</span>
                <span class="ol-name">Nắp Stencil (4 buồng)</span>
              </button>
              <span class="ol-cols">
                ${renderEyeBtn(state.stencilOn, `data-ol-eye-stencil="1"`, 'Nắp tiết diện Stencil')}
              </span>
            </div>
          `);
        }
        if (sectionItems[2].match) {
          parts.push(`
            <div class="ol-row ol-d1 ${state.sliceMode !== 'off' ? 'is-selected' : ''}" role="treeitem">
              <button type="button" class="ol-pick" data-ol-ws="section" title="Mở thuộc tính Lát ảnh nguồn CT / RGB (3)">
                <span class="ol-ic ol-ic-sec">${ICON_SECTION}</span>
                <span class="ol-name">Lát ảnh nguồn (1 mm)</span>
              </button>
              <span class="ol-cols"><span class="${state.sliceMode !== 'off' ? 'sio-tag' : 'sio-tag-muted'}">${escapeHtml(sliceBadge)}</span></span>
            </div>
          `);
        }
        if (sectionItems[3].match) {
          parts.push(`
            <div class="ol-row ol-d1" role="treeitem">
              <button type="button" class="ol-pick" data-ol-ws="endoscopy" title="Mở Nội soi Nhĩ phải để quan sát Mốc lát 1420 (4)">
                <span class="ol-ic ol-ic-pin">${ICON_PIN}</span>
                <span class="ol-name">Mốc lát 1420 (Nhĩ phải)</span>
              </button>
              <span class="ol-cols">
                ${renderEyeBtn(pinVisible, `data-ol-eye-pin="1"`, 'Vi-ghim mốc lát 1420')}
              </span>
            </div>
          `);
        }
      }
    }

    if (parts.length === 0) {
      parts.push(`<div class="ol-row"><span class="ol-empty">Không tìm thấy đối tượng khớp "${escapeHtml(searchInput.value)}".</span></div>`);
    }

    treeBody.innerHTML = parts.join('');

    // Wire events
    treeBody.querySelectorAll<HTMLButtonElement>('[data-ol-col]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const key = btn.dataset.olCol as CollectionKey;
        expanded[key] = !expanded[key];
        rerender();
      });
    });
    treeBody.querySelectorAll<HTMLButtonElement>('[data-ol-node]').forEach((btn) => {
      btn.addEventListener('click', () => actions.onSelectAnatomyNode(btn.dataset.olNode!));
    });
    treeBody.querySelectorAll<HTMLButtonElement>('[data-ol-eye-node]').forEach((btn) => {
      btn.addEventListener('click', () => actions.onToggleAnatomyNode(btn.dataset.olEyeNode!));
    });
    treeBody.querySelector<HTMLButtonElement>('[data-ol-eye-vessels]')?.addEventListener('click', () => {
      actions.onToggleVesselsGroup(!anyVesselVisible);
    });
    treeBody.querySelector<HTMLButtonElement>('#ol-add-spot')?.addEventListener('click', () => actions.onAddSpot());
    treeBody.querySelector<HTMLButtonElement>('#ol-preset-2')?.addEventListener('click', () => actions.onApplyTwoLightPreset());
    treeBody.querySelectorAll<HTMLButtonElement>('[data-ol-spot]').forEach((btn) => {
      btn.addEventListener('click', () => actions.onSelectSpot(btn.dataset.olSpot!));
    });
    treeBody.querySelectorAll<HTMLButtonElement>('[data-ol-shadow]').forEach((btn) => {
      btn.addEventListener('click', () => actions.onToggleSpotShadow(btn.dataset.olShadow!));
    });
    treeBody.querySelectorAll<HTMLButtonElement>('[data-ol-eye-spot]').forEach((btn) => {
      btn.addEventListener('click', () => actions.onToggleSpot(btn.dataset.olEyeSpot!));
    });
    treeBody.querySelector<HTMLButtonElement>('[data-ol-eye-floor]')?.addEventListener('click', () => {
      actions.onToggleLabFloor();
    });
    treeBody.querySelectorAll<HTMLButtonElement>('[data-ol-cam]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.olCam!;
        if (id === 'cam-lab') actions.onFocusLabCamera();
        else if (id === 'cam-endo' || id === 'cam-pip') actions.onActivateWorkspace('endoscopy');
      });
    });
    treeBody.querySelectorAll<HTMLButtonElement>('[data-ol-ws]').forEach((btn) => {
      btn.addEventListener('click', () => actions.onActivateWorkspace(btn.dataset.olWs as SioWorkspaceId));
    });
    treeBody.querySelector<HTMLButtonElement>('[data-ol-eye-stencil]')?.addEventListener('click', () => {
      actions.onToggleStencil();
    });
    treeBody.querySelector<HTMLButtonElement>('[data-ol-eye-pin]')?.addEventListener('click', () => {
      actions.onToggleLandmarkPin();
    });
  };

  return {
    render,
    focusSearch: () => searchInput.focus(),
  };
}
