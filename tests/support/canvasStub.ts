// Canvas and DOM stubs so CrowdView, which builds its textures on 2D canvases, runs in Node.

export const createImageData = (width: number, height: number) => ({ width, height, data: new Uint8ClampedArray(width * height * 4) });

/** Keep the return values when the tests also record paint order and colours. */
export function canvasResult(key: string | symbol, args: unknown[]) {
  if (key === 'createImageData') return createImageData(Number(args[0]), Number(args[1]));
  return { addColorStop: () => undefined, width: 0 };
}

export function installCanvasStubs(): void {
  const g = globalThis as Record<string, unknown>;
  const ctx2d = (): unknown => {
    const store: Record<string | symbol, unknown> = {
      getImageData: (_x: number, _y: number, w: number, h: number) => createImageData(w, h),
      createImageData,
      measureText: () => ({ width: 100, actualBoundingBoxLeft: 50, actualBoundingBoxRight: 50, actualBoundingBoxAscent: 30, actualBoundingBoxDescent: 8 }),
      createLinearGradient: () => ({ addColorStop: () => {} }),
      createRadialGradient: () => ({ addColorStop: () => {} }),
    };
    return new Proxy(store, {
      get: (o, k) => (k in o ? o[k] : () => {}),
      set: (o, k, v) => {
        o[k] = v;
        return true;
      },
    });
  };
  const canvas = (): Record<string, unknown> => ({
    width: 300,
    height: 150,
    clientWidth: 1280,
    clientHeight: 720,
    style: {},
    getContext: (kind: string) => (kind === '2d' ? ctx2d() : null),
    addEventListener: () => {},
    removeEventListener: () => {},
  });
  g.Path2D ??= class {
    lineTo() {}
  };
  g.document ??= { createElement: canvas, createElementNS: canvas };
  g.window ??= { devicePixelRatio: 1, innerWidth: 1280, innerHeight: 720, addEventListener: () => {} };
}
