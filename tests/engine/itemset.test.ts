import { describe, expect, it } from 'vitest';

import { deriveItemSet, parseFilter } from '../../src/engine/index';
import type { Item } from '../../src/engine/types';
import { realFilterText } from './helpers';

const byName = (items: Item[]): Record<string, Item | undefined> => {
  const out: Record<string, Item | undefined> = {};
  for (const i of items) out[i.name] = i;
  return out;
};

describe('item-set derivation (unit)', () => {
  it('exact BaseType== names become concrete items', () => {
    const { blocks } = parseFilter('Show\n\tBaseType == "Divine Orb" "Chaos Orb"\n');
    const r = deriveItemSet([blocks]);
    expect(r.items.map((i) => i.name).sort()).toEqual(['Chaos Orb', 'Divine Orb']);
  });

  it('substring pattern expands against the concrete pool, across filters', () => {
    const a = parseFilter('Show\n\tBaseType == "Omen of Chance" "Omen Sceptre"\n').blocks;
    const b = parseFilter('Show\n\tBaseType "Omen "\n').blocks;
    const r = deriveItemSet([a, b]);
    const names = r.items.filter((i) => !i.isPattern).map((i) => i.name).sort();
    expect(names).toEqual(['Omen Sceptre', 'Omen of Chance']);
  });

  it('a pattern expanding to nothing survives as a pattern-item', () => {
    const { blocks } = parseFilter('Show\n\tBaseType "Nonexistent "\n');
    const r = deriveItemSet([blocks]);
    expect(r.items.length).toBe(1);
    expect(r.items[0].isPattern).toBe(true);
    expect(r.coverage.patternsUnexpanded).toBe(1);
  });

  it('classCandidates is seeded from blocks pinning BaseType== and Class together', () => {
    const { blocks } = parseFilter('Show\n\tClass == "Currency"\n\tBaseType == "Divine Orb"\n');
    const r = deriveItemSet([blocks]);
    expect(r.items[0].classCandidates).toEqual(['Currency']);
    expect(r.coverage.singleCandidate).toBe(1);
  });

  it('a Class condition with multiple values yields a multi-value candidate set', () => {
    // Reproduces NeverSink's currency pin: Class == "Incubators" "Stackable Currency".
    const { blocks } = parseFilter(
      'Show\n\tClass == "Incubators" "Stackable Currency"\n\tBaseType == "Mirror of Kalandra"\n',
    );
    const r = deriveItemSet([blocks]);
    expect(r.items[0].classCandidates?.slice().sort()).toEqual(['Incubators', 'Stackable Currency']);
    expect(r.coverage.multiCandidate).toBe(1);
  });

  it('a singleton set wins over a disjoint multi-class catch-all, regardless of encounter order (Emerald case)', () => {
    const catchAll = 'Show\n\tClass == "A" "B" "C" "D" "E" "F" "G" "H" "I" "J"\n\tBaseType == "Emerald"\n';
    const dedicated = 'Show\n\tClass == "Jewels"\n\tBaseType == "Emerald"\n';

    const r1 = deriveItemSet([parseFilter(catchAll).blocks, parseFilter(dedicated).blocks]);
    expect(r1.items[0].classCandidates).toEqual(['Jewels']);

    const r2 = deriveItemSet([parseFilter(dedicated).blocks, parseFilter(catchAll).blocks]);
    expect(r2.items[0].classCandidates).toEqual(['Jewels']);
  });

  // Regression for the CRITICAL soundness defect AND its amendment: the old "smallest
  // set wins" rule picked ONE of two DISJOINT multi-class sets and silently asserted a
  // class the item might not have. An intermediate rule fixed that by taking the UNION --
  // but a union is ALSO unsound: it asserts the item must be one of the observed classes,
  // which is the same co-occurrence fallacy in different clothes.
  it('two DIFFERENT singletons naming the same item conflict -> null, not a union, not a coin-flip', () => {
    const first = 'Show\n\tClass == "Foo"\n\tBaseType == "Widget"\n';
    const second = 'Show\n\tClass == "Bar"\n\tBaseType == "Widget"\n';
    const r = deriveItemSet([parseFilter(first).blocks, parseFilter(second).blocks]);
    expect(r.items[0].classCandidates).toBe(null);
  });

  it('two disjoint multi-class sets naming the same item -> null, not the union, not the smaller set', () => {
    // Reproduces the real defect: NeverSink's 7-class and 10-class equipment-slot
    // partitions both naming the same BaseType list.
    const sevenClass =
      'Show\n\tClass == "Body Armours" "Bows" "Crossbows" "Quarterstaves" "Staves" "Talismans" "Two Hand Maces"\n\tBaseType == "Tawhoan Tower Shield"\n';
    const tenClass =
      'Show\n\tClass == "Boots" "Bucklers" "Foci" "Gloves" "Helmets" "One Hand Maces" "Sceptres" "Shields" "Spears" "Wands"\n\tBaseType == "Tawhoan Tower Shield"\n';
    const r = deriveItemSet([parseFilter(sevenClass).blocks, parseFilter(tenClass).blocks]);
    expect(r.items[0].classCandidates).toBe(null);
  });

  it('a block with two exact Class== conditions has BOTH harvested, not just the first', () => {
    // The Class harvest used to take only the first exact `Class ==` condition per block;
    // a second one would be silently dropped. If the second were dropped, this would
    // incorrectly resolve to ['Foo'] instead of null.
    const { blocks } = parseFilter('Show\n\tClass == "Foo"\n\tClass == "Bar"\n\tBaseType == "Widget"\n');
    const r = deriveItemSet([blocks]);
    expect(r.items[0].classCandidates).toBe(null);
  });

  it('nested Class sets: the subset wins, not the superset', () => {
    const narrow = 'Show\n\tClass == "A" "B"\n\tBaseType == "Widget"\n';
    const wide = 'Show\n\tClass == "A" "B" "C"\n\tBaseType == "Widget"\n';
    const r = deriveItemSet([parseFilter(narrow).blocks, parseFilter(wide).blocks]);
    expect(r.items[0].classCandidates?.slice().sort()).toEqual(['A', 'B']);
  });

  it('a bare (substring) Class condition co-located with an exact BaseType== is not harvested', () => {
    // op === null here (bare `Class "Curr"`), not an exact `Class ==` list of literal
    // class names -- folding it in would treat a substring token as if it were a real
    // class name.
    const { blocks } = parseFilter('Show\n\tClass "Curr"\n\tBaseType == "Mystery Item"\n');
    const r = deriveItemSet([blocks]);
    expect(r.items[0].classCandidates).toBe(null);
    expect(r.coverage.noCandidate).toBe(1);
  });

  it('an item named in no Class-bearing block gets classCandidates null', () => {
    const { blocks } = parseFilter('Show\n\tBaseType == "Plain Item"\n');
    const r = deriveItemSet([blocks]);
    expect(r.items[0].classCandidates).toBe(null);
    expect(r.coverage.noCandidate).toBe(1);
  });
});

