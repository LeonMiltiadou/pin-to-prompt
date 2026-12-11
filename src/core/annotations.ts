import {
  AnnotationItem,
  ArrowAnnotation,
  BoxAnnotation,
  NumberedAnnotation,
  PinAnnotation,
} from '../types/annotations';
import { clampPoint, clampRectPosition } from './geometry';

export function isNumberedItem(
  item: AnnotationItem,
): item is PinAnnotation | ArrowAnnotation | BoxAnnotation {
  return (
    item.kind === 'pin' ||
    item.kind === 'arrow' ||
    (item.kind === 'box' && item.numbered)
  );
}

/**
 * Returns all numbered annotations (pins, arrows, and numbered highlight boxes)
 * with sequential 1-based numbers.
 */
export function getNumberedAnnotations(
  items: readonly AnnotationItem[],
): NumberedAnnotation[] {
  const result: NumberedAnnotation[] = [];
  let num = 1;
  for (const item of items) {
    if (isNumberedItem(item)) {
      result.push({ ...item, number: num++ });
    }
  }
  return result;
}

export function getPinNumber(
  items: readonly AnnotationItem[],
  id: string,
): number | null {
  let num = 1;
  for (const item of items) {
    if (isNumberedItem(item)) {
      if (item.id === id) return num;
      num++;
    }
  }
  return null;
}

export function addAnnotation(
  items: readonly AnnotationItem[],
  item: AnnotationItem,
): AnnotationItem[] {
  return [...items, item];
}

export function deleteAnnotation(
  items: readonly AnnotationItem[],
  id: string,
): AnnotationItem[] {
  return items.filter((item) => item.id !== id);
}

export function updateAnnotationNote(
  items: readonly AnnotationItem[],
  id: string,
  note: string,
): AnnotationItem[] {
  return items.map((item) => {
    if (item.id !== id || item.kind === 'redact') return item;
    return { ...item, note };
  });
}

export function toggleAnnotationTag(
  items: readonly AnnotationItem[],
  id: string,
  tag: string,
): AnnotationItem[] {
  return items.map((item) => {
    if (item.id !== id || item.kind === 'redact') return item;
    const exists = item.tags.includes(tag);
    const nextTags = exists
      ? item.tags.filter((t) => t !== tag)
      : [...item.tags, tag];
    return { ...item, tags: nextTags };
  });
}

export function moveAnnotation(
  items: readonly AnnotationItem[],
  id: string,
  x: number,
  y: number,
): AnnotationItem[] {
  return items.map((item) => {
    if (item.id !== id) return item;
    if (item.kind === 'pin') {
      const clamped = clampPoint(x, y);
      return { ...item, x: clamped.x, y: clamped.y };
    }
    if (item.kind === 'arrow') {
      const clampedTail = clampPoint(x, y);
      return { ...item, x: clampedTail.x, y: clampedTail.y };
    }
    const clampedRect = clampRectPosition(x, y, item.width, item.height);
    return { ...item, x: clampedRect.x, y: clampedRect.y };
  });
}

export function moveArrowTip(
  items: readonly AnnotationItem[],
  id: string,
  toX: number,
  toY: number,
): AnnotationItem[] {
  return items.map((item) => {
    if (item.id !== id || item.kind !== 'arrow') return item;
    const clamped = clampPoint(toX, toY);
    return { ...item, toX: clamped.x, toY: clamped.y };
  });
}

/**
 * Reorders numbered items by their 0-based numbered index (e.g. moving Pin 3 to Pin 1),
 * keeping non-numbered items (redactions, unnumbered boxes) in place.
 */
export function reorderNumberedAnnotation(
  items: readonly AnnotationItem[],
  fromNumberedIndex: number,
  toNumberedIndex: number,
): AnnotationItem[] {
  const numberedSlotIndices: number[] = [];
  const numberedItems: (PinAnnotation | ArrowAnnotation | BoxAnnotation)[] = [];

  items.forEach((item, idx) => {
    if (isNumberedItem(item)) {
      numberedSlotIndices.push(idx);
      numberedItems.push(item);
    }
  });

  if (
    fromNumberedIndex < 0 ||
    toNumberedIndex < 0 ||
    fromNumberedIndex >= numberedItems.length ||
    toNumberedIndex >= numberedItems.length ||
    fromNumberedIndex === toNumberedIndex
  ) {
    return [...items];
  }

  const reordered = [...numberedItems];
  const [moved] = reordered.splice(fromNumberedIndex, 1);
  reordered.splice(toNumberedIndex, 0, moved);

  const next = [...items];
  numberedSlotIndices.forEach((slotIdx, i) => {
    next[slotIdx] = reordered[i];
  });
  return next;
}

let idSeq = 0;

export function createAnnotationId(prefix: string): string {
  idSeq += 1;
  return `${prefix}-${Date.now().toString(36)}-${idSeq.toString(36)}`;
}
