import type { BoundingBox, RedactionBox, ViewportInfo } from '../shared/types';

export interface CompositorPin {
  number: number;
  x: number;
  y: number;
  boundingBox: BoundingBox;
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, Math.min(i + chunkSize, bytes.length));
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

export async function compositeAnnotatedScreenshot(
  rawDataUrl: string,
  viewport: ViewportInfo,
  pins: CompositorPin[],
  redactions: RedactionBox[],
): Promise<string> {
  const response = await fetch(rawDataUrl);
  const blob = await response.blob();
  const bitmap = await createImageBitmap(blob);

  try {
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    const ctx = canvas.getContext('2d');
    if (!ctx) return rawDataUrl;

    ctx.drawImage(bitmap, 0, 0);

    const scaleX = viewport.width > 0 ? bitmap.width / viewport.width : viewport.dpr || 1;
    const scaleY = viewport.height > 0 ? bitmap.height / viewport.height : viewport.dpr || 1;
    const scale = (scaleX + scaleY) / 2;

    // 1. Irreversible pixelation redaction boxes
    for (const box of redactions) {
      const rx = Math.max(0, Math.round(box.x * scaleX));
      const ry = Math.max(0, Math.round(box.y * scaleY));
      const rw = Math.min(bitmap.width - rx, Math.round(box.width * scaleX));
      const rh = Math.min(bitmap.height - ry, Math.round(box.height * scaleY));
      if (rw <= 2 || rh <= 2) continue;

      const blockSize = Math.max(10, Math.round(12 * scale));
      const smallW = Math.max(1, Math.round(rw / blockSize));
      const smallH = Math.max(1, Math.round(rh / blockSize));

      const scratch = new OffscreenCanvas(smallW, smallH);
      const sCtx = scratch.getContext('2d');
      if (sCtx) {
        sCtx.imageSmoothingEnabled = true;
        sCtx.drawImage(canvas, rx, ry, rw, rh, 0, 0, smallW, smallH);

        ctx.save();
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(scratch, 0, 0, smallW, smallH, rx, ry, rw, rh);
        ctx.fillStyle = 'rgba(15, 23, 42, 0.22)';
        ctx.fillRect(rx, ry, rw, rh);
        ctx.strokeStyle = 'rgba(245, 158, 11, 0.9)';
        ctx.lineWidth = Math.max(2, Math.round(2 * scale));
        ctx.strokeRect(rx, ry, rw, rh);
        ctx.restore();
      }
    }

    // 2. Subtle bounding box highlight around each pinned element
    for (const pin of pins) {
      const b = pin.boundingBox;
      if (b.width <= 0 || b.height <= 0) continue;
      const bx = b.x * scaleX;
      const by = b.y * scaleY;
      const bw = b.width * scaleX;
      const bh = b.height * scaleY;

      ctx.save();
      ctx.strokeStyle = 'rgba(240, 90, 40, 0.9)';
      ctx.lineWidth = Math.max(2, Math.round(2 * scale));
      ctx.setLineDash([6 * scale, 4 * scale]);
      ctx.strokeRect(bx, by, bw, bh);
      ctx.restore();
    }

    // 3. Crisp numbered circular badges (high contrast on light & dark backgrounds)
    const radius = Math.round(15 * scale);
    const fontSize = Math.round(14 * scale);

    for (const pin of pins) {
      const cx = Math.min(bitmap.width - radius - 2, Math.max(radius + 2, Math.round(pin.x * scaleX)));
      const cy = Math.min(bitmap.height - radius - 2, Math.max(radius + 2, Math.round(pin.y * scaleY)));

      ctx.save();
      // Subtle dark outer shadow for visibility on bright surfaces
      ctx.shadowColor = 'rgba(15, 23, 42, 0.55)';
      ctx.shadowBlur = Math.round(8 * scale);
      ctx.shadowOffsetY = Math.round(2 * scale);

      // Coral badge circle
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.fillStyle = '#f05a28';
      ctx.fill();

      // White inner ring
      ctx.shadowColor = 'transparent';
      ctx.lineWidth = Math.max(2, Math.round(2.5 * scale));
      ctx.strokeStyle = '#ffffff';
      ctx.stroke();

      // Crisp centered white number
      ctx.fillStyle = '#ffffff';
      ctx.font = `700 ${fontSize}px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(pin.number), cx, cy + Math.round(0.5 * scale));
      ctx.restore();
    }

    const outBlob = await canvas.convertToBlob({ type: 'image/png' });
    const outBuf = await outBlob.arrayBuffer();
    return `data:image/png;base64,${arrayBufferToBase64(outBuf)}`;
  } finally {
    bitmap.close();
  }
}
