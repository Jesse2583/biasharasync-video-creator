/**
 * Fast border-seeded BFS chroma-key processor.
 * Downscales source sprites to 420x560 before pixel processing so mobile CPUs
 * finish cleanly in a few milliseconds without blocking touch input.
 */
export async function loadChromaKeyedCharacter(
  imageUrl: string
): Promise<{ canvas: HTMLCanvasElement; thumbUrl: string }> {
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.crossOrigin = 'anonymous';
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error(`Failed to load image: ${imageUrl}`));
    el.src = imageUrl;
  });

  const srcW = img.naturalWidth || img.width;
  const srcH = img.naturalHeight || img.height;

  // Target crisp sprite resolution (~420x560) to keep mobile rendering fast
  const maxH = 560;
  const scale = srcH > maxH ? maxH / srcH : 1;
  const w = Math.max(1, Math.round(srcW * scale));
  const h = Math.max(1, Math.round(srcH * scale));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    return { canvas, thumbUrl: imageUrl };
  }

  ctx.drawImage(img, 0, 0, w, h);

  // Yield to browser event loop before pixel buffer work
  await new Promise((r) => setTimeout(r, 0));

  const imageData = ctx.getImageData(0, 0, w, h);
  const data = imageData.data;

  const isGreenScreen = (idx: number): boolean => {
    const r = data[idx];
    const g = data[idx + 1];
    const b = data[idx + 2];
    const maxRB = Math.max(r, b);
    return g > 90 && g - maxRB > 36 && g > r * 1.25 && g > b * 1.25;
  };

  const visited = new Uint8Array(w * h);
  const queue = new Int32Array(w * h);
  let head = 0;
  let tail = 0;

  const pushIfGreen = (x: number, y: number) => {
    if (x < 0 || x >= w || y < 0 || y >= h) return;
    const pos = y * w + x;
    if (visited[pos]) return;
    const idx = pos * 4;
    if (isGreenScreen(idx)) {
      visited[pos] = 1;
      queue[tail++] = pos;
    }
  };

  for (let x = 0; x < w; x++) {
    pushIfGreen(x, 0);
    pushIfGreen(x, h - 1);
  }
  for (let y = 0; y < h; y++) {
    pushIfGreen(0, y);
    pushIfGreen(w - 1, y);
  }

  while (head < tail) {
    const pos = queue[head++];
    const x = pos % w;
    const y = (pos - x) / w;

    data[pos * 4 + 3] = 0;

    if (x > 0) pushIfGreen(x - 1, y);
    if (x < w - 1) pushIfGreen(x + 1, y);
    if (y > 0) pushIfGreen(x, y - 1);
    if (y < h - 1) pushIfGreen(x, y + 1);
  }

  // Edge feathering + green spill suppression
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const pos = y * w + x;
      if (visited[pos]) continue;

      const touchesBg =
        visited[pos - 1] ||
        visited[pos + 1] ||
        visited[pos - w] ||
        visited[pos + w];

      if (touchesBg) {
        const idx = pos * 4;
        const r = data[idx];
        const g = data[idx + 1];
        const b = data[idx + 2];
        const maxRB = Math.max(r, b);
        const greenExcess = g - maxRB;

        if (greenExcess > 12) {
          data[idx + 1] = Math.round(maxRB + greenExcess * 0.15);
          const alphaScale = Math.max(0.15, 1 - greenExcess / 95);
          data[idx + 3] = Math.round(data[idx + 3] * alphaScale);
        }
      }
    }
  }

  ctx.putImageData(imageData, 0, 0);

  const thumbUrl = await new Promise<string>((resolve) => {
    canvas.toBlob(
      (blob) => {
        if (blob) {
          resolve(URL.createObjectURL(blob));
        } else {
          resolve(imageUrl);
        }
      },
      'image/png'
    );
  });

  return { canvas, thumbUrl };
}
