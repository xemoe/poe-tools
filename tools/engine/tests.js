// tests live here

FC.test('parses a Show block with a tag', () => {
  const r = FC.parseFilter('Show # %D7 $type->gold $tier->stack3 !gold_pilehuge\n\tBaseType == "Gold"\n');
  FC.assertEq(r.blocks.length, 1, 'block count');
  FC.assertEq(r.blocks[0].kind, 'Show', 'kind');
  FC.assertEq(r.blocks[0].enabled, true, 'enabled');
  FC.assertEq(r.blocks[0].tag, { type: 'gold', tier: 'stack3', style: 'gold_pilehuge' }, 'tag');
});

FC.test('column-0 action attaches to the block above, is not a boundary', () => {
  const r = FC.parseFilter('Show # $type->x $tier->y\n\tBaseType == "A"\nCustomAlertSound "s.mp3" 300\n');
  FC.assertEq(r.blocks.length, 1, 'still one block');
  FC.assertEq(r.blocks[0].actions.length, 1, 'action attached');
  FC.assertEq(r.blocks[0].actions[0].keyword, 'CustomAlertSound', 'keyword');
});

FC.test('disabled block is parsed but marked enabled:false', () => {
  const r = FC.parseFilter('#Show # $type->x $tier->y\n#\tBaseType == "A"\n');
  FC.assertEq(r.blocks.length, 1, 'block count');
  FC.assertEq(r.blocks[0].enabled, false, 'enabled');
});

FC.test('untagged block parses with tag null', () => {
  const r = FC.parseFilter('Hide\n\tClass == "Currency"\n');
  FC.assertEq(r.blocks[0].tag, null, 'tag');
});

FC.test('actions may precede conditions', () => {
  const r = FC.parseFilter('Hide\nSetFontSize 18\nDisableDropSound True\n\tClass == "Currency"\n');
  FC.assertEq(r.blocks[0].actions.length, 2, 'actions');
  FC.assertEq(r.blocks[0].conditions.length, 1, 'conditions');
});

FC.golden('block counts match the verified filter', (text) => {
  const { blocks } = FC.parseFilter(text);
  const active = blocks.filter(b => b.enabled);
  FC.assertEq(active.length, 293, 'active blocks');
  FC.assertEq(active.filter(b => b.kind === 'Show').length, 218, 'active Show');
  FC.assertEq(active.filter(b => b.kind === 'Hide').length, 75,  'active Hide');
  FC.assertEq(blocks.filter(b => !b.enabled).length, 219, 'disabled blocks');
});

FC.golden('39 Continue statements, all in enabled blocks', (text) => {
  const { blocks } = FC.parseFilter(text);
  const n = blocks.filter(b => b.enabled)
    .reduce((acc, b) => acc + b.actions.filter(a => a.keyword === 'Continue').length, 0);
  FC.assertEq(n, 39, 'Continue count');
});

FC.golden('135 active CustomAlertSound lines, each attached to a block', (text) => {
  const { blocks } = FC.parseFilter(text);
  const n = blocks.filter(b => b.enabled)
    .reduce((acc, b) => acc + b.actions.filter(a => a.keyword === 'CustomAlertSound').length, 0);
  FC.assertEq(n, 135, 'CustomAlertSound count');
});

FC.golden('no Minimal blocks exist', (text) => {
  FC.assertTrue(!/^\s*Minimal\b/m.test(text), 'Minimal keyword must not appear');
});

FC.golden('every line is understood (no unparsed body lines)', (text) => {
  const { unparsed } = FC.parseFilter(text);
  FC.assertEq(unparsed.map(u => u.line), [], 'unparsed lines');
});

// --- Regressions for the disabled-block '#'-line discrimination fix ---
// (previously: an unrecognized keyword in a disabled block was silently dropped
// as "a comment"; a prose comment starting with a recognized keyword was
// silently fabricated into a real condition/action; both violate "never guess,
// never silently drop".)

FC.test('banner line inside/after a disabled block does not land in unparsed', () => {
  const r = FC.parseFilter(
    '#Show\n#\tBaseType == "A"\n#===============================\n# [[0100]] SOME SECTION\n'
  );
  FC.assertEq(r.unparsed, [], 'section banners must never be reported as unparsed');
});

