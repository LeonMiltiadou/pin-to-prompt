export interface NormalizedPoint {
  x: number;
  y: number;
}

export interface NormalizedRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface PixelPoint {
  x: number;
  y: number;
}

export interface PixelRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

export function clamp01(value: number): number {
  return clamp(value, 0, 1);
}

export function clampPoint(x: number, y: number): NormalizedPoint {
  return {
    x: clamp01(x),
    y: clamp01(y),
  };
}

/**
 * Normalizes any drag start/end points (in any direction) into a clamped [0..1] rectangle.
 */
export function normalizeRect(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
): NormalizedRect {
  const cx1 = clamp01(x1);
  const cy1 = clamp01(y1);
  const cx2 = clamp01(x2);
  const cy2 = clamp01(y2);

  const left = Math.min(cx1, cx2);
  const top = Math.min(cy1, cy2);
  const right = Math.max(cx1, cx2);
  const bottom = Math.max(cy1, cy2);

  return {
    x: left,
    y: top,
    width: right - left,
    height: bottom - top,
  };
}

/**
 * Clamps a moved rectangle so it stays entirely inside [0..1] while preserving its size.
 */
export function clampRectPosition(
  x: number,
  y: number,
  width: number,
  height: number,
): NormalizedRect {
  const safeW = clamp01(width);
  const safeH = clamp01(height);
  return {
    x: clamp(x, 0, Math.max(0, 1 - safeW)),
    y: clamp(y, 0, Math.max(0, 1 - safeH)),
    width: safeW,
    height: safeH,
  };
}

export function normalizedToPixelPoint(
  point: NormalizedPoint,
  imageWidth: number,
  imageHeight: number,
): PixelPoint {
  const w = Math.max(0, imageWidth);
  const h = Math.max(0, imageHeight);
  return {
    x: Math.round(clamp01(point.x) * w),
    y: Math.round(clamp01(point.y) * h),
  };
}

export function normalizedToPixelRect(
  rect: NormalizedRect,
  imageWidth: number,
  imageHeight: number,
): PixelRect {
  const w = Math.max(0, imageWidth);
  const h = Math.max(0, imageHeight);
  const x = Math.round(clamp01(rect.x) * w);
  const y = Math.round(clamp01(rect.y) * h);
  const right = Math.round(clamp01(rect.x + rect.width) * w);
  const bottom = Math.round(clamp01(rect.y + rect.height) * h);
  return {
    x,
    y,
    width: Math.max(0, right - x),
    height: Math.max(0, bottom - y),
  };
}

export function clientToNormalized(
  clientX: number,
  clientY: number,
  bounds: Pick<DOMRect, 'left' | 'top' | 'width' | 'height'>,
): NormalizedPoint {
  if (bounds.width <= 0 || bounds.height <= 0) {
    return { x: 0, y: 0 };
  }
  return clampPoint(
    (clientX - bounds.left) / bounds.width,
    (clientY - bounds.top) / bounds.height,
  );
}

export function isMeaningfulRect(
  rect: NormalizedRect,
  minDimension = 0.012,
): boolean {
  return rect.width >= minDimension && rect.height >= minDimension;
}
