// tests/ui/rowfilter.test.ts
//
// The compare page's item filters. Everything here is a pure function of an
// already-computed Row, so the fixtures are hand-built minimal rows -- no
// filter file, no compare run.
//
// The two claims worth pinning hardest:
//  - status reads Row.mineVisibility/theirsVisibility (the aggregate across
//    every enumerated world), NOT row.a.visibility (one representative world).
//    Filtering on the representative would assert a verdict the comparator
//    explicitly declined to make.
//  - a row whose two sides were decided by differently-tagged rules belongs to
//    BOTH categories, and the card counts say so.
import { describe, expect, it } from 'vitest';

import type { Block, Outcome, Row, Style, Visibility } from '../../src/engine/types';
import {
  bucketize, countByCategory, hasRowFilters, matchesCategory, matchesExceptCategory,
  NO_ROW_FILTERS, ruleCategory, sideSound, sideVisibility, SOUND_ANY, SOUND_NONE, soundOptions,
} from '../../src/ui/lib/rowfilter';

function block(type: string | null): Block {
  return {
    kind: 'Show', enabled: true,
    tag: type === null ? null : { type, tier: null, style: null },
    conditions: [], actions: [], unrecognized: [], unevaluatable: false, line: 1, raw: '',
  };
}

function style(over: Partial<Style> = {}): Style {
  return {
    textColor: null, borderColor: null, bgColor: null, fontSize: 32, minimapIcon: null,
    beam: null, sound: null, builtinSound: null, disableDropSound: false, ...over,
  };
}

function outcome(over: Partial<Outcome> = {}): Outcome {
  return {
    visibility: 'show', style: style(), decidedBy: null, accumulated: [],
    uncertainBecause: [], styleUncertain: false, styleUncertainBecause: [], ...over,
  };
}

interface RowSpec {
  name?: string;
  mine?: Visibility | null;
  theirs?: Visibility | null;
  a?: Outcome | null;
  b?: Outcome | null;
  bucket?: Row['bucket'];
}

function row({ name = 'Divine Orb', mine = 'show', theirs = 'show', a, b, bucket = 'bothShowSame' }: RowSpec): Row {
  return {
    item: { name, classCandidates: null, isPattern: false },
    a: a === undefined ? outcome() : a,
    b: b === undefined ? outcome() : b,
    bucket,
    mineVisibility: mine,
    theirsVisibility: theirs,
    visibilityDecided: mine !== null && theirs !== null,
  };
}

describe('ruleCategory (the top-level $type-> of the deciding rule)', () => {
  it('keeps only the top level of a nested tag', () => {
    expect(ruleCategory(outcome({ decidedBy: block('jewels->clustereco') }))).toBe('jewels');
  });

  it('passes a flat tag through unchanged', () => {
    expect(ruleCategory(outcome({ decidedBy: block('currency') }))).toBe('currency');
  });

  it('names the non-answers rather than inventing a category', () => {
    expect(ruleCategory(outcome({ decidedBy: null }))).toBe('(no deciding rule)');
    expect(ruleCategory(null)).toBe('(no deciding rule)');
    expect(ruleCategory(outcome({ decidedBy: block(null) }))).toBe('(untagged rule)');
  });
});

describe('sideVisibility (the aggregate, never the representative world)', () => {
  it('reports the decided per-side visibility', () => {
    const r = row({ mine: 'hide', theirs: 'show' });
    expect(sideVisibility(r, 'mine')).toBe('hide');
    expect(sideVisibility(r, 'theirs')).toBe('show');
  });

  it('reports "uncertain" when the worlds disagreed, even though row.a shows a verdict', () => {
    // The exact trap: the representative world says 'show', but the comparator
    // could not pin the side down, so mineVisibility is null.
    const r = row({ mine: null, a: outcome({ visibility: 'show' }) });
    expect(r.a?.visibility).toBe('show');
    expect(sideVisibility(r, 'mine')).toBe('uncertain');
    expect(matchesExceptCategory(r, { ...NO_ROW_FILTERS, mineStatus: 'show' })).toBe(false);
    expect(matchesExceptCategory(r, { ...NO_ROW_FILTERS, mineStatus: 'uncertain' })).toBe(true);
  });
});

