import './style.css';
import { createSceneManager } from './scene/sceneManager';
import { mountSioWorkstation, type SioWorkstationController } from './ui/sioWorkstation';

const root = document.querySelector<HTMLDivElement>('#app');
if (!root) {
  throw new Error('Không tìm thấy phần tử #app.');
}

root.innerHTML = `
  <main class="app-shell is-sio-workstation">
    <header id="sio-topbar" class="sio-topbar" aria-label="Thanh không gian làm việc SIO Heart Lab"></header>
    <div class="workspace">
      <section class="viewport" aria-label="Khung nhìn mô hình 3D Tim SIO">
        <header id="vp-header" class="vp-header" aria-label="Thanh hiển thị khung nhìn 3D"></header>
        <nav id="sio-toolbox" class="sio-toolbox" aria-label="Công cụ thao tác trực tiếp trên 3D (T)"></nav>
        <div class="hover-tip" role="tooltip" hidden></div>
        <div id="sio-hud-pill" class="sio-hud-pill" aria-live="off"></div>
        <div id="sio-tech-drawer" class="sio-tech-drawer" hidden></div>
        <div id="sio-axis-triad" class="sio-axis-gizmo-host"></div>
        <div id="bl-measure-layer" class="bl-measure-layer" aria-hidden="true"></div>
        <div id="bl-split-curtain" class="bl-split-curtain" hidden>
          <span class="bl-split-tag bl-split-left" id="bl-split-left-lbl">Phong</span>
          <div class="bl-split-bar" id="bl-split-bar" title="Kéo ngang để so sánh 2 mô hình tô bóng A/B"></div>
          <div class="bl-split-tag bl-split-right">
            <select id="bl-split-right-sel" class="bl-split-sel" aria-label="Chọn shader bên phải so sánh A/B"></select>
          </div>
        </div>
        <div id="endo-pip-frame" class="endo-pip-frame" hidden>
          <div class="endo-pip-header">
            <span>Tổng quan Nhĩ phải (1:1)</span>
            <span id="endo-pip-badge" class="endo-pip-badge">—</span>
          </div>
          <div id="endo-pip-meta" class="endo-pip-footer"></div>
        </div>
        <div class="fma-card" aria-live="polite" hidden></div>
      </section>
      <div id="sio-dock-splitter" class="bl-splitter bl-splitter-v" role="separator" aria-orientation="vertical" title="Kéo để thay đổi bề rộng bảng phải · Nhấp đúp để đặt lại mặc định"></div>
      <aside id="sio-right-dock" class="sio-right-dock" aria-label="Cây cảnh và Thuộc tính"></aside>
    </div>
    <section id="sio-timeline" class="sio-timeline" aria-label="Thanh thời gian co bóp 3D động"></section>
    <footer class="disclaimer bl-statusbar" role="status" title="Nguyên mẫu Đồ họa Máy tính (Lighting Model & Rendering Model) sử dụng dữ liệu thể tích Visible Human Male SIO (CC BY 4.0) và trường chuyển vị minh họa CONRAD v1.1 phục vụ nghiên cứu học thuật; không thay thế chẩn đoán y khoa lâm sàng.">
      <span id="bl-status-keys" class="bl-sb-keys">[LMB] Xoay · [F] Khung · [H/Alt+H] Ẩn/Hiện · [/] Cô lập · [Z] Shader</span>
      <span class="bl-sb-mid">SIO VHM (CC BY 4.0) &amp; CONRAD v1.1 · <strong>Không</strong> thay thế chẩn đoán y khoa</span>
      <button type="button" id="bl-status-stats" class="bl-sb-stats" title="Bật/Tắt HUD Kỹ thuật chi tiết (F3)">— FPS · — Tris</button>
    </footer>
  </main>
`;

const shell = root.querySelector<HTMLElement>('.app-shell')!;
const viewport = root.querySelector<HTMLElement>('.viewport')!;
const tooltip = root.querySelector<HTMLElement>('.hover-tip')!;

let workstation: SioWorkstationController | null = null;
const sceneManager = createSceneManager(viewport, {
  onHover(label, x, y) {
    tooltip.hidden = !label;
    tooltip.textContent = label;
    if (label) {
      tooltip.style.left = Math.max(0, Math.min(x + 14, innerWidth - tooltip.offsetWidth - 8)) + 'px';
      tooltip.style.top = Math.max(0, Math.min(y + 14, innerHeight - tooltip.offsetHeight - 8)) + 'px';
    }
  },
  onSelect: (item) => workstation?.updateSelection(item),
  onStats: (stats) => workstation?.updateStats(stats),
  onAssetSource: (source) => workstation?.updateAssetSource(source),
  onEndoscopyChange: (state) => workstation?.updateEndoscopyState(state),
  onCardiacDynamicChange: (state) => workstation?.updateCardiacState(state),
  onMultiSpotChange: (state) => workstation?.updateMultiSpotState(state),
  onMeasureLabels: (labels) => workstation?.updateMeasureLabels(labels),
});

workstation = mountSioWorkstation(shell, viewport, sceneManager);
workstation.setActive(true);
void sceneManager.enterSioHeartLab();

window.addEventListener('beforeunload', sceneManager.dispose, { once: true });
