// tests/ui/heat.test.ts
//
// The Value column's price heatmap. The color rules here are commitments, not
// styling: 7 bins max, one hue light->dark, dark mode flips the anchor, and
// the ink inside a tinted cell always clears WCAG AA (4.5:1) -- pinned so a
// future ramp tweak cannot silently ship unreadable cells.
import { describe, expect, it } from 'vitest';

import {
  HEAT_BINS, HEAT_RAMP, buildHeatScale, contrastRatio, heatGradient, heatSwatch, relativeLuminance,
} from '../../src/ui/economy/heat';

describe('HEAT_RAMP (the documented sequential ramp)', () => {
  it('has exactly HEAT_BINS steps -- at most 7 color classes may carry meaning', () => {
    expect(HEAT_RAMP).toHaveLength(HEAT_BINS);
    expect(HEAT_BINS).toBeLessThanOrEqual(7);
  });

  it('is strictly light -> dark (monotone luminance), i.e. one hue, no rainbow', () => {
    for (let i = 1; i < HEAT_RAMP.length; i++) {
      expect(relativeLuminance(HEAT_RAMP[i])).toBeLessThan(relativeLuminance(HEAT_RAMP[i - 1]));
    }
  });
});

describe('heatSwatch', () => {
  it('anchors light mode at the light end and flips the anchor in dark mode', () => {
    expect(heatSwatch(0, 'light').bg).toBe(HEAT_RAMP[0]);
    expect(heatSwatch(HEAT_BINS - 1, 'light').bg).toBe(HEAT_RAMP[HEAT_BINS - 1]);
    expect(heatSwatch(0, 'dark').bg).toBe(HEAT_RAMP[HEAT_BINS - 1]);
    expect(heatSwatch(HEAT_BINS - 1, 'dark').bg).toBe(HEAT_RAMP[0]);
  });

  it('clamps out-of-range bins instead of exploding', () => {
    expect(heatSwatch(-5, 'light').bg).toBe(HEAT_RAMP[0]);
    expect(heatSwatch(99, 'light').bg).toBe(HEAT_RAMP[HEAT_BINS - 1]);
  });

  it('picks an ink with >= 4.5:1 (WCAG AA) contrast on every bin in both modes', () => {
    for (const mode of ['light', 'dark'] as const) {
      for (let bin = 0; bin < HEAT_BINS; bin++) {
        const { bg, ink } = heatSwatch(bin, mode);
        expect(contrastRatio(bg, ink), `bin ${bin} (${mode}): ${ink} on ${bg}`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });
});

describe('heatGradient', () => {
  it('contains every ramp step, reversed for dark mode', () => {
    const light = heatGradient('light');
    const dark = heatGradient('dark');
    for (const hex of HEAT_RAMP) {
      expect(light).toContain(hex);
      expect(dark).toContain(hex);
    }
    expect(light.indexOf(HEAT_RAMP[0])).toBeLessThan(light.indexOf(HEAT_RAMP[HEAT_BINS - 1]));
    expect(dark.indexOf(HEAT_RAMP[0])).toBeGreaterThan(dark.indexOf(HEAT_RAMP[HEAT_BINS - 1]));
  });
});

describe('buildHeatScale', () => {
  it('returns null when there is nothing to color', () => {
    expect(buildHeatScale([])).toBeNull();
    expect(buildHeatScale([0, -1])).toBeNull(); // no positive values
    expect(buildHeatScale([5, 5, 5])).toBeNull(); // no range
  });

  it('ignores non-positive values when finding the domain', () => {
    const scale = buildHeatScale([0, -3, 1, 1000]);
    expect(scale).not.toBeNull();
    expect(scale?.min).toBe(1);
    expect(scale?.max).toBe(1000);
  });

  it('maps the ends of the domain to the end bins', () => {
    const scale = buildHeatScale([1, 1000]);
    expect(scale?.bin(1)).toBe(0);
    expect(scale?.bin(1000)).toBe(HEAT_BINS - 1);
  });

  it('is a LOG scale: each decade of a 7-decade domain is its own bin', () => {
    const scale = buildHeatScale([1, 10_000_000]);
    for (let decade = 0; decade < 7; decade++) {
      // Sample inside the decade (sqrt(10) above its floor), away from edges.
      expect(scale?.bin(10 ** (decade + 0.5))).toBe(decade);
    }
  });

  it('is monotonic and clamps below/above the domain', () => {
    const scale = buildHeatScale([2, 90_000]);
    expect(scale).not.toBeNull();
    if (!scale) return;
    let prev = -1;
    for (const v of [0.001, 2, 5, 20, 200, 2000, 20_000, 90_000, 1e9]) {
      const bin = scale.bin(v);
      expect(bin).toBeGreaterThanOrEqual(prev);
      expect(bin).toBeGreaterThanOrEqual(0);
      expect(bin).toBeLessThanOrEqual(HEAT_BINS - 1);
      prev = bin;
    }
    expect(scale.bin(0.001)).toBe(0); // below-domain clamps to the cheap bin
    expect(scale.bin(1e9)).toBe(HEAT_BINS - 1); // above-domain clamps to the top
  });
});
