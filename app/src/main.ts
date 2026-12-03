import './style.css';
import { createSceneManager } from './scene/sceneManager';
import { createAppLayout, mountControlPanel, type ControlPanelController } from './ui/controlPanel';

const root = document.querySelector<HTMLDivElement>('#app');
if (!root) {
  throw new Error('Không tìm thấy phần tử #app.');
}

const { viewport, panelHost, hudHost, cardHost, tooltip } = createAppLayout(root);

let panel: ControlPanelController | null = null;
const sceneManager = createSceneManager(viewport, {
  onHover(label,x,y) {
    tooltip.hidden=!label;
    tooltip.textContent=label;
    if(label) {
      tooltip.style.left=Math.max(0,Math.min(x+14,innerWidth-tooltip.offsetWidth-8))+'px';
      tooltip.style.top=Math.max(0,Math.min(y+14,innerHeight-tooltip.offsetHeight-8))+'px';
    }
  },
  onSelect: (item) => panel?.updateSelection(item),
  onStats: (stats) => panel?.updateStats(stats),
  onAssetSource: (source) => panel?.updateAssetSource(source),
});

panel = mountControlPanel(panelHost, hudHost, cardHost, sceneManager);

window.addEventListener('beforeunload', sceneManager.dispose, { once: true });
