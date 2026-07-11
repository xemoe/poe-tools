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
