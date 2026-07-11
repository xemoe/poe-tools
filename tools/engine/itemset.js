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
  FC.deriveItemSet = function (blockLists) {
    const exact = new Set();          // concrete base names, pooled across all filters
    const patterns = new Set();       // bare (substring) BaseType values, raw (spaces intact)
    const classMap = {};              // base name -> class, seeded only from exact BaseType==+Class pins

    for (const blocks of blockLists) {
      for (const b of blocks) {
        if (!b.enabled) continue;     // disabled (#Show/#Hide) blocks are inert in the real game
        const cls = b.conditions.find(c => c.keyword === 'Class');
        for (const c of b.conditions) {
          if (c.keyword !== 'BaseType') continue;
          if (c.op === '==') {
            for (const v of c.values) {
              exact.add(v);
              if (cls && cls.values.length === 1 && !classMap[v]) classMap[v] = cls.values[0];
            }
          } else {
            for (const v of c.values) patterns.add(v);   // raw values: keeps trailing spaces
          }
        }
      }
    }

    const items = [...exact].map(name => ({
      name, class: classMap[name] || null, isPattern: false,
    }));

    let patternsUnexpanded = 0;
    for (const p of patterns) {
      const hit = [...exact].some(n => n.includes(p));   // substring, raw, uncorrected
      if (!hit) { items.push({ name: p, class: null, isPattern: true }); patternsUnexpanded++; }
    }

    return {
      items,
      classMap,
      coverage: {
        total: items.length,
        withClass: items.filter(i => i.class).length,
        patterns: patterns.size,
        patternsUnexpanded,
      },
    };
  };
})(window.FC);
