// Golden tests against the REAL NeverSink 1.0.0a stock tiers for PoE2 1.0 on
// disk (poe2/1.0/neversink/, byte-for-byte upstream). Every number was MEASURED
// by running the engine over those exact files. They change only when that
// folder is deliberately re-imported (a NeverSink re-release) -- and then every
// number must be RE-MEASURED, not patched to taste.
//
// What "the tooling supports 1.0" means, pinned:
//   - the parser reads every line of every tier (no new keyword slipped by),
//   - the self-compare invariant holds on 1.0 (zero difference buckets),
//   - the user's CURRENT 0.10.3-based filter compares against 1.0 without the
//     engine's assertPinned backstop firing, and
//   - the update CLI finds the 1.0 stock for a 1.0 export.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import { findStock, GAME_CONFIGS, headerField, loadStockBases, normalizeTier } from '../../src/cli/update';
import { compare, DEFAULT_CONTEXT, deriveItemSet, detectGame, parseFilter } from '../../src/engine/index';
import { realFilterText, ROOT } from './helpers';

const TIERS = [
  '0-SOFT', '1-REGULAR', '2-SEMI-STRICT', '3-STRICT', '4-VERY-STRICT', '5-UBER-STRICT', '6-UBER-PLUS-STRICT',
] as const;

/** READ-ONLY. Upstream stock, never edited in place. */
const tierText = (t: string): string =>
  readFileSync(join(ROOT, 'poe2', '1.0', 'neversink', `NeverSink's filter 2 - ${t}.filter`), 'utf8');

