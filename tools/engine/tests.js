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
  // A DISABLED block is inert in the game -- there is nothing to evaluate, so an
  // unreadable line in one does not make it unevaluatable.
  FC.assertEq(r.blocks[0].unevaluatable, false, 'a disabled block is never unevaluatable -- it never runs');
});

// CRITICAL 1 REGRESSION (final review). An unrecognized keyword inside an
// ENABLED block used to be DELETED from the block: `parseBody` returned null and
// the line went to `unparsed` only. The block then silently LOST a restriction,
// so a `Show` gated on a keyword this parser does not know became an
// UNCONDITIONAL `Show` and over-matched every item its remaining conditions
// allowed -- the tool confidently reporting something false. The line now stays
// ON the block AND is still reported in `unparsed` for the banner. Both.
FC.test('unrecognized keyword in an enabled block lands in unparsed AND stays on the block, marking it unevaluatable', () => {
  const r = FC.parseFilter('Show\n\tBaseType == "Gold"\n\tFutureCondition == "Z"\n');
  FC.assertEq(r.unparsed.length, 1, 'still surfaced in the banner list');
  FC.assertEq(r.unparsed[0].line, 3, 'line number');
  FC.assertEq(r.ambiguousDisabled, [], 'enabled blocks never populate ambiguousDisabled');
  FC.assertEq(r.blocks[0].unevaluatable, true, 'the block carrying it is unevaluatable');
  FC.assertEq(r.blocks[0].unrecognized.length, 1, 'the line is KEPT on the block, never dropped');
  FC.assertEq(r.blocks[0].unrecognized[0].keyword, 'FutureCondition', 'with its parsed shape');
  FC.assertEq(r.blocks[0].unrecognized[0].unevaluatable, true, 'and marked as the reason a block cannot be evaluated');
  FC.assertEq(r.blocks[0].conditions.length, 1, 'the recognized conditions are unaffected');
});

FC.test('CRITICAL 1: an unevaluatable block is an UNKNOWN branch point -- never an unconditional match', () => {
  // Without the fix the `HasImplicitMod` line vanished and this Show fired for
  // every item: `Silver` would have been confidently reported SHOWN.
  const { blocks } = FC.parseFilter(
    'Show\n\tHasImplicitMod >= 6\n\tSetFontSize 40\nHide\n\tBaseType == "Gold"\n'
  );
  const item = { name: 'Gold', classCandidates: null, isPattern: false };
  const o = FC.evaluate(blocks, item, EVAL_CTX);
  FC.assertEq(o.visibility, 'uncertain',
    'World A (the unreadable condition holds) shows it; World B (it does not) falls to the Hide -- honestly uncertain, NOT a confident show');
  FC.assertTrue(o.uncertainBecause.some(c => c.unevaluatable),
    'and it says WHY: an unevaluatable block, not a mystery');
});

