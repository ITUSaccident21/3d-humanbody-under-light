import { LIGHTING_MODEL_REFERENCES } from '../config/lightingPresets';
import {
  M_PRESETS,
  N_PRESETS,
  T_PRESETS,
  complicationLabels,
  effectsFor,
  type Effects,
  type Tnm,
} from '../config/tnmPresets';
import { layerIds, type LayerId } from '../scene/layers/shapes';
import {
  CAMERA_PRESETS,
  type CameraPresetId,
  type RenderStats,
  type SceneManager,
  type SelectedAnatomyItem,
} from '../scene/sceneManager';
import { modes, type Mode } from '../shaders/lightingShaders';

const LAYER_LABELS: Record<LayerId, string> = {
  L1: 'Hệ cơ & Vỏ cơ thể (X-Ray)',
  L2: 'Khung xương toàn thân',
  L3: 'Cơ quan nội tạng',
  L4: 'Mạch máu & Thần kinh',
  L5: 'Khối u & Di căn',
};

const SHADER_CITATIONS: Record<Mode, string> = {
  Wireframe: 'Khung lưới đa giác cơ sở',
  Flat: 'Pháp tuyến mặt phẳng (dFdx × dFdy)',
  Gouraud: `${LIGHTING_MODEL_REFERENCES.gouraud} Nội suy màu tại đỉnh (Vertex Shader)`,
  Phong: `${LIGHTING_MODEL_REFERENCES.phong} Nội suy pháp tuyến từng điểm ảnh`,
  'Blinn-Phong': `${LIGHTING_MODEL_REFERENCES.blinnPhong} Vector nửa đường H = normalize(L + V)`,
  'Blinn-Phong + SSS': `${LIGHTING_MODEL_REFERENCES.blinnPhong} + ${LIGHTING_MODEL_REFERENCES.subsurfaceScattering} Tán xạ dưới bề mặt mô mềm`,
  'Fresnel X-Ray': `${LIGHTING_MODEL_REFERENCES.fresnel} / ${LIGHTING_MODEL_REFERENCES.medicalDepthPerception} Độ mờ viền Silhouette X-Ray`,
};

export interface ControlPanelController {
  updateSelection(item: SelectedAnatomyItem | null): void;
  updateStats(stats: RenderStats): void;
  updateAssetSource(sourceLabel: string): void;
}

export function createAppLayout(root: HTMLElement): {
  tooltip: HTMLElement;
  viewport: HTMLElement;
  panelHost: HTMLElement;
  hudHost: HTMLElement;
  cardHost: HTMLElement;
} {
  root.innerHTML = `
    <main class="app-shell">
      <header class="app-header">
        <button id="drawer-toggle" class="secondary-btn" aria-controls="atlas-drawer" aria-expanded="true">Thu gọn</button>
        <h1>Atlas giải phẫu <span>/ Tuyến giáp</span></h1>
      </header>

      <div class="workspace">
        <aside id="atlas-drawer" class="control-panel" aria-label="Bảng điều khiển 4 nhóm"></aside>
        <section class="viewport" aria-label="Khung nhìn mô hình 3D">
          <div class="hover-tip" role="tooltip" hidden></div>
          <button class="secondary-btn export-btn" type="button">Chụp ảnh (PNG)</button>
          <div class="stats-hud" aria-live="off"></div>
          <div class="fma-card" aria-live="polite"></div>
        </section>
      </div>

      <footer class="disclaimer">
        Nguyên mẫu trực quan hóa Đồ họa Máy tính và giải phẫu 3D phục vụ nghiên cứu học thuật &amp; giáo dục
        (dữ liệu tham chiếu FMA / BodyParts3D / AJCC 8th TNM); <strong>không</strong> thay thế chẩn đoán hoặc tư vấn y khoa lâm sàng.
      </footer>
    </main>
  `;

  const viewport = root.querySelector<HTMLElement>('.viewport');
  const panelHost = root.querySelector<HTMLElement>('.control-panel');
  const hudHost = root.querySelector<HTMLElement>('.stats-hud');
  const cardHost = root.querySelector<HTMLElement>('.fma-card');

  if (!viewport || !panelHost || !hudHost || !cardHost) {
    throw new Error('Không thể khởi tạo bố cục giao diện M5.');
  }

  const toggle=root.querySelector<HTMLButtonElement>('#drawer-toggle')!;
  const drawer=(open:boolean)=>{
    panelHost.inert=!open;
    panelHost.classList.toggle('closed',!open);
    toggle.setAttribute('aria-expanded',String(open));
    toggle.textContent=open?'Thu gọn':'Điều khiển';
  };
  drawer(innerWidth>=760);
  toggle.onclick=()=>drawer(panelHost.inert);
  return { viewport, panelHost, hudHost, cardHost, tooltip:root.querySelector<HTMLElement>('.hover-tip')! };
}