FC.test('unrecognized keyword in a disabled block is surfaced, not dropped, not fabricated', () => {
  const r = FC.parseFilter(
    '#Show # %D1 $type->future $tier->x\n#\tFutureCondition == "Z"\n#\tBaseType == "Real Item"\n'
  );
  FC.assertEq(r.blocks.length, 1, 'block count');
  FC.assertEq(r.blocks[0].conditions.length, 1, 'only the recognized keyword becomes a condition');
  FC.assertEq(r.blocks[0].conditions[0].keyword, 'BaseType', 'BaseType still attaches normally');
  FC.assertEq(r.unparsed, [], 'never silently dropped into unparsed either');
  FC.assertEq(r.ambiguousDisabled.length, 1, 'the unrecognized keyword is surfaced, not discarded');
  FC.assertEq(r.ambiguousDisabled[0].text, '#\tFutureCondition == "Z"', 'surfaced line text');
  FC.assertEq(r.ambiguousDisabled[0].blockLine, 1, 'surfaced entry points back at its block header');
});

FC.test('unrecognized keyword in an enabled block still lands in unparsed', () => {
  const r = FC.parseFilter('Show\n\tFutureCondition == "Z"\n');
  FC.assertEq(r.unparsed.length, 1, 'unparsed count');
  FC.assertEq(r.unparsed[0].line, 2, 'line number');
  FC.assertEq(r.ambiguousDisabled, [], 'enabled blocks never populate ambiguousDisabled');
});

FC.test('a keyword-shaped prose comment inside a disabled block does not become a condition', () => {
  const r = FC.parseFilter(
    '#Show\n#\tBaseType == "A"\n# Class notes for the following section\n'
  );
  FC.assertEq(r.blocks[0].conditions.length, 1, 'only the real BaseType condition attaches');
  FC.assertEq(
    r.blocks[0].conditions.some(c => c.keyword === 'Class'), false,
    'the prose comment must not be fabricated into a Class condition'
  );
  FC.assertTrue(
    r.ambiguousDisabled.some(a => a.text.indexOf('Class notes') !== -1),
    'surfaced in ambiguousDisabled instead of fabricated or silently dropped'
  );
});

FC.golden('ambiguousDisabled surfaces exactly the 14-line residual in the real filter', (text) => {
  const { ambiguousDisabled } = FC.parseFilter(text);
  FC.assertEq(ambiguousDisabled.length, 14, 'ambiguousDisabled count');
});

// --- Item-set derivation (Task 3) ---

FC.test('exact BaseType== names become concrete items', () => {
  const { blocks } = FC.parseFilter('Show\n\tBaseType == "Divine Orb" "Chaos Orb"\n');
  const r = FC.deriveItemSet([blocks]);
  FC.assertEq(r.items.map(i => i.name).sort(), ['Chaos Orb', 'Divine Orb'], 'names');
});

FC.test('substring pattern expands against the concrete pool, across filters', () => {
  const a = FC.parseFilter('Show\n\tBaseType == "Omen of Chance" "Omen Sceptre"\n').blocks;
  const b = FC.parseFilter('Show\n\tBaseType "Omen "\n').blocks;
  const r = FC.deriveItemSet([a, b]);
  const names = r.items.filter(i => !i.isPattern).map(i => i.name).sort();
  FC.assertEq(names, ['Omen Sceptre', 'Omen of Chance'], 'both, incl. the weapon');
});

FC.test('a pattern expanding to nothing survives as a pattern-item', () => {
  const { blocks } = FC.parseFilter('Show\n\tBaseType "Nonexistent "\n');
  const r = FC.deriveItemSet([blocks]);
  FC.assertEq(r.items.length, 1, 'one item');
  FC.assertEq(r.items[0].isPattern, true, 'is a pattern-item');
  FC.assertEq(r.coverage.patternsUnexpanded, 1, 'counted as unexpanded');
});

FC.test('classCandidates is seeded from blocks pinning BaseType== and Class together', () => {
  const { blocks } = FC.parseFilter('Show\n\tClass == "Currency"\n\tBaseType == "Divine Orb"\n');
  const r = FC.deriveItemSet([blocks]);
  FC.assertEq(r.items[0].classCandidates, ['Currency'], 'resolved single-value candidate set');
  FC.assertEq(r.coverage.singleCandidate, 1, 'coverage');
});

