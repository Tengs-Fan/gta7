// The "LOADING SAINT-AZUR" screen with a determinate bar that follows the asset preload. The same screen stands over the
// game while a change of quality has its shaders built.

export function loadingMarkup(title = 'LOADING SAINT-AZUR'): string {
  return `<div class="loading"><div>${title}<div class="bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0" data-progress="0"><i style="width:0%;display:block;height:100%;background:#ff4fa3"></i></div><div class="note"></div></div></div>`;
}

/** Says under the bar why it takes so long. Once is enough. */
export function setLoadingNote(ui: ParentNode, text: string): void {
  const note = ui.querySelector<HTMLElement>('.loading .note');
  if (note && note.textContent !== text) note.textContent = text;
}

/** Moves the bar to `fraction` (0..1). Does nothing once the loading screen is gone. */
export function setLoadingProgress(ui: ParentNode, fraction: number): void {
  const bar = ui.querySelector<HTMLElement>('.loading .bar');
  const fill = bar?.querySelector<HTMLElement>('i');
  if (!bar || !fill) return;
  const pct = Math.round(Math.min(1, Math.max(0, fraction)) * 1000) / 10;
  fill.style.width = `${pct}%`;
  bar.setAttribute('aria-valuenow', String(Math.round(pct)));
  bar.dataset.progress = String(pct);
}