export function mountControlPanel(
  panelHost: HTMLElement,
  hudHost: HTMLElement,
  cardHost: HTMLElement,
  sceneManager: SceneManager,
): ControlPanelController {
  let currentShader: Mode = 'Phong';
  let isDynamic = false;
  let assetSource = 'Procedural (MVP)';
  let lastStats: RenderStats = { fps: 0, triangles: 0, drawCalls: 0 };
  const tnm: Tnm = { t: 'T1a', n: 'N0', m: 'M0' };
  const flags: Effects = effectsFor(tnm);

  const tabs=['Chiếu sáng','Lớp & Cắt','TNM & Bệnh','Camera'];
  panelHost.innerHTML = `
    <nav class="atlas-tabs" aria-label="Nhóm điều khiển">${tabs.map((name,i)=>`<button type="button" aria-pressed="${i===0}">${name}</button>`).join('')}</nav>
    <section class="panel-group">
      <h2>Mô hình Chiếu sáng &amp; Đèn</h2>
      <label class="field-stack">
        <span>Chế độ kết xuất / tô bóng (GLSL)</span>
        <select id="shader-select">
          ${modes.map((mode) => `<option value="${mode}" ${mode === currentShader ? 'selected' : ''}>${mode}</option>`).join('')}
        </select>
      </label>
      <p class="cite-note" id="shader-cite">${SHADER_CITATIONS[currentShader]}</p>
      <div class="check-list">
        ${[
          'Đèn phẫu thuật (Directional)',
          'Đèn nội soi gắn Camera (Spot)',
          'Đèn điểm quỹ đạo (Point)',
        ]
          .map(
            (label, idx) =>
              `<label class="check-row"><input class="light-toggle" data-light="${idx}" type="checkbox" checked> <span>${label}</span></label>`,
          )
          .join('')}
      </div>
    </section>

    <section class="panel-group">
      <h2>Năm Lớp Giải phẫu &amp; Mặt cắt</h2>
      <div class="layer-list">
        ${layerIds
          .map((id, index) => {
            const initialOpacity = index === 0 ? 0.35 : 1;
            return `
              <div class="layer-item">
                <div class="layer-top">
                  <label class="check-row">
                    <input type="checkbox" id="show-${id}" checked>
                    <span><strong>${id}</strong> · ${LAYER_LABELS[id]}</span>
                  </label>
                  <output id="opacity-val-${id}">${Math.round(initialOpacity * 100)}%</output>
                </div>
                <input type="range" id="opacity-${id}" aria-label="Độ mờ đục ${id}" min="0" max="1" step="0.01" value="${initialOpacity}">
              </div>
            `;
          })
          .join('')}
      </div>

      <div class="clip-box">
        <div class="clip-header">
          <label for="clip-axis">Mặt cắt giải phẫu [VIO04]</label>
          <select id="clip-axis">
            <option value="off">Tắt</option>
            <option value="X">Trục X (Đứng dọc)</option>
            <option value="Y">Trục Y (Cắt ngang)</option>
            <option value="Z">Trục Z (Đứng ngang)</option>
          </select>
        </div>
        <div class="clip-slider-row">
          <input id="clip-offset" type="range" aria-label="Vị trí mặt cắt (m)" min="-0.87" max="0.87" step="0.002" value="0.54" disabled>
          <output id="clip-val">Tắt</output>
        </div>
        <label><input id="keep-tumor" type="checkbox"> Giữ nguyên khối u L5 trên mặt cắt</label>
        <button type="button" class="secondary-btn" id="clip-thyroid-preset">Cắt ngang tuyến giáp (Y = +0.54m)</button>
      </div>
    </section>

    <section class="panel-group">
      <h2>Ung thư Tuyến giáp · AJCC 8th</h2>
      <div class="stage-groups">${[T_PRESETS,N_PRESETS,M_PRESETS].map((list,i)=>`<fieldset>
        <legend>${['Khối u','Hạch vùng','Di căn xa'][i]}</legend>
        ${list.map((p,j)=>`<label><input type="radio" name="stage-${i}" value="${p.code}" ${j===0?'checked':''}><span>${p.code}</span></label>`).join('')}
      </fieldset>`).join('')}</div>
      <div class="tnm-summary" id="tnm-summary"></div>

      <p class="sub-heading">5 Biến chứng giải phẫu [AMI17]</p>
      <div class="check-list">
        ${(Object.entries(complicationLabels) as [keyof Effects, string][])
          .map(
            ([key, label]) =>
              `<label class="check-row"><input id="comp-${key}" data-comp="${key}" type="checkbox"> <span>${label}</span></label>`,
          )
          .join('')}
      </div>
    </section>

    <section class="panel-group">
      <h2>Chế độ Tĩnh / Động &amp; Camera</h2>
      <button type="button" id="motion-toggle" class="mode-btn" aria-pressed="false">
        Trạng thái: 3D Tĩnh (Bấm để bật 3D Động)
      </button>
      <div class="camera-grid" role="group" aria-label="Góc nhìn camera">
        ${(Object.entries(CAMERA_PRESETS) as [CameraPresetId, (typeof CAMERA_PRESETS)[CameraPresetId]][])
          .map(
            ([id, preset], idx) =>
              `<button type="button" class="cam-btn ${idx === 0 ? 'is-active' : ''}" data-cam="${id}">${preset.label}</button>`,
          )
          .join('')}
      </div>
    </section>
  `;

  const groups=panelHost.querySelectorAll<HTMLElement>('.panel-group');
  const buttons=panelHost.querySelectorAll<HTMLButtonElement>('.atlas-tabs button');
  const activate=(index:number)=>{
    groups.forEach((group,i)=>group.hidden=i!==index);
    buttons.forEach((button,i)=>button.setAttribute('aria-pressed',String(i===index)));
  };
  buttons.forEach((button,i)=>button.onclick=()=>activate(i));
  activate(0);
  const exportButton=hudHost.parentElement!.querySelector<HTMLButtonElement>('.export-btn')!;
  exportButton.onclick=async()=>{
    const date=new Date();
    const day=[date.getFullYear(),String(date.getMonth()+1).padStart(2,'0'),String(date.getDate()).padStart(2,'0')].join('');
    const filename=currentShader.replaceAll(' ','-')+'_'+tnm.t+tnm.n+tnm.m+'_'+day+'.png';
    const blob=await sceneManager.capturePng();
    const url=URL.createObjectURL(blob);
    const link=document.createElement('a');
    link.href=url; link.download=filename; link.click();
    setTimeout(()=>URL.revokeObjectURL(url),10000);
  };

  // HUD Thực nghiệm (FPS / Triangles / Draw calls / Nguồn lưới)
  const renderHud = (stats: RenderStats) => {
    lastStats = stats;
    hudHost.innerHTML = `
      <div class="hud-item"><span>FPS</span><strong>${stats.fps}</strong></div>
      <div class="hud-item"><span>Triangles</span><strong>${stats.triangles.toLocaleString('en-US')}</strong></div>
      <div class="hud-item"><span>Draw calls</span><strong>${stats.drawCalls}</strong></div>
      <div class="hud-item"><span>Shader</span><strong>${currentShader}</strong></div>
      <div class="hud-item"><span>Cảnh</span><strong>${isDynamic ? '3D Động' : '3D Tĩnh'}</strong></div>
      <div class="hud-item"><span>Lưới</span><strong>${assetSource}</strong></div>
    `;
  };
  renderHud(lastStats);

  // Thẻ thông tin FMA & Bệnh lý
  const renderCard = (item: SelectedAnatomyItem | null) => {
    if (!item) {
      cardHost.innerHTML = `
        <p class="card-hint">
          Click chuột vào bất kỳ cơ quan hoặc tổn thương trên mô hình 3D để tra cứu <strong>tên giải phẫu, mã FMA</strong> và cơ chế bệnh lý.
        </p>
      `;
      return;
    }

    const badgeClass = item.isPathology ? 'card-badge is-pathology' : 'card-badge';
    const badgeText = item.isPathology
      ? `${item.layerId} · Tổn thương bệnh lý`
      : `${item.layerId} · Cấu trúc giải phẫu`;
    const fmaDisplay = item.fmaId
      ? `Mã FMA: <code>${item.fmaId}</code>`
      : item.siteFmaId
        ? `Cơ quan đích: <code>${item.siteFmaId}</code>`
        : 'Phân loại: <code>Hạch vùng / Tuần hoàn (AJCC 8th)</code>';

    cardHost.innerHTML = `
      <div class="card-top">
        <span class="${badgeClass}">${badgeText}</span>
        <button type="button" class="card-close" id="clear-selection" aria-label="Bỏ chọn">× Bỏ chọn</button>
      </div>
      <h3 class="card-title">${item.nameVi}</h3>
      <p class="card-subtitle">${item.nameEn} · ${fmaDisplay}</p>
      <p class="card-desc">${item.descriptionVi}</p>
    `;

    cardHost.querySelector<HTMLButtonElement>('#clear-selection')?.addEventListener('click', () => {
      sceneManager.clearSelection();
    });
  };
  renderCard(null);

  // 1. Shader & Lights wiring
  const shaderSelect = panelHost.querySelector<HTMLSelectElement>('#shader-select')!;
  const shaderCite = panelHost.querySelector<HTMLElement>('#shader-cite')!;
  shaderSelect.addEventListener('change', () => {
    currentShader = shaderSelect.value as Mode;
    shaderCite.textContent = SHADER_CITATIONS[currentShader];
    sceneManager.setMode(currentShader);
  });

  panelHost.querySelectorAll<HTMLInputElement>('.light-toggle').forEach((input) => {
    input.addEventListener('change', () => {
      const idx = Number(input.dataset.light);
      sceneManager.setLight(idx, input.checked);
    });
  });

  // 2. Layers & Clipping Plane wiring
  for (const id of layerIds) {
    const showInput = panelHost.querySelector<HTMLInputElement>(`#show-${id}`)!;
    const opacityInput = panelHost.querySelector<HTMLInputElement>(`#opacity-${id}`)!;
    const opacityOut = panelHost.querySelector<HTMLOutputElement>(`#opacity-val-${id}`)!;

    showInput.addEventListener('change', () => {
      sceneManager.setVisible(id, showInput.checked);
    });
    opacityInput.addEventListener('input', () => {
      const val = opacityInput.valueAsNumber;
      opacityOut.textContent = `${Math.round(val * 100)}%`;
      sceneManager.setOpacity(id, val);
    });
  }

  const clipAxis = panelHost.querySelector<HTMLSelectElement>('#clip-axis')!;
  const clipOffset = panelHost.querySelector<HTMLInputElement>('#clip-offset')!;
  const clipVal = panelHost.querySelector<HTMLOutputElement>('#clip-val')!;
  const clipPresetBtn = panelHost.querySelector<HTMLButtonElement>('#clip-thyroid-preset')!;

  const keepTumor=panelHost.querySelector<HTMLInputElement>('#keep-tumor')!;
  keepTumor.onchange=()=>sceneManager.preserveTumor(keepTumor.checked);
  const syncClip = () => {
    const enabled = clipAxis.value !== 'off';
    clipOffset.disabled = !enabled;
    const offset = clipOffset.valueAsNumber;
    clipVal.textContent = enabled ? `${offset >= 0 ? '+' : ''}${offset.toFixed(2)}m` : 'Tắt';
    sceneManager.setClip(clipAxis.value, offset);
  };
  clipAxis.addEventListener('change', syncClip);
  clipOffset.addEventListener('input', syncClip);
  clipPresetBtn.addEventListener('click', () => {
    clipAxis.value = 'Y';
    clipOffset.value = '0.54';
    syncClip();
    sceneManager.viewThyroidSection();
    panelHost.querySelectorAll<HTMLButtonElement>('.cam-btn').forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.cam === 'neckThyroid');
    });
  });

  // 3. TNM & 5 Complications wiring
  const selectedStage=(i:number)=>panelHost.querySelector<HTMLInputElement>(`input[name="stage-${i}"]:checked`)!.value;
  const tnmSummary = panelHost.querySelector<HTMLElement>('#tnm-summary')!;
  const effectKeys = Object.keys(complicationLabels) as (keyof Effects)[];

  const updateTnmSummary = () => {
    const tInfo = T_PRESETS.find((p) => p.code === tnm.t)?.descriptionVi ?? '';
    const nInfo = N_PRESETS.find((p) => p.code === tnm.n)?.descriptionVi ?? '';
    const mInfo = M_PRESETS.find((p) => p.code === tnm.m)?.descriptionVi ?? '';
    tnmSummary.innerHTML = `
      <div><strong>${tnm.t}:</strong> ${tInfo}</div>
      <div><strong>${tnm.n}:</strong> ${nInfo}</div>
      <div><strong>${tnm.m}:</strong> ${mInfo}</div>
    `;
  };
  updateTnmSummary();

  const onStageChange = () => {
    const next: Tnm = {
      t: selectedStage(0) as Tnm['t'],
      n: selectedStage(1) as Tnm['n'],
      m: selectedStage(2) as Tnm['m'],
    };
    const defaults = effectsFor(next);
    for (const key of effectKeys) {
      const changed =
        key === 'distantMetastasis'
          ? next.m !== tnm.m
          : key === 'lymphNodeMetastasis'
            ? next.n !== tnm.n
            : next.t !== tnm.t;
      if (changed) flags[key] = defaults[key];
      const checkbox = panelHost.querySelector<HTMLInputElement>(`#comp-${key}`);
      if (checkbox) checkbox.checked = flags[key];
    }
    Object.assign(tnm, next);
    updateTnmSummary();
    sceneManager.setDisease(tnm, flags);
  };
  panelHost.querySelectorAll('.stage-groups input').forEach(input=>input.addEventListener('change',onStageChange));

  for (const key of effectKeys) {
    const checkbox = panelHost.querySelector<HTMLInputElement>(`#comp-${key}`)!;
    checkbox.checked = flags[key];
    checkbox.addEventListener('change', () => {
      flags[key] = checkbox.checked;
      sceneManager.setDisease(tnm, flags);
    });
  }

  // 4. Static / Dynamic & Camera Presets wiring
  const motionBtn = panelHost.querySelector<HTMLButtonElement>('#motion-toggle')!;
  motionBtn.addEventListener('click', () => {
    isDynamic = !isDynamic;
    motionBtn.setAttribute('aria-pressed', String(isDynamic));
    motionBtn.classList.toggle('is-active', isDynamic);
    motionBtn.textContent = isDynamic
      ? 'Trạng thái: 3D Động (Nhịp thở, Tim đập & Dòng M1)'
      : 'Trạng thái: 3D Tĩnh (Bấm để bật 3D Động)';
    sceneManager.setDynamic(isDynamic);
  });

  panelHost.querySelectorAll<HTMLButtonElement>('.cam-btn').forEach((button) => {
    button.addEventListener('click', () => {
      const presetId = button.dataset.cam as CameraPresetId;
      sceneManager.setCameraPreset(presetId);
      panelHost.querySelectorAll<HTMLButtonElement>('.cam-btn').forEach((item) => item.classList.remove('is-active'));
      button.classList.add('is-active');
    });
  });

  return {
    updateSelection: renderCard,
    updateStats: renderHud,
    updateAssetSource(sourceLabel: string) {
      assetSource = sourceLabel;
      renderHud(lastStats);
    },
  };
}