FC.test('a Class condition with multiple values yields a multi-value candidate set', () => {
  // Reproduces NeverSink's currency pin: Class == "Incubators" "Stackable Currency".
  const { blocks } = FC.parseFilter(
    'Show\n\tClass == "Incubators" "Stackable Currency"\n\tBaseType == "Mirror of Kalandra"\n'
  );
  const r = FC.deriveItemSet([blocks]);
  FC.assertEq(r.items[0].classCandidates.slice().sort(), ['Incubators', 'Stackable Currency'], 'candidate set');
  FC.assertEq(r.coverage.multiCandidate, 1, 'coverage');
});

FC.test('a singleton set wins over a disjoint multi-class catch-all, regardless of encounter order (Emerald case)', () => {
  const catchAll  = 'Show\n\tClass == "A" "B" "C" "D" "E" "F" "G" "H" "I" "J"\n\tBaseType == "Emerald"\n';
  const dedicated = 'Show\n\tClass == "Jewels"\n\tBaseType == "Emerald"\n';

  const r1 = FC.deriveItemSet([FC.parseFilter(catchAll).blocks, FC.parseFilter(dedicated).blocks]);
  FC.assertEq(r1.items[0].classCandidates, ['Jewels'], 'catch-all encountered first, dedicated second');

  const r2 = FC.deriveItemSet([FC.parseFilter(dedicated).blocks, FC.parseFilter(catchAll).blocks]);
  FC.assertEq(r2.items[0].classCandidates, ['Jewels'], 'dedicated encountered first, catch-all second');
});

// Regression for the CRITICAL soundness defect (design doc commit e6c0b7e), AND
// its amendment (commit d7c9de2): the old "smallest set wins" rule picked ONE
// of two DISJOINT multi-class sets and silently asserted a class the item
// might not have. An intermediate rule fixed that by taking the UNION — but a
// union is ALSO unsound: it asserts the item must be one of the observed
// classes, which is the same co-occurrence fallacy in different clothes. Two
// DIFFERENT singletons naming the same item is conflicting evidence, not a tie
// to break and not something to merge — the final rule declines to assert:
// classCandidates -> null.
FC.test('two DIFFERENT singletons naming the same item conflict -> null, not a union, not a coin-flip', () => {
  const first  = 'Show\n\tClass == "Foo"\n\tBaseType == "Widget"\n';
  const second = 'Show\n\tClass == "Bar"\n\tBaseType == "Widget"\n';
  const r = FC.deriveItemSet([FC.parseFilter(first).blocks, FC.parseFilter(second).blocks]);
  FC.assertEq(r.items[0].classCandidates, null, 'conflicting singletons yield null, not the union');
});

FC.test('two disjoint multi-class sets naming the same item -> null, not the union, not the smaller set', () => {
  // Reproduces the real defect: NeverSink's 7-class and 10-class equipment-slot
  // partitions both naming the same BaseType list. Neither set is a subset of
  // the other and neither is a singleton, so this is genuine conflicting
  // evidence. Per the amended rule (design doc commit d7c9de2) this must be
  // null: a union would assert the item is one of the 17 equipment classes,
  // which excludes e.g. "Shields" never actually being a guaranteed member —
  // the whole point is that co-occurrence in a BaseType list proves nothing.
  const sevenClass = 'Show\n\tClass == "Body Armours" "Bows" "Crossbows" "Quarterstaves" "Staves" "Talismans" "Two Hand Maces"\n\tBaseType == "Tawhoan Tower Shield"\n';
  const tenClass   = 'Show\n\tClass == "Boots" "Bucklers" "Foci" "Gloves" "Helmets" "One Hand Maces" "Sceptres" "Shields" "Spears" "Wands"\n\tBaseType == "Tawhoan Tower Shield"\n';
  const r = FC.deriveItemSet([FC.parseFilter(sevenClass).blocks, FC.parseFilter(tenClass).blocks]);
  FC.assertEq(r.items[0].classCandidates, null, 'conflicting disjoint sets yield null, not the 17-class union');
});

FC.test('a block with two exact Class== conditions has BOTH harvested, not just the first', () => {
  // The Class harvest used to take only the first exact `Class ==` condition
  // per block (`b.conditions.find(...)`); a second one would be silently
  // dropped. It now collects all of them via `.filter(...)`. Two DIFFERING
  // singleton Class== conditions in the same block is conflicting evidence
  // under the amended rule -> null. If the second condition had been silently
  // dropped, this would incorrectly resolve to ['Foo'] instead.
  const { blocks } = FC.parseFilter('Show\n\tClass == "Foo"\n\tClass == "Bar"\n\tBaseType == "Widget"\n');
  const r = FC.deriveItemSet([blocks]);
  FC.assertEq(r.items[0].classCandidates, null, 'both Class== conditions counted as conflicting evidence, not just the first');
});

