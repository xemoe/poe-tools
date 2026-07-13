// src/engine/itemset.ts  (port of tools/engine/itemset.js -- behaviour-preserving)
import type { Block, Item, ItemSet } from './types';

// Derives the ITEM SET the two filters will be evaluated against, purely from
// the filters' own BaseType conditions -- this project has no external item
// database by design. `blockLists` is an array of Block[] (one per loaded
// filter); concrete names are pooled ACROSS all of them.
//
// Substring semantics (bare `BaseType "X"`, op === null) are reproduced
// exactly as the game applies them: a plain `.includes()` test against every
// concrete name known from either filter. `BaseType "Omen "` matches
// "Omen of Chance" AND "Omen Sceptre" (a weapon) because the trailing space
// only requires a following word, not a matching item category -- this is
// real game behaviour, not corrected here.
//
// Class resolution -- CANDIDATE SETS, not a single resolved class.
//
// The governing fact: a block matches `Class in S` AND `BaseType in B`. An item
// in `B` need not be in `S` -- the block simply never fires for it.
// Co-occurrence is not membership, and a union assumes the item must be one of
// the observed classes, which is exactly that fallacy. (An earlier rule --
// "smallest Class set wins" -- was UNSOUND and proven wrong on the real filter;
// so was its replacement, the UNION rule: `Unset Ring`, `Diamond`, `Timeless
// Jewel`, `Silver Charm` and the Tablets appear only inside a disjoint 7-vs-10
// equipment-slot split whose union contains no `Rings`/`Jewels`/`Charms`/
// `Tablet` entry at all, so the union would hand the evaluator a candidate set
// that EXCLUDES the item's true class and `Class == "Rings"` would confidently
// answer `false` for an actual ring. A confident wrong answer is worse than an
// honest `unknown`.)
//
// Given all DISTINCT Class VALUE SETS among enabled blocks that name an item
// via an exact `BaseType ==` (and pin the class via an exact `Class ==` --
// a bare/substring `Class` condition is never a literal list of class names
// and must never be folded in):
//
//   1. Exactly one distinct set is a SINGLETON (size 1) -> use it. A dedicated
//      claim about this one item, immune to any catch-all set that also happens
//      to list it (`Emerald` -> ['Jewels']). Several distinct singletons naming
//      the same item is itself CONFLICTING evidence -> falls through to case 4.
//   2. Else exactly one distinct set exists at all -> use it (`Divine Orb`
//      -> ['Incubators','Stackable Currency']).
//   3. Else one distinct set is a SUBSET of every other distinct set -> use it
//      (nested, consistent evidence; narrowest is most specific).
//   4. Else the evidence CONFLICTS (disjoint or partially-overlapping, as in the
//      7-vs-10-class equipment-slot split) -> null. The evaluator then answers
//      `unknown` where it genuinely cannot tell, instead of guessing
//      (`Tawhoan Tower Shield`, `Unset Ring` -> null).
//   5. No Class-bearing block names the item -> null.
//
// Only cases 1-3 assert anything; case 4 declines to.

interface ClassSet {
  key: string;
  values: string[];
}

export function deriveItemSet(blockLists: Block[][]): ItemSet {
  const exact = new Set<string>(); // concrete base names, pooled across all filters
  const patterns = new Set<string>(); // bare (substring) BaseType values, raw (spaces intact)

  // name -> array of distinct Class value-sets: { key, values }, seen across
  // enabled blocks that pin an exact BaseType== alongside an exact Class==.
  // `key` (a JSON-stringified sorted array) dedupes sets naming the same classes
  // regardless of order; `values` is always a private copy, never a reference
  // into the parser's condition node.
  const classSetsByName: Record<string, ClassSet[]> = {};

  const recordClassSet = (name: string, values: string[]): void => {
    let sets = classSetsByName[name];
    if (!sets) {
      sets = [];
      classSetsByName[name] = sets;
    }
    const key = JSON.stringify(values.slice().sort());
    if (!sets.some((s) => s.key === key)) sets.push({ key, values: values.slice() });
  };

  for (const blocks of blockLists) {
    for (const b of blocks) {
      if (!b.enabled) continue; // disabled (#Show/#Hide) blocks are inert in the real game
      // Only an EXACT `Class ==` is a literal claim about class membership. A
      // bare/substring `Class "X"` (op !== '==') is not a list of class names and
      // must never be harvested into the candidate map. A block could in principle
      // carry more than one exact `Class ==` condition (none do in the real filter
      // today, but nothing prevents it) -- harvest ALL of them, never just the
      // first, so a second condition is never silently dropped.
      const clsConditions = b.conditions.filter((c) => c.keyword === 'Class' && c.op === '==');
      for (const c of b.conditions) {
        if (c.keyword !== 'BaseType') continue;
        if (c.op === '==') {
          for (const v of c.values) {
            exact.add(v);
            for (const cls of clsConditions) recordClassSet(v, cls.values);
          }
        } else {
          for (const v of c.values) patterns.add(v); // raw values: keeps trailing spaces
        }
      }
    }
  }

  const isSubsetOf = (a: string[], b: string[]): boolean => {
    const bSet = new Set(b);
    return a.every((v) => bSet.has(v));
  };

  // Resolves the rule above for one item's distinct Class value-sets.
  const resolveCandidates = (sets: ClassSet[] | undefined): string[] | null => {
    if (!sets || sets.length === 0) return null;

    const singletons = sets.filter((s) => s.values.length === 1);
    if (singletons.length === 1) return singletons[0].values.slice();

    if (singletons.length === 0) {
      const nested = sets.find((s) => sets.every((o) => o === s || isSubsetOf(s.values, o.values)));
      if (nested) return nested.values.slice();
    }

    // Conflicting evidence -- several distinct singletons, or disjoint /
    // partially-overlapping multi-value sets (the 7-vs-10-class equipment split):
    // decline to assert. NOT a union -- a union would claim the item is one of the
    // observed classes, which is the co-occurrence fallacy this whole rule exists
    // to avoid (`Unset Ring`, `Tawhoan Tower Shield`).
    return null;
  };

  const classCandidatesByName: Record<string, string[] | null> = {};
  for (const name of Object.keys(classSetsByName)) {
    classCandidatesByName[name] = resolveCandidates(classSetsByName[name]);
  }

  const items: Item[] = [...exact].map((name) => {
    const cands = classCandidatesByName[name];
    return {
      name,
      classCandidates: cands ? cands.slice() : null,
      isPattern: false,
    };
  });

  let patternsUnexpanded = 0;
  for (const p of patterns) {
    const hit = [...exact].some((n) => n.includes(p)); // substring, raw, uncorrected
    if (!hit) {
      items.push({ name: p, classCandidates: null, isPattern: true });
      patternsUnexpanded++;
    }
  }

  const singleCandidate = items.filter((i) => i.classCandidates && i.classCandidates.length === 1).length;
  const multiCandidate = items.filter((i) => i.classCandidates && i.classCandidates.length > 1).length;
  const noCandidate = items.filter((i) => !i.classCandidates).length;

  return {
    items,
    coverage: {
      total: items.length,
      singleCandidate,
      multiCandidate,
      noCandidate,
      patterns: patterns.size,
      patternsUnexpanded,
    },
  };
}
