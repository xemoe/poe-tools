// Golden tests against the REAL PoE1 filter on disk (poe1/3.29/POE1_3_29.filter,
// stock NeverSink 5-UBER-STRICT v8.20.0). Every number here was MEASURED by
// running the engine over that exact file -- the same discipline as the PoE2
// goldens. They change only when that file deliberately changes (a NeverSink
// release, or the user's first FilterBlade export replacing the stock copy) --
// and then every number must be RE-MEASURED, not patched to taste.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import { compare, DEFAULT_CONTEXT, deriveItemSet, detectGame, parseFilter } from '../../src/engine/index';
import { poe1FilterText, ROOT } from './helpers';

describe('PoE1 golden (against the real stock filter)', () => {
  it('detects as poe1', () => {
    expect(detectGame(poe1FilterText())).toBe('poe1');
  });

  it('block counts match the verified filter', () => {
    const { blocks } = parseFilter(poe1FilterText());
    const active = blocks.filter((b) => b.enabled);
    expect(blocks.length).toBe(892);
    expect(active.length).toBe(593);
    expect(active.filter((b) => b.kind === 'Show').length).toBe(481);
    expect(active.filter((b) => b.kind === 'Hide').length).toBe(112);
  });

  it('EVERY line is understood -- the PoE1 keyword census is complete for this file', () => {
    const r = parseFilter(poe1FilterText());
    expect(r.unparsed.map((u) => u.line)).toEqual([]);
    expect(r.ambiguousDisabled.length).toBe(11);
  });

  it('no enabled block is unevaluatable -- undecidable keywords are flagged NODES, not opaque blocks', () => {
    const { blocks } = parseFilter(poe1FilterText());
    expect(blocks.filter((b) => b.enabled && b.unevaluatable).length).toBe(0);
    // The flagged-node census of this file, by keyword. 8.20.0 enabled
    // the rgbsmall SocketGroup "RGB" blocks that 8.19.3 shipped disabled --
    // that is why SocketGroup grew from 1 to 3. The flag means "the evaluator
    // may honestly answer unknown here", not "always unknown": HasInfluence
    // and sockets-0 SocketGroup are DECIDED by their context knobs.
    const flagged: Record<string, number> = {};
    for (const b of blocks.filter((x) => x.enabled)) {
      for (const c of b.conditions.filter((x) => x.unevaluatable)) {
        flagged[c.keyword ?? '?'] = (flagged[c.keyword ?? '?'] ?? 0) + 1;
      }
    }
    expect(flagged).toEqual({
      HasInfluence: 7,
      SocketGroup: 3,
      Sockets: 3, // the letter forms ("3WWW", "AA", ...); the numeric ones are unflagged
      EnchantmentPassiveNode: 37,
    });
  });

  it('29 Continue statements and 399 PlayAlertSound lines in enabled blocks -- and no CustomAlertSound', () => {
    const { blocks } = parseFilter(poe1FilterText());
    const active = blocks.filter((b) => b.enabled);
    const count = (kw: string): number =>
      active.reduce((acc, b) => acc + b.actions.filter((a) => a.keyword === kw).length, 0);
    expect(count('Continue')).toBe(29);
    expect(count('PlayAlertSound')).toBe(399);
    // Stock PoE1 uses only built-in sounds. The moment this fails, the PoE1 side
    // has custom sounds -- and poe1/3.29/ needs the mp3s + a sound manifest.
    expect(count('CustomAlertSound')).toBe(0);
  });

  it('derives 2604 items with the measured class-evidence coverage', () => {
    const { blocks } = parseFilter(poe1FilterText());
    const set = deriveItemSet([blocks]);
    expect(set.coverage).toEqual({
      total: 2604,
      singleCandidate: 1139,
      multiCandidate: 795,
      noCandidate: 670,
      patterns: 30,
      patternsUnexpanded: 0,
    });
  });

  // The self-compare invariant: a filter compared against itself may NEVER
  // report a difference -- every row is agreement or honest uncertainty.
  it('self-compare: zero difference buckets; bound-exceeded items are reported uncertain, never guessed', () => {
    const { blocks } = parseFilter(poe1FilterText());
    const set = deriveItemSet([blocks]);
    const r = compare(blocks, blocks, set.items, DEFAULT_CONTEXT);

    expect(r.buckets.onlyMineShows.length).toBe(0);
    expect(r.buckets.onlyTheirsShows.length).toBe(0);
    expect(r.buckets.bothShowDiffer.length).toBe(0);
    expect(r.buckets.bothHideSoundDiffer.length).toBe(0);

    // 8.20.0 enabled SocketGroup "RGB" blocks with no Class gate. Under the
    // default sockets-0 context the evaluator decides those false (zero
    // sockets -> no socket group of any colors), so they do NOT umbrella the
    // whole filter into uncertainty. The influence and explicitMods knobs
    // complete that pattern (defaults 'None' decide HasInfluence and
    // HasExplicitMod gates false for the plain-drop preset): world enumeration
    // collapses to the class dimension, no item exceeds the bound any more,
    // and exactly ONE row stays honestly uncertain.
    expect(r.buckets.bothShowSame.length).toBe(1135);
    expect(r.buckets.bothHide.length).toBe(903);
    expect(r.buckets.agreeVisibilityUnknown.length).toBe(565);
    expect(r.buckets.uncertain.length).toBe(1);
    expect(r.boundExceededItems).toBe(0);
    expect(r.hasExplicitModFactCount).toBe(114);
    expect(r.totals.mineShown).toBe(1135);
    expect(r.totals.total).toBe(2604);
  });

  // THE USER-REPORTED SCENARIO, pinned: comparing two DIFFERENT stock
  // strictness tiers must produce decided show/hide differences. Before the
  // influence + explicitMods knobs, this exact pair reported 2660 of 2661
  // items 'uncertain' and ZERO rows in any difference bucket -- the class-
  // ungated `HasInfluence`/`HasExplicitMod` blocks umbrella'd every item.
  it('cross-tier golden: SEMI-STRICT vs VERY-STRICT reports real decided differences, not a wall of uncertain', () => {
    const tier = (name: string): string =>
      readFileSync(join(ROOT, 'poe1', '3.29', 'neversink', `NeverSink's filter - ${name}.filter`), 'utf8');
    const semi = parseFilter(tier('2-SEMI-STRICT')).blocks;
    const very = parseFilter(tier('4-VERY-STRICT')).blocks;
    const { items } = deriveItemSet([semi, very]);
    const r = compare(semi, very, items, DEFAULT_CONTEXT);

    expect(r.totals.total).toBe(2661);
    // Semi-strict (mine) shows strictly more than very-strict (theirs) -- the
    // one-sided bucket points the one way strictness can point.
    expect(r.buckets.onlyMineShows.length).toBe(88);
    expect(r.buckets.onlyTheirsShows.length).toBe(0);
    expect(r.buckets.bothShowDiffer.length).toBe(177);
    expect(r.buckets.uncertain.length).toBe(598);
    expect(r.boundExceededItems).toBe(0);
  });
});