FC.test('nested Class sets: the subset wins, not the superset', () => {
  const narrow = 'Show\n\tClass == "A" "B"\n\tBaseType == "Widget"\n';
  const wide   = 'Show\n\tClass == "A" "B" "C"\n\tBaseType == "Widget"\n';
  const r = FC.deriveItemSet([FC.parseFilter(narrow).blocks, FC.parseFilter(wide).blocks]);
  FC.assertEq(r.items[0].classCandidates.slice().sort(), ['A', 'B'], 'the narrower nested subset wins');
});

FC.test('a bare (substring) Class condition co-located with an exact BaseType== is not harvested', () => {
  // op === null here (bare `Class "Curr"`), not an exact `Class ==` list of
  // literal class names — folding it in would treat a substring token as if
  // it were a real class name.
  const { blocks } = FC.parseFilter('Show\n\tClass "Curr"\n\tBaseType == "Mystery Item"\n');
  const r = FC.deriveItemSet([blocks]);
  FC.assertEq(r.items[0].classCandidates, null, 'bare Class condition must not seed a candidate set');
  FC.assertEq(r.coverage.noCandidate, 1, 'coverage reflects no candidates resolved');
});

FC.test('an item named in no Class-bearing block gets classCandidates null', () => {
  const { blocks } = FC.parseFilter('Show\n\tBaseType == "Plain Item"\n');
  const r = FC.deriveItemSet([blocks]);
  FC.assertEq(r.items[0].classCandidates, null, 'no candidates');
  FC.assertEq(r.coverage.noCandidate, 1, 'coverage');
});

FC.golden('BaseType "Omen " matches the weapon too (game behaviour, not a bug)', (text) => {
  const { blocks } = FC.parseFilter(text);
  const { items } = FC.deriveItemSet([blocks]);
  const names = items.map(i => i.name);
  FC.assertTrue(names.includes('Omen Sceptre'), '"Omen Sceptre" must be in the item set');
  FC.assertTrue('Omen Sceptre'.includes('Omen '), 'the weapon really does contain "Omen "');
  FC.assertTrue(names.includes('Liquid Verisium'), '"Liquid Verisium" must be in the item set');
});

FC.golden('classCandidates resolves a useful share of items', (text) => {
  const { blocks } = FC.parseFilter(text);
  const { coverage } = FC.deriveItemSet([blocks]);
  FC.assertTrue(coverage.singleCandidate + coverage.multiCandidate > 0, 'some candidates resolved');
  console.log('item-set coverage', coverage);   // surfaced in the UI too
});

// Re-measured after the amended rule (case 4: conflict -> null, not union;
// design doc commit d7c9de2). singleCandidate is untouched (case 1 is
// unaffected by the change); multiCandidate drops by exactly the 106 items
// whose only evidence was the disjoint 7-vs-10-class equipment split (they
// used to get the 17-class union, landing in multiCandidate; they now get
// null, landing in noCandidate instead). 388 - 106 = 282; 513 + 106 = 619.
FC.golden('coverage numbers are pinned against the real filter (regression guard)', (text) => {
  const { blocks } = FC.parseFilter(text);
  const { coverage } = FC.deriveItemSet([blocks]);
  FC.assertEq(coverage, {
    total: 1170,
    singleCandidate: 269,
    multiCandidate: 282,
    noCandidate: 619,
    patterns: 20,
    patternsUnexpanded: 6,
  }, 'coverage');
});

FC.golden(
  'Divine Orb, Chaos Orb, Exalted Orb and Mirror of Kalandra resolve to the currency candidate set',
  (text) => {
    const { blocks } = FC.parseFilter(text);
    const { items } = FC.deriveItemSet([blocks]);
    const byName = {};
    for (const i of items) byName[i.name] = i;
    const expected = ['Incubators', 'Stackable Currency'];
    for (const name of ['Divine Orb', 'Chaos Orb', 'Exalted Orb', 'Mirror of Kalandra']) {
      const item = byName[name];
      FC.assertTrue(!!item, `${name} must be in the item set`);
      FC.assertTrue(!!item.classCandidates, `${name} must have non-null classCandidates`);
      FC.assertEq(item.classCandidates.slice().sort(), expected, `${name} candidate set`);
    }
  }
);

