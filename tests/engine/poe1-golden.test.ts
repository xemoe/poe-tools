// Golden tests against the REAL PoE1 filter on disk (poe1/3.25/POE1_3_25.filter,
// stock NeverSink 5-UBER-STRICT v8.19.3). Every number here was MEASURED by
// running the engine over that exact file -- the same discipline as the PoE2
// goldens. They change only when that file deliberately changes (a NeverSink
// release, or the user's first FilterBlade export replacing the stock copy) --
// and then every number must be RE-MEASURED, not patched to taste.
import { describe, expect, it } from 'vitest';

import { compare, DEFAULT_CONTEXT, deriveItemSet, detectGame, parseFilter } from '../../src/engine/index';
import { poe1FilterText } from './helpers';

describe('PoE1 golden (against the real stock filter)', () => {
  it('detects as poe1', () => {
    expect(detectGame(poe1FilterText())).toBe('poe1');
  });

  it('block counts match the verified filter', () => {
    const { blocks } = parseFilter(poe1FilterText());
    const active = blocks.filter((b) => b.enabled);
    expect(blocks.length).toBe(880);
    expect(active.length).toBe(566);
    expect(active.filter((b) => b.kind === 'Show').length).toBe(450);
    expect(active.filter((b) => b.kind === 'Hide').length).toBe(116);
  });

  it('EVERY line is understood -- the PoE1 keyword census is complete for this file', () => {
    const r = parseFilter(poe1FilterText());
    expect(r.unparsed.map((u) => u.line)).toEqual([]);
    expect(r.ambiguousDisabled.length).toBe(10);
  });

  it('no enabled block is unevaluatable -- undecidable keywords are flagged NODES, not opaque blocks', () => {
    const { blocks } = parseFilter(poe1FilterText());
    expect(blocks.filter((b) => b.enabled && b.unevaluatable).length).toBe(0);
    // The undecidable-by-design census of this file, by keyword.
    const flagged: Record<string, number> = {};
    for (const b of blocks.filter((x) => x.enabled)) {
      for (const c of b.conditions.filter((x) => x.unevaluatable)) {
        flagged[c.keyword ?? '?'] = (flagged[c.keyword ?? '?'] ?? 0) + 1;
      }
    }
    expect(flagged).toEqual({
      HasInfluence: 8,
      SocketGroup: 1,
      Sockets: 6, // the letter forms ("3WWW", "AA", ...); the numeric ones are unflagged
      EnchantmentPassiveNode: 19,
    });
  });

  it('29 Continue statements and 369 PlayAlertSound lines in enabled blocks -- and no CustomAlertSound', () => {
    const { blocks } = parseFilter(poe1FilterText());
    const active = blocks.filter((b) => b.enabled);
    const count = (kw: string): number =>
      active.reduce((acc, b) => acc + b.actions.filter((a) => a.keyword === kw).length, 0);
    expect(count('Continue')).toBe(29);
    expect(count('PlayAlertSound')).toBe(369);
    // Stock PoE1 uses only built-in sounds. The moment this fails, the PoE1 side
    // has custom sounds -- and poe1/3.25/ needs the mp3s + a sound manifest.
    expect(count('CustomAlertSound')).toBe(0);
  });

  it('derives 2379 items with the measured class-evidence coverage', () => {
    const { blocks } = parseFilter(poe1FilterText());
    const set = deriveItemSet([blocks]);
    expect(set.coverage).toEqual({
      total: 2379,
      singleCandidate: 1120,
      multiCandidate: 591,
      noCandidate: 668,
      patterns: 30,
      patternsUnexpanded: 0,
    });
  });

  // The self-compare invariant: a filter compared against itself may NEVER
  // report a difference -- every row is agreement or honest uncertainty. This is
  // also where the multi-candidate class-world fix earns its keep: the first
  // ever run of this comparison crashed the engine-bug backstop on
  // "Murderous Eye Jewel" (candidates {Abyss Jewels, Jewels}).
  it('self-compare: zero difference buckets; bound-exceeded items are reported uncertain, never guessed', () => {
    const { blocks } = parseFilter(poe1FilterText());
    const set = deriveItemSet([blocks]);
    const r = compare(blocks, blocks, set.items, DEFAULT_CONTEXT);

    expect(r.buckets.onlyMineShows.length).toBe(0);
    expect(r.buckets.onlyTheirsShows.length).toBe(0);
    expect(r.buckets.bothShowDiffer.length).toBe(0);
    expect(r.buckets.bothHideSoundDiffer.length).toBe(0);

    expect(r.buckets.bothShowSame.length).toBe(934);
    expect(r.buckets.agreeVisibilityUnknown.length).toBe(709);
    expect(r.buckets.uncertain.length).toBe(736);
    // PoE1's stock filter is far more mod-fact-dense than PoE2's (115 distinct
    // HasExplicitMod facts vs the PoE2 file's handful): 731 items exceed the
    // 4096-world bound and are REPORTED as uncertain -- the honest answer, and
    // the documented cost of never sampling silently.
    expect(r.boundExceededItems).toBe(731);
    expect(r.hasExplicitModFactCount).toBe(115);
    expect(r.totals.mineShown).toBe(938);
    expect(r.totals.total).toBe(2379);
  });
});
