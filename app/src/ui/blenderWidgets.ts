/**
 * Blender 5.3.0-style Scrubbable Number-Bar widget (pure Vanilla TS, zero dependencies).
 * Enhances native `<input type="range">` elements wrapped in `.bl-num-field` into:
 * - Inline proportional filled progress bar (`#4772b3` on `#545454`)
 * - Horizontal pointer drag to scrub (`Shift` = 0.15x fine precision)
 * - Single click to type exact numeric values (Enter to commit, Esc to cancel)
 */

export interface ScrubBarController {
  syncAll(): void;
}

interface BoundScrub {
  input: HTMLInputElement;
  track: HTMLElement;
  fill: HTMLElement;
  valEl: HTMLElement;
  unit: string;
  decimals: number;
  displayScale: number;
  showSign: boolean;
}

function formatScrubValue(raw: number, unit: string, decimals: number, scale: number, showSign: boolean): string {
  const scaled = raw * scale;
  const fixed = scaled.toFixed(decimals);
  const sign = showSign && scaled > 0 ? '+' : '';
  const spacer = unit === '%' || unit === '°' || unit === '' ? '' : ' ';
  return `${sign}${fixed}${spacer}${unit}`;
}

function clampToStep(val: number, min: number, max: number, step: number): number {
  const clamped = Math.min(max, Math.max(min, val));
  if (!Number.isFinite(step) || step <= 0) return clamped;
  const snapped = Math.round((clamped - min) / step) * step + min;
  return Math.min(max, Math.max(min, Number(snapped.toFixed(6))));
}

export function enhanceScrubBars(root: HTMLElement): ScrubBarController {
  const bound: BoundScrub[] = [];

  const updateOne = (item: BoundScrub) => {
    const min = Number(item.input.min || '0');
    const max = Number(item.input.max || '1');
    const val = Number(item.input.value || '0');
    const pct = max > min ? Math.max(0, Math.min(100, ((val - min) / (max - min)) * 100)) : 0;
    item.fill.style.width = `${pct.toFixed(2)}%`;
    item.track.classList.toggle('is-disabled', item.input.disabled);
    item.valEl.textContent = item.input.disabled
      ? 'Tắt'
      : formatScrubValue(val, item.unit, item.decimals, item.displayScale, item.showSign);
  };

  root.querySelectorAll<HTMLElement>('.bl-num-field').forEach((field) => {
    const input = field.querySelector<HTMLInputElement>('input[type="range"]');
    if (!input || field.dataset.blEnhanced === '1') return;
    field.dataset.blEnhanced = '1';

    const labelText = field.dataset.label ?? '';
    const unit = field.dataset.unit ?? '';
    const decimals = Number(field.dataset.decimals ?? '2');
    const displayScale = Number(field.dataset.scale ?? '1');
    const showSign = field.dataset.sign === '1';

    input.classList.add('bl-num-native');
    input.tabIndex = -1;

    const labelEl = document.createElement('span');
    labelEl.className = 'bl-num-label';
    labelEl.textContent = labelText;
    labelEl.title = `${labelText} — Kéo ngang để chỉnh (giữ Shift để chỉnh mịn), nhấp để gõ số trực tiếp`;

    const track = document.createElement('div');
    track.className = 'bl-num-track';
    track.tabIndex = 0;
    track.setAttribute('role', 'slider');
    track.setAttribute('aria-label', labelText);
    track.title = `Kéo ngang để chỉnh (Shift: mịn) · Nhấp để nhập số chính xác`;

    const fill = document.createElement('div');
    fill.className = 'bl-num-fill';

    const valEl = document.createElement('span');
    valEl.className = 'bl-num-val';

    track.append(fill, valEl);
    field.prepend(labelEl, track);

    const entry: BoundScrub = { input, track, fill, valEl, unit, decimals, displayScale, showSign };
    bound.push(entry);
    updateOne(entry);

    input.addEventListener('input', () => updateOne(entry));
    input.addEventListener('change', () => updateOne(entry));

    const emitValue = (nextRaw: number) => {
      const min = Number(input.min || '0');
      const max = Number(input.max || '1');
      const step = Number(input.step || '0.01');
      const snapped = clampToStep(nextRaw, min, max, step);
      if (String(snapped) === input.value) return;
      input.value = String(snapped);
      updateOne(entry);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    };

    const openDirectEdit = () => {
      if (input.disabled || track.querySelector('.bl-num-edit')) return;
      const editor = document.createElement('input');
      editor.type = 'text';
      editor.className = 'bl-num-edit';
      editor.value = (Number(input.value) * displayScale).toFixed(decimals);
      track.classList.add('is-editing');
      track.append(editor);
      editor.focus();
      editor.select();

      let finished = false;
      const close = (commit: boolean) => {
        if (finished) return;
        finished = true;
        if (commit) {
          const parsed = Number(editor.value.replace(',', '.').replace(/[^0-9.+-]/g, ''));
          if (Number.isFinite(parsed)) {
            emitValue(parsed / displayScale);
          }
        }
        editor.remove();
        track.classList.remove('is-editing');
      };

      editor.addEventListener('keydown', (ev) => {
        if (ev.key === 'Enter') {
          ev.preventDefault();
          close(true);
        } else if (ev.key === 'Escape') {
          ev.preventDefault();
          close(false);
        }
      });
      editor.addEventListener('blur', () => close(true));
    };

    // Pointer drag-to-scrub vs click-to-type
    track.addEventListener('pointerdown', (ev) => {
      if (input.disabled || ev.button !== 0 || track.classList.contains('is-editing')) return;
      ev.preventDefault();
      track.setPointerCapture(ev.pointerId);
      const startX = ev.clientX;
      const startVal = Number(input.value || '0');
      const min = Number(input.min || '0');
      const max = Number(input.max || '1');
      const span = Math.max(1e-6, max - min);
      let dragged = false;

      const onMove = (me: PointerEvent) => {
        const dx = me.clientX - startX;
        if (!dragged && Math.abs(dx) < 3) return;
        dragged = true;
        track.classList.add('is-dragging');
        const sensitivity = me.shiftKey ? 0.15 : 1.0;
        const delta = (dx / Math.max(120, track.clientWidth)) * span * sensitivity;
        emitValue(startVal + delta);
      };

      const onUp = (ue: PointerEvent) => {
        track.releasePointerCapture(ue.pointerId);
        track.classList.remove('is-dragging');
        track.removeEventListener('pointermove', onMove);
        track.removeEventListener('pointerup', onUp);
        track.removeEventListener('pointercancel', onUp);
        if (!dragged) openDirectEdit();
      };

      track.addEventListener('pointermove', onMove);
      track.addEventListener('pointerup', onUp);
      track.addEventListener('pointercancel', onUp);
    });

    // Keyboard accessibility on focused scrub bar
    track.addEventListener('keydown', (ev) => {
      if (input.disabled || track.classList.contains('is-editing')) return;
      const step = Number(input.step || '0.01');
      const mult = ev.shiftKey ? 10 : 1;
      if (ev.key === 'ArrowRight' || ev.key === 'ArrowUp') {
        ev.preventDefault();
        emitValue(Number(input.value) + step * mult);
      } else if (ev.key === 'ArrowLeft' || ev.key === 'ArrowDown') {
        ev.preventDefault();
        emitValue(Number(input.value) - step * mult);
      } else if (ev.key === 'Enter') {
        ev.preventDefault();
        openDirectEdit();
      }
    });
  });

  return {
    syncAll: () => {
      for (const item of bound) updateOne(item);
    },
  };
}
