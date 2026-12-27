// The first screen lives in index.html so it paints during the script download.
// Changing quality in-game only needs the smaller graphics progress bar.
export function loadingMarkup(title: string): string {
  return `<div class="loading"><div>${title}<div class="bar" role="progressbar" aria-label="${title}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0" data-progress="0"><i style="width:0%;display:block;height:100%;background:#ff4fa3"></i></div></div></div>`;
}

/** Update only when the displayed stage or rounded byte count changes. */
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
