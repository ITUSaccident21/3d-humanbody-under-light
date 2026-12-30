import type { CardiacDynamicState } from '../scene/cardiacMotionField';

export interface TimelineBarActions {
  onTogglePlay(): void;
  onJumpStaticEd(): void;
  onJumpEs(): void;
  onSetBpm(bpm: number): void;
  onScrubPhase(phase01: number): void;
  onUnlock(): void;
}

export interface TimelineBarState {
  cardiac: CardiacDynamicState;
  lockedReason: 'none' | 'endoscopy' | 'slice' | 'reference';
  sliceModeLabel?: string;
}

export interface TimelineBarController {
  render(state: TimelineBarState): void;
}

/**
 * Blender 5.3.0-style Timeline Editor for the 10-phase CONRAD v1.1 cardiac cycle:
 * - Centered transport controls (ED 0%, Play/Pause, ES 40%) + BPM selector + phase readout
 * - Interactive 0%..100% ruler with 10-phase CONRAD ticks, amber ED/ES keyframe diamonds,
 *   and a directly draggable steel-blue Playhead pill & needle.
 */
export function createTimelineBar(host: HTMLElement, actions: TimelineBarActions): TimelineBarController {
  host.innerHTML = `
    <div class="bl-tl-active" id="sio-tl-active">
      <div class="bl-tl-head">
        <div class="bl-tl-left">
          <span class="bl-tl-title">Timeline · CONRAD 10 pha</span>
          <select id="tl-bpm" class="sio-select-compact" aria-label="Tốc độ nhịp tim minh họa" title="Tốc độ phát chu kỳ tim minh họa (nhịp/phút)">
            <option value="36">36 bpm</option>
            <option value="60" selected>60 bpm</option>
            <option value="90">90 bpm</option>
          </select>
        </div>
        <div class="bl-tl-transport">
          <button type="button" class="sio-btn" id="tl-ed" title="Về mốc tĩnh tham chiếu cuối tâm trương (0% ED)">|◀ ED 0%</button>
          <button type="button" class="sio-btn is-accent" id="tl-play" aria-pressed="false" title="Phát hoặc tạm dừng 3D động CONRAD (Space)">▶ Phát</button>
          <button type="button" class="sio-btn" id="tl-es" title="Nhảy tới mốc cuối tâm thu (40% ES)">ES 40% ▶|</button>
        </div>
        <div class="bl-tl-readout" id="tl-readout"><strong>0% ED</strong> · Tĩnh tham chiếu (0.0/10)</div>
      </div>
      <div class="bl-tl-ruler" id="bl-tl-ruler" role="slider" tabindex="0" aria-label="Thước tua 10 pha chu kỳ tim CONRAD" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0" title="Kéo trực tiếp Playhead trên thước để tua pha co bóp (0%–100%)">
        <div class="bl-tl-ticks" aria-hidden="true">
          ${Array.from({ length: 11 }, (_, i) => {
            const pct = i * 10;
            const isKey = pct === 0 || pct === 40;
            return `<span class="bl-tl-tick ${isKey ? 'is-key' : ''}" style="left:${pct}%"><i></i><em>${pct}%</em></span>`;
          }).join('')}
        </div>
        <button type="button" class="bl-tl-kf" data-kf="0" style="left:0%" title="Mốc cuối tâm trương (0% ED)"></button>
        <button type="button" class="bl-tl-kf" data-kf="0.4" style="left:40%" title="Mốc cuối tâm thu (40% ES)"></button>
        <div class="bl-tl-playhead" id="bl-tl-playhead" style="left:0%">
          <span class="bl-tl-pill" id="bl-tl-pill">0%</span>
          <span class="bl-tl-needle"></span>
        </div>
      </div>
    </div>
    <div class="sio-tl-locked" id="sio-tl-locked" hidden>
      <span class="sio-tl-lock-badge" id="sio-tl-lock-text">🔒 Đang giữ mốc tĩnh tham chiếu (0% · ED)</span>
      <button type="button" class="sio-btn is-accent" id="sio-tl-unlock">Quay về chế độ động</button>
    </div>
  `;

  const tlActive = host.querySelector<HTMLElement>('#sio-tl-active')!;
  const tlLocked = host.querySelector<HTMLElement>('#sio-tl-locked')!;
  const tlLockText = host.querySelector<HTMLElement>('#sio-tl-lock-text')!;
  const tlUnlockBtn = host.querySelector<HTMLButtonElement>('#sio-tl-unlock')!;
  const tlPlay = host.querySelector<HTMLButtonElement>('#tl-play')!;
  const tlEd = host.querySelector<HTMLButtonElement>('#tl-ed')!;
  const tlEs = host.querySelector<HTMLButtonElement>('#tl-es')!;
  const tlBpm = host.querySelector<HTMLSelectElement>('#tl-bpm')!;
  const tlReadout = host.querySelector<HTMLElement>('#tl-readout')!;
  const ruler = host.querySelector<HTMLElement>('#bl-tl-ruler')!;
  const playhead = host.querySelector<HTMLElement>('#bl-tl-playhead')!;
  const pill = host.querySelector<HTMLElement>('#bl-tl-pill')!;

  let loaded = false;
  let currentPhase = 0;

  tlPlay.addEventListener('click', () => actions.onTogglePlay());
  tlEd.addEventListener('click', () => actions.onJumpStaticEd());
  tlEs.addEventListener('click', () => actions.onJumpEs());
  tlBpm.addEventListener('change', () => actions.onSetBpm(Number(tlBpm.value)));
  tlUnlockBtn.addEventListener('click', () => actions.onUnlock());

  host.querySelectorAll<HTMLButtonElement>('.bl-tl-kf').forEach((kf) => {
    kf.addEventListener('pointerdown', (ev) => ev.stopPropagation());
    kf.addEventListener('click', () => {
      if (!loaded) return;
      const p = Number(kf.dataset.kf);
      if (p === 0) actions.onJumpStaticEd();
      else actions.onScrubPhase(p);
    });
  });

  const scrubFromClientX = (clientX: number) => {
    if (!loaded) return;
    const rect = ruler.getBoundingClientRect();
    const t = Math.max(0, Math.min(0.99, (clientX - rect.left) / Math.max(1, rect.width)));
    actions.onScrubPhase(Math.round(t * 100) / 100);
  };

  ruler.addEventListener('pointerdown', (ev) => {
    if (!loaded || ev.button !== 0) return;
    ev.preventDefault();
    ruler.setPointerCapture(ev.pointerId);
    scrubFromClientX(ev.clientX);

    const onMove = (me: PointerEvent) => scrubFromClientX(me.clientX);
    const onUp = (ue: PointerEvent) => {
      ruler.releasePointerCapture(ue.pointerId);
      ruler.removeEventListener('pointermove', onMove);
      ruler.removeEventListener('pointerup', onUp);
      ruler.removeEventListener('pointercancel', onUp);
    };
    ruler.addEventListener('pointermove', onMove);
    ruler.addEventListener('pointerup', onUp);
    ruler.addEventListener('pointercancel', onUp);
  });

  ruler.addEventListener('keydown', (ev) => {
    if (!loaded) return;
    const step = ev.shiftKey ? 0.1 : 0.02;
    if (ev.key === 'ArrowRight') {
      ev.preventDefault();
      actions.onScrubPhase(Math.min(0.99, currentPhase + step));
    } else if (ev.key === 'ArrowLeft') {
      ev.preventDefault();
      actions.onScrubPhase(Math.max(0, currentPhase - step));
    }
  });

  return {
    render(state) {
      const { cardiac, lockedReason, sliceModeLabel } = state;
      loaded = cardiac.loaded;
      currentPhase = cardiac.phase;
      const locked = lockedReason !== 'none';

      tlActive.hidden = locked;
      tlLocked.hidden = !locked;
      if (locked) {
        if (lockedReason === 'endoscopy') {
          tlLockText.textContent = '🔒 Nội soi GĐ 1 giữ trạng thái hình học tĩnh đã xác minh (0% · ED · chống xuyên thành ≥ 4.0 mm)';
          tlUnlockBtn.textContent = 'Thoát Nội soi → Lab';
        } else if (lockedReason === 'slice') {
          tlLockText.textContent = `🔒 Đang giữ mốc tĩnh tham chiếu (0% · ED) để đối chiếu lát ${sliceModeLabel ?? 'NGUỒN'} 1:1`;
          tlUnlockBtn.textContent = 'Tắt lát nguồn → 3D Động';
        } else {
          tlLockText.textContent = '🔒 Lưới Tham chiếu gốc (Reference · 1.81M tris) giữ trạng thái tĩnh nguyên vẹn';
          tlUnlockBtn.textContent = 'Chuyển Display → 3D Động';
        }
        return;
      }

      tlPlay.disabled = !cardiac.loaded;
      tlEs.disabled = !cardiac.loaded;
      tlPlay.setAttribute('aria-pressed', String(cardiac.playing));
      tlPlay.classList.toggle('is-accent', cardiac.playing);
      tlPlay.textContent = cardiac.playing ? '⏸ Tạm dừng' : '▶ Phát';
      tlEd.classList.toggle('is-accent', !cardiac.activeDeformation);
      tlEs.classList.toggle('is-accent', Math.abs(cardiac.phasePct - 40) < 2);

      const pct = Math.max(0, Math.min(99, Math.round(cardiac.phasePct)));
      playhead.style.left = `${pct}%`;
      pill.textContent = `${pct}%`;
      ruler.setAttribute('aria-valuenow', String(pct));
      ruler.classList.toggle('is-disabled', !cardiac.loaded);

      tlReadout.innerHTML = cardiac.activeDeformation
        ? `<strong>${pct}%</strong> · ${cardiac.phaseLabelVi} (${cardiac.conradPhaseIndex.toFixed(1)}/10)`
        : `<strong>0% ED</strong> · Tĩnh tham chiếu (0.0/10)`;
    },
  };
}
