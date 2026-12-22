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
      <nav id="sio-toolbox" class="sio-toolbox" aria-label="Công cụ nhanh"></nav>
      <section class="viewport" aria-label="Khung nhìn mô hình 3D Tim SIO">
        <div class="hover-tip" role="tooltip" hidden></div>
        <div id="sio-hud-pill" class="sio-hud-pill" aria-live="off"></div>
        <div id="sio-tech-drawer" class="sio-tech-drawer" hidden></div>
        <div id="sio-axis-triad" class="sio-axis-triad" aria-hidden="true">
          <span class="ax-x">X+ Trái</span>
          <span class="ax-y">Y+ Trên</span>
          <span class="ax-z">Z+ Trước</span>
        </div>
        <div id="endo-pip-frame" class="endo-pip-frame" hidden>
          <div class="endo-pip-head">
            <span>Tổng quan Nhĩ phải (1:1)</span>
            <span id="endo-pip-badge" class="endo-pip-badge">—</span>
          </div>
          <div id="endo-pip-meta" class="endo-pip-meta"></div>
        </div>
        <div class="fma-card" aria-live="polite" hidden></div>
      </section>
      <aside id="sio-right-dock" class="sio-right-dock" aria-label="Cây cảnh và Thuộc tính"></aside>
    </div>
    <section id="sio-timeline" class="sio-timeline" aria-label="Thanh thời gian co bóp 3D động"></section>
    <footer class="disclaimer">
      Nguyên mẫu Đồ họa Máy tính (Lighting Model &amp; Rendering Model) sử dụng dữ liệu thể tích Visible Human Male SIO (CC BY 4.0) và trường chuyển vị minh họa CONRAD v1.1 phục vụ nghiên cứu học thuật; <strong>không</strong> thay thế chẩn đoán y khoa lâm sàng.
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
});

workstation = mountSioWorkstation(shell, viewport, sceneManager);
workstation.setActive(true);
void sceneManager.enterSioHeartLab();

window.addEventListener('beforeunload', sceneManager.dispose, { once: true });
