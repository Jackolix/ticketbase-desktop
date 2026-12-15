import { describe, expect, it } from 'vitest';

import { DAY_END, DAY_START, formatDuration, freeGaps, layoutSlots, visibleRange } from './dayPlan';

const at = (h: number, m = 0) => h * 60 + m;

describe('layoutSlots', () => {
  it('gives appointments that do not overlap the full width', () => {
    const slots = layoutSlots([
      { item: 'a', start: at(9) },
      { item: 'b', start: at(10) },
    ]);
    expect(slots.map((s) => [s.item, s.lane, s.lanes])).toEqual([
      ['a', 0, 1],
      ['b', 0, 1],
    ]);
  });

  it('puts overlapping appointments side by side', () => {
    const slots = layoutSlots([
      { item: 'a', start: at(9) },
      { item: 'b', start: at(9, 30) },
      { item: 'c', start: at(11) },
    ]);
    expect(slots.map((s) => [s.item, s.lane, s.lanes])).toEqual([
      ['a', 0, 2],
      ['b', 1, 2],
      ['c', 0, 1],
    ]);
  });

  it('reuses a column once it is free again within a cluster', () => {
    const slots = layoutSlots([
      { item: 'a', start: at(9) },
      { item: 'b', start: at(9, 30) },
      { item: 'c', start: at(10) },
    ]);
    expect(slots.map((s) => [s.item, s.lane, s.lanes])).toEqual([
      ['a', 0, 2],
      ['b', 1, 2],
      ['c', 0, 2],
    ]);
  });
});

describe('visibleRange', () => {
  it('is the working day when everything fits inside it', () => {
    expect(visibleRange([{ start: at(9), end: at(10) }])).toEqual([DAY_START, DAY_END]);
  });

  it('widens to whole hours around an early or late appointment', () => {
    expect(visibleRange([{ start: at(6, 30), end: at(7, 30) }, { start: at(18, 15), end: at(19, 15) }]))
      .toEqual([at(6), at(20)]);
  });
});

describe('freeGaps', () => {
  it('finds the stretches between appointments, starting from now', () => {
    const slots = [
      { start: at(9), end: at(10) },
      { start: at(13), end: at(14) },
    ];
    expect(freeGaps(slots, at(8), at(17))).toEqual([
      { start: at(8), end: at(9) },
      { start: at(10), end: at(13) },
      { start: at(14), end: at(17) },
    ]);
  });

  it('never offers the past, and ignores short gaps', () => {
    const slots = [
      { start: at(9), end: at(10) },
      { start: at(10, 30), end: at(11, 30) },
    ];
    expect(freeGaps(slots, at(9, 45), at(12))).toEqual([]);
  });

  it('handles overlapping appointments', () => {
    const slots = [
      { start: at(9), end: at(10) },
      { start: at(9, 30), end: at(10, 30) },
    ];
    expect(freeGaps(slots, at(9), at(12))).toEqual([{ start: at(10, 30), end: at(12) }]);
  });
});

describe('formatDuration', () => {
  it('reads naturally', () => {
    expect(formatDuration(45)).toBe('45 Min.');
    expect(formatDuration(120)).toBe('2 Std.');
    expect(formatDuration(90)).toBe('1 Std. 30 Min.');
  });
});