FC.test('CRITICAL 1: a definitely-false sibling condition still rules an unevaluatable block out', () => {
  // An unreadable line can only ever ADD a restriction (a block matches iff ALL
  // its conditions do), so it can never rescue a block another condition already
  // ruled out. This must stay DECIDED, not become uncertain.
  const { blocks } = FC.parseFilter(
    'Show\n\tBaseType == "Silver"\n\tHasImplicitMod >= 6\nHide\n\tBaseType == "Gold"\n'
  );
  const item = { name: 'Gold', classCandidates: null, isPattern: false };
  const o = FC.evaluate(blocks, item, EVAL_CTX);
  FC.assertEq(o.visibility, 'hide', 'BaseType == "Silver" is definitely false for Gold -- the block cannot fire, unreadable line or not');
  FC.assertTrue(!o.styleUncertain, 'and nothing about the style is in doubt either');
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

// Full Context shape + endgame-preset defaults, per design doc "3. Context"
// (commit 4b5baf9). One shared source of truth: FC.DEFAULT_CONTEXT.
const EVAL_CTX = FC.DEFAULT_CONTEXT;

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

// AMENDED (this task). This test used to assert `uncertain` for ALL THREE of
// the cases below, because BaseType-vs-pattern-item was a BLANKET 'unknown'.
// That was too pessimistic in two of them, and the pessimism was not free: it
// is what made the real filter's 6 pattern-items permanently `uncertain` even
// against a byte-identical copy of themselves.
//
// A pattern-item stands for SOME concrete name N containing the pattern string
// P. Two of the three answers are PROVABLE from that premise alone -- these are
// proofs, not guesses, and the "never guess" rule was never a licence to refuse
// to reason:
//   - bare `BaseType "Omen "` vs pattern "Omen ": "Omen " ⊆ P ⊆ N  -> PROVEN true.
//   - `BaseType == "Chaos Orb"` vs pattern "Omen ": N contains "Omen ", and
//     "Chaos Orb" does not, so N !== "Chaos Orb" -> PROVEN false.
//   - bare `BaseType "Sceptre"` vs pattern "Omen ": N might be "Omen Sceptre",
//     or might be "Omen of Chance". GENUINELY UNDECIDABLE -> 'unknown', and
//     FC.evaluate (called on its own, with no world facts pinned) still says so.
FC.test('a pattern item PROVES the BaseType conditions it can, and stays honestly uncertain on the one it cannot', () => {
  const pattern = { name: 'Omen ', classCandidates: null, isPattern: true };

  const provenTrue = FC.parseFilter('Show\n\tBaseType "Omen "\nHide\n').blocks;
  FC.assertEq(FC.evaluate(provenTrue, pattern, EVAL_CTX).visibility, 'show',
    'every item the "Omen " pattern stands for contains "Omen " -- decided by proof, not assumed');

  const provenFalse = FC.parseFilter('Show\n\tBaseType == "Chaos Orb"\nHide\n').blocks;
  FC.assertEq(FC.evaluate(provenFalse, pattern, EVAL_CTX).visibility, 'hide',
    'an item whose name contains "Omen " is not the item named exactly "Chaos Orb" -- decided by proof');

  const undecidable = FC.parseFilter('Show\n\tBaseType "Sceptre"\nHide\n').blocks;
  const o = FC.evaluate(undecidable, pattern, EVAL_CTX);
  FC.assertEq(o.visibility, 'uncertain',
    '"Omen Sceptre" and "Omen of Chance" both fit the pattern and disagree -- never guessed either way');
  FC.assertEq(o.uncertainBecause[0].keyword, 'BaseType', 'and the reason is recorded');
});

// The undecidable case above is a FACT ABOUT THE ITEM (does its real, unseen
// name contain "Sceptre"?), identical for both filters -- so it is pinnable,
// exactly like HasExplicitMod, and pinning it must fully decide the filter.
// This is the mechanism FC.compare's world enumeration depends on.
FC.test('a pattern item with its BaseType facts PINNED is fully decided -- the shared-world mechanism', () => {
  const { blocks } = FC.parseFilter('Show\n\tBaseType "Sceptre"\nHide\n');
  const cond = blocks[0].conditions[0];
  const key = FC.baseTypeKey(cond);
  const base = { name: 'Omen ', classCandidates: null, isPattern: true };

  const yes = FC.evaluate(blocks, { ...base, baseTypeFacts: { [key]: true } }, EVAL_CTX);
  const no  = FC.evaluate(blocks, { ...base, baseTypeFacts: { [key]: false } }, EVAL_CTX);
  FC.assertEq(yes.visibility, 'show', 'in the world where the real name DOES contain "Sceptre", the Show block fires');
  FC.assertEq(no.visibility, 'hide', 'in the world where it does not, it falls through to the catch-all Hide');
  FC.assertTrue(!yes.styleUncertain && !no.styleUncertain, 'and neither world leaves the STYLE unpinned either');
});

// The exact/substring shapes ask DIFFERENT questions about the item and must
// never collapse into one shared fact -- pinning `BaseType == "Medium"` must
// not silently answer `BaseType "Medium"` as well.
FC.test('the exact and substring shapes of the same BaseType value are two DIFFERENT facts', () => {
  const exact = FC.parseFilter('Show\n\tBaseType == "Medium"\n').blocks[0].conditions[0];
  const bare  = FC.parseFilter('Show\n\tBaseType "Medium"\n').blocks[0].conditions[0];
  FC.assertTrue(FC.baseTypeKey(exact) !== FC.baseTypeKey(bare),
    'the op is part of the fact key -- `BaseType == "Medium"` and `BaseType "Medium"` are not the same question');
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

// Amended per design doc commit 4b5baf9 ("boolean item-states are context, not
// unknowns"): TwiceCorrupted, Mirrored, Identified, AnyEnchantment and
// WaystoneTier used to be in this list. Marking them undecidable was measured
// to destroy the tool -- 1117 of 1170 items (95.5%) came back 'uncertain' at
// the default endgame context, because of a single early rule with no
// Class/BaseType restriction (0.5/POE2_0_0_5.filter:424-426, `TwiceCorrupted
// True` + `Rarity Rare`). They are removed from UNDECIDABLE below.
//
// AMENDED AGAIN (design doc "5. Comparator", this task): AlwaysShow,
// UnidentifiedItemTier, GemLevel, DropLevel, Width, Height, IsVaalUnique and
// HasVaalUniqueMod are removed from UNDECIDABLE too, for exactly the same
// reason -- `AlwaysShow True` (0.5/POE2_0_0_5.filter:1890) sits in a block
// gated only by Rarity + a 21-class equipment allowlist, so as an unknown it
// poisoned every equipment item, the same failure mode TwiceCorrupted caused.
// AMENDED A THIRD TIME (final review): BaseArmour/BaseEvasion/BaseEnergyShield
// are removed from UNDECIDABLE too. Leaving them there was not conservatism, it
// was a CRASH: compare.js never enumerated them as world facts, so FC.evaluate
// returned 'uncertain' inside a world the comparator believes is fully pinned,
// FC.compare threw engineBugError, and the UI showed "Internal error" with NO
// RESULTS AT ALL. They are documented-valid PoE2 keywords and appear 72x in the
// real filter's disabled blocks -- one FilterBlade toggle from being live. They
// are pinnable numeric item states exactly like Width/Height, so they are
// Context knobs now (see the regression test further down).
//
// The genuinely-undecidable set that remains is HasExplicitMod alone (still
// blanket-'unknown' for any caller that does not independently pin a specific
// instance -- see evaluator.js's `FC.hasExplicitModKey` mechanism), plus the two
// undecidables that are not KEYWORDS at all and so cannot live in this set:
// BaseType against a pattern-item, and a block the parser had to mark
// `unevaluatable`.
FC.test('FC.UNDECIDABLE is exposed as the produced interface artifact and contains only the genuinely undecidable keywords', () => {
  FC.assertTrue(FC.UNDECIDABLE instanceof Set, 'must be a Set');
  FC.assertTrue(FC.UNDECIDABLE.has('HasExplicitMod'), 'HasExplicitMod must be undecidable');
  FC.assertEq(FC.UNDECIDABLE.size, 1, 'exactly this one, no more, no fewer');
});

FC.test('TwiceCorrupted, Mirrored, Identified, AnyEnchantment, WaystoneTier, AlwaysShow, UnidentifiedItemTier, GemLevel, DropLevel, Width, Height, IsVaalUnique, HasVaalUniqueMod, BaseArmour, BaseEvasion and BaseEnergyShield are NOT undecidable -- they are context-driven (the fix)', () => {
  for (const kw of ['TwiceCorrupted', 'Mirrored', 'Identified', 'AnyEnchantment', 'WaystoneTier',
    'AlwaysShow', 'UnidentifiedItemTier', 'GemLevel', 'DropLevel', 'Width', 'Height',
    'IsVaalUnique', 'HasVaalUniqueMod', 'BaseArmour', 'BaseEvasion', 'BaseEnergyShield']) {
    FC.assertTrue(!FC.UNDECIDABLE.has(kw), `${kw} must no longer be in UNDECIDABLE`);
  }
});

// --- Context-driven boolean item-states (Task 4 fix, design doc commit 4b5baf9) ---
//
// These conditions are pinned by Context, not guessed and not left undecidable.
// The engine also enforces the logical implication corrupted === false =>
// twiceCorrupted === false itself, so a caller can never accidentally poison
// the evaluation by setting an inconsistent context.

FC.test('the exact poison rule: TwiceCorrupted True + Rarity Rare does NOT match when ctx.corrupted is false -- the block is skipped, not uncertain', () => {
  const { blocks } = FC.parseFilter(
    'Show # $type->exotic->state $tier->twicecorruptedrare\n\tTwiceCorrupted True\n\tRarity Rare\n');
  const item = { name: 'X', classCandidates: null, isPattern: false };
  const o = FC.evaluate(blocks, item, { ...EVAL_CTX, corrupted: false });
  FC.assertEq(o.visibility, 'hide', 'no block matches -> falls through to the no-match default, never uncertain');
  FC.assertEq(o.decidedBy, null, 'the twicecorruptedrare block must not decide it at all');
});

FC.test('TwiceCorrupted True matches when ctx.corrupted && ctx.twiceCorrupted are both true', () => {
  const { blocks } = FC.parseFilter(
    'Show # $type->exotic->state $tier->twicecorruptedrare\n\tTwiceCorrupted True\n\tRarity Rare\n');
  const item = { name: 'X', classCandidates: null, isPattern: false };
  const o = FC.evaluate(blocks, item, { ...EVAL_CTX, corrupted: true, twiceCorrupted: true });
  FC.assertEq(o.visibility, 'show', 'both flags true -> the block decides, no guess needed');
});

FC.test('Mirrored True, Identified True, AnyEnchantment True and WaystoneTier >= 10 each evaluate from context, not unknown', () => {
  const item = { name: 'X', classCandidates: null, isPattern: false };

  const mirrored = FC.parseFilter('Show\n\tMirrored True\n').blocks;
  FC.assertEq(FC.evaluate(mirrored, item, { ...EVAL_CTX, mirrored: true }).visibility, 'show', 'Mirrored True, ctx.mirrored true');
  FC.assertEq(FC.evaluate(mirrored, item, { ...EVAL_CTX, mirrored: false }).visibility, 'hide', 'Mirrored True, ctx.mirrored false');

  const identified = FC.parseFilter('Show\n\tIdentified True\n').blocks;
  FC.assertEq(FC.evaluate(identified, item, { ...EVAL_CTX, identified: true }).visibility, 'show', 'Identified True, ctx.identified true');
  FC.assertEq(FC.evaluate(identified, item, { ...EVAL_CTX, identified: false }).visibility, 'hide', 'Identified True, ctx.identified false');

  const enchant = FC.parseFilter('Show\n\tAnyEnchantment True\n').blocks;
  FC.assertEq(FC.evaluate(enchant, item, { ...EVAL_CTX, enchanted: true }).visibility, 'show', 'AnyEnchantment True, ctx.enchanted true');
  FC.assertEq(FC.evaluate(enchant, item, { ...EVAL_CTX, enchanted: false }).visibility, 'hide', 'AnyEnchantment True, ctx.enchanted false');

  const waystone = FC.parseFilter('Show\n\tWaystoneTier >= 10\n').blocks;
  FC.assertEq(FC.evaluate(waystone, item, { ...EVAL_CTX, waystoneTier: 15 }).visibility, 'show', 'WaystoneTier >= 10, ctx.waystoneTier 15');
  FC.assertEq(FC.evaluate(waystone, item, { ...EVAL_CTX, waystoneTier: 0 }).visibility, 'hide', 'WaystoneTier >= 10, ctx.waystoneTier 0 (not a waystone)');
});

// --- Context-driven item-states, round two (this task, design doc "5.
// Comparator", step 1) --- AlwaysShow, UnidentifiedItemTier, GemLevel,
// DropLevel, Width, Height, IsVaalUnique and HasVaalUniqueMod: pinned by
// Context exactly like the five above, not guessed and not left undecidable.
FC.test('AlwaysShow, IsVaalUnique and HasVaalUniqueMod (booleans) each evaluate from context, not unknown', () => {
  const item = { name: 'X', classCandidates: null, isPattern: false };

  const alwaysShow = FC.parseFilter('Show\n\tAlwaysShow True\n').blocks;
  FC.assertEq(FC.evaluate(alwaysShow, item, { ...EVAL_CTX, alwaysShow: true }).visibility, 'show', 'AlwaysShow True, ctx.alwaysShow true');
  FC.assertEq(FC.evaluate(alwaysShow, item, { ...EVAL_CTX, alwaysShow: false }).visibility, 'hide', 'AlwaysShow True, ctx.alwaysShow false');

  const vaalUnique = FC.parseFilter('Show\n\tIsVaalUnique True\n').blocks;
  FC.assertEq(FC.evaluate(vaalUnique, item, { ...EVAL_CTX, isVaalUnique: true }).visibility, 'show', 'IsVaalUnique True, ctx.isVaalUnique true');
  FC.assertEq(FC.evaluate(vaalUnique, item, { ...EVAL_CTX, isVaalUnique: false }).visibility, 'hide', 'IsVaalUnique True, ctx.isVaalUnique false');

  const vaalMod = FC.parseFilter('Show\n\tHasVaalUniqueMod True\n').blocks;
  FC.assertEq(FC.evaluate(vaalMod, item, { ...EVAL_CTX, hasVaalUniqueMod: true }).visibility, 'show', 'HasVaalUniqueMod True, ctx.hasVaalUniqueMod true');
  FC.assertEq(FC.evaluate(vaalMod, item, { ...EVAL_CTX, hasVaalUniqueMod: false }).visibility, 'hide', 'HasVaalUniqueMod True, ctx.hasVaalUniqueMod false');
});

FC.test('UnidentifiedItemTier, GemLevel, DropLevel, Width and Height (numeric) each evaluate from context, not unknown', () => {
  const item = { name: 'X', classCandidates: null, isPattern: false };

  const uit = FC.parseFilter('Show\n\tUnidentifiedItemTier >= 4\n').blocks;
  FC.assertEq(FC.evaluate(uit, item, { ...EVAL_CTX, unidentifiedItemTier: 5 }).visibility, 'show', 'UnidentifiedItemTier >= 4, ctx 5');
  FC.assertEq(FC.evaluate(uit, item, { ...EVAL_CTX, unidentifiedItemTier: 0 }).visibility, 'hide', 'UnidentifiedItemTier >= 4, ctx 0 (default)');

  const gem = FC.parseFilter('Show\n\tGemLevel >= 20\n').blocks;
  FC.assertEq(FC.evaluate(gem, item, { ...EVAL_CTX, gemLevel: 20 }).visibility, 'show', 'GemLevel >= 20, ctx 20');
  FC.assertEq(FC.evaluate(gem, item, { ...EVAL_CTX, gemLevel: 0 }).visibility, 'hide', 'GemLevel >= 20, ctx 0 (default)');

  const drop = FC.parseFilter('Show\n\tDropLevel < 8\n').blocks;
  FC.assertEq(FC.evaluate(drop, item, { ...EVAL_CTX, dropLevel: 5 }).visibility, 'show', 'DropLevel < 8, ctx 5');
  FC.assertEq(FC.evaluate(drop, item, { ...EVAL_CTX, dropLevel: 10 }).visibility, 'hide', 'DropLevel < 8, ctx 10');

  const width = FC.parseFilter('Show\n\tWidth <= 2\n').blocks;
  FC.assertEq(FC.evaluate(width, item, { ...EVAL_CTX, width: 2 }).visibility, 'show', 'Width <= 2, ctx 2 (default is 1, also matching)');
  FC.assertEq(FC.evaluate(width, item, { ...EVAL_CTX, width: 3 }).visibility, 'hide', 'Width <= 2, ctx 3');

  const height = FC.parseFilter('Show\n\tHeight 1\n').blocks;
  FC.assertEq(FC.evaluate(height, item, { ...EVAL_CTX, height: 1 }).visibility, 'show', 'Height 1 (bare == 1), ctx 1 (default)');
  FC.assertEq(FC.evaluate(height, item, { ...EVAL_CTX, height: 2 }).visibility, 'hide', 'Height 1, ctx 2');
});

FC.test('Corrupted with a missing value is unknown, not true', () => {
  // A malformed condition (parsed from a bare "Corrupted" line with no
  // True/False value) must never be treated as an automatic match -- the old
  // code's `|| (c.values[0] === undefined)` clause did exactly that.
  const { blocks } = FC.parseFilter('Show\n\tCorrupted\n');
  const item = { name: 'X', classCandidates: null, isPattern: false };
  const o = FC.evaluate(blocks, item, EVAL_CTX);
  FC.assertEq(o.visibility, 'uncertain', 'malformed Corrupted condition must be unknown, never an automatic true');
  FC.assertEq(o.uncertainBecause[0].keyword, 'Corrupted', 'reason recorded');
});

FC.test('HasExplicitMod is still uncertain -- the genuinely undecidable set must not be weakened', () => {
  const { blocks } = FC.parseFilter('Show\n\tBaseType == "X"\n\tHasExplicitMod >=7 "a" "o"\n');
  const o = FC.evaluate(blocks, { name: 'X', classCandidates: null, isPattern: false }, EVAL_CTX);
  FC.assertEq(o.visibility, 'uncertain', 'HasExplicitMod must remain undecidable -- no mod data exists to decide it');
});

// --- Two-world (possible-worlds) evaluation (this task, design doc commit 9bf2607) ---
//
// "unknown must not be contagious -- explore both worlds." A block whose match
// hinges on an unknown condition (no condition definitely false, at least one
// unknown) has exactly two possible worlds: it matches, or it doesn't. Both
// are explored; if they agree on show/hide, that is DECIDED with no guess
// made. If they disagree, the outcome is genuinely 'uncertain' -- not because
// the engine gave up at the first ambiguity, but because it looked all the
// way through and found two live, disagreeing possibilities.
//
// Measured motivation (see evaluator.js's module comment and the report):
// under the OLD single-path evaluator, a single early rule with no BaseType
// at all (0.5/POE2_0_0_5.filter:282, `Class == "Instance Local Items" "Quest
// Items"`) trapped 560 of 1170 items -- including effectively every named
// unique base -- into 'uncertain' the instant it "might match", even though
// for most of them the REST of the filter would show them too either way.

FC.test('two-world: a might-match Show block followed by a definite Show decides show, not uncertain', () => {
  const { blocks } = FC.parseFilter(
    'Show\n\tClass == "Currency"\nShow\n\tBaseType == "X"\n'
  );
  const item = { name: 'X', classCandidates: null, isPattern: false };
  const o = FC.evaluate(blocks, item, EVAL_CTX);
  FC.assertEq(o.visibility, 'show', 'World A (the ambiguous Class block matches) and World B (it does not, falls through to the definite Show) both show it -- decided, no guess about Class');
  FC.assertEq(o.uncertainBecause, [], 'nothing to explain -- no guess was made');
});

FC.test('two-world: a might-match Hide block followed by a definite Hide decides hide, not uncertain', () => {
  const { blocks } = FC.parseFilter(
    'Hide\n\tClass == "Currency"\nHide\n\tBaseType == "X"\n'
  );
  const item = { name: 'X', classCandidates: null, isPattern: false };
  const o = FC.evaluate(blocks, item, EVAL_CTX);
  FC.assertEq(o.visibility, 'hide', 'both worlds hide -- decided, no guess about Class');
});

FC.test('two-world: a might-match Show block followed by a definite Hide DISAGREE -- genuinely uncertain', () => {
  const { blocks } = FC.parseFilter(
    'Show\n\tClass == "Currency"\nHide\n\tBaseType == "X"\n'
  );
  const item = { name: 'X', classCandidates: null, isPattern: false };
  const o = FC.evaluate(blocks, item, EVAL_CTX);
  FC.assertEq(o.visibility, 'uncertain', 'World A shows it, World B hides it -- the worlds truly disagree');
  FC.assertEq(o.uncertainBecause[0].keyword, 'Class', 'the branching condition is recorded');
});

FC.test('two-world: worlds agree on visibility but the might-match block changes styling -> decided, styleUncertain true', () => {
  const { blocks } = FC.parseFilter(
    'Show\n\tClass == "Currency"\n\tSetFontSize 45\n\tContinue\nShow\n\tBaseType == "X"\n'
  );
  const item = { name: 'X', classCandidates: null, isPattern: false };
  const o = FC.evaluate(blocks, item, EVAL_CTX);
  FC.assertEq(o.visibility, 'show', 'both worlds show it');
  FC.assertEq(o.uncertainBecause, [], 'visibility itself required no guess');
  FC.assertTrue(o.styleUncertain, 'World A applied SetFontSize 45 on the way, World B skipped straight past it -- the two worlds style it differently even though they agree on show/hide');
});

// OBSOLETE TEST REMOVED (this task): 'two-world: exceeding the branch cap
// yields uncertain with branchCapHit, not a silently truncated guess'. It
// built a chain of 20 ambiguous Continue blocks and asserted the OLD capped
// search's own resource limit kicked in (branchCapHit: true, visibility
// forced to 'uncertain' once forkCount exceeded BRANCH_CAP). That behaviour
// no longer exists to test: there is no search left to cap. The replacement
// below reuses the identical construction (extended past 30 blocks, per this
// task's instructions) and pins what the EXACT linear DP actually proves
// about it -- which is the opposite of what the old cap reported.
FC.test('DP: a long chain of 30+ unknown Continue blocks that all lead to the same visibility is DECIDED, not uncertain -- this is exactly the case the old branch-cap search wrongly reported as uncertain', () => {
  // Every one of these 35 blocks carries an undecidable HasExplicitMod
  // condition (ambiguous) AND a Continue action. Because of Continue, BOTH
  // possible worlds at each block -- "it matches" and "it doesn't" -- resume
  // at the exact same next block; the ambiguity can only ever affect STYLE,
  // never which block ultimately decides visibility. So V(i) = V(i+1) for
  // every single one of these 35 indices, and the whole chain collapses for
  // free, however long it is -- no explosion, because there is no search: a
  // block's own reachable-visibility set is looked up once, not re-explored
  // per incoming path.
  //
  // The OLD capped two-world search did NOT see this: it incremented
  // forkCount for every block with an unknown condition, with no regard for
  // whether the two branches were actually vacuous (converged to the same
  // continuation). A chain of just 20 such blocks alone exceeded its
  // BRANCH_CAP of 16 and returned 'uncertain' + branchCapHit: true -- a
  // reported resource limit standing in for what was, provably, always a
  // decided answer. That is precisely the "search artifact reported as an
  // answer" this task exists to eliminate.
  let text = '';
  for (let i = 0; i < 35; i++) text += 'Show\n\tBaseType == "X"\n\tHasExplicitMod >=1 "a"\n\tContinue\n';
  const { blocks } = FC.parseFilter(text);
  const item = { name: 'X', classCandidates: null, isPattern: false };
  const o = FC.evaluate(blocks, item, EVAL_CTX);
  FC.assertEq(o.visibility, 'hide', 'no block ever decides (all 35 carry Continue) -- falls through to the end-of-file default, DECIDED, not uncertain');
  FC.assertTrue(o.styleUncertain, 'style is still genuinely unpinned: any of the 35 blocks might or might not have applied its actions on the way -- a separate concern from the (decided) visibility');
});

FC.test('two-world: HasExplicitMod ambiguity that leads to a real disagreement is still uncertain, never guessed', () => {
  const { blocks } = FC.parseFilter(
    'Show\n\tBaseType == "X"\n\tHasExplicitMod >=1 "a"\nHide\n\tBaseType == "X"\n'
  );
  const item = { name: 'X', classCandidates: null, isPattern: false };
  const o = FC.evaluate(blocks, item, EVAL_CTX);
  FC.assertEq(o.visibility, 'uncertain', 'World A (assume HasExplicitMod true) shows it, World B (assume false, fall through) hides it -- genuinely undecidable, the genuinely-undecidable set is not weakened by exploring both worlds');
  FC.assertEq(o.uncertainBecause[0].keyword, 'HasExplicitMod', 'reason recorded');
});

// OBSOLETE TEST REMOVED (this task): 'FC.BRANCH_CAP is exposed and is exactly
// 16, per the design doc'. FC.BRANCH_CAP no longer exists -- there is no
// search left to bound, so there is nothing for a constant to cap. See
// task-4-report.md for the measurement showing the cap's removal changes
// nothing about the real filter's show/hide/uncertain split (it was already
// exact for every item that reached it); what changes is that the tool no
// longer has an artificial ceiling that COULD have mattered on a
// pathological filter, and no longer reports a resource-limit flag that was
// occasionally standing in for a real answer (see the replacement test
// above).

// --- MEASURED, end-to-end against the real filter (post-two-world-fix, design doc commit 9bf2607) ---
//
// THE HEADLINE CASE the fix exists for: a real named unique base, evaluated at
// Rarity: Unique (the only rarity at which "how does the filter treat this
// unique" is a meaningful question -- these BaseType names are shared with
// their non-unique gear base, so Rarity: Rare would ask a different, unrelated
// question about the same name). Measured against ALL 379 distinct BaseType
// names appearing in an enabled $type->uniques block: under the OLD
// single-path evaluator only 5/379 decided (the rest trapped the instant L282
// -- Class unknown, no BaseType at all -- "might matched"). Under the NEW
// two-world evaluator, 88/379 decide. The remaining 291 are NOT a residual
// bug: every one of them is a base whose OWN real uniques tier is itself a
// Hide block (L3961 $tier->t3 / L3973 $tier->hideable) -- so World A (L282
// might show it, Class unknown) and World B (its own real tier hides it)
// GENUINELY disagree, and 'uncertain' is the honest answer, not a cop-out.
// Verified precisely: of the 291 still-uncertain names, 291/291 have a
// Hide-only own tier, and 0/88 decided names disagree with their own tier.
FC.golden('a real unique base (named in a Show-tier $type->uniques block) is DECIDED, not uncertain, once both worlds are explored', (text) => {
  const { blocks } = FC.parseFilter(text);
  const { items } = FC.deriveItemSet([blocks]);
  const ctx = { ...FC.DEFAULT_CONTEXT, rarity: 'Unique' };

  // Abyss Tablet and Grand Spear are named in the enabled $type->uniques
  // $tier->t1 Show block (0.5/POE2_0_0_5.filter:3791) and have
  // classCandidates: null (no Class-bearing block ever names them) --
  // exactly the shape that used to be trapped uncertain by L282 alone.
  // Emerald is ALSO in that same t1 block but has a resolved singleton
  // classCandidates (['Jewels'], via its own dedicated jewels rule) -- kept
  // here to show the fix works for both the null-class and resolved-class
  // cases of the same "named in a uniques block" shape.
  const expectedClassCandidates = { 'Abyss Tablet': null, 'Grand Spear': null, Emerald: ['Jewels'] };
  for (const name of Object.keys(expectedClassCandidates)) {
    const it = items.find(i => i.name === name);
    FC.assertTrue(!!it, `${name} must be in the derived item set`);
    FC.assertEq(it.classCandidates, expectedClassCandidates[name], `${name} classCandidates as measured`);
    const o = FC.evaluate(blocks, it, ctx);
    FC.assertEq(o.visibility, 'show',
      `${name}: World A (L282, Class unknown, might show it) and World B (falls through to its own real t1 tier, L3791, which also shows it) AGREE -- decided, no guess about its true class`);
  }
});

// The complementary, equally-important half of the same measurement: a real
// unique base whose own tier HIDES it must still come back uncertain -- this
// proves the fix distinguishes genuine agreement from genuine disagreement,
// rather than just optimistically assuming 'show' whenever an early rule
// might fire. 'Giant Maul' is named only in the Hide $tier->t3 block
// (0.5/POE2_0_0_5.filter:3961).
FC.golden('a real unique base whose own tier HIDES it stays honestly uncertain (worlds genuinely disagree), not optimistically shown', (text) => {
  const { blocks } = FC.parseFilter(text);
  const { items } = FC.deriveItemSet([blocks]);
  const giantMaul = items.find(i => i.name === 'Giant Maul');
  FC.assertTrue(!!giantMaul, 'Giant Maul must be in the derived item set');
  const o = FC.evaluate(blocks, giantMaul, { ...FC.DEFAULT_CONTEXT, rarity: 'Unique' });
  FC.assertEq(o.visibility, 'uncertain',
    'World A (L282 might show it) and World B (its own real t3 tier, L3961, Hides it) genuinely disagree -- this must stay uncertain, not default to show');
});

// Measures the headline number precisely, across the WHOLE real 379-name set
// (not just the 3 hand-picked examples above), and pins it as a regression
// guard: the fix must not merely work on cherry-picked items.
FC.golden('across all 379 real unique-tagged BaseType names, the two-world fix raises decided answers from a handful to a real fraction (pinned, not just improved)', (text) => {
  const { blocks } = FC.parseFilter(text);
  const { items } = FC.deriveItemSet([blocks]);
  const ctx = { ...FC.DEFAULT_CONTEXT, rarity: 'Unique' };

  const uniqueNames = new Set();
  for (const b of blocks) {
    if (!b.enabled || !b.tag || b.tag.type !== 'uniques') continue;
    for (const c of b.conditions) if (c.keyword === 'BaseType' && c.op === '==') for (const v of c.values) uniqueNames.add(v);
  }
  FC.assertEq(uniqueNames.size, 379, 'distinct BaseType names named in an enabled $type->uniques block');

  let decided = 0, uncertain = 0;
  for (const name of uniqueNames) {
    const it = items.find(i => i.name === name);
    if (!it) continue;
    const v = FC.evaluate(blocks, it, ctx).visibility;
    if (v === 'uncertain') uncertain++; else decided++;
  }
  // RE-MEASURED (this task, design doc "5. Comparator", step 1): was
  // { decided: 88, uncertain: 291 } before AlwaysShow/UnidentifiedItemTier/
  // GemLevel/DropLevel/Width/Height/IsVaalUnique/HasVaalUniqueMod moved from
  // UNDECIDABLE into Context. Moving them out resolves 5 more unique bases
  // whose only remaining ambiguity was one of these eight conditions (e.g. a
  // Vaal-specific or gem-specific unique tier gated by IsVaalUnique/GemLevel
  // alongside their own Class check) -- an improvement, not a regression;
  // re-pinned here as the new measured baseline.
  FC.assertEq({ decided, uncertain }, { decided: 93, uncertain: 286 }, 'decided/uncertain split across every real named unique base at Rarity: Unique');
  console.log('unique-base decided/uncertain split (Rarity: Unique)', { decided, uncertain, total: uniqueNames.size });
});

// Divine Orb was already decided before this task (its classCandidates never
// overlap any ambiguous Class-gated block on its path, so it never forks at
// all) -- kept as a regression guard that the two-world rewrite didn't
// disturb the zero-ambiguity fast path.
FC.golden("Divine Orb decides 'show' end-to-end at the default endgame context -- no longer uncertain", (text) => {
  const { blocks } = FC.parseFilter(text);
  const { items } = FC.deriveItemSet([blocks]);
  const divineOrb = items.find(i => i.name === 'Divine Orb');
  FC.assertTrue(!!divineOrb, 'Divine Orb must be in the derived item set');
  FC.assertEq(divineOrb.classCandidates.slice().sort(), ['Incubators', 'Stackable Currency'], 'candidate set intact');

  const o = FC.evaluate(blocks, divineOrb, EVAL_CTX);
  FC.assertEq(o.visibility, 'show', 'Divine Orb must decide, not uncertain');
  FC.assertEq(o.decidedBy.tag.type, 'currency', 'decided by the real currency tier block');
  FC.assertEq(o.styleUncertain, false, 'zero ambiguity on this path -- style is fully determined too');
});

// Kept as an independent regression check on the Class mechanism alone.
FC.golden('isolated confirmation: Divine Orb decides true against the real currency block (Task 3 design goal)', (text) => {
  const { blocks: allBlocks } = FC.parseFilter(text);
  const { items } = FC.deriveItemSet([allBlocks]);
  const divineOrb = items.find(i => i.name === 'Divine Orb');
  const blocks = allBlocks.filter(b => b.line >= 3300);   // just above L3322, past all exotic-state/decorator noise
  const o = FC.evaluate(blocks, divineOrb, EVAL_CTX);
  FC.assertEq(o.visibility, 'show', 'every candidate satisfies the currency block\'s Class condition -> decided true, no guess');
  FC.assertEq(o.decidedBy.tag.type, 'currency', 'decided by the real currency tier block');
});

// A generic Rare ring stand-in (no dedicated BaseType tier of its own -- same
// hand-built shape used throughout this suite since task 4).
//
// RE-MEASURED (this task, design doc "5. Comparator", step 1): before
// AlwaysShow/UnidentifiedItemTier moved from UNDECIDABLE into Context, this
// item was genuinely 'uncertain' at AreaLevel 82 -- a real disagreement
// between several early rules whose only gate was one of those two
// (undecidable) conditions and the endgame rare hide layer. Now that both are
// pinned by Context (defaults: alwaysShow false, unidentifiedItemTier 0),
// those early rules DEFINITIVELY fail to match (0 does not satisfy `>= 4`;
// false does not satisfy `True`) instead of forking two live worlds -- so
// this item is now FULLY DECIDED at both area levels: exactly the property
// this task's comparator fix depends on (a pinned class + pinned context
// leaves nothing ambiguous for a non-pattern item with no HasExplicitMod on
// its path). This is an improvement, not a regression -- re-pinned as the new
// measured baseline.
FC.golden('a generic Rare Iron Ring stand-in end-to-end: now FULLY DECIDED at both area levels (AlwaysShow/UnidentifiedItemTier are pinned by Context, not forked)', (text) => {
  const { blocks } = FC.parseFilter(text);
  const item = { name: 'Iron Ring', classCandidates: ['Rings'], isPattern: false };

  const maps = FC.evaluate(blocks, item, { ...FC.DEFAULT_CONTEXT, areaLevel: 82 });
  FC.assertEq(maps.visibility, 'hide', 'AlwaysShow/UnidentifiedItemTier-gated rules definitively fail to match at their Context defaults, so the walk falls straight through to the endgame rare hide layer -- decided, no guess');
  FC.assertEq(maps.uncertainBecause, [], 'nothing left to explain -- the class is pinned and no HasExplicitMod condition is on this item\'s path');

  const lvl = FC.evaluate(blocks, item, { ...FC.DEFAULT_CONTEXT, areaLevel: 30 });
  FC.assertEq(lvl.visibility, 'show', 'while levelling, a real levelling-rare-jewellery tier decides it directly');
  FC.assertEq(lvl.uncertainBecause, [], 'nothing left to explain here either');
  FC.assertEq(lvl.styleUncertain, false, 'fully decided, styling included -- no residual ambiguity of any kind for this item');
});

// The REAL derived "Iron Ring" item (as opposed to the hand-built classCandidates:['Rings']
// stand-in used in every test above and in every prior iteration of this task) -- measured, not
// assumed. This task's own brief states a ground truth ("Rare Iron Ring at areaLevel 82 is HIDDEN
// by $tier->raresendgame; at areaLevel 30 it is not"); measured directly against the real filter,
// this does NOT hold, for the same reason the equivalent claim never held in every prior report in
// this file's history: no BaseType-dedicated tier exists for a plain "Iron Ring", so the walk
// reaches the filter's own GENERIC equipment layers first, and the real Iron Ring's classCandidates
// is null (co-occurs only in conflicting/disjoint Class sets in the real filter -- the identical
// shape as 'Unset Ring'/'Tawhoan Tower Shield', see itemset.js) -- Class itself is unresolved for
// this item, not merely absent from one particular block.
//
// Named precisely (0.5/POE2_0_0_5.filter, verified by direct trace, not guessed):
//   AreaLevel 82 -- genuine disagreement between
//     HIDE: :5149  $type->hidelayer $tier->final     -- Class over a 25-class allowlist that
//                                                        DOES include "Rings", but Iron Ring's
//                                                        classCandidates is null -> ambiguous.
//     SHOW: :5165  $type->anyremaining $tier->restex  -- the filter's own unconditional final
//                                                        catch-all ("previously unknown item"),
//                                                        reached only if :5149 does not match.
//   AreaLevel 30 -- a DIFFERENT genuine disagreement (the endgame layer is out of play at this
//   level, same as the synthetic stand-in above) between
//     SHOW: :4602  $type->leveling->rare->universal $tier->highertier4 -- gated by the same
//                                                        unresolved Class check (Iron Ring's
//                                                        classCandidates is null).
//     HIDE: :5149  the same final hide-layer as above (canonical-world decidedBy is :4820, a
//                                                        DIFFERENT, definite leveling-rare-hide
//                                                        block, since AreaLevel/Rarity are known
//                                                        context there -- but :5149 remains live
//                                                        in the world where :4602 does not match).
// This is not a DP bug -- the DP proves both worlds are genuinely reachable at both area levels,
// exactly as it does for the classCandidates:null bucket generally. It IS a correction to this
// task's stated expectation, which (like the original task-4 brief's Iron Ring claim) turns out
// not to hold once measured against the real filter's actual structure and this item's actual,
// unresolved class evidence.
//
// RE-MEASURED (this task, design doc "5. Comparator", step 1): UnidentifiedItemTier at :4603 used
// to be one of the branching reasons at AreaLevel 30 (it was undecidable). Now that it is pinned
// by Context (default 0, so `UnidentifiedItemTier >= 4` definitively fails), it no longer
// contributes -- but this item is STILL genuinely uncertain at both area levels, for a reason that
// was ALWAYS present alongside it and is untouched by this task: Iron Ring's classCandidates is
// null, so every Class condition on its path remains genuinely unresolved (this is exactly the
// residual the design doc says survives: Class-ambiguity for a classCandidates:null item, and
// HasExplicitMod). This is the clean, real-filter confirmation that Step 1 removed exactly the
// AlwaysShow/UnidentifiedItemTier-shaped false ambiguity and nothing else -- the remaining
// ambiguity is the SAME Class-resolution gap Task 3/4 already documented.
FC.golden('the REAL derived "Iron Ring" (not the synthetic stand-in) is genuinely, provably uncertain at both areaLevel 82 and 30, purely from its unresolved Class -- not simply hidden/shown by $tier->raresendgame as a naive reading suggests', (text) => {
  const { blocks } = FC.parseFilter(text);
  const { items } = FC.deriveItemSet([blocks]);
  const ironRing = items.find(i => i.name === 'Iron Ring');
  FC.assertTrue(!!ironRing, 'a real "Iron Ring" BaseType must exist in the derived item set');
  FC.assertEq(ironRing.classCandidates, null, 'no block in the real filter resolves a class for it -- same conflicting-evidence shape as Unset Ring / Tawhoan Tower Shield');

  const maps = FC.evaluate(blocks, ironRing, { ...FC.DEFAULT_CONTEXT, areaLevel: 82 });
  FC.assertEq(maps.visibility, 'uncertain', 'a genuine disagreement between the final hide-layer (:5149) and the unconditional catch-all Show (:5165) -- proven exhaustively, not a resource limit');
  FC.assertTrue(maps.uncertainBecause.some(c => c.keyword === 'Class' && c.line === 5150), 'the Class condition of the :5149 final hide-layer is among the branching reasons');
  FC.assertTrue(maps.uncertainBecause.every(c => c.keyword === 'Class' || c.keyword === 'HasExplicitMod'), 'AlwaysShow/UnidentifiedItemTier must no longer appear as branching reasons -- they are pinned by Context now');

  const lvl = FC.evaluate(blocks, ironRing, { ...FC.DEFAULT_CONTEXT, areaLevel: 30 });
  FC.assertEq(lvl.visibility, 'uncertain', 'still uncertain while levelling, purely from Class ambiguity now -- not a leftover of the areaLevel-82 case');
  FC.assertTrue(lvl.uncertainBecause.some(c => c.keyword === 'Class'), 'a Class condition is among the branching reasons while levelling');
  FC.assertTrue(lvl.uncertainBecause.every(c => c.keyword === 'Class' || c.keyword === 'HasExplicitMod'), 'UnidentifiedItemTier must no longer appear -- it is pinned by Context (default 0) and definitively fails `>= 4`');
});

// Confirms the Class+AreaLevel MECHANISM ITSELF directly against the real filter's own rule
// text, sliced to isolate it from every earlier section (L630, L1165, L1178, L1889 included)
// -- the only way to demonstrate it decides Iron Ring at all, since (as measured above) it is
// architecturally unreachable end-to-end for a generic, BaseType-less item: every equipment
// class has an earlier UnidentifiedItemTier-gated Show rule or the AlwaysShow directive sitting
// in front of it. Kept as an independent regression check.
FC.golden('the real L2251 Class+AreaLevel gate decides Iron Ring exactly as designed, confirmed in isolation from the earlier sections', (text) => {
  const { blocks: allBlocks } = FC.parseFilter(text);
  const blocks = allBlocks.filter(b => b.line >= 2200);   // just above L2251, past the earlier noise
  const item = { name: 'Iron Ring', classCandidates: ['Rings'], isPattern: false };
  const base = { ...FC.DEFAULT_CONTEXT, areaLevel: 82 };

  const maps = FC.evaluate(blocks, item, base);
  FC.assertEq(maps.visibility, 'hide', 'a Rare ring is hidden in maps once the earlier gates are out of the way');
  FC.assertEq(maps.decidedBy.tag.tier, 'raresendgame', 'decided by the endgame rare hide layer');

  const lvl = FC.evaluate(blocks, item, { ...base, areaLevel: 30 });
  FC.assertTrue(!lvl.decidedBy || !lvl.decidedBy.tag || lvl.decidedBy.tag.tier !== 'raresendgame',
    'the endgame layer must NOT decide it while levelling');
});

// Regression guard for the headline "is this tool useful or drowning in non-answers" measure.
// Before this task (capped two-world SEARCH): show 388 / hide 220 / uncertain 562, of which 466
// were reported 'uncertain' only because forkCount exceeded the 16-branch cap (branchCapHit:
// true) -- a resource limit standing in for an answer, not a proof. After this task (EXACT
// linear-time DP, no search, no cap): the split is measured IDENTICAL -- show 388 / hide 220 /
// uncertain 562 -- but every one of those 562 is now a PROVEN exhaustive disagreement (V(0) has
// both 'show' and 'hide' reachable, verified over every block, not just the first 16 ambiguous
// ones). Verified directly, item by item, that visibility never differs between the old capped
// search and the new DP for any of the 1170 items (see task-4-report.md); the cap was never
// actually distorting THIS filter's aggregate answer, but it was reporting 466 real, honest
// verdicts as an unverified guess ("the search gave up") when they were, in fact, always the
// exact, fully-explored truth. That distinction -- measured coincidence vs. proof -- is the
// entire point of this task.
//
// Every one of the 551 items with ANY class evidence (singleCandidate + multiCandidate) decides
// with ZERO uncertain among them (verified separately, below). The remaining 562 uncertain are
// exclusively among the 619 classCandidates:null items -- see task-4-report.md for the named
// competing blocks (0.5/POE2_0_0_5.filter:5149 vs :5165, the filter's own final Hide-then-
// unconditional-Show catch-all pair) that make this bucket genuinely, provably irreducible: no
// external item database means the engine cannot resolve which of the two the item's real class
// falls into.
//
// RE-MEASURED again after this task (design doc "5. Comparator", step 1 --
// AlwaysShow/UnidentifiedItemTier/GemLevel/DropLevel/Width/Height/IsVaalUnique/
// HasVaalUniqueMod moved from UNDECIDABLE into Context): the aggregate split
// is, perhaps surprisingly, measured IDENTICAL again -- still show 388 / hide
// 220 / uncertain 562. This is not a sign the fix did nothing (see the
// re-pinned Iron Ring and unique-base tests elsewhere in this file, which DO
// change): every one of the 562 classCandidates:null items' uncertainty is
// already fully explained by Class/HasExplicitMod ambiguity alone (per the
// paragraph above), so removing a DIFFERENT source of ambiguity from blocks
// those items also pass through changes WHICH conditions are cited in
// `uncertainBecause`, but not the final verdict. And of the 551
// classCandidates-resolved items, none happens to have its resolved class
// overlap one of the specific blocks gated by these eight conditions in a way
// that flips a decided verdict (confirmed: `resolvedShow + resolvedHide` is
// still exactly 551, still zero uncertain, in the golden test below this one).
FC.golden('endgame show/hide/uncertain counts are pinned against the real filter (regression guard, re-measured after replacing the capped search with an exact linear DP)', (text) => {
  const { blocks } = FC.parseFilter(text);
  const { items } = FC.deriveItemSet([blocks]);
  let show = 0, hide = 0, uncertain = 0, styleUncertain = 0;
  for (const item of items) {
    const o = FC.evaluate(blocks, item, EVAL_CTX);
    if (o.visibility === 'show') show++; else if (o.visibility === 'hide') hide++; else uncertain++;
    if (o.styleUncertain) styleUncertain++;
  }
  FC.assertEq(items.length, 1170, 'total derived items');
  FC.assertEq({ show, hide, uncertain }, { show: 388, hide: 220, uncertain: 562 }, 'endgame (Rarity Rare) visibility counts -- identical to the capped search, now PROVEN rather than measured-under-a-limit');
  // These three numbers are the SAME 388 / 220 / 562 the comparator now reports
  // as bothShowSame / bothHide / agreeVisibilityUnknown when the real filter is
  // compared against itself -- as they must be: comparing a filter with itself
  // can decide exactly the items the filter alone can decide, and no more. Before
  // the final review's totals fix, the comparator claimed 944 decidedly-shown
  // items against this very measurement's 388.
  console.log('endgame visibility counts', { total: items.length, show, hide, uncertain, styleUncertain });   // surfaced in the UI too
});

// Every item with ANY class evidence at all (classCandidates non-null) now decides cleanly --
// the two-world fix's effect is concentrated exactly where the design doc predicted (the
// classCandidates:null population), not spread unpredictably across the whole item pool.
FC.golden('every item with resolved classCandidates (singleton or multi) decides cleanly -- zero uncertain among them', (text) => {
  const { blocks } = FC.parseFilter(text);
  const { items } = FC.deriveItemSet([blocks]);
  let resolvedShow = 0, resolvedHide = 0, resolvedUncertain = 0;
  for (const item of items) {
    if (!item.classCandidates) continue;
    const v = FC.evaluate(blocks, item, EVAL_CTX).visibility;
    if (v === 'show') resolvedShow++; else if (v === 'hide') resolvedHide++; else resolvedUncertain++;
  }
  FC.assertEq(resolvedUncertain, 0, 'no item with class evidence should remain uncertain at the default endgame context');
  FC.assertEq(resolvedShow + resolvedHide, 551, 'matches the 269 singleCandidate + 282 multiCandidate coverage from Task 3');
});

// --- Comparator (Task 5) ---
//
// THE BRIEF'S APPROACH (evaluate each side, bucket on (a.visibility,
// b.visibility), 'uncertain' if either side is uncertain) IS WRONG: measured
// on the real filter, 562 of 1170 items (including all 272 uniques) have a
// genuinely unknowable visibility, so verdict-vs-verdict reports ~48% of the
// item pool as 'uncertain' -- and reports the SAME 562 uncertain rows when a
// filter is compared against ITSELF, failing the tool's own acceptance test.
//
// THE FIX (design doc "5. Comparator — compare in the same world"): the
// unknown facts (what class is this item?) are properties of the ITEM,
// identical for both filters. Evaluate both filters under the SAME assumed
// world (one world per possible class, per FC.evaluate's own tri-state Class
// semantics), and classify the COMPARISON world by world. If every world
// agrees whether — and how — the two filters differ, that is decided even
// when the visibility itself is not.

FC.test('A hides X, B shows X -> onlyTheirsShows', () => {
  const A = FC.parseFilter('Hide\n\tBaseType == "X"\n').blocks;
  const B = FC.parseFilter('Show\n\tBaseType == "X"\n').blocks;
  const items = [{ name: 'X', classCandidates: null, isPattern: false }];
  const r = FC.compare(A, B, items, EVAL_CTX);
  FC.assertEq(r.rows[0].bucket, 'onlyTheirsShows', 'bucket');
  FC.assertEq(r.buckets.onlyTheirsShows.length, 1, 'count');
});

FC.test('both show X with different SetFontSize -> bothShowDiffer', () => {
  const A = FC.parseFilter('Show\n\tBaseType == "X"\n\tSetFontSize 45\n').blocks;
  const B = FC.parseFilter('Show\n\tBaseType == "X"\n\tSetFontSize 30\n').blocks;
  const r = FC.compare(A, B, [{ name: 'X', classCandidates: null, isPattern: false }], EVAL_CTX);
  FC.assertEq(r.rows[0].bucket, 'bothShowDiffer', 'bucket');
});

// THE KEY ONE. Both filters carry the IDENTICAL text: a quest-items-style
// exemption (Show, Class == two names, no BaseType -- mirrors the real
// filter's L282 $type->questlikeexception) plus the item's own Hide tier (a
// plain BaseType match). The item's class is wholly unresolvable
// (classCandidates: null): no block anywhere pins its class, mirroring the
// real filter's 619 classCandidates:null items (which is where all 562 of
// the real filter's genuinely-uncertain-verdict items live, per Task 4).
//
// Verdict-vs-verdict would call this 'uncertain' for EACH filter separately
// (World A -- it IS a quest item -- shows it; World B -- it is NOT --
// falls to the Hide tier: these genuinely disagree in isolation, exactly
// like the real Giant Maul case from task-4-report.md). But comparing IN THE
// SAME WORLD: in the "Instance Local Items"/"Quest Items" worlds, BOTH
// filters show it (the identical exemption fires identically for both); in
// the sentinel "some other class" world, BOTH fall through to the identical
// Hide tier. The two filters AGREE in every world -- decidedly no
// difference -- even though the item's own visibility is never resolved.
//
// AMENDED (final review -- IMPORTANT 5). This test used to assert
// `bothShowSame`, and that label was FALSE: the two filters do agree in every
// world (which is the load-bearing claim, and it is preserved), but they agree
// on an outcome that is 'show' in one world and 'hide' in another. Nobody knows
// whether this item is shown. The old bucket loop treated bothShowSame and
// bothHide worlds as compatible and silently PREFERRED 'show' -- so the row was
// labelled "Both show it, same styling" and counted into BOTH filters' "shows"
// totals, for an item NEITHER filter is known to show. On the real filter that
// mislabelled 556 rows and inflated the headline from 388 to 944.
//
// `agreeVisibilityUnknown` says exactly, and only, what is true: no difference,
// visibility not knowable. It is emphatically NOT `uncertain` -- the comparison
// itself is decided.
FC.test('THE KEY ONE: unresolvable-class item, identical quest-exemption + identical Hide tier in both filters -> agreement, never uncertain', () => {
  const text = 'Show\n\tClass == "Instance Local Items" "Quest Items"\nHide\n\tBaseType == "Ghost Maul"\n';
  const A = FC.parseFilter(text).blocks;
  const B = FC.parseFilter(text).blocks;   // parsed separately -- NOT the same array reference, on purpose
  const item = { name: 'Ghost Maul', classCandidates: null, isPattern: false };
  const r = FC.compare(A, B, [item], EVAL_CTX);
  FC.assertEq(r.buckets.uncertain.length, 0, 'never uncertain -- they agree in every world');
  FC.assertEq(r.buckets.onlyMineShows.length + r.buckets.onlyTheirsShows.length + r.buckets.bothShowDiffer.length, 0,
    'and it is not a difference in any direction either');
  FC.assertEq(r.rows[0].bucket, 'agreeVisibilityUnknown',
    'the quest worlds show it, the sentinel world hides it: the filters AGREE, but on WHAT is not knowable -- so it must not be labelled "both show"');
  FC.assertEq(r.rows[0].visibilityDecided, false, 'the visibility itself is not decided');
  FC.assertEq(r.rows[0].mineVisibility, null, 'so neither side gets a visibility');
  FC.assertEq(r.totals.mineShown, 0, 'and neither side may be credited with SHOWING it');
  FC.assertEq(r.totals.theirsShown, 0, 'same, the other side');
  FC.assertEq(r.totals.visibilityUnknowable, 1, 'it is counted, plainly, as what it is');
});

// Worlds genuinely DISAGREE on the bucket -- the filters differ only inside
// one world. A: Show on Class=="Foo", Hide on BaseType=="Widget". B: the
// MIRROR IMAGE (Hide on Class=="Foo", Show on BaseType=="Widget"). In the
// "Foo" world, A shows it and B hides it (onlyMineShows); in the sentinel
// ("not Foo") world, A hides it and B shows it (onlyTheirsShows) -- two
// DIFFERENT kinds of difference depending on the item's unknowable true
// class. Neither answer can be asserted with confidence -- honestly uncertain.
FC.test('worlds genuinely disagree on the BUCKET (filters differ only inside one world) -> uncertain', () => {
  const A = FC.parseFilter('Show\n\tClass == "Foo"\nHide\n\tBaseType == "Widget"\n').blocks;
  const B = FC.parseFilter('Hide\n\tClass == "Foo"\nShow\n\tBaseType == "Widget"\n').blocks;
  const item = { name: 'Widget', classCandidates: null, isPattern: false };
  const r = FC.compare(A, B, [item], EVAL_CTX);
  FC.assertEq(r.rows[0].bucket, 'uncertain', 'bucket');
  FC.assertEq(r.buckets.bothShowSame.length, 0, 'not double-counted');
  FC.assertEq(r.buckets.onlyMineShows.length, 0, 'not double-counted either -- the disagreement itself is what is reported');
});

// A genuinely undecidable condition (HasExplicitMod, not resolvable by any
// class-world pinning at all -- it is unconditionally 'unknown' regardless
// of item or context, per evaluator.js's UNDECIDABLE set) makes ONE side
// (not both) uncertain -> the row must be uncertain, never silently folded
// into 'bothShowSame' just because the other side is a plain, decided show.
FC.test('a genuinely undecidable condition on only one side -> uncertain, never counted elsewhere', () => {
  const A = FC.parseFilter('Show\n\tBaseType == "X"\n\tHasExplicitMod >=1 "a"\n').blocks;
  const B = FC.parseFilter('Show\n\tBaseType == "X"\n').blocks;
  const r = FC.compare(A, B, [{ name: 'X', classCandidates: null, isPattern: false }], EVAL_CTX);
  FC.assertEq(r.rows[0].bucket, 'uncertain', 'bucket');
  FC.assertEq(r.buckets.bothShowSame.length, 0, 'not double-counted');
});

// A resolved (non-null) classCandidates item needs no world enumeration at
// all -- FC.evaluate's own tri-state Class logic over the candidate SET
// already captures the ambiguity soundly (Task 3's design). Confirms
// compare.js does not needlessly fork a single-world item.
FC.test('a resolved classCandidates item (Divine-Orb shape) compares in a single world, no forking needed', () => {
  const text = 'Show\n\tClass == "Incubators" "Stackable Currency"\n\tBaseType == "Divine Orb"\n';
  const A = FC.parseFilter(text).blocks;
  const B = FC.parseFilter('Hide\n\tBaseType == "Divine Orb"\n').blocks;
  const item = { name: 'Divine Orb', classCandidates: ['Incubators', 'Stackable Currency'], isPattern: false };
  const r = FC.compare(A, B, [item], EVAL_CTX);
  FC.assertEq(r.rows[0].bucket, 'onlyMineShows', 'A shows it (every candidate satisfies the Class check), B hides it');
});

// --- PATTERN-ITEM BaseType AS A SHARED WORLD FACT (this task) ---
//
// The modelling gap, in miniature. `BaseType "Sceptre"` asked of the pattern-item
// "Omen " is genuinely undecidable IN ISOLATION ("Omen Sceptre" fits the pattern;
// so does "Omen of Chance"). But it is a fact about the ITEM -- the SAME fact for
// both filters -- so two IDENTICAL filters must still prove they agree: in the
// world where the real name contains "Sceptre" both show it, in the world where
// it does not both hide it. Agreement in every world. Decided.
//
// Left as an intra-filter unknown (the pre-this-task model), each side
// independently returned 'uncertain' and the row was `uncertain` -- which is how
// the real filter's 6 pattern-items became a permanent noise floor under every
// comparison, and why the headline acceptance test had to dodge the whole
// comparison via the `blocksA === blocksB` reference shortcut to look green.
FC.test('THE FIX, in miniature: a pattern-item with an undecidable BaseType, in two IDENTICAL filters -> agreement, never uncertain', () => {
  const text = 'Show\n\tBaseType "Sceptre"\nHide\n\tBaseType "Omen "\n';
  const A = FC.parseFilter(text).blocks;
  const B = FC.parseFilter(text).blocks;   // separate parse -- NOT the same array reference
  FC.assertTrue(A !== B, 'two separate parses, so the shortcut cannot answer this');
  const item = { name: 'Omen ', classCandidates: null, isPattern: true };
  const r = FC.compare(A, B, [item], EVAL_CTX);
  FC.assertEq(r.buckets.uncertain.length, 0, 'identical filters agree in every world -- this was `uncertain` before the fix');
  FC.assertEq(r.rows[0].bucket, 'agreeVisibilityUnknown',
    'no difference -- but WHICH way it goes depends on the item\'s real name, so the visibility itself stays honestly unknowable');
  FC.assertEq(r.rows[0].visibilityDecided, false, 'and the tool says so plainly rather than picking one');
});

// THE HONESTY SIDE OF THE SAME MECHANISM -- it must not have bought agreement by
// becoming credulous. Mirror-image filters that differ EXACTLY on the undecidable
// pattern fact: in the "name contains Sceptre" world A shows and B hides; in the
// other world A hides and B shows. The worlds disagree about WHICH KIND of
// difference exists, so the honest answer is `uncertain` -- and it must NEVER be
// an agreement bucket.
FC.test('and it stays honest: mirror-image filters differing behind the SAME pattern fact -> uncertain, never a false agreement', () => {
  const A = FC.parseFilter('Show\n\tBaseType "Sceptre"\nHide\n').blocks;
  const B = FC.parseFilter('Hide\n\tBaseType "Sceptre"\nShow\n').blocks;
  const item = { name: 'Omen ', classCandidates: null, isPattern: true };
  const r = FC.compare(A, B, [item], EVAL_CTX);
  FC.assertEq(r.rows[0].bucket, 'uncertain', 'the two worlds disagree about the KIND of difference -- honestly uncertain');
  FC.assertTrue(r.buckets.bothShowSame.length === 0 && r.buckets.bothHide.length === 0 && r.buckets.agreeVisibilityUnknown.length === 0,
    'two total opposites must never land in ANY agreement bucket');
});

// THE ENUMERATION BOUND MUST FAIL LOUD, NOT SILENTLY (design doc "5. Comparator",
// step 3: "if an item exceeds the bound, report it uncertain and SAY SO -- never
// silently sample"). This pins the honest behaviour AND a latent 32-bit trap
// found while adding the BaseType dimension:
//
//   `1 << n` is a 32-BIT SIGNED shift. At n = 32 JavaScript wraps the shift count
//   modulo 32, so `1 << 32` is 1 -- not 4294967296. A filter with 32 distinct
//   reachable facts would therefore have computed `combos = 1`, sailed under the
//   WORLD_BOUND check, and "compared" the item in ONE ARBITRARY WORLD (every fact
//   false) -- then reported the result as DECIDED. At n = 31 the shift goes
//   NEGATIVE, the mask loop runs zero times, and the item is compared in NO world
//   at all yet still lands in an agreement bucket. Both are fabricated answers,
//   which is the one thing this tool must never produce. `MAX_FACT_BITS` refuses
//   long before either.
FC.test('an item exceeding the enumeration bound is reported UNCERTAIN and flagged -- never sampled, never silently un-enumerated', () => {
  // 32 distinct HasExplicitMod facts, all reachable for item X -- the exact count
  // at which `1 << n` wraps to 1.
  let text = '';
  for (let i = 0; i < 32; i++) text += 'Show\n\tBaseType == "X"\n\tHasExplicitMod >=1 "mod' + i + '"\n';
  text += 'Hide\n';
  const A = FC.parseFilter(text).blocks;
  const B = FC.parseFilter(text).blocks;
  const r = FC.compare(A, B, [{ name: 'X', classCandidates: null, isPattern: false }], EVAL_CTX);

  FC.assertEq(r.boundExceededItems, 1, 'the tool SAYS SO -- the item is counted as having exceeded the bound (surfaced in the UI diagnostics line)');
  FC.assertEq(r.rows[0].bucket, 'uncertain',
    'and it is reported UNCERTAIN. Not "no difference" -- which is what the 1<<32 wrap would have fabricated, from a single arbitrary sampled world');
  FC.assertEq(r.buckets.agreeVisibilityUnknown.length, 0, 'specifically NOT quietly filed as agreement');
  FC.assertEq(r.rows[0].visibilityDecided, false, 'and no visibility is claimed for it either');
});

// And a real difference on a pattern-item, true in EVERY world, is still DETECTED
// outright -- the new dimension must not swallow differences either.
FC.test('a pattern-item difference that holds in every world is DETECTED, not blurred into uncertain', () => {
  const A = FC.parseFilter('Show\n\tBaseType "Omen "\n').blocks;   // PROVEN to match the pattern
  const B = FC.parseFilter('Hide\n\tBaseType "Omen "\n').blocks;
  const item = { name: 'Omen ', classCandidates: null, isPattern: true };
  const r = FC.compare(A, B, [item], EVAL_CTX);
  FC.assertEq(r.rows[0].bucket, 'onlyMineShows', 'A shows every item the pattern stands for, B hides it -- a decided difference in every world');
});

// GOLDEN — THE ACCEPTANCE TEST. The most important test in the project:
// compare the REAL filter against ITSELF. Every difference bucket MUST be empty
// and `uncertain` MUST be zero. If it is not, the comparator model is broken,
// full stop.
//
// IT MUST COMPARE TWO SEPARATE PARSES (this task). It used to pass the SAME
// `blocks` ARRAY to both sides -- and FC.compare had a `blocksA === blocksB`
// shortcut, so THE TEST NEVER EXERCISED THE COMPARISON LOGIC AT ALL. It took a
// reference-identity fast path that no real user can ever take: a user drops two
// FILES, which are always two separate parses, even when the bytes are identical.
// The test would have passed with the comparator completely broken for distinct
// inputs -- and it was concealing exactly that: fed two separate parses of the
// SAME BYTES, the old engine reported 6 `uncertain` rows (the pattern-items).
// The test that is supposed to prove the model is sound proved nothing about the
// path real users take.
//
// So: `parseA` and `parseA2` below are two independent parses of the same text.
// `FC.assertTrue(parseA !== parseA2)` is the guard that this can never silently
// regress into the vacuous form again.
//
// The mechanism that makes it pass is the UNIFIED FIX, now complete: EVERY
// unknown -- class, HasExplicitMod, AND a pattern-item's BaseType matching --
// is a fact about the ITEM, so it is pushed into the shared per-item WORLD and
// pinned there. FC.evaluate is therefore only ever called with worlds that are
// FULLY DECIDED, for EVERY item including pattern-items (enforced: FC.compare
// THROWS -- see `engineBugError` in compare.js -- so this test passing at all is
// live proof that zero worlds returned 'uncertain' across the entire real
// 1170-item pool). Two identical filters then decide by construction: they agree
// in every world, because they ARE the same function of the world.
FC.golden('ACCEPTANCE TEST: the real filter vs a SEPARATE PARSE of itself yields zero differences and zero uncertainty', (text) => {
  const parseA  = FC.parseFilter(text).blocks;   // parse #1
  const parseA2 = FC.parseFilter(text).blocks;   // parse #2 -- same bytes, DIFFERENT objects
  FC.assertTrue(parseA !== parseA2,
    'THE POINT OF THIS TEST: two SEPARATE parses, never the same array reference -- otherwise the ' +
    'blocksA === blocksB shortcut answers it and the comparison logic is never exercised at all');

  const { items } = FC.deriveItemSet([parseA, parseA2]);
  FC.assertEq(items.length, 1170, 'derived item count unchanged');
  FC.assertEq(items.filter(i => i.isPattern).length, 6, 'including the 6 pattern-items that used to be the noise floor');

  const t0 = Date.now();
  const r = FC.compare(parseA, parseA2, items, FC.DEFAULT_CONTEXT);
  const elapsed = Date.now() - t0;

  FC.assertEq(r.buckets.onlyTheirsShows.length, 0, 'a filter must never be reported as showing something it, itself, hides');
  FC.assertEq(r.buckets.onlyMineShows.length, 0, 'same, the other direction');
  FC.assertEq(r.buckets.bothShowDiffer.length, 0, 'a filter cannot style-differ from itself');
  FC.assertEq(r.buckets.bothHideSoundDiffer.length, 0, 'nor SOUND different from itself on the items it hides');
  FC.assertEq(r.buckets.uncertain.length, 0,
    'ZERO uncertain, ON THE REAL CODE PATH -- this read 6 (the pattern-items) before the fix, and the ' +
    'old acceptance test never saw it because it passed the same array twice');
  FC.assertEq(
    r.buckets.bothShowSame.length + r.buckets.bothHide.length + r.buckets.agreeVisibilityUnknown.length, 1170,
    'every item lands in one of the three AGREEMENT buckets (bothShowSame + bothHide + agreeVisibilityUnknown covers the whole pool)');
  FC.assertEq(r.boundExceededItems, 0, 'the classes x 2^facts bound is never exceeded on the real filter -- nothing was silently sampled or reported uncertain via the bound');

  console.log('ACCEPTANCE (two separate parses) runtime (ms)', elapsed,
    'worldClassCount', r.worldClassCount, 'worldsEvaluated (post-reduction)', r.worldsEvaluated,
    'hasExplicitModFactCount', r.hasExplicitModFactCount,
    'baseTypeFactCandidates', r.baseTypeFactCandidates);
});

// GOLDEN — THE SHORTCUT IS A PERFORMANCE OPTIMISATION AND NOTHING ELSE.
//
// `blocksA === blocksB` may elide the second FC.evaluate call (same pure
// function, same inputs => same result). It may NOT change a single answer. It
// used to: it also carried a correctness special-case that skipped 'uncertain'
// worlds, so the shortcut path reported 0 uncertain where the general path
// reported 6. That made it a CORRECTNESS shortcut -- forbidden -- and it is what
// let the modelling gap hide behind a green acceptance test.
//
// This pins the two paths to IDENTICAL results, bucket for bucket and total for
// total, on the real filter. If the shortcut ever starts "helping" again, this
// fails.
FC.golden('the blocksA === blocksB shortcut and the general path produce IDENTICAL buckets on the real filter', (text) => {
  const A  = FC.parseFilter(text).blocks;
  const A2 = FC.parseFilter(text).blocks;
  const { items } = FC.deriveItemSet([A, A2]);

  const viaShortcut = FC.compare(A, A,  items, FC.DEFAULT_CONTEXT);   // blocksA === blocksB
  const viaGeneral  = FC.compare(A, A2, items, FC.DEFAULT_CONTEXT);   // the real user's path

  const counts = r => { const o = {}; for (const k of Object.keys(r.buckets)) o[k] = r.buckets[k].length; return o; };
  FC.assertEq(counts(viaShortcut), counts(viaGeneral),
    'the optimisation must be INVISIBLE in the results -- it reported {uncertain: 0} against the general path\'s {uncertain: 6} before this fix');
  FC.assertEq(viaShortcut.totals, viaGeneral.totals, 'and the totals must be identical too');
  FC.assertEq(viaGeneral.buckets.uncertain.length, 0, 'both of them being 6 would satisfy the equality above -- pin the actual value');

  // Row for row, not just in aggregate.
  const rowKey = r => r.rows.map(row => row.item.name + '|' + row.bucket + '|' + row.mineVisibility + '|' + row.theirsVisibility).join('\n');
  FC.assertTrue(rowKey(viaShortcut) === rowKey(viaGeneral), 'every individual row lands in the same bucket with the same visibilities');
});

// GOLDEN: pin the exact bucket counts for the real filter vs itself, as a
// regression guard -- measured directly, not assumed.
//
// RE-MEASURED AND RE-PINNED (final review -- IMPORTANT 5). This used to read
// 944 / 226 / 0. Those buckets were reached by treating a `bothShowSame` world
// and a `bothHide` world as compatible evidence and silently PREFERRING 'show',
// so 556 items whose visibility genuinely varies between worlds were filed under
// "Both show it, same styling" and counted into both filters' shown totals --
// while the Uncertain tile read 0. The comparison was sound (they DO agree in
// every world); the label and the totals were not.
//
// The split is now 388 / 220 / 562, and those are not new numbers: they are
// EXACTLY the show / hide / uncertain split FC.evaluate alone reports for the
// same 1170 items at the same context (see the "endgame show/hide/uncertain
// counts" golden above). That identity is the point -- comparing a filter
// against itself can decide precisely the items the filter alone can decide, and
// not one more. What has NOT changed, and must never change: zero differences,
// zero uncertain.
//
// RE-GROUNDED AGAIN (this task): now compares TWO SEPARATE PARSES, like the
// acceptance test above and like every real user. The counts are UNCHANGED by
// that switch (388 / 220 / 562, zero uncertain) -- which is exactly the claim
// being made: the general path and the shortcut path agree. Before the fix they
// did not (the general path put the 6 pattern-items in `uncertain`, leaving 556
// in agreeVisibilityUnknown).
FC.golden('same-world self-comparison bucket counts are pinned against the real filter (regression guard)', (text) => {
  const blocks  = FC.parseFilter(text).blocks;
  const blocks2 = FC.parseFilter(text).blocks;   // SEPARATE parse -- the real code path
  const { items } = FC.deriveItemSet([blocks, blocks2]);
  const r = FC.compare(blocks, blocks2, items, FC.DEFAULT_CONTEXT);
  const counts = {};
  for (const k of Object.keys(r.buckets)) counts[k] = r.buckets[k].length;
  FC.assertEq(counts, {
    onlyTheirsShows: 0,
    onlyMineShows: 0,
    bothShowDiffer: 0,
    // NEW BUCKET (final fix round): a hide/hide pair whose DROP SOUND differs.
    // Zero here, as it must be -- a filter cannot sound different from itself.
    // Its whole reason for existing is the regression golden further down, where
    // deleting the real filter's 9 `DisableDropSound True` lines used to be
    // reported as ZERO differences of any kind.
    bothHideSoundDiffer: 0,
    bothShowSame: 388,
    bothHide: 220,
    agreeVisibilityUnknown: 562,
    uncertain: 0,
  }, 'exact bucket counts, self-comparison');
  FC.assertEq(r.totals, {
    mineShown: 388, theirsShown: 388, visibilityUnknowable: 562, uncertain: 0, total: 1170,
  }, 'per-filter totals agree with each other, self-comparison -- and credit each filter ONLY with the items it is KNOWN to show');
});

// GOLDEN: the comparator can also detect a REAL difference on the real
// filter, not just confirm agreement -- sanity-checks that the same-world
// model does not accidentally suppress genuine differences while fixing the
// false-uncertain problem above. Flips the real currency tier's Show to Hide
// in a copy of the filter and confirms the comparator surfaces it.
FC.golden('the comparator detects a real, deliberately-introduced difference against a modified copy of the real filter', (text) => {
  const { blocks } = FC.parseFilter(text);
  const modifiedText = text.replace(
    'Show # $type->currency $tier->s !apex_stier',
    'Hide # $type->currency $tier->s !apex_stier'
  );
  FC.assertTrue(modifiedText !== text, 'the replacement must actually have matched something in the real file');
  const { blocks: modifiedBlocks } = FC.parseFilter(modifiedText);
  const { items } = FC.deriveItemSet([blocks, modifiedBlocks]);
  const r = FC.compare(blocks, modifiedBlocks, items, FC.DEFAULT_CONTEXT);
  FC.assertTrue(r.buckets.onlyMineShows.length > 0, 'flipping a real Show tier to Hide must surface as a real, detected difference');
  FC.assertEq(r.buckets.onlyTheirsShows.length, 0, 'the flip only removed visibility from the modified copy, never added any');
});

// --- BUG 1 REGRESSION (this task, CRITICAL false-negative): "both uncertain
// with matching style => they agree" -- DELETED, pinned here so it can never
// silently come back. ---
//
// A: Show if HasExplicitMod (undecidable in isolation), else falls through to
// an unconditional catch-all Hide. B: the MIRROR IMAGE -- Hide if
// HasExplicitMod, else an unconditional catch-all Show. A shows the item
// EXACTLY when B hides it: total disagreement, for every possible truth of
// the mod fact. Yet, before this task, both filters independently evaluated
// to visibility:'uncertain' with IDENTICAL (all-null) styles -- the deleted
// `classifyWorld` rule ("both sides uncertain + matching style => agree")
// then bucketed this as `bothHide`, reporting the two mirror-image filters as
// having NO difference. Verified directly against the actual pre-this-task
// compare.js (commit 57b429f): it returns `bothHide` for this exact
// construction. That is the worst failure this tool can produce.
//
// THE FIX makes HasExplicitMod a per-world PINNED fact (see
// `FC.hasExplicitModKey` / evaluator.js): world 1 (fact true) -- A shows, B
// hides (`onlyMineShows`); world 2 (fact false) -- A falls through to Hide, B
// falls through to Show (`onlyTheirsShows`). The two worlds disagree about
// WHICH KIND of difference exists, so the row is honestly `uncertain` --
// which is exactly right (we cannot know, without mod data, which of the two
// total-disagreement scenarios is real) -- but it is NEVER `bothHide` or
// `bothShowSame`, because that would silently assert an agreement that does
// not exist in either possible world.
FC.test('BUG 1 REGRESSION: mirror-image Show-if-HasExplicitMod-else-Hide vs Hide-if-HasExplicitMod-else-Show must NOT bucket as agreement', () => {
  const A = FC.parseFilter('Show\n\tHasExplicitMod >=1 "SomeMod"\nHide\n').blocks;
  const B = FC.parseFilter('Hide\n\tHasExplicitMod >=1 "SomeMod"\nShow\n').blocks;
  const item = { name: 'X', classCandidates: null, isPattern: false };
  const r = FC.compare(A, B, [item], EVAL_CTX);
  FC.assertTrue(r.rows[0].bucket !== 'bothHide' && r.rows[0].bucket !== 'bothShowSame',
    `two total-opposite mirror-image filters must never bucket as agreement -- got ${r.rows[0].bucket}`);
  // Measured, pinned exactly (not just "not agreement"): both worlds are
  // explored and genuinely disagree about which kind of difference exists
  // (onlyMineShows in the fact-true world, onlyTheirsShows in the fact-false
  // world), so the honest answer is 'uncertain' -- proven, not guessed.
  FC.assertEq(r.rows[0].bucket, 'uncertain', 'both worlds are explored and disagree on the kind of difference -- honestly uncertain, never a false agreement');
  FC.assertEq(r.buckets.bothHide.length, 0, 'never silently bucketed as agreement');
  FC.assertEq(r.buckets.bothShowSame.length, 0, 'never silently bucketed as agreement, the other flavour either');
});

// --- "no uncertainty inside a fully-pinned world" invariant (this task, step
// 2/3): directly exercising FC.evaluate, not just FC.compare, to prove the
// mechanism the comparator's throw-on-violation safety net depends on. ---
FC.test('a world with a pinned singleton class AND pinned HasExplicitMod facts is impossible to leave a non-pattern item uncertain', () => {
  const { blocks } = FC.parseFilter('Show\n\tClass == "Rings" "Amulets"\n\tHasExplicitMod >=1 "Foo"\nHide\n');
  const hemCond = blocks[0].conditions.find(c => c.keyword === 'HasExplicitMod');
  const key = FC.hasExplicitModKey(hemCond);
  const itemTrue  = { name: 'X', classCandidates: ['Rings'], isPattern: false, hasExplicitModFacts: { [key]: true } };
  const itemFalse = { name: 'X', classCandidates: ['Rings'], isPattern: false, hasExplicitModFacts: { [key]: false } };
  const oTrue = FC.evaluate(blocks, itemTrue, EVAL_CTX);
  const oFalse = FC.evaluate(blocks, itemFalse, EVAL_CTX);
  FC.assertTrue(oTrue.visibility !== 'uncertain', 'class pinned + HasExplicitMod pinned true -> fully decided');
  FC.assertTrue(oFalse.visibility !== 'uncertain', 'class pinned + HasExplicitMod pinned false -> fully decided');
  FC.assertEq(oTrue.visibility, 'show', 'HasExplicitMod pinned true -> the Show block decides outright');
  FC.assertEq(oFalse.visibility, 'hide', 'HasExplicitMod pinned false -> the Show block fails to match, falls through to the catch-all Hide');
});

// --- BUG 2 REGRESSION (this task, CRITICAL false-negative): class worlds
// harvested only from `Class ==` made a bare/substring Class condition dead
// code for every item, always. Pinned here against the REAL filter. ---
//
// 0.5/POE2_0_0_5.filter:4113, `Class "Map Fragments" "Tablet"` (inside the
// enabled Show block at :4112, `$type->fragments->generic $tier->restex`), is
// the ONLY Class condition of either shape in the entire real filter that
// ever names "Map Fragments" or "Tablet" -- no exact `Class ==` anywhere else
// in the file mentions either string. Before this task, the world-class pool
// was harvested only from exact `Class ==` conditions, so neither string was
// EVER a candidate class the comparator would try -- this rule was
// unconditionally dead code, for every item, in every world, always.
FC.golden('BUG 2 REGRESSION: flipping the real L4113 "Class \\"Map Fragments\\" \\"Tablet\\"" rule Show->Hide in memory is now a DETECTED, non-zero difference (was zero)', (text) => {
  const { blocks } = FC.parseFilter(text);
  const modifiedText = text.replace(
    'Show # $type->fragments->generic $tier->restex !utility_unknownitem',
    'Hide # $type->fragments->generic $tier->restex !utility_unknownitem'
  );
  FC.assertTrue(modifiedText !== text, 'the replacement must actually have matched the real file');
  const { blocks: modifiedBlocks } = FC.parseFilter(modifiedText);

  // Direct, unambiguous proof the rule is live: a synthetic item pinned to a
  // SINGLE concrete "Tablet" class (no ambiguity at all) shows the flip
  // firing exactly as expected -- the original shows it (via :4112), the
  // flipped copy hides it (same block, same reachability, Show -> Hide).
  const tabletStandIn = { name: 'Some Tablet Stand-in', classCandidates: ['Tablet'], isPattern: false };
  const direct = FC.compare(blocks, modifiedBlocks, [tabletStandIn], FC.DEFAULT_CONTEXT);
  FC.assertEq(direct.rows[0].bucket, 'onlyMineShows', 'with class pinned to "Tablet", the original shows it and the flipped copy hides it -- the rule fires');

  // PROVEN, against the REAL derived item set (this is the whole point): the
  // real Tablet BaseTypes (Abyss Tablet, Ritual Tablet, ...) all have
  // classCandidates: null (conflicting evidence -- see the item-set tests
  // above), so the engine honestly cannot assert their real class is
  // "Tablet" -- but "cannot assert" must not mean "cannot detect a change".
  // Before this task's fix, comparing this exact flip against the original
  // produced bucket counts BYTE-IDENTICAL to the self-comparison baseline
  // (944/226/0 -- verified directly against the pre-this-task compare.js,
  // commit 57b429f) -- i.e. literally ZERO detected difference, of any kind,
  // anywhere. After the fix, the result is NOT identical to that baseline:
  // 438 items become honestly 'uncertain' (the "Tablet"/"Map Fragments"
  // worlds now genuinely disagree with every other world about whether this
  // specific item is affected -- exactly the honest answer for an item whose
  // real class the engine cannot pin down), a clear, non-zero, DETECTED
  // signal that the rule is no longer dead code.
  const { items } = FC.deriveItemSet([blocks, modifiedBlocks]);
  const r = FC.compare(blocks, modifiedBlocks, items, FC.DEFAULT_CONTEXT);
  const counts = {};
  for (const k of Object.keys(r.buckets)) counts[k] = r.buckets[k].length;

  const selfItems = FC.deriveItemSet([blocks, blocks]).items;
  const selfBase = FC.compare(blocks, blocks, selfItems, FC.DEFAULT_CONTEXT);
  const baseCounts = {};
  for (const k of Object.keys(selfBase.buckets)) baseCounts[k] = selfBase.buckets[k].length;

  FC.assertTrue(JSON.stringify(counts) !== JSON.stringify(baseCounts),
    `the flip must be DETECTED -- bucket counts must differ from the unmodified self-comparison baseline. baseline=${JSON.stringify(baseCounts)} flip=${JSON.stringify(counts)}`);
  FC.assertTrue(r.buckets.uncertain.length > 0, 'a non-zero number of classCandidates:null items now honestly reflect that this specific rule may or may not apply to them');
  console.log('BUG 2 regression: real-filter L4113 flip bucket counts', counts, 'vs self-comparison baseline', baseCounts);
});

// GOLDEN: the comparator detects EXACTLY one deliberately-deleted Show block's
// effect and nothing spurious. Deletes the entire real currency $tier->s
// block (0.5/POE2_0_0_5.filter:3322-3331, a Show with an exact 24-name
// BaseType list, no Continue) from a copy of the filter, entirely (not just
// flipped) -- a stronger perturbation than the flip-based tests above.
FC.golden('the comparator detects exactly one deleted Show block\'s effect on the real filter, and nothing spurious', (text) => {
  const { blocks } = FC.parseFilter(text);
  const target = blocks.find(b => b.enabled && b.tag && b.tag.type === 'currency' && b.tag.tier === 's');
  FC.assertTrue(!!target, 'the real $type->currency $tier->s block must exist');
  const targetIdx = blocks.indexOf(target);
  const nextBlock = blocks[targetIdx + 1];
  const targetBaseTypes = target.conditions.find(c => c.keyword === 'BaseType').values;
  FC.assertEq(targetBaseTypes.length, 24, 'the deleted block names exactly 24 BaseTypes');

  // Delete the block's lines (header through the line before the next
  // block's header) from the RAW TEXT, in memory only -- never touching
  // 0.5/POE2_0_0_5.filter itself.
  const lines = text.split(/\r?\n/);
  const modifiedLines = lines.slice(0, target.line - 1).concat(lines.slice(nextBlock.line - 1));
  const modifiedText = modifiedLines.join('\r\n');
  const { blocks: modifiedBlocks } = FC.parseFilter(modifiedText);
  FC.assertEq(modifiedBlocks.length, blocks.length - 1, 'exactly one block removed');

  const { items } = FC.deriveItemSet([blocks, modifiedBlocks]);
  const r = FC.compare(blocks, modifiedBlocks, items, FC.DEFAULT_CONTEXT);

  // Removing the block means those 24 items now fall through to a LATER,
  // less-specific currency tier with different styling -- still shown by
  // both (no BaseType-scoped rule stops showing currency outright), so the
  // detected difference is styling, not visibility: bothShowDiffer, not
  // onlyMineShows/onlyTheirsShows.
  FC.assertEq(r.buckets.onlyMineShows.length, 0, 'nothing lost visibility outright');
  FC.assertEq(r.buckets.onlyTheirsShows.length, 0, 'nothing gained visibility either');
  FC.assertEq(r.buckets.bothShowDiffer.length, 24, 'exactly the 24 named BaseTypes now style-differ -- nothing more, nothing less');
  const diffNames = r.buckets.bothShowDiffer.map(row => row.item.name).slice().sort();
  FC.assertEq(diffNames, targetBaseTypes.slice().sort(), 'the affected items are EXACTLY the 24 named in the deleted block -- nothing spurious');

  // AMENDED (this task): THE PATTERN-ITEM NOISE FLOOR IS GONE. This used to
  // assert `uncertain.length === 6` -- the 6 real pattern-items (Legacy of, the
  // three Uncut gems, Medium, Colossal), which came back uncertain in EVERY
  // comparison of two separately-parsed filters, however trivial the edit,
  // because their BaseType matching was left as an intra-filter unknown instead
  // of a shared fact about the item. Six permanent false alarms under every real
  // comparison the tool has ever done. Now that pattern-item BaseType matching is
  // enumerated in the shared world, the two filters PROVABLY agree on all six
  // (they are unaffected by deleting the currency block), and the only rows left
  // are the 24 the edit actually touched. ZERO noise.
  FC.assertEq(r.buckets.uncertain.length, 0,
    'ZERO uncertain -- the 6-pattern-item noise floor is gone; the only rows reported are the ones the edit really changed');
});

// --- Rule diff (Task 6) ---
//
// FC.ruleDiff(blocksA, blocksB) -> { available, reason?, added, removed, changed }.
// Aligns two filters on their $type-> / $tier-> tags (key = `${type}|${tier}`)
// and reports which tagged rules were added, removed, or changed.
//
// CRITICAL, per the task brief and progress.md: disabled blocks are IN SCOPE.
// `enabled` is part of the comparison signature -- a rule disabled in one
// filter and enabled in the other (exactly how FilterBlade strictness presets
// work) IS a difference, arguably the single most valuable one this component
// can surface. Nothing here filters on `b.enabled` before aligning blocks.

FC.test('rule diff unavailable when either filter is untagged', () => {
  const A = FC.parseFilter('Show # $type->x $tier->y\n\tBaseType == "A"\n').blocks;
  const B = FC.parseFilter('Show\n\tBaseType == "A"\n').blocks;
  const d = FC.ruleDiff(A, B);
  FC.assertEq(d.available, false, 'unavailable');
  FC.assertTrue(!!d.reason, 'has a reason');
});

FC.test('detects added, removed, and changed blocks by tag', () => {
  const A = FC.parseFilter(
    'Show # $type->a $tier->1\n\tSetFontSize 40\nShow # $type->b $tier->1\n\tSetFontSize 30\n').blocks;
  const B = FC.parseFilter(
    'Show # $type->a $tier->1\n\tSetFontSize 45\nShow # $type->c $tier->1\n\tSetFontSize 30\n').blocks;
  const d = FC.ruleDiff(A, B);
  FC.assertEq(d.available, true, 'available');
  FC.assertEq(d.changed.map(c => c.key), ['a|1'], 'changed');
  FC.assertEq(d.removed.map(c => c.key), ['b|1'], 'removed (mine only)');
  FC.assertEq(d.added.map(c => c.key),   ['c|1'], 'added (theirs only)');
});

// THE STRICTNESS-DIFFERENCE CASE. Same tag, same conditions/actions, but one
// side is disabled ('#Show ...') and the other is enabled -- this is exactly
// how a FilterBlade strictness preset differs from another (blocks get
// disabled, not deleted or rewritten). It must be CHANGED, never silently
// treated as "the same rule" just because the tag and body text match.
FC.test('SAME tag but different enabled state is CHANGED -- the strictness-difference case, the most valuable output of this component', () => {
  const A = FC.parseFilter('Show # $type->a $tier->1\n\tBaseType == "X"\n').blocks;
  const B = FC.parseFilter('#Show # $type->a $tier->1\n#\tBaseType == "X"\n').blocks;
  const d = FC.ruleDiff(A, B);
  FC.assertEq(d.available, true, 'available');
  FC.assertEq(d.added.length, 0, 'nothing added');
  FC.assertEq(d.removed.length, 0, 'nothing removed -- the tag key exists on both sides');
  FC.assertEq(d.changed.map(c => c.key), ['a|1'], 'exactly one changed entry, keyed by the shared tag');
  FC.assertEq(d.changed[0].mine.enabled, true, 'mine is enabled');
  FC.assertEq(d.changed[0].theirs.enabled, false, 'theirs is disabled -- this alone must trigger CHANGED');
});

// DUPLICATE KEYS must not be silently dropped. A naive `Map.set(key, block)`
// (the shape of the brief's own illustrative stub) keeps only the LAST block
// sharing a key, silently losing the earlier one from the diff entirely. Two
// blocks share the key 'a|1' in A (only one in B); this must surface the
// extra one as `removed`, never drop it, and must also expose the collision.
FC.test('duplicate type|tier keys are not silently dropped', () => {
  const A = FC.parseFilter(
    'Show # $type->a $tier->1\n\tSetFontSize 10\nShow # $type->a $tier->1\n\tSetFontSize 20\n').blocks;
  const B = FC.parseFilter('Show # $type->a $tier->1\n\tSetFontSize 10\n').blocks;
  const d = FC.ruleDiff(A, B);
  FC.assertEq(d.available, true, 'available');
  FC.assertEq(d.changed.length, 0, 'the first pair (by encounter order) matches exactly -- no change');
  FC.assertEq(d.removed.map(c => c.key), ['a|1'], 'the SECOND block sharing the key is surfaced as removed, never silently dropped');
  FC.assertTrue(d.duplicateKeys.some(x => x.key === 'a|1' && x.mineCount === 2 && x.theirsCount === 1),
    'the duplicate collision itself is surfaced, not hidden');
});

// A block whose tag comment matched only $tier-> (never $type->) is not
// "$type->-tagged" at all, even though parser.js's `b.tag` is still truthy in
// that case (tag: {type: null, tier: '...', style: null}) -- checking `b.tag`
// alone (as the brief's own stub does) would be wrong. Such a filter must
// still report unavailable, since there is genuinely nothing to align on.
FC.test('a block tagged with $tier-> but no $type-> does not count as $type->-tagged', () => {
  const A = FC.parseFilter('Show # $tier->y\n\tBaseType == "A"\n').blocks;
  const B = FC.parseFilter('Show # $type->x $tier->y\n\tBaseType == "A"\n').blocks;
  FC.assertEq(A[0].tag, { type: null, tier: 'y', style: null }, 'tier-only tag shape, confirmed');
  const d = FC.ruleDiff(A, B);
  FC.assertEq(d.available, false, 'A has no genuine $type-> tag, so this must be unavailable');
});

// --- Regression for the "sig() ignores tag.style" defect (found by review) ---
//
// Two blocks sharing a $type->/$tier-> key, identical kind/enabled/
// conditions/actions, differing ONLY in the `!stylename` token, used to hash
// to the SAME signature (sig() only looked at { kind, enabled, conditions,
// actions } -- never at b.tag.style) and so came back as a totally silent
// diff: added:0, removed:0, changed:0. FilterBlade uses `!style` to mark
// which visual-style bucket a rule belongs to (docs/filter-dsl.md's block
// anatomy lists it alongside $type->/$tier-> as part of the tag), so a style
// relabel is a real, user-visible difference this tool's whole promise
// depends on catching. Proven against the real filter in the dedicated
// golden test below (L127); this unit test pins the same shape synthetically.
FC.test('two blocks identical except for the !style token => changed (the sig() defect this task fixes)', () => {
  const A = FC.parseFilter('Show # $type->gold $tier->stack3 !gold_pilehuge\n\tBaseType == "Gold"\n').blocks;
  const B = FC.parseFilter('Show # $type->gold $tier->stack3 !gold_pilesmall\n\tBaseType == "Gold"\n').blocks;
  const d = FC.ruleDiff(A, B);
  FC.assertEq(d.available, true, 'available');
  FC.assertEq(d.added.length, 0, 'nothing added -- same key on both sides');
  FC.assertEq(d.removed.length, 0, 'nothing removed -- same key on both sides');
  FC.assertEq(d.changed.map(c => c.key), ['gold|stack3'], 'exactly one changed entry, keyed by the shared tag');
  FC.assertEq(d.changed[0].mine.tag.style, 'gold_pilehuge', 'mine keeps its own style');
  FC.assertEq(d.changed[0].theirs.tag.style, 'gold_pilesmall', 'theirs carries the relabeled style -- this alone must trigger CHANGED');
});

// --- Regression for the "action tuples omit op" inconsistency (Minor, same
// review) --- Condition tuples in sig() have always captured
// [keyword, op, values]; action tuples captured only [keyword, values],
// silently dropping op. No action in the real filter currently carries a
// non-null op (this is a synthetic case, since the real filter can't exercise
// it), but the asymmetry could silently hide a future difference. Pinned
// directly against sig()'s inputs via ruleDiff, using a hand-built action
// node with a non-null op (parseBody never produces one for the real
// ACTIONS keyword set today, hence 'synthetic').
FC.test("two blocks identical except an action's op => changed (synthetic; no real action has a non-null op today)", () => {
  const A = FC.parseFilter('Show # $type->x $tier->y\n\tSetFontSize 40\n').blocks;
  const B = FC.parseFilter('Show # $type->x $tier->y\n\tSetFontSize 40\n').blocks;
  B[0].actions[0].op = '=='; // synthetic: parseBody never assigns actions a non-null op today
  const d = FC.ruleDiff(A, B);
  FC.assertEq(d.available, true, 'available');
  FC.assertEq(d.added.length, 0, 'nothing added -- same key on both sides');
  FC.assertEq(d.removed.length, 0, 'nothing removed -- same key on both sides');
  FC.assertEq(d.changed.map(c => c.key), ['x|y'], 'exactly one changed entry -- the action-op asymmetry now decides CHANGED');
});

// GOLDEN — ACCEPTANCE TEST. The real filter diffed against itself must report
// zero differences of any kind: if a filter differs from itself, the
// signature function is non-deterministic (order-dependent JSON.stringify of
// an object literal is stable in V8/Node, but this proves it end-to-end
// rather than assuming it).
FC.golden('ACCEPTANCE: the real filter diffed against itself reports zero rule differences', (text) => {
  const { blocks } = FC.parseFilter(text);
  const d = FC.ruleDiff(blocks, blocks);
  FC.assertEq(d.available, true, 'available');
  FC.assertEq([d.added.length, d.removed.length, d.changed.length], [0, 0, 0], 'identical, no differences');
});

// GOLDEN -- THE WHOLE POINT of this task's fix (defect found by review).
// Relabels ONLY the `!style` token on the real filter's L127
// (`!gold_pilehuge` -> `!gold_pilesmall`) -- $type->, $tier->, `enabled`, and
// every condition/action byte are left untouched. Before this task's sig()
// fix, FC.ruleDiff reported added:0, removed:0, changed:0 for this exact
// edit: total silence, because sig() hashed only { kind, enabled, conditions,
// actions } and never looked at b.tag.style. FilterBlade uses `!style` to
// mark which visual-style bucket a rule belongs to (docs/filter-dsl.md's
// block anatomy), so this IS a real, user-visible difference -- a rule-diff
// tool whose entire promise is "no differences reported means the rules
// really are identical" must not be blind to it. Never writes to
// 0.5/POE2_0_0_5.filter -- the edit happens entirely on an in-memory copy of
// the text (confirmed by `git diff --stat -- 0.5/POE2_0_0_5.filter` staying
// empty throughout, same discipline as the sibling golden test below).
FC.golden('THE WHOLE POINT: relabeling ONLY the real !gold_pilehuge style token (L127) to !gold_pilesmall is reported as exactly one changed entry, key gold|stack3 -- was zero before this fix', (text) => {
  const lines = text.split(/\r?\n/);
  FC.assertEq(lines[126], 'Show # %D7 $type->gold $tier->stack3 !gold_pilehuge',
    'L127 is the exact line this test targets -- fail loudly if the real filter has moved on, never guess at a different line');

  const modifiedLines = lines.slice();
  modifiedLines[126] = modifiedLines[126].replace('!gold_pilehuge', '!gold_pilesmall');
  const modifiedText = modifiedLines.join('\r\n');
  FC.assertTrue(modifiedText !== text, 'the in-memory edit must actually have changed something');

  const { blocks: origBlocks } = FC.parseFilter(text);
  const { blocks: modBlocks } = FC.parseFilter(modifiedText);
  const d = FC.ruleDiff(origBlocks, modBlocks);

  FC.assertEq(d.available, true, 'available');
  FC.assertEq(d.added.length, 0, 'nothing added -- the tag key still exists on both sides');
  FC.assertEq(d.removed.length, 0, 'nothing removed -- same reason');
  FC.assertEq(d.changed.length, 1, 'exactly one changed entry -- this was zero before the sig() fix; that silence was the defect');
  FC.assertEq(d.changed[0].key, 'gold|stack3', 'keyed by the exact block whose style we relabeled');
  FC.assertEq(d.changed[0].mine.tag.style, 'gold_pilehuge', 'mine (the real, unmodified filter) keeps the original style');
  FC.assertEq(d.changed[0].theirs.tag.style, 'gold_pilesmall', 'theirs (the in-memory copy) carries the relabeled style -- this alone must trigger CHANGED');

  // AND THE OTHER HALF OF THE CLAIM (added this task). `!style` lives in a
  // COMMENT. It changes no condition and no action, so it can change nothing the
  // game does -- and the BEHAVIOURAL comparison must therefore report ZERO
  // differences and ZERO uncertainty. The rule diff is the ONLY channel that
  // should speak.
  //
  // It did not used to be: this edit produced 6 `uncertain` rows -- the
  // pattern-items -- because the two filters are two separate parses, so the
  // `blocksA === blocksB` shortcut did not apply and their BaseType ambiguity
  // was never resolved. A user relabelling one comment was shown six items the
  // tool "could not decide" about. That noise floor sat under EVERY comparison.
  const { items } = FC.deriveItemSet([origBlocks, modBlocks]);
  const r = FC.compare(origBlocks, modBlocks, items, FC.DEFAULT_CONTEXT);
  FC.assertEq(r.buckets.onlyMineShows.length + r.buckets.onlyTheirsShows.length + r.buckets.bothShowDiffer.length, 0,
    'a comment-only relabel cannot change what the game does -- zero behavioural differences');
  FC.assertEq(r.buckets.uncertain.length, 0,
    'and ZERO uncertain -- this was 6 (the pattern-item noise floor) before the fix; the rule diff is the only channel that may speak here');
});

// GOLDEN. Disables exactly ONE real block in an in-memory copy of the text
// (prefixes its header and every body line with '#', following the same
// disabled-directive convention the real file itself uses -- '#' glued
// directly to the line, no inserted space, so parser.js's own disabled-line
// discrimination logic (see parser.js's module comment) parses it as a real,
// disabled directive rather than an ambiguous comment) -- never writes to
// 0.5/POE2_0_0_5.filter itself. Confirms the strictness-difference case fires
// on the real file, not just the hand-built unit test above.
FC.golden('disabling exactly one real block in memory yields exactly one changed rule-diff entry, keyed by its own tag', (text) => {
  const { blocks } = FC.parseFilter(text);
  const target = blocks.find(b => b.enabled && b.tag && b.tag.type != null);
  FC.assertTrue(!!target, 'at least one enabled, $type->-tagged block must exist in the real filter');
  const targetIdx = blocks.indexOf(target);
  const nextBlock = blocks[targetIdx + 1];

  const lines = text.split(/\r?\n/);
  const endLine = nextBlock ? nextBlock.line - 1 : lines.length;   // inclusive end of target's own lines
  const modifiedLines = lines.slice();
  for (let ln = target.line; ln <= endLine; ln++) {
    const idx = ln - 1;
    const raw = modifiedLines[idx];
    if (raw.trim() === '') continue;                        // blank line -- leave alone
    if (raw.trimStart().startsWith('#')) continue;           // already a comment/banner -- leave alone
    modifiedLines[idx] = '#' + raw;                          // glued '#', matches the real disabled-line convention
  }
  const modifiedText = modifiedLines.join('\r\n');
  FC.assertTrue(modifiedText !== text, 'the in-memory edit must actually have changed something');

  const { blocks: modifiedBlocks } = FC.parseFilter(modifiedText);
  const d = FC.ruleDiff(blocks, modifiedBlocks);

  FC.assertEq(d.available, true, 'available');
  FC.assertEq(d.added.length, 0, 'nothing added -- the tag key still exists on both sides');
  FC.assertEq(d.removed.length, 0, 'nothing removed -- same reason');
  FC.assertEq(d.changed.length, 1, 'exactly one changed entry');
  FC.assertEq(d.changed[0].key, `${target.tag.type}|${target.tag.tier}`, 'the changed entry is keyed by the exact block we disabled');
  FC.assertEq(d.changed[0].mine.enabled, true, 'mine (the real, unmodified filter) is still enabled');
  FC.assertEq(d.changed[0].theirs.enabled, false, 'theirs (the in-memory copy) is now disabled');
});

// GOLDEN — measures and reports how many of the real filter's $type->-tagged
// blocks (enabled + disabled) share a duplicate type|tier key, per the task's
// explicit instruction to measure this rather than assume either way.
//
// MEASURED (not assumed): 511 blocks carry a genuine $type-> tag (of the
// filter's 512 total blocks -- 293 active + 219 disabled, per the parser's
// own golden count -- exactly one block's comment matches $tier-> without a
// $type-> at all, so it is not "$type->-tagged" per this task's own
// definition; see the dedicated unit test above pinning that exact shape).
// ZERO of those 511 share a type|tier key with another -- NeverSink's real
// tagging scheme is, in fact, collision-free today. This is a genuine,
// measured finding, not an assumption: the duplicate-key handling in
// rulediff.js (positional comparison within a key group, plus the
// `duplicateKeys` diagnostic) is exercised and pinned by the synthetic unit
// tests above; this golden test proves the real file simply never exercises
// that path today, and pins the finding as a regression guard so a future
// change to either the filter or the parser that introduces a collision is
// noticed rather than silently absorbed.
FC.golden('measures duplicate type|tier keys across every $type->-tagged block in the real filter (enabled + disabled)', (text) => {
  const { blocks } = FC.parseFilter(text);
  const tagged = blocks.filter(b => b.tag && b.tag.type != null);
  const groups = new Map();
  for (const b of tagged) {
    const k = `${b.tag.type}|${b.tag.tier}`;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(b);
  }
  const dupGroups = [...groups.entries()].filter(([, g]) => g.length > 1);
  const duplicateKeyCount = dupGroups.length;
  const duplicateBlockCount = dupGroups.reduce((acc, [, g]) => acc + g.length, 0);

  console.log('rule-diff duplicate-key measurement', {
    totalTaggedBlocks: tagged.length,
    distinctKeys: groups.size,
    duplicateKeyCount,
    duplicateBlockCount,
    sampleDuplicateKeys: dupGroups.slice(0, 5).map(([k, g]) => ({ key: k, count: g.length, lines: g.map(b => b.line) })),
  });

  FC.assertEq(tagged.length, 511, 'total $type->-tagged blocks (enabled + disabled) in the real filter (512 total blocks minus 1 tier-only-tagged block)');
  FC.assertEq(duplicateKeyCount, 0, 'distinct type|tier keys shared by more than one $type->-tagged block -- measured zero in the real filter today');
  FC.assertEq(duplicateBlockCount, 0, 'total blocks participating in a duplicate-key collision -- measured zero');

  // Confirm ruleDiff itself agrees (never silently drops or invents a
  // different count) when the real filter is compared against itself.
  const d = FC.ruleDiff(blocks, blocks);
  FC.assertEq(d.duplicateKeys.length, duplicateKeyCount, 'FC.ruleDiff reports exactly the same duplicate-key count independently measured here');
});

// ---------------------------------------------------------------------------
// FINAL-REVIEW REGRESSIONS
//
// Six ways the tool stated something FALSE. Every one was proven with a concrete
// repro before it was fixed, and every repro is pinned below. The project's
// central promise -- "a confident wrong answer is worse than an honest 'I don't
// know'" -- is exactly what each of these violated.
// ---------------------------------------------------------------------------

// CRITICAL 1. An unrecognized keyword inside an ENABLED block was DROPPED from
// the block, so the block silently lost a restriction and OVER-MATCHED, and
// rulediff's sig() never saw it either. BOTH channels went silent on a real
// difference. (The parser- and evaluator-level regressions for this live up in
// the parser section; this is the end-to-end one the reviewer proved.)
FC.test('REGRESSION 1: two filters differing ONLY in an unrecognized keyword are NOT reported identical', () => {
  const mk = n => 'Show # $type->x $tier->a\n\tBaseType == "Gold"\n\tHasImplicitMod >= ' + n +
                  '\n\tSetFontSize 40\nHide # $type->y $tier->b\n\tBaseType == "Gold"\n';
  const A = FC.parseFilter(mk(6)).blocks;
  const B = FC.parseFilter(mk(1)).blocks;
  const r = FC.compare(A, B, [{ name: 'Gold', classCandidates: null, isPattern: false }], EVAL_CTX);

  // Before the fix: bothShowSame, AND ruleDiff.changed === 0. Silent twice.
  FC.assertEq(r.buckets.bothShowSame.length, 0, 'must NOT be reported as identical treatment');
  FC.assertEq(r.rows[0].bucket, 'uncertain',
    'the gating line cannot be read, so neither filter can be evaluated through that block -- honestly uncertain');
  FC.assertEq(FC.ruleDiff(A, B).changed.length, 1,
    'and the rule-level diff must SEE the difference (it is part of sig() now), not report zero changes');
});

// CRITICAL 2. "Both sides styleUncertain + the same canonical style => they
// agree" -- structurally the same unsound rule already deleted for visibility.
// The two canonical styles are equal PRECISELY BECAUSE both walks skipped the
// same ambiguous block; sameStyle proves nothing there.
//
// Reaching that code path now requires an ambiguity the comparator cannot pin,
// which after the BaseArmour fix means an `unevaluatable` block (or a pattern
// item). The construction is otherwise the reviewer's: identical filters except
// red-vs-blue behind a condition nothing can decide.
FC.test('REGRESSION 2: identical filters except red-vs-blue behind an undecidable condition are NOT reported bothShowSame', () => {
  const mk = c => 'Show\n\tBaseType == "Gold"\n\tHasImplicitMod >= 6\n\tSetTextColor ' + c +
                  '\n\tContinue\nShow\n\tBaseType == "Gold"\n';
  const A = FC.parseFilter(mk('255 0 0 255')).blocks;
  const B = FC.parseFilter(mk('0 0 255 255')).blocks;
  const r = FC.compare(A, B, [{ name: 'Gold', classCandidates: null, isPattern: false }], EVAL_CTX);
  const row = r.rows[0];
  FC.assertTrue(row.a.styleUncertain && row.b.styleUncertain, 'both canonical style walks skipped the ambiguous block');
  FC.assertEq(JSON.stringify(row.a.style), JSON.stringify(row.b.style),
    'and so both landed on the IDENTICAL canonical style -- which is exactly why concluding agreement from it is unsound');
  FC.assertEq(row.bucket, 'uncertain', 'must be honestly uncertain, never bothShowSame');
  FC.assertEq(r.buckets.bothShowSame.length, 0, 'nothing may land in the agreement bucket here');
});

// CRITICAL 2, the backstop. A non-pattern item may never carry an unpinned
// STYLE (not merely an unpinned visibility) inside a world the comparator
// believes is fully pinned. If it does, the world enumeration has a hole --
// report it LOUDLY. This simulates exactly the BaseArmour bug: a keyword
// FC.evaluate answers 'unknown' for that FC.compare never enumerated as a fact.
FC.test('REGRESSION 2: the engine-bug backstop fires on an UNPINNED STYLE, not just an unpinned visibility', () => {
  const hole = () => [{
    kind: 'Show', enabled: true, tag: null, line: 1, raw: 'Show',
    conditions: [{ keyword: 'FutureUndecidableKeyword', op: '>=', values: ['1'], line: 2, raw: '' }],
    // Continue keeps VISIBILITY decided (both worlds resume at the same next
    // block), so ONLY the style is unpinned -- the case the old throw missed.
    actions: [{ keyword: 'SetFontSize', op: null, values: ['45'] },
              { keyword: 'Continue', op: null, values: [] }],
    unrecognized: [], unevaluatable: false,
  }, {
    kind: 'Show', enabled: true, tag: null, line: 9, raw: 'Show',
    conditions: [], actions: [], unrecognized: [], unevaluatable: false,
  }];
  const item = [{ name: 'Gold', classCandidates: null, isPattern: false }];
  let threw = false;
  try { FC.compare(hole(), hole(), item, EVAL_CTX); }
  catch (e) { threw = true; FC.assertTrue(/UNPINNED STYLE/.test(e.message), 'and it says which invariant broke'); }
  FC.assertTrue(threw, 'an unpinnable style on a non-pattern item is an ENGINE BUG -- throw, never silently bucket it');
});

// IMPORTANT 3. BaseArmour / BaseEvasion / BaseEnergyShield were marked
// UNDECIDABLE but never enumerated as world facts, so FC.compare threw
// engineBugError and the UI showed "Internal error" with NO RESULTS AT ALL.
// They are Context knobs now (defaults 0), exactly like Width / Height /
// DropLevel. They are documented-valid PoE2 keywords and appear 72x in the real
// filter's disabled blocks -- one FilterBlade toggle from being live.
FC.test('REGRESSION 3: a BaseArmour/BaseEvasion/BaseEnergyShield-bearing filter does not crash the comparator', () => {
  const text = 'Show\n\tBaseType == "Gold"\n\tBaseArmour >= 100\n\tBaseEvasion >= 5\n\tBaseEnergyShield >= 5\n' +
               '\tSetTextColor 255 0 0 255\nHide\n\tBaseType == "Gold"\n';
  const A = FC.parseFilter(text).blocks;
  const B = FC.parseFilter(text).blocks;
  const r = FC.compare(A, B, [{ name: 'Gold', classCandidates: null, isPattern: false }], EVAL_CTX);   // used to THROW
  FC.assertEq(r.rows[0].bucket, 'bothHide',
    'at the default context (all three 0) the gate is decidedly FALSE -- decided, not uncertain, and above all not a crash');
  FC.assertEq(r.rows[0].visibilityDecided, true, 'and the visibility is genuinely decided');
  for (const kw of ['baseArmour', 'baseEvasion', 'baseEnergyShield']) {
    FC.assertEq(FC.DEFAULT_CONTEXT[kw], 0, kw + ' is a context knob with default 0');
  }
});

FC.test('REGRESSION 3: with the BaseArmour knob set, a difference behind it is DETECTED (not merely "not crashed")', () => {
  const mk = c => 'Show\n\tBaseType == "Gold"\n\tBaseArmour >= 100\n\tSetTextColor ' + c +
                  '\nShow\n\tBaseType == "Gold"\n\tSetTextColor 1 1 1 255\n';
  const A = FC.parseFilter(mk('255 0 0 255')).blocks;
  const B = FC.parseFilter(mk('0 0 255 255')).blocks;
  const item = [{ name: 'Gold', classCandidates: null, isPattern: false }];

  // baseArmour 0: the gate is FALSE, the block cannot fire in EITHER filter, and
  // both fall through to the identical second Show. The two filters really do
  // treat this item identically under this context -- a DECIDED, correct answer,
  // not the old "both skipped an ambiguous block, so call it agreement".
  FC.assertEq(FC.compare(A, B, item, EVAL_CTX).rows[0].bucket, 'bothShowSame',
    'the differing block is dead under this context -- correctly, decidedly, no difference');

  // baseArmour 150: the gate is TRUE, the block fires, and red-vs-blue is a real
  // user-visible difference -- which the tool now REPORTS instead of burying it
  // behind an unpinnable style.
  FC.assertEq(FC.compare(A, B, item, { ...EVAL_CTX, baseArmour: 150 }).rows[0].bucket, 'bothShowDiffer',
    'with the knob set, the difference is decided and DETECTED');
});

// IMPORTANT 4. Items BOTH FILTERS HIDE were reported as "Both show it, styled
// differently": classifyWorld fell through to bothShowDiffer whenever visibility
// matched but style did not -- INCLUDING hide/hide. Real Hide blocks carry
// SetFontSize / SetTextColor extensively, and a hidden item's styling is
// invisible in game.
FC.test('REGRESSION 4: a style difference on a block BOTH filters HIDE is bothHide, never bothShowDiffer', () => {
  const mk = size => 'Hide\n\tBaseType == "Gold"\n\tSetFontSize ' + size + '\n\tSetTextColor 0 0 0 255\n';
  const A = FC.parseFilter(mk(40)).blocks;
  const B = FC.parseFilter(mk(45)).blocks;
  const r = FC.compare(A, B, [{ name: 'Gold', classCandidates: null, isPattern: false }], EVAL_CTX);
  FC.assertEq(r.rows[0].bucket, 'bothHide', 'both filters hide it -- the font size is invisible in game');
  FC.assertEq(r.buckets.bothShowDiffer.length, 0, 'and it must NOT be headlined as "Both show it, styled differently"');
  FC.assertEq(r.totals.mineShown, 0, 'nor inflate either filter\'s "shows" total');
  FC.assertEq(r.totals.theirsShown, 0, 'same, the other side');
});

// IMPORTANT 5. The strictness totals counted items whose visibility is
// unknowable. The bucket loop treated a bothShowSame world and a bothHide world
// as compatible evidence and silently PREFERRED 'show'. The COMPARISON was sound
// ("they agree in every world") -- the LABEL and the TOTALS were not.
FC.test('REGRESSION 5: agreement on an outcome that varies between worlds is NOT "both show", and is not counted as shown', () => {
  // The item's class is unresolvable. World "Quest Items": both filters show it.
  // Sentinel world: both fall through to the identical Hide. They agree in every
  // world -- but on WHAT is not knowable.
  const text = 'Show\n\tClass == "Quest Items"\nHide\n\tBaseType == "Ghost Maul"\n';
  const A = FC.parseFilter(text).blocks;
  const B = FC.parseFilter(text).blocks;
  const r = FC.compare(A, B, [{ name: 'Ghost Maul', classCandidates: null, isPattern: false }], EVAL_CTX);
  const row = r.rows[0];

  FC.assertEq(row.bucket, 'agreeVisibilityUnknown', 'a bucket that says exactly, and only, what is true');
  FC.assertEq(r.buckets.bothShowSame.length, 0, 'NOT "Both show, same styling" -- nobody knows that it is shown');
  FC.assertEq(r.buckets.uncertain.length, 0, 'but NOT uncertain either: the comparison itself IS decided -- no difference');
  FC.assertEq(row.visibilityDecided, false, 'the visibility is not decided...');
  FC.assertEq(row.mineVisibility, null, '...so neither side gets one');
  FC.assertEq(row.theirsVisibility, null, '...on either side');
  FC.assertEq(r.totals, { mineShown: 0, theirsShown: 0, visibilityUnknowable: 1, uncertain: 0, total: 1 },
    'and neither filter may be credited with SHOWING an item nobody knows is shown');
});

FC.test('REGRESSION 5: a DECIDED visibility still counts, and visibilityDecided is not just "the bucket agreed"', () => {
  // Same shape, but the item's class IS resolved, so every world agrees on the
  // visibility itself. This must still be a plain, confident bothShowSame.
  const text = 'Show\n\tClass == "Quest Items"\nHide\n\tBaseType == "Ghost Maul"\n';
  const A = FC.parseFilter(text).blocks;
  const B = FC.parseFilter(text).blocks;
  const item = [{ name: 'Ghost Maul', classCandidates: ['Quest Items'], isPattern: false }];
  const r = FC.compare(A, B, item, EVAL_CTX);
  FC.assertEq(r.rows[0].bucket, 'bothShowSame', 'the class is pinned, so the visibility is decided: both show it');
  FC.assertEq(r.rows[0].visibilityDecided, true, 'decided');
  FC.assertEq(r.rows[0].mineVisibility, 'show', 'and it is a show');
  FC.assertEq(r.totals, { mineShown: 1, theirsShown: 1, visibilityUnknowable: 0, uncertain: 0, total: 1 },
    'a DECIDEDLY shown item is still counted as shown -- the fix must not throw the baby out');
});

// IMPORTANT 6. `SetTextColor 255 0 0` and `SetTextColor 255 0 0 255` are the
// SAME COLOUR in game (docs/filter-dsl.md: "a missing 4th component is not a
// bug"; the real filter carries 123 RGB-form colour lines). Comparing the raw
// arrays fabricated style differences at scale against another author's filter
// -- which is the tool's whole purpose.
FC.test('REGRESSION 6: RGB and RGBA forms of the same colour are NOT a style difference', () => {
  const A = FC.parseFilter('Show\n\tBaseType == "Gold"\n\tSetTextColor 255 0 0\n\tSetBorderColor 1 2 3\n\tSetBackgroundColor 4 5 6\n').blocks;
  const B = FC.parseFilter('Show\n\tBaseType == "Gold"\n\tSetTextColor 255 0 0 255\n\tSetBorderColor 1 2 3 255\n\tSetBackgroundColor 4 5 6 255\n').blocks;
  const r = FC.compare(A, B, [{ name: 'Gold', classCandidates: null, isPattern: false }], EVAL_CTX);
  FC.assertEq(r.rows[0].bucket, 'bothShowSame', 'identical colours, written two equally-valid ways');
  FC.assertEq(r.buckets.bothShowDiffer.length, 0, 'no fabricated style difference');
  FC.assertEq(r.rows[0].a.style.textColor, [255, 0, 0, 255], 'colours are canonicalised to explicit RGBA');
});

FC.test('REGRESSION 6: a real alpha difference is still a difference (the normalisation must not flatten alpha)', () => {
  const A = FC.parseFilter('Show\n\tBaseType == "Gold"\n\tSetBackgroundColor 20 20 0 0\n').blocks;
  const B = FC.parseFilter('Show\n\tBaseType == "Gold"\n\tSetBackgroundColor 20 20 0\n').blocks;
  const r = FC.compare(A, B, [{ name: 'Gold', classCandidates: null, isPattern: false }], EVAL_CTX);
  FC.assertEq(r.rows[0].bucket, 'bothShowDiffer',
    'alpha 0 (invisible) vs implicit alpha 255 (opaque) genuinely differ -- the real filter uses `20 20 0 0` on 30 Hide blocks ON PURPOSE');
});

FC.test('REGRESSION 6: a missing SetFontSize and an explicit default SetFontSize are the same style', () => {
  const A = FC.parseFilter('Show\n\tBaseType == "Gold"\n\tSetTextColor 1 2 3 255\n').blocks;
  const B = FC.parseFilter('Show\n\tBaseType == "Gold"\n\tSetFontSize 32\n\tSetTextColor 1 2 3 255\n').blocks;
  const r = FC.compare(A, B, [{ name: 'Gold', classCandidates: null, isPattern: false }], EVAL_CTX);
  FC.assertEq(r.rows[0].bucket, 'bothShowSame',
    'the engine default (32) and an explicit 32 are the same item in game -- this used to make a bothShowDiffer row whose "Differs in" cell was EMPTY');
  FC.assertEq(r.rows[0].a.style.fontSize, 32, 'the baseline style carries the real default, not null');
});

// MINOR. An unhandled condition SHAPE must be 'unknown', never a confident
// false. `Rarity` with an operator AND several values tested only values[0] and
// returned a confident answer for input it does not actually understand.
FC.test('REGRESSION (minor): Rarity with an operator AND multiple values is unknown, never a confident false', () => {
  const item = { name: 'X' };
  FC.assertEq(FC.matchCondition({ keyword: 'Rarity', op: '>=', values: ['Magic', 'Rare'] }, item, EVAL_CTX), 'unknown',
    'an operator with several values is a shape this engine does not understand -- it must say so');
  FC.assertEq(FC.matchCondition({ keyword: 'Rarity', op: '>=', values: ['Nonsense'] }, item, EVAL_CTX), 'unknown',
    'an unknown rarity word is not a confident false either');
  // The shapes it DOES understand still decide, exactly as before.
  FC.assertEq(FC.matchCondition({ keyword: 'Rarity', op: null, values: ['Normal', 'Rare'] }, item, EVAL_CTX), true,
    'the bare space-separated set form (117/117 lines in the real filter) still decides');
  FC.assertEq(FC.matchCondition({ keyword: 'Rarity', op: '>=', values: ['Magic'] }, item, EVAL_CTX), true,
    'and the single-value operator form still decides');
});

// MINOR. EnableDropSound was parsed but had no case in applyActions, so it could
// never clear a DisableDropSound set earlier in a Continue chain.
FC.test('REGRESSION (minor): EnableDropSound clears a DisableDropSound set by an earlier Continue block', () => {
  const { blocks } = FC.parseFilter(
    'Show\n\tBaseType == "Gold"\n\tDisableDropSound True\n\tContinue\nShow\n\tBaseType == "Gold"\n\tEnableDropSound True\n'
  );
  const o = FC.evaluate(blocks, { name: 'Gold', classCandidates: null, isPattern: false }, EVAL_CTX);
  FC.assertEq(o.style.disableDropSound, false, 'the filter explicitly re-enabled the drop sound -- the engine must honour it');
});

// DEAD CODE. Each of these was confirmed read by nothing before removal; pinning
// their absence stops them growing back.
FC.test('dead code stays dead: branchCapHit, FC.CONDITIONS/FC.ACTIONS, classCandidatesByName, row.boundExceeded, ambiguousDisabled[].blockLine', () => {
  const { blocks, ambiguousDisabled } = FC.parseFilter('#Show\n#\tFutureCondition == "Z"\n');
  const o = FC.evaluate(blocks, { name: 'X', classCandidates: null, isPattern: false }, EVAL_CTX);
  FC.assertTrue(!('branchCapHit' in o), 'FC.evaluate no longer reports a cap that cannot be hit');
  FC.assertTrue(FC.CONDITIONS === undefined && FC.ACTIONS === undefined, 'the parser keyword sets are private');
  FC.assertTrue(!('blockLine' in ambiguousDisabled[0]), 'ambiguousDisabled entries carry no unrendered blockLine');
  const derived = FC.deriveItemSet([FC.parseFilter('Show\n\tBaseType == "Gold"\n\tClass == "Currency"\n').blocks]);
  FC.assertTrue(!('classCandidatesByName' in derived), 'deriveItemSet no longer exports its debugging map');
  const r = FC.compare(FC.parseFilter('Show\n\tBaseType == "Gold"\n').blocks,
                       FC.parseFilter('Show\n\tBaseType == "Gold"\n').blocks,
                       [{ name: 'Gold', classCandidates: null, isPattern: false }], EVAL_CTX);
  FC.assertTrue(!('boundExceeded' in r.rows[0]), 'rows carry no per-row boundExceeded (only the aggregate is read)');
  FC.assertEq(r.boundExceededItems, 0, 'the aggregate IS still reported');
});

// ---------------------------------------------------------------------------
// FINAL-REVIEW GOLDENS -- the same fixes, against the REAL filter (read-only;
// every modified variant below is an in-memory string copy, never a write).
// ---------------------------------------------------------------------------

// IMPORTANT 4, on the real filter. The reviewer's exact repro: SetFontSize
// 40 -> 45 at L3611, inside an ENABLED essence Hide tier. It used to put 48 rows
// in bothShowDiffer -- ALL 48 of them items BOTH filters HIDE -- headline the
// tile "48 Styled differently", and push mineShown from 944 to 992.
//
// The control it is compared against is the real filter vs a SEPARATELY PARSED
// identical copy (not the `blocksA === blocksB` self-compare shortcut), so the
// only variable is the one changed line.
FC.golden('REGRESSION 4 (real filter): changing SetFontSize inside an enabled HIDE tier (L3611) changes NOTHING in the item comparison', (text) => {
  const lines = text.split(/\r?\n/);
  FC.assertEq(lines[3610], 'SetFontSize 40', 'L3611 is the line the reviewer flipped (guards against the filter shifting under us)');
  const modified = lines.slice();
  modified[3610] = 'SetFontSize 45';

  const A = FC.parseFilter(text).blocks;
  const control = FC.parseFilter(text).blocks;              // identical, parsed separately
  const B = FC.parseFilter(modified.join('\r\n')).blocks;   // in-memory copy -- the file is never touched
  const { items } = FC.deriveItemSet([A, B]);

  const rc = FC.compare(A, control, items, FC.DEFAULT_CONTEXT);
  const rm = FC.compare(A, B, items, FC.DEFAULT_CONTEXT);
  const counts = r => { const o = {}; for (const k of Object.keys(r.buckets)) o[k] = r.buckets[k].length; return o; };

  FC.assertEq(rm.buckets.bothShowDiffer.length, 0,
    'ZERO items may be reported "Both show it, styled differently" -- every one of the 48 this used to report is an item BOTH filters HIDE');
  FC.assertEq(rm.totals.mineShown, 388, 'and the "Yours shows" total must not move (it used to jump 944 -> 992)');
  FC.assertEq(rm.totals.theirsShown, 388, 'same, the other side');
  FC.assertEq(counts(rm), counts(rc), 'the whole bucket split is IDENTICAL to the unmodified control -- a hide-block style change is invisible in game');
  FC.assertEq(rm.totals, rc.totals, 'and so are all the totals');

  // It is still a real edit to the file, and the RULE-level diff still says so.
  // "No visible difference" is not the same claim as "no change".
  FC.assertEq(FC.ruleDiff(A, B).changed.length, 1,
    'the rule diff still reports the edit -- the text changed, only its in-game EFFECT is nil');
});

// IMPORTANT 3, on the real filter. The three defence keywords appear 72x, all
// inside disabled blocks today. Enabling one is a single FilterBlade toggle --
// and used to mean "Internal error, no results at all". This enables one in an
// in-memory copy and confirms the comparator survives AND stays honest.
FC.golden('REGRESSION 3 (real filter): a BaseArmour block promoted from disabled to ENABLED does not crash the comparator', (text) => {
  FC.assertTrue(/^#\tBaseArmour > 0$/m.test(text), 'the real filter carries disabled BaseArmour lines (L703)');

  const A = FC.parseFilter(text).blocks;
  // In memory only: bolt a live BaseArmour-gated Show onto a copy of the filter.
  const B = FC.parseFilter('Show # $type->armourtest $tier->x\n\tBaseType == "Gold"\n\tBaseArmour > 0\n' +
                           '\tSetTextColor 255 0 0 255\n' + text).blocks;
  const { items } = FC.deriveItemSet([A, B]);
  const r = FC.compare(A, B, items, FC.DEFAULT_CONTEXT);   // used to THROW engineBugError -> "Internal error", no results
  FC.assertEq(r.totals.total, items.length, 'every item still got an answer');
  FC.assertEq(r.boundExceededItems, 0, 'and none of them via the bound');

  // baseArmour defaults to 0, so `BaseArmour > 0` is decidedly false and the
  // bolted-on block cannot fire: the two filters are behaviourally identical.
  FC.assertEq(r.buckets.onlyMineShows.length + r.buckets.onlyTheirsShows.length + r.buckets.bothShowDiffer.length, 0,
    'at baseArmour 0 the added block is dead -- decidedly no behavioural difference');

  // Set the knob and the added block goes live -- and the tool DETECTS it.
  const r2 = FC.compare(A, B, items, { ...FC.DEFAULT_CONTEXT, baseArmour: 500 });
  FC.assertTrue(r2.buckets.onlyTheirsShows.length + r2.buckets.bothShowDiffer.length > 0,
    'with baseArmour 500 the added Show fires and the difference is DETECTED, not swallowed');
});

// IMPORTANT 5, on the real filter. The headline number the Strictness view used
// to print. 944 of 1170 items were labelled "Both show, same styling" -- but 556
// of those 944 are items NEITHER filter is known to show, while the Uncertain
// tile read 0.
FC.golden('REGRESSION 5 (real filter): the strictness totals credit a filter ONLY with items it is KNOWN to show', (text) => {
  const { blocks } = FC.parseFilter(text);
  const { items } = FC.deriveItemSet([blocks, blocks]);
  const r = FC.compare(blocks, blocks, items, FC.DEFAULT_CONTEXT);

  FC.assertEq(r.totals.mineShown, 388, 'only the DECIDEDLY shown items (was 944 -- 556 of them unknowable)');
  FC.assertEq(r.totals.visibilityUnknowable, 562, 'and the unknowable ones are counted, plainly, as unknowable');
  FC.assertEq(r.totals.mineShown + r.buckets.bothHide.length + r.totals.visibilityUnknowable, 1170,
    'decided-show + decided-hide + unknowable accounts for every derived item');

  // The load-bearing cross-check: these are EXACTLY the numbers FC.evaluate
  // reports for the same items on its own (388 show / 220 hide / 562 uncertain,
  // pinned in the "endgame show/hide/uncertain counts" golden). Comparing a
  // filter against itself can decide precisely what the filter alone can decide.
  let show = 0, hide = 0, unknown = 0;
  for (const item of items) {
    const o = FC.evaluate(blocks, item, FC.DEFAULT_CONTEXT);
    if (o.visibility === 'show') show++; else if (o.visibility === 'hide') hide++; else unknown++;
  }
  FC.assertEq({ show, hide, unknown }, { show: r.totals.mineShown, hide: r.buckets.bothHide.length,
                                        unknown: r.totals.visibilityUnknowable },
    'the comparator claims to know exactly what the evaluator knows -- no more');
});

// IMPORTANT 6, on the real filter: 123 colour lines are written in the RGB form.
// Against another author's filter (the tool's whole purpose) comparing them raw
// fabricates style differences at scale. Rewriting every RGB colour line in a
// copy to its explicit-alpha RGBA equivalent must be a NO-OP.
FC.golden('REGRESSION 6 (real filter): rewriting all 123 RGB colour lines to explicit RGBA is not a difference', (text) => {
  const RGB = /^(\s*)(SetTextColor|SetBorderColor|SetBackgroundColor)(\s+\d+\s+\d+\s+\d+)\s*$/;
  let rewritten = 0;
  const modified = text.split(/\r?\n/).map(l => {
    const m = RGB.exec(l);
    if (!m) return l;
    rewritten++;
    return m[1] + m[2] + m[3] + ' 255';
  }).join('\r\n');
  FC.assertEq(rewritten, 123, 'the real filter has 123 RGB-form colour lines (docs/filter-dsl.md)');

  const A = FC.parseFilter(text).blocks;
  const B = FC.parseFilter(modified).blocks;   // in-memory copy only
  const { items } = FC.deriveItemSet([A, B]);
  const r = FC.compare(A, B, items, FC.DEFAULT_CONTEXT);
  FC.assertEq(r.buckets.bothShowDiffer.length, 0,
    'ZERO fabricated style differences -- `255 0 0` and `255 0 0 255` are the same colour in game');
  FC.assertEq(r.buckets.onlyMineShows.length + r.buckets.onlyTheirsShows.length, 0, 'and no visibility differences either');
});

// ---------------------------------------------------------------------------
// FINAL FIX ROUND -- "A HIDDEN ITEM IS NOT A SILENT ITEM"
//
// The fix that (correctly) stopped comparing a hidden item's VISUAL style went
// ONE FIELD too far: it discarded the WHOLE style object on a hide/hide pair, and
// `disableDropSound` is AUDIBLE. The player hears an item land -- or does not --
// whether or not its label is ever drawn, and silencing hidden trash is the
// directive's entire purpose. All 9 of the real filter's active `DisableDropSound
// True` lines sit on ENABLED HIDE BLOCKS (L1919, 2258, 3318, 4347, 4357, 4367,
// 4377, 4387, 5154) and nowhere else -- so the only place the directive can matter
// at all was exactly the place the comparator had gone deaf.
// ---------------------------------------------------------------------------

FC.test('THE BLOCKER, in miniature: both filters HIDE it, but only one silences the drop sound -> a reported DIFFERENCE, never bothHide', () => {
  const A = FC.parseFilter('Hide\n\tBaseType == "Gold"\n\tSetFontSize 18\n\tDisableDropSound True\n').blocks;
  const B = FC.parseFilter('Hide\n\tBaseType == "Gold"\n\tSetFontSize 18\n').blocks;
  const r = FC.compare(A, B, [{ name: 'Gold', classCandidates: null, isPattern: false }], EVAL_CTX);

  FC.assertEq(r.rows[0].bucket, 'bothHideSoundDiffer',
    'the item is drawn by neither filter, but one of them silences the drop *thud* and the other does not -- the player HEARS that');
  FC.assertEq(r.buckets.bothHide.length, 0, 'it must NOT be swallowed as "both hide it, no difference" -- that was the bug');
  FC.assertEq(r.buckets.bothShowDiffer.length, 0,
    'and it must NOT be labelled "Both show it, styled differently" either -- NEITHER filter shows it');
  FC.assertEq(r.totals.mineShown, 0, 'a hidden item is still not a shown item');
  FC.assertEq(r.totals.theirsShown, 0, 'same, the other side');
  FC.assertEq(r.rows[0].mineVisibility, 'hide', 'and the visibility is decided, and it is hide');
  FC.assertEq(r.rows[0].a.style.disableDropSound, true, 'mine silences it');
  FC.assertEq(r.rows[0].b.style.disableDropSound, false, 'theirs does not -- this is the whole difference');
});

// THE OTHER HALF OF THE SAME CLAIM, and the one that must not regress: a hidden
// item's VISUAL styling is still invisible in game, so a hide/hide pair differing
// only in SetFontSize / SetTextColor / MinimapIcon / PlayEffect still collapses to
// `bothHide`. The fix compares exactly ONE field, the audible one -- it does not
// quietly reinstate whole-style comparison for hidden items through the back door.
FC.test('and the hide/hide collapse is intact: a VISUAL-only style difference on a hidden item is still bothHide', () => {
  const mk = size => 'Hide\n\tBaseType == "Gold"\n\tSetFontSize ' + size +
                     '\n\tSetTextColor 0 0 0 255\n\tMinimapIcon 1 Red Circle\n\tPlayEffect Red Temp\n\tDisableDropSound True\n';
  const A = FC.parseFilter(mk(40)).blocks;
  const B = FC.parseFilter(mk(45)).blocks;
  const r = FC.compare(A, B, [{ name: 'Gold', classCandidates: null, isPattern: false }], EVAL_CTX);
  FC.assertEq(r.rows[0].bucket, 'bothHide',
    'font size, colour, minimap icon and beam are all invisible on a hidden item -- and both sides silence the drop sound identically');
  FC.assertEq(r.buckets.bothHideSoundDiffer.length, 0, 'the new bucket must not fire when the SOUND is the same');
  FC.assertEq(r.buckets.bothShowDiffer.length, 0, 'and still nothing may be headlined as "both show, styled differently"');
});

// The drop-sound comparison MUST respect `styleUncertain`, exactly like the visual
// style comparison does. The hide/hide branch used to return BEFORE the
// styleUncertain guard, jumping straight over it -- harmless while the whole style
// was discarded, and unsound the moment one field of it is compared. An UNPINNED
// disableDropSound must not be asserted EQUAL any more than an unpinned colour may
// be: the two canonical styles agree here PRECISELY BECAUSE both walks skipped the
// same unreadable block.
FC.test('an UNPINNED drop sound on a hide/hide pair is uncertain -- never asserted equal, never asserted different', () => {
  // The DisableDropSound sits behind a line this engine cannot read, so the
  // canonical style walk skips the block on BOTH sides and both land on
  // disableDropSound:false -- an agreement that proves nothing.
  const mk = n => 'Hide\n\tBaseType == "Gold"\n\tHasImplicitMod >= ' + n + '\n\tDisableDropSound True\n\tContinue\n' +
                  'Hide\n\tBaseType == "Gold"\n';
  const A = FC.parseFilter(mk(6)).blocks;
  const B = FC.parseFilter(mk(1)).blocks;
  const r = FC.compare(A, B, [{ name: 'Gold', classCandidates: null, isPattern: false }], EVAL_CTX);
  const row = r.rows[0];

  FC.assertTrue(row.a.styleUncertain && row.b.styleUncertain, 'both canonical walks stepped over the unreadable block');
  FC.assertEq(row.a.style.disableDropSound, row.b.style.disableDropSound,
    'and so both landed on the IDENTICAL canonical drop-sound state -- which is exactly why concluding agreement from it is unsound');
  FC.assertEq(row.bucket, 'uncertain', 'so the row is honestly uncertain');
  FC.assertEq(r.buckets.bothHide.length, 0, 'never a claim that the two agree');
  FC.assertEq(r.buckets.bothHideSoundDiffer.length, 0, 'and never a claim that they differ, either -- we do not know');
});

// A drop-sound difference in ONE world and agreement in another is not a
// difference and not an agreement: it is `uncertain`. (The new bucket is a member
// of DIFF_BUCKETS, so it obeys exactly the same "a difference alongside any
// agreement forces uncertain" rule as every other difference.)
FC.test('a drop-sound difference in only SOME worlds is uncertain -- the new bucket is a real difference, not a special case', () => {
  // In the "Currency" world, A's Hide block fires and silences the drop sound;
  // B has no such block. In the sentinel world neither fires and they agree.
  const A = FC.parseFilter('Hide\n\tClass == "Currency"\n\tDisableDropSound True\nHide\n\tBaseType == "Widget"\n').blocks;
  const B = FC.parseFilter('Hide\n\tClass == "Currency"\nHide\n\tBaseType == "Widget"\n').blocks;
  const r = FC.compare(A, B, [{ name: 'Widget', classCandidates: null, isPattern: false }], EVAL_CTX);
  FC.assertEq(r.rows[0].bucket, 'uncertain',
    'the worlds disagree about whether a difference exists at all -- honestly uncertain, never quietly averaged into agreement');
  FC.assertEq(r.buckets.bothHide.length, 0, 'not filed as agreement');
  FC.assertEq(r.buckets.bothHideSoundDiffer.length, 0, 'and not asserted as a difference either');
});

// MINOR 1. `PlayAlertSound` / `PlayAlertSoundPositional` and `CustomAlertSound` /
// `CustomAlertSoundOptional` were COLLAPSED onto the same style field, dropping
// the distinguishing flag: `PlayAlertSound 5 300` and `PlayAlertSoundPositional 5
// 300` produced the IDENTICAL style object and compared as `bothShowSame`. Two
// filters that genuinely SOUND different, reported identical. The same mistake as
// the blocker above -- an audible difference discarded -- on the SHOW path. No
// live impact on the real filter (4x plain PlayAlertSound only), but this tool
// exists to compare against OTHER authors' filters.
FC.test('MINOR 1: PlayAlertSound vs PlayAlertSoundPositional is a DIFFERENCE, not bothShowSame', () => {
  const A = FC.parseFilter('Show\n\tBaseType == "Gold"\n\tPlayAlertSound 5 300\n').blocks;
  const B = FC.parseFilter('Show\n\tBaseType == "Gold"\n\tPlayAlertSoundPositional 5 300\n').blocks;
  const r = FC.compare(A, B, [{ name: 'Gold', classCandidates: null, isPattern: false }], EVAL_CTX);
  FC.assertEq(r.rows[0].bucket, 'bothShowDiffer',
    'positional audio follows the drop\'s location in the world; the plain form does not -- these are two different sounds');
  FC.assertEq(r.buckets.bothShowSame.length, 0, 'and they must NOT be reported as identical treatment');
  FC.assertEq(r.rows[0].a.style.builtinSound.positional, false, 'the flag is preserved, not dropped');
  FC.assertEq(r.rows[0].b.style.builtinSound.positional, true, 'on both sides');
});

FC.test('MINOR 1: CustomAlertSound vs CustomAlertSoundOptional is a DIFFERENCE, not bothShowSame', () => {
  const A = FC.parseFilter('Show\n\tBaseType == "Gold"\n\tCustomAlertSound "s.mp3" 300\n').blocks;
  const B = FC.parseFilter('Show\n\tBaseType == "Gold"\n\tCustomAlertSoundOptional "s.mp3" 300\n').blocks;
  const r = FC.compare(A, B, [{ name: 'Gold', classCandidates: null, isPattern: false }], EVAL_CTX);
  FC.assertEq(r.rows[0].bucket, 'bothShowDiffer', 'the Optional form degrades to silence when the file is missing -- not the same directive');
  FC.assertEq(r.buckets.bothShowSame.length, 0, 'never reported as identical treatment');
  FC.assertEq(r.rows[0].a.style.sound.optional, false, 'the flag is preserved');
  FC.assertEq(r.rows[0].b.style.sound.optional, true, 'on both sides');
});

FC.test('MINOR 1: the SAME sound directive, written the same way, is still no difference (the fix must not fabricate one)', () => {
  const mk = () => 'Show\n\tBaseType == "Gold"\n\tPlayAlertSoundPositional 5 300\n\tCustomAlertSoundOptional "s.mp3" 200\n';
  const r = FC.compare(FC.parseFilter(mk()).blocks, FC.parseFilter(mk()).blocks,
                       [{ name: 'Gold', classCandidates: null, isPattern: false }], EVAL_CTX);
  FC.assertEq(r.rows[0].bucket, 'bothShowSame', 'identical directives, identical sound -- no fabricated difference');
});

// MINOR 3. `reachableFacts`' `seen` Set was keyed on the BARE fact key, so the two
// fact dimensions -- which live in deliberately SEPARATE item slots so they can
// never be conflated -- shared one namespace here. Both key shapes are
// `op + '|' + values` (FC.hasExplicitModKey / FC.baseTypeKey), so a
// `HasExplicitMod "Liquid "` and a bare `BaseType "Liquid "` both key to
// `null|Liquid `: whichever came second was skipped as "already seen" and NEVER
// ENUMERATED -- an unpinned fact inside a world the comparator believes is fully
// pinned. It failed LOUDLY (assertPinned throws -> "Internal error", no results)
// rather than fabricating an agreement, but a shared fact must not go missing.
FC.test('MINOR 3: a HasExplicitMod key and a BaseType key that collide are still TWO facts, both enumerated', () => {
  FC.assertEq(FC.hasExplicitModKey({ op: null, values: ['Liquid '] }),
              FC.baseTypeKey({ op: null, values: ['Liquid '] }),
              'the two key functions genuinely collide on this input -- that is the whole point');

  // A pattern-item, so the bare BaseType really is undecidable (and so a fact);
  // the HasExplicitMod condition is always a fact. Both must be pinned, or
  // FC.compare throws.
  const text = 'Show\n\tHasExplicitMod "Liquid "\nShow\n\tBaseType "Liquid "\nHide\n';
  const A = FC.parseFilter(text).blocks;
  const B = FC.parseFilter(text).blocks;
  const item = { name: 'Sceptre', classCandidates: null, isPattern: true };   // "Liquid " neither proves nor disproves
  const r = FC.compare(A, B, [item], EVAL_CTX);   // used to THROW: one fact never enumerated
  FC.assertEq(r.rows[0].bucket, 'agreeVisibilityUnknown',
    'both facts are enumerated, so both filters are fully decided in every world and provably agree');
  FC.assertEq(r.buckets.uncertain.length, 0, 'and nothing is left uncertain by a fact that went missing');
});

// MINOR 5. `for (const n of b.unrecognized)` shadowed `const n = blocks.length` in
// the enclosing FC.evaluate. Harmless as written, renamed to `u`. Pinned by the
// behaviour that would break first if the shadow ever bit: an unevaluatable block
// must still see the FULL block list (a later block must still be reachable).
FC.test('MINOR 5: an unevaluatable block does not truncate the block walk (the shadowed loop variable)', () => {
  const { blocks } = FC.parseFilter(
    'Show\n\tBaseType == "Gold"\n\tFutureCondition == "Z"\nHide\n\tBaseType == "Gold"\n');
  const o = FC.evaluate(blocks, { name: 'Gold', classCandidates: null, isPattern: false }, EVAL_CTX);
  FC.assertEq(o.visibility, 'uncertain',
    'World A (the unreadable condition holds) shows it; World B falls through to the SECOND block, which must still be reachable');
  FC.assertEq(blocks.length, 2, 'both blocks parsed');
});

// ---------------------------------------------------------------------------
// THE BLOCKER'S REGRESSION GOLDEN -- against the REAL filter, in memory only.
// ---------------------------------------------------------------------------
//
// Deletes ALL NINE active `DisableDropSound True` lines from an in-memory copy of
// the real filter and compares it against the original.
//
// BEFORE THIS FIX: the bucket split came back BIT-IDENTICAL to the unmodified
// control -- ZERO behavioural differences reported, of any kind -- while 8 hidden
// items (7 Charms + Arcanist's Etcher) genuinely changed their audible drop sound.
// The engine COMPUTED the difference (row.a.style.disableDropSound !==
// row.b.style.disableDropSound was true for all 8) and then threw it away in
// classifyWorld's unconditional `return 'bothHide'`. The RULE diff spoke
// (changed: 8); the BEHAVIOURAL diff -- and the design doc's headline question 2,
// "how does each filter style AND SOUND the same item" -- said nothing at all.
//
// A confident "these two filters do not differ here" when they DO is the worst
// failure this tool can produce. Never writes to 0.5/POE2_0_0_5.filter.
FC.golden('THE BLOCKER (real filter): deleting all 9 `DisableDropSound True` lines is now a DETECTED difference on 8 hidden items -- it used to be ZERO', (text) => {
  const DDS = /^\s*DisableDropSound\s+True\s*$/;     // ACTIVE only: a '#'-prefixed line is a disabled directive
  const lines = text.split(/\r?\n/);
  const hit = [];
  lines.forEach((l, i) => { if (DDS.test(l)) hit.push(i + 1); });
  FC.assertEq(hit, [1919, 2258, 3318, 4347, 4357, 4367, 4377, 4387, 5154],
    'the 9 active DisableDropSound lines, at the exact lines this test targets -- fail loudly if the real filter has moved on');

  const modifiedText = lines.filter(l => !DDS.test(l)).join('\r\n');
  FC.assertTrue(modifiedText !== text, 'the in-memory edit must actually have changed something');

  const A       = FC.parseFilter(text).blocks;
  const control = FC.parseFilter(text).blocks;              // identical bytes, parsed SEPARATELY
  const B       = FC.parseFilter(modifiedText).blocks;      // in-memory copy -- the file is never touched
  const { items } = FC.deriveItemSet([A, B]);

  const counts = r => { const o = {}; for (const k of Object.keys(r.buckets)) o[k] = r.buckets[k].length; return o; };
  const rc = FC.compare(A, control, items, FC.DEFAULT_CONTEXT);
  const rm = FC.compare(A, B, items, FC.DEFAULT_CONTEXT);

  FC.assertTrue(JSON.stringify(counts(rm)) !== JSON.stringify(counts(rc)),
    `the deletion must be DETECTED -- the buckets must NOT be identical to the unmodified control. control=${JSON.stringify(counts(rc))} deleted=${JSON.stringify(counts(rm))}`);

  FC.assertEq(rm.buckets.bothHideSoundDiffer.length, 8,
    'exactly the 8 hidden items whose drop sound really changed -- nothing more, nothing less (this was 0 reported differences before the fix)');
  FC.assertEq(rm.buckets.bothHideSoundDiffer.map(row => row.item.name).slice().sort(),
    ['Amethyst Charm', 'Antidote Charm', "Arcanist's Etcher", 'Dousing Charm',
     'Golden Charm', 'Grounding Charm', 'Stone Charm', 'Thawing Charm'].sort(),
    'and they are EXACTLY the items the deleted lines silenced -- nothing spurious');

  // Every one of them: hidden by BOTH filters, silenced by mine, audible in theirs.
  for (const row of rm.buckets.bothHideSoundDiffer) {
    FC.assertEq(row.mineVisibility, 'hide', row.item.name + ': mine hides it');
    FC.assertEq(row.theirsVisibility, 'hide', row.item.name + ': theirs hides it too');
    FC.assertEq(row.a.style.disableDropSound, true, row.item.name + ': mine silences the drop sound');
    FC.assertEq(row.b.style.disableDropSound, false, row.item.name + ': theirs (the copy with the lines deleted) does not');
  }

  // Deleting a sound directive changes no CONDITION, so nothing may gain or lose
  // visibility, and nothing may be reported "both show it, styled differently".
  FC.assertEq(rm.buckets.onlyMineShows.length + rm.buckets.onlyTheirsShows.length, 0, 'no visibility changed');
  FC.assertEq(rm.buckets.bothShowDiffer.length, 0, 'and NOT "both show it, styled differently" -- both filters HIDE all 8');
  FC.assertEq(rm.totals.mineShown, 388, 'the "shows" totals must not move -- a hidden item is still not a shown item');
  FC.assertEq(rm.totals.theirsShown, 388, 'same, the other side');

  // AND THE HONEST REMAINDER -- measured, not assumed, and pinned exactly.
  //
  // One of the 9 deleted lines (L5154) lives in the filter's FINAL HIDE LAYER,
  // `Hide # $type->hidelayer $tier->final` (L5149). That block is gated by a large
  // Class allowlist, and the real filter's 562 classCandidates:null items cannot be
  // resolved against it. So for each of those items the worlds GENUINELY DISAGREE
  // about whether this edit changes anything at all:
  //
  //   world "its class IS in the allowlist"  -> both filters HIDE it (L5149), mine
  //       silences the drop sound and the deleted copy does not: a real difference.
  //   world "its class is NOT in the allowlist" -> both filters SHOW it via the
  //       filter's own unconditional final catch-all (L5165): no difference at all.
  //
  // "It depends on the item's true class, which the filters alone cannot tell me"
  // is the honest answer, and `uncertain` is exactly how this tool is required to
  // say it -- the same shape as the L4113 Class-flip golden above (438 honestly
  // uncertain). Before this fix ALL of this -- the 8 decided differences AND these
  // 562 honest non-answers -- was reported as a flat, confident ZERO.
  FC.assertEq(rm.buckets.uncertain.length, 562,
    'the 562 class-unresolvable items honestly report "this may or may not have changed for you" -- they must not be silently filed as agreement');
  FC.assertEq(rm.buckets.agreeVisibilityUnknown.length, 0,
    'and NONE of them may stay in an AGREEMENT bucket: the deletion really does change what they sound like in the world where they are hidden');
  FC.assertEq(rm.buckets.bothHide.length, 212, 'the 8 detected rows leave bothHide (220 - 8), and nothing else moves');
  FC.assertEq(rm.buckets.bothShowSame.length, 388, 'the decidedly-shown items are untouched -- no drop-sound line is on their path');

  // The rule diff always DID see this edit. That was the tell: two channels
  // disagreeing about whether anything changed at all.
  FC.assertEq(FC.ruleDiff(A, B).changed.length, 8, 'the rule diff reported 8 changed rules all along -- the behavioural diff reported nothing');
});

// MINOR 1, on the REAL filter. The brief said this defect had "no live impact on
// the real filter (4x plain PlayAlertSound only)" -- and that is true only at the
// DEFAULT context. All 4 of those lines sit in `$type->waystones
// $tier->corrupted8high` (L3059), gated `Corrupted True` + `WaystoneTier >= 14`,
// so the block is decidedly dead at the endgame preset. Turn those two context
// knobs (a corrupted T14+ waystone is an ordinary thing to look at) and the rule
// is LIVE -- at which point rewriting `PlayAlertSound` as `PlayAlertSoundPositional`
// must be DETECTED. Measured against the pre-fix collapsed evaluator: it produced
// buckets BIT-IDENTICAL to the control -- the tool flatly said "no difference"
// about two filters that genuinely sound different.
FC.golden('MINOR 1 (real filter): PlayAlertSound -> PlayAlertSoundPositional is DETECTED once the rule can fire -- it was bit-identical to the control before the fix', (text) => {
  const lines = text.split(/\r?\n/);
  const i = lines.findIndex(l => /^\s*PlayAlertSound\s+\d/.test(l));
  FC.assertEq(i + 1, 3067, 'L3067 is the first live PlayAlertSound line -- fail loudly if the real filter has moved on');
  FC.assertEq(lines[i].trim(), 'PlayAlertSound 5 300', 'and this is exactly what it says');

  const modified = lines.slice();
  modified[i] = modified[i].replace('PlayAlertSound', 'PlayAlertSoundPositional');

  // The two knobs that make the block's own gate (Corrupted + WaystoneTier >= 14)
  // true. Without them the block cannot fire and the edit is correctly invisible.
  const CTX = { ...FC.DEFAULT_CONTEXT, corrupted: true, waystoneTier: 14 };

  const A       = FC.parseFilter(text).blocks;
  const control = FC.parseFilter(text).blocks;               // identical bytes, separate parse
  const B       = FC.parseFilter(modified.join('\r\n')).blocks;
  const { items } = FC.deriveItemSet([A, B]);

  const counts = r => { const o = {}; for (const k of Object.keys(r.buckets)) o[k] = r.buckets[k].length; return o; };
  const rc = FC.compare(A, control, items, CTX);
  const rm = FC.compare(A, B, items, CTX);

  FC.assertEq(rc.buckets.uncertain.length, 0, 'the control (filter vs itself at this context) is still clean: zero uncertain');
  FC.assertTrue(JSON.stringify(counts(rm)) !== JSON.stringify(counts(rc)),
    `the edit must be DETECTED -- buckets must differ from the control. control=${JSON.stringify(counts(rc))} edited=${JSON.stringify(counts(rm))}`);

  // WHY the detection is `uncertain` rather than a decided `bothShowDiffer`: the
  // same block is ALSO gated by `HasExplicitMod >=7 "a" "o" "e" "u" "i" "y"`, a
  // shared world fact no data can settle. In the world where the item carries those
  // mods, the block fires and the two filters SOUND DIFFERENT; in the world where
  // it does not, the block never fires and they are identical. The worlds genuinely
  // disagree about whether a difference exists -- so the honest answer is "this may
  // or may not have changed for you", which is exactly what `uncertain` means here.
  FC.assertEq(rm.buckets.uncertain.length, 463,
    'the affected waystone items honestly report that the answer depends on their (unknowable) mods -- never a confident "no difference"');
  FC.assertEq(FC.ruleDiff(A, B).changed.length, 1, 'and the rule diff sees the edit too');

  // At the DEFAULT context the block is decidedly dead, so the SAME edit must be
  // invisible -- a right answer, not a miss, and the proof that the detection above
  // is the positional flag rather than an artifact of the comparison.
  const dflt = FC.compare(A, B, items, FC.DEFAULT_CONTEXT);
  FC.assertEq(JSON.stringify(counts(dflt)), JSON.stringify(counts(FC.compare(A, control, items, FC.DEFAULT_CONTEXT))),
    'at the endgame preset the gate (Corrupted + WaystoneTier >= 14) is false, the block cannot fire, and the edit changes nothing');
});