FC.golden('Emerald resolves to the single Jewels class, not the 10-class catch-all list', (text) => {
  const { blocks } = FC.parseFilter(text);
  const { items } = FC.deriveItemSet([blocks]);
  const emerald = items.find(i => i.name === 'Emerald');
  FC.assertTrue(!!emerald, 'Emerald must be in the item set');
  FC.assertEq(emerald.classCandidates, ['Jewels'], 'Emerald candidate set');
});

// Pins the fix for the amended rule (design doc commit d7c9de2): the real
// filter emits the same 60-name BaseType list (L324/L338) in two enabled
// sibling blocks split by DISJOINT Class sets (7-class vs 10-class
// equipment-slot partition). The union rule this replaces would hand back a
// 17-class set that DOES include "Shields"/"Bucklers" (they're both in the
// 10-class half) but the union is unsound regardless of whether it happens to
// contain the right answer for THIS item — it also asserted the item must be
// one of the 17 classes, which is false. The amended rule declines to assert
// at all: classCandidates must be null, and the evaluator reports `unknown`
// instead of a confident (and, for the ring/tablet family below, actively
// wrong) answer. This is the whole point of the amendment — pin it exactly.
FC.golden('Tawhoan Tower Shield and Unset Ring resolve to null (conflicting evidence), not a union', (text) => {
  const { blocks } = FC.parseFilter(text);
  const { items } = FC.deriveItemSet([blocks]);
  const byName = {};
  for (const i of items) byName[i.name] = i;
  for (const name of ['Tawhoan Tower Shield', 'Unset Ring']) {
    const item = byName[name];
    FC.assertTrue(!!item, `${name} must be in the item set`);
    FC.assertEq(item.classCandidates, null, `${name} candidates must be null, not a union`);
  }
});

// Broader confirmation of the same fix across every name the design doc calls
// out: the equipment-slot half of the split (shields/bucklers, whose true
// class WAS in the old union) and the ring/jewel/charm/tablet half (whose true
// class was NEVER in the old union — the confidently-wrong case that motivated
// this amendment in the first place). All must be null.
FC.golden('the full conflicting-evidence family (shields, bucklers, rings, jewels, charms, tablets) is null', (text) => {
  const { blocks } = FC.parseFilter(text);
  const { items } = FC.deriveItemSet([blocks]);
  const byName = {};
  for (const i of items) byName[i.name] = i;
  const names = [
    'Tawhoan Tower Shield', 'Desert Buckler', 'Blacksteel Crest Shield', 'Golden Targe',
    'Unset Ring', 'Ring', 'Two-Stone Ring', 'Diamond', 'Time-Lost Diamond', 'Timeless Jewel',
    'Primal Markings', 'Silver Charm', 'Abyss Tablet', 'Irradiated Tablet', 'Ritual Tablet', 'Temple Tablet',
  ];
  for (const name of names) {
    const item = byName[name];
    FC.assertTrue(!!item, `${name} must be in the item set`);
    FC.assertEq(item.classCandidates, null, `${name} candidates must be null`);
  }
});

// --- Evaluator (Task 4) ---
//
// Item shape (fixed by Task 3, after this suite's earlier tests were written):
// { name, classCandidates: string[] | null, isPattern }. There is no `class`
// field. `classCandidates` is a SET of possible classes; a Class condition is
// tri-state over that set (see evaluator.js and itemset.js for the rationale).

const EVAL_CTX = { areaLevel: 80, itemLevel: 80, rarity: 'Rare', quality: 0,
                    sockets: 0, stackSize: 1, corrupted: false };

FC.test('first match without Continue decides visibility', () => {
  const { blocks } = FC.parseFilter(
    'Hide\n\tBaseType == "X"\nShow\n\tBaseType == "X"\n');
  const o = FC.evaluate(blocks, { name: 'X', classCandidates: null, isPattern: false }, EVAL_CTX);
  FC.assertEq(o.visibility, 'hide', 'first block wins');
});

