// tools/engine/itemset.js
window.FC = window.FC || {};
(function (FC) {
  // Derives the ITEM SET the two filters will be evaluated against, purely from
  // the filters' own BaseType conditions — this project has no external item
  // database by design. `blockLists` is an array of Block[] (one per loaded
  // filter); concrete names are pooled ACROSS all of them.
  //
  // Substring semantics (bare `BaseType "X"`, op === null) are reproduced
  // exactly as the game applies them: a plain `.includes()` test against every
  // concrete name known from either filter. `BaseType "Omen "` matches
  // "Omen of Chance" AND "Omen Sceptre" (a weapon) because the trailing space
  // only requires a following word, not a matching item category — this is
  // real game behaviour, not corrected here.
  //
  // Class resolution — CANDIDATE SETS, not a single resolved class.
  // (See docs/superpowers/specs/2026-07-11-filter-compare-design.md, commit
  // 47b32c5, for the measured rationale: resolving only single-class blocks
  // gives 269/1170 (23%) and leaves Divine Orb / Chaos Orb / Exalted Orb /
  // Mirror of Kalandra unresolved, because NeverSink pins
  // `Class == "Incubators" "Stackable Currency"` alongside the BaseType list.
  // Cross-block intersection was measured too and is WORSE (264, zero new)
  // and unsound: a block's BaseType list may name items whose class is NOT
  // in that block's Class list — the block simply does not fire for them.)
  //
  // Each concrete item takes the class set of the MOST SPECIFIC (smallest)
  // Class condition among the enabled blocks that name it via an exact
  // `BaseType ==`. This strictly generalises the old single-value rule (a
  // size-1 set is just the specific case) and preserves its accuracy: e.g.
  // `Emerald` still resolves to `['Jewels']` from its dedicated block instead
  // of being polluted by a 10-class catch-all list that also happens to name
  // it, because the dedicated block's set is smaller.
  //
  // Ties (two blocks with equally-small, differing sets) keep the FIRST
  // encountered set — encounter order is `blockLists` order, then each
  // filter's own document order. Never merged, never intersected.
  FC.deriveItemSet = function (blockLists) {
    const exact = new Set();          // concrete base names, pooled across all filters
    const patterns = new Set();       // bare (substring) BaseType values, raw (spaces intact)

    // name -> class set (string[]), seeded only from blocks that pin an exact
    // BaseType== alongside a Class condition. Only ever replaced by a STRICTLY
    // smaller set, so ties keep whichever arrived first. This is a debugging
    // aid, not consumed by any other module.
    const classCandidatesByName = {};

    for (const blocks of blockLists) {
      for (const b of blocks) {
        if (!b.enabled) continue;     // disabled (#Show/#Hide) blocks are inert in the real game
        const cls = b.conditions.find(c => c.keyword === 'Class');
        for (const c of b.conditions) {
          if (c.keyword !== 'BaseType') continue;
          if (c.op === '==') {
            for (const v of c.values) {
              exact.add(v);
              if (cls) {
                const existing = classCandidatesByName[v];
                if (!existing || cls.values.length < existing.length) {
                  classCandidatesByName[v] = cls.values;
                }
              }
            }
          } else {
            for (const v of c.values) patterns.add(v);   // raw values: keeps trailing spaces
          }
        }
      }
    }

    const items = [...exact].map(name => ({
      name,
      classCandidates: classCandidatesByName[name] ? classCandidatesByName[name].slice() : null,
      isPattern: false,
    }));

    let patternsUnexpanded = 0;
    for (const p of patterns) {
      const hit = [...exact].some(n => n.includes(p));   // substring, raw, uncorrected
      if (!hit) {
        items.push({ name: p, classCandidates: null, isPattern: true });
        patternsUnexpanded++;
      }
    }

    const singleCandidate = items.filter(i => i.classCandidates && i.classCandidates.length === 1).length;
    const multiCandidate  = items.filter(i => i.classCandidates && i.classCandidates.length > 1).length;
    const noCandidate     = items.filter(i => !i.classCandidates).length;

    return {
      items,
      classCandidatesByName,   // debugging aid only — name -> class set for names that have one
      coverage: {
        total: items.length,
        singleCandidate,
        multiCandidate,
        noCandidate,
        patterns: patterns.size,
        patternsUnexpanded,
      },
    };
  };
})(window.FC);