describe('sideSound', () => {
  const custom = outcome({ style: style({ sound: { file: '3uniques.mp3', volume: 300, optional: false } }) });
  const builtin = outcome({ style: style({ builtinSound: { id: '6', volume: 300, positional: false } }) });

  it('keys custom sounds by file name and built-ins by #id', () => {
    const r = row({ a: custom, b: builtin });
    expect(sideSound(r, 'mine')).toBe('3uniques.mp3');
    expect(sideSound(r, 'theirs')).toBe('#6');
  });

  it('is null for silence and for a missing outcome', () => {
    expect(sideSound(row({ a: outcome(), b: null }), 'mine')).toBeNull();
    expect(sideSound(row({ a: outcome(), b: null }), 'theirs')).toBeNull();
  });

  it('offers each side only the sounds THAT side plays', () => {
    const rows = [row({ a: custom, b: builtin }), row({ a: outcome(), b: outcome() })];
    expect(soundOptions(rows, 'mine')).toEqual(['3uniques.mp3']);
    expect(soundOptions(rows, 'theirs')).toEqual(['#6']);
  });
});

describe('matchesExceptCategory', () => {
  const loud = outcome({ style: style({ sound: { file: '3uniques.mp3', volume: 300, optional: false } }) });

  it('passes everything under the empty filter', () => {
    expect(matchesExceptCategory(row({}), NO_ROW_FILTERS)).toBe(true);
    expect(hasRowFilters(NO_ROW_FILTERS)).toBe(false);
  });

  it('matches the item name case-insensitively on a substring', () => {
    const r = row({ name: 'Divine Orb' });
    expect(matchesExceptCategory(r, { ...NO_ROW_FILTERS, query: 'vine or' })).toBe(true);
    expect(matchesExceptCategory(r, { ...NO_ROW_FILTERS, query: '  DIVINE  ' })).toBe(true);
    expect(matchesExceptCategory(r, { ...NO_ROW_FILTERS, query: 'chaos' })).toBe(false);
  });

  it('ANDs the two sides -- the conjunction the per-side controls exist for', () => {
    // Mine hides it silently; theirs shows it and announces it.
    const r = row({ mine: 'hide', theirs: 'show', a: outcome({ visibility: 'hide' }), b: loud });
    expect(matchesExceptCategory(r, { ...NO_ROW_FILTERS, mineStatus: 'hide', theirsSound: SOUND_ANY })).toBe(true);
    expect(matchesExceptCategory(r, { ...NO_ROW_FILTERS, mineStatus: 'hide', theirsSound: SOUND_NONE })).toBe(false);
    expect(matchesExceptCategory(r, { ...NO_ROW_FILTERS, mineStatus: 'show', theirsSound: SOUND_ANY })).toBe(false);
  });

  it('ignores the category selection -- that is the faceting stage', () => {
    const r = row({ a: outcome({ decidedBy: block('currency') }), b: outcome({ decidedBy: block('currency') }) });
    expect(matchesExceptCategory(r, { ...NO_ROW_FILTERS, category: 'gems' })).toBe(true);
    expect(matchesCategory(r, 'gems')).toBe(false);
    expect(matchesCategory(r, 'currency')).toBe(true);
    expect(matchesCategory(r, null)).toBe(true);
  });
});

describe('countByCategory', () => {
  it('sorts by count desc, then name', () => {
    const currency = outcome({ decidedBy: block('currency') });
    const gems = outcome({ decidedBy: block('gems') });
    const stats = countByCategory([
      row({ name: 'a', a: currency, b: currency }),
      row({ name: 'b', a: currency, b: currency }),
      row({ name: 'c', a: gems, b: gems }),
    ]);
    expect(stats).toEqual([
      { category: 'currency', count: 2 },
      { category: 'gems', count: 1 },
    ]);
  });

  it('counts a split-category row under BOTH of its categories', () => {
    const r = row({
      a: outcome({ decidedBy: block('currency->t1') }),
      b: outcome({ decidedBy: block('anyremaining') }),
    });
    expect(countByCategory([r])).toEqual([
      { category: 'anyremaining', count: 1 },
      { category: 'currency', count: 1 },
    ]);
    expect(matchesCategory(r, 'currency')).toBe(true);
    expect(matchesCategory(r, 'anyremaining')).toBe(true);
  });
});

describe('bucketize', () => {
  it('re-groups rows into all eight buckets, empty ones included', () => {
    const buckets = bucketize([
      row({ name: 'a', bucket: 'onlyMineShows' }),
      row({ name: 'b', bucket: 'onlyMineShows' }),
      row({ name: 'c', bucket: 'uncertain' }),
    ]);
    expect(Object.keys(buckets)).toHaveLength(8);
    expect(buckets.onlyMineShows.map((r) => r.item.name)).toEqual(['a', 'b']);
    expect(buckets.uncertain).toHaveLength(1);
    expect(buckets.bothShowSame).toEqual([]);
  });

  it('does not share array identity between two calls', () => {
    expect(bucketize([]).bothHide).not.toBe(bucketize([]).bothHide);
  });
});