FC.test('Continue falls through and accumulates style', () => {
  const { blocks } = FC.parseFilter(
    'Show\n\tBaseType == "X"\n\tSetFontSize 45\n\tContinue\nShow\n\tBaseType == "X"\n\tSetFontSize 30\n');
  const o = FC.evaluate(blocks, { name: 'X', classCandidates: null, isPattern: false }, EVAL_CTX);
  FC.assertEq(o.visibility, 'show', 'shown');
  FC.assertEq(o.style.fontSize, 30, 'later block overrides the Continue block');
  FC.assertEq(o.accumulated.length, 1, 'one Continue block accumulated');
});

FC.test('AreaLevel gates the endgame hide layer', () => {
  const { blocks } = FC.parseFilter(
    'Hide\n\tRarity Rare\n\tAreaLevel >= 65\nShow\n\tBaseType == "X"\n');
  const item = { name: 'X', classCandidates: null, isPattern: false };
  FC.assertEq(FC.evaluate(blocks, item, { ...EVAL_CTX, areaLevel: 82 }).visibility, 'hide', 'maps');
  FC.assertEq(FC.evaluate(blocks, item, { ...EVAL_CTX, areaLevel: 30 }).visibility, 'show', 'levelling');
});

FC.test('an undecidable condition yields uncertain, not a guess', () => {
  const { blocks } = FC.parseFilter('Show\n\tBaseType == "X"\n\tHasExplicitMod >=7 "a" "o"\n');
  const o = FC.evaluate(blocks, { name: 'X', classCandidates: null, isPattern: false }, EVAL_CTX);
  FC.assertEq(o.visibility, 'uncertain', 'must not guess');
  FC.assertEq(o.uncertainBecause[0].keyword, 'HasExplicitMod', 'reason recorded');
});

FC.test('bare BaseType is a substring match', () => {
  const { blocks } = FC.parseFilter('Show\n\tBaseType "Omen "\n');
  const hit  = FC.evaluate(blocks, { name: 'Omen Sceptre',  classCandidates: null, isPattern: false }, EVAL_CTX);
  const miss = FC.evaluate(blocks, { name: 'Chaos Orb',     classCandidates: null, isPattern: false }, EVAL_CTX);
  FC.assertEq(hit.visibility,  'show', 'substring hits the weapon');
  FC.assertEq(miss.visibility, 'hide', 'no match at all -> nothing shows it');
});

FC.test('unresolved class makes a Class condition uncertain', () => {
  const { blocks } = FC.parseFilter('Show\n\tClass == "Currency"\n');
  const o = FC.evaluate(blocks, { name: 'X', classCandidates: null, isPattern: false }, EVAL_CTX);
  FC.assertEq(o.visibility, 'uncertain', 'unknown class must not be assumed');
});

FC.test('a pattern item makes a BaseType condition uncertain, never a guessed substring result', () => {
  const { blocks } = FC.parseFilter('Show\n\tBaseType "Omen "\n');
  const o = FC.evaluate(blocks, { name: 'Omen ', classCandidates: null, isPattern: true }, EVAL_CTX);
  FC.assertEq(o.visibility, 'uncertain', 'pattern-vs-pattern is undecidable, not assumed true or false');
});

FC.test('the Class tri-state over a candidate set: full overlap decides true (Divine Orb shape)', () => {
  const { blocks } = FC.parseFilter('Show\n\tClass == "Incubators" "Stackable Currency"\n');
  const item = { name: 'Divine Orb', classCandidates: ['Incubators', 'Stackable Currency'], isPattern: false };
  const o = FC.evaluate(blocks, item, EVAL_CTX);
  FC.assertEq(o.visibility, 'show', 'every candidate satisfies the condition -> decided true, no guess');
});

FC.test('the Class tri-state over a candidate set: partial overlap is uncertain, not a guess', () => {
  const { blocks } = FC.parseFilter('Show\n\tClass == "Rings"\n');
  const item = { name: 'Y', classCandidates: ['Rings', 'Belts'], isPattern: false };
  const o = FC.evaluate(blocks, item, EVAL_CTX);
  FC.assertEq(o.visibility, 'uncertain', 'some candidates match, some do not -> unknown, not true or false');
});

