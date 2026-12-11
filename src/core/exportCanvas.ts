import {
  AnnotationItem,
  PIN_COLORS,
  PinColorId,
  PinSize,
} from '../types/annotations';
import { getPinNumber } from './annotations';
import { normalizedToPixelPoint, normalizedToPixelRect } from './geometry';

export interface ExportOptions {
  colorId: PinColorId;
  pinSize: PinSize;
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Failed to load image for export'));
    img.src = src;
  });
}

/**
 * Applies irreversible pixelation directly to the destination canvas context
 * for the specified pixel rectangle so zero original pixels remain.
 */
function applyPixelation(
  ctx: CanvasRenderingContext2D,
  sourceCanvas: HTMLCanvasElement,
  x: number,
  y: number,
  w: number,
  h: number,
) {
  if (w <= 0 || h <= 0) return;

  const blockSize = Math.max(
    10,
    Math.round(Math.min(sourceCanvas.width, sourceCanvas.height) * 0.015),
  );
  const smallW = Math.max(2, Math.round(w / blockSize));
  const smallH = Math.max(2, Math.round(h / blockSize));

  const temp = document.createElement('canvas');
  temp.width = smallW;
  temp.height = smallH;
  const tctx = temp.getContext('2d');
  if (!tctx) return;

  tctx.imageSmoothingEnabled = true;
  tctx.drawImage(sourceCanvas, x, y, w, h, 0, 0, smallW, smallH);

  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(temp, 0, 0, smallW, smallH, x, y, w, h);
  ctx.restore();
}

