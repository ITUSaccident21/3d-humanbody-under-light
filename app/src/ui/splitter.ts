/**
 * Blender-style Area Splitters (pure Vanilla TS, zero dependencies).
 * Allows smooth pointer-drag resizing of:
 * - Vertical divider: Viewport <-> Right Dock width (--bl-dock-w, 240px..440px, dblclick resets)
 * - Horizontal divider: Outliner <-> Properties height (--bl-outliner-pct, 22%..65%, dblclick resets)
 */
export function attachAreaSplitters(
  shell: HTMLElement,
  dockSplitter: HTMLElement,
  rightDock: HTMLElement,
  paneSplitter: HTMLElement,
): void {
  // 1. Vertical splitter: resize Right Dock width
  dockSplitter.addEventListener('pointerdown', (ev) => {
    if (ev.button !== 0 || shell.classList.contains('is-dock-collapsed')) return;
    ev.preventDefault();
    dockSplitter.setPointerCapture(ev.pointerId);
    dockSplitter.classList.add('is-dragging');
    const startX = ev.clientX;
    const startW = rightDock.getBoundingClientRect().width || 304;

    const onMove = (me: PointerEvent) => {
      const nextW = Math.round(Math.max(240, Math.min(440, startW - (me.clientX - startX))));
      shell.style.setProperty('--bl-dock-w', `${nextW}px`);
    };
    const onUp = (ue: PointerEvent) => {
      dockSplitter.releasePointerCapture(ue.pointerId);
      dockSplitter.classList.remove('is-dragging');
      dockSplitter.removeEventListener('pointermove', onMove);
      dockSplitter.removeEventListener('pointerup', onUp);
      dockSplitter.removeEventListener('pointercancel', onUp);
    };
    dockSplitter.addEventListener('pointermove', onMove);
    dockSplitter.addEventListener('pointerup', onUp);
    dockSplitter.addEventListener('pointercancel', onUp);
  });

  dockSplitter.addEventListener('dblclick', () => {
    shell.style.removeProperty('--bl-dock-w');
  });

  // 2. Horizontal splitter: resize Outliner vs Properties ratio inside Right Dock
  paneSplitter.addEventListener('pointerdown', (ev) => {
    if (ev.button !== 0) return;
    ev.preventDefault();
    paneSplitter.setPointerCapture(ev.pointerId);
    paneSplitter.classList.add('is-dragging');
    const dockRect = rightDock.getBoundingClientRect();

    const onMove = (me: PointerEvent) => {
      const relY = me.clientY - dockRect.top;
      const pct = Math.round(Math.max(22, Math.min(65, (relY / Math.max(1, dockRect.height)) * 100)));
      rightDock.style.setProperty('--bl-outliner-pct', `${pct}%`);
    };
    const onUp = (ue: PointerEvent) => {
      paneSplitter.releasePointerCapture(ue.pointerId);
      paneSplitter.classList.remove('is-dragging');
      paneSplitter.removeEventListener('pointermove', onMove);
      paneSplitter.removeEventListener('pointerup', onUp);
      paneSplitter.removeEventListener('pointercancel', onUp);
    };
    paneSplitter.addEventListener('pointermove', onMove);
    paneSplitter.addEventListener('pointerup', onUp);
    paneSplitter.addEventListener('pointercancel', onUp);
  });

  paneSplitter.addEventListener('dblclick', () => {
    rightDock.style.removeProperty('--bl-outliner-pct');
  });
}
