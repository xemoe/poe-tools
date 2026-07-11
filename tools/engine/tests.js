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

// Regression for the CRITICAL soundness defect (design doc commit e6c0b7e): the
// old "smallest set wins" rule picked ONE of two DISJOINT multi-class sets and
// silently asserted a class the item might not have. Two DIFFERENT singletons
// naming the same item is likewise conflicting evidence, not a tie to break —
// the amended rule takes the union of both rather than guessing which is true.
FC.test('two DIFFERENT singletons naming the same item conflict -> union of both, not a coin-flip', () => {
  const first  = 'Show\n\tClass == "Foo"\n\tBaseType == "Widget"\n';
  const second = 'Show\n\tClass == "Bar"\n\tBaseType == "Widget"\n';
  const r = FC.deriveItemSet([FC.parseFilter(first).blocks, FC.parseFilter(second).blocks]);
  FC.assertEq(r.items[0].classCandidates.slice().sort(), ['Bar', 'Foo'], 'union of the conflicting singletons, sorted');
});

FC.test('two disjoint multi-class sets naming the same item -> candidates are the UNION, not the smaller set', () => {
  // Reproduces the real defect: NeverSink's 7-class and 10-class equipment-slot
  // partitions both naming the same BaseType list. Neither set is a subset of
  // the other and neither is a singleton, so this is genuine conflicting
  // evidence -> union, sorted. The smaller (7-class) set must NOT win.
  const sevenClass = 'Show\n\tClass == "Body Armours" "Bows" "Crossbows" "Quarterstaves" "Staves" "Talismans" "Two Hand Maces"\n\tBaseType == "Tawhoan Tower Shield"\n';
  const tenClass   = 'Show\n\tClass == "Boots" "Bucklers" "Foci" "Gloves" "Helmets" "One Hand Maces" "Sceptres" "Shields" "Spears" "Wands"\n\tBaseType == "Tawhoan Tower Shield"\n';
  const r = FC.deriveItemSet([FC.parseFilter(sevenClass).blocks, FC.parseFilter(tenClass).blocks]);
  const expected = ['Body Armours', 'Boots', 'Bows', 'Bucklers', 'Crossbows', 'Foci', 'Gloves',
    'Helmets', 'One Hand Maces', 'Quarterstaves', 'Sceptres', 'Shields', 'Spears', 'Staves',
    'Talismans', 'Two Hand Maces', 'Wands'];
  FC.assertEq(r.items[0].classCandidates.slice().sort(), expected, '17-class union, sorted');
  FC.assertTrue(r.items[0].classCandidates.includes('Shields'), 'must contain Shields, the item\'s true class');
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

FC.golden('coverage numbers are pinned against the real filter (regression guard)', (text) => {
  const { blocks } = FC.parseFilter(text);
  const { coverage } = FC.deriveItemSet([blocks]);
  FC.assertEq(coverage, {
    total: 1170,
    singleCandidate: 269,
    multiCandidate: 388,
    noCandidate: 513,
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

// Pins the fix for the CRITICAL soundness defect: the real filter emits the
// same 60-name BaseType list (L324/L338) in two enabled sibling blocks split
// by DISJOINT Class sets (7-class vs 10-class equipment-slot partition). The
// old "smallest set wins" rule picked the 7-class set for every one of those
// items, silently excluding "Shields"/"Bucklers" for actual shields/bucklers.
// The amended rule must widen to the union instead of guessing.
FC.golden('Tawhoan Tower Shield candidates contain Shields, not just the smaller 7-class set', (text) => {
  const { blocks } = FC.parseFilter(text);
  const { items } = FC.deriveItemSet([blocks]);
  const item = items.find(i => i.name === 'Tawhoan Tower Shield');
  FC.assertTrue(!!item, 'Tawhoan Tower Shield must be in the item set');
  FC.assertTrue(!!item.classCandidates, 'must have non-null classCandidates');
  FC.assertTrue(item.classCandidates.includes('Shields'), 'candidates must contain Shields');
});

FC.golden('Desert Buckler candidates contain Bucklers, not just the smaller 7-class set', (text) => {
  const { blocks } = FC.parseFilter(text);
  const { items } = FC.deriveItemSet([blocks]);
  const item = items.find(i => i.name === 'Desert Buckler');
  FC.assertTrue(!!item, 'Desert Buckler must be in the item set');
  FC.assertTrue(!!item.classCandidates, 'must have non-null classCandidates');
  FC.assertTrue(item.classCandidates.includes('Bucklers'), 'candidates must contain Bucklers');
});
