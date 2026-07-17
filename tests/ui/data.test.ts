// tests/ui/data.test.ts
//
// countBySource feeds the SourceCards pills; its structural parameter type
// means these fixtures carry only what the function reads.
import { describe, expect, it } from 'vitest';

import { countBySource, fmtValue, medianBySource } from '../../src/ui/economy/data';

describe('fmtValue', () => {
  it('never renders a positive price as "0.00" (the log legend floor)', () => {
    expect(fmtValue(0.0016)).toBe('0.002');
    expect(fmtValue(0.004)).toBe('0.004');
    expect(fmtValue(0.01)).toBe('0.01');
    expect(fmtValue(0)).toBe('0.00');
  });

  it('never emits scientific notation, even for sub-micro prices', () => {
    expect(fmtValue(1e-7)).toBe('0.0000001');
    expect(fmtValue(5e-8)).toBe('0.00000005');
    expect(fmtValue(2.7e-5)).toBe('0.00003');
  });
});

const row = (ninjaType: string, value: number) => ({ line: { ninjaType, value } });

describe('countBySource', () => {
  it('returns [] for no rows', () => {
    expect(countBySource([])).toEqual([]);
  });

  it('counts and sums value per source', () => {
    const stats = countBySource([row('Currency', 10), row('Currency', 5), row('Scarab', 2)]);
    expect(stats).toEqual([
      { source: 'Currency', count: 2, value: 15 },
      { source: 'Scarab', count: 1, value: 2 },
    ]);
  });

  it('orders by count desc, then name asc on ties -- a stable pill order', () => {
    const stats = countBySource([
      row('Scarab', 1), row('Currency', 1), row('Fragment', 1), row('Fragment', 1),
    ]);
    expect(stats.map((s) => s.source)).toEqual(['Fragment', 'Currency', 'Scarab']);
  });
});

describe('medianBySource (the source cards\' heat tint)', () => {
  it('returns the middle value for odd counts, the midpoint for even', () => {
    const medians = medianBySource([
      row('Currency', 100), row('Currency', 1), row('Currency', 3),
      row('Scarab', 2), row('Scarab', 10),
    ]);
    expect(medians.get('Currency')).toBe(3);
    expect(medians.get('Scarab')).toBe(6);
  });

  it('is robust to one huge outlier -- the whole point of median over mean', () => {
    const medians = medianBySource([
      row('SkillGem', 1), row('SkillGem', 1), row('SkillGem', 1_000_000),
    ]);
    expect(medians.get('SkillGem')).toBe(1);
  });

  it('keeps sources independent and handles empty input', () => {
    expect(medianBySource([])).toEqual(new Map());
    const medians = medianBySource([row('A', 5), row('B', 7)]);
    expect(medians.get('A')).toBe(5);
    expect(medians.get('B')).toBe(7);
  });
});
