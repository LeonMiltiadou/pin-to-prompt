import { describe, expect, it } from 'vitest';
import {
  addAnnotation,
  deleteAnnotation,
  getNumberedAnnotations,
  getPinNumber,
  moveAnnotation,
  reorderNumberedAnnotation,
  toggleAnnotationTag,
  updateAnnotationNote,
} from './annotations';
import { AnnotationItem } from '../types/annotations';

const sampleItems: AnnotationItem[] = [
  { id: 'p1', kind: 'pin', x: 0.2, y: 0.2, note: 'First', tags: [] },
  {
    id: 'r1',
    kind: 'redact',
    x: 0.1,
    y: 0.1,
    width: 0.2,
    height: 0.1,
    style: 'pixelate',
  },
  {
    id: 'b1',
    kind: 'box',
    x: 0.3,
    y: 0.3,
    width: 0.2,
    height: 0.2,
    numbered: true,
    note: 'Second (box)',
    tags: ['Spacing'],
  },
  {
    id: 'b2',
    kind: 'box',
    x: 0.5,
    y: 0.5,
    width: 0.1,
    height: 0.1,
    numbered: false,
    note: '',
    tags: [],
  },
  { id: 'p2', kind: 'pin', x: 0.8, y: 0.8, note: 'Third', tags: ['Bug'] },
];

describe('annotations numbering, reordering, and deletion', () => {
  it('assigns sequential numbers to pins and numbered boxes only', () => {
    const numbered = getNumberedAnnotations(sampleItems);
    expect(numbered.map((n) => ({ id: n.id, num: n.number }))).toEqual([
      { id: 'p1', num: 1 },
      { id: 'b1', num: 2 },
      { id: 'p2', num: 3 },
    ]);
    expect(getPinNumber(sampleItems, 'r1')).toBeNull();
    expect(getPinNumber(sampleItems, 'b2')).toBeNull();
    expect(getPinNumber(sampleItems, 'p2')).toBe(3);
  });

  it('auto-renumbers cleanly when an earlier pin is deleted', () => {
    const afterDelete = deleteAnnotation(sampleItems, 'p1');
    const numbered = getNumberedAnnotations(afterDelete);
    expect(numbered.map((n) => ({ id: n.id, num: n.number }))).toEqual([
      { id: 'b1', num: 1 },
      { id: 'p2', num: 2 },
    ]);
    expect(getPinNumber(afterDelete, 'p2')).toBe(2);
  });

  it('reorders numbered annotations while preserving redactions and unnumbered boxes', () => {
    // Move Pin 3 (p2) to position 0 (Pin 1)
    const reordered = reorderNumberedAnnotation(sampleItems, 2, 0);
    const numbered = getNumberedAnnotations(reordered);
    expect(numbered.map((n) => ({ id: n.id, num: n.number }))).toEqual([
      { id: 'p2', num: 1 },
      { id: 'p1', num: 2 },
      { id: 'b1', num: 3 },
    ]);
    // Non-numbered items remain at their original array indices
    expect(reordered[1].id).toBe('r1');
    expect(reordered[3].id).toBe('b2');
  });

  it('ignores out-of-bounds reorder indices safely', () => {
    expect(reorderNumberedAnnotation(sampleItems, -1, 1)).toEqual(sampleItems);
    expect(reorderNumberedAnnotation(sampleItems, 0, 99)).toEqual(sampleItems);
    expect(reorderNumberedAnnotation(sampleItems, 1, 1)).toEqual(sampleItems);
  });

  it('adds, updates notes, toggles tags, and clamps moved coordinates', () => {
    let items = addAnnotation([], {
      id: 'p1',
      kind: 'pin',
      x: 0.5,
      y: 0.5,
      note: '',
      tags: [],
    });
    items = updateAnnotationNote(items, 'p1', 'Align button');
    items = toggleAnnotationTag(items, 'p1', 'Fix alignment');
    items = toggleAnnotationTag(items, 'p1', 'Spacing');
    items = toggleAnnotationTag(items, 'p1', 'Fix alignment'); // toggle off
    items = moveAnnotation(items, 'p1', 1.4, -0.2);

    expect(items[0]).toMatchObject({
      id: 'p1',
      x: 1,
      y: 0,
      note: 'Align button',
      tags: ['Spacing'],
    });
  });

  it('numbers arrow annotations sequentially alongside pins and boxes', () => {
    const items: AnnotationItem[] = [
      { id: 'p1', kind: 'pin', x: 0.2, y: 0.2, note: 'Pin', tags: [] },
      {
        id: 'a1',
        kind: 'arrow',
        x: 0.3,
        y: 0.3,
        toX: 0.5,
        toY: 0.4,
        note: 'Point at CTA',
        tags: ['Fix alignment'],
      },
      {
        id: 'r1',
        kind: 'redact',
        x: 0.1,
        y: 0.1,
        width: 0.2,
        height: 0.1,
        style: 'pixelate',
      },
      {
        id: 'b1',
        kind: 'box',
        x: 0.4,
        y: 0.4,
        width: 0.2,
        height: 0.2,
        numbered: true,
        note: 'Box',
        tags: [],
      },
    ];

    const numbered = getNumberedAnnotations(items);
    expect(numbered.map((n) => [n.id, n.number])).toEqual([
      ['p1', 1],
      ['a1', 2],
      ['b1', 3],
    ]);
  });
});
