import { describe, expect, it } from 'vitest';
import {
  canRedo,
  canUndo,
  createHistory,
  pushHistory,
  redoHistory,
  replacePresent,
  undoHistory,
} from './history';

describe('undo/redo history stack', () => {
  it('supports push, undo, redo, and clears future on new branch', () => {
    let h = createHistory(['a']);
    expect(canUndo(h)).toBe(false);
    expect(canRedo(h)).toBe(false);

    h = pushHistory(h, ['a', 'b']);
    h = pushHistory(h, ['a', 'b', 'c']);
    expect(h.present).toEqual(['a', 'b', 'c']);
    expect(canUndo(h)).toBe(true);

    h = undoHistory(h);
    expect(h.present).toEqual(['a', 'b']);
    expect(canRedo(h)).toBe(true);

    h = undoHistory(h);
    expect(h.present).toEqual(['a']);
    expect(canUndo(h)).toBe(false);

    // Undo at bottom of stack is a no-op
    expect(undoHistory(h)).toEqual(h);

    h = redoHistory(h);
    expect(h.present).toEqual(['a', 'b']);

    // Pushing new state clears redo branch
    h = pushHistory(h, ['a', 'b', 'x']);
    expect(canRedo(h)).toBe(false);
    expect(h.present).toEqual(['a', 'b', 'x']);
  });

  it('enforces maxDepth and supports in-place present replacement', () => {
    let h = createHistory(0);
    for (let i = 1; i <= 10; i++) {
      h = pushHistory(h, i, 3);
    }
    expect(h.past).toEqual([7, 8, 9]);
    expect(h.present).toBe(10);

    h = replacePresent(h, 99);
    expect(h.present).toBe(99);
    expect(h.past).toEqual([7, 8, 9]);
  });
});