FC.test('FC.UNDECIDABLE is exposed as the produced interface artifact and contains the specified keywords', () => {
  FC.assertTrue(FC.UNDECIDABLE instanceof Set, 'must be a Set');
  for (const kw of ['HasExplicitMod', 'AnyEnchantment', 'HasVaalUniqueMod', 'IsVaalUnique',
    'Mirrored', 'TwiceCorrupted', 'Identified', 'UnidentifiedItemTier', 'GemLevel', 'DropLevel',
    'Height', 'Width', 'BaseArmour', 'BaseEvasion', 'BaseEnergyShield']) {
    FC.assertTrue(FC.UNDECIDABLE.has(kw), `${kw} must be undecidable`);
  }
});

// --- MEASURED DISCOVERY, end-to-end against the real filter ---
//
// The brief's own canonical golden test (and the task-4 verification checklist) assumed
// "Rare Iron Ring @ AreaLevel 82" is HIDDEN by the endgame Class+AreaLevel gate at L2251
// ($tier->raresendgame). Running the evaluator end-to-end against the real 5172-line filter
// falsifies that assumption: L424 ($type->exotic->state $tier->twicecorruptedrare) fires
// EARLIER for literally any Rare-rarity item —
//     TwiceCorrupted True
//     Rarity Rare
// — with NO Class/BaseType restriction at all, and TwiceCorrupted is (correctly, per the
// tri-state design) undecidable. Every Rare item hits this block before L2251 is ever
// reached, so the honest engine reports 'uncertain', not 'hide' — it genuinely cannot tell
// whether a random Rare ring is twice-corrupted, and refuses to guess "probably not" just to
// reach a more satisfying-looking answer further down the file. This is NOT an evaluator bug:
// it is the tri-state design working exactly as specified, revealing that this real filter's
// "exotic item state" section (an unconditional highlight-anything-twice-corrupted rule)
// dominates first-pass evaluation for nearly the whole item pool. See task-4-report.md.
FC.golden('Iron Ring is UNCERTAIN end-to-end, not HIDDEN — an earlier universal TwiceCorrupted gate (L424) pre-empts the endgame Class+AreaLevel hide layer (L2251), at both AreaLevel 82 and 30', (text) => {
  const { blocks } = FC.parseFilter(text);
  const item = { name: 'Iron Ring', classCandidates: ['Rings'], isPattern: false };
  const base = { areaLevel: 82, itemLevel: 80, rarity: 'Rare', quality: 0,
                 sockets: 0, stackSize: 1, corrupted: false };

  const maps = FC.evaluate(blocks, item, base);
  FC.assertEq(maps.visibility, 'uncertain', 'the earlier universal gate wins, not the endgame hide layer');
  FC.assertTrue(!!maps.decidedBy && !!maps.decidedBy.tag, 'a tagged block decided (pre-empted) it');
  FC.assertEq(maps.decidedBy.tag.tier, 'twicecorruptedrare', 'pre-empted by the exotic-state gate, not raresendgame');
  FC.assertEq(maps.uncertainBecause[0].keyword, 'TwiceCorrupted', 'the undecidable condition is TwiceCorrupted, not Class');

  const lvl = FC.evaluate(blocks, item, { ...base, areaLevel: 30 });
  FC.assertEq(lvl.visibility, 'uncertain', 'the same universal gate has no AreaLevel condition, so it fires while levelling too');
  FC.assertEq(lvl.decidedBy.tag.tier, 'twicecorruptedrare', 'still the exotic-state gate, not raresendgame, at either area level');
});

// The Class+AreaLevel mechanism itself (Task 3's design; the reason for this whole golden
// test) DOES work exactly as the brief describes — it is simply never reached end-to-end
// because of the L424 pre-emption above. Slicing the block list to start just before the
// endgame hide-layer section (L2251), well past the early exotic-state/decorator noise,
// isolates and confirms the mechanism in the real filter's own rule text (not a synthetic
// stand-in — see the Step-1 synthetic unit test for that).
FC.golden('isolated from the L424 pre-emption, the real L2251 Class+AreaLevel gate decides Iron Ring exactly as designed', (text) => {
  const { blocks: allBlocks } = FC.parseFilter(text);
  const blocks = allBlocks.filter(b => b.line >= 2200);   // just above L2251, past the earlier noise
  const item = { name: 'Iron Ring', classCandidates: ['Rings'], isPattern: false };
  const base = { areaLevel: 82, itemLevel: 80, rarity: 'Rare', quality: 0,
                 sockets: 0, stackSize: 1, corrupted: false };

  const maps = FC.evaluate(blocks, item, base);
  FC.assertEq(maps.visibility, 'hide', 'a Rare ring is hidden in maps once the earlier gate is out of the way');
  FC.assertEq(maps.decidedBy.tag.tier, 'raresendgame', 'decided by the endgame rare hide layer');

  const lvl = FC.evaluate(blocks, item, { ...base, areaLevel: 30 });
  FC.assertTrue(!lvl.decidedBy || !lvl.decidedBy.tag || lvl.decidedBy.tag.tier !== 'raresendgame',
    'the endgame layer must NOT decide it while levelling');
});

