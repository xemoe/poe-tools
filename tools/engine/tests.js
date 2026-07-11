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

FC.test('smallest Class set wins across blocks, regardless of encounter order', () => {
  const catchAll  = 'Show\n\tClass == "A" "B" "C" "D" "E" "F" "G" "H" "I" "J"\n\tBaseType == "Emerald"\n';
  const dedicated = 'Show\n\tClass == "Jewels"\n\tBaseType == "Emerald"\n';

  const r1 = FC.deriveItemSet([FC.parseFilter(catchAll).blocks, FC.parseFilter(dedicated).blocks]);
  FC.assertEq(r1.items[0].classCandidates, ['Jewels'], 'catch-all encountered first, dedicated second');

  const r2 = FC.deriveItemSet([FC.parseFilter(dedicated).blocks, FC.parseFilter(catchAll).blocks]);
  FC.assertEq(r2.items[0].classCandidates, ['Jewels'], 'dedicated encountered first, catch-all second');
});

FC.test('ties on candidate-set size keep the first encountered set (deterministic, not merged)', () => {
  const first  = 'Show\n\tClass == "Foo"\n\tBaseType == "Widget"\n';
  const second = 'Show\n\tClass == "Bar"\n\tBaseType == "Widget"\n';
  const r = FC.deriveItemSet([FC.parseFilter(first).blocks, FC.parseFilter(second).blocks]);
  FC.assertEq(r.items[0].classCandidates, ['Foo'], 'first-encountered set wins the tie, not a merge');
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
