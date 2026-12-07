import { describe, expect, it } from 'vitest';
import { outsideViewport, topOutsideViewport } from '../src/ui/dom';

describe('outsideViewport', () => {
  it('is false for an element fully on screen', () => {
    expect(outsideViewport({ top: 100, bottom: 140 }, 800)).toBe(false);
  });
  it('is true when the element is scrolled above the viewport (e.g. progress bar after the page got shorter)', () => {
    expect(outsideViewport({ top: -300, bottom: -260 }, 800)).toBe(true);
  });
  it('is true when the element is partly below the viewport', () => {
    expect(outsideViewport({ top: 780, bottom: 820 }, 800)).toBe(true);
  });
});

describe('topOutsideViewport', () => {
  it('is false for a tall element whose top is on screen', () => {
    expect(topOutsideViewport({ top: 100 }, 800)).toBe(false);
  });
  it('is true when the top is above the viewport or near its bottom edge', () => {
    expect(topOutsideViewport({ top: -10 }, 800)).toBe(true);
    expect(topOutsideViewport({ top: 760 }, 800)).toBe(true);
  });
});