describe('PoE2 1.0 -- NeverSink 1.0.0a stock tiers', () => {
  it('all 7 tiers are PoE2, VERSION 1.0.0a, and declare their own TYPE', () => {
    for (const t of TIERS) {
      const text = tierText(t);
      expect(detectGame(text)).toBe('poe2');
      expect(headerField(text, 'VERSION')).toBe('1.0.0a');
      expect(normalizeTier(headerField(text, 'TYPE'))).toBe(t);
    }
  });

  // 1.0 adds item names and classes ("Tower Shields", "Traps", "One Hand
  // Swords", ...), not DSL keywords: the census is unchanged from 0.10.3.
  it('EVERY line of every tier is understood -- the keyword census covers 1.0.0a', () => {
    const measured = TIERS.map((t) => {
      const r = parseFilter(tierText(t));
      const active = r.blocks.filter((b) => b.enabled);
      return {
        t,
        unparsed: r.unparsed.length,
        blocks: r.blocks.length,
        active: active.length,
        ambiguous: r.ambiguousDisabled.length,
        unevaluatable: active.filter((b) => b.unevaluatable).length,
      };
    });
    expect(measured).toEqual([
      { t: '0-SOFT', unparsed: 0, blocks: 547, active: 481, ambiguous: 4, unevaluatable: 0 },
      { t: '1-REGULAR', unparsed: 0, blocks: 547, active: 477, ambiguous: 4, unevaluatable: 0 },
      { t: '2-SEMI-STRICT', unparsed: 0, blocks: 547, active: 472, ambiguous: 4, unevaluatable: 0 },
      { t: '3-STRICT', unparsed: 0, blocks: 547, active: 453, ambiguous: 4, unevaluatable: 0 },
      { t: '4-VERY-STRICT', unparsed: 0, blocks: 547, active: 402, ambiguous: 7, unevaluatable: 0 },
      { t: '5-UBER-STRICT', unparsed: 0, blocks: 547, active: 318, ambiguous: 13, unevaluatable: 0 },
      { t: '6-UBER-PLUS-STRICT', unparsed: 0, blocks: 547, active: 280, ambiguous: 14, unevaluatable: 0 },
    ]);
  });

  it('5-UBER-STRICT: stock uses only built-in sounds -- no CustomAlertSound to ship', () => {
    const active = parseFilter(tierText('5-UBER-STRICT')).blocks.filter((b) => b.enabled);
    const count = (kw: string): number =>
      active.reduce((acc, b) => acc + b.actions.filter((a) => a.keyword === kw).length, 0);
    expect(active.filter((b) => b.kind === 'Show').length).toBe(283);
    expect(active.filter((b) => b.kind === 'Hide').length).toBe(35);
    expect(count('Continue')).toBe(39);
    expect(count('PlayAlertSound')).toBe(190);
    expect(count('CustomAlertSound')).toBe(0);
  });

  it('5-UBER-STRICT self-compare: zero difference buckets, nothing uncertain, nothing over the bound', () => {
    const { blocks } = parseFilter(tierText('5-UBER-STRICT'));
    const set = deriveItemSet([blocks]);
    expect(set.coverage).toEqual({
      total: 1361,
      singleCandidate: 435,
      multiCandidate: 228,
      noCandidate: 698,
      patterns: 20,
      patternsUnexpanded: 6,
    });
    const r = compare(blocks, blocks, set.items, DEFAULT_CONTEXT);
    expect(r.buckets.onlyMineShows.length).toBe(0);
    expect(r.buckets.onlyTheirsShows.length).toBe(0);
    expect(r.buckets.bothShowDiffer.length).toBe(0);
    expect(r.buckets.bothHideSoundDiffer.length).toBe(0);
    expect(r.buckets.bothShowSame.length).toBe(691);
    expect(r.buckets.bothHide.length).toBe(49);
    expect(r.buckets.agreeVisibilityUnknown.length).toBe(621);
    expect(r.buckets.uncertain.length).toBe(0);
    expect(r.boundExceededItems).toBe(0);
  });

  it('cross-tier: SEMI-STRICT vs VERY-STRICT -- strictness only ever hides more', () => {
    const semi = parseFilter(tierText('2-SEMI-STRICT')).blocks;
    const very = parseFilter(tierText('4-VERY-STRICT')).blocks;
    const { items } = deriveItemSet([semi, very]);
    const r = compare(semi, very, items, DEFAULT_CONTEXT);
    expect(r.totals.total).toBe(1417);
    expect(r.buckets.onlyMineShows.length).toBe(34);
    expect(r.buckets.onlyTheirsShows.length).toBe(0);
    expect(r.buckets.bothShowDiffer.length).toBe(0);
    expect(r.buckets.uncertain.length).toBe(221);
    expect(r.boundExceededItems).toBe(0);
  });

  // The comparison the user will actually make on upgrade day: their current
  // 0.10.3-based FilterBlade export against 1.0. It must COMPLETE (the engine's
  // assertPinned backstop throws on an un-surfaced uncertainty) and stay inside
  // the enumeration bound.
  it('the current 0.10.3-based filter compares against 1.0 UBER-STRICT without an engine error', () => {
    const cur = parseFilter(realFilterText()).blocks;
    const uber = parseFilter(tierText('5-UBER-STRICT')).blocks;
    const { items } = deriveItemSet([cur, uber]);
    const r = compare(cur, uber, items, DEFAULT_CONTEXT);
    expect(r.totals.total).toBe(1383);
    expect(r.boundExceededItems).toBe(0);
    expect(r.buckets.onlyTheirsShows.length).toBe(171);
    expect(r.buckets.onlyMineShows.length).toBe(0);
  });
});

describe('PoE2 1.0 -- the update CLI finds each release\'s own stock on disk', () => {
  const bases = loadStockBases(ROOT, GAME_CONFIGS.poe2);

  it('loads the primary 0.5 stock first, then 1.0 -- 7 tiers each', () => {
    const byDir = (dir: string) => bases.filter((b) => b.dir === dir);
    expect(byDir(join('poe2', '0.5', 'neversink')).map((b) => b.version)).toEqual(Array(7).fill('0.10.3'));
    expect(byDir(join('poe2', '1.0', 'neversink')).map((b) => b.version)).toEqual(Array(7).fill('1.0.0a'));
    expect(bases[0]?.dir).toBe(GAME_CONFIGS.poe2.stockDirRel);
  });

  it('a 1.0.0a export resolves to 1.0 stock; the 0.10.3-based current filter to 0.5 stock', () => {
    expect(findStock('5-UBER-STRICT', bases, '1.0.0a.2026.346.1')?.dir).toBe(join('poe2', '1.0', 'neversink'));
    expect(findStock('5-UBER-STRICT', bases, headerField(realFilterText(), 'VERSION'))?.dir)
      .toBe(join('poe2', '0.5', 'neversink'));
  });
});
