import { describe, it, expect } from 'vitest';
import { STATS_MIN, todayLine } from '../../web/stats';

describe('todayLine', () => {
  it('hides the count below the threshold', () => {
    expect(STATS_MIN).toBe(20);
    expect(todayLine(0)).toBeNull();
    expect(todayLine(19)).toBeNull();
  });

  it('shows a formatted count at or above the threshold', () => {
    expect(todayLine(20)).toBe('20 developers checked a handle today');
    expect(todayLine(1284)).toBe('1,284 developers checked a handle today');
  });

  it('ignores junk', () => {
    expect(todayLine(Number.NaN)).toBeNull();
    expect(todayLine(-5)).toBeNull();
  });
});