// Same discovery, for Divine Orb: the SAME L424 gate (not the Class mechanism) is why it
// does not decide end-to-end. Confirms the uncertainty is not a class-candidate regression.
FC.golden('Divine Orb is UNCERTAIN end-to-end too, for the identical reason (L424), not a class-candidate failure', (text) => {
  const { blocks } = FC.parseFilter(text);
  const { items } = FC.deriveItemSet([blocks]);
  const divineOrb = items.find(i => i.name === 'Divine Orb');
  FC.assertTrue(!!divineOrb, 'Divine Orb must be in the derived item set');
  FC.assertEq(divineOrb.classCandidates.slice().sort(), ['Incubators', 'Stackable Currency'], 'candidate set intact');

  const o = FC.evaluate(blocks, divineOrb, EVAL_CTX);
  FC.assertEq(o.visibility, 'uncertain', 'pre-empted before the currency block is ever reached');
  FC.assertEq(o.decidedBy.tag.tier, 'twicecorruptedrare', 'same universal gate as Iron Ring, not a currency- or class-specific rule');
  FC.assertEq(o.uncertainBecause[0].keyword, 'TwiceCorrupted', 'undecidable because of TwiceCorrupted, never because of Class');
});

// Isolated from that pre-emption, Divine Orb's class-candidate set decides 'show' against the
// real currency block exactly as Task 3's design intends — the whole reason classCandidates
// exists. This is the mechanism-level proof; the two goldens above are the honest end-to-end
// report of what actually happens when the whole file runs.
FC.golden('isolated from the L424 pre-emption, Divine Orb decides true against the real currency block (Task 3 design goal, confirmed)', (text) => {
  const { blocks: allBlocks } = FC.parseFilter(text);
  const { items } = FC.deriveItemSet([allBlocks]);
  const divineOrb = items.find(i => i.name === 'Divine Orb');
  const blocks = allBlocks.filter(b => b.line >= 3300);   // just above L3322, past all exotic-state/decorator noise
  const o = FC.evaluate(blocks, divineOrb, EVAL_CTX);
  FC.assertEq(o.visibility, 'show', 'every candidate satisfies the currency block\'s Class condition -> decided true, no guess');
  FC.assertEq(o.decidedBy.tag.type, 'currency', 'decided by the real currency tier block');
});

// Regression guard for the headline "is this tool useful or drowning in non-answers" measure
// (task-4 verification requirement). At the stated endgame context, across all 1170 derived
// items, the overwhelming majority land in 'uncertain' — dominated by two early, unconditional
// gates that have no Class/BaseType restriction at all: an "Instance Local Items"/"Quest
// Items" Class rule (L282, catches every item with no class information) and the
// TwiceCorrupted exotic-state rule above (L424, catches every item WITH class information,
// since Rarity Rare is nearly universal and TwiceCorrupted can never be decided). Pinned here
// so a change to evaluator.js or the filter is never silently absorbed; see task-4-report.md
// for the full breakdown and discussion of what this means for the tool's usefulness.
FC.golden('endgame show/hide/uncertain counts are pinned against the real filter (regression guard)', (text) => {
  const { blocks } = FC.parseFilter(text);
  const { items } = FC.deriveItemSet([blocks]);
  let show = 0, hide = 0, uncertain = 0;
  for (const item of items) {
    const v = FC.evaluate(blocks, item, EVAL_CTX).visibility;
    if (v === 'show') show++; else if (v === 'hide') hide++; else uncertain++;
  }
  FC.assertEq(items.length, 1170, 'total derived items');
  FC.assertEq({ show, hide, uncertain }, { show: 52, hide: 1, uncertain: 1117 }, 'endgame (Rarity Rare) visibility counts');
  console.log('endgame visibility counts', { total: items.length, show, hide, uncertain });   // surfaced in the UI too
});
