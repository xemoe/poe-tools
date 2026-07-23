// tests/ui/data.test.ts
//
// countBySource feeds the SourceCards pills; its structural parameter type
// means these fixtures carry only what the function reads.
import { describe, expect, it } from 'vitest';

import type { EconomySnapshot } from '../../src/engine/economy';
import {
  countBySource, displayUnits, fmtChange, fmtValue, medianBySource, oneDivineIn, rescaleThreshold,
  soundKey, unitRate,
} from '../../src/ui/economy/data';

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

describe('fmtChange (the 7d column, one token that never wraps)', () => {
  it('keeps one decimal for ordinary swings', () => {
    expect(fmtChange(12.34)).toBe('12.3%');
    expect(fmtChange(-99.9)).toBe('-99.9%');
    expect(fmtChange(999.94)).toBe('999.9%');
  });

  it('compacts four-digit-plus swings to a k suffix instead of wrapping', () => {
    expect(fmtChange(1000)).toBe('1.0k%');
    expect(fmtChange(5231)).toBe('5.2k%');
    expect(fmtChange(-1234.5)).toBe('-1.2k%');
  });
});

const snap = (primary: string, rates: Record<string, number>): EconomySnapshot => ({
  game: 'poe1', league: 'L', fetchedAt: '2026-07-18T00:00:00Z', primary, rates, lines: [],
});

describe('displayUnits (the Value unit toggle\'s choices)', () => {
  it('lists the primary first, then every rated currency, snapshot order', () => {
    expect(displayUnits(snap('chaos', { divine: 0.0016 }))).toEqual(['chaos', 'divine']);
    expect(displayUnits(snap('divine', { exalted: 426.4, chaos: 7.15 }))).toEqual(['divine', 'exalted', 'chaos']);
  });

  it('drops unusable rates (zero, negative, non-finite) instead of offering a broken unit', () => {
    expect(displayUnits(snap('chaos', { divine: 0, mirror: -5, exalted: NaN }))).toEqual(['chaos']);
  });

  it('never lists the primary twice even when rates redundantly include it', () => {
    expect(displayUnits(snap('chaos', { chaos: 1, divine: 0.0016 }))).toEqual(['chaos', 'divine']);
  });
});

describe('unitRate (primary -> display-unit multiplier)', () => {
  it('is 1 for the primary itself, even when rates redundantly include it', () => {
    expect(unitRate(snap('chaos', { chaos: 7, divine: 0.0016 }), 'chaos')).toBe(1);
  });

  it('is the snapshot rate for a rated unit', () => {
    expect(unitRate(snap('divine', { exalted: 426.4 }), 'exalted')).toBe(426.4);
  });

  it('is null for an unknown or unusable unit -- callers fall back, never guess', () => {
    const s = snap('chaos', { divine: 0, exalted: NaN });
    expect(unitRate(s, 'mirror')).toBeNull();
    expect(unitRate(s, 'divine')).toBeNull();
    expect(unitRate(s, 'exalted')).toBeNull();
  });
});

describe('rescaleThreshold (min-value follows the unit toggle)', () => {
  it('rewrites a typed threshold into the new unit so it keeps meaning the same price', () => {
    expect(rescaleThreshold('100', 1, 0.001617)).toBe('0.1617'); // 100c -> div
    expect(rescaleThreshold('1', 0.001617, 1)).toBe('618.429'); // 1 div -> c
  });

  it('round-trips without drifting', () => {
    const div = rescaleThreshold('50', 1, 0.001617);
    expect(rescaleThreshold(div, 0.001617, 1)).toBe('50');
  });

  it('passes non-numeric, empty, and zero text through untouched', () => {
    expect(rescaleThreshold('', 1, 0.001617)).toBe('');
    expect(rescaleThreshold('  ', 1, 0.001617)).toBe('  ');
    expect(rescaleThreshold('abc', 1, 0.001617)).toBe('abc');
    expect(rescaleThreshold('0', 1, 0.001617)).toBe('0');
  });

  it('stays plain decimal notation -- never scientific, no trailing zeros', () => {
    expect(rescaleThreshold('5000', 1, 426.4)).toBe('2132000');
    expect(rescaleThreshold('0.001', 1, 0.001617)).toBe('0.000001617');
  });
});

describe('oneDivineIn (the min-value input\'s default)', () => {
  it('is "1" when the display unit IS divine (poe2 primary, poe1 toggled)', () => {
    expect(oneDivineIn(snap('divine', { chaos: 618.4 }), 'divine')).toBe('1');
    expect(oneDivineIn(snap('chaos', { divine: 0.001617 }), 'divine')).toBe('1');
  });

  it('converts one divine into the display unit', () => {
    expect(oneDivineIn(snap('chaos', { divine: 0.001617 }), 'chaos')).toBe('618.429');
    expect(oneDivineIn(snap('divine', { chaos: 618.4 }), 'chaos')).toBe('618.4');
  });

  it('is "" when the snapshot cannot price a divine -- no default beats a wrong one', () => {
    expect(oneDivineIn(snap('chaos', {}), 'chaos')).toBe('');
    expect(oneDivineIn(snap('chaos', { divine: 0 }), 'chaos')).toBe('');
    expect(oneDivineIn(snap('chaos', { divine: 0.001617 }), 'mirror')).toBe('');
  });
});

describe('soundKey (the alert-sound filter\'s option key)', () => {
  const custom = { file: '3uniques.mp3', volume: 300, optional: false };
  const builtin = { id: '6', volume: 300, positional: false };

  it('is the file name for a custom sound, "#id" for a built-in one', () => {
    expect(soundKey({ style: { sound: custom, builtinSound: null } })).toBe('3uniques.mp3');
    expect(soundKey({ style: { sound: null, builtinSound: builtin } })).toBe('#6');
  });

  it('is null when the outcome plays nothing', () => {
    expect(soundKey({ style: { sound: null, builtinSound: null } })).toBeNull();
  });

  it('prefers the custom sound when a block carries both, matching the chips', () => {
    expect(soundKey({ style: { sound: custom, builtinSound: builtin } })).toBe('3uniques.mp3');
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
