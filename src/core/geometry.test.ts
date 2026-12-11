import { describe, expect, it } from 'vitest';
import {
  clamp01,
  clampPoint,
  clampRectPosition,
  clientToNormalized,
  isMeaningfulRect,
  normalizedToPixelPoint,
  normalizedToPixelRect,
  normalizeRect,
} from './geometry';

describe('geometry clamping and normalized-to-pixel math', () => {
  it('clamps values and points into [0, 1]', () => {
    expect(clamp01(-0.5)).toBe(0);
    expect(clamp01(1.8)).toBe(1);
    expect(clamp01(Number.NaN)).toBe(0);
    expect(clampPoint(-0.2, 2.5)).toEqual({ x: 0, y: 1 });
  });

  it('normalizes drag rectangles in any direction and clamps out-of-bounds edges', () => {
    const rect = normalizeRect(0.8, 0.9, 0.2, 0.1);
    expect(rect.x).toBeCloseTo(0.2);
    expect(rect.y).toBeCloseTo(0.1);
    expect(rect.width).toBeCloseTo(0.6);
    expect(rect.height).toBeCloseTo(0.8);

    const clamped = normalizeRect(-0.4, 1.5, 0.5, 0.5);
    expect(clamped).toEqual({ x: 0, y: 0.5, width: 0.5, height: 0.5 });
  });

  it('clamps moved rectangle position while preserving its dimensions', () => {
    const moved = clampRectPosition(0.9, -0.3, 0.25, 0.2);
    expect(moved.x).toBeCloseTo(0.75);
    expect(moved.y).toBeCloseTo(0);
    expect(moved.width).toBeCloseTo(0.25);
    expect(moved.height).toBeCloseTo(0.2);
  });

  it('converts normalized points and rects to crisp pixel coordinates', () => {
    expect(normalizedToPixelPoint({ x: 0.5, y: 0.25 }, 1440, 900)).toEqual({
      x: 720,
      y: 225,
    });
    expect(
      normalizedToPixelRect(
        { x: 0.1, y: 0.2, width: 0.5, height: 0.4 },
        1000,
        500,
      ),
    ).toEqual({
      x: 100,
      y: 100,
      width: 500,
      height: 200,
    });
  });

  it('maps client pointer coordinates to clamped normalized coordinates', () => {
    const bounds = { left: 100, top: 50, width: 400, height: 200 };
    expect(clientToNormalized(300, 150, bounds)).toEqual({ x: 0.5, y: 0.5 });
    expect(clientToNormalized(50, 400, bounds)).toEqual({ x: 0, y: 1 });
    expect(clientToNormalized(10, 10, { left: 0, top: 0, width: 0, height: 0 })).toEqual({
      x: 0,
      y: 0,
    });
  });

  it('detects meaningful drag boxes vs accidental micro-clicks', () => {
    expect(isMeaningfulRect({ x: 0.1, y: 0.1, width: 0.004, height: 0.004 })).toBe(false);
    expect(isMeaningfulRect({ x: 0.1, y: 0.1, width: 0.05, height: 0.04 })).toBe(true);
  });
});
