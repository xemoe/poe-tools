// Chunked compare -- the UI slices the item set and calls compare() per slice so
// the main thread can breathe between slices. mergeCompareResults() must make
// that indistinguishable from one monolithic compare() over the full item set:
// same rows, same buckets, same totals, on the REAL filters of both games.
import { describe, expect, it } from 'vitest';

import { compare, deriveItemSet, mergeCompareResults, parseFilter } from '../../src/engine/index';
import type { Item } from '../../src/engine/types';
import { EVAL_CTX, poe1FilterText, realFilterText } from './helpers';

// Deliberately not a divisor of either game's item count: forces an uneven
// final slice, the classic off-by-one habitat.
const CHUNK = 97;

function slices(items: Item[]): Item[][] {
  const out: Item[][] = [];
  for (let i = 0; i < items.length; i += CHUNK) out.push(items.slice(i, i + CHUNK));
  return out;
}

function goldenEquality(text: string): void {
  const blocks = parseFilter(text).blocks;
  const items = deriveItemSet([blocks, blocks]).items;

  const monolithic = compare(blocks, blocks, items, EVAL_CTX);
  const merged = mergeCompareResults(
    slices(items).map((slice) => compare(blocks, blocks, slice, EVAL_CTX)),
  );

  expect(merged).toEqual(monolithic);
}

describe('mergeCompareResults (chunked compare == monolithic compare)', () => {
  it('PoE2 real filter: merged chunked result equals the monolithic result', () => {
    goldenEquality(realFilterText());
  });

  it('PoE1 real filter: merged chunked result equals the monolithic result (incl. summed boundExceededItems)', () => {
    goldenEquality(poe1FilterText());
  });

  it('throws on zero parts instead of fabricating an empty result', () => {
    expect(() => mergeCompareResults([])).toThrow(/at least one/i);
  });
});