describe('item-set derivation (golden, against the real filter)', () => {
  it('BaseType "Omen " matches the weapon too (game behaviour, not a bug)', () => {
    const { blocks } = parseFilter(realFilterText());
    const { items } = deriveItemSet([blocks]);
    const names = items.map((i) => i.name);
    expect(names.includes('Omen Sceptre')).toBe(true);
    expect('Omen Sceptre'.includes('Omen ')).toBe(true);
    expect(names.includes('Liquid Verisium')).toBe(true);
  });

  it('classCandidates resolves a useful share of items', () => {
    const { blocks } = parseFilter(realFilterText());
    const { coverage } = deriveItemSet([blocks]);
    expect(coverage.singleCandidate + coverage.multiCandidate).toBeGreaterThan(0);
  });

  // Measured after the amended rule (case 4: conflict -> null, not union). singleCandidate
  // is untouched; multiCandidate drops by exactly the 106 items whose only evidence was the
  // disjoint 7-vs-10-class equipment split (they used to get the 17-class union).
  it('coverage numbers are pinned against the real filter (regression guard)', () => {
    const { blocks } = parseFilter(realFilterText());
    const { coverage } = deriveItemSet([blocks]);
    expect(coverage).toEqual({
      total: 1170,
      singleCandidate: 269,
      multiCandidate: 282,
      noCandidate: 619,
      patterns: 20,
      patternsUnexpanded: 6,
    });
  });

  it('Divine Orb, Chaos Orb, Exalted Orb and Mirror of Kalandra resolve to the currency candidate set', () => {
    const { blocks } = parseFilter(realFilterText());
    const { items } = deriveItemSet([blocks]);
    const map = byName(items);
    const expected = ['Incubators', 'Stackable Currency'];
    for (const name of ['Divine Orb', 'Chaos Orb', 'Exalted Orb', 'Mirror of Kalandra']) {
      const it2 = map[name];
      expect(it2, `${name} must be in the item set`).toBeTruthy();
      expect(it2?.classCandidates, `${name} must have non-null classCandidates`).toBeTruthy();
      expect(it2?.classCandidates?.slice().sort()).toEqual(expected);
    }
  });

  it('Emerald resolves to the single Jewels class, not the 10-class catch-all list', () => {
    const { blocks } = parseFilter(realFilterText());
    const { items } = deriveItemSet([blocks]);
    const emerald = items.find((i) => i.name === 'Emerald');
    expect(emerald).toBeTruthy();
    expect(emerald?.classCandidates).toEqual(['Jewels']);
  });

  // The real filter emits the same 60-name BaseType list (L324/L338) in two enabled
  // sibling blocks split by DISJOINT Class sets. The amended rule declines to assert at
  // all: classCandidates must be null, and the evaluator reports `unknown` instead of a
  // confident (and, for the ring/tablet family, actively wrong) answer.
  it('Tawhoan Tower Shield and Unset Ring resolve to null (conflicting evidence), not a union', () => {
    const { blocks } = parseFilter(realFilterText());
    const { items } = deriveItemSet([blocks]);
    const map = byName(items);
    for (const name of ['Tawhoan Tower Shield', 'Unset Ring']) {
      expect(map[name], `${name} must be in the item set`).toBeTruthy();
      expect(map[name]?.classCandidates, `${name} candidates must be null, not a union`).toBe(null);
    }
  });

  it('the full conflicting-evidence family (shields, bucklers, rings, jewels, charms, tablets) is null', () => {
    const { blocks } = parseFilter(realFilterText());
    const { items } = deriveItemSet([blocks]);
    const map = byName(items);
    const names = [
      'Tawhoan Tower Shield', 'Desert Buckler', 'Blacksteel Crest Shield', 'Golden Targe',
      'Unset Ring', 'Ring', 'Two-Stone Ring', 'Diamond', 'Time-Lost Diamond', 'Timeless Jewel',
      'Primal Markings', 'Silver Charm', 'Abyss Tablet', 'Irradiated Tablet', 'Ritual Tablet', 'Temple Tablet',
    ];
    for (const name of names) {
      expect(map[name], `${name} must be in the item set`).toBeTruthy();
      expect(map[name]?.classCandidates, `${name} candidates must be null`).toBe(null);
    }
  });
});