function drawPinBadge(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  label: string,
  fill: string,
  textColor: string,
) {
  ctx.save();

  ctx.shadowColor = 'rgba(0, 0, 0, 0.48)';
  ctx.shadowBlur = Math.max(8, radius * 0.55);
  ctx.shadowOffsetY = Math.max(2, radius * 0.15);

  // Outer dark halo ring
  ctx.beginPath();
  ctx.arc(cx, cy, radius + Math.max(2.5, radius * 0.16), 0, Math.PI * 2);
  ctx.fillStyle = '#09090B';
  ctx.fill();

  ctx.shadowColor = 'transparent';

  // Crisp inner white ring
  ctx.beginPath();
  ctx.arc(cx, cy, radius + Math.max(1.2, radius * 0.08), 0, Math.PI * 2);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();

  // Vivid color disc
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.fillStyle = fill;
  ctx.fill();

  // Bold high-contrast number optimized for VLM downscaling
  const fontSize =
    label.length >= 2 ? Math.round(radius * 0.98) : Math.round(radius * 1.15);
  ctx.fillStyle = textColor;
  ctx.font = `800 ${fontSize}px Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, cx, cy + fontSize * 0.04);

  ctx.restore();
}

function drawArrow(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  strokeWidth: number,
  fill: string,
) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy);
  if (len < 4) return;

  const angle = Math.atan2(dy, dx);
  const headLen = Math.max(16, strokeWidth * 4.4);
  const headWidth = headLen * 0.62;
  const shaftEndX = x2 - Math.cos(angle) * (headLen * 0.72);
  const shaftEndY = y2 - Math.sin(angle) * (headLen * 0.72);

  const drawHeadPath = (expand: number) => {
    const hl = headLen + expand * 1.5;
    const hw = headWidth + expand * 1.2;
    const tipX = x2 + Math.cos(angle) * expand * 0.8;
    const tipY = y2 + Math.sin(angle) * expand * 0.8;
    const baseX = tipX - Math.cos(angle) * hl;
    const baseY = tipY - Math.sin(angle) * hl;
    const perpX = -Math.sin(angle) * hw;
    const perpY = Math.cos(angle) * hw;

    ctx.beginPath();
    ctx.moveTo(tipX, tipY);
    ctx.lineTo(baseX + perpX, baseY + perpY);
    ctx.lineTo(baseX - perpX, baseY - perpY);
    ctx.closePath();
  };

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Dark outer halo for readability on light and dark screenshots
  ctx.shadowColor = 'rgba(0, 0, 0, 0.35)';
  ctx.shadowBlur = 8;
  ctx.strokeStyle = '#09090B';
  ctx.lineWidth = strokeWidth + 5;
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(shaftEndX, shaftEndY);
  ctx.stroke();

  drawHeadPath(2.5);
  ctx.fillStyle = '#09090B';
  ctx.fill();

  ctx.shadowColor = 'transparent';

  // Thin white separator
  ctx.strokeStyle = '#FFFFFF';
  ctx.lineWidth = strokeWidth + 2.5;
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(shaftEndX, shaftEndY);
  ctx.stroke();

  drawHeadPath(1.2);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();

  // Vivid accent fill
  ctx.strokeStyle = fill;
  ctx.lineWidth = strokeWidth;
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(shaftEndX, shaftEndY);
  ctx.stroke();

  drawHeadPath(0);
  ctx.fillStyle = fill;
  ctx.fill();

  ctx.restore();
}

export async function renderAnnotatedCanvas(
  imageSrc: string,
  items: readonly AnnotationItem[],
  options: ExportOptions,
): Promise<HTMLCanvasElement> {
  const img = await loadImageElement(imageSrc);
  const width = img.naturalWidth || img.width;
  const height = img.naturalHeight || img.height;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not initialize 2D export canvas');
  }

  ctx.drawImage(img, 0, 0, width, height);

  const sourceCopy = document.createElement('canvas');
  sourceCopy.width = width;
  sourceCopy.height = height;
  const sctx = sourceCopy.getContext('2d');
  if (sctx) {
    sctx.drawImage(img, 0, 0, width, height);
  }

  const color = PIN_COLORS[options.colorId];
  const baseUnit = Math.max(12, Math.min(width, height) * 0.023);
  const sizeMultiplier = options.pinSize === 'l' ? 1.38 : 1.0;
  const pinRadius = Math.round(baseUnit * sizeMultiplier);
  const strokeWidth = Math.max(
    3,
    Math.round(Math.min(width, height) * 0.0044 * sizeMultiplier),
  );
  const cornerRadius = Math.max(8, Math.round(strokeWidth * 2.4));

  // Layer 1: Irreversible redactions
  for (const item of items) {
    if (item.kind !== 'redact') continue;
    const rect = normalizedToPixelRect(item, width, height);
    if (rect.width <= 0 || rect.height <= 0) continue;

    if (item.style === 'pixelate') {
      applyPixelation(ctx, sourceCopy, rect.x, rect.y, rect.width, rect.height);
    } else {
      ctx.save();
      ctx.fillStyle = '#09090B';
      ctx.beginPath();
      ctx.roundRect(rect.x, rect.y, rect.width, rect.height, 4);
      ctx.fill();
      ctx.restore();
    }
  }

  // Layer 2: Highlight boxes
  for (const item of items) {
    if (item.kind !== 'box') continue;
    const rect = normalizedToPixelRect(item, width, height);
    if (rect.width <= 0 || rect.height <= 0) continue;

    ctx.save();
    ctx.beginPath();
    ctx.roundRect(rect.x, rect.y, rect.width, rect.height, cornerRadius);
    ctx.fillStyle = color.boxFill;
    ctx.fill();

    ctx.strokeStyle = 'rgba(9, 9, 11, 0.85)';
    ctx.lineWidth = strokeWidth + 4;
    ctx.stroke();

    ctx.strokeStyle = color.fill;
    ctx.lineWidth = strokeWidth;
    ctx.stroke();
    ctx.restore();

    const pinNum = getPinNumber(items, item.id);
    if (pinNum !== null) {
      const badgeRadius = Math.round(pinRadius * 0.88);
      const bx = Math.max(badgeRadius + 4, Math.min(width - badgeRadius - 4, rect.x));
      const by = Math.max(badgeRadius + 4, Math.min(height - badgeRadius - 4, rect.y));
      drawPinBadge(ctx, bx, by, badgeRadius, String(pinNum), color.fill, color.text);
    }
  }

  // Layer 3: Numbered arrows
  for (const item of items) {
    if (item.kind !== 'arrow') continue;
    const from = normalizedToPixelPoint({ x: item.x, y: item.y }, width, height);
    const to = normalizedToPixelPoint({ x: item.toX, y: item.toY }, width, height);
    const pinNum = getPinNumber(items, item.id);

    drawArrow(ctx, from.x, from.y, to.x, to.y, strokeWidth, color.fill);

    if (pinNum !== null) {
      const cx = Math.max(pinRadius + 4, Math.min(width - pinRadius - 4, from.x));
      const cy = Math.max(pinRadius + 4, Math.min(height - pinRadius - 4, from.y));
      drawPinBadge(ctx, cx, cy, pinRadius, String(pinNum), color.fill, color.text);
    }
  }

  // Layer 4: Numbered pins
  for (const item of items) {
    if (item.kind !== 'pin') continue;
    const pt = normalizedToPixelPoint(item, width, height);
    const pinNum = getPinNumber(items, item.id);
    if (pinNum === null) continue;
    const cx = Math.max(pinRadius + 4, Math.min(width - pinRadius - 4, pt.x));
    const cy = Math.max(pinRadius + 4, Math.min(height - pinRadius - 4, pt.y));
    drawPinBadge(ctx, cx, cy, pinRadius, String(pinNum), color.fill, color.text);
  }

  return canvas;
}

export function canvasToPngBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) {
        resolve(blob);
      } else {
        reject(new Error('Failed to encode PNG blob'));
      }
    }, 'image/png');
  });
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function copyPngBlobToClipboard(
  blob: Blob,
): Promise<{ copied: boolean; error?: string }> {
  if (
    typeof navigator === 'undefined' ||
    !navigator.clipboard ||
    typeof navigator.clipboard.write !== 'function' ||
    typeof ClipboardItem === 'undefined'
  ) {
    return {
      copied: false,
      error: 'Clipboard image API unavailable in this context',
    };
  }

  try {
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
    return { copied: true };
  } catch (err) {
    return {
      copied: false,
      error: err instanceof Error ? err.message : 'Clipboard write blocked',
    };
  }
}
