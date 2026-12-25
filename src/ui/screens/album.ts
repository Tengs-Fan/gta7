// Pictures are local to this browser and shared across the three campaigns.
// Keep image blobs outside the localStorage quota used by the game saves.
import { POSTCARDS } from '../../render/postcards';

export interface Print {
  id: number;
  time: string;
  photo: Blob;
}

const STORE = 'prints';

/** Read the eight slots, or commit one replacement/removal before reporting success. */
export function album(change?: Print | number): Promise<Print[]> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open('gta7.postcards', 1);
    open.onupgradeneeded = () => open.result.createObjectStore(STORE, { keyPath: 'id' });
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const tx = db.transaction(STORE, change === undefined ? 'readonly' : 'readwrite');
      const store = tx.objectStore(STORE);
      if (typeof change === 'number') store.delete(change);
      else if (change) store.put(change);
      const list = store.getAll();
      tx.onabort = () => reject(tx.error);
      tx.oncomplete = () => resolve(list.result);
      db.close();
    };
  });
}

/** Copy this pause frame before the browser presents and discards it. Original
 * full-resolution PNG export in the camera remains independent of the album. */
export function expose(frame: HTMLCanvasElement): HTMLCanvasElement {
  const copy = document.createElement('canvas');
  const k = Math.min(1, 1200 / Math.max(frame.width, frame.height));
  copy.width = Math.round(frame.width * k);
  copy.height = Math.round(frame.height * k);
  const c = copy.getContext('2d')!;
  c.imageSmoothingQuality = 'high';
  c.drawImage(frame, 0, 0, copy.width, copy.height);
  return copy;
}

export function develop(canvas: HTMLCanvasElement, id: number, time: string): Promise<Print> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(photo => photo ? resolve({ id, time, photo }) : reject(), 'image/jpeg', 0.91);
  });
}

export function saveSheet(canvas: HTMLCanvasElement, id?: number): void {
  canvas.toBlob(blob => {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.download = 'Saint-Azur - ' + (id === undefined ? 'Postcard set' : POSTCARDS[id].name) + '.png';
    a.href = url;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  });
}
